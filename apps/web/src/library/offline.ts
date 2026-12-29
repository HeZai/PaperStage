type DownloadState = 'checking' | 'saving' | 'paused' | 'waiting' | 'quota' | 'ready' | 'error' | 'unsupported';

interface SaveProgress {
  state: DownloadState;
  loaded: number;
  total: number;
  available: string[];
}

interface InstallRequest extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: string }>;
}

interface State extends SaveProgress {
  online: boolean;
  local: boolean;
  installed: boolean;
  prompt: boolean;
  update: boolean;
  preparing: boolean;
  updateFailed: boolean;
  refreshing: boolean;
}

export const site = import.meta.env.PROD && import.meta.env.MODE !== 'offline';
const setting = 'paperstage.library.offline';
const listeners = new Set<() => void>();
let progress: State = {
  state: 'checking', online: true, local: false, available: [], loaded: 0, total: 0,
  installed: false, prompt: false, update: false, preparing: false, updateFailed: false, refreshing: false,
};
let installRequest: InstallRequest | undefined;
let registration: ServiceWorkerRegistration | undefined;
let starting = false;
let paused = false;
let lastCheck = 0;

export const snapshot = () => progress;
// Keep the normal shelf stable while a download is making progress. If the
// connection drops, offer only books whose pages and vocabulary are complete.
export const savedOnly = () => site && !progress.online && !progress.local && progress.total && progress.state !== 'ready'
  ? progress.available : null;
export function subscribe(notify: () => void) {
  listeners.add(notify);
  return () => { listeners.delete(notify) };
}
function assign(delta: Partial<State>) {
  progress = { ...progress, ...delta };
  for (const notify of listeners) notify();
}
function supported() {
  return window.isSecureContext && 'serviceWorker' in navigator && 'caches' in window;
}
function currentBook() {
  return location.hash.match(/^#read\/([a-z0-9-]+)/)?.[1];
}
function sync() {
  const worker = navigator.serviceWorker.controller ?? registration?.active;
  if (!worker) return;
  worker.postMessage({ type: paused ? 'library-pause' : 'library-sync', slug: currentBook() });
}

function watchUpdate(reg: ServiceWorkerRegistration) {
  const watch = () => {
    const next = reg.installing;
    if (!next || !reg.active || reg.waiting) return;
    assign({ preparing: true, updateFailed: false });
    next.addEventListener('statechange', () => {
      if (next.state === 'installed') assign({ preparing: false, update: true, updateFailed: false });
      if (next.state === 'redundant' && !reg.waiting) {
        assign({ preparing: false, update: false, updateFailed: true });
        // The active worker held writes during installation. Restore the user's preference.
        sync();
      }
    });
  };
  if (reg.waiting && reg.active) assign({ update: true });
  watch();
  reg.addEventListener('updatefound', watch);
}

async function start() {
  if (starting) return;
  starting = true;
  try {
    // A cold offline launch already has a registration. Query it locally before
    // doing any network operation so a failed update cannot block the bookshelf.
    let reg = await navigator.serviceWorker.getRegistration('/');
    const current = reg?.active ?? reg?.installing ?? reg?.waiting;
    if (!reg || !current || new URL(current.scriptURL).pathname !== '/sw.js') {
      reg = await navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' });
    }
    registration = reg;
    watchUpdate(reg);
    if (!reg.active && reg.installing) {
      const first = reg.installing;
      const failed = () => {
        if (first.state === 'redundant' && !reg.active) {
          registration = undefined;
          assign({ state: navigator.onLine ? 'error' : 'waiting' });
        }
      };
      first.addEventListener('statechange', failed);
      failed();
    }
    if (reg.active) sync();
    else if (reg.installing || reg.waiting) void navigator.serviceWorker.ready.then(sync);
    else assign({ state: navigator.onLine ? 'error' : 'waiting' });
  } catch {
    assign({ state: navigator.onLine ? 'error' : 'waiting' });
  } finally {
    starting = false;
  }
}

function preference() {
  const { connection } = navigator as Navigator & { connection?: { saveData?: boolean; type?: string } };
  const metered = connection?.saveData || connection?.type === 'cellular';
  try {
    const value = localStorage.getItem(setting);
    if (value !== null) return value === 'pause';
  } catch { /* Content is still readable without a saved preference. */ }
  return !!metered;
}

export function setupOffline() {
  assign({
    online: navigator.onLine,
    installed: matchMedia('(display-mode: standalone)').matches || !!(navigator as Navigator & { standalone?: boolean }).standalone,
  });
  if (!supported()) {
    assign({ state: 'unsupported' });
    return;
  }
  paused = preference();
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    installRequest = event as InstallRequest;
    assign({ prompt: true });
  });
  window.addEventListener('appinstalled', () => {
    installRequest = undefined;
    assign({ installed: true, prompt: false });
  });
  navigator.serviceWorker.addEventListener('message', (event) => {
    const { type, state, loaded, total, available, local = false } = event.data ?? {};
    if (event.source === navigator.serviceWorker.controller && type === 'library-progress') {
      assign({ state, loaded, total, available, local });
    }
  });
  navigator.serviceWorker.addEventListener('controllerchange', sync);
  window.addEventListener('hashchange', prioritize);
  window.addEventListener('storage', (e) => {
    if (e.key !== setting) return;
    paused = preference();
    sync();
  });
  window.addEventListener('offline', () => {
    assign({ online: false, local: false });
    sync();
  });
  window.addEventListener('online', () => {
    assign({ online: true });
    if (!registration) void start();
    else {
      sync();
      if (!paused) void checkUpdate();
    }
  });
  window.addEventListener('pageshow', (e) => { if (e.persisted) sync() });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) return;
    sync();
    if (navigator.onLine && !paused && Date.now() - lastCheck > 3600000) void checkUpdate();
  });
  void start();
}

export function prioritize(slug: string | Event = '') {
  if (site && supported()) {
    navigator.serviceWorker.controller?.postMessage({
      type: 'library-priority', slug: typeof slug === 'string' && slug ? slug : currentBook(),
    });
  }
}

export function saveOffline(enable: boolean) {
  paused = !enable;
  try { localStorage.setItem(setting, enable ? 'automatic' : 'pause') } catch { /* Session only */ }
  assign({ state: enable ? 'checking' : 'paused' });
  if (registration?.active || navigator.serviceWorker.controller) sync();
  else void start();
}

export function reviewOffline() {
  if (supported()) sync();
}

export async function checkUpdate() {
  if (!registration || !navigator.onLine || progress.refreshing || progress.preparing || progress.update) return;
  lastCheck = Date.now();
  assign({ refreshing: true, updateFailed: false });
  try {
    await registration.update();
    if (registration.waiting) assign({ update: true });
    return registration.installing ? 'An update is downloading. You can keep reading.' : 'Update check complete.';
  } catch { return 'Could not check for updates. You can still read your saved books.' }
  finally { assign({ refreshing: false }) }
}

export async function install() {
  if (!installRequest) return;
  const request = installRequest;
  installRequest = undefined;
  try {
    await request.prompt();
    await request.userChoice;
  } catch { /* Browser-side instructions remain visible if installation is unavailable. */ }
  finally { assign({ prompt: false }) }
}
