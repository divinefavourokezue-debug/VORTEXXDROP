import {
  ActiveTransferState,
  BroadcastRecipientState,
  DeviceType,
  FileManifestItem,
  QueuedFile,
  TransferBatchOffer,
  TransferStatus,
} from '../types/vortexx';
import {
  computeFileSha256,
  createThumbnailDataUrl,
  IncrementalSha256,
  sanitizeFilename,
} from '../utils/device';

export const CHUNK_SIZE_BYTES = 64 * 1024; // 64 KB optimal SCTP chunk size
const MAX_BUFFERED_BYTES = 1024 * 1024; // 1 MB backpressure high-water mark
const MAGIC_HEADER = 0x56584450; // 'VXDP'
const HEADER_BYTES = 12;

export interface BroadcastTarget {
  peerId: string;
  peerName: string;
  peerType: DeviceType;
  dc: RTCDataChannel;
}

interface OutgoingTransferJob {
  transferId: string;
  batchId: string;
  peerId: string;
  peerName: string;
  peerType: DeviceType;
  queuedFiles: QueuedFile[];
  manifest: FileManifestItem[];
  dc: RTCDataChannel;
  triggeredBy: 'shake' | 'tap';
  status: TransferStatus;
  paused: boolean;
  cancelled: boolean;
  acceptResolver: ((accepted: boolean, reason?: string) => void) | null;
  resumeResolver: (() => void) | null;
  verifyResolver: ((verified: boolean, reason?: string) => void) | null;
  startTime: number;
  bytesSent: number;
  totalBytes: number;
  errorMessage?: string;
}

interface OutgoingBatchGroup {
  batchId: string;
  manifest: FileManifestItem[];
  triggeredBy: 'shake' | 'tap';
  startTime: number;
  jobs: OutgoingTransferJob[];
  finishedNotified: boolean;
}

interface IncomingFileAccumulator {
  manifest: FileManifestItem;
  chunks: Uint8Array[];
  receivedBytes: number;
  receivedChunkCount: number;
  hasher: IncrementalSha256;
}

interface IncomingTransferJob {
  offer: TransferBatchOffer;
  peerId: string;
  dc: RTCDataChannel;
  files: Map<number, IncomingFileAccumulator>;
  currentFileIndex: number;
  receivedTotalBytes: number;
  startTime: number;
  paused: boolean;
  cancelled: boolean;
  completedBlobs: Record<string, { blob: Blob; name: string; mimeType: string; size: number; sha256: string }>;
  verifiedChecksums: Record<string, boolean>;
}

export interface TransferEngineCallbacks {
  onIncomingOffer: (offer: TransferBatchOffer) => void;
  onTransferUpdate: (state: ActiveTransferState) => void;
  onTransferFinished: (state: ActiveTransferState) => void;
}

const TERMINAL_STATUSES = new Set<TransferStatus>(['completed', 'declined', 'cancelled', 'failed']);

export class FileTransferEngine {
  private outgoing = new Map<string, OutgoingTransferJob>();
  private batches = new Map<string, OutgoingBatchGroup>();
  private incoming = new Map<string, IncomingTransferJob>();
  private activeIncomingByPeer = new Map<string, string>();

  constructor(
    private localDevice: { deviceId: string; deviceName: string; deviceType: DeviceType },
    private callbacks: TransferEngineCallbacks
  ) {}

  async startSendBatch(params: {
    peerId: string;
    peerName: string;
    peerType?: DeviceType;
    dc: RTCDataChannel;
    queuedFiles: QueuedFile[];
    triggeredBy: 'shake' | 'tap';
  }): Promise<string> {
    return this.startBroadcastBatch({
      targets: [
        {
          peerId: params.peerId,
          peerName: params.peerName,
          peerType: params.peerType || 'desktop',
          dc: params.dc,
        },
      ],
      queuedFiles: params.queuedFiles,
      triggeredBy: params.triggeredBy,
    });
  }

