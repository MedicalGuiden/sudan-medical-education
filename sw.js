const CACHE_NAME = 'medhub-v1.0.0';
const ASSETS_TO_CACHE = [
  './',
  './index.html',
  './icon-192.png',
  './icon-512.png'
];

// ✅ 1. تثبيت: تحميل الملفات الأساسية
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS_TO_CACHE))
  );
  self.skipWaiting();
});

// ✅ 2. تنشيط: مسح الكاش القديم
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))
      )
    )
  );
  self.clients.claim();
});

// ✅ 3. fetch: هذا هو المطلوب للتثبيت (كان ناقص عندك)
self.addEventListener('fetch', (event) => {
  // تجاهل طلبات غير GET (مثل POST)
  if (event.request.method !== 'GET') return;

  // تجاهل طلبات Blogger API (خليها تجيب من الشبكة مباشرة)
  if (event.request.url.includes('blogger.com')) return;

  event.respondWith(
    caches.match(event.request).then((cached) => {
      if (cached) return cached;
      return fetch(event.request).then((response) => {
        // خزّن نسخة من الملفات الجديدة
        if (response.status === 200) {
          const clone = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
        }
        return response;
      }).catch(() => caches.match('./index.html'));
    })
  );
});
