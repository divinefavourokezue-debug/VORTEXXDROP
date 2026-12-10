import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  Activity,
  ArrowDownToLine,
  ArrowLeft,
  FolderPlus,
  Link2,
  QrCode,
  RefreshCw,
  Send,
  Smartphone,
  Trash2,
  UploadCloud,
  Users,
  X,
} from 'lucide-react';
import {
  checkMotionSupport,
  getInitialMotionPermission,
  MotionPermissionState,
  requestMotionPermission,
  startShakeDetection,
} from '../services/motionService';
import {
  ActiveTransferState,
  PeerDevice,
  QueuedFile,
  ReceivedSessionFile,
  RoomSessionInfo,
  VortexxSettings,
} from '../types/vortexx';
import { formatBytes } from '../utils/device';
import { extractPairCodeFromQr } from './QrScannerModal';
import { DeviceIcon, FileCategoryIcon } from './DeviceIcon';
import { SessionDownloadsTray } from './SessionDownloadsTray';
import { TransferOrbStage } from './TransferOrbStage';

interface ShareViewProps {
  isOnline: boolean;
  room: RoomSessionInfo | null;
  peers: PeerDevice[];
  selectedPeerId: string | null;
  onSelectPeer: (peerId: string) => void;
  queuedFiles: QueuedFile[];
  onAddFiles: (files: FileList | File[]) => void;
  onRemoveFile: (fileId: string) => void;
  onClearFiles: () => void;
  onSend: (method: 'shake' | 'tap') => void;
  activeOutgoing: ActiveTransferState | null;
  activeIncoming: ActiveTransferState | null;
  sessionDownloads: ReceivedSessionFile[];
  launchPulseActive: boolean;
  settings: VortexxSettings;
  onOpenScanner: () => void;
  onOpenReceive: () => void;
  onJoinCode: (codeOrToken: string) => void;
  onReconnectPeer: (peerId: string) => void;
  onBack: () => void;
  onPauseTransfer: (transferId: string) => void;
  onResumeTransfer: (transferId: string) => void;
  onCancelTransfer: (transferId: string) => void;
  onDismissOutgoing: () => void;
  onDismissIncoming: () => void;
  onRemoveDownload: (id: string) => void;
  onClearDownloads: () => void;
}

