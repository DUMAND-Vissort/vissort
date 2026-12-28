import { test, expect } from '@playwright/test';

// user.html — плеер пациента (user.js: requireDomain: false, showGamesMenu: true).
// Функциональных тестов на user.html не было: tests/login.spec.js проверяет только редирект,
// tests/no-cdn.spec.js — отсутствие CDN. Здесь — вход, сценарий, меню игр, старт/стоп, история, выход.
// Supabase замокан так же, как в tests/player.spec.js: сессия кладётся в localStorage,
// auth/rest отвечают заглушками, поэтому тест идёт без сети и без реального аккаунта.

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

async function waitPlayerReady(page) {
    await page.waitForFunction(
        () => {
            const b = document.getElementById('btn-player');
            return b && !b.disabled;
        },
        { timeout: 15000 }
    );
}

test.describe('User — user.html', () => {
    test('без сессии открывается модалка входа, «Начать» заблокирована', async ({ page }) => {
        // Токенов в localStorage нет: getSession() вернёт null, PlayerAuth.promptLogin() откроет модалку.
        await page.route('**/auth/v1/**', (route) =>
            route.fulfill({
                status: 400,
                contentType: 'application/json',
                body: JSON.stringify({ error: 'invalid_grant', error_description: 'Invalid login credentials' })
            })
        );
        await page.route('**/rest/v1/**', (route) =>
            route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([]) })
        );

        await page.goto('/user.html', { waitUntil: 'domcontentloaded', timeout: 60000 });
        await expect(page).toHaveTitle(/Vissort/);

        await expect(page.locator('#auth-modal')).toHaveClass(/open/, { timeout: 15000 });
        await expect(page.locator('#auth-email')).toBeVisible();
        await expect(page.locator('#auth-password')).toBeVisible();
        await expect(page.locator('#btn-player')).toBeDisabled();
        await expect(page.locator('#hdr-user')).toHaveText('—');
    });

    test.describe('с мок-сессией', () => {
        test.beforeEach(async ({ page }) => {
            await mockUserLogin(page);
            await page.goto('/user.html');
            await killOnboarding(page);
            await page.waitForSelector('#btn-player', { state: 'visible', timeout: 15000 });
            await waitPlayerReady(page);
        });

        test('после входа: имя пользователя, сценарий и меню игр', async ({ page }) => {
            await expect(page.locator('#auth-modal')).not.toHaveClass(/open/);
            await expect(page.locator('#hdr-user')).toHaveText('test@vissort.com');
            await expect(page.locator('#hdr-scenario')).toHaveText('Test single scenario');

            // user.js: showGamesMenu: true — кнопка «Игры» и её меню именно у пациента
            await expect(page.locator('#btn-games')).toBeVisible();
            await page.click('#btn-games');
            await expect(page.locator('#games-menu')).toHaveClass(/open/);

            const links = page.locator('#games-menu a');
            await expect(links).toHaveCount(2);
            await expect(links.nth(0)).toHaveAttribute('href', '/pyatnashki.html');
            await expect(links.nth(1)).toHaveAttribute('href', '/differences-wolf.html');

            await page.keyboard.press('Escape');
            await expect(page.locator('#games-menu')).not.toHaveClass(/open/);
        });

        test('«Начать» показывает стимул, ответ засчитывается', async ({ page }) => {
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
                    return stim && stim.querySelector('svg');
                },
                { timeout: 10000 }
            );

            await page.waitForSelector('#response-buttons', { state: 'visible', timeout: 10000 });
            await page.click('#response-buttons .btn-resp[data-dir="вверх"]');

            // После окна показа (3 с) ответ попадает в счётчики: верно / неверно / без ответа.
            await page.waitForFunction(
                () => {
                    const sum = ['cnt-correct', 'cnt-incorrect', 'cnt-noanswer'].reduce((acc, id) => {
                        const el = document.getElementById(id);
                        return acc + (el ? parseInt(el.textContent.trim(), 10) || 0 : 0);
                    }, 0);
                    return sum > 0;
                },
                { timeout: 15000 }
            );
        });

        test('«Стоп» останавливает тренировку', async ({ page }) => {
            await page.click('#btn-player');
            await page.waitForTimeout(800);
            await page.click('#btn-player-stop');
            await waitPlayerReady(page);
            await expect(page.locator('#btn-player-stop')).toBeDisabled();
        });

        test('«История» открывается и показывает пустой список результатов', async ({ page }) => {
            await page.click('#btn-history');
            await expect(page.locator('#history-modal')).toHaveClass(/open/, { timeout: 10000 });
            await expect(page.locator('#history-body')).toContainText('Пока нет результатов', {
                timeout: 10000
            });
            await page.click('#history-close');
            await expect(page.locator('#history-modal')).not.toHaveClass(/open/);
        });

        test('«Выйти» возвращает форму входа', async ({ page }) => {
            await page.click('#btn-logout');
            await expect(page.locator('#auth-modal')).toHaveClass(/open/, { timeout: 15000 });
            await expect(page.locator('#hdr-user')).toHaveText('—');
            await expect(page.locator('#btn-player')).toBeDisabled();
        });

        test('страница работает без JS-ошибок и без запросов на CDN', async ({ page }) => {
            const errors = [];
            const cdn = [];
            page.on('pageerror', (err) => errors.push(err.message));
            page.on('request', (req) => {
                const url = req.url();
                if (
                    url.includes('cdn.jsdelivr.net') ||
                    url.includes('unpkg.com') ||
                    url.includes('cdnjs.cloudflare.com')
                ) {
                    cdn.push(url);
                }
            });

            await page.click('#btn-player');
            await page.waitForTimeout(1500);
            await page.click('#btn-player-stop');
            await waitPlayerReady(page);
            await page.click('#btn-history');
            await expect(page.locator('#history-modal')).toHaveClass(/open/, { timeout: 10000 });
            await page.click('#history-close');

            expect(errors).toEqual([]);
            expect(cdn).toEqual([]);
        });
    });
});
