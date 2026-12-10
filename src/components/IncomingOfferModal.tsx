import React from 'react';
import { AlertTriangle, Check, ShieldAlert, X } from 'lucide-react';
import { TransferBatchOffer } from '../types/vortexx';
import { formatBytes, isPotentiallyExecutable } from '../utils/device';
import { DeviceIcon, FileCategoryIcon } from './DeviceIcon';

interface IncomingOfferModalProps {
  offer: TransferBatchOffer | null;
  onAccept: () => void;
  onDecline: () => void;
}

export const IncomingOfferModal: React.FC<IncomingOfferModalProps> = ({
  offer,
  onAccept,
  onDecline,
}) => {
  if (!offer) return null;

  const hasExecutable = offer.files.some((f) => isPotentiallyExecutable(f.name));
  const firstPreview = offer.files.find((f) => Boolean(f.thumbnailDataUrl))?.thumbnailDataUrl;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#0B1F4D]/55 backdrop-blur-md p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="incoming-offer-title"
    >
      <div className="w-full max-w-lg overflow-hidden rounded-3xl border border-[#DC2626]/30 bg-white p-6 sm:p-7 shadow-2xl shadow-red-950/15">
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#B91C1C] to-[#DC2626] text-white shadow-sm shadow-red-600/20">
            <DeviceIcon type={offer.senderDeviceType} className="h-6 w-6" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-bold italic text-[#DC2626]">
              Incoming transfer request{offer.triggeredBy === 'shake' ? ' · Sent via shake' : ''}
            </p>
            <h2 id="incoming-offer-title" className="truncate font-display text-xl font-extrabold italic text-[#0B1F4D]">
              {offer.senderDeviceName} wants to share
            </h2>
          </div>
        </div>

        {/* Preview if image thumbnail available */}
        {firstPreview && (
          <div className="mt-5 overflow-hidden rounded-2xl border border-slate-300 bg-[#F7F9FC]">
            <img
              src={firstPreview}
              alt="Incoming file preview"
              referrerPolicy="no-referrer"
              className="mx-auto max-h-44 w-full object-contain"
            />
          </div>
        )}

        {/* File list summary */}
        <div className="mt-5 rounded-2xl border border-slate-300 bg-[#F7F9FC] p-4">
          <div className="flex items-center justify-between text-xs font-bold italic text-[#1E293B] pb-2.5 border-b border-slate-300">
            <span>{offer.files.length} {offer.files.length === 1 ? 'file' : 'files'}</span>
            <span className="font-mono-tabular text-[#0B1F4D]">
              {formatBytes(offer.totalSize)}
            </span>
          </div>

          <ul className="mt-2.5 max-h-44 space-y-2.5 overflow-y-auto pr-1">
            {offer.files.map((file) => (
              <li key={file.fileId} className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <FileCategoryIcon category={file.category} className="h-4 w-4 shrink-0 text-[#1D4ED8]" />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold italic text-[#0B1F4D]">{file.name}</p>
                    <p className="text-xs font-bold italic text-[#1E293B] truncate">{file.mimeType || 'Binary file'}</p>
                  </div>
                </div>
                <span className="font-mono-tabular text-xs font-bold italic text-[#0B1F4D] shrink-0">
                  {formatBytes(file.size)}
                </span>
              </li>
            ))}
          </ul>
        </div>

        {hasExecutable && (
          <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-[#FCA5A5] bg-[#FEF2F2] p-3 text-xs font-bold italic text-[#991B1B]">
            <AlertTriangle className="h-4 w-4 shrink-0 text-[#DC2626] mt-0.5" aria-hidden="true" />
            <span>
              One or more files have an executable or script extension. Only accept files from devices you trust.
            </span>
          </div>
        )}

        <div className="mt-4 flex items-center gap-2 text-xs font-bold italic text-[#1E293B]">
          <ShieldAlert className="h-4 w-4 shrink-0 text-[#1D4ED8]" aria-hidden="true" />
          <span>Files will never auto-save or execute without your approval.</span>
        </div>

        <div className="mt-6 grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={onDecline}
            className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-[#FCA5A5] bg-[#FEF2F2] px-4 py-3 text-sm font-extrabold italic text-[#DC2626] hover:bg-[#FEE2E2] transition-colors"
          >
            <X className="h-4 w-4" aria-hidden="true" />
            DECLINE TRANSFER
          </button>
          <button
            type="button"
            onClick={onAccept}
            className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-[#1D4ED8] px-4 py-3 text-sm font-extrabold italic text-white hover:bg-[#1E40AF] transition-colors"
          >
            <Check className="h-4 w-4" aria-hidden="true" />
            ACCEPT TRANSFER
          </button>
        </div>
      </div>
    </div>
  );
};
