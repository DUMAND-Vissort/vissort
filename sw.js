// ============================================================
// sw.js — Service Worker для Vissort
//   • Precache локальных файлов
//   • Network-first для HTML
//   • Cache-first для JS/CSS/шрифтов
//   • Stale-while-revalidate для Supabase REST (GET)
// ============================================================
'use strict';

const CACHE_VERSION = 'vissort-20261229-d8d060c';
const CACHE_STATIC = `${CACHE_VERSION}-static`;
const CACHE_RUNTIME = `${CACHE_VERSION}-runtime`;
const CACHE_SUPABASE = `${CACHE_VERSION}-supabase`;

const PRECACHE_URLS = [
    '/',
    '/index.html',
    '/admin.html',
    '/user.html',
    '/player.html',
    '/app-state.js',
    '/vissort-stimulus.js',
    '/player-core.js',
    '/player-engine.js',
    '/app-player.js',
    '/app-editor.js',
    '/app-inspector.js',
    '/app-stimulus-editor.js',
    '/app-generator.js',
    '/app-scenarios.js',
    '/app-export.js',
    '/app-blink-camera.js',
    '/app-auth.js',
    '/app-utils.js',
    '/clinic.html',
    '/clinic.js',
    '/app.js',
    '/data-layer.js',
    '/user.js',
    '/player.js',
    '/voice.js',
    '/vissort-device.js',
    '/vissort-onboarding.js',
    '/player-runtime.js',
    '/keepalive.js',
    '/tracker.js',
    '/vissort-logger.js',
    '/vissort-dialog.js',
    '/vissort-env.js',
    '/vissort-core.js',
    '/player-state.js',
    '/player-utils.js',
    '/player-dist-warning.js',
    '/player-reading.js',
    '/player-camera.js',
    '/player-animation.js',
    '/player-invalid-detection.js',
    '/header-drag.js',
    '/vissort-ai-generator.js',
    // вендорные библиотеки (раньше грузились с cdn.jsdelivr.net — он отдаёт 403/челлендж)
    '/supabase.min.js',
    '/jszip.min.js',
    '/face-api.min.js',
    // face-api: веса моделей и шрифт Сивцева — локально (cdn.jsdelivr.net отдаёт 403/челлендж)
    '/models/tiny_face_detector_model-weights_manifest.json',
    '/models/tiny_face_detector_model-shard1',
    '/models/face_landmark_68_model-weights_manifest.json',
    '/models/face_landmark_68_model-shard1',
    '/assets/fonts/Sivtsev-Eye-Chart.otf',
    '/favicon.svg',
    '/site.webmanifest',
    '/player.webmanifest',
    '/features.html',
    '/pyatnashki.html',
    '/differences-wolf.html',
    '/sentry.min.js',
    // assets/voice: mp3-фразы (путь A — не стриминговый голос, офлайн)
    '/assets/voice/ready.mp3',
    '/assets/voice/look.mp3',
    '/assets/voice/correct.mp3',
    '/assets/voice/wrong.mp3',
    '/assets/voice/timeout.mp3',
    '/assets/voice/blink.mp3',
    '/assets/voice/moveBack.mp3',
    '/assets/voice/moveUp.mp3',
    '/assets/voice/countdown5.mp3',
    '/assets/voice/countdown4.mp3',
    '/assets/voice/countdown3.mp3',
    '/assets/voice/countdown2.mp3',
    '/assets/voice/countdown1.mp3',
    '/assets/voice/paused.mp3',
    '/assets/voice/resumed.mp3',
    '/assets/voice/finished.mp3',
    '/assets/voice/seriesDone.mp3',
    '/assets/voice/faceLost.mp3',
    '/assets/voice/returnToFrame.mp3',
    '/assets/voice/voiceOn.mp3',
    '/assets/voice/voiceOff.mp3'
];

// Домены/пути, которые НЕ кэшируем
const NEVER_CACHE_PATTERNS = [
    /\/auth\/v1\//, // Supabase Auth — всегда сеть
    /\/rest\/v1\/rpc\//, // RPC-вызовы
    /\/storage\/v1\// // Storage — файлы
];

// ============================================================
// INSTALL: precache локальных файлов
// ============================================================
self.addEventListener('install', (event) => {
    event.waitUntil(
        (async () => {
            const cache = await caches.open(CACHE_STATIC);
            await Promise.allSettled(
                PRECACHE_URLS.map((url) =>
                    cache
                        .add(new Request(url, { cache: 'reload' }))
                        .catch((err) => console.warn('[SW] precache miss:', url, err.message))
                )
            );
        })()
    );
});

// ============================================================
// ACTIVATE: чистим старые версии
// ============================================================
self.addEventListener('activate', (event) => {
    event.waitUntil(
        (async () => {
            const keys = await caches.keys();
            await Promise.all(keys.filter((k) => !k.startsWith(CACHE_VERSION)).map((k) => caches.delete(k)));
            await self.clients.claim();
        })()
    );
});

// ============================================================
// MESSAGE: ручное управление
// ============================================================
self.addEventListener('message', (event) => {
    const data = event.data || {};
    if (data.type === 'SKIP_WAITING') self.skipWaiting();

    if (data.type === 'CLEAR_CACHE') {
        event.waitUntil(
            (async () => {
                const keys = await caches.keys();
                await Promise.all(keys.map((k) => caches.delete(k)));
                console.log('[SW] все кэши очищены');
            })()
        );
    }

    if (data.type === 'CLEAR_SUPABASE_CACHE') {
        event.waitUntil(
            (async () => {
                await caches.delete(CACHE_SUPABASE);
                console.log('[SW] кэш Supabase очищен');
            })()
        );
    }
});

