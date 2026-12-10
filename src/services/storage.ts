import { TransferHistoryRecord, VortexxSettings } from '../types/vortexx';
import { getDefaultDeviceName } from '../utils/device';

const SETTINGS_KEY = 'vortexx_settings_v1';
const HISTORY_KEY = 'vortexx_history_v1';
const MAX_HISTORY_RECORDS = 200;

export function getDefaultSettings(): VortexxSettings {
  return {
    deviceName: getDefaultDeviceName(),
    shakeEnabled: true,
    shakeSensitivity: 'medium',
    soundEffects: true,
    animationsEnabled: true,
    reducedMotionOverride: false,
    autoDiscovery: true,
    requireAcceptance: true,
    preferRelayFallback: true,
    themeAccent: 'electric-blue',
    maxFileSizeMB: 1024,
  };
}

export function loadSettings(): VortexxSettings {
  const defaults = getDefaultSettings();
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<VortexxSettings>;
    return {
      ...defaults,
      ...parsed,
      deviceName: (parsed.deviceName || defaults.deviceName).trim().slice(0, 48) || defaults.deviceName,
    };
  } catch {
    return defaults;
  }
}

export function saveSettings(settings: VortexxSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadHistory(): TransferHistoryRecord[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.slice(0, MAX_HISTORY_RECORDS) as TransferHistoryRecord[];
  } catch {
    return [];
  }
}

export function appendHistoryRecord(record: TransferHistoryRecord): TransferHistoryRecord[] {
  const current = loadHistory();
  const updated = [record, ...current].slice(0, MAX_HISTORY_RECORDS);
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(updated));
  } catch {
    // Ignore storage quota errors
  }
  return updated;
}

export function clearHistoryStorage(): void {
  try {
    localStorage.removeItem(HISTORY_KEY);
  } catch {
    // Ignore
  }
}
