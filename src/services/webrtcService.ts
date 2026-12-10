import { DeviceType } from '../types/vortexx';
import {
  compactCandidates,
  decodeOfflineToken,
  encodeOfflineToken,
  extractSummaryFromSdp,
  OfflineSignalPacket,
  reconstructSdpFromPacket,
} from './offlineSignaling';
import { SignalingService } from './signalingService';

export interface PeerConnectionEvents {
  onStateChange: (peerId: string, state: RTCPeerConnectionState | 'channel-open', usingRelay?: boolean) => void;
  onDataChannelReady: (peerId: string, channel: RTCDataChannel) => void;
  onBinaryMessage: (peerId: string, data: ArrayBuffer) => void;
  onControlMessage: (peerId: string, msg: Record<string, unknown>) => void;
  onPeerError: (peerId: string, message: string) => void;
}

interface ManagedPeer {
  peerId: string;
  pc: RTCPeerConnection;
  dc: RTCDataChannel | null;
  makingOffer: boolean;
  ignoreOffer: boolean;
  pendingCandidates: RTCIceCandidateInit[];
  iceRestarts: number;
  usingRelay: boolean;
  offlineCandidates: string[];
  isOfflineDirect?: boolean;
  disconnectRecoveryTimer?: number | null;
}

export class WebRTCService {
  private peers = new Map<string, ManagedPeer>();
  private connectingLocks = new Map<string, Promise<void>>();
  private signalQueues = new Map<string, Promise<void>>();
  private iceServers: RTCIceServer[] = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }];
  private hasTurnRelay = false;
  private iceLoaded = false;
  private iceLoadPromise: Promise<{ hasTurnRelay: boolean }> | null = null;

  constructor(
    private localDeviceId: string,
    private signaling: SignalingService,
    private events: PeerConnectionEvents
  ) {}

  async loadIceServers(): Promise<{ hasTurnRelay: boolean }> {
    if (this.iceLoaded) return { hasTurnRelay: this.hasTurnRelay };
    if (this.iceLoadPromise) return this.iceLoadPromise;

    this.iceLoadPromise = (async () => {
      try {
        const res = await fetch('/api/ice-servers');
        if (res.ok) {
          const data = (await res.json()) as { iceServers?: RTCIceServer[]; hasTurnRelay?: boolean };
          if (Array.isArray(data.iceServers) && data.iceServers.length > 0) {
            this.iceServers = data.iceServers;
          }
          this.hasTurnRelay = Boolean(data.hasTurnRelay);
        }
      } catch {
        // Fallback to default STUN servers
      }
      this.iceLoaded = true;
      this.iceLoadPromise = null;
      return { hasTurnRelay: this.hasTurnRelay };
    })();

    return this.iceLoadPromise;
  }

  isTurnConfigured(): boolean {
    return this.hasTurnRelay;
  }

  getDataChannel(peerId: string): RTCDataChannel | null {
    return this.peers.get(peerId)?.dc ?? null;
  }

  async connectToPeer(remotePeerId: string, initiateOffer: boolean): Promise<void> {
    const existingLock = this.connectingLocks.get(remotePeerId);
    if (existingLock) {
      await existingLock;
      return;
    }

    const connectTask = this.doConnectToPeer(remotePeerId, initiateOffer).finally(() => {
      this.connectingLocks.delete(remotePeerId);
    });
    this.connectingLocks.set(remotePeerId, connectTask);
    await connectTask;
  }

  private async doConnectToPeer(remotePeerId: string, initiateOffer: boolean): Promise<void> {
    if (!this.iceLoaded) {
      await this.loadIceServers();
    }

    let managed = this.peers.get(remotePeerId);
    if (managed && managed.pc.connectionState !== 'failed' && managed.pc.connectionState !== 'closed') {
      return;
    }

    if (managed) {
      this.closePeer(remotePeerId);
    }

    const pc = new RTCPeerConnection({
      iceServers: this.iceServers,
      iceCandidatePoolSize: 2,
      bundlePolicy: 'max-bundle',
    });

    managed = {
      peerId: remotePeerId,
      pc,
      dc: null,
      makingOffer: false,
      ignoreOffer: false,
      pendingCandidates: [],
      iceRestarts: 0,
      usingRelay: false,
      offlineCandidates: [],
    };

    this.peers.set(remotePeerId, managed);

    pc.onicecandidate = ({ candidate }) => {
      if (candidate && this.peers.get(remotePeerId) === managed) {
        this.signaling.send({
          type: 'signal',
          targetDeviceId: remotePeerId,
          payload: {
            kind: 'ice-candidate',
            candidate: candidate.toJSON(),
          },
        });
      }
    };

    pc.onnegotiationneeded = async () => {
      if (!managed || this.peers.get(remotePeerId) !== managed) return;
      if (pc.signalingState !== 'stable') return;
      try {
        managed.makingOffer = true;
        await pc.setLocalDescription();
        if (pc.localDescription && this.peers.get(remotePeerId) === managed) {
          this.signaling.send({
            type: 'signal',
            targetDeviceId: remotePeerId,
            payload: {
              kind: 'offer',
              sdp: pc.localDescription.toJSON(),
            },
          });
        }
      } catch {
        this.events.onPeerError(remotePeerId, 'Failed to negotiate peer connection.');
      } finally {
        managed.makingOffer = false;
      }
    };

    pc.onconnectionstatechange = async () => {
      if (!managed) return;
      const state = pc.connectionState;
      const currentPeerId = managed.peerId;
      if (state === 'connected') {
        if (managed.disconnectRecoveryTimer) {
          window.clearTimeout(managed.disconnectRecoveryTimer);
          managed.disconnectRecoveryTimer = null;
        }
        managed.usingRelay = await this.detectRelayUsage(pc);
        if (managed.dc?.readyState === 'open') {
          this.events.onStateChange(currentPeerId, 'channel-open', managed.usingRelay);
        } else {
          this.events.onStateChange(currentPeerId, 'connected', managed.usingRelay);
        }
      } else if (state === 'disconnected') {
        this.events.onStateChange(currentPeerId, state, managed.usingRelay);
        if (!managed.isOfflineDirect && !managed.disconnectRecoveryTimer) {
          managed.disconnectRecoveryTimer = window.setTimeout(() => {
            managed.disconnectRecoveryTimer = null;
            if (managed.pc.connectionState === 'disconnected' && managed.iceRestarts < 2) {
              managed.iceRestarts += 1;
              try {
                managed.pc.restartIce();
              } catch {
                // Ignore
              }
            }
          }, 3500);
        }
      } else if (state === 'failed') {
        if (managed.disconnectRecoveryTimer) {
          window.clearTimeout(managed.disconnectRecoveryTimer);
          managed.disconnectRecoveryTimer = null;
        }
        if (managed.iceRestarts < 2 && !managed.isOfflineDirect) {
          managed.iceRestarts += 1;
          try {
            pc.restartIce();
          } catch {
            // Ignore
          }
        } else {
          this.events.onStateChange(currentPeerId, 'failed', false);
          this.events.onPeerError(
            currentPeerId,
            managed.isOfflineDirect
              ? 'Offline direct link failed. Make sure both devices are on the same Wi-Fi or mobile hotspot and generate a fresh QR code.'
              : this.hasTurnRelay
                ? 'Direct and relay peer connections could not be established. Check firewall or network access.'
                : 'Direct peer-to-peer connection failed across networks. Configure a TURN relay server or connect both devices to the same Wi-Fi.'
          );
        }
      } else {
        this.events.onStateChange(currentPeerId, state, managed.usingRelay);
      }
    };

    pc.ondatachannel = (event) => {
      if (!managed) return;
      this.attachDataChannel(managed, event.channel);
    };

    if (initiateOffer) {
      const dc = pc.createDataChannel('vortexx-transfer', {
        ordered: true,
      });
      this.attachDataChannel(managed, dc);
    }
  }

  private createOfflineManagedPeer(peerId: string): ManagedPeer {
    if (this.peers.has(peerId)) {
      this.closePeer(peerId);
    }

    const pc = new RTCPeerConnection({
      iceServers: [],
      iceCandidatePoolSize: 2,
      bundlePolicy: 'max-bundle',
    });

    const managed: ManagedPeer = {
      peerId,
      pc,
      dc: null,
      makingOffer: false,
      ignoreOffer: false,
      pendingCandidates: [],
      iceRestarts: 0,
      usingRelay: false,
      offlineCandidates: [],
      isOfflineDirect: true,
    };

    this.peers.set(peerId, managed);

    pc.onicecandidate = ({ candidate }) => {
      if (candidate && candidate.candidate) {
        managed.offlineCandidates.push(candidate.candidate);
      }
    };

    pc.onconnectionstatechange = async () => {
      const currentPeerId = managed.peerId;
      const state = pc.connectionState;
      if (state === 'connected') {
        managed.usingRelay = false;
        if (managed.dc?.readyState === 'open') {
          this.events.onStateChange(currentPeerId, 'channel-open', false);
        } else {
          this.events.onStateChange(currentPeerId, 'connected', false);
        }
      } else if (state === 'failed') {
        this.events.onStateChange(currentPeerId, 'failed', false);
        this.events.onPeerError(
          currentPeerId,
          'Offline direct peer link failed. Verify both devices share the same Wi-Fi or hotspot and pair again.'
        );
      } else {
        this.events.onStateChange(currentPeerId, state, false);
      }
    };

    pc.ondatachannel = (event) => {
      this.attachDataChannel(managed, event.channel);
    };

    return managed;
  }

  private waitForLocalIceGathering(managed: ManagedPeer, maxMs = 1200): Promise<void> {
    const { pc } = managed;
    if (pc.iceGatheringState === 'complete') {
      return Promise.resolve();
    }

    return new Promise((resolve) => {
      let settled = false;
      let quickTimer: number | null = null;
      const finish = () => {
        if (settled) return;
        settled = true;
        pc.removeEventListener('icegatheringstatechange', onState);
        pc.removeEventListener('icecandidate', onCand);
        window.clearTimeout(hardTimer);
        if (quickTimer !== null) window.clearTimeout(quickTimer);
        resolve();
      };

      const onState = () => {
        if (pc.iceGatheringState === 'complete') finish();
      };

      const onCand = (ev: RTCPeerConnectionIceEvent) => {
        if (!ev.candidate) {
          finish();
          return;
        }
        if (quickTimer === null && managed.offlineCandidates.length >= 1) {
          quickTimer = window.setTimeout(finish, 350);
        }
      };

      const hardTimer = window.setTimeout(finish, maxMs);
      pc.addEventListener('icegatheringstatechange', onState);
      pc.addEventListener('icecandidate', onCand);
    });
  }

  async createOfflineOffer(localMeta: {
    deviceName: string;
    deviceType: DeviceType;
  }): Promise<{ tempPeerId: string; token: string }> {
    const tempPeerId = `offline_pending_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    const managed = this.createOfflineManagedPeer(tempPeerId);
    const dc = managed.pc.createDataChannel('vortexx-transfer', { ordered: true });
    this.attachDataChannel(managed, dc);

    const offer = await managed.pc.createOffer();
    await managed.pc.setLocalDescription(offer);
    await this.waitForLocalIceGathering(managed);

    const localSdp = managed.pc.localDescription?.sdp || offer.sdp || '';
    const summary = extractSummaryFromSdp(localSdp);
    const candidates = compactCandidates([...summary.candidates, ...managed.offlineCandidates]);

    const packet: OfflineSignalPacket = {
      k: 'O',
      d: this.localDeviceId,
      n: localMeta.deviceName.slice(0, 48),
      t: localMeta.deviceType,
      u: summary.ufrag,
      p: summary.pwd,
      f: summary.fingerprint,
      s: summary.setup,
      m: summary.mid,
      sp: summary.sctpPort,
      mm: summary.maxMessageSize,
      c: candidates,
    };

    const token = await encodeOfflineToken(packet);
    return { tempPeerId, token };
  }

  async acceptOfflineOfferAndCreateAnswer(
    offerToken: string,
    localMeta: { deviceName: string; deviceType: DeviceType }
  ): Promise<{
    remotePeer: { deviceId: string; deviceName: string; deviceType: DeviceType };
    answerToken: string;
  }> {
    const packet = await decodeOfflineToken(offerToken);
    if (!packet || packet.k !== 'O') {
      throw new Error('Invalid offline Offer QR code.');
    }

    const remotePeerId = packet.d;
    const managed = this.createOfflineManagedPeer(remotePeerId);
    const remoteSdp = reconstructSdpFromPacket(packet);

    await managed.pc.setRemoteDescription(new RTCSessionDescription({ type: 'offer', sdp: remoteSdp }));

    const answer = await managed.pc.createAnswer();
    await managed.pc.setLocalDescription(answer);
    await this.waitForLocalIceGathering(managed);

    const localSdp = managed.pc.localDescription?.sdp || answer.sdp || '';
    const summary = extractSummaryFromSdp(localSdp);
    const candidates = compactCandidates([...summary.candidates, ...managed.offlineCandidates]);

    const answerPacket: OfflineSignalPacket = {
      k: 'A',
      d: this.localDeviceId,
      n: localMeta.deviceName.slice(0, 48),
      t: localMeta.deviceType,
      u: summary.ufrag,
      p: summary.pwd,
      f: summary.fingerprint,
      s: summary.setup,
      m: summary.mid,
      sp: summary.sctpPort,
      mm: summary.maxMessageSize,
      c: candidates,
    };

    const answerToken = await encodeOfflineToken(answerPacket);
    return {
      remotePeer: {
        deviceId: packet.d,
        deviceName: packet.n,
        deviceType: packet.t,
      },
      answerToken,
    };
  }

  async finalizeOfflineAnswer(
    tempPeerId: string,
    answerToken: string
  ): Promise<{ remotePeer: { deviceId: string; deviceName: string; deviceType: DeviceType } }> {
    const packet = await decodeOfflineToken(answerToken);
    if (!packet || packet.k !== 'A') {
      throw new Error('Invalid offline Answer QR code. Ask the other device to show its Step 2 Answer QR.');
    }

    const managed = this.peers.get(tempPeerId);
    if (!managed) {
      throw new Error('Offline pairing session expired. Generate a fresh Offline Offer QR.');
    }

    // Re-key managed peer from temporary slot ID to the remote device's real ID
    if (packet.d !== tempPeerId) {
      if (this.peers.has(packet.d)) {
        this.closePeer(packet.d);
      }
      this.peers.delete(tempPeerId);
      managed.peerId = packet.d;
      this.peers.set(packet.d, managed);
    }

    const remoteSdp = reconstructSdpFromPacket(packet);
    await managed.pc.setRemoteDescription(new RTCSessionDescription({ type: 'answer', sdp: remoteSdp }));

    return {
      remotePeer: {
        deviceId: packet.d,
        deviceName: packet.n,
        deviceType: packet.t,
      },
    };
  }

  handleSignal(
    fromPeerId: string,
    payload: {
      kind: 'offer' | 'answer' | 'ice-candidate';
      sdp?: RTCSessionDescriptionInit;
      candidate?: RTCIceCandidateInit;
    }
  ): Promise<void> {
    const prev = this.signalQueues.get(fromPeerId) ?? Promise.resolve();
    const next = prev
      .catch(() => {})
      .then(() => this.processSignal(fromPeerId, payload))
      .finally(() => {
        if (this.signalQueues.get(fromPeerId) === next) {
          this.signalQueues.delete(fromPeerId);
        }
      });
    this.signalQueues.set(fromPeerId, next);
    return next;
  }

  private async processSignal(
    fromPeerId: string,
    payload: {
      kind: 'offer' | 'answer' | 'ice-candidate';
      sdp?: RTCSessionDescriptionInit;
      candidate?: RTCIceCandidateInit;
    }
  ): Promise<void> {
    const existing = this.peers.get(fromPeerId);
    if (
      existing &&
      payload.kind === 'offer' &&
      (existing.pc.connectionState === 'failed' ||
        existing.pc.connectionState === 'closed' ||
        existing.pc.connectionState === 'disconnected' ||
        existing.dc?.readyState === 'closed')
    ) {
      this.closePeer(fromPeerId);
    }

    if (!this.peers.has(fromPeerId)) {
      await this.connectToPeer(fromPeerId, false);
    }

    const managed = this.peers.get(fromPeerId);
    if (!managed) return;
    const { pc } = managed;
    const polite = this.localDeviceId < fromPeerId;

    try {
      if (payload.kind === 'offer' && payload.sdp) {
        const offerCollision = managed.makingOffer || pc.signalingState !== 'stable';
        managed.ignoreOffer = !polite && offerCollision;
        if (managed.ignoreOffer) return;

        await pc.setRemoteDescription(new RTCSessionDescription(payload.sdp));
        await this.flushCandidates(managed);

        await pc.setLocalDescription();
        if (pc.localDescription) {
          this.signaling.send({
            type: 'signal',
            targetDeviceId: fromPeerId,
            payload: {
              kind: 'answer',
              sdp: pc.localDescription.toJSON(),
            },
          });
        }
      } else if (payload.kind === 'answer' && payload.sdp) {
        if (pc.signalingState === 'have-local-offer') {
          await pc.setRemoteDescription(new RTCSessionDescription(payload.sdp));
          await this.flushCandidates(managed);
        }
      } else if (payload.kind === 'ice-candidate' && payload.candidate) {
        if (!pc.remoteDescription) {
          managed.pendingCandidates.push(payload.candidate);
        } else {
          try {
            await pc.addIceCandidate(new RTCIceCandidate(payload.candidate));
          } catch {
            if (!managed.ignoreOffer) {
              // Non-fatal candidate error
            }
          }
        }
      }
    } catch {
      this.events.onPeerError(fromPeerId, 'WebRTC signaling handshake failed. Retrying connection...');
    }
  }

  closePeer(peerId: string): void {
    const managed = this.peers.get(peerId);
    if (!managed) return;
    if (managed.disconnectRecoveryTimer) {
      window.clearTimeout(managed.disconnectRecoveryTimer);
      managed.disconnectRecoveryTimer = null;
    }
    try {
      managed.dc?.close();
    } catch {
      // Ignore
    }
    try {
      managed.pc.close();
    } catch {
      // Ignore
    }
    this.peers.delete(peerId);
  }

  closeAll(): void {
    for (const peerId of Array.from(this.peers.keys())) {
      this.closePeer(peerId);
    }
  }

  private attachDataChannel(managed: ManagedPeer, dc: RTCDataChannel): void {
    dc.binaryType = 'arraybuffer';
    dc.bufferedAmountLowThreshold = 256 * 1024;
    managed.dc = dc;

    dc.onopen = async () => {
      managed.usingRelay = await this.detectRelayUsage(managed.pc);
      this.events.onStateChange(managed.peerId, 'channel-open', managed.usingRelay);
      this.events.onDataChannelReady(managed.peerId, dc);
    };

    dc.onclose = () => {
      if (managed.pc.connectionState === 'connected') {
        this.events.onStateChange(managed.peerId, 'closed', managed.usingRelay);
      }
    };

    dc.onerror = () => {
      this.events.onPeerError(managed.peerId, 'DataChannel interrupted.');
    };

    dc.onmessage = (event) => {
      if (typeof event.data === 'string') {
        try {
          const parsed = JSON.parse(event.data) as Record<string, unknown>;
          this.events.onControlMessage(managed.peerId, parsed);
        } catch {
          // Ignore invalid JSON control frame
        }
      } else if (event.data instanceof ArrayBuffer) {
        this.events.onBinaryMessage(managed.peerId, event.data);
      } else if (event.data instanceof Blob) {
        event.data.arrayBuffer().then((buf) => {
          this.events.onBinaryMessage(managed.peerId, buf);
        });
      }
    };
  }

  private async flushCandidates(managed: ManagedPeer): Promise<void> {
    while (managed.pendingCandidates.length > 0) {
      const candidate = managed.pendingCandidates.shift();
      if (candidate) {
        try {
          await managed.pc.addIceCandidate(new RTCIceCandidate(candidate));
        } catch {
          // Ignore stale candidate
        }
      }
    }
  }

  private async detectRelayUsage(pc: RTCPeerConnection): Promise<boolean> {
    try {
      const stats = await pc.getStats();
      for (const report of stats.values()) {
        if (report.type === 'candidate-pair' && report.state === 'succeeded') {
          const localCandidate = stats.get(report.localCandidateId);
          if (localCandidate && localCandidate.candidateType === 'relay') {
            return true;
          }
        }
      }
    } catch {
      // Ignore stats failure
    }
    return false;
  }
}
