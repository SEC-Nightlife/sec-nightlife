/**
 * Chrome leaves the first import() from the app bundle pending forever, so a
 * page opened directly stays on the loading spinner. Firefox, Safari, and
 * iOS WebKit settle that import. Desktop Chrome and the Android WebView
 * (also Chrome) load the chunk from a new module script instead.
 */
function nativePlatform() {
  try {
    const cap = window.Capacitor;
    if (!cap?.isNativePlatform?.()) return null;
    return cap.getPlatform?.() || 'native';
  } catch {
    return null;
  }
}

function isAndroidWebView() {
  if (nativePlatform() === 'android') return true;
  return /;\s*wv\)/i.test(navigator.userAgent || '');
}

function shouldDetachImport() {
  if (typeof document === 'undefined') return false;
  const platform = nativePlatform();
  // iOS WebKit settles import(). Android WebView is Chrome and does not.
  if (platform === 'ios') return false;
  const ua = navigator.userAgent || '';
  if (/CriOS|FxiOS|EdgiOS/i.test(ua)) return false;
  if (platform === 'android' || /;\s*wv\)/i.test(ua)) return true;
  return /Chrome|Chromium|Edg\/|OPR\/|SamsungBrowser/i.test(ua);
}

function launchImport(url, onOk, onErr) {
  const id = Math.random().toString(36).slice(2);
  const okName = `sec-chunk-ok-${id}`;
  const errName = `sec-chunk-err-${id}`;
  const key = `__secMod_${id}`;
  const script = document.createElement('script');
  script.type = 'module';
  let done = false;
  const stop = () => {
    if (done) return;
    done = true;
    window.removeEventListener(okName, handleOk);
    window.removeEventListener(errName, handleErr);
    script.remove();
  };
  const handleOk = () => {
    const mod = window[key];
    delete window[key];
    stop();
    onOk(mod);
  };
  const handleErr = () => {
    const reason = window[key];
    delete window[key];
    stop();
    onErr(reason instanceof Error ? reason : new Error('Failed to load page'));
  };
  window.addEventListener(okName, handleOk);
  window.addEventListener(errName, handleErr);
  script.textContent = `import(${JSON.stringify(url)}).then(m=>{window[${JSON.stringify(key)}]=m;dispatchEvent(new Event(${JSON.stringify(okName)}))}).catch(e=>{window[${JSON.stringify(key)}]=e;dispatchEvent(new Event(${JSON.stringify(errName)}))})`;
  script.onerror = () => {
    stop();
    onErr(new Error('Failed to load page'));
  };
  document.head.appendChild(script);
  return stop;
}

function importFromNewScript(url, { immediate = false } = {}) {
  return new Promise((resolve, reject) => {
    // Desktop Chrome drops an import() started while the tab is opening, and
    // that promise stays pending even after a later import of the same file
    // works. Wait out that window, then try once more. The Android WebView is
    // already open when someone taps, so start immediately and retry once.
    let settled = false;
    let failed = 0;
    const stops = [];
    const succeed = (mod) => {
      if (settled || !mod || typeof mod !== 'object') return;
      settled = true;
      stops.forEach((stop) => stop());
      window.setTimeout(() => resolve(mod), 0);
    };
    const fail = (err) => {
      failed += 1;
      if (settled) return;
      if (failed >= 2) {
        settled = true;
        reject(err instanceof Error ? err : new Error('Failed to load page'));
      }
    };
    const start = () => {
      if (settled) return;
      stops.push(launchImport(url, succeed, fail));
    };
    if (immediate) {
      start();
      window.setTimeout(start, 400);
      return;
    }
    window.setTimeout(start, Math.max(0, 1500 - performance.now()));
    window.setTimeout(start, Math.max(0, 3000 - performance.now()));
  });
}

export function secImport(specifier, base) {
  const url = new URL(specifier, base).href;
  if (!shouldDetachImport()) {
    return import(/* @vite-ignore */ url);
  }
  return importFromNewScript(url, { immediate: isAndroidWebView() });
}

globalThis.__secImport = secImport;
