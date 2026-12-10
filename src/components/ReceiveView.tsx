import React, { useEffect, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  ArrowLeft,
  ArrowUpFromLine,
  Camera,
  Check,
  CheckCircle2,
  Copy,
  RefreshCw,
  ShieldCheck,
  Users,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { extractOfflineTokenString } from '../services/offlineSignaling';
import {
  ActiveTransferState,
  ConnectionPhase,
  OfflinePairingState,
  PeerDevice,
  ReceivedSessionFile,
  RoomSessionInfo,
  VortexxSettings,
} from '../types/vortexx';
import { DeviceIcon } from './DeviceIcon';
import { SessionDownloadsTray } from './SessionDownloadsTray';
import { TransferOrbStage } from './TransferOrbStage';

interface ReceiveViewProps {
  deviceName: string;
  isOnline: boolean;
  signalingOpen: boolean;
  connectionPhase: ConnectionPhase;
  room: RoomSessionInfo | null;
  peers: PeerDevice[];
  pairingLoading: boolean;
  serverUnreachable: boolean;
  offlinePairing: OfflinePairingState;
  activeIncoming: ActiveTransferState | null;
  activeOutgoing: ActiveTransferState | null;
  sessionDownloads: ReceivedSessionFile[];
  settings: VortexxSettings;
  onStartNewSession: () => void;
  onStartOfflineOffer: () => void;
  onOpenScanner: () => void;
  onSubmitOfflineAnswer: (token: string) => void;
  onLeaveSession: () => void;
  onBack: () => void;
  onSwitchToShare: () => void;
  onPauseTransfer: (transferId: string) => void;
  onResumeTransfer: (transferId: string) => void;
  onCancelTransfer: (transferId: string) => void;
  onDismissIncoming: () => void;
  onDismissOutgoing: () => void;
  onRemoveDownload: (id: string) => void;
  onClearDownloads: () => void;
}

export const ReceiveView: React.FC<ReceiveViewProps> = ({
  deviceName,
  isOnline,
  signalingOpen,
  connectionPhase,
  room,
  peers,
  pairingLoading,
  serverUnreachable,
  offlinePairing,
  activeIncoming,
  activeOutgoing,
  sessionDownloads,
  settings,
  onStartNewSession,
  onStartOfflineOffer,
  onOpenScanner,
  onSubmitOfflineAnswer,
  onLeaveSession,
  onBack,
  onSwitchToShare,
  onPauseTransfer,
  onResumeTransfer,
  onCancelTransfer,
  onDismissIncoming,
  onDismissOutgoing,
  onRemoveDownload,
  onClearDownloads,
}) => {
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedOffer, setCopiedOffer] = useState(false);
  const [answerDraft, setAnswerDraft] = useState('');
  const [pairTab, setPairTab] = useState<'online' | 'offline'>(
    !isOnline ? 'offline' : 'online'
  );
  const [remainingMinutes, setRemainingMinutes] = useState<number>(45);

  useEffect(() => {
    if (!isOnline || serverUnreachable) {
      setPairTab('offline');
    }
  }, [isOnline, serverUnreachable]);

  useEffect(() => {
    if (pairTab === 'offline' && offlinePairing.stage === 'idle') {
      onStartOfflineOffer();
    }
  }, [pairTab, offlinePairing.stage, onStartOfflineOffer]);

  useEffect(() => {
    if (!room) return;
    const updateTimer = () => {
      const diff = Math.max(0, room.expiresAt - Date.now());
      setRemainingMinutes(Math.ceil(diff / 60_000));
    };
    updateTimer();
    const timer = window.setInterval(updateTimer, 15_000);
    return () => window.clearInterval(timer);
  }, [room]);

  useEffect(() => {
    let sentinel: { release?: () => Promise<void> } | null = null;
    const nav = navigator as unknown as {
      wakeLock?: { request: (type: 'screen') => Promise<{ release: () => Promise<void> }> };
    };
    if (nav.wakeLock) {
      nav.wakeLock
        .request('screen')
        .then((s) => {
          sentinel = s;
        })
        .catch(() => {});
    }
    return () => {
      sentinel?.release?.().catch(() => {});
    };
  }, []);

  const pairUrl = room ? `${window.location.origin}/?pair=${room.code}` : '';
  const connectedPeers = peers.filter(
    (p) => p.webrtcState === 'channel-open' || p.webrtcState === 'connected'
  );
  const connectedPeer = connectedPeers[0] || null;
  const animationsOn = settings.animationsEnabled && !settings.reducedMotionOverride;

  const copyText = async (text: string, which: 'code' | 'link' | 'offer') => {
    try {
      await navigator.clipboard.writeText(text);
      if (which === 'code') {
        setCopiedCode(true);
        setTimeout(() => setCopiedCode(false), 1800);
      } else if (which === 'link') {
        setCopiedLink(true);
        setTimeout(() => setCopiedLink(false), 1800);
      } else {
        setCopiedOffer(true);
        setTimeout(() => setCopiedOffer(false), 1800);
      }
    } catch {
      // Ignore clipboard failure
    }
  };

  const validAnswerToken = extractOfflineTokenString(answerDraft);

  const handleAnswerPasteSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (validAnswerToken) {
      onSubmitOfflineAnswer(validAnswerToken);
      setAnswerDraft('');
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6 lg:py-10">
      {/* Top row */}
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
            <h1 className="font-display text-2xl font-extrabold italic text-[#0B1F4D]">Receive Files</h1>
            <p className="text-xs font-bold italic text-[#1E293B]">
              {connectedPeers.length > 1
                ? `${connectedPeers.length} devices connected · Up to 32 devices supported in one session`
                : connectedPeer
                  ? `Connected to ${connectedPeer.deviceName}`
                  : `${deviceName} · Scan QR code or pair offline over Wi-Fi / hotspot`}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {connectedPeer && (
            <button
              type="button"
              onClick={onSwitchToShare}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#DC2626] px-3.5 py-2 text-xs font-bold italic text-white hover:bg-[#B91C1C] transition-colors shadow-sm"
            >
              <ArrowUpFromLine className="h-3.5 w-3.5" aria-hidden="true" />
              {connectedPeers.length > 1
                ? `Send to All (${connectedPeers.length})`
                : `Send to ${connectedPeer.deviceName}`}
            </button>
          )}
          {pairTab === 'online' ? (
            <button
              type="button"
              onClick={onStartNewSession}
              disabled={!isOnline}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-bold italic text-[#0B1F4D] hover:border-[#1D4ED8] hover:bg-[#EFF6FF] disabled:opacity-45 transition-colors"
            >
              <RefreshCw className="h-3.5 w-3.5 text-[#1D4ED8]" aria-hidden="true" />
              New Code
            </button>
          ) : (
            <button
              type="button"
              onClick={onStartOfflineOffer}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-bold italic text-[#0B1F4D] hover:border-[#1D4ED8] hover:bg-[#EFF6FF] transition-colors"
            >
              <RefreshCw className="h-3.5 w-3.5 text-[#1D4ED8]" aria-hidden="true" />
              New Offline QR
            </button>
          )}
          {(room || peers.length > 0) && (
            <button
              type="button"
              onClick={onLeaveSession}
              className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-bold italic text-[#0B1F4D] hover:border-[#DC2626] hover:bg-[#FEF2F2] hover:text-[#DC2626] transition-colors"
            >
              Close Session
            </button>
          )}
        </div>
      </div>

      {/* DEVICE CONNECTED Banner */}
      {connectedPeer && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-2xl border border-[#1D4ED8]/30 bg-[#EFF6FF] p-5">
          <div className="flex items-center gap-3.5">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#1D4ED8] text-white shadow-sm">
              <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
            </div>
            <div>
              <p className="font-display text-sm font-extrabold italic tracking-wider text-[#1D4ED8]">
                {connectedPeers.length > 1
                  ? `${connectedPeers.length} DEVICES CONNECTED`
                  : `DEVICE CONNECTED · ${connectedPeer.deviceName}`}
              </p>
              <p className="mt-0.5 text-sm font-bold italic text-[#0B1F4D]">
                {connectedPeers.length > 3
                  ? `${connectedPeers.slice(0, 3).map((p) => p.deviceName).join(', ')} and ${connectedPeers.length - 3} more paired`
                  : connectedPeers.map((p) => p.deviceName).join(', ')}{' '}
                {connectedPeers.length === 1 ? 'is' : 'are'} paired via encrypted WebRTC
              </p>
            </div>
          </div>
          <span className="text-xs font-bold italic text-[#1D4ED8] shrink-0">
            Two-way link active · Send or receive without disconnecting
          </span>
        </div>
      )}

      {/* Active Incoming & Outgoing Transfer Stages */}
      {activeIncoming && (
        <TransferOrbStage
          transfer={activeIncoming}
          animationsEnabled={animationsOn}
          onPause={() => onPauseTransfer(activeIncoming.transferId)}
          onResume={() => onResumeTransfer(activeIncoming.transferId)}
          onCancel={() => onCancelTransfer(activeIncoming.transferId)}
          onDismiss={onDismissIncoming}
        />
      )}

      {activeOutgoing && (
        <TransferOrbStage
          transfer={activeOutgoing}
          animationsEnabled={animationsOn}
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

      {/* Main Split: QR & Pairing Code + Animated Discovery Radar */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-stretch">
        {/* Left: QR Code & Pairing Credentials */}
        <div className="lg:col-span-6 flex flex-col items-center justify-between rounded-3xl border border-slate-300 bg-white p-7 sm:p-8 text-center shadow-sm">
          {/* Online / Offline Direct Mode Toggle */}
          <div className="w-full space-y-3">
            <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-slate-200 bg-[#F7F9FC] p-1">
              <button
                type="button"
                onClick={() => {
                  setPairTab('online');
                  if (!room && isOnline) onStartNewSession();
                }}
                disabled={!isOnline}
                className={`min-h-[38px] rounded-lg px-3 py-1.5 text-xs font-bold italic transition-colors ${
                  pairTab === 'online'
                    ? 'bg-[#1D4ED8] text-white shadow-xs'
                    : 'text-[#0B1F4D] hover:bg-white disabled:opacity-40'
                }`}
              >
                Online QR &amp; Code
              </button>
              <button
                type="button"
                onClick={() => setPairTab('offline')}
                className={`inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold italic transition-colors ${
                  pairTab === 'offline'
                    ? 'bg-[#DC2626] text-white shadow-xs'
                    : 'text-[#0B1F4D] hover:bg-white'
                }`}
              >
                <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
                Offline Wi-Fi QR
              </button>
            </div>

            {pairTab === 'online' ? (
              <div className="space-y-1">
                <h2 className="font-display text-lg font-extrabold italic text-[#0B1F4D]">Pairing QR Code</h2>
                <p className="text-xs font-bold italic text-[#1E293B]">
                  Scan with another phone&apos;s camera or inside VORTEXX DROP
                </p>
              </div>
            ) : (
              <div className="space-y-1">
                <h2 className="font-display text-lg font-extrabold italic text-[#0B1F4D]">
                  Offline Direct Pair (No Internet)
                </h2>
                <p className="text-xs font-bold italic text-[#1E293B]">
                  Step 1: Let the other phone scan this QR on the same Wi-Fi or mobile hotspot
                </p>
              </div>
            )}
          </div>

          {pairTab === 'online' ? (
            <>
              <div className="my-7 flex items-center justify-center">
                {pairingLoading ? (
                  <div className="flex w-64 flex-col items-center justify-center gap-3 rounded-2xl border border-slate-300 bg-[#F7F9FC] p-5 text-center">
                    <div className="h-8 w-8 animate-spin rounded-full border-2 border-[#1D4ED8] border-t-transparent" />
                    <span className="text-xs font-bold italic text-[#0B1F4D]">
                      {signalingOpen ? 'Generating session...' : 'Waking up server & connecting...'}
                    </span>
                    <button
                      type="button"
                      onClick={() => setPairTab('offline')}
                      className="mt-1 rounded-lg border border-[#DC2626]/30 bg-[#FEF2F2] px-3 py-1.5 text-[11px] font-bold italic text-[#DC2626] hover:bg-[#FEE2E2] transition-colors"
                    >
                      Use Direct Wi-Fi QR instead
                    </button>
                  </div>
                ) : !room ? (
                  <div className="flex w-64 flex-col items-center justify-center gap-3 rounded-2xl border border-[#FCA5A5] bg-[#FEF2F2]/60 p-5 text-center">
                    <WifiOff className="h-7 w-7 text-[#DC2626]" aria-hidden="true" />
                    <p className="text-xs font-bold italic text-[#0B1F4D]">
                      Could not reach online pairing server yet.
                    </p>
                    <div className="flex flex-col gap-2 w-full">
                      <button
                        type="button"
                        onClick={onStartNewSession}
                        className="min-h-[38px] w-full rounded-xl bg-[#1D4ED8] px-3 py-1.5 text-xs font-bold italic text-white hover:bg-[#1E40AF] transition-colors"
                      >
                        Retry Online QR
                      </button>
                      <button
                        type="button"
                        onClick={() => setPairTab('offline')}
                        className="min-h-[38px] w-full rounded-xl bg-[#DC2626] px-3 py-1.5 text-xs font-bold italic text-white hover:bg-[#B91C1C] transition-colors"
                      >
                        Use Direct Wi-Fi QR
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="rounded-3xl border-2 border-[#1D4ED8]/25 bg-white p-4 shadow-lg shadow-blue-900/10">
                    <QRCodeSVG
                      value={pairUrl}
                      size={208}
                      level="M"
                      bgColor="#FFFFFF"
                      fgColor="#0B1F4D"
                    />
                  </div>
                )}
              </div>

              {room && (
                <div className="w-full space-y-4">
                  <div className="rounded-2xl border border-slate-300 bg-[#F7F9FC] p-4">
                    <p className="text-xs font-bold italic text-[#1E293B]">Temporary Connection Code</p>
                    <div className="mt-1.5 flex items-center justify-center gap-3">
                      <span className="font-mono-tabular text-3xl font-extrabold italic tracking-[0.22em] text-[#DC2626]">
                        {room.code}
                      </span>
                      <button
                        type="button"
                        onClick={() => copyText(room.code, 'code')}
                        aria-label="Copy pairing code"
                        className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-300 bg-white text-[#0B1F4D] hover:border-[#1D4ED8] hover:text-[#1D4ED8] transition-colors"
                      >
                        {copiedCode ? <Check className="h-4 w-4 text-[#1D4ED8]" /> : <Copy className="h-4 w-4" />}
                      </button>
                    </div>
                    <p className="mt-2 text-xs font-bold italic text-[#1E293B] font-mono-tabular">
                      Expires in {remainingMinutes} min
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => copyText(pairUrl, 'link')}
                    className="inline-flex w-full min-h-[44px] items-center justify-center gap-2 rounded-xl border border-[#1D4ED8]/30 bg-[#EFF6FF] px-4 py-2.5 text-xs font-bold italic text-[#1D4ED8] hover:bg-[#DBEAFE] transition-colors"
                  >
                    {copiedLink ? <Check className="h-4 w-4 text-[#1D4ED8]" /> : <Copy className="h-4 w-4" />}
                    {copiedLink ? 'Pairing link copied' : 'Copy direct pairing link'}
                  </button>
                </div>
              )}
            </>
          ) : (
            <div className="mt-5 w-full space-y-5">
              <div className="flex items-center justify-center">
                {offlinePairing.stage === 'error' ? (
                  <div className="flex w-64 flex-col items-center justify-center gap-3 rounded-2xl border border-[#FCA5A5] bg-[#FEF2F2]/60 p-5 text-center">
                    <WifiOff className="h-7 w-7 text-[#DC2626]" aria-hidden="true" />
                    <p className="text-xs font-bold italic text-[#0B1F4D]">
                      Could not prepare direct pairing QR on this browser.
                    </p>
                    <button
                      type="button"
                      onClick={onStartOfflineOffer}
                      className="min-h-[38px] rounded-xl bg-[#DC2626] px-4 py-1.5 text-xs font-bold italic text-white hover:bg-[#B91C1C] transition-colors"
                    >
                      Retry Direct QR
                    </button>
                  </div>
                ) : offlinePairing.stage === 'generating_offer' ||
                offlinePairing.stage === 'finalizing' ||
                !offlinePairing.offerToken ? (
                  <div className="flex h-56 w-56 flex-col items-center justify-center gap-3 rounded-2xl border border-slate-300 bg-[#F7F9FC]">
                    <div className="h-8 w-8 animate-spin rounded-full border-2 border-[#DC2626] border-t-transparent" />
                    <span className="text-xs font-bold italic text-[#0B1F4D]">
                      {offlinePairing.stage === 'finalizing'
                        ? 'Completing offline link...'
                        : 'Preparing local Offer QR...'}
                    </span>
                  </div>
                ) : (
                  <div className="rounded-3xl border-2 border-[#DC2626]/30 bg-white p-4 shadow-lg shadow-red-900/10">
                    <QRCodeSVG
                      value={offlinePairing.offerToken}
                      size={208}
                      level="L"
                      bgColor="#FFFFFF"
                      fgColor="#0B1F4D"
                    />
                  </div>
                )}
              </div>

              {offlinePairing.offerToken && (
                <button
                  type="button"
                  onClick={() => copyText(offlinePairing.offerToken!, 'offer')}
                  className="inline-flex w-full min-h-[40px] items-center justify-center gap-2 rounded-xl border border-slate-300 bg-[#F7F9FC] px-4 py-2 text-xs font-bold italic text-[#0B1F4D] hover:border-[#1D4ED8] hover:text-[#1D4ED8] transition-colors"
                >
                  {copiedOffer ? <Check className="h-4 w-4 text-[#1D4ED8]" /> : <Copy className="h-4 w-4" />}
                  {copiedOffer ? 'Step 1 Offer Code copied' : 'Copy Step 1 Offer Code'}
                </button>
              )}

              {/* Step 2: Scan Answer QR */}
              <div className="rounded-2xl border border-[#1D4ED8]/25 bg-[#EFF6FF] p-4 text-left space-y-3">
                <p className="text-xs font-bold italic text-[#0B1F4D]">
                  Step 2: After the other device shows its Answer QR, scan it below to link directly:
                </p>
                <button
                  type="button"
                  onClick={onOpenScanner}
                  className="inline-flex w-full min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#DC2626] px-4 py-2.5 text-xs font-extrabold italic text-white hover:bg-[#B91C1C] transition-colors shadow-sm"
                >
                  <Camera className="h-4 w-4" aria-hidden="true" />
                  Scan Step 2 Answer QR
                </button>

                <form onSubmit={handleAnswerPasteSubmit} className="flex items-center gap-2">
                  <input
                    type="text"
                    value={answerDraft}
                    onChange={(e) => setAnswerDraft(e.target.value)}
                    placeholder="Or paste Answer VX1:..."
                    aria-label="Paste offline Answer token"
                    className="font-mono-tabular h-10 flex-1 rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold italic text-[#0B1F4D] placeholder:text-slate-500 focus:border-[#1D4ED8] focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={!validAnswerToken}
                    className="min-h-[40px] rounded-xl bg-[#1D4ED8] px-3.5 text-xs font-bold italic text-white hover:bg-[#1E40AF] disabled:opacity-45 transition-colors whitespace-nowrap"
                  >
                    Link
                  </button>
                </form>
              </div>
            </div>
          )}
        </div>

        {/* Right: Device Discovery Radar & Connected Senders */}
        <div className="lg:col-span-6 flex flex-col justify-between rounded-3xl border border-slate-300 bg-white p-7 sm:p-8 shadow-sm">
          <div>
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-display text-lg font-extrabold italic text-[#0B1F4D]">Device Discovery</h2>
              <span className="inline-flex items-center gap-1.5 text-xs font-bold italic text-[#1D4ED8]">
                <Wifi className="h-3.5 w-3.5" aria-hidden="true" />
                {connectionPhase === 'offline_p2p'
                  ? 'Offline Direct P2P'
                  : connectionPhase === 'connected'
                    ? 'Direct P2P'
                    : connectionPhase === 'relay_connected'
                      ? 'TURN Relay'
                      : 'Listening'}
              </span>
            </div>
            <p className="mt-1 text-xs font-bold italic text-[#1E293B]">
              {connectedPeers.length > 1
                ? `${connectedPeers.length} devices paired in this session`
                : connectedPeer
                  ? `Paired with ${connectedPeer.deviceName}`
                  : peers.length === 0
                    ? 'Ready to accept encrypted peer connections from up to 32 devices.'
                    : `${peers.length} ${peers.length === 1 ? 'device' : 'devices'} in this session`}
            </p>
          </div>

          {/* Animated Royal Navy & Crimson Discovery Radar */}
          <div className="relative my-8 flex h-56 items-center justify-center overflow-hidden rounded-2xl bg-gradient-to-br from-[#0B1F4D] via-[#13327A] to-[#991B1B]">
            {animationsOn && (
              <>
                <span
                  aria-hidden="true"
                  className="vx-radar-wave absolute h-28 w-28 rounded-full border border-white/45"
                />
                <span
                  aria-hidden="true"
                  className="vx-radar-wave absolute h-28 w-28 rounded-full border border-[#EF4444]/75"
                  style={{ animationDelay: '1.3s' }}
                />
              </>
            )}
            <div
              aria-hidden="true"
              className="vx-orbit-slow absolute h-40 w-40 rounded-full border border-dashed border-white/25"
            />
            <div
              aria-hidden="true"
              className="vx-orbit-reverse absolute h-28 w-28 rounded-full border border-[#EF4444]/55"
            />

            <div className="relative z-10 flex flex-col items-center gap-2 text-center px-4">
              <div
                className={`flex h-14 w-14 items-center justify-center rounded-2xl shadow-lg ${
                  connectedPeer
                    ? 'bg-white text-[#DC2626]'
                    : 'bg-[#DC2626] text-white'
                }`}
              >
                {connectedPeers.length > 1 ? (
                  <Users className="h-6 w-6" aria-hidden="true" />
                ) : (
                  <DeviceIcon type={connectedPeer ? connectedPeer.deviceType : 'desktop'} className="h-6 w-6" />
                )}
              </div>
              <span className="text-xs font-bold italic text-white">
                {connectedPeers.length > 1
                  ? `${connectedPeers.length} Connected Devices`
                  : connectedPeer
                    ? `Connected: ${connectedPeer.deviceName}`
                    : deviceName}
              </span>
            </div>
          </div>

          {/* Connected Senders List */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold italic text-[#0B1F4D]">Connected Peers ({peers.length})</h3>
              {peers.length > 0 && (
                <span className="font-mono-tabular text-xs font-bold italic text-[#DC2626]">
                  {connectedPeers.length} ready
                </span>
              )}
            </div>
            {peers.length === 0 ? (
              <p className="rounded-xl border border-dashed border-[#FCA5A5] bg-[#FEF2F2]/40 p-4 text-xs font-bold italic text-[#1E293B]">
                Waiting for devices to scan the QR code or enter code{' '}
                <span className="font-mono-tabular font-bold text-[#DC2626]">{room?.code || '------'}</span>.
              </p>
            ) : (
              <ul className="max-h-60 space-y-2 overflow-y-auto pr-1">
                {peers.map((peer) => {
                  const open = peer.webrtcState === 'channel-open' || peer.webrtcState === 'connected';
                  return (
                    <li
                      key={peer.deviceId}
                      className="flex items-center justify-between gap-3 rounded-xl border border-slate-300 bg-[#F7F9FC] px-4 py-3"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <DeviceIcon type={peer.deviceType} className="h-5 w-5 shrink-0 text-[#1D4ED8]" />
                        <div className="min-w-0">
                          <p className="truncate text-sm font-bold italic text-[#0B1F4D]">{peer.deviceName}</p>
                          <p className="text-xs font-bold italic text-[#1E293B]">
                            {open ? `${peer.deviceType} · Ready to transfer` : 'Negotiating WebRTC...'}
                          </p>
                        </div>
                      </div>
                      <span
                        className={`text-xs font-bold italic ${
                          open ? 'text-[#1D4ED8]' : 'text-[#DC2626]'
                        }`}
                      >
                        {open ? 'Connected' : 'Linking'}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}

            <div className="flex items-center gap-2 pt-2 text-xs font-bold italic text-[#1E293B]">
              <ShieldCheck className="h-4 w-4 shrink-0 text-[#DC2626]" aria-hidden="true" />
              <span>Recipient consent is required before any file is accepted or saved.</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
