import React from 'react';
import { motion } from 'motion/react';
import {
  CheckCircle2,
  Download,
  Pause,
  Play,
  ShieldCheck,
  Smartphone,
  X,
  XCircle,
} from 'lucide-react';
import { ActiveTransferState } from '../types/vortexx';
import { formatBytes, formatDuration, formatSpeed } from '../utils/device';
import { FileCategoryIcon } from './DeviceIcon';

interface TransferOrbStageProps {
  transfer: ActiveTransferState;
  animationsEnabled: boolean;
  onPause: () => void;
  onResume: () => void;
  onCancel: () => void;
  onDismiss: () => void;
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = 'noopener noreferrer';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export const TransferOrbStage: React.FC<TransferOrbStageProps> = ({
  transfer,
  animationsEnabled,
  onPause,
  onResume,
  onCancel,
  onDismiss,
}) => {
  const pct =
    transfer.totalBytes > 0
      ? Math.min(100, Math.round((transfer.bytesTransferred / transfer.totalBytes) * 100))
      : transfer.status === 'completed'
        ? 100
        : 0;

  const activeFile = transfer.files[transfer.currentFileIndex] || transfer.files[0];
  const isSending = transfer.direction === 'sending';
  const isCompleted = transfer.status === 'completed';
  const isFailedOrCancelled =
    transfer.status === 'failed' || transfer.status === 'cancelled' || transfer.status === 'declined';
  const isInFlight =
    transfer.status === 'transferring' ||
    transfer.status === 'verifying' ||
    transfer.status === 'awaiting_acceptance' ||
    transfer.status === 'paused';

  const receivedItems = Object.values(transfer.receivedBlobs);

  return (
    <div className="rounded-3xl border border-slate-300 bg-white p-6 sm:p-8 shadow-xl shadow-blue-950/5">
      {/* Header row */}
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-xs font-bold italic text-[#DC2626]">
            {isSending ? 'Outgoing wireless transfer' : 'Incoming wireless transfer'}
            {transfer.triggeredBy === 'shake' ? ' · Shake activated' : ''}
          </p>
          <h3 className="mt-1 font-display text-xl font-extrabold italic text-[#0B1F4D]">
            {transfer.status === 'awaiting_acceptance'
              ? `Waiting for ${transfer.peerDeviceName} to accept...`
              : transfer.status === 'verifying'
                ? 'Verifying SHA-256 integrity...'
                : isCompleted
                  ? isSending
                    ? `Delivered to ${transfer.peerDeviceName}`
                    : `Received from ${transfer.peerDeviceName}`
                  : isFailedOrCancelled
                    ? `Transfer ${transfer.status}`
                    : transfer.status === 'paused'
                      ? 'Transfer paused'
                      : isSending
                        ? `Sending to ${transfer.peerDeviceName}`
                        : `Receiving from ${transfer.peerDeviceName}`}
          </h3>
        </div>
        {!isInFlight && (
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Close transfer panel"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-[#0B1F4D] hover:bg-slate-100 transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Royal Blue & Crimson Tricolor Wireless Orb Stage */}
      <div className="relative my-7 flex flex-col items-center justify-center overflow-hidden rounded-2xl bg-gradient-to-br from-[#0B1F4D] via-[#13327A] to-[#991B1B] px-4 py-8 text-white">
        <div className="flex w-full max-w-lg items-center justify-between gap-4">
          {/* Origin node */}
          <div className="flex flex-col items-center gap-1.5 text-center w-20 shrink-0">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-white/30 bg-white/15 text-white">
              <Smartphone className="h-5 w-5" aria-hidden="true" />
            </div>
            <span className="truncate w-full text-[11px] font-bold italic text-white">
              {isSending ? 'This device' : transfer.peerDeviceName}
            </span>
          </div>

          {/* Wireless beam + Travelling Glowing Orb */}
          <div className="relative flex flex-1 items-center justify-center h-28">
            <div className="absolute inset-x-2 h-0.5 bg-gradient-to-r from-white/35 via-[#EF4444] to-white/35" />

            {animationsEnabled && (transfer.status === 'transferring' || transfer.status === 'awaiting_acceptance') && (
              <>
                {[0, 1, 2].map((idx) => (
                  <motion.span
                    key={idx}
                    aria-hidden="true"
                    className="absolute h-1.5 w-6 rounded-full bg-gradient-to-r from-transparent via-white to-[#FCA5A5]"
                    initial={{ x: '-45%', opacity: 0 }}
                    animate={{ x: '45%', opacity: [0, 0.95, 0] }}
                    transition={{
                      duration: 1.35,
                      repeat: Infinity,
                      delay: idx * 0.42,
                      ease: 'easeInOut',
                    }}
                  />
                ))}
              </>
            )}

            {/* Central Orb */}
            <motion.div
              animate={
                animationsEnabled && transfer.status === 'transferring'
                  ? {
                      scale: [1, 1.07, 1],
                      x: isSending ? [-10, 12, -10] : [10, -12, 10],
                    }
                  : { scale: 1, x: 0 }
              }
              transition={{ duration: 2.2, repeat: Infinity, ease: 'easeInOut' }}
              className={`relative z-10 flex h-20 w-20 items-center justify-center rounded-full border-2 shadow-xl ${
                isCompleted
                  ? 'border-white bg-white text-[#1D4ED8]'
                  : isFailedOrCancelled
                    ? 'border-white/70 bg-[#DC2626] text-white'
                    : 'border-[#EF4444] bg-white text-[#0B1F4D]'
              }`}
            >
              {activeFile?.thumbnailDataUrl ? (
                <img
                  src={activeFile.thumbnailDataUrl}
                  alt={activeFile.name}
                  referrerPolicy="no-referrer"
                  className="h-14 w-14 rounded-full object-cover border border-slate-200"
                />
              ) : isCompleted ? (
                <CheckCircle2 className="h-9 w-9 text-[#1D4ED8]" aria-hidden="true" />
              ) : isFailedOrCancelled ? (
                <XCircle className="h-9 w-9 text-white" aria-hidden="true" />
              ) : (
                activeFile && <FileCategoryIcon category={activeFile.category} className="h-8 w-8 text-[#1D4ED8]" />
              )}
            </motion.div>
          </div>

          {/* Destination node */}
          <div className="flex flex-col items-center gap-1.5 text-center w-20 shrink-0">
            <div
              className={`flex h-12 w-12 items-center justify-center rounded-2xl border ${
                isCompleted
                  ? 'border-white bg-white text-[#1D4ED8]'
                  : 'border-white/30 bg-white/15 text-white'
              }`}
            >
              <Smartphone className="h-5 w-5" aria-hidden="true" />
            </div>
            <span className="truncate w-full text-[11px] font-bold italic text-white">
              {isSending ? transfer.peerDeviceName : 'This device'}
            </span>
          </div>
        </div>

        {/* Live Telemetry & Progress Bar */}
        <div className="mt-6 w-full max-w-lg space-y-2.5">
          <div className="flex items-center justify-between text-xs font-bold italic">
            <span className="truncate text-white max-w-[60%]">
              {activeFile?.name || 'Preparing files...'}
              {transfer.files.length > 1
                ? ` (${Math.min(transfer.currentFileIndex + 1, transfer.files.length)}/${transfer.files.length})`
                : ''}
            </span>
            <span className="font-mono-tabular font-bold text-white">{pct}%</span>
          </div>

          <div className="h-2.5 w-full overflow-hidden rounded-full bg-white/25">
            <div
              className={`h-full rounded-full transition-all duration-150 ${
                isCompleted
                  ? 'bg-white'
                  : isFailedOrCancelled
                    ? 'bg-[#EF4444]'
                    : 'bg-gradient-to-r from-white to-[#EF4444]'
              }`}
              style={{ width: `${pct}%` }}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-white font-mono-tabular">
            <span>
              {formatBytes(transfer.bytesTransferred)} / {formatBytes(transfer.totalBytes)}
            </span>
            <span>
              {formatSpeed(transfer.speedBytesPerSec)} · ETA {formatDuration(transfer.etaSeconds)}
            </span>
          </div>
        </div>
      </div>

      {/* Transfer error explanation */}
      {transfer.errorMessage && (
        <p className="mb-4 rounded-xl border border-[#FCA5A5] bg-[#FEF2F2] px-4 py-3 text-sm font-bold italic text-[#991B1B]">
          {transfer.errorMessage}
        </p>
      )}

      {/* Controls during active transfer */}
      {isInFlight && (
        <div className="flex flex-wrap items-center justify-end gap-3">
          {transfer.status === 'transferring' && (
            <button
              type="button"
              onClick={onPause}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-bold italic text-[#0B1F4D] hover:bg-slate-50 transition-colors"
            >
              <Pause className="h-4 w-4 text-[#1D4ED8]" aria-hidden="true" />
              Pause
            </button>
          )}
          {transfer.status === 'paused' && (
            <button
              type="button"
              onClick={onResume}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#1D4ED8] px-4 py-2 text-sm font-bold italic text-white hover:bg-[#1E40AF] transition-colors"
            >
              <Play className="h-4 w-4" aria-hidden="true" />
              Resume
            </button>
          )}
          <button
            type="button"
            onClick={onCancel}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#FCA5A5] bg-[#FEF2F2] px-4 py-2 text-sm font-bold italic text-[#DC2626] hover:bg-[#FEE2E2] transition-colors"
          >
            <X className="h-4 w-4" aria-hidden="true" />
            Cancel Transfer
          </button>
        </div>
      )}

      {/* Completed Received Files Download Section */}
      {isCompleted && !isSending && receivedItems.length > 0 && (
        <div className="space-y-3 border-t border-slate-200 pt-5">
          <div className="flex items-center justify-between gap-4">
            <span className="inline-flex items-center gap-2 text-xs font-bold italic text-[#1D4ED8]">
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              SHA-256 checksum verified · Ready to save
            </span>
            {receivedItems.length > 1 && (
              <button
                type="button"
                onClick={() => receivedItems.forEach((f) => triggerBlobDownload(f.blob, f.name))}
                className="inline-flex min-h-[38px] items-center gap-2 rounded-lg bg-[#DC2626] px-3.5 py-1.5 text-xs font-bold italic text-white hover:bg-[#B91C1C] transition-colors whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                Download All ({receivedItems.length})
              </button>
            )}
          </div>

          <ul className="divide-y divide-slate-200 rounded-xl border border-slate-300 bg-[#F7F9FC]">
            {receivedItems.map((item, idx) => (
              <li key={`${item.name}-${idx}`} className="flex items-center justify-between gap-3 px-4 py-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold italic text-[#0B1F4D]">{item.name}</p>
                  <p className="font-mono-tabular text-xs font-bold italic text-[#1E293B]">
                    {formatBytes(item.size)} · SHA-256 {item.sha256.slice(0, 12)}...
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => triggerBlobDownload(item.blob, item.name)}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#1D4ED8] px-3.5 py-2 text-xs font-bold italic text-white hover:bg-[#1E40AF] transition-colors whitespace-nowrap shrink-0"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  Save File
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Per-recipient live broadcast breakdown when sending to multiple devices */}
      {isSending && transfer.recipients && transfer.recipients.length > 0 && (
        <div className="mb-4 space-y-2.5 border-t border-slate-200 pt-4">
          <div className="flex items-center justify-between text-xs font-bold italic text-[#0B1F4D]">
            <span>Device Delivery Progress</span>
            <span className="font-mono-tabular text-[#1D4ED8]">
              {transfer.recipients.filter((r) => r.status === 'completed').length}/
              {transfer.recipients.length} delivered
            </span>
          </div>
          <div className="grid max-h-48 grid-cols-1 gap-2 overflow-y-auto pr-1 sm:grid-cols-2">
            {transfer.recipients.map((rec) => {
              const recPct =
                rec.totalBytes > 0
                  ? Math.min(100, Math.round((rec.bytesTransferred / rec.totalBytes) * 100))
                  : rec.status === 'completed'
                    ? 100
                    : 0;
              return (
                <div
                  key={rec.peerDeviceId}
                  className="flex items-center justify-between gap-2.5 rounded-xl border border-slate-300 bg-[#F7F9FC] px-3 py-2 text-xs font-bold italic"
                >
                  <span className="truncate text-[#0B1F4D]">{rec.peerDeviceName}</span>
                  <span
                    className={`font-mono-tabular shrink-0 ${
                      rec.status === 'completed'
                        ? 'text-[#1D4ED8]'
                        : rec.status === 'failed' || rec.status === 'declined' || rec.status === 'cancelled'
                          ? 'text-[#DC2626]'
                          : rec.status === 'awaiting_acceptance'
                            ? 'text-[#1E293B]'
                            : 'text-[#1D4ED8]'
                    }`}
                  >
                    {rec.status === 'completed'
                      ? 'Verified'
                      : rec.status === 'awaiting_acceptance'
                        ? 'Awaiting'
                        : rec.status === 'verifying'
                          ? 'Verifying'
                          : rec.status === 'transferring'
                            ? `${recPct}%`
                            : rec.status}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Completed Sending Confirmation */}
      {isCompleted && isSending && (
        <div className="flex items-center justify-between gap-4 border-t border-slate-200 pt-4">
          <span className="inline-flex items-center gap-2 text-xs font-bold italic text-[#1D4ED8]">
            <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            {transfer.recipients && transfer.recipients.length > 1
              ? `${transfer.recipients.filter((r) => r.status === 'completed').length} of ${transfer.recipients.length} devices confirmed receipt`
              : 'Recipient confirmed receipt and SHA-256 verification'}
          </span>
          <button
            type="button"
            onClick={onDismiss}
            className="min-h-[40px] rounded-xl bg-[#0B1F4D] px-4 py-2 text-xs font-bold italic text-white hover:bg-[#1D4ED8] transition-colors"
          >
            Done
          </button>
        </div>
      )}
    </div>
  );
};