export const ShareView: React.FC<ShareViewProps> = ({
  isOnline,
  room,
  peers,
  selectedPeerId,
  onSelectPeer,
  queuedFiles,
  onAddFiles,
  onRemoveFile,
  onClearFiles,
  onSend,
  activeOutgoing,
  activeIncoming,
  sessionDownloads,
  launchPulseActive,
  settings,
  onOpenScanner,
  onOpenReceive,
  onJoinCode,
  onReconnectPeer,
  onBack,
  onPauseTransfer,
  onResumeTransfer,
  onCancelTransfer,
  onDismissOutgoing,
  onDismissIncoming,
  onRemoveDownload,
  onClearDownloads,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [pairCodeInput, setPairCodeInput] = useState('');

  const motionSupport = checkMotionSupport();
  const [motionPermission, setMotionPermission] = useState<MotionPermissionState>(() =>
    getInitialMotionPermission()
  );
  const [shakeIntensity, setShakeIntensity] = useState(0);
  const [sensorActive, setSensorActive] = useState(false);
  const [sensorTimedOut, setSensorTimedOut] = useState(false);
  const [shakeFeedback, setShakeFeedback] = useState<string | null>(null);
  const [shakeTriggeredPulse, setShakeTriggeredPulse] = useState(false);

  const isBroadcastAll = peers.length > 1 && selectedPeerId === '__ALL__';
  const readyPeers = peers.filter(
    (p) => p.webrtcState === 'channel-open' || p.webrtcState === 'connected'
  );
  const selectedPeer = isBroadcastAll
    ? null
    : peers.find((p) => p.deviceId === selectedPeerId) || peers[0] || null;
  const isPeerReady = isBroadcastAll
    ? readyPeers.length > 0
    : Boolean(selectedPeer) &&
      (selectedPeer?.webrtcState === 'channel-open' || selectedPeer?.webrtcState === 'connected');

  const isTransferBusy =
    Boolean(activeOutgoing) &&
    (activeOutgoing?.status === 'awaiting_acceptance' ||
      activeOutgoing?.status === 'transferring' ||
      activeOutgoing?.status === 'paused' ||
      activeOutgoing?.status === 'verifying');

  const canSend = queuedFiles.length > 0 && isPeerReady && !isTransferBusy;
  const totalSize = queuedFiles.reduce((acc, f) => acc + f.size, 0);

  const onSendRef = useRef(onSend);
  onSendRef.current = onSend;
  const canSendRef = useRef(canSend);
  canSendRef.current = canSend;
  const fileCountRef = useRef(queuedFiles.length);
  fileCountRef.current = queuedFiles.length;
  const peerReadyRef = useRef(isPeerReady);
  peerReadyRef.current = isPeerReady;
  const transferBusyRef = useRef(isTransferBusy);
  transferBusyRef.current = isTransferBusy;

  useEffect(() => {
    if (!settings.shakeEnabled || motionPermission !== 'granted') {
      setShakeIntensity(0);
      setSensorActive(false);
      setSensorTimedOut(false);
      return;
    }

    setSensorTimedOut(false);
    const timeoutId = window.setTimeout(() => {
      setSensorTimedOut(true);
    }, 1800);

    let feedbackTimer: number | null = null;
    const showTempFeedback = (msg: string) => {
      setShakeFeedback(msg);
      setShakeTriggeredPulse(true);
      if (feedbackTimer !== null) window.clearTimeout(feedbackTimer);
      feedbackTimer = window.setTimeout(() => {
        setShakeFeedback(null);
        setShakeTriggeredPulse(false);
      }, 2800);
    };

    const handle = startShakeDetection({
      sensitivity: settings.shakeSensitivity,
      onIntensity: (val) => setShakeIntensity(val),
      onSensorActive: () => {
        setSensorActive(true);
        setSensorTimedOut(false);
        window.clearTimeout(timeoutId);
      },
      onShake: () => {
        if (canSendRef.current) {
          if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
            navigator.vibrate([40, 30, 60]);
          }
          showTempFeedback('Shake detected! Launching transfer...');
          onSendRef.current('shake');
          return;
        }
        if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
          navigator.vibrate(35);
        }
        if (transferBusyRef.current) {
          showTempFeedback('Shake detected — transfer already in progress.');
        } else if (fileCountRef.current === 0) {
          showTempFeedback('Shake detected — choose at least 1 file first.');
        } else if (!peerReadyRef.current) {
          showTempFeedback('Shake detected — pair a receiving device first.');
        }
      },
    });

    return () => {
      window.clearTimeout(timeoutId);
      if (feedbackTimer !== null) window.clearTimeout(feedbackTimer);
      handle.stop();
      setShakeIntensity(0);
    };
  }, [settings.shakeEnabled, settings.shakeSensitivity, motionPermission]);

  const handleEnableMotion = async () => {
    const result = await requestMotionPermission();
    setMotionPermission(result);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      onAddFiles(e.dataTransfer.files);
    }
  };

  const extractedPairPayload = extractPairCodeFromQr(pairCodeInput);

  const handlePairSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (extractedPairPayload) {
      onJoinCode(extractedPairPayload);
      setPairCodeInput('');
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6 lg:py-10">
      {/* Top breadcrumb / back row */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-sm font-bold italic text-[#0B1F4D] hover:border-[#1D4ED8] transition-colors shadow-xs"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Back
          </button>
          <div>
            <h1 className="font-display text-2xl font-extrabold italic text-[#0B1F4D]">Share Files</h1>
            <p className="text-xs font-bold italic text-[#1E293B]">
              {isBroadcastAll
                ? `Broadcasting to all ${readyPeers.length} connected devices · Select files and shake or tap to send`
                : selectedPeer
                  ? `Connected to ${selectedPeer.deviceName} · Select files and shake or tap to send`
                  : 'Pair with receiving phones or laptops, then select files to send'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs font-bold italic">
          {isBroadcastAll ? (
            <span className="inline-flex items-center gap-1.5 font-bold text-[#1D4ED8]">
              <Users className="h-3.5 w-3.5" aria-hidden="true" />
              All {peers.length} devices ({readyPeers.length} ready)
            </span>
          ) : (
            selectedPeer && (
              <span className="inline-flex items-center gap-1.5 font-bold text-[#1D4ED8]">
                <DeviceIcon type={selectedPeer.deviceType} className="h-3.5 w-3.5" />
                {selectedPeer.deviceName}
              </span>
            )
          )}
          {room && (
            <span className="text-[#0B1F4D]">
              Session <span className="font-mono-tabular font-bold text-[#DC2626]">{room.code}</span>
            </span>
          )}
          <button
            type="button"
            onClick={onOpenReceive}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-[#1D4ED8]/30 bg-[#EFF6FF] px-3 py-1.5 text-xs font-bold italic text-[#1D4ED8] hover:bg-[#DBEAFE] transition-colors whitespace-nowrap"
          >
            <ArrowDownToLine className="h-3.5 w-3.5" aria-hidden="true" />
            {peers.length > 0 ? 'Receive / Show QR' : 'Receive Mode'}
          </button>
        </div>
      </div>

      {/* Active Outgoing & Incoming Transfer Orb Stages */}
      {activeIncoming && (
        <TransferOrbStage
          transfer={activeIncoming}
          animationsEnabled={settings.animationsEnabled && !settings.reducedMotionOverride}
          onPause={() => onPauseTransfer(activeIncoming.transferId)}
          onResume={() => onResumeTransfer(activeIncoming.transferId)}
          onCancel={() => onCancelTransfer(activeIncoming.transferId)}
          onDismiss={onDismissIncoming}
        />
      )}

      {activeOutgoing && (
        <TransferOrbStage
          transfer={activeOutgoing}
          animationsEnabled={settings.animationsEnabled && !settings.reducedMotionOverride}
          onPause={() => onPauseTransfer(activeOutgoing.transferId)}
          onResume={() => onResumeTransfer(activeOutgoing.transferId)}
          onCancel={() => onCancelTransfer(activeOutgoing.transferId)}
          onDismiss={onDismissOutgoing}
        />
      )}

      <SessionDownloadsTray
        downloads={sessionDownloads}
        activeIncomingTransferId={activeIncoming?.transferId}
        onRemove={onRemoveDownload}
        onClearAll={onClearDownloads}
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left Column: File Picker & Queue Preview */}
        <div className="lg:col-span-7 space-y-5">
          {/* Drag-and-drop & Native Mobile Picker */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
            className={`relative flex flex-col items-center justify-center rounded-3xl border-2 border-dashed p-8 text-center transition-colors shadow-sm ${
              isDragging
                ? 'border-[#DC2626] bg-[#FEF2F2]'
                : 'border-slate-300 bg-white hover:border-[#DC2626]/60'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              multiple
              className="hidden"
              onChange={(e) => {
                if (e.target.files && e.target.files.length > 0) {
                  onAddFiles(e.target.files);
                  e.target.value = '';
                }
              }}
            />

            <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-[#FECACA] bg-[#FEF2F2] text-[#DC2626]">
              <UploadCloud className="h-7 w-7" aria-hidden="true" />
            </div>

            <h2 className="mt-4 font-display text-lg font-extrabold italic text-[#0B1F4D]">
              Drop files here or select from your device
            </h2>
            <p className="mt-1.5 max-w-md text-xs sm:text-sm font-bold italic text-[#1E293B]">
              Photos, videos, PDFs, documents, audio tracks, ZIP archives and more. Multiple files supported.
            </p>

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="mt-5 inline-flex min-h-[48px] items-center gap-2 rounded-xl bg-[#1D4ED8] px-6 py-3 text-sm font-bold italic text-white hover:bg-[#1E40AF] transition-colors shadow-sm shadow-blue-700/15"
            >
              <FolderPlus className="h-4 w-4" aria-hidden="true" />
              Choose Files
            </button>
          </div>

          {/* Selected Files Preview Panel */}
          <div className="rounded-2xl border border-slate-300 bg-white p-5 sm:p-6 shadow-sm">
            <div className="flex items-center justify-between gap-4 border-b border-slate-200 pb-3.5">
              <div>
                <h3 className="font-display text-base font-extrabold italic text-[#0B1F4D]">Selected Files</h3>
                <p className="text-xs font-bold italic text-[#1E293B] font-mono-tabular">
                  {queuedFiles.length} {queuedFiles.length === 1 ? 'file' : 'files'} · {formatBytes(totalSize)} total
                </p>
              </div>
              {queuedFiles.length > 0 && (
                <button
                  type="button"
                  onClick={onClearFiles}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold italic text-[#0B1F4D] hover:bg-[#FEF2F2] hover:text-[#DC2626] transition-colors"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Clear all
                </button>
              )}
            </div>

            {queuedFiles.length === 0 ? (
              <p className="py-8 text-center text-sm font-bold italic text-[#334155]">
                No files selected yet. Add one or more files above to preview them here.
              </p>
            ) : (
              <ul className="mt-3 divide-y divide-slate-200 max-h-80 overflow-y-auto pr-1">
                {queuedFiles.map((item) => (
                  <li key={item.id} className="flex items-center justify-between gap-3 py-3 first:pt-1 last:pb-1">
                    <div className="flex items-center gap-3 min-w-0">
                      {item.previewUrl ? (
                        <img
                          src={item.previewUrl}
                          alt={item.name}
                          referrerPolicy="no-referrer"
                          className="h-11 w-11 shrink-0 rounded-lg object-cover border border-slate-300"
                        />
                      ) : (
                        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-[#EFF6FF] text-[#1D4ED8]">
                          <FileCategoryIcon category={item.category} className="h-5 w-5" />
                        </div>
                      )}
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold italic text-[#0B1F4D]">{item.name}</p>
                        <p className="text-xs font-bold italic text-[#1E293B] truncate">
                          {item.mimeType || item.category} ·{' '}
                          <span className="font-mono-tabular">{formatBytes(item.size)}</span>
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => onRemoveFile(item.id)}
                      aria-label={`Remove ${item.name}`}
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[#0B1F4D] hover:bg-[#FEF2F2] hover:text-[#DC2626] transition-colors"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        {/* Right Column: Target Recipient & Shake-to-Send Stage */}
        <div className="lg:col-span-5 space-y-5">
          {/* Recipient Selector */}
          <div className="rounded-2xl border border-slate-300 bg-white p-5 sm:p-6 space-y-4 shadow-sm">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-base font-extrabold italic text-[#0B1F4D]">
                  Connected Devices (Send &amp; Receive)
                </h3>
                {peers.length > 0 && (
                  <p className="text-[11px] font-bold italic text-[#1E293B]">
                    Two-way link active — send or receive anytime
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={onOpenScanner}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#DC2626]/30 bg-[#FEF2F2] px-3 py-1.5 text-xs font-bold italic text-[#DC2626] hover:bg-[#FEE2E2] transition-colors whitespace-nowrap shrink-0"
              >
                <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
                Scan QR
              </button>
            </div>

            {peers.length === 0 ? (
              <div className="space-y-3 rounded-xl border border-dashed border-slate-300 bg-[#F7F9FC] p-4">
                <p className="text-xs font-bold italic text-[#1E293B] leading-relaxed">
                  {isOnline
                    ? "No receiving device paired. Scan the recipient's QR code (phone or laptop) or enter their 6-character code below."
                    : "Offline Mode: Connect both devices to the same Wi-Fi or mobile hotspot, open Receive on the other device for Step 1 Offline QR, then tap Scan QR below."}
                </p>
                <form onSubmit={handlePairSubmit} className="flex items-center gap-2">
                  <input
                    type="text"
                    value={pairCodeInput}
                    onChange={(e) => setPairCodeInput(e.target.value)}
                    placeholder={isOnline ? 'VX49K2 or VX1:...' : 'Paste VX1:... offline code'}
                    aria-label="Enter 6-character code or offline pairing token"
                    className="font-mono-tabular h-11 flex-1 rounded-xl border border-slate-300 bg-white px-3 text-sm font-bold italic text-[#0B1F4D] placeholder:text-slate-500 focus:border-[#1D4ED8] focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={!extractedPairPayload}
                    className="min-h-[44px] rounded-xl bg-[#1D4ED8] px-4 text-xs font-bold italic text-white hover:bg-[#1E40AF] disabled:opacity-45 transition-colors whitespace-nowrap"
                  >
                    Connect
                  </button>
                </form>
              </div>
            ) : (
              <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                {peers.length > 1 && (
                  <button
                    type="button"
                    onClick={() => onSelectPeer('__ALL__')}
                    className={`flex w-full items-center justify-between gap-3 rounded-xl border p-3.5 text-left transition-colors ${
                      isBroadcastAll
                        ? 'border-[#1D4ED8] bg-[#EFF6FF]'
                        : 'border-slate-300 bg-[#F7F9FC] hover:border-slate-400'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#1D4ED8] text-white">
                        <Users className="h-5 w-5" aria-hidden="true" />
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold italic text-[#0B1F4D]">
                          All Connected Devices ({peers.length})
                        </p>
                        <p className="text-xs font-bold italic text-[#1E293B]">
                          {readyPeers.length} of {peers.length} ready · Everyone receives at once
                        </p>
                      </div>
                    </div>
                    <Link2
                      className={`h-4 w-4 shrink-0 ${readyPeers.length > 0 ? 'text-[#1D4ED8]' : 'text-[#DC2626]'}`}
                      aria-hidden="true"
                    />
                  </button>
                )}

                {peers.map((peer) => {
                  const selected = !isBroadcastAll && selectedPeer?.deviceId === peer.deviceId;
                  const ready = peer.webrtcState === 'channel-open' || peer.webrtcState === 'connected';
                  return (
                    <div
                      key={peer.deviceId}
                      className={`flex items-center justify-between gap-3 rounded-xl border p-3 transition-colors ${
                        selected
                          ? 'border-[#1D4ED8] bg-[#EFF6FF]'
                          : 'border-slate-300 bg-[#F7F9FC] hover:border-slate-400'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => onSelectPeer(peer.deviceId)}
                        className="flex flex-1 items-center gap-3 text-left min-w-0"
                      >
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white text-[#1D4ED8] border border-slate-300">
                          <DeviceIcon type={peer.deviceType} className="h-4 w-4" />
                        </div>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-bold italic text-[#0B1F4D]">{peer.deviceName}</p>
                          <p className="text-xs font-bold italic text-[#1E293B]">
                            {ready
                              ? peer.usingRelay
                                ? 'Connected · TURN relay'
                                : 'Connected · Direct P2P'
                              : peer.webrtcState === 'failed'
                                ? 'Connection failed'
                                : 'Establishing channel...'}
                          </p>
                        </div>
                      </button>

                      <div className="flex items-center gap-2 shrink-0">
                        {ready ? (
                          <Link2 className="h-4 w-4 text-[#1D4ED8]" aria-label="Connected" />
                        ) : (
                          <button
                            type="button"
                            onClick={() => onReconnectPeer(peer.deviceId)}
                            title="Retry peer connection"
                            className="flex h-8 w-8 items-center justify-center rounded-lg text-[#DC2626] hover:bg-[#FEF2F2]"
                          >
                            <RefreshCw className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Shake-to-Send & Tap-to-Send Control Panel */}
          <div className="rounded-2xl border border-slate-300 bg-white p-6 space-y-5 shadow-sm">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-base font-extrabold italic text-[#0B1F4D]">Send Methods</h3>
                <p className="text-xs font-bold italic text-[#1E293B]">
                  {isBroadcastAll
                    ? `Target: All ${readyPeers.length} ready devices`
                    : selectedPeer
                      ? `Target: ${selectedPeer.deviceName}`
                      : settings.shakeEnabled
                        ? 'Shake your phone to send.'
                        : 'Tap Send below when ready.'}
                </p>
              </div>
              {launchPulseActive && (
                <span className="text-xs font-bold italic text-[#DC2626]">Launching...</span>
              )}
            </div>

            {/* Interactive Royal Blue & Crimson Shake Chamber */}
            <div className="relative flex flex-col items-center justify-center overflow-hidden rounded-2xl bg-gradient-to-br from-[#0B1F4D] via-[#13327A] to-[#991B1B] px-4 py-6 text-center text-white">
              <motion.button
                type="button"
                onClick={motionPermission === 'prompt' || motionPermission === 'denied' ? handleEnableMotion : undefined}
                aria-label={
                  motionPermission === 'prompt' || motionPermission === 'denied'
                    ? 'Enable motion sensor for Shake to Send'
                    : 'Shake sensor status'
                }
                animate={
                  shakeTriggeredPulse && settings.animationsEnabled
                    ? { scale: [1, 1.18, 1] }
                    : shakeIntensity > 0.12 && settings.animationsEnabled
                      ? { scale: 1 + shakeIntensity * 0.18 }
                      : { scale: 1 }
                }
                transition={{ duration: 0.12 }}
                className={`relative flex h-24 w-24 items-center justify-center rounded-full border-2 ${
                  shakeTriggeredPulse
                    ? 'border-white bg-[#DC2626] text-white shadow-[0_0_36px_rgba(220,38,38,0.65)]'
                    : canSend && settings.shakeEnabled && motionPermission === 'granted'
                      ? 'border-[#EF4444] bg-white text-[#0B1F4D] shadow-[0_0_32px_rgba(239,68,68,0.4)]'
                      : sensorActive && settings.shakeEnabled
                        ? 'border-white/75 bg-white/15 text-white'
                        : 'border-white/35 bg-white/10 text-white'
                }`}
              >
                <Smartphone className="h-9 w-9" aria-hidden="true" />
              </motion.button>

              {!settings.shakeEnabled ? (
                <p className="mt-4 text-xs font-bold italic text-white">
                  Shake-to-send is disabled in Settings.
                </p>
              ) : !motionSupport.supported ? (
                <p className="mt-4 text-xs font-bold italic text-white">
                  Motion sensors unavailable on this browser. Use Tap to Send below.
                </p>
              ) : motionPermission === 'denied' ? (
                <div className="mt-4 space-y-2">
                  <p className="text-xs font-bold italic text-red-100">
                    Motion permission denied. Allow Motion &amp; Orientation access in Safari/browser settings, then reload.
                  </p>
                  <button
                    type="button"
                    onClick={handleEnableMotion}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#DC2626] px-4 text-xs font-bold italic text-white hover:bg-[#B91C1C]"
                  >
                    Retry Sensor Permission
                  </button>
                </div>
              ) : motionPermission === 'prompt' ? (
                <div className="mt-4 space-y-2.5">
                  <p className="text-xs font-bold italic text-white">
                    Tap below once to enable phone shake detection on iOS.
                  </p>
                  <button
                    type="button"
                    onClick={handleEnableMotion}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#DC2626] px-5 py-2 text-xs font-bold italic text-white shadow-md hover:bg-[#B91C1C] transition-colors"
                  >
                    <Activity className="h-4 w-4 text-white" aria-hidden="true" />
                    Enable Shake Sensor
                  </button>
                </div>
              ) : (
                <div className="mt-4 space-y-2.5 w-full max-w-xs">
                  <p className="text-sm font-bold italic text-white">
                    {shakeFeedback
                      ? shakeFeedback
                      : canSend
                        ? 'Ready — shake your phone briskly to send!'
                        : queuedFiles.length === 0
                          ? 'Choose files, then shake your phone to send.'
                          : 'Pair a receiving device, then shake to send.'}
                  </p>
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-white/25">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-white to-[#EF4444] transition-all duration-75"
                      style={{ width: `${Math.round(shakeIntensity * 100)}%` }}
                    />
                  </div>
                  <p className="text-[11px] font-bold italic text-white/95">
                    {sensorActive
                      ? `Sensor active · ${queuedFiles.length > 0 ? 'Files ready' : 'Add files'} · ${isPeerReady ? 'Device paired' : 'Pair device'}`
                      : sensorTimedOut
                        ? 'Waiting for phone motion — if testing inside a preview frame, open the direct app URL in Chrome/Safari.'
                        : 'Connecting to motion sensor...'}
                  </p>
                </div>
              )}
            </div>

            {/* Primary Manual TAP TO SEND Button in Signal Red */}
            <button
              type="button"
              disabled={!canSend}
              onClick={() => onSend('tap')}
              className="flex w-full min-h-[52px] items-center justify-center gap-2.5 rounded-2xl bg-[#DC2626] px-6 py-3.5 text-sm font-extrabold italic tracking-wide text-white shadow-lg shadow-red-600/20 hover:bg-[#B91C1C] disabled:cursor-not-allowed disabled:opacity-45 transition-all"
            >
              <Send className="h-4 w-4" aria-hidden="true" />
              {isBroadcastAll
                ? `TAP TO SEND TO ALL (${readyPeers.length} DEVICES)`
                : selectedPeer
                  ? `TAP TO SEND TO ${selectedPeer.deviceName.toUpperCase()}`
                  : 'TAP TO SEND'}
            </button>

            {queuedFiles.length > 0 && !isPeerReady && (
              <p className="text-center text-xs font-bold italic text-[#DC2626]">
                {selectedPeer
                  ? `Waiting for WebRTC channel with ${selectedPeer.deviceName} to open...`
                  : peers.length > 0
                    ? 'Waiting for peer channels to finish linking...'
                    : 'Pair with one or more receiving devices above to enable sending.'}
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
