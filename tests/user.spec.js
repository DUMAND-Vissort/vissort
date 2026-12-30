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

// --- Калибровка камеры: мастер Onboarding (кнопка 📐 #btn-calibrate) ---
// Мок камеры как в tests/camera.spec.js: canvas-поток, лица в кадре нет — честная
// детекция tinyFaceDetector (CPU) обязана вернуть «Нет лица», а не висеть на «Проверка…».
// Регрессия: цикл камеры плеера (детекция каждые 200 мс на CPU) занимал главный поток,
// мастер калибровки не получал ни кадра, ни ответа getUserMedia, страница подвисала.

async function mockCamera(page) {
    await page.addInitScript(() => {
        const origGetUserMedia = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
        navigator.mediaDevices.getUserMedia = async function (constraints) {
            if (constraints && constraints.video) {
                const canvas = document.createElement('canvas');
                canvas.width = 480;
                canvas.height = 360;
                const ctx = canvas.getContext('2d');
                ctx.fillStyle = '#222';
                ctx.fillRect(0, 0, 480, 360);
                ctx.fillStyle = '#fff';
                ctx.font = '20px sans-serif';
                ctx.fillText('MOCK CAMERA', 120, 180);
                return canvas.captureStream(15);
            }
            return origGetUserMedia(constraints);
        };
    });
}

// Подмена детекции: «лицо найдено» с межзрачковым 30 px (ipd > 10 в мастере).
async function mockFaceFound(page) {
    await page.evaluate(() => {
        const p = (x, y) => ({ x, y });
        window.faceapi.detectSingleFace = () => ({
            withFaceLandmarks: async () => ({
                landmarks: {
                    getLeftEye: () => [p(100, 100), p(101, 100), p(102, 100), p(103, 100)],
                    getRightEye: () => [p(130, 100), p(131, 100), p(132, 100), p(133, 100)]
                }
            })
        });
    });
}

test.describe('User — калибровка камеры (user.html)', () => {
    test.beforeEach(async ({ page }) => {
        await mockUserLogin(page);
        await mockCamera(page);
        await page.goto('/user.html', { waitUntil: 'domcontentloaded' });

        // Дожидаемся мастера, берём реальный fingerprint устройства и подкладываем
        // «уже откалиброванное» устройство: при входе мастер не показывается,
        // а камера плеера работает — именно этот случай ломал кнопку 📐.
        await page.waitForSelector('#vissort-onboarding', { timeout: 30000 });
        const fp = await page.evaluate(() => sessionStorage.getItem('vissort_fp'));
        const uid = '00000000-0000-0000-0000-000000000002';
        await page.evaluate(
            ([f, u]) => {
                localStorage.setItem(
                    'vissort_device_calib',
                    JSON.stringify({ [f + '|' + u]: { ppi: 96, focalLengthPx: 700 } })
                );
                localStorage.setItem('screenPPI', '96');
                localStorage.setItem('focalLengthPx', '700');
            },
            [fp, uid]
        );

        await page.reload({ waitUntil: 'domcontentloaded' });
        await waitPlayerReady(page);
    });

    test('📐 открывает мастер, шаг камеры видит «Нет лица», «Готово» сохраняет калибровку', async ({
        page
    }) => {
        test.setTimeout(180000);

        await page.waitForFunction(() => window.PlayerState && window.PlayerState.camActive === true, {
            timeout: 30000
        });

        await page.click('#btn-calibrate');
        await expect(page.locator('#vissort-onboarding')).toBeVisible({ timeout: 15000 });

        // Цикл камеры плеера заглушен на время мастера — иначе поток занят детекцией.
        expect(await page.evaluate(() => window.PlayerState.camActive)).toBeFalsy();

        await page.click('#ob-next');
        await expect(page.locator('#ob-video')).toBeVisible({ timeout: 15000 });
        await expect(page.locator('#ob-face')).toContainText('Нет лица', { timeout: 60000 });
        await expect(page.locator('#ob-done')).toBeDisabled();

        await mockFaceFound(page);
        await expect(page.locator('#ob-face')).toContainText('Лицо найдено', { timeout: 60000 });
        await expect(page.locator('#ob-done')).toBeEnabled();

        await page.click('#ob-done');
        await expect(page.locator('#vissort-onboarding')).toHaveCount(0, { timeout: 15000 });

        // Новая калибровка должна попасть и в localStorage, и в живой PlayerState.
        const saved = await page.evaluate(() => ({
            focal: parseFloat(localStorage.getItem('focalLengthPx') || '0'),
            ppi: parseInt(localStorage.getItem('screenPPI') || '0', 10),
            psFocal: window.PlayerState.focalLengthPx,
            psPpi: window.PlayerState.screenPPI
        }));
        expect(saved.ppi).toBeGreaterThan(0);
        expect(saved.focal).toBeGreaterThan(0);
        expect(saved.psPpi).toBe(saved.ppi);
        expect(saved.psFocal).toBeCloseTo(saved.focal, 5);

        // Камера плеера возвращается после мастера.
        await page.waitForFunction(() => window.PlayerState.camActive === true, { timeout: 30000 });
        await expect(page.locator('#btn-player')).toBeEnabled();
    });

    test('«Пропустить всё» в мастере возвращает камеру плеера', async ({ page }) => {
        test.setTimeout(120000);

        await page.waitForFunction(() => window.PlayerState && window.PlayerState.camActive === true, {
            timeout: 30000
        });

        await page.click('#btn-calibrate');
        await expect(page.locator('#vissort-onboarding')).toBeVisible({ timeout: 15000 });
        expect(await page.evaluate(() => window.PlayerState.camActive)).toBeFalsy();

        await page.click('#ob-skip-1');
        await expect(page.locator('#vissort-onboarding')).toHaveCount(0, { timeout: 15000 });
        await page.waitForFunction(() => window.PlayerState.camActive === true, { timeout: 30000 });
        await expect(page.locator('#btn-player')).toBeEnabled();
    });
});

