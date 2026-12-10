import React, { useState } from 'react';
import {
  ArrowDownToLine,
  ArrowRight,
  ArrowUpFromLine,
  CheckCircle2,
  Link2,
  QrCode,
  Radio,
  RefreshCw,
  ShieldCheck,
  Wifi,
  WifiOff,
  XCircle,
} from 'lucide-react';
import {
  ActiveTransferState,
  AppView,
  ConnectionPhase,
  DeviceType,
  NearbyDevice,
  PeerDevice,
  ReceivedSessionFile,
  RoomSessionInfo,
  TransferHistoryRecord,
} from '../types/vortexx';
import { formatBytes } from '../utils/device';
import { DeviceIcon, FileCategoryIcon } from './DeviceIcon';
import { extractPairCodeFromQr } from './QrScannerModal';
import { SessionDownloadsTray } from './SessionDownloadsTray';
import { TransferOrbStage } from './TransferOrbStage';

interface HomeDashboardProps {
  deviceName: string;
  deviceType: DeviceType;
  connectionPhase: ConnectionPhase;
  room: RoomSessionInfo | null;
  peers: PeerDevice[];
  nearbyDevices: NearbyDevice[];
  history: TransferHistoryRecord[];
  autoDiscovery: boolean;
  animationsEnabled: boolean;
  activeOutgoing: ActiveTransferState | null;
  activeIncoming: ActiveTransferState | null;
  sessionDownloads: ReceivedSessionFile[];
  onNavigate: (view: AppView) => void;
  onOpenReceive: () => void;
  onOpenScanner: () => void;
  onJoinCode: (code: string) => void;
  onLeaveSession: () => void;
  onRefreshNearby: () => void;
  onPauseTransfer: (transferId: string) => void;
  onResumeTransfer: (transferId: string) => void;
  onCancelTransfer: (transferId: string) => void;
  onDismissOutgoing: () => void;
  onDismissIncoming: () => void;
  onRemoveDownload: (id: string) => void;
  onClearDownloads: () => void;
}

const PHASE_LABELS: Record<ConnectionPhase, { label: string; detail: string; tone: 'blue' | 'navy' | 'red' }> = {
  offline: { label: 'Offline ready', detail: 'App cached · Use Offline Pair (QR) on local Wi-Fi or hotspot', tone: 'red' },
  offline_p2p: { label: 'Offline local P2P', detail: 'Direct local Wi-Fi / hotspot transfer active', tone: 'blue' },
  connecting_signaling: { label: 'Connecting', detail: 'Establishing signaling link', tone: 'navy' },
  idle: { label: 'Ready to pair', detail: 'Signaling active · No active session', tone: 'blue' },
  waiting_for_peer: { label: 'Waiting for device', detail: 'Share QR or pairing code', tone: 'blue' },
  pairing: { label: 'Pairing', detail: 'Joining session', tone: 'blue' },
  negotiating_webrtc: { label: 'Linking peer', detail: 'Negotiating encrypted WebRTC channel', tone: 'blue' },
  connected: { label: 'Direct P2P ready', detail: 'Encrypted WebRTC DataChannel active', tone: 'blue' },
  relay_connected: { label: 'TURN relay ready', detail: 'Encrypted relay channel active', tone: 'blue' },
  error: { label: 'Reconnecting', detail: 'Signaling connection interrupted', tone: 'red' },
};

