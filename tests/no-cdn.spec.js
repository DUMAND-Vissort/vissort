import { test, expect } from '@playwright/test';

// face-api, веса моделей и шрифт Сивцева переехали с cdn.jsdelivr.net в репозиторий:
// CDN отдаёт 403 (Cloudflare-челлендж), из-за чего не работали камера/моргание/онбординг/шрифт.
// Тест-страж: страницы не ходят на CDN, локальные файлы отдаются и реально загружаются.
const PAGES = ['/admin.html', '/clinic.html', '/player.html', '/user.html'];

const LOCAL_FILES = [
    '/face-api.min.js',
    '/models/tiny_face_detector_model-weights_manifest.json',
    '/models/tiny_face_detector_model-shard1',
    '/models/face_landmark_68_model-weights_manifest.json',
    '/models/face_landmark_68_model-shard1',
    '/assets/fonts/Sivtsev-Eye-Chart.otf'
];

test.describe('Без CDN — face-api, веса и шрифт Сивцева локальные', () => {
    for (const url of PAGES) {
        test(`${url}: нет запросов на cdn.jsdelivr.net, window.faceapi определён`, async ({ page }) => {
            const cdnRequests = [];
            page.on('request', (req) => {
                if (req.url().includes('cdn.jsdelivr.net')) cdnRequests.push(req.url());
            });

            await page.goto(url, { waitUntil: 'domcontentloaded' });
            await page.waitForFunction(() => typeof window.faceapi !== 'undefined', { timeout: 15000 });

            const nets = await page.evaluate(() =>
                Object.keys((window.faceapi && window.faceapi.nets) || {})
            );
            expect(nets).toContain('tinyFaceDetector');
            expect(nets).toContain('faceLandmark68Net');
            expect(cdnRequests).toEqual([]);
        });
    }

    test('локальные файлы отдаются с нашего домена', async ({ request }) => {
        const bad = [];
        for (const file of LOCAL_FILES) {
            const res = await request.get(file);
            if (res.status() !== 200) bad.push(`${file} → ${res.status()}`);
        }
        expect(bad).toEqual([]);
    });

    test('веса моделей грузятся из /models, шрифт Сивцева — из /assets/fonts', async ({ page }) => {
        const fontRequests = [];
        page.on('request', (req) => {
            if (req.url().includes('Sivtsev-Eye-Chart.otf')) fontRequests.push(req.url());
        });

        await page.goto('/admin.html', { waitUntil: 'domcontentloaded' });
        await page.waitForFunction(() => typeof window.faceapi !== 'undefined', { timeout: 15000 });

        const models = await page.evaluate(async () => {
            try {
                if (faceapi.tf) {
                    await faceapi.tf.setBackend('cpu');
                    await faceapi.tf.ready();
                }
                await faceapi.nets.tinyFaceDetector.loadFromUri('/models');
                await faceapi.nets.faceLandmark68Net.loadFromUri('/models');
                return {
                    ok: true,
                    loaded: !!(
                        faceapi.nets.tinyFaceDetector.isLoaded && faceapi.nets.faceLandmark68Net.isLoaded
                    )
                };
            } catch (e) {
                return { ok: false, error: String(e && e.message ? e.message : e) };
            }
        });
        expect(models.error).toBeUndefined();
        expect(models.loaded).toBeTruthy();

        // admin.html → app.js init() → loadSivtsevFont(): шрифт просится с нашего домена
        await page.waitForFunction(() => localStorage.getItem('sivtsevFontLocal') === 'true', {
            timeout: 15000
        });
        expect(fontRequests.length).toBeGreaterThan(0);
        expect(fontRequests.every((u) => u.includes('/assets/fonts/Sivtsev-Eye-Chart.otf'))).toBeTruthy();
        expect(fontRequests.some((u) => u.includes('cdn.jsdelivr.net'))).toBeFalsy();
    });
});