// --- 🧪 «Тест в плеере»: admin.html (app.js) кладёт граф редактора в
// localStorage['vissort_test_scenario'] и открывает user.html?test=1.
// Регрессия: player-scenarios.loadTestScenario читал только vissort_last_scenario
// (его никто не пишет) и «последний по updated_at» из IndexedDB — в плеере открывался
// чужой, последний сохранённый сценарий вместо того, что открыт в редакторе.
test.describe('User — «Тест в плеере» (?test=1)', () => {
    const editorPayload = {
        name: 'Из редактора',
        graph: {
            nodes: [
                {
                    id: 'n1',
                    nodeType: 'STIMULUS',
                    x: 100,
                    y: 100,
                    width: 240,
                    height: 120,
                    name: 'Узел редактора',
                    stimType: 'LETTER_E',
                    stimAcuity: 0.5,
                    stimDistance: 1,
                    stimPPI: 96,
                    stimR: 255,
                    stimG: 255,
                    stimB: 255,
                    bgR: 0,
                    bgG: 0,
                    bgB: 0,
                    delay1: 0,
                    duration: 2000,
                    response: 0,
                    delay2: 500,
                    seriesCount: 1,
                    seriesSize: 1,
                    seriesThreshold: 1,
                    showFieldBorder: true,
                    isStart: true,
                    isActive: true
                }
            ],
            connections: [],
            books: {}
        },
        trainingType: 'single',
        distances: { general: 1 },
        blink: { enabled: false }
    };

    test.beforeEach(async ({ page }) => {
        await page.addInitScript(
            ([payload]) => {
                localStorage.setItem('vissort_test_scenario', JSON.stringify(payload));
                // «Последний» сценарий — чужой: в плеер он попадать не должен.
                localStorage.setItem(
                    'vissort_last_scenario',
                    JSON.stringify({
                        id: 'other',
                        name: 'Чужой сценарий',
                        params: { trainingType: 'single', seriesSize: 6, seriesCount: 5 }
                    })
                );
                localStorage.setItem('vissort_cam_preview', '0');
            },
            [editorPayload]
        );
        await page.goto('/user.html?test=1');
        await killOnboarding(page);
        await waitPlayerReady(page);
    });

    test('открывается сценарий из редактора, а не последний сохранённый', async ({ page }) => {
        await expect(page.locator('#hdr-scenario')).toHaveText('Из редактора');

        const st = await page.evaluate(() => {
            const sc = window.PlayerState && window.PlayerState.userScenario;
            const n = sc && sc.params && sc.params.graph && sc.params.graph.nodes && sc.params.graph.nodes[0];
            return { name: sc && sc.name, nodeId: n && n.id, nodeName: n && n.name };
        });
        expect(st.name).toBe('Из редактора');
        expect(st.nodeId).toBe('n1');
        expect(st.nodeName).toBe('Узел редактора');
    });

    test('«Начать» играет узел из редактора', async ({ page }) => {
        await page.click('#btn-player');

        await page.waitForFunction(
            () => window.PlayerState && window.PlayerState.graphActive === true,
            { timeout: 10000 }
        );

        const g = await page.evaluate(() => ({
            count: (window.PlayerState.gNodes || []).length,
            name: window.PlayerState.gNodes && window.PlayerState.gNodes[0] && window.PlayerState.gNodes[0].name
        }));
        expect(g.count).toBe(1);
        expect(g.name).toBe('Узел редактора');

        await page.waitForFunction(
            () => {
                const stim = document.getElementById('stim');
                return stim && stim.querySelector('svg');
            },
            { timeout: 15000 }
        );

        await page.click('#btn-player-stop');
        await waitPlayerReady(page);
    });
});

