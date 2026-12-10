import React from 'react';
import { Download, ShieldCheck, X } from 'lucide-react';
import { ReceivedSessionFile } from '../types/vortexx';
import { formatBytes } from '../utils/device';
import { triggerBlobDownload } from './TransferOrbStage';

interface SessionDownloadsTrayProps {
  downloads: ReceivedSessionFile[];
  activeIncomingTransferId?: string | null;
  onRemove: (id: string) => void;
  onClearAll: () => void;
}

export const SessionDownloadsTray: React.FC<SessionDownloadsTrayProps> = ({
  downloads,
  activeIncomingTransferId,
  onRemove,
  onClearAll,
}) => {
  const visible = downloads.filter((d) => d.transferId !== activeIncomingTransferId);
  if (visible.length === 0) return null;

  return (
    <div className="rounded-2xl border border-[#1D4ED8]/30 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
        <div>
          <h3 className="font-display text-base font-extrabold italic text-[#0B1F4D]">
            Received Files Ready to Save ({visible.length})
          </h3>
          <p className="inline-flex items-center gap-1.5 text-xs font-bold italic text-[#1D4ED8]">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            SHA-256 verified · Kept ready while you stay connected
          </p>
        </div>
        <div className="flex items-center gap-2">
          {visible.length > 1 && (
            <button
              type="button"
              onClick={() => visible.forEach((f) => triggerBlobDownload(f.blob, f.name))}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#DC2626] px-3 py-1.5 text-xs font-bold italic text-white hover:bg-[#B91C1C] transition-colors whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              Save All
            </button>
          )}
          <button
            type="button"
            onClick={onClearAll}
            className="min-h-[36px] rounded-lg px-2.5 py-1.5 text-xs font-bold italic text-[#0B1F4D] hover:bg-[#FEF2F2] hover:text-[#DC2626] transition-colors"
          >
            Clear
          </button>
        </div>
      </div>

      <ul className="mt-3 max-h-56 divide-y divide-slate-200 overflow-y-auto pr-1">
        {visible.map((item) => (
          <li key={item.id} className="flex items-center justify-between gap-3 py-2.5 first:pt-1 last:pb-0">
            <div className="min-w-0">
              <p className="truncate text-sm font-bold italic text-[#0B1F4D]">{item.name}</p>
              <p className="text-xs font-bold italic text-[#1E293B]">
                From {item.peerDeviceName} ·{' '}
                <span className="font-mono-tabular">{formatBytes(item.size)}</span>
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => triggerBlobDownload(item.blob, item.name)}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#1D4ED8] px-3 py-1.5 text-xs font-bold italic text-white hover:bg-[#1E40AF] transition-colors whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                Save
              </button>
              <button
                type="button"
                onClick={() => onRemove(item.id)}
                aria-label={`Dismiss ${item.name}`}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-[#0B1F4D] hover:bg-[#FEF2F2] hover:text-[#DC2626] transition-colors"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
};
