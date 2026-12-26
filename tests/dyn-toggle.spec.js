import { test, expect } from '@playwright/test';

// Регрессия: «Применить» на обычном узле не должно включать «Живой стимул».
// Причина бага: инспектор рисовал чекбокс #dyn-enabled как отмеченный для узлов без ЖС
// (dyn.active !== false), Apply писал stimulusDynamic.active = true, плеер уходил
// в динамический путь, где D = 0 → colorTable[0] = rgb(255,0,0) и для стимула, и для фона.

async function mockAdminLogin(page) {
    const fakeUser = {
        id: '00000000-0000-0000-0000-000000000001',
        aud: 'authenticated',
        role: 'authenticated',
        email: 'dumand@gmail.com',
        email_confirmed_at: '2026-01-01T00:00:00Z',
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T00:00:00Z',
        app_metadata: { provider: 'email', providers: ['email'] },
        user_metadata: { full_name: 'Test Admin' }
    };
    const fakeSession = {
        access_token: 'mock-access-token',
        token_type: 'bearer',
        expires_in: 3600,
        expires_at: Math.floor(Date.now() / 1000) + 3600,
        refresh_token: 'mock-refresh-token',
        user: fakeUser
    };

    await page.route('**/auth/v1/**', async (route) => {
        const url = route.request().url();
        if (url.includes('/user')) {
            return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(fakeUser) });
        }
        if (url.includes('/token') || url.includes('/session')) {
            return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(fakeSession) });
        }
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({}) });
    });

    await page.addInitScript(
        ([session]) => {
            const projectRef = 'hzvypwdpdhsjzaclxmbm';
            localStorage.setItem('sb-' + projectRef + '-auth-token', JSON.stringify(session));
            const fp = 'test-fp';
            sessionStorage.setItem('vissort_fp', fp);
            localStorage.setItem(
                'vissort_device_calib',
                JSON.stringify({ [fp]: { ppi: 96, focalLengthPx: 700 } })
            );
        },
        [fakeSession]
    );
}

const activeNode = (page) =>
    page.evaluate(() => {
        const st = window.AppState;
        return st.nodes.find((x) => x.id === st.activeNodeId) || st.nodes[0];
    });

test.describe('Живой стимул (ЖС) — переключатель в инспекторе', () => {
    test.beforeEach(async ({ page }) => {
        await mockAdminLogin(page);
        await page.goto('/admin.html');
        await page.waitForSelector('#main-layout', { state: 'visible', timeout: 20000 });
        await page.click('#btn-add-stim');
        await page.waitForSelector('#inp-contrast', { state: 'visible', timeout: 10000 });
    });

    test('у нового узла чекбокс ЖС снят', async ({ page }) => {
        const checked = await page.evaluate(() => document.getElementById('dyn-enabled')?.checked);
        expect(checked).toBe(false);
    });

    test('«Применить» не включает ЖС у обычного узла', async ({ page }) => {
        await page.click('#inp-apply');
        await page.waitForTimeout(300);

        const node = await activeNode(page);
        expect(node.params?.stimulusDynamic?.active === true).toBe(false);

        // и после повторного рендера галочка остаётся снятой
        const rechecked = await page.evaluate(() => document.getElementById('dyn-enabled')?.checked);
        expect(rechecked).toBe(false);
    });

    test('явное включение ЖС сохраняется', async ({ page }) => {
        await page.check('#dyn-enabled');
        await page.click('#inp-apply');
        await page.waitForTimeout(300);

        const node = await activeNode(page);
        expect(node.params?.stimulusDynamic?.active).toBe(true);
    });

    test('«Применить» без динамики: стартовые значения не сбрасывают вид узла', async ({ page }) => {
        // Новый узел — белая Е на почти чёрном фоне. Старт подбирается из этих цветов:
        // белый → токен 'white' (вне шкалы D), тёмный фон → 'black'.
        const before = await activeNode(page);
        expect({ r: before.stimR, g: before.stimG, b: before.stimB }).toEqual({ r: 255, g: 255, b: 255 });

        await page.click('#inp-apply');
        await page.waitForTimeout(300);

        const after = await activeNode(page);
        const frame = after.params?.stimulusDynamic?.frames?.[0];
        expect(frame?.stim?.startD).toBe('white');
        expect(frame?.bg?.startD).toBe('black');
        expect({ r: after.stimR, g: after.stimG, b: after.stimB }).toEqual({ r: 255, g: 255, b: 255 });
        expect({ r: after.bgR, g: after.bgG, b: after.bgB }).toEqual({ r: 0, g: 0, b: 0 });
        expect(after.stimBrightness).toBe(100);
        expect(after.params?.stimulusDynamic?.active === true).toBe(false);

        await page.evaluate(() => {
            window.AppState.nodes.forEach((n) => {
                n.isStart = true;
                n.isActive = true;
            });
        });
        await page.click('#btn-player');
        // Тайминги шага — из кадра ЖС (у нового узла «Задержка 1» = 0 с), поэтому
        // стимул может появиться сразу: ждём его, а не фиксированную паузу.
        await page.waitForFunction(() => !!document.querySelector('#stim svg path'), null, { timeout: 10000 });

        const shown = await page.evaluate(() => {
            const sd = document.getElementById('stim-display');
            const stim = document.getElementById('stim');
            const path = stim?.querySelector('svg path');
            return {
                bg: (sd?.style.backgroundColor || '').replace(/\s/g, ''),
                fill: (path?.getAttribute('fill') || '').replace(/\s/g, '')
            };
        });

        // Статика рисует старт: белая Е на чёрном фоне (а не конечное D = 2.0)
        expect(shown.fill).toBe('rgb(255,255,255)');
        expect(shown.bg).toBe('rgb(0,0,0)');
    });
});
