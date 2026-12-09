const CACHE = 'zilal-adhkar-v2';
const ASSETS = [
  './',
  'index.html',
  'app.css',
  'app.js',
  'adhan.js',
  'data/adhkar.js',
  'manifest.json',
  'fonts/jomhuria-ar.woff2',
  'fonts/scheherazade-400-ar.woff2',
  'fonts/scheherazade-700-ar.woff2',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-512.png',
  'icons/apple-touch-icon.png'
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req).then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put('index.html', copy)).catch(() => {});
        return res;
      }).catch(() => caches.match('index.html').then((r) => r || caches.match('./')))
    );
    return;
  }

  e.respondWith(
    caches.match(req).then((hit) => {
      if (hit) return hit;
      return fetch(req).then((res) => {
        if (res && res.status === 200) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
        }
        return res;
      });
    })
  );
});

/* ---------- push reminders ---------- */

function textOf(v) {
  if (v == null) return '';
  if (typeof v === 'string') return v.trim();
  if (typeof v === 'number') return String(v);
  if (typeof v === 'object') {
    for (const k of ['message', 'body', 'text', 'content']) {
      const t = textOf(v[k]);
      if (t) return t;
    }
  }
  return '';
}

function payloadOf(event) {
  if (!event.data) return {};
  let txt = '';
  try { txt = event.data.text(); } catch (e) { return {}; }
  try {
    const j = JSON.parse(txt);
    if (j && typeof j === 'object') return j;
  } catch (e) {}
  return { message: txt };
}

self.addEventListener('push', (event) => {
  const data = payloadOf(event);
  const body = textOf(data.message) || textOf(data.body) || '';
  const raw = (() => { try { return event.data ? event.data.text().slice(0, 600) : ''; } catch (e) { return ''; } })();
  event.waitUntil(
    Promise.all([
      body ? self.registration.showNotification('ظلال — ذكر', {
        body: body,
        icon: 'icons/icon-192.png',
        badge: 'icons/icon-192.png',
        dir: 'rtl',
        lang: 'ar',
        tag: 'zilal-dhikr',
        renotify: true,
        vibrate: [90, 60, 90],
        data: { url: self.registration.scope }
      }) : Promise.resolve(),
      self.clients.matchAll({ type: 'window', includeUncontrolled: true })
        .then((cs) => cs.forEach((c) => c.postMessage({ type: 'push-raw', raw: raw, body: body })))
    ]).catch(() => {})
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = (event.notification.data && event.notification.data.url) || self.registration.scope;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      for (const c of list) {
        if (c.url.indexOf(self.registration.scope) === 0) return c.focus();
      }
      return self.clients.openWindow(target);
    })
  );
});

self.addEventListener('pushsubscriptionchange', (event) => {
  event.waitUntil(self.registration.pushManager.getSubscription().then(() => {}));
});
