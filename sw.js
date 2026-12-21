/* VFORGE 톡시그널 — Service Worker (오프라인 / 홈 화면 설치 요건)
 * 앱 셸은 캐시에서 먼저 열고(오프라인 OK), 온라인일 때는 최신 index.html 을 받아 캐시를 갱신한다.
 */
const CACHE = 'vforge-signal-v2';
const SHELL = [
  '/',
  '/index.html',
  '/engine.js',
  '/samples.js',
  '/manifest.json',
  '/privacy.html',
  '/icon-192.png',
  '/icon-512.png',
  '/icon-maskable-512.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    // 일부 파일이 없어도 설치가 깨지지 않게 하나씩
    await Promise.all(SHELL.map((url) => cache.add(new Request(url, { cache: 'reload' })).catch(() => {})));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // 외부(CDN 폰트·이미지 등)는 브라우저 캐시에 맡긴다
  if (url.origin !== self.location.origin) return;

  if (req.mode === 'navigate') {
    // 네트워크 우선 → 실패하면 캐시 → 그래도 없으면 오프라인 안내
    event.respondWith((async () => {
      try {
        const fresh = await fetch(req);
        const cache = await caches.open(CACHE);
        cache.put('/index.html', fresh.clone()).catch(() => {});
        return fresh;
      } catch (e) {
        const cached = (await caches.match('/index.html')) || (await caches.match('/'));
        if (cached) return cached;
        return new Response(
          '<!DOCTYPE html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
          '<title>오프라인</title><body style="background:#0b0810;color:#f8f3f6;font-family:sans-serif;text-align:center;padding:60px 24px">' +
          '<h1 style="font-size:20px">인터넷에 연결되어 있지 않아요</h1><p style="color:#a294a8">연결을 확인한 뒤 다시 시도해 주세요.</p>' +
          '<button onclick="location.reload()" style="margin-top:16px;padding:12px 24px;border:0;border-radius:999px;background:#ff5c7a;color:#fff;font-weight:700">다시 시도</button></body></html>',
          { headers: { 'Content-Type': 'text/html; charset=utf-8' } }
        );
      }
    })());
    return;
  }

  // 정적 파일: 캐시 먼저 → 없으면 네트워크(받으면 캐시)
  event.respondWith((async () => {
    const cached = await caches.match(req);
    if (cached) return cached;
    try {
      const res = await fetch(req);
      if (res && res.ok && res.type === 'basic') {
        const cache = await caches.open(CACHE);
        cache.put(req, res.clone()).catch(() => {});
      }
      return res;
    } catch (e) {
      return new Response('', { status: 504, statusText: 'offline' });
    }
  })());
});