  async startBroadcastBatch(params: {
    targets: BroadcastTarget[];
    queuedFiles: QueuedFile[];
    triggeredBy: 'shake' | 'tap';
  }): Promise<string> {
    const openTargets = params.targets.filter((t) => t.dc.readyState === 'open');
    if (openTargets.length === 0) {
      throw new Error('No peer DataChannels are open yet. Wait for device connections to finish.');
    }

    const batchId = `batch_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

    // Compute SHA-256 and thumbnails once for all targets
    const manifest: FileManifestItem[] = [];
    for (const q of params.queuedFiles) {
      const sha256 = q.sha256 || (await computeFileSha256(q.file));
      q.sha256 = sha256;
      const thumbnailDataUrl = await createThumbnailDataUrl(q.file);
      const totalChunks = Math.max(1, Math.ceil(q.size / CHUNK_SIZE_BYTES));
      manifest.push({
        fileId: q.id,
        name: sanitizeFilename(q.name),
        size: q.size,
        mimeType: q.mimeType || 'application/octet-stream',
        category: q.category,
        sha256,
        totalChunks,
        chunkSize: CHUNK_SIZE_BYTES,
        thumbnailDataUrl,
      });
    }

    const totalBytes = manifest.reduce((acc, item) => acc + item.size, 0);
    const now = Date.now();

    const batchGroup: OutgoingBatchGroup = {
      batchId,
      manifest,
      triggeredBy: params.triggeredBy,
      startTime: now,
      jobs: [],
      finishedNotified: false,
    };

    for (let idx = 0; idx < openTargets.length; idx++) {
      const target = openTargets[idx];
      const transferId = openTargets.length === 1 ? batchId : `${batchId}_p${idx}`;

      const job: OutgoingTransferJob = {
        transferId,
        batchId,
        peerId: target.peerId,
        peerName: target.peerName,
        peerType: target.peerType,
        queuedFiles: params.queuedFiles,
        manifest,
        dc: target.dc,
        triggeredBy: params.triggeredBy,
        status: 'awaiting_acceptance',
        paused: false,
        cancelled: false,
        acceptResolver: null,
        resumeResolver: null,
        verifyResolver: null,
        startTime: now,
        bytesSent: 0,
        totalBytes,
      };

      this.outgoing.set(transferId, job);
      batchGroup.jobs.push(job);
    }

    this.batches.set(batchId, batchGroup);
    this.emitBatchState(batchGroup);

    // Dispatch transfer offers to all connected recipients simultaneously
    for (const job of batchGroup.jobs) {
      const offer: TransferBatchOffer = {
        transferId: job.transferId,
        senderDeviceId: this.localDevice.deviceId,
        senderDeviceName: this.localDevice.deviceName,
        senderDeviceType: this.localDevice.deviceType,
        files: manifest,
        totalSize: totalBytes,
        triggeredBy: params.triggeredBy,
        createdAt: now,
      };

      this.sendControl(job.dc, {
        kind: 'transfer_offer',
        offer,
      });

      this.runOutgoingLoop(job, batchGroup).catch((err) => {
        if (!job.cancelled) {
          job.status = 'failed';
          job.errorMessage = err instanceof Error ? err.message : 'Transfer failed unexpectedly.';
          this.emitBatchState(batchGroup);
        }
        this.outgoing.delete(job.transferId);
      });
    }

    return batchId;
  }

  acceptIncomingOffer(transferId: string): void {
    const job = this.incoming.get(transferId);
    if (!job || job.cancelled) return;
    if (job.dc.readyState !== 'open') {
      const state = this.buildIncomingState(job, 'failed', 'Connection to sender was lost.');
      this.callbacks.onTransferUpdate(state);
      this.callbacks.onTransferFinished(state);
      this.incoming.delete(transferId);
      return;
    }

    job.startTime = Date.now();
    this.activeIncomingByPeer.set(job.peerId, transferId);
    this.sendControl(job.dc, { kind: 'transfer_accept', transferId });
    this.callbacks.onTransferUpdate(this.buildIncomingState(job, 'transferring'));
  }

  declineIncomingOffer(transferId: string): void {
    const job = this.incoming.get(transferId);
    if (!job) return;
    job.cancelled = true;
    this.sendControl(job.dc, {
      kind: 'transfer_decline',
      transferId,
      reason: 'Recipient declined the transfer.',
    });
    const finalState = this.buildIncomingState(job, 'declined', 'Transfer declined.');
    this.callbacks.onTransferUpdate(finalState);
    this.callbacks.onTransferFinished(finalState);
    this.cleanupIncoming(transferId);
  }

  pauseTransfer(idOrBatchId: string): void {
    const batch = this.batches.get(idOrBatchId);
    if (batch) {
      for (const out of batch.jobs) {
        if (!out.cancelled && !TERMINAL_STATUSES.has(out.status)) {
          out.paused = true;
          out.status = 'paused';
          this.sendControl(out.dc, { kind: 'transfer_pause', transferId: out.transferId });
        }
      }
      this.emitBatchState(batch);
      return;
    }

    const out = this.outgoing.get(idOrBatchId);
    if (out && !out.cancelled) {
      out.paused = true;
      out.status = 'paused';
      this.sendControl(out.dc, { kind: 'transfer_pause', transferId: out.transferId });
      const b = this.batches.get(out.batchId);
      if (b) this.emitBatchState(b);
      return;
    }

    const inc = this.incoming.get(idOrBatchId);
    if (inc && !inc.cancelled) {
      inc.paused = true;
      this.sendControl(inc.dc, { kind: 'transfer_pause', transferId: idOrBatchId });
      this.callbacks.onTransferUpdate(this.buildIncomingState(inc, 'paused'));
    }
  }

  resumeTransfer(idOrBatchId: string): void {
    const batch = this.batches.get(idOrBatchId);
    if (batch) {
      for (const out of batch.jobs) {
        if (!out.cancelled && out.paused) {
          out.paused = false;
          out.status = 'transferring';
          this.sendControl(out.dc, { kind: 'transfer_resume', transferId: out.transferId });
          out.resumeResolver?.();
          out.resumeResolver = null;
        }
      }
      this.emitBatchState(batch);
      return;
    }

    const out = this.outgoing.get(idOrBatchId);
    if (out && !out.cancelled) {
      out.paused = false;
      out.status = 'transferring';
      this.sendControl(out.dc, { kind: 'transfer_resume', transferId: out.transferId });
      out.resumeResolver?.();
      out.resumeResolver = null;
      const b = this.batches.get(out.batchId);
      if (b) this.emitBatchState(b);
      return;
    }

    const inc = this.incoming.get(idOrBatchId);
    if (inc && !inc.cancelled) {
      inc.paused = false;
      this.sendControl(inc.dc, { kind: 'transfer_resume', transferId: idOrBatchId });
      this.callbacks.onTransferUpdate(this.buildIncomingState(inc, 'transferring'));
    }
  }

  cancelTransfer(idOrBatchId: string): void {
    const batch = this.batches.get(idOrBatchId);
    if (batch) {
      for (const out of batch.jobs) {
        if (!out.cancelled && !TERMINAL_STATUSES.has(out.status)) {
          out.cancelled = true;
          out.paused = false;
          out.status = 'cancelled';
          out.errorMessage = 'Cancelled by sender.';
          out.acceptResolver?.(false, 'Cancelled by sender.');
          out.resumeResolver?.();
          out.verifyResolver?.(false, 'Cancelled by sender.');
          this.sendControl(out.dc, { kind: 'transfer_cancel', transferId: out.transferId });
          this.outgoing.delete(out.transferId);
        }
      }
      this.emitBatchState(batch);
      return;
    }

    const out = this.outgoing.get(idOrBatchId);
    if (out) {
      out.cancelled = true;
      out.paused = false;
      out.status = 'cancelled';
      out.errorMessage = 'Transfer cancelled.';
      out.acceptResolver?.(false, 'Cancelled by sender.');
      out.resumeResolver?.();
      out.verifyResolver?.(false, 'Cancelled by sender.');
      this.sendControl(out.dc, { kind: 'transfer_cancel', transferId: out.transferId });
      this.outgoing.delete(idOrBatchId);
      const b = this.batches.get(out.batchId);
      if (b) this.emitBatchState(b);
      return;
    }

    const inc = this.incoming.get(idOrBatchId);
    if (inc) {
      inc.cancelled = true;
      this.sendControl(inc.dc, { kind: 'transfer_cancel', transferId: idOrBatchId });
      const finalState = this.buildIncomingState(inc, 'cancelled', 'Transfer cancelled.');
      this.callbacks.onTransferUpdate(finalState);
      this.callbacks.onTransferFinished(finalState);
      this.cleanupIncoming(idOrBatchId);
    }
  }

  handleControlMessage(peerId: string, msg: Record<string, unknown>): void {
    const kind = String(msg.kind || '');

    if (kind === 'transfer_offer' && msg.offer) {
      const offer = msg.offer as TransferBatchOffer;
      const dc = this.getPeerChannelFromIncoming?.(peerId);
      if (!dc) return;

      const filesMap = new Map<number, IncomingFileAccumulator>();
      offer.files.forEach((item, index) => {
        filesMap.set(index, {
          manifest: item,
          chunks: [],
          receivedBytes: 0,
          receivedChunkCount: 0,
          hasher: new IncrementalSha256(),
        });
      });

      const job: IncomingTransferJob = {
        offer,
        peerId,
        dc,
        files: filesMap,
        currentFileIndex: 0,
        receivedTotalBytes: 0,
        startTime: Date.now(),
        paused: false,
        cancelled: false,
        completedBlobs: {},
        verifiedChecksums: {},
      };
      this.incoming.set(offer.transferId, job);
      this.callbacks.onIncomingOffer(offer);
      return;
    }

    const transferId = String(msg.transferId || '');
    if (!transferId) return;

    if (kind === 'transfer_accept') {
      const out = this.outgoing.get(transferId);
      out?.acceptResolver?.(true);
      if (out) out.acceptResolver = null;
      return;
    }

    if (kind === 'transfer_decline') {
      const out = this.outgoing.get(transferId);
      const reason = String(msg.reason || 'Transfer declined by recipient.');
      out?.acceptResolver?.(false, reason);
      if (out) out.acceptResolver = null;
      return;
    }

    if (kind === 'transfer_pause') {
      const out = this.outgoing.get(transferId);
      if (out) {
        out.paused = true;
        out.status = 'paused';
        const b = this.batches.get(out.batchId);
        if (b) this.emitBatchState(b);
      }
      const inc = this.incoming.get(transferId);
      if (inc) {
        inc.paused = true;
        this.callbacks.onTransferUpdate(this.buildIncomingState(inc, 'paused'));
      }
      return;
    }

    if (kind === 'transfer_resume') {
      const out = this.outgoing.get(transferId);
      if (out) {
        out.paused = false;
        out.status = 'transferring';
        out.resumeResolver?.();
        out.resumeResolver = null;
        const b = this.batches.get(out.batchId);
        if (b) this.emitBatchState(b);
      }
      const inc = this.incoming.get(transferId);
      if (inc) {
        inc.paused = false;
        this.callbacks.onTransferUpdate(this.buildIncomingState(inc, 'transferring'));
      }
      return;
    }

    if (kind === 'transfer_cancel') {
      const out = this.outgoing.get(transferId);
      if (out && !out.cancelled) {
        out.cancelled = true;
        out.status = 'cancelled';
        out.errorMessage = 'Cancelled by recipient.';
        out.acceptResolver?.(false, 'Cancelled by recipient.');
        out.resumeResolver?.();
        out.verifyResolver?.(false, 'Cancelled by recipient.');
        this.outgoing.delete(transferId);
        const b = this.batches.get(out.batchId);
        if (b) this.emitBatchState(b);
      }
      const inc = this.incoming.get(transferId);
      if (inc && !inc.cancelled) {
        inc.cancelled = true;
        const finalState = this.buildIncomingState(inc, 'cancelled', 'Cancelled by sender.');
        this.callbacks.onTransferUpdate(finalState);
        this.callbacks.onTransferFinished(finalState);
        this.cleanupIncoming(transferId);
      }
      return;
    }

    if (kind === 'file_start') {
      const inc = this.incoming.get(transferId);
      if (inc && typeof msg.fileIndex === 'number') {
        inc.currentFileIndex = msg.fileIndex;
        this.callbacks.onTransferUpdate(this.buildIncomingState(inc, 'transferring'));
      }
      return;
    }

    if (kind === 'file_complete') {
      const inc = this.incoming.get(transferId);
      if (!inc || typeof msg.fileIndex !== 'number') return;
      this.finalizeIncomingFile(inc, msg.fileIndex);
      return;
    }

    if (kind === 'transfer_verified') {
      const out = this.outgoing.get(transferId);
      if (out) {
        out.verifyResolver?.(Boolean(msg.verified), msg.reason ? String(msg.reason) : undefined);
        out.verifyResolver = null;
      }
    }
  }

  handleBinaryMessage(peerId: string, buffer: ArrayBuffer): void {
    const transferId = this.activeIncomingByPeer.get(peerId);
    if (!transferId) return;
    const job = this.incoming.get(transferId);
    if (!job || job.cancelled || buffer.byteLength < HEADER_BYTES) return;

    const view = new DataView(buffer);
    if (view.getUint32(0, false) !== MAGIC_HEADER) return;

    const fileIndex = view.getUint16(4, false);
    const acc = job.files.get(fileIndex);
    if (!acc) return;

    const payload = new Uint8Array(buffer, HEADER_BYTES);
    if (payload.byteLength > 0) {
      acc.chunks.push(payload);
      acc.receivedBytes += payload.byteLength;
      acc.hasher.update(payload);
      job.receivedTotalBytes += payload.byteLength;
    }
    acc.receivedChunkCount += 1;

    if (acc.receivedChunkCount % 4 === 0 || acc.receivedBytes >= acc.manifest.size) {
      this.callbacks.onTransferUpdate(this.buildIncomingState(job, job.paused ? 'paused' : 'transferring'));
    }
  }

  handlePeerDisconnected(peerId: string): void {
    for (const [id, out] of this.outgoing.entries()) {
      if (out.peerId === peerId && !out.cancelled && !TERMINAL_STATUSES.has(out.status)) {
        out.cancelled = true;
        out.status = 'failed';
        out.errorMessage = 'Connection interrupted before transfer finished.';
        out.acceptResolver?.(false, out.errorMessage);
        out.resumeResolver?.();
        out.verifyResolver?.(false, out.errorMessage);
        this.outgoing.delete(id);
        const b = this.batches.get(out.batchId);
        if (b) this.emitBatchState(b);
      }
    }

    for (const [id, inc] of this.incoming.entries()) {
      if (inc.peerId === peerId && !inc.cancelled) {
        inc.cancelled = true;
        const finalState = this.buildIncomingState(inc, 'failed', 'Sender disconnected before transfer completed.');
        this.callbacks.onTransferUpdate(finalState);
        this.callbacks.onTransferFinished(finalState);
        this.cleanupIncoming(id);
      }
    }
  }

  private getPeerChannelFromIncoming: ((peerId: string) => RTCDataChannel | null) | null = null;
  bindChannelLookup(fn: (peerId: string) => RTCDataChannel | null): void {
    this.getPeerChannelFromIncoming = fn;
  }

  private async runOutgoingLoop(job: OutgoingTransferJob, batchGroup: OutgoingBatchGroup): Promise<void> {
    const accepted = await new Promise<boolean>((resolve) => {
      const timeout = window.setTimeout(() => {
        if (job.acceptResolver) {
          job.acceptResolver(false, 'Recipient did not respond in time.');
          job.acceptResolver = null;
        }
      }, 90_000);

      job.acceptResolver = (ok, reason) => {
        window.clearTimeout(timeout);
        if (!ok && reason) {
          const isDecline = reason.toLowerCase().includes('declined');
          job.status = isDecline ? 'declined' : 'failed';
          job.errorMessage = reason;
          this.emitBatchState(batchGroup);
        }
        resolve(ok);
      };
    });

    if (!accepted || job.cancelled) {
      this.outgoing.delete(job.transferId);
      return;
    }

    job.startTime = Date.now();
    job.status = 'transferring';
    this.emitBatchState(batchGroup);

    for (let fileIndex = 0; fileIndex < job.queuedFiles.length; fileIndex++) {
      if (job.cancelled) return;
      const queued = job.queuedFiles[fileIndex];

      this.sendControl(job.dc, {
        kind: 'file_start',
        transferId: job.transferId,
        fileIndex,
      });

      if (queued.size === 0) {
        const packet = this.packChunk(fileIndex, 0, new ArrayBuffer(0));
        await this.sendWithBackpressure(job.dc, packet, job);
      } else {
        let offset = 0;
        let chunkIndex = 0;
        while (offset < queued.size) {
          if (job.cancelled) return;

          if (job.paused) {
            await new Promise<void>((resolve) => {
              job.resumeResolver = resolve;
            });
            if (job.cancelled) return;
          }

          const end = Math.min(offset + CHUNK_SIZE_BYTES, queued.size);
          const sliceBuf = await queued.file.slice(offset, end).arrayBuffer();
          const packet = this.packChunk(fileIndex, chunkIndex, sliceBuf);

          await this.sendWithBackpressure(job.dc, packet, job);

          offset = end;
          chunkIndex += 1;
          job.bytesSent += sliceBuf.byteLength;

          if (chunkIndex % 6 === 0 || offset >= queued.size) {
            this.emitBatchState(batchGroup, fileIndex);
          }
        }
      }

      this.sendControl(job.dc, {
        kind: 'file_complete',
        transferId: job.transferId,
        fileIndex,
      });
    }

    job.status = 'verifying';
    this.emitBatchState(batchGroup, job.manifest.length - 1);

    const verified = await new Promise<{ ok: boolean; reason?: string }>((resolve) => {
      const timeout = window.setTimeout(() => {
        resolve({ ok: false, reason: 'Recipient verification timed out.' });
      }, 30_000);

      job.verifyResolver = (ok, reason) => {
        window.clearTimeout(timeout);
        resolve({ ok, reason });
      };
    });

    if (job.cancelled) return;

    if (verified.ok) {
      job.status = 'completed';
    } else {
      job.status = 'failed';
      job.errorMessage = verified.reason || 'Integrity checksum verification failed on recipient device.';
    }

    this.emitBatchState(batchGroup, job.manifest.length - 1);
    this.outgoing.delete(job.transferId);
  }

  private finalizeIncomingFile(job: IncomingTransferJob, fileIndex: number): void {
    const acc = job.files.get(fileIndex);
    if (!acc || job.cancelled) return;

    const computedSha = acc.hasher.digestHex();
    const sizeMatches = acc.receivedBytes === acc.manifest.size;
    const hashMatches = computedSha === acc.manifest.sha256;

    if (!sizeMatches || !hashMatches) {
      const reason = !sizeMatches
        ? `File size mismatch for ${acc.manifest.name}.`
        : `Checksum verification failed for ${acc.manifest.name}.`;
      this.sendControl(job.dc, {
        kind: 'transfer_verified',
        transferId: job.offer.transferId,
        verified: false,
        reason,
      });
      const failedState = this.buildIncomingState(job, 'failed', reason);
      this.callbacks.onTransferUpdate(failedState);
      this.callbacks.onTransferFinished(failedState);
      this.cleanupIncoming(job.offer.transferId);
      return;
    }

    const blobParts = acc.chunks.map((c) => {
      const copy = new Uint8Array(c.byteLength);
      copy.set(c);
      return copy.buffer;
    });
    const blob = new Blob(blobParts, {
      type: acc.manifest.mimeType || 'application/octet-stream',
    });
    acc.chunks = [];

    job.verifiedChecksums[acc.manifest.fileId] = true;
    job.completedBlobs[acc.manifest.fileId] = {
      blob,
      name: acc.manifest.name,
      mimeType: acc.manifest.mimeType,
      size: acc.manifest.size,
      sha256: computedSha,
    };

    const allCompleted = Object.keys(job.completedBlobs).length === job.offer.files.length;
    if (allCompleted) {
      this.sendControl(job.dc, {
        kind: 'transfer_verified',
        transferId: job.offer.transferId,
        verified: true,
      });
      const completedState = this.buildIncomingState(job, 'completed');
      this.callbacks.onTransferUpdate(completedState);
      this.callbacks.onTransferFinished(completedState);
      this.cleanupIncoming(job.offer.transferId);
    } else {
      this.callbacks.onTransferUpdate(this.buildIncomingState(job, 'verifying'));
    }
  }

  private cleanupIncoming(transferId: string): void {
    const job = this.incoming.get(transferId);
    if (job && this.activeIncomingByPeer.get(job.peerId) === transferId) {
      this.activeIncomingByPeer.delete(job.peerId);
    }
    this.incoming.delete(transferId);
  }

  private packChunk(fileIndex: number, chunkIndex: number, payload: ArrayBuffer): ArrayBuffer {
    const packet = new ArrayBuffer(HEADER_BYTES + payload.byteLength);
    const view = new DataView(packet);
    view.setUint32(0, MAGIC_HEADER, false);
    view.setUint16(4, fileIndex, false);
    view.setUint32(6, chunkIndex, false);
    view.setUint16(10, 0, false);
    if (payload.byteLength > 0) {
      new Uint8Array(packet, HEADER_BYTES).set(new Uint8Array(payload));
    }
    return packet;
  }

  private async sendWithBackpressure(dc: RTCDataChannel, packet: ArrayBuffer, job: OutgoingTransferJob): Promise<void> {
    if (dc.readyState !== 'open') {
      throw new Error('DataChannel closed during transfer.');
    }
    if (dc.bufferedAmount > MAX_BUFFERED_BYTES) {
      await new Promise<void>((resolve, reject) => {
        const onLow = () => {
          cleanup();
          resolve();
        };
        const onClose = () => {
          cleanup();
          reject(new Error('Peer connection closed during transfer.'));
        };
        const checkInterval = window.setInterval(() => {
          if (job.cancelled) {
            cleanup();
            resolve();
          } else if (dc.bufferedAmount <= 256 * 1024) {
            cleanup();
            resolve();
          }
        }, 50);
        const cleanup = () => {
          window.clearInterval(checkInterval);
          dc.removeEventListener('bufferedamountlow', onLow);
          dc.removeEventListener('close', onClose);
        };
        dc.addEventListener('bufferedamountlow', onLow, { once: true });
        dc.addEventListener('close', onClose, { once: true });
      });
    }
    if (job.cancelled) return;
    dc.send(packet);
  }

  private sendControl(dc: RTCDataChannel, payload: Record<string, unknown>): void {
    if (dc.readyState === 'open') {
      dc.send(JSON.stringify(payload));
    }
  }

  private emitBatchState(batchGroup: OutgoingBatchGroup, currentFileIndex = 0): void {
    const jobs = batchGroup.jobs;
    if (jobs.length === 0) return;

    const totalAggregateBytes = jobs.reduce((acc, j) => acc + j.totalBytes, 0);
    const sentAggregateBytes = jobs.reduce((acc, j) => acc + j.bytesSent, 0);
    const elapsedSec = Math.max(0.1, (Date.now() - batchGroup.startTime) / 1000);

    const anyTransferring = jobs.some((j) => j.status === 'transferring');
    const anyVerifying = jobs.some((j) => j.status === 'verifying');
    const anyWaiting = jobs.some((j) => j.status === 'awaiting_acceptance');
    const anyPaused = jobs.some((j) => j.status === 'paused');
    const allTerminal = jobs.every((j) => TERMINAL_STATUSES.has(j.status));
    const completedCount = jobs.filter((j) => j.status === 'completed').length;
    const declinedCount = jobs.filter((j) => j.status === 'declined').length;
    const cancelledCount = jobs.filter((j) => j.status === 'cancelled').length;

    let status: TransferStatus = 'awaiting_acceptance';
    if (allTerminal) {
      if (completedCount > 0) status = 'completed';
      else if (cancelledCount === jobs.length) status = 'cancelled';
      else if (declinedCount === jobs.length) status = 'declined';
      else status = 'failed';
    } else if (anyTransferring) {
      status = 'transferring';
    } else if (anyVerifying) {
      status = 'verifying';
    } else if (anyPaused && !anyWaiting) {
      status = 'paused';
    } else if (anyWaiting) {
      status = 'awaiting_acceptance';
    }

    const speed =
      status === 'transferring' || status === 'verifying' || status === 'completed'
        ? sentAggregateBytes / elapsedSec
        : 0;
    const remaining = Math.max(0, totalAggregateBytes - sentAggregateBytes);
    const eta = speed > 0 ? remaining / speed : null;

    const recipients: BroadcastRecipientState[] = jobs.map((j) => ({
      peerDeviceId: j.peerId,
      peerDeviceName: j.peerName,
      peerDeviceType: j.peerType,
      status: j.status,
      bytesTransferred: j.bytesSent,
      totalBytes: j.totalBytes,
      errorMessage: j.errorMessage,
    }));

    const isSingle = jobs.length === 1;
    const verifiedChecksums: Record<string, boolean> = {};
    if (completedCount > 0) {
      batchGroup.manifest.forEach((m) => {
        verifiedChecksums[m.fileId] = true;
      });
    }

    const firstError = jobs.find((j) => Boolean(j.errorMessage))?.errorMessage;
    const state: ActiveTransferState = {
      transferId: batchGroup.batchId,
      direction: 'sending',
      peerDeviceId: isSingle ? jobs[0].peerId : 'broadcast',
      peerDeviceName: isSingle ? jobs[0].peerName : `${jobs.length} devices`,
      files: batchGroup.manifest,
      currentFileIndex,
      bytesTransferred: sentAggregateBytes,
      totalBytes: totalAggregateBytes,
      speedBytesPerSec: speed,
      etaSeconds: eta,
      status,
      triggeredBy: batchGroup.triggeredBy,
      errorMessage: allTerminal && completedCount === 0 ? firstError : undefined,
      verifiedChecksums,
      receivedBlobs: {},
      recipients: jobs.length > 1 ? recipients : undefined,
    };

    this.callbacks.onTransferUpdate(state);

    if (allTerminal && !batchGroup.finishedNotified) {
      batchGroup.finishedNotified = true;
      this.callbacks.onTransferFinished(state);
      this.batches.delete(batchGroup.batchId);
    }
  }

  private buildIncomingState(
    job: IncomingTransferJob,
    status: ActiveTransferState['status'],
    errorMessage?: string
  ): ActiveTransferState {
    const elapsedSec = Math.max(0.1, (Date.now() - job.startTime) / 1000);
    const speed =
      status === 'transferring' || status === 'verifying' || status === 'completed'
        ? job.receivedTotalBytes / elapsedSec
        : 0;
    const remaining = Math.max(0, job.offer.totalSize - job.receivedTotalBytes);
    const eta = speed > 0 ? remaining / speed : null;

    return {
      transferId: job.offer.transferId,
      direction: 'receiving',
      peerDeviceId: job.peerId,
      peerDeviceName: job.offer.senderDeviceName,
      files: job.offer.files,
      currentFileIndex: job.currentFileIndex,
      bytesTransferred: job.receivedTotalBytes,
      totalBytes: job.offer.totalSize,
      speedBytesPerSec: speed,
      etaSeconds: eta,
      status,
      triggeredBy: job.offer.triggeredBy,
      errorMessage,
      verifiedChecksums: { ...job.verifiedChecksums },
      receivedBlobs: { ...job.completedBlobs },
    };
  }
}
