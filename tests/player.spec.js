import { test, expect } from '@playwright/test';

async function mockUserLogin(page) {
    const fakeUser = {
        id: '00000000-0000-0000-0000-000000000002',
        aud: 'authenticated',
        role: 'authenticated',
        email: 'test@vissort.com',
        email_confirmed_at: '2026-01-01T00:00:00Z',
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T00:00:00Z',
        app_metadata: { provider: 'email', providers: ['email'] },
        user_metadata: { full_name: 'Test User' }
    };
    const fakeSession = {
        access_token: 'mock-token',
        token_type: 'bearer',
        expires_in: 3600,
        expires_at: Math.floor(Date.now() / 1000) + 3600,
        refresh_token: 'mock-refresh',
        user: fakeUser
    };

    await page.route('**/auth/v1/**', async (route) => {
        const url = route.request().url();
        if (url.includes('/user')) {
            return route.fulfill({
                status: 200,
                contentType: 'application/json',
                body: JSON.stringify(fakeUser)
            });
        }
        return route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify(fakeSession)
        });
    });

    await page.route('**/rest/v1/user_scenarios**', async (route) => {
        return route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify([
                { id: 'assign-1', user_id: fakeUser.id, scenario_id: 'sc-1', status: 'ready' }
            ])
        });
    });

    await page.route('**/rest/v1/scenarios**', async (route) => {
        const scenario = {
            id: 'sc-1',
            name: 'Test single scenario',
            training_type: 'single',
            params: {
                trainingType: 'single',
                startAcuity: 0.5,
                endAcuity: 1.0,
                acuityStep: 0.1,
                distanceMeters: 1,
                ppi: 96,
                seriesCount: 1,
                seriesSize: 2,
                seriesThreshold: 1,
                startStimColor: { r: 255, g: 255, b: 255 },
                startBgColor: { r: 0, g: 0, b: 0 },
                duration: 3000,
                delay1: 100,
                delay2: 100,
                response: 0,
                isActive: true
            }
        };
        return route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify([scenario])
        });
    });

    await page.route('**/rest/v1/test_results**', async (route) => {
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([]) });
    });

    await page.route('**/rest/v1/training_sessions**', async (route) => {
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([]) });
    });

    await page.addInitScript(
        ([session]) => {
            const projectRef = 'hzvypwdpdhsjzaclxmbm';
            localStorage.setItem('sb-' + projectRef + '-auth-token', JSON.stringify(session));
            localStorage.setItem('vissort_cam_preview', '0');
        },
        [fakeSession]
    );
}

async function killOnboarding(page) {
    await page.waitForTimeout(1500);
    await page.evaluate(() => {
        const el = document.getElementById('vissort-onboarding');
        if (el) el.remove();
    });
    await page.evaluate(() => {
        const fp = 'test-fp';
        sessionStorage.setItem('vissort_fp', fp);
        localStorage.setItem(
            'vissort_device_calib',
            JSON.stringify({
                [fp]: { ppi: 96, focalLengthPx: 700 }
            })
        );
    });
    await page.waitForTimeout(500);
    await page.evaluate(() => {
        const el = document.getElementById('vissort-onboarding');
        if (el) el.remove();
    });
}

