import React, { useState } from 'react';
import { Check, CheckCircle2, Download, ExternalLink, RefreshCw, Shield, Smartphone, Trash2, Volume2, WifiOff } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { requestMotionPermission } from '../services/motionService';
import { VortexxSettings } from '../types/vortexx';
import { soundEngine } from '../utils/sound';

interface SettingsViewProps {
  settings: VortexxSettings;
  turnConfigured: boolean;
  historyCount: number;
  onUpdateSettings: (patch: Partial<VortexxSettings>) => void;
  onClearHistory: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  turnConfigured,
  historyCount,
  onUpdateSettings,
  onClearHistory,
}) => {
  const {
    isInstallable,
    isInstalled,
    isIOS,
    inIframe,
    swRegistered,
    offlineReady,
    needRefresh,
    install,
    applyUpdate,
  } = usePWAInstall();
  const [nameDraft, setNameDraft] = useState(settings.deviceName);
  const [nameSaved, setNameSaved] = useState(false);
  const [motionNote, setMotionNote] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [showManualInstallNote, setShowManualInstallNote] = useState(false);

  const handleSaveName = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = nameDraft.trim().slice(0, 48);
    if (!trimmed) return;
    onUpdateSettings({ deviceName: trimmed });
    setNameSaved(true);
    setTimeout(() => setNameSaved(false), 1800);
  };

  const handleTestMotion = async () => {
    const result = await requestMotionPermission();
    if (result === 'granted') {
      setMotionNote('Motion sensor permission granted.');
    } else if (result === 'denied') {
      setMotionNote('Motion permission denied. Enable Motion & Orientation in browser settings.');
    } else {
      setMotionNote('DeviceMotion API is not available on this device/browser.');
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 py-6 sm:px-6 lg:py-10">
      <div>
        <h1 className="font-display text-2xl font-extrabold italic text-[#0B1F4D]">Settings</h1>
        <p className="mt-1 text-xs sm:text-sm font-bold italic text-[#1E293B]">
          Configure app installation, offline readiness, device identity, shake sensitivity, and connection preferences
        </p>
      </div>

      {/* App Installation & Offline Readiness */}
      <section className="rounded-2xl border border-[#DC2626]/30 bg-white p-6 space-y-4 shadow-sm shadow-red-900/5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Smartphone className="h-4 w-4 text-[#DC2626]" aria-hidden="true" />
              <h2 className="font-display text-base font-extrabold italic text-[#0B1F4D]">
                Install App &amp; Offline Mode
              </h2>
            </div>
            <p className="text-xs font-bold italic text-[#1E293B]">
              Install VORTEXX DROP onto your phone or laptop so it opens anytime without internet and transfers files locally over Wi-Fi or hotspot.
            </p>
          </div>

          <div className="shrink-0">
            {isInstalled ? (
              <span className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-[#1D4ED8]/30 bg-[#EFF6FF] px-4 py-2 text-xs font-bold italic text-[#1D4ED8]">
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                Installed as App
              </span>
            ) : isInstallable ? (
              <button
                type="button"
                onClick={() => install()}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#DC2626] px-5 py-2.5 text-xs sm:text-sm font-extrabold italic text-white hover:bg-[#B91C1C] transition-colors shadow-sm shadow-red-600/20"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                Install App
              </button>
            ) : inIframe ? (
              <a
                href={typeof window !== 'undefined' ? window.location.href : '/'}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[#DC2626] px-4 py-2 text-xs font-bold italic text-white hover:bg-[#B91C1C] transition-colors shadow-sm shadow-red-600/20"
              >
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                Open Standalone to Install
              </a>
            ) : (
              <button
                type="button"
                onClick={() => setShowManualInstallNote((v) => !v)}
                className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-[#DC2626]/35 bg-[#FEF2F2] px-4 py-2 text-xs font-bold italic text-[#DC2626] hover:bg-[#FEE2E2] transition-colors"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                {isIOS ? 'iOS Install Steps' : 'How to Install'}
              </button>
            )}
          </div>
        </div>

        {(showManualInstallNote || isIOS) && !isInstalled && !isInstallable && (
          <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2]/50 p-4 text-xs font-bold italic text-[#0B1F4D] space-y-1">
            {isIOS ? (
              <>
                <p>Safari iPhone / iPad install steps:</p>
                <p className="text-[#1E293B]">1. Tap the Share button in Safari&apos;s toolbar.</p>
                <p className="text-[#1E293B]">2. Scroll down and tap &ldquo;Add to Home Screen&rdquo;.</p>
                <p className="text-[#1E293B]">3. Open from your Home Screen — works offline anytime.</p>
              </>
            ) : inIframe ? (
              <p className="text-[#1E293B]">
                Browsers hide the install prompt inside embedded preview windows. Tap &ldquo;Open Standalone to Install&rdquo; above, then install from Chrome, Edge, or Safari.
              </p>
            ) : (
              <p className="text-[#1E293B]">
                Use Chrome or Edge&apos;s address bar Install icon (or browser menu → &ldquo;Install app&rdquo; / &ldquo;Add to Home screen&rdquo;) to install VORTEXX DROP onto your device.
              </p>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-3.5 text-xs font-bold italic">
          <span className="inline-flex items-center gap-2 text-[#0B1F4D]">
            <WifiOff className="h-3.5 w-3.5 text-[#DC2626]" aria-hidden="true" />
            Offline App Cache:
            <span className={offlineReady ? 'text-[#1D4ED8]' : 'text-[#DC2626]'}>
              {offlineReady
                ? 'Cached & ready to launch offline'
                : swRegistered
                  ? 'Caching assets for offline launch...'
                  : 'Initializing service worker...'}
            </span>
          </span>

          {needRefresh && (
            <button
              type="button"
              onClick={() => applyUpdate()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#DC2626] px-3 py-1.5 text-xs font-bold italic text-white hover:bg-[#B91C1C]"
            >
              <RefreshCw className="h-3 w-3" aria-hidden="true" />
              Apply Offline Update
            </button>
          )}
        </div>
      </section>

      {/* Device Identity */}
      <section className="rounded-2xl border border-slate-300 bg-white p-6 space-y-4 shadow-sm">
        <div>
          <h2 className="font-display text-base font-extrabold italic text-[#0B1F4D]">Device Identity</h2>
          <p className="text-xs font-bold italic text-[#1E293B]">
            This name is shown to paired devices when sharing or receiving files.
          </p>
        </div>

        <form onSubmit={handleSaveName} className="flex flex-col sm:flex-row gap-3">
          <input
            type="text"
            maxLength={48}
            value={nameDraft}
            onChange={(e) => setNameDraft(e.target.value)}
            aria-label="Device name"
            className="h-11 flex-1 rounded-xl border border-slate-300 bg-[#F7F9FC] px-4 text-sm font-bold italic text-[#0B1F4D] focus:border-[#1D4ED8] focus:bg-white focus:outline-none"
          />
          <button
            type="submit"
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#1D4ED8] px-5 text-sm font-bold italic text-white hover:bg-[#1E40AF] transition-colors whitespace-nowrap"
          >
            {nameSaved ? (
              <>
                <Check className="h-4 w-4 text-white" />
                Saved
              </>
            ) : (
              'Update Name'
            )}
          </button>
        </form>
      </section>

      {/* Shake-to-Send Preferences */}
      <section className="rounded-2xl border border-slate-300 bg-white p-6 space-y-5 shadow-sm">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-extrabold italic text-[#0B1F4D]">Shake-to-Send</h2>
            <p className="text-xs font-bold italic text-[#1E293B]">
              Trigger transfers by shaking your smartphone after selecting files and a target device.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={settings.shakeEnabled}
            onClick={() => onUpdateSettings({ shakeEnabled: !settings.shakeEnabled })}
            className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${
              settings.shakeEnabled ? 'bg-[#1D4ED8]' : 'bg-slate-300'
            }`}
          >
            <span
              className={`block h-5 w-5 rounded-full bg-white shadow-xs transition-transform ${
                settings.shakeEnabled ? 'translate-x-6' : 'translate-x-1'
              }`}
            />
          </button>
        </div>

        <div className="space-y-2 border-t border-slate-200 pt-4">
          <label className="text-xs font-bold italic text-[#0B1F4D]">Shake Sensitivity</label>
          <div className="grid grid-cols-3 gap-2">
            {(['low', 'medium', 'high'] as const).map((level) => {
              const active = settings.shakeSensitivity === level;
              return (
                <button
                  key={level}
                  type="button"
                  onClick={() => onUpdateSettings({ shakeSensitivity: level })}
                  className={`min-h-[42px] rounded-xl border px-3 text-xs font-bold italic capitalize transition-colors ${
                    active
                      ? 'border-[#1D4ED8] bg-[#EFF6FF] text-[#1D4ED8]'
                      : 'border-slate-300 bg-[#F7F9FC] text-[#0B1F4D] hover:bg-slate-100'
                  }`}
                >
                  {level}
                </button>
              );
            })}
          </div>
          <p className="text-xs font-bold italic text-[#1E293B]">
            Low requires a strong shake (fewer accidental triggers); High triggers with a lighter wrist flick.
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4">
          <button
            type="button"
            onClick={handleTestMotion}
            className="min-h-[40px] rounded-xl border border-slate-300 bg-[#F7F9FC] px-4 py-2 text-xs font-bold italic text-[#0B1F4D] hover:border-[#1D4ED8] hover:bg-[#EFF6FF] transition-colors"
          >
            Verify Motion Permission
          </button>
          {motionNote && <span className="text-xs font-bold italic text-[#1D4ED8]">{motionNote}</span>}
        </div>
      </section>

      {/* Experience: Sound, Animations & Theme */}
      <section className="rounded-2xl border border-slate-300 bg-white p-6 space-y-5 shadow-sm">
        <h2 className="font-display text-base font-extrabold italic text-[#0B1F4D]">Sound, Motion &amp; Appearance</h2>

        <div className="flex items-center justify-between gap-4">
          <div>
            <p className="text-sm font-bold italic text-[#0B1F4D]">Sound effects</p>
            <p className="text-xs font-bold italic text-[#1E293B]">Subtle acoustic cues on pairing, launch, and verification</p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => soundEngine.playSuccess(true)}
              title="Preview chime"
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-300 bg-[#F7F9FC] text-[#0B1F4D] hover:border-[#1D4ED8] hover:text-[#1D4ED8]"
            >
              <Volume2 className="h-4 w-4" />
            </button>
            <button
              type="button"
              role="switch"
              aria-checked={settings.soundEffects}
              onClick={() => onUpdateSettings({ soundEffects: !settings.soundEffects })}
              className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${
                settings.soundEffects ? 'bg-[#1D4ED8]' : 'bg-slate-300'
              }`}
            >
              <span
                className={`block h-5 w-5 rounded-full bg-white shadow-xs transition-transform ${
                  settings.soundEffects ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
          </div>
        </div>

        <div className="flex items-center justify-between gap-4 border-t border-slate-200 pt-4">
          <div>
            <p className="text-sm font-bold italic text-[#0B1F4D]">Transfer animations &amp; particle trails</p>
            <p className="text-xs font-bold italic text-[#1E293B]">Disable for lower-power devices or minimal motion</p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={settings.animationsEnabled}
            onClick={() => onUpdateSettings({ animationsEnabled: !settings.animationsEnabled })}
            className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${
              settings.animationsEnabled ? 'bg-[#1D4ED8]' : 'bg-slate-300'
            }`}
          >
            <span
              className={`block h-5 w-5 rounded-full bg-white shadow-xs transition-transform ${
                settings.animationsEnabled ? 'translate-x-6' : 'translate-x-1'
              }`}
            />
          </button>
        </div>

        <div className="space-y-2 border-t border-slate-200 pt-4">
          <label className="text-xs font-bold italic text-[#0B1F4D]">Tricolor Tone</label>
          <div className="grid grid-cols-3 gap-2">
            {[
              { id: 'electric-blue' as const, label: 'Classic Tricolor' },
              { id: 'cyan-pulse' as const, label: 'Deep Navy' },
              { id: 'deep-indigo' as const, label: 'Crimson Pulse' },
            ].map((theme) => {
              const active = settings.themeAccent === theme.id;
              return (
                <button
                  key={theme.id}
                  type="button"
                  onClick={() => onUpdateSettings({ themeAccent: theme.id })}
                  className={`min-h-[42px] rounded-xl border px-3 text-xs font-bold italic transition-colors ${
                    active
                      ? 'border-[#1D4ED8] bg-[#EFF6FF] text-[#1D4ED8]'
                      : 'border-slate-300 bg-[#F7F9FC] text-[#0B1F4D] hover:bg-slate-100'
                  }`}
                >
                  {theme.label}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Discovery, Privacy & Connection Preferences */}
      <section className="rounded-2xl border border-slate-300 bg-white p-6 space-y-5 shadow-sm">
        <div className="flex items-center gap-2">
          <Shield className="h-4 w-4 text-[#DC2626]" aria-hidden="true" />
          <h2 className="font-display text-base font-extrabold italic text-[#0B1F4D]">Discovery, Privacy &amp; Connection</h2>
        </div>

        <div className="flex items-center justify-between gap-4">
          <div>
            <p className="text-sm font-bold italic text-[#0B1F4D]">Automatic device discovery</p>
            <p className="text-xs font-bold italic text-[#1E293B]">
              Show waiting receivers on your same network without typing a pairing code
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={settings.autoDiscovery}
            onClick={() => onUpdateSettings({ autoDiscovery: !settings.autoDiscovery })}
            className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${
              settings.autoDiscovery ? 'bg-[#1D4ED8]' : 'bg-slate-300'
            }`}
          >
            <span
              className={`block h-5 w-5 rounded-full bg-white shadow-xs transition-transform ${
                settings.autoDiscovery ? 'translate-x-6' : 'translate-x-1'
              }`}
            />
          </button>
        </div>

        <div className="flex items-center justify-between gap-4 border-t border-slate-200 pt-4">
          <div>
            <p className="text-sm font-bold italic text-[#0B1F4D]">Require explicit transfer approval</p>
            <p className="text-xs font-bold italic text-[#1E293B]">
              Always ask before receiving files from a paired device (recommended)
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={settings.requireAcceptance}
            onClick={() => onUpdateSettings({ requireAcceptance: !settings.requireAcceptance })}
            className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${
              settings.requireAcceptance ? 'bg-[#1D4ED8]' : 'bg-slate-300'
            }`}
          >
            <span
              className={`block h-5 w-5 rounded-full bg-white shadow-xs transition-transform ${
                settings.requireAcceptance ? 'translate-x-6' : 'translate-x-1'
              }`}
            />
          </button>
        </div>

        <div className="flex items-center justify-between gap-4 border-t border-slate-200 pt-4">
          <div>
            <p className="text-sm font-bold italic text-[#0B1F4D]">Maximum single-file guard</p>
            <p className="text-xs font-bold italic text-[#1E293B]">
              Protects browser memory on mobile devices during reassembly
            </p>
          </div>
          <select
            aria-label="Maximum single-file limit"
            value={settings.maxFileSizeMB}
            onChange={(e) => onUpdateSettings({ maxFileSizeMB: Number(e.target.value) })}
            className="h-10 rounded-xl border border-slate-300 bg-[#F7F9FC] px-3 text-xs font-bold italic text-[#0B1F4D] focus:border-[#1D4ED8] focus:outline-none"
          >
            <option value={256}>256 MB</option>
            <option value={512}>512 MB</option>
            <option value={1024}>1 GB</option>
            <option value={2048}>2 GB</option>
          </select>
        </div>

        <div className="flex items-center justify-between gap-4 border-t border-slate-200 pt-4 text-xs font-bold italic">
          <span className="text-[#1E293B]">Server TURN relay availability</span>
          <span className={turnConfigured ? 'text-[#1D4ED8]' : 'text-[#0B1F4D]'}>
            {turnConfigured ? 'Configured & ready' : 'STUN direct P2P (set TURN_* env vars for relay)'}
          </span>
        </div>
      </section>

      {/* Transfer History Management */}
      <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-2xl border border-slate-300 bg-white p-6 shadow-sm">
        <div>
          <h2 className="font-display text-base font-extrabold italic text-[#0B1F4D]">Local Transfer History</h2>
          <p className="text-xs font-bold italic text-[#1E293B] font-mono-tabular">
            {historyCount} {historyCount === 1 ? 'record' : 'records'} stored locally in this browser
          </p>
        </div>

        {confirmClear ? (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                onClearHistory();
                setConfirmClear(false);
              }}
              className="min-h-[40px] rounded-xl bg-[#DC2626] px-4 text-xs font-bold italic text-white hover:bg-[#B91C1C]"
            >
              Confirm Clear
            </button>
            <button
              type="button"
              onClick={() => setConfirmClear(false)}
              className="min-h-[40px] rounded-xl border border-slate-300 px-3 text-xs font-bold italic text-[#0B1F4D]"
            >
              Cancel
            </button>
          </div>
        ) : (
          <button
            type="button"
            disabled={historyCount === 0}
            onClick={() => setConfirmClear(true)}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-slate-300 bg-[#F7F9FC] px-4 text-xs font-bold italic text-[#0B1F4D] hover:border-[#DC2626] hover:bg-[#FEF2F2] hover:text-[#DC2626] disabled:opacity-40 transition-colors"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            Clear Local History
          </button>
        )}
      </section>
    </div>
  );
};
