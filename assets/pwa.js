(function () {
  'use strict';
  const install = document.getElementById('install-app');
  const dialog = document.getElementById('pwa-dialog');
  const strip = document.getElementById('pwa-strip');
  const status = document.getElementById('pwa-status');
  const notice = document.getElementById('pwa-notice');
  const updateBanner = document.getElementById('pwa-update');
  const updateButton = document.getElementById('pwa-reload');
  const checkButton = document.getElementById('pwa-check');
  const retryButton = document.getElementById('pwa-retry');
  const checkFeedback = document.getElementById('pwa-check-feedback');
  const build = document.querySelector('meta[name="app-build"]')?.content;
  const base = new URL('../', document.currentScript.src);
  const displayMode = matchMedia('(display-mode: standalone)');
  const standalone = () => displayMode.matches || navigator.standalone === true;
  const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  let prompt;
  let registration;
  let offlineReady = false;
  let reloadAvailable = false;
  let failed = false;
  let reloadRequested = false;
  let statusRequest = 0;
  let lastCheck = 0;

  const updateInstallButton = () => { install.hidden = Boolean(standalone()); };
  updateInstallButton();
  displayMode.addEventListener('change', updateInstallButton);
  window.addEventListener('beforeinstallprompt', event => { event.preventDefault(); prompt = event; });
  window.addEventListener('appinstalled', () => { prompt = null; updateInstallButton(); install.hidden = true; });
  install.addEventListener('click', async () => {
    if (!prompt || isIOS) { dialog.showModal(); return; }
    const pending = prompt;
    prompt = null;
    try {
      await pending.prompt();
      if ((await pending.userChoice).outcome === 'accepted') install.hidden = true;
    } catch { dialog.showModal(); }
  });
  document.getElementById('pwa-info').addEventListener('click', () => dialog.showModal());
  document.addEventListener('click', event => { if (event.target.closest('[data-action="offline-help"]')) dialog.showModal(); });
  const detailStatus = document.createElement('p');
  detailStatus.id = 'pwa-dialog-status'; detailStatus.setAttribute('role', 'status');
  dialog.append(detailStatus);

  if (!build || build === 'development' || !('serviceWorker' in navigator) || !window.isSecureContext || location.protocol === 'file:') {
    checkButton.hidden = true;
    return;
  }
  strip.hidden = false;

  function renderStatus() {
    retryButton.hidden = !failed || !navigator.onLine;
    if (reloadAvailable) {
      status.textContent = 'Новая версия готова к открытию';
      strip.dataset.state = 'ready';
    } else if (offlineReady) {
      status.textContent = navigator.onLine ? 'План сохранён офлайн' : 'Без интернета · план доступен';
      strip.dataset.state = 'ready';
    } else if (failed) {
      status.textContent = navigator.onLine ? 'Не удалось сохранить план для работы без сети' : 'План сохранён не полностью. Подключитесь к интернету.';
      strip.dataset.state = 'error';
    } else {
      status.textContent = navigator.onLine ? 'Сохраняем план для работы без интернета…' : 'Офлайн-копия ещё не готова';
      strip.dataset.state = 'saving';
    }
    detailStatus.textContent = status.textContent;
  }

  function message(worker, data) {
    return new Promise((resolve, reject) => {
      const channel = new MessageChannel();
      const timeout = setTimeout(() => { channel.port1.close(); reject(new Error('Worker status timeout')); }, data.repair ? 60000 : 5000);
      channel.port1.onmessage = event => {
        clearTimeout(timeout);
        channel.port1.close();
        resolve(event.data);
      };
      worker.postMessage(data, [channel.port2]);
    });
  }

  // WebKit can still report "activating" after the controller has served the
  // new document. Only its reply about the exact build and files proves readiness.
  function canCheck(worker) {
    return worker?.state === 'activated'
      || (worker?.state === 'activating' && worker === navigator.serviceWorker.controller);
  }

  async function checkStatus(repair = false) {
    const worker = registration?.active;
    if (!canCheck(worker)) return;
    const request = ++statusRequest;
    try {
      const result = await message(worker, { type: 'GET_OFFLINE_STATUS', repair, version:build });
      if (request !== statusRequest) return;
      offlineReady = result.ready === true && result.version === build;
      reloadAvailable = result.ready === true && result.version !== build;
      if (reloadAvailable) {
        updateBanner.hidden = false;
        notice.hidden = true;
      }
      failed = !offlineReady && !reloadAvailable;
    } catch {
      if (request !== statusRequest) return;
      offlineReady = false;
      reloadAvailable = false;
      failed = true;
    }
    renderStatus();
  }

  function announceUpdate() {
    if (registration.waiting && navigator.serviceWorker.controller) {
      updateBanner.hidden = false;
      notice.hidden = true;
    }
  }

  const watched = new WeakSet();
  function watch(worker, installing = false) {
    if (!worker || watched.has(worker)) return;
    watched.add(worker);
    const changed = () => {
      if (worker.state === 'installed') announceUpdate();
      if (canCheck(worker)) checkStatus();
      if (worker.state === 'redundant' && installing) {
        if (registration.active) {
          notice.textContent = 'Не удалось скачать обновление. Сохранённый план остаётся доступен.';
          notice.hidden = false;
          checkStatus();
        } else {
          failed = true;
          renderStatus();
        }
      }
    };
    worker.addEventListener('statechange', changed);
    changed();
  }

  function connect(value) {
    const changed = registration !== value;
    registration = value;
    watch(registration.installing, true);
    watch(registration.active);
    announceUpdate();
    if (changed) registration.addEventListener('updatefound', () => watch(value.installing, true));
    else checkStatus();
  }

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloadRequested) {
      reloadRequested = false;
      location.reload();
    } else checkStatus();
  });

  async function registerWorker() {
    try {
      connect(await navigator.serviceWorker.register(new URL('sw.js', base), { scope: base.href, updateViaCache: 'none' }));
    } catch {
      const existing = await navigator.serviceWorker.getRegistration(base.href).catch(() => null);
      if (existing?.scope === base.href && existing.active) connect(existing);
      else { failed = true; renderStatus(); }
    }
  }
  registerWorker();
  retryButton.addEventListener('click', () => {
    if (!failed || !navigator.onLine) return;
    failed = false;
    renderStatus();
    if (canCheck(registration?.active)) checkStatus(true);
    else registerWorker();
  });

  updateButton.addEventListener('click', () => {
    if (!registration?.waiting && !reloadAvailable) return;
    if (!window.dispatchEvent(new Event('tabi:before-update', { cancelable: true }))) return;
    if (!registration.waiting) { location.reload(); return; }
    reloadRequested = true;
    updateButton.disabled = true;
    updateButton.textContent = 'Обновляем…';
    registration.waiting.postMessage({ type: 'SKIP_WAITING' });
  });

  async function checkUpdates(manual = false) {
    if (!registration || !navigator.onLine || (!manual && Date.now() - lastCheck < 60000)) return;
    lastCheck = Date.now();
    try {
      await registration.update();
      announceUpdate();
      if (manual) checkFeedback.textContent = registration.waiting || registration.installing ? 'Загружаем обновление. Кнопка появится в верхней части экрана.' : 'У вас актуальная версия плана.';
    } catch {
      if (manual) checkFeedback.textContent = 'Не удалось проверить обновления. Сохранённый план остаётся на устройстве.';
    }
    checkStatus();
  }
  checkButton.addEventListener('click', () => {
    if (!navigator.onLine) { checkFeedback.textContent = 'Для загрузки обновлений подключитесь к интернету.'; return; }
    if (!registration?.active) { checkFeedback.textContent = 'Сначала сохраните план на устройстве.'; return; }
    checkUpdates(true);
  });
  window.addEventListener('online', () => { renderStatus(); checkUpdates(); });
  window.addEventListener('offline', renderStatus);
  window.addEventListener('focus', () => checkUpdates());
  renderStatus();
}());
