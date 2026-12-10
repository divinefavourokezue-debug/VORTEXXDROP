import React, { useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import { AlertTriangle, Camera, Keyboard, RefreshCw, X } from 'lucide-react';
import { extractOfflineTokenString } from '../services/offlineSignaling';

interface QrScannerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCodeDetected: (payload: string) => void;
}

export function extractPairCodeFromQr(rawValue: string): string | null {
  const offlineToken = extractOfflineTokenString(rawValue);
  if (offlineToken) {
    return offlineToken;
  }

  const trimmed = rawValue.trim();
  if (/^[A-Za-z0-9]{6}$/.test(trimmed)) {
    return trimmed.toUpperCase();
  }
  try {
    const url = new URL(trimmed);
    const param = url.searchParams.get('pair');
    if (param && /^[A-Za-z0-9]{6}$/.test(param.trim())) {
      return param.trim().toUpperCase();
    }
  } catch {
    // Not a URL; check regex match
  }
  const match = trimmed.match(/pair=([A-Za-z0-9]{6})/i);
  return match ? match[1].toUpperCase() : null;
}

export const QrScannerModal: React.FC<QrScannerModalProps> = ({
  isOpen,
  onClose,
  onCodeDetected,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);

  const [cameraError, setCameraError] = useState<string | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [manualCode, setManualCode] = useState('');
  const [retrySeed, setRetrySeed] = useState(0);
  const onCodeDetectedRef = useRef(onCodeDetected);
  onCodeDetectedRef.current = onCodeDetected;

  useEffect(() => {
    if (!isOpen) return;

    let cancelled = false;
    setCameraError(null);
    setCameraActive(false);

    const stopCamera = () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
    };

    const startCamera = async () => {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setCameraError('Camera access is not supported in this browser. Enter or paste the pairing code below.');
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: 'environment' },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        });

        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        streamRef.current = stream;
        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          await video.play();
          setCameraActive(true);
          scanLoop();
        }
      } catch (err) {
        const name = err instanceof Error ? err.name : '';
        if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
          setCameraError('Camera permission denied. Allow camera access in your browser settings or paste the code below.');
        } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
          setCameraError('No camera detected on this device. Enter or paste the pairing code below.');
        } else {
          setCameraError('Could not start camera preview. You can still pair by entering the code below.');
        }
      }
    };

    const scanLoop = () => {
      if (cancelled) return;
      const video = videoRef.current;
      const canvas = canvasRef.current;
      if (video && canvas && video.readyState === video.HAVE_ENOUGH_DATA) {
        const width = video.videoWidth;
        const height = video.videoHeight;
        if (width > 0 && height > 0) {
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          if (ctx) {
            ctx.drawImage(video, 0, 0, width, height);
            const imageData = ctx.getImageData(0, 0, width, height);
            const qr = jsQR(imageData.data, width, height, { inversionAttempts: 'attemptBoth' });
            if (qr && qr.data) {
              const extracted = extractPairCodeFromQr(qr.data);
              if (extracted) {
                stopCamera();
                onCodeDetectedRef.current(extracted);
                return;
              }
            }
          }
        }
      }
      rafRef.current = requestAnimationFrame(scanLoop);
    };

    startCamera();

    return () => {
      cancelled = true;
      stopCamera();
    };
  }, [isOpen, retrySeed]);

  if (!isOpen) return null;

  const extractedManual = extractPairCodeFromQr(manualCode);

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (extractedManual) {
      setManualCode('');
      onCodeDetected(extractedManual);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B1F4D]/55 backdrop-blur-md p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="qr-scanner-title"
    >
      <div className="w-full max-w-md rounded-2xl border border-slate-300 bg-white p-5 sm:p-6 shadow-2xl">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <Camera className="h-5 w-5 text-[#1D4ED8]" aria-hidden="true" />
            <h2 id="qr-scanner-title" className="font-display text-lg font-extrabold italic text-[#0B1F4D]">
              Scan Pairing QR Code
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close QR scanner"
            className="flex h-10 w-10 items-center justify-center rounded-xl text-[#0B1F4D] hover:bg-slate-100 transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <p className="mt-2 text-sm font-bold italic text-[#1E293B]">
          Point your camera at either an online QR code or an Offline Pairing QR code.
        </p>

        <div className="relative mt-4 aspect-square w-full overflow-hidden rounded-2xl border border-[#1D4ED8]/30 bg-[#0B1F4D]">
          <video
            ref={videoRef}
            playsInline
            muted
            className={`h-full w-full object-cover ${cameraActive ? 'opacity-100' : 'opacity-0'}`}
          />
          <canvas ref={canvasRef} className="hidden" />

          {cameraActive && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <div className="h-52 w-52 rounded-2xl border-2 border-[#EF4444] shadow-[0_0_0_9999px_rgba(11,31,77,0.45)]" />
            </div>
          )}

          {!cameraActive && !cameraError && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center">
              <div className="h-9 w-9 animate-spin rounded-full border-2 border-white border-t-transparent" />
              <p className="text-sm font-bold italic text-white">Starting camera...</p>
            </div>
          )}

          {cameraError && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center">
              <AlertTriangle className="h-8 w-8 text-[#FCA5A5]" aria-hidden="true" />
              <p className="text-sm font-bold italic text-white leading-relaxed">{cameraError}</p>
              <button
                type="button"
                onClick={() => setRetrySeed((s) => s + 1)}
                className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-white/30 bg-white/15 px-4 py-2 text-xs font-bold italic text-white hover:bg-white/25 transition-colors"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Retry camera
              </button>
            </div>
          )}
        </div>

        <form onSubmit={handleManualSubmit} className="mt-5 border-t border-slate-200 pt-4">
          <label htmlFor="manual-qr-code" className="flex items-center gap-2 text-xs font-bold italic text-[#0B1F4D]">
            <Keyboard className="h-3.5 w-3.5 text-[#1D4ED8]" aria-hidden="true" />
            Or enter 6-char code / paste offline VX1:... token
          </label>
          <div className="mt-2 flex items-center gap-2">
            <input
              id="manual-qr-code"
              type="text"
              value={manualCode}
              onChange={(e) => setManualCode(e.target.value)}
              placeholder="VX49K2 or VX1:..."
              className="font-mono-tabular h-11 flex-1 rounded-xl border border-slate-300 bg-[#F7F9FC] px-3.5 text-sm font-bold italic text-[#0B1F4D] placeholder:text-slate-500 focus:border-[#1D4ED8] focus:bg-white focus:outline-none"
            />
            <button
              type="submit"
              disabled={!extractedManual}
              className="min-h-[44px] rounded-xl bg-[#DC2626] px-5 text-sm font-bold italic text-white hover:bg-[#B91C1C] disabled:cursor-not-allowed disabled:opacity-45 transition-colors whitespace-nowrap shrink-0"
            >
              Connect
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
