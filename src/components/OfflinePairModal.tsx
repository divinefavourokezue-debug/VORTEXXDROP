import React, { useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { Check, Copy, Loader2, Wifi, X } from 'lucide-react';
import { OfflinePairingState } from '../types/vortexx';

interface OfflinePairModalProps {
  offlinePairing: OfflinePairingState;
  onCancel: () => void;
}

export const OfflinePairModal: React.FC<OfflinePairModalProps> = ({
  offlinePairing,
  onCancel,
}) => {
  const [copied, setCopied] = useState(false);

  const visible =
    offlinePairing.stage === 'generating_answer' ||
    offlinePairing.stage === 'answer_ready';

  if (!visible) return null;

  const handleCopy = async () => {
    if (!offlinePairing.answerToken) return;
    try {
      await navigator.clipboard.writeText(offlinePairing.answerToken);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard error
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B1F4D]/60 backdrop-blur-md p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="offline-answer-title"
    >
      <div className="w-full max-w-md rounded-3xl border border-[#DC2626]/30 bg-white p-6 text-center shadow-2xl shadow-red-950/15">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-left">
            <Wifi className="h-5 w-5 text-[#DC2626]" aria-hidden="true" />
            <h2 id="offline-answer-title" className="font-display text-lg font-extrabold italic text-[#0B1F4D]">
              Step 2 · Show Answer QR
            </h2>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Cancel offline pairing"
            className="flex h-9 w-9 items-center justify-center rounded-xl text-[#0B1F4D] hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {offlinePairing.stage === 'generating_answer' ? (
          <div className="my-10 flex flex-col items-center gap-3">
            <Loader2 className="h-9 w-9 animate-spin text-[#DC2626]" />
            <p className="text-sm font-bold italic text-[#0B1F4D]">
              Preparing offline local connection...
            </p>
          </div>
        ) : (
          <>
            <p className="mt-2 text-xs sm:text-sm font-bold italic text-[#1E293B]">
              Show this Answer QR to{' '}
              <span className="text-[#DC2626]">
                {offlinePairing.remotePeer?.deviceName || 'the receiving device'}
              </span>{' '}
              to open your direct offline link.
            </p>

            {offlinePairing.answerToken && (
              <div className="my-5 flex justify-center">
                <div className="rounded-3xl border-2 border-[#DC2626]/30 bg-white p-4 shadow-lg shadow-red-900/10">
                  <QRCodeSVG
                    value={offlinePairing.answerToken}
                    size={212}
                    level="L"
                    bgColor="#FFFFFF"
                    fgColor="#0B1F4D"
                  />
                </div>
              </div>
            )}

            <div className="space-y-3">
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex w-full min-h-[44px] items-center justify-center gap-2 rounded-xl border border-[#DC2626]/30 bg-[#FEF2F2] px-4 py-2 text-xs font-bold italic text-[#DC2626] hover:bg-[#FEE2E2] transition-colors"
              >
                {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                {copied ? 'Answer code copied' : 'Copy Offline Answer Code'}
              </button>

              <p className="text-xs font-bold italic text-[#1E293B]">
                This screen closes automatically once the local Wi-Fi or hotspot link connects.
              </p>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
