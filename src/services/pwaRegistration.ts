import { registerSW } from 'virtual:pwa-register';

export interface PwaRuntimeState {
  swRegistered: boolean;
  offlineReady: boolean;
  needRefresh: boolean;
  registrationError: boolean;
}

type Listener = (state: PwaRuntimeState) => void;

let currentState: PwaRuntimeState = {
  swRegistered: false,
  offlineReady: false,
  needRefresh: false,
  registrationError: false,
};

const listeners = new Set<Listener>();
let initialized = false;
let updateServiceWorkerFn: ((reloadPage?: boolean) => Promise<void>) | null = null;

function notify(patch: Partial<PwaRuntimeState>): void {
  currentState = { ...currentState, ...patch };
  for (const listener of listeners) {
    listener(currentState);
  }
}

export function initPwaRegistration(): void {
  if (initialized || typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return;
  }
  initialized = true;

  updateServiceWorkerFn = registerSW({
    immediate: true,
    onRegisteredSW(_swUrl, registration) {
      if (registration) {
        notify({ swRegistered: true });
      }
    },
    onOfflineReady() {
      notify({ swRegistered: true, offlineReady: true });
    },
    onNeedRefresh() {
      notify({ needRefresh: true });
    },
    onRegisterError() {
      notify({ registrationError: true });
    },
  });

  // Also check immediately if an active service worker already controls this page
  navigator.serviceWorker.ready
    .then(() => {
      notify({ swRegistered: true, offlineReady: true });
    })
    .catch(() => {
      // Ignore readiness check failure
    });
}

export function subscribePwaRuntime(listener: Listener): () => void {
  listeners.add(listener);
  listener(currentState);
  return () => {
    listeners.delete(listener);
  };
}

export async function applyPwaUpdate(): Promise<void> {
  if (updateServiceWorkerFn) {
    await updateServiceWorkerFn(true);
  }
}