test.describe('Player — player.html', () => {
    test.beforeEach(async ({ page }) => {
        await mockUserLogin(page);
        await page.goto('/player.html');
        await killOnboarding(page);
        await page.waitForSelector('#btn-player', { state: 'visible', timeout: 15000 });
    });

    test('страница плеера открывается', async ({ page }) => {
        await expect(page).toHaveTitle(/Vissort/);
        await expect(page.locator('#btn-player')).toBeVisible();
    });

    test('кнопка Старт активирует плеер и появляется стимул', async ({ page }) => {
        await page.waitForFunction(
            () => {
                const b = document.getElementById('btn-player');
                return b && !b.disabled;
            },
            { timeout: 15000 }
        );

        await page.click('#btn-player');

        await page.waitForFunction(
            () => {
                const start = document.getElementById('btn-player');
                const stop = document.getElementById('btn-player-stop');
                return start && start.disabled && stop && !stop.disabled;
            },
            { timeout: 10000 }
        );

        await page.waitForFunction(
            () => {
                const stim = document.getElementById('stim');
                return stim && stim.innerHTML.trim().length > 0;
            },
            { timeout: 10000 }
        );

        const svgCount = await page.locator('#stim svg').count();
        expect(svgCount).toBeGreaterThan(0);

        // Границы рабочего поля «Определение»: квадрат со стороной «высота зоны
        // стимула минус блок стрелок» (в плоском сценарии включены по умолчанию).
        // #stim — рабочий элемент: та же геометрия, что у рамки, стимул внутри поля.
        const box = await page.evaluate(() => {
            const b = document.getElementById('field-border');
            const zone = document.getElementById('stim-display');
            const work = document.getElementById('stim');
            const rb = document.getElementById('response-buttons');
            const svg = document.querySelector('#stim svg');
            if (!b || !zone) return null;
            const br = b.getBoundingClientRect();
            const zr = zone.getBoundingClientRect();
            const rr = rb ? rb.getBoundingClientRect() : null;
            const wr = work ? work.getBoundingClientRect() : null;
            const sr = svg ? svg.getBoundingClientRect() : null;
            return {
                shown: b.style.display !== 'none',
                w: Math.round(br.width),
                h: Math.round(br.height),
                zoneH: Math.round(zr.height),
                reserve: rr && rr.height > 0 ? Math.round(zr.bottom - rr.top) : 0,
                work: wr
                    ? {
                          w: Math.round(wr.width),
                          h: Math.round(wr.height),
                          left: Math.round(wr.left - zr.left),
                          top: Math.round(wr.top - zr.top)
                      }
                    : null,
                borderLeft: Math.round(br.left - zr.left),
                stimInside:
                    !!sr &&
                    !!wr &&
                    sr.left >= wr.left - 1 &&
                    sr.top >= wr.top - 1 &&
                    sr.right <= wr.right + 1 &&
                    sr.bottom <= wr.bottom + 1
            };
        });
        expect(box, 'границы рабочего поля у пациента').not.toBeNull();
        expect(box.shown, 'границы показаны').toBe(true);
        expect(box.reserve, 'блок стрелок виден и учтён').toBeGreaterThan(0);
        expect(box.w, 'рабочее поле — квадрат').toBe(box.h);
        expect(box.h, 'сторона = высота зоны минус блок стрелок').toBe(box.zoneH - box.reserve);
        expect(box.work, 'рабочий элемент #stim есть').not.toBeNull();
        expect(box.work.w, 'рабочий элемент — тот же квадрат').toBe(box.w);
        expect(box.work.h, 'рабочий элемент — тот же квадрат по высоте').toBe(box.h);
        expect(box.work.left, 'рабочий элемент совпадает с рамкой').toBe(box.borderLeft);
        expect(box.work.top, 'рабочий элемент прижат к верху зоны').toBe(0);
        expect(box.stimInside, 'стимул не выходит за рабочее поле').toBe(true);
    });

    test('нажатие стрелки обрабатывается без ошибок', async ({ page }) => {
        const errors = [];
        page.on('pageerror', (err) => errors.push(err.message));

        await page.waitForFunction(
            () => {
                const b = document.getElementById('btn-player');
                return b && !b.disabled;
            },
            { timeout: 15000 }
        );

        await page.click('#btn-player');

        await page.waitForSelector('#response-buttons', { state: 'visible', timeout: 10000 });

        await page.keyboard.press('ArrowUp');
        await page.waitForTimeout(500);

        const stopEnabled = await page.evaluate(() => {
            const b = document.getElementById('btn-player-stop');
            return b && !b.disabled;
        });
        expect(stopEnabled).toBeTruthy();

        expect(errors).toHaveLength(0);
    });

    test('кнопка Стоп останавливает плеер', async ({ page }) => {
        await page.waitForFunction(
            () => {
                const b = document.getElementById('btn-player');
                return b && !b.disabled;
            },
            { timeout: 15000 }
        );

        await page.click('#btn-player');
        await page.waitForTimeout(800);

        await page.click('#btn-player-stop');
        await page.waitForTimeout(500);

        const startEnabled = await page.evaluate(() => {
            const b = document.getElementById('btn-player');
            return b && !b.disabled;
        });
        expect(startEnabled).toBeTruthy();
    });
    test('Space ставит на паузу', async ({ page }) => {
        await page.waitForFunction(
            () => {
                const b = document.getElementById('btn-player');
                return b && !b.disabled;
            },
            { timeout: 15000 }
        );

        await page.click('#btn-player');
        await page.waitForTimeout(1000);

        await page.keyboard.press('Space');
        await page.waitForTimeout(300);

        const paused = await page.evaluate(() => window.PlayerState?.isPaused);
        expect(paused).toBe(true);

        await page.keyboard.press('Space');
        await page.waitForTimeout(300);

        const resumed = await page.evaluate(() => window.PlayerState?.isPaused);
        expect(resumed).toBe(false);
    });
});