// ============================================================
// FETCH: маршрутизация
// ============================================================
self.addEventListener('fetch', (event) => {
    const { request } = event;

    // Только GET
    if (request.method !== 'GET') return;

    const url = new URL(request.url);

    // ---------- 1. Supabase ----------
    if (url.hostname === 'hzvypwdpdhsjzaclxmbm.supabase.co') {
        // Никогда не кэшируем auth, rpc, storage
        if (NEVER_CACHE_PATTERNS.some((p) => p.test(url.pathname))) {
            return; // пусть идёт напрямую
        }
        // REST GET — stale-while-revalidate
        if (url.pathname.startsWith('/rest/v1/')) {
            event.respondWith(staleWhileRevalidate(request, CACHE_SUPABASE));
            return;
        }
        return; // остальное — напрямую
    }

    // ---------- 2. jsDelivr — legacy (библиотеки, веса и шрифт переехали в репозиторий;
    // ветка остаётся для клиентов со старым HTML в кэше) ----------
    if (url.hostname === 'cdn.jsdelivr.net') {
        event.respondWith(staleWhileRevalidate(request, CACHE_RUNTIME));
        return;
    }

    // ---------- 3. Свой origin ----------
    if (url.origin === self.location.origin) {
        // HTML — network-first
        if (
            request.mode === 'navigate' ||
            request.destination === 'document' ||
            url.pathname.endsWith('.html')
        ) {
            event.respondWith(networkFirstHTML(request));
            return;
        }
        // Остальное (JS, CSS, шрифты) — cache-first со SWR
        event.respondWith(staleWhileRevalidate(request, CACHE_STATIC));
        return;
    }

    // Остальные запросы — пропускаем напрямую
});

// ============================================================
// СТРАТЕГИЯ: network-first для HTML
// ============================================================
async function networkFirstHTML(request) {
    const cache = await caches.open(CACHE_STATIC);
    try {
        const fresh = await fetch(request);
        if (fresh && fresh.ok) {
            cache.put(request, fresh.clone());
        }
        return fresh;
    } catch (err) {
        console.warn('[SW] offline, отдаём кэш для', request.url);
        const cached = await cache.match(request, { ignoreSearch: true });
        if (cached) return cached;
        const root = await cache.match('/admin.html', { ignoreSearch: true });
        if (root) return root;
        const idx = await cache.match('/index.html', { ignoreSearch: true });
        if (idx) return idx;
        return new Response(OFFLINE_HTML, {
            status: 200,
            headers: { 'Content-Type': 'text/html; charset=utf-8' }
        });
    }
}

// ============================================================
// СТРАТЕГИЯ: stale-while-revalidate
// ============================================================
// Офлайн-fallback страница
const OFFLINE_HTML = `<!DOCTYPE html>
<html lang="ru"><head><meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Офлайн — Vissort</title>
<style>
body{margin:0;font-family:"Segoe UI",Tahoma,sans-serif;background:#0b0b12;color:#e8e8f0;display:flex;align-items:center;justify-content:center;height:100vh;text-align:center;padding:20px}
.box{max-width:400px}
h1{font-size:22px;margin:0 0 12px}
p{color:#9494a8;font-size:14px;line-height:1.5}
button{margin-top:20px;padding:10px 24px;background:#6366f1;color:#fff;border:none;border-radius:8px;font-size:14px;font-weight:600;cursor:pointer;font-family:inherit}
button:hover{background:#8b5cf6}
</style></head><body><div class="box">
<h1>📡 Нет соединения</h1>
<p>Страница недоступна офлайн. Проверьте интернет и попробуйте снова.</p>
<button onclick="location.reload()">Обновить</button>
</div></body></html>`;

async function staleWhileRevalidate(request, cacheName) {
    const cache = await caches.open(cacheName);
    const cached = await cache.match(request);

    const networkPromise = fetch(request)
        .then((res) => {
            if (res && res.ok && res.type !== 'opaque') {
                cache.put(request, res.clone());
            }
            return res;
        })
        .catch((err) => {
            console.warn('[SW] fetch error для', request.url, err.message);
            if (cached) return cached;
            // Дружелюбный офлайн-fallback для HTML-запросов
            const accept = request.headers.get('accept') || '';
            if (request.mode === 'navigate' || accept.includes('text/html')) {
                return new Response(OFFLINE_HTML, {
                    status: 200,
                    headers: { 'Content-Type': 'text/html; charset=utf-8' }
                });
            }
            const accept2 = request.headers.get('accept') || '';
            if (request.mode === 'navigate' || accept2.includes('text/html')) {
                return new Response(OFFLINE_HTML, {
                    status: 200,
                    headers: { 'Content-Type': 'text/html; charset=utf-8' }
                });
            }
            return new Response('', { status: 503 });
        });

    return cached || networkPromise;
}

// ============================================================
// ФОНОВАЯ ОЧИСТКА: держим кэш Supabase не более 200 записей
// ============================================================
self.addEventListener('message', (event) => {
    if (event.data && event.data.type === 'TRIM_SUPABASE_CACHE') {
        event.waitUntil(trimCache(CACHE_SUPABASE, 200));
    }
});

async function trimCache(cacheName, maxItems) {
    const cache = await caches.open(cacheName);
    const keys = await cache.keys();
    if (keys.length <= maxItems) return;
    const toDelete = keys.slice(0, keys.length - maxItems);
    await Promise.all(toDelete.map((k) => cache.delete(k)));
    console.log(`[SW] ${cacheName}: удалено ${toDelete.length} старых записей`);
}

console.log('[SW] загружен, версия', CACHE_VERSION);