// Владелец (30.12.2026): в «Тесте в плеере» показ «сильно тормозил». Тест-режим шёл
// тем же путём, что и пациент: мастер калибровки (для фиктивного __test__ калибровки
// нет) и камера. После прохождения мастера калибровка сохранялась под fp|__test__,
// и следующие запуски тест-плеера поднимали камеру — цикл tinyFaceDetector на CPU
// (каждые 200 мс) занимал поток, показ рвался по «лицо потеряно». Теперь ?test=1
// мастер и камеру не запускает, а «Выйти» возвращает в редактор.
test.describe('User — «Тест в плеере»: без калибровки и камеры', () => {
    test('мастер калибровки не открывается, камера не включается', async ({ page }) => {
        await page.addInitScript(() => {
            localStorage.setItem(
                'vissort_test_scenario',
                JSON.stringify({
                    name: 'Из редактора',
                    graph: {
                        nodes: [
                            {
                                id: 'n1',
                                nodeType: 'STIMULUS',
                                x: 100,
                                y: 100,
                                width: 240,
                                height: 120,
                                name: 'Узел редактора',
                                stimAcuity: 0.5,
                                stimDistance: 1,
                                stimPPI: 96,
                                duration: 1000,
                                response: 0,
                                delay2: 500,
                                seriesCount: 1,
                                seriesSize: 1,
                                seriesThreshold: 1,
                                isStart: true,
                                isActive: true
                            }
                        ],
                        connections: [],
                        books: {}
                    },
                    trainingType: 'single',
                    ppi: 96
                })
            );
            localStorage.setItem('vissort_cam_preview', '0');
            // Калибровка есть для устройства (ключ без __test__): старый код считал
            // тестового пользователя некалиброванным и открывал мастер калибровки.
            localStorage.setItem(
                'vissort_device_calib',
                JSON.stringify({ 'test-fp': { ppi: 96, focalLengthPx: 700 } })
            );
            sessionStorage.setItem('vissort_fp', 'test-fp');
        });
        await page.goto('/user.html?test=1');
        await waitPlayerReady(page);
        await page.waitForTimeout(2000); // достаточно, чтобы мастер успел появиться

        expect(await page.locator('#vissort-onboarding').count()).toBe(0);
        expect(await page.evaluate(() => !!(window.PlayerState && window.PlayerState.camActive))).toBeFalsy();
        // Без калибровки размеры стимула берутся из PPI калибровки экрана редактора
        expect(await page.evaluate(() => window.PlayerState.screenPPI)).toBe(96);
        await expect(page.locator('#btn-logout')).toHaveText('В редактор');
    });
});