export const HomeDashboard: React.FC<HomeDashboardProps> = ({
  deviceName,
  deviceType,
  connectionPhase,
  room,
  peers,
  nearbyDevices,
  history,
  autoDiscovery,
  animationsEnabled,
  activeOutgoing,
  activeIncoming,
  sessionDownloads,
  onNavigate,
  onOpenReceive,
  onOpenScanner,
  onJoinCode,
  onLeaveSession,
  onRefreshNearby,
  onPauseTransfer,
  onResumeTransfer,
  onCancelTransfer,
  onDismissOutgoing,
  onDismissIncoming,
  onRemoveDownload,
  onClearDownloads,
}) => {
  const [codeInput, setCodeInput] = useState('');
  const statusInfo = PHASE_LABELS[connectionPhase];
  const extractedQuickPair = extractPairCodeFromQr(codeInput);

  const handleCodeSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (extractedQuickPair) {
      onJoinCode(extractedQuickPair);
      setCodeInput('');
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-10 px-4 py-8 sm:px-6 lg:py-12">
      {/* Hero Header */}
      <section className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
        <div className="max-w-2xl space-y-3">
          <div className="space-y-2.5">
            <h1 className="font-display text-4xl font-extrabold italic tracking-tight text-[#0B1F4D] sm:text-5xl">
              VORTEXX <span className="text-[#DC2626]">DROP</span>
            </h1>
            <div
              aria-hidden="true"
              className="h-[3px] w-28 rounded-full bg-gradient-to-r from-[#DC2626] via-[#EF4444] to-[#1D4ED8]"
            />
          </div>
          <p className="text-lg font-bold italic text-[#991B1B] sm:text-xl">
            Move anything. <span className="text-[#0B1F4D]">Anywhere.</span> Instantly.
          </p>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 pt-1 text-sm font-bold italic text-[#1E293B]">
            <span className="inline-flex items-center gap-2 font-bold text-[#0B1F4D]">
              <DeviceIcon type={deviceType} className="h-4 w-4 text-[#DC2626]" />
              {deviceName}
            </span>
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1.5">
              {connectionPhase === 'offline' || connectionPhase === 'error' ? (
                <WifiOff className="h-4 w-4 text-[#DC2626]" aria-hidden="true" />
              ) : (
                <Wifi
                  className={`h-4 w-4 ${statusInfo.tone === 'red' ? 'text-[#DC2626]' : 'text-[#1D4ED8]'}`}
                  aria-hidden="true"
                />
              )}
              <span
                className={
                  statusInfo.tone === 'red'
                    ? 'font-bold text-[#DC2626]'
                    : 'font-bold text-[#1D4ED8]'
                }
              >
                {statusInfo.label}
              </span>
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-bold text-[#0B1F4D]">
              {peers.length > 3
                ? `Connected to ${peers.length} devices (${peers.slice(0, 2).map((p) => p.deviceName).join(', ')} +${peers.length - 2} more)`
                : peers.length > 0
                  ? `Connected to ${peers.map((p) => p.deviceName).join(', ')}`
                  : statusInfo.detail}
            </span>
          </div>
        </div>

        {/* Quick Pair Control */}
        <form
          onSubmit={handleCodeSubmit}
          className="flex flex-wrap items-center gap-2.5 rounded-2xl border border-[#DC2626]/25 bg-white p-2.5 shadow-sm shadow-red-900/5"
        >
          <button
            type="button"
            onClick={onOpenScanner}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#DC2626]/30 bg-[#FEF2F2] px-4 py-2 text-sm font-bold italic text-[#DC2626] hover:bg-[#FEE2E2] transition-colors whitespace-nowrap shrink-0"
          >
            <QrCode className="h-4 w-4" aria-hidden="true" />
            Scan QR
          </button>
          <input
            type="text"
            value={codeInput}
            onChange={(e) => setCodeInput(e.target.value)}
            placeholder="Code or VX1:..."
            aria-label="Pairing code or offline token"
            className="font-mono-tabular h-11 w-40 rounded-xl border border-slate-300 bg-[#F7F9FC] px-3 text-sm font-bold italic text-[#0B1F4D] placeholder:font-bold placeholder:text-slate-600 focus:border-[#DC2626] focus:bg-white focus:outline-none"
          />
          <button
            type="submit"
            disabled={!extractedQuickPair}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#DC2626] px-4 py-2 text-sm font-bold italic text-white hover:bg-[#B91C1C] disabled:cursor-not-allowed disabled:opacity-45 transition-colors whitespace-nowrap shrink-0 shadow-sm shadow-red-600/20"
          >
            Pair
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </form>
      </section>

      {/* Active Two-Way Transfers & Session Downloads */}
      {activeIncoming && (
        <TransferOrbStage
          transfer={activeIncoming}
          animationsEnabled={animationsEnabled}
          onPause={() => onPauseTransfer(activeIncoming.transferId)}
          onResume={() => onResumeTransfer(activeIncoming.transferId)}
          onCancel={() => onCancelTransfer(activeIncoming.transferId)}
          onDismiss={onDismissIncoming}
        />
      )}

      {activeOutgoing && (
        <TransferOrbStage
          transfer={activeOutgoing}
          animationsEnabled={animationsEnabled}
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

      {/* Signature Royal Blue & Ruby Crimson Interactive SHARE & RECEIVE Cards */}
      <section className="grid grid-cols-1 gap-6 md:grid-cols-2">
        {/* SHARE: Royal Cobalt Blue with Crisp White & Crimson Orbit Accent */}
        <button
          type="button"
          onClick={() => onNavigate('share')}
          className="group relative overflow-hidden flex flex-col justify-between rounded-3xl border border-[#1E40AF] bg-gradient-to-br from-[#0B1F4D] via-[#15398E] to-[#1D4ED8] p-7 sm:p-8 text-left shadow-lg shadow-blue-900/15 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-xl hover:shadow-blue-900/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8]"
        >
          <div aria-hidden="true" className="pointer-events-none absolute -right-12 -top-12 h-52 w-52 rounded-full border border-[#EF4444]/30" />
          <div aria-hidden="true" className="pointer-events-none absolute -right-24 -top-24 h-80 w-80 rounded-full border border-white/10" />

          <div className="relative flex items-start justify-between gap-4">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-white text-[#1D4ED8] shadow-md transition-transform duration-200 group-hover:scale-105">
              <ArrowUpFromLine className="h-7 w-7" aria-hidden="true" />
            </div>
            <ArrowRight
              className="h-5 w-5 text-white transition-transform duration-200 group-hover:translate-x-1"
              aria-hidden="true"
            />
          </div>

          <div className="relative mt-8 space-y-2">
            <h2 className="font-display text-2xl font-extrabold italic tracking-tight text-white">SHARE</h2>
            <p className="text-sm sm:text-base font-bold italic text-white/95 leading-relaxed">
              Send photos, videos, documents and files to another device.
            </p>
          </div>

          <div className="relative mt-6 flex flex-wrap items-center gap-2 text-xs font-bold italic text-blue-100">
            <span>Shake-to-send</span>
            <span aria-hidden="true">·</span>
            <span>Multi-device broadcast</span>
            <span aria-hidden="true">·</span>
            <span>SHA-256 verified</span>
          </div>
        </button>

        {/* RECEIVE: Deep Ruby Crimson with Crisp White Typography */}
        <button
          type="button"
          onClick={onOpenReceive}
          className="group relative overflow-hidden flex flex-col justify-between rounded-3xl border border-[#B91C1C] bg-gradient-to-br from-[#7F1D1D] via-[#B91C1C] to-[#DC2626] p-7 sm:p-8 text-left shadow-lg shadow-red-900/20 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-xl hover:shadow-red-900/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#DC2626]"
        >
          <div aria-hidden="true" className="pointer-events-none absolute -right-12 -top-12 h-52 w-52 rounded-full border border-white/25" />
          <div aria-hidden="true" className="pointer-events-none absolute -right-24 -top-24 h-80 w-80 rounded-full border border-white/10" />

          <div className="relative flex items-start justify-between gap-4">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-white text-[#DC2626] shadow-md transition-transform duration-200 group-hover:scale-105">
              <ArrowDownToLine className="h-7 w-7" aria-hidden="true" />
            </div>
            <ArrowRight
              className="h-5 w-5 text-white transition-transform duration-200 group-hover:translate-x-1"
              aria-hidden="true"
            />
          </div>

          <div className="relative mt-8 space-y-2">
            <h2 className="font-display text-2xl font-extrabold italic tracking-tight text-white">RECEIVE</h2>
            <p className="text-sm sm:text-base font-bold italic text-white/95 leading-relaxed">
              Receive files from nearby or offline-paired devices.
            </p>
          </div>

          <div className="relative mt-6 flex flex-wrap items-center gap-2 text-xs font-bold italic text-red-100">
            <span>Instant QR pairing</span>
            <span aria-hidden="true">·</span>
            <span>Offline Wi-Fi mode</span>
            <span aria-hidden="true">·</span>
            <span>Direct peer stream</span>
          </div>
        </button>
      </section>

      {/* Connected Devices & Nearby Discovery */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="lg:col-span-7 rounded-2xl border border-slate-300 bg-white p-6 shadow-sm">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h3 className="font-display text-lg font-extrabold italic text-[#0B1F4D]">Connected Devices</h3>
              <p className="mt-0.5 text-xs font-bold italic text-[#1E293B]">
                {room
                  ? `Session ${room.code} · Two-way link active — send or receive anytime`
                  : peers.length > 0
                    ? 'Offline direct link · Two-way send & receive ready'
                    : 'Devices paired with your current session appear here'}
              </p>
            </div>
            {(room || peers.length > 0) && (
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={onOpenReceive}
                  className="min-h-[36px] rounded-lg border border-[#1D4ED8]/30 bg-[#EFF6FF] px-3 py-1.5 text-xs font-bold italic text-[#1D4ED8] hover:bg-[#DBEAFE] transition-colors whitespace-nowrap"
                >
                  Receive / QR
                </button>
                <button
                  type="button"
                  onClick={onLeaveSession}
                  className="min-h-[36px] rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-bold italic text-[#0B1F4D] hover:border-[#DC2626] hover:bg-[#FEF2F2] hover:text-[#DC2626] transition-colors whitespace-nowrap"
                >
                  Disconnect
                </button>
              </div>
            )}
          </div>

          {peers.length === 0 ? (
            <div className="mt-5 flex flex-col items-start justify-between gap-4 rounded-xl border border-dashed border-[#FCA5A5] bg-[#FEF2F2]/45 p-5 sm:flex-row sm:items-center">
              <div className="space-y-1">
                <p className="text-sm font-bold italic text-[#0B1F4D]">No devices paired yet</p>
                <p className="text-xs font-bold italic text-[#1E293B]">
                  Open Receive on one device to generate a QR code, then scan it from the second device.
                </p>
              </div>
              <button
                type="button"
                onClick={onOpenReceive}
                className="min-h-[40px] rounded-xl bg-[#DC2626] px-4 py-2 text-xs font-bold italic text-white hover:bg-[#B91C1C] transition-colors whitespace-nowrap shrink-0 shadow-sm shadow-red-600/15"
              >
                Show QR Code
              </button>
            </div>
          ) : (
            <ul className="mt-4 max-h-72 divide-y divide-slate-200 overflow-y-auto pr-1">
              {peers.map((peer) => {
                const isChannelOpen = peer.webrtcState === 'channel-open' || peer.webrtcState === 'connected';
                return (
                  <li key={peer.deviceId} className="flex items-center justify-between gap-4 py-3.5 first:pt-1 last:pb-0">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#EFF6FF] text-[#1D4ED8]">
                        <DeviceIcon type={peer.deviceType} className="h-5 w-5" />
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold italic text-[#0B1F4D]">{peer.deviceName}</p>
                        <p className="text-xs font-bold italic text-[#1E293B]">
                          {peer.deviceType} · {peer.usingRelay ? 'TURN relay' : 'Direct WebRTC'}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <span
                        className={`inline-flex items-center gap-1.5 text-xs font-bold italic ${
                          isChannelOpen ? 'text-[#1D4ED8]' : 'text-[#DC2626]'
                        }`}
                      >
                        <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
                        {isChannelOpen ? 'Connected' : 'Linking...'}
                      </span>
                      <button
                        type="button"
                        onClick={() => onNavigate('share')}
                        className="min-h-[36px] rounded-lg bg-[#1D4ED8] px-3 py-1.5 text-xs font-bold italic text-white hover:bg-[#1E40AF] transition-colors whitespace-nowrap"
                      >
                        Send
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}

          {autoDiscovery && (
            <div className="mt-5 border-t border-slate-200 pt-4">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2 text-xs font-bold italic text-[#0B1F4D]">
                  <Radio className="h-3.5 w-3.5 text-[#DC2626]" aria-hidden="true" />
                  Nearby receivers on your network
                </span>
                <button
                  type="button"
                  onClick={onRefreshNearby}
                  className="inline-flex items-center gap-1 text-xs font-bold italic text-[#1D4ED8] hover:text-[#1E40AF]"
                >
                  <RefreshCw className="h-3 w-3" aria-hidden="true" />
                  Scan
                </button>
              </div>
              {nearbyDevices.length === 0 ? (
                <p className="mt-2 text-xs font-bold italic text-[#334155]">
                  No discoverable receivers detected on this network yet.
                </p>
              ) : (
                <div className="mt-2.5 flex flex-wrap gap-2">
                  {nearbyDevices.map((nd) => (
                    <button
                      key={nd.deviceId}
                      type="button"
                      onClick={() => onJoinCode(nd.code)}
                      className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-[#1D4ED8]/30 bg-[#EFF6FF] px-3.5 py-2 text-xs font-bold italic text-[#0B1F4D] hover:bg-[#DBEAFE] transition-colors"
                    >
                      <DeviceIcon type={nd.deviceType} className="h-4 w-4 text-[#1D4ED8]" />
                      <span>{nd.deviceName}</span>
                      <span className="font-mono-tabular font-bold text-[#DC2626]">{nd.code}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Recent Transfers */}
        <div className="lg:col-span-5 rounded-2xl border border-slate-300 bg-white p-6 shadow-sm">
          <div className="flex items-center justify-between gap-4">
            <h3 className="font-display text-lg font-extrabold italic text-[#0B1F4D]">Recent Transfers</h3>
            <button
              type="button"
              onClick={() => onNavigate('history')}
              className="text-xs font-bold italic text-[#1D4ED8] hover:text-[#DC2626] transition-colors whitespace-nowrap"
            >
              View all
            </button>
          </div>

          {history.length === 0 ? (
            <div className="mt-5 rounded-xl border border-dashed border-slate-300 bg-[#F7F9FC] p-5">
              <p className="text-sm font-bold italic text-[#0B1F4D]">No transfers recorded</p>
              <p className="mt-1 text-xs font-bold italic text-[#1E293B]">
                Completed, failed, and cancelled transfers appear here with checksum verification status.
              </p>
            </div>
          ) : (
            <ul className="mt-4 divide-y divide-slate-200">
              {history.slice(0, 5).map((item) => (
                <li key={item.id} className="flex items-center justify-between gap-3 py-3 first:pt-1 last:pb-0">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#FEF2F2] text-[#DC2626] border border-[#FECACA]">
                      <FileCategoryIcon category={item.category} className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold italic text-[#0B1F4D]">{item.fileName}</p>
                      <p className="text-xs font-bold italic text-[#1E293B]">
                        {item.direction === 'sent' ? 'To' : 'From'} {item.peerDeviceName} ·{' '}
                        <span className="font-mono-tabular">{formatBytes(item.fileSize)}</span>
                      </p>
                    </div>
                  </div>
                  <div className="shrink-0">
                    {item.status === 'completed' ? (
                      <span className="inline-flex items-center gap-1 text-xs font-bold italic text-[#1D4ED8]">
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Verified
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-xs font-bold italic text-[#DC2626]">
                        <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                        {item.status}
                      </span>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}

          <div className="mt-5 flex items-center gap-2 border-t border-slate-200 pt-4 text-xs font-bold italic text-[#1E293B]">
            <ShieldCheck className="h-4 w-4 shrink-0 text-[#DC2626]" aria-hidden="true" />
            <span>End-to-end WebRTC DTLS encryption · Zero permanent server storage</span>
          </div>
        </div>
      </section>
    </div>
  );
};
