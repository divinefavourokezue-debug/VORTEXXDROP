import React from 'react';
import { AlertTriangle, CheckCircle2, QrCode, RefreshCw, WifiOff, X } from 'lucide-react';
import { VortexxErrorState } from '../types/vortexx';

interface StatusAlertsProps {
  isOnline: boolean;
  hasActivePeer: boolean;
  needRefresh: boolean;
  error: VortexxErrorState | null;
  onOpenOfflinePair: () => void;
  onApplyUpdate: () => void;
  onDismissError: () => void;
  onRecoveryAction?: () => void;
}

export const StatusAlerts: React.FC<StatusAlertsProps> = ({
  isOnline,
  hasActivePeer,
  needRefresh,
  error,
  onOpenOfflinePair,
  onApplyUpdate,
  onDismissError,
  onRecoveryAction,
}) => {
  return (
    <>
      {needRefresh && (
        <div
          role="status"
          className="border-b border-[#93C5FD] bg-[#EFF6FF] px-4 py-2 text-center text-xs sm:text-sm font-bold italic text-[#0B1F4D]"
        >
          <span className="inline-flex flex-wrap items-center justify-center gap-3">
            <span>A newer offline-ready version of VORTEXX DROP is downloaded.</span>
            <button
              type="button"
              onClick={onApplyUpdate}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#1D4ED8] px-3 py-1 text-xs font-bold italic text-white hover:bg-[#1E40AF] transition-colors"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Update Now
            </button>
          </span>
        </div>
      )}

      {!isOnline && (
        <div
          role="status"
          className={`border-b px-4 py-2.5 text-center text-xs sm:text-sm font-bold italic ${
            hasActivePeer
              ? 'border-[#93C5FD] bg-[#EFF6FF] text-[#0B1F4D]'
              : 'border-[#FECACA] bg-[#FEF2F2] text-[#991B1B]'
          }`}
        >
          {hasActivePeer ? (
            <span className="inline-flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-[#1D4ED8]" aria-hidden="true" />
              Offline Mode · Local Wi-Fi / hotspot peer link active — transfers continue without internet.
            </span>
          ) : (
            <span className="inline-flex flex-wrap items-center justify-center gap-2.5">
              <span className="inline-flex items-center gap-2">
                <WifiOff className="h-4 w-4 text-[#DC2626]" aria-hidden="true" />
                Offline Mode · App cached for offline use · Pair over shared Wi-Fi or mobile hotspot:
              </span>
              <button
                type="button"
                onClick={onOpenOfflinePair}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#DC2626] px-3 py-1 text-xs font-bold italic text-white hover:bg-[#B91C1C] transition-colors"
              >
                <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
                Offline Pair (QR)
              </button>
            </span>
          )}
        </div>
      )}

      {error && (
        <div className="mx-auto max-w-6xl px-4 pt-4 sm:px-6">
          <div
            role="alert"
            className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-[#FCA5A5] bg-white px-4 py-3.5 text-sm font-bold italic text-[#7F1D1D] shadow-sm"
          >
            <div className="flex items-start gap-3">
              <AlertTriangle className="h-5 w-5 shrink-0 text-[#DC2626] mt-0.5" aria-hidden="true" />
              <div>
                <p className="font-bold text-[#0B1F4D]">{error.title}</p>
                <p className="text-xs sm:text-sm font-bold text-[#1E293B]">{error.message}</p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
              {error.recoveryActionLabel && onRecoveryAction && error.recoveryActionLabel !== 'Dismiss' && (
                <button
                  type="button"
                  onClick={() => {
                    onRecoveryAction();
                    onDismissError();
                  }}
                  className="min-h-[36px] rounded-lg bg-[#DC2626] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#B91C1C] transition-colors"
                >
                  {error.recoveryActionLabel}
                </button>
              )}
              <button
                type="button"
                onClick={onDismissError}
                aria-label="Dismiss error"
                className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-[#0B1F4D]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