// Владелец (30.12.2026): «включена адаптивная острота зрения — размер стимула не
// меняется при изменении дистанции». «Живой стимул» (ЖС) играет ядро
// (vissort-core.playDynamicStimulus), и база размера там считалась по
// stimAcuity/stimDistance узла: измеренная камера дистанция (curDistanceM, как
// effectiveDistance у статики) и адаптивная острота узла (gNodeAcuityCurrent)
// не учитывались — размер замирал. Теперь база — как у статики.
test.describe('User — «Тест в плеере»: ЖС, размер по измеренной дистанции', () => {
    test('размер ЖС-стимула считается по дистанции камеры', async ({ page }) => {
        test.setTimeout(60000);
        await page.addInitScript(() => {
            localStorage.setItem(
                'vissort_test_scenario',
                JSON.stringify({
                    name: 'ЖС и дистанция',
                    graph: {
                        nodes: [
                            {
                                id: 'n1',
                                nodeType: 'STIMULUS',
                                x: 100,
                                y: 100,
                                width: 240,
                                height: 120,
                                name: 'ЖС узел',
                                stimType: 'LETTER_E',
                                stimDirection: 'вверх',
                                stimAcuity: 0.5,
                                stimDistance: 1,
                                stimPPI: 96,
                                stimR: 255,
                                stimG: 255,
                                stimB: 255,
                                bgR: 0,
                                bgG: 0,
                                bgB: 0,
                                duration: 6000,
                                seriesCount: 1,
                                seriesSize: 1,
                                seriesThreshold: 1,
                                showFieldBorder: true,
                                isStart: true,
                                isActive: true,
                                params: {
                                    stimulusDynamic: {
                                        active: true,
                                        frames: [
                                            {
                                                lifecycle: {
                                                    delay1: 0,
                                                    duration: 5,
                                                    responseTime: 0,
                                                    delay2: 0
                                                },
                                                stim: {
                                                    startD: 0,
                                                    endD: 0,
                                                    startBright: 100,
                                                    endBright: 100,
                                                    startSize: 100,
                                                    endSize: 100
                                                },
                                                bg: {
                                                    startD: 0,
                                                    endD: 0,
                                                    startBright: 0,
                                                    endBright: 0
                                                }
                                            }
                                        ]
                                    }
                                }
                            }
                        ],
                        connections: [],
                        books: {}
                    },
                    trainingType: 'single',
                    ppi: 96
                })
            );
            localStorage.setItem('vissort_cam_preview', '0');
            localStorage.setItem(
                'vissort_device_calib',
                JSON.stringify({ 'test-fp': { ppi: 96, focalLengthPx: 700 } })
            );
            sessionStorage.setItem('vissort_fp', 'test-fp');
        });
        await page.goto('/user.html?test=1');
        await waitPlayerReady(page);
        const expected = await page.evaluate(() => {
            // «Камера» насчитала 2 м — размер считается по ней, а не по 1 м узла
            window.PlayerState.curDistanceM = 2;
            return {
                declared1m: window.VissortCore.acuityToSizePx(0.5, 1, 96),
                measured2m: window.VissortCore.acuityToSizePx(0.5, 2, 96)
            };
        });
        expect(expected.declared1m, 'размеры на 1 м и 2 м различаются').not.toBe(expected.measured2m);

        await page.click('#btn-player');
        await page.waitForFunction(() => !!document.querySelector('#stim svg'), null, { timeout: 15000 });
        const width = await page.evaluate(() => {
            const s = document.querySelector('#stim svg');
            return s ? Math.round(s.getBoundingClientRect().width) : 0;
        });
        expect(width, 'размер ЖС по измеренной дистанции 2 м').toBe(expected.measured2m);

        await page.click('#btn-player-stop');
        await waitPlayerReady(page);
    });
});
