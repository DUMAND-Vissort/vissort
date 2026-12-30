import { test, expect } from '@playwright/test';

// Проигрывание СЦЕНАРИЯ из инспектора (admin.html, кнопка ▶ #btn-player).
//
// Важно: ▶ в админке запускает AppPlayer (app-player.js) — см. app.js:860
// (`startPlayer()` → `window.AppPlayer.startPlayer()`). Превью-плеер
// (app-player-preview.js с очередью playQueue и «Проигрывание узлов завершено.»)
// удалён 23.12.2026 как мёртвый код: с v11 ▶ идёт через AppPlayer.
// С 23.12.2026 AppPlayer — тонкий хост над player-engine.js: клиническая логика
// (показ, серия, исход, ветвление, остановка) в движке, в app-player.js остались
// оверлей, стрелки, клавиатура, мерцание/дефокус, «Выйти в редактор» и кнопки
// оверлея ⏸/⏹ (#btn-pause-player / #btn-stop-player — они поверх оверлея,
// кнопки шапки из ▶ недоступны).
// Поведение этого пути, которое здесь и проверяется:
//   • старт — первый узел с isStart && isActive, дальше по связям (без outcome);
//   • статический узел: показ `node.duration` СЕКУНД, ожидание ответа
//     (стрелки #my-response-arrows или клавиатура) либо таймаут → следующий узел;
//   • ЖС-узел: кадр через player-engine.js + vissort-stimulus.js (`seriesSize`
//     повторов), цвета — по шкале D (PHYSIO_SCALE / colorTable), фон — шаг bg.startD;
//   • конец графа: «Граф завершён» (консоль), оверлей #stim-display остаётся открытым,
//     выход из плеера — кнопка «✕ Выйти в редактор» (#btn-exit-player);
//   • «Выйти в редактор» останавливает сценарий (engine.stop()): раньше (v10) кадр
//     и таймеры доигрывали в скрытый оверлей, а `onFrameEnd` шёл дальше по графу —
//     это закрыто переходом на движок;
//   • ⏸ ставит движок на паузу (стимул скрыт, таймер шага стоит), повторное нажатие
//     возвращает тот же кадр (движок сам перерисовывает его на resume()), ⏹ — стоп.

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
            return route.fulfill({
                status: 200,
                contentType: 'application/json',
                body: JSON.stringify(fakeUser)
            });
        }
        if (url.includes('/token') || url.includes('/session')) {
            return route.fulfill({
                status: 200,
                contentType: 'application/json',
                body: JSON.stringify(fakeSession)
            });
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

async function openAdmin(page) {
    await mockAdminLogin(page);
    await page.goto('/admin.html');
    await page.waitForSelector('#main-layout', { state: 'visible', timeout: 20000 });
}

// Записывает значения в поля инспектора (как пользователь: input + change)
async function setFields(page, values) {
    await page.evaluate((vals) => {
        Object.keys(vals).forEach((id) => {
            const el = document.getElementById(id);
            if (!el) throw new Error('нет поля ' + id);
            el.value = String(vals[id]);
            el.dispatchEvent(new window.Event('input', { bubbles: true }));
            el.dispatchEvent(new window.Event('change', { bubbles: true }));
        });
    }, values);
}

// Добавляет узел «Стимул» кнопкой редактора и ждёт, пока откроется его инспектор
async function addStimNode(page) {
    const before = await page.evaluate(() => window.AppState.nodes.length);
    await page.click('#btn-add-stim');
    await page.waitForSelector('#inp-contrast', { state: 'visible', timeout: 10000 });
    await page.waitForFunction((n) => window.AppState.nodes.length === n, before + 1);
}

// Кадр ЖС: 1 с, цвет D 0 → 2 на фоне шага 1.0 D, яркость 100 %
const LIVE_FRAME_1S = {
    'dyn-delay1': 0,
    'dyn-duration': 1,
    'dyn-response': 0,
    'dyn-delay2': 0,
    'dyn-stim-start': 0,
    'dyn-stim-end': 2,
    'dyn-stim-bright-start': 100,
    'dyn-stim-bright-end': 100,
    'dyn-bg-start': 1,
    'dyn-bg-end': 1,
    'dyn-bg-bright-start': 100,
    'dyn-bg-bright-end': 100
};

// Сценарий из двух узлов: A — статический стимул (белая Е на фоне узла), B — «Живой
// стимул». A — старт, между ними обычная связь (как её пишет редактор).
async function buildScenario(page, { staticDurationMs = 400 } = {}) {
    await addStimNode(page); // узел A: по умолчанию белая Е (255,255,255) на фоне (11,11,13)
    await addStimNode(page); // узел B: его инспектор открыт сейчас
    await page.check('#dyn-enabled');
    await setFields(page, LIVE_FRAME_1S);
    await page.click('#inp-apply');
    await page.waitForTimeout(300);

    return page.evaluate(
        ({ staticDurationMs }) => {
            const st = window.AppState;
            const [a, b] = st.nodes;
            // `duration` узлов редактора — в миллисекундах (инспектор «Показ 1 с» → 1000);
            // AppPlayer переводит их в durationMs движка (`showWindowMs`).
            // seriesCount: 1 — ▶ играет все серии «Серий всего» подряд (как плеер
            // пациента), а здесь проверяется переход на следующий узел.
            Object.assign(a, {
                duration: staticDurationMs,
                seriesSize: 1,
                seriesCount: 1,
                isStart: true,
                isActive: true
            });
            Object.assign(b, {
                duration: 400,
                seriesSize: 1,
                seriesCount: 1,
                isStart: false,
                isActive: true
            });
            st.connections.push({ id: 'test-conn-1-2', fromId: a.id, toId: b.id, isLoop: false });
            return {
                ids: [a.id, b.id],
                aBg: { r: a.bgR, g: a.bgG, b: a.bgB },
                bLive: b.params?.stimulusDynamic?.active === true,
                bFrames: (b.params?.stimulusDynamic?.frames || []).length,
                bDuration: b.params?.stimulusDynamic?.frames?.[0]?.lifecycle?.duration
            };
        },
        { staticDurationMs }
    );
}

// Слежение за экраном плеера: #stim — SVG стимула, #stim-display — фон оверлея
const startSampling = (page) =>
    page.evaluate(() => {
        window.__samples = [];
        window.__sampler = setInterval(() => {
            const sd = document.getElementById('stim-display');
            const p = document.querySelector('#stim svg path');
            window.__samples.push({
                t: Math.round(performance.now()),
                fill: p ? (p.getAttribute('fill') || '').replace(/\s/g, '') : '',
                bg: (sd?.style.backgroundColor || '').replace(/\s/g, '')
            });
        }, 40);
    });

const readSamples = (page) =>
    page.evaluate(() => {
        clearInterval(window.__sampler);
        return window.__samples;
    });

const waitStaticFrame = (page) =>
    page.waitForFunction(
        () => {
            const p = document.querySelector('#stim svg path');
            return !!p && (p.getAttribute('fill') || '').replace(/\s/g, '') === 'rgb(255,255,255)';
        },
        null,
        { timeout: 15000 }
    );

// ЖС-кадр: цвет уже не белый (статический узел так не рисует)
const waitLiveFrame = (page) =>
    page.waitForFunction(
        () => {
            const p = document.querySelector('#stim svg path');
            const fill = p ? (p.getAttribute('fill') || '').replace(/\s/g, '') : '';
            return !!p && fill !== '' && fill !== 'rgb(255,255,255)';
        },
        null,
        { timeout: 15000 }
    );

const waitStimulusGone = (page) =>
    page.waitForFunction(() => !document.querySelector('#stim svg'), null, { timeout: 15000 });

const rgbStr = (c) => `rgb(${c.r},${c.g},${c.b})`;

// Отрезки «стимул на экране / скрыт» по выборке startSampling:
// [{ on, ms, at }] — at — начало отрезка от первой выборки, ms — длительность.
// Стимул на экране = в #stim есть svg path (fill не пустой).
// Длительности считаются по меткам времени выборок (performance.now), а не по
// номинальному шагу 40 мс: под нагрузкой (CI) setInterval дрейфует, и «сетка 40 мс»
// занижала слоты — «Показ 0.4 с» мерился как 0.28 с, пауза 1.3 с как 0.84 с (флейк).
function segments(samples) {
    const out = [];
    if (!samples.length) return out;
    const t0 = samples[0].t;
    samples.forEach((s, i) => {
        const on = s.fill !== '';
        const last = out[out.length - 1];
        const next = samples[i + 1];
        // выборка «держит» отрезок до следующей; последняя — с шагом предыдущей
        const dt = next ? next.t - s.t : i > 0 ? s.t - samples[i - 1].t : 0;
        if (last && last.on === on) last.ms += dt;
        else out.push({ on, ms: dt, at: s.t - t0 });
    });
    return out;
}

// Один узел «Стимул» с заданными таймингами кадра — старт сценария.
async function singleNodeScenario(page, { dynOn, fields }) {
    await addStimNode(page);
    if (dynOn) await page.check('#dyn-enabled');
    await setFields(page, fields);
    await page.click('#inp-apply');
    await page.waitForTimeout(300);
    await page.evaluate(() => {
        const st = window.AppState;
        Object.assign(st.nodes[0], { seriesSize: 3, seriesCount: 1, isStart: true, isActive: true });
    });
}

test.describe('Сценарий в инспекторе: проигрывание ▶ (admin.html)', () => {
    test('статика → таймаут → ЖС → конец графа', async ({ page }) => {
        await openAdmin(page);
        const table = await page.evaluate(() => window.VissortCore.colorTable);

        const scenario = await buildScenario(page);
        expect(scenario.bLive).toBe(true);
        expect(scenario.bFrames).toBe(1);
        expect(scenario.bDuration).toBe(1);

        // исключения ловим только на самом проигрывании: при загрузке страницы
        // есть посторонний SyntaxError от чужого скрипта, к плееру он не относится
        const pageErrors = [];
        page.on('pageerror', (e) => pageErrors.push(String(e)));

        await startSampling(page);
        await page.click('#btn-player');

        // узел A (статический), затем узел B (ЖС по связи), затем конец графа
        await waitStaticFrame(page);
        await waitLiveFrame(page);
        await waitStimulusGone(page);
        await page.waitForTimeout(200); // добираем «хвост» выборки после скрытия
        const samples = await readSamples(page);

        // 1. Узел A: белая Е на фоне самого узла (11,11,13)
        const staticIdx = samples.findIndex((s) => s.fill === 'rgb(255,255,255)');
        expect(staticIdx, 'статический узел A показан').toBeGreaterThanOrEqual(0);
        expect(samples[staticIdx].bg).toBe(rgbStr(scenario.aBg));

        // 2. Узел B: цвета идут по шкале D (0 → 2), фон — шаг 1.0 D шкалы
        const live = samples.slice(staticIdx + 1).filter((s) => s.fill && s.fill !== 'rgb(255,255,255)');
        expect(live.length, 'ЖС-узел B показан после A').toBeGreaterThan(0);
        expect(live.every((s) => s.bg === rgbStr(table[10]))).toBe(true);
        const colors = new Set(live.map((s) => s.fill));
        expect(colors.size, 'цвет стимула плавно идёт по шкале D').toBeGreaterThanOrEqual(3);
        expect(live[0].fill).not.toBe(rgbStr(table[20])); // старт — не конечный цвет кадра

        // 3. После конца графа экран больше не перерисовывается
        const tail = samples.slice(-3);
        expect(tail.every((s) => s.fill === '')).toBe(true);

        // 4. Плеер AppPlayer: оверлей и его кнопки на месте
        const ui = await page.evaluate(() => ({
            overlay: document.getElementById('stim-display').style.display,
            arrows: !!document.getElementById('my-response-arrows'),
            exit: !!document.getElementById('btn-exit-player')
        }));
        expect(ui.overlay).toBe('flex');
        expect(ui.arrows).toBe(true);
        expect(ui.exit).toBe(true);

        expect(pageErrors).toEqual([]);
    });

    test('ответ стрелкой на статическом узле переводит сценарий к ЖС', async ({ page }) => {
        await openAdmin(page);
        // Таймаут узла A — 8 с: если ответ не сработал, ЖС придёт только через 8 с
        await buildScenario(page, { staticDurationMs: 8000 });

        await page.click('#btn-player');
        await waitStaticFrame(page);

        const t0 = Date.now();
        await page.locator('#my-response-arrows button').first().click();
        await waitLiveFrame(page);
        const elapsed = Date.now() - t0;

        expect(elapsed, 'переход по ответу, а не по 8-секундному таймауту').toBeLessThan(4000);
    });

    test('«Выйти в редактор» скрывает оверлей и возвращает редактор', async ({ page }) => {
        await openAdmin(page);
        await buildScenario(page, { staticDurationMs: 8000 });

        await page.click('#btn-player');
        await waitStaticFrame(page);

        await page.click('#btn-exit-player');
        await page.waitForTimeout(300);

        const after = await page.evaluate(() => ({
            display: document.getElementById('stim-display').style.display,
            stim: document.getElementById('stim').innerHTML || '',
            exit: !!document.getElementById('btn-exit-player'),
            arrowsShown: document.getElementById('my-response-arrows')?.style.display,
            playDisabled: document.getElementById('btn-player').disabled,
            inspector: !!document.getElementById('inp-apply')
        }));

        expect(after.display).toBe('none');
        expect(after.stim).toBe('');
        expect(after.exit).toBe(false);
        expect(after.arrowsShown).toBe('none');
        expect(after.playDisabled).toBe(false);
        expect(after.inspector, 'инспектор редактора снова доступен').toBe(true);

        // И через секунду плеер сам не «воскресает»
        await page.waitForTimeout(1000);
        expect(await page.evaluate(() => document.getElementById('stim').innerHTML)).toBe('');
    });

    test('«Выйти в редактор» посреди ЖС останавливает кадр (v10 доигрывал его в скрытом оверлее)', async ({
        page
    }) => {
        await openAdmin(page);
        // Один узел — ЖС с переходом на 12 с. Если кадр не остановлен, он продолжит
        // перерисовывать #stim уже после выхода (так вёл себя AppPlayer v10: rAF-цикл
        // и таймеры жили дальше, а граф шёл дальше в оверлей display:none).
        await addStimNode(page);
        await page.check('#dyn-enabled');
        await setFields(page, {
            ...LIVE_FRAME_1S,
            'dyn-duration': 12,
            'dyn-response': 0,
            'dyn-delay1': 0,
            'dyn-bg-start': 1,
            'dyn-bg-end': 1
        });
        await page.click('#inp-apply');
        await page.waitForTimeout(300);
        await page.evaluate(() => {
            const st = window.AppState;
            Object.assign(st.nodes[0], {
                duration: 400,
                seriesSize: 1,
                seriesCount: 1,
                isStart: true,
                isActive: true
            });
        });

        await page.click('#btn-player');
        await waitLiveFrame(page);

        await page.click('#btn-exit-player');
        await page.waitForTimeout(100);
        expect(await page.evaluate(() => document.getElementById('stim').innerHTML || '')).toBe('');

        // Через полсекунды кадр не «воскрес» в скрытом оверлее
        await page.waitForTimeout(500);
        const after = await page.evaluate(() => ({
            html: document.getElementById('stim').innerHTML || '',
            path: !!document.querySelector('#stim svg path'),
            display: document.getElementById('stim-display').style.display,
            arrowsShown: document.getElementById('my-response-arrows')?.style.display
        }));
        expect(after.path).toBe(false);
        expect(after.html).toBe('');
        expect(after.display).toBe('none');
        expect(after.arrowsShown).toBe('none');

        // И через секунду тоже — на v10 кадр всё ещё шёл бы (12 с), а он уже 1.9 с
        await page.waitForTimeout(1000);
        expect(await page.evaluate(() => document.getElementById('stim').innerHTML || '')).toBe('');
    });

    test('⏸ ставит на паузу и возвращает тот же кадр, ⏹ закрывает плеер', async ({ page }) => {
        await openAdmin(page);
        await buildScenario(page, { staticDurationMs: 8000 });

        await page.click('#btn-player');
        await waitStaticFrame(page);

        // Кнопки управления — на оверлее: #stim-display занимает весь экран и
        // перекрывает шапку, поэтому ⏸/⏹ из шапки из ▶ недоступны.
        const controls = await page.evaluate(() => ({
            pause: !!document.getElementById('btn-pause-player'),
            stop: !!document.getElementById('btn-stop-player'),
            running: window.AppState.playerRunning,
            isPaused: window.AppState.isPaused
        }));
        expect(controls).toEqual({ pause: true, stop: true, running: true, isPaused: false });

        await page.click('#btn-pause-player');
        await page.waitForFunction(() => window.AppPlayer.isPaused(), null, { timeout: 5000 });
        const paused = await page.evaluate(() => ({
            phase: window.AppPlayer.getState().phase,
            stim: document.getElementById('stim').innerHTML || '',
            isPaused: window.AppState.isPaused
        }));
        expect(paused.phase).toBe('paused');
        expect(paused.stim, 'на паузе стимул скрыт').toBe('');
        expect(paused.isPaused).toBe(true);

        // Пауза держит таймер шага: время идёт, а шаг не завершается и не рисуется
        await page.waitForTimeout(1200);
        expect(await page.evaluate(() => document.getElementById('stim').innerHTML || '')).toBe('');

        await page.click('#btn-pause-player'); // «▶ Продолжить»
        await waitStaticFrame(page); // движок сам вернул тот же вид стимула
        expect(await page.evaluate(() => window.AppPlayer.getState().phase)).toBe('show');
        expect(await page.evaluate(() => document.getElementById('btn-pause-player').textContent)).toContain(
            'Пауза'
        );

        await page.click('#btn-stop-player');
        await page.waitForTimeout(200);
        const after = await page.evaluate(() => ({
            overlay: document.getElementById('stim-display').style.display,
            stim: document.getElementById('stim').innerHTML || '',
            controls: !!document.getElementById('my-player-controls'),
            playDisabled: document.getElementById('btn-player').disabled,
            running: window.AppState.playerRunning,
            isPaused: window.AppState.isPaused
        }));
        expect(after.overlay).toBe('none');
        expect(after.stim).toBe('');
        expect(after.controls).toBe(false);
        expect(after.playDisabled).toBe(false);
        expect(after.running).toBe(false);
        expect(after.isPaused).toBe(false);
    });

    // Пауза по морганию: app-blink-camera.js зовёт pauseTraining() при закрытых
    // глазах дольше BLINK_AUTOPAUSE_MS. Камеры в тесте нет, поэтому зовём ту же
    // глобальную обёртку app.js напрямую — проверяем проводку на движок и модалку.
    test('пауза по морганию: модалка #pause-modal, «Продолжить» и «Выход»', async ({ page }) => {
        await openAdmin(page);
        await buildScenario(page, { staticDurationMs: 8000 });

        await page.click('#btn-player');
        await waitStaticFrame(page);

        await page.evaluate(() => window.pauseTraining());
        await page.waitForFunction(() => window.AppPlayer.isPaused(), null, { timeout: 5000 });
        const modal = await page.evaluate(() => ({
            phase: window.AppPlayer.getState().phase,
            modal: document.getElementById('pause-modal').style.display,
            stim: document.getElementById('stim').innerHTML || ''
        }));
        expect(modal.phase).toBe('paused');
        expect(modal.modal).toBe('flex');
        expect(modal.stim).toBe('');

        await page.click('#pause-continue');
        await waitStaticFrame(page); // тот же кадр вернулся
        expect(await page.evaluate(() => document.getElementById('pause-modal').style.display)).toBe('none');
        expect(await page.evaluate(() => window.AppPlayer.getState().phase)).toBe('show');

        await page.evaluate(() => window.pauseTraining());
        await page.waitForFunction(() => window.AppPlayer.isPaused(), null, { timeout: 5000 });
        await page.click('#pause-exit');
        await page.waitForTimeout(200);
        const exited = await page.evaluate(() => ({
            modal: document.getElementById('pause-modal').style.display,
            overlay: document.getElementById('stim-display').style.display,
            running: window.AppPlayer.isRunning()
        }));
        expect(exited.modal).toBe('none');
        expect(exited.overlay).toBe('none');
        expect(exited.running).toBe(false);
    });

    // Слоты шага у статики те же, что у кадра ЖС: «Задержка 1» — пустой экран,
    // «Показ» — стимул на экране, «Ожидание ответа» — снова пусто, «Задержка 2» —
    // пауза между шагами (player-engine.js → PHASE / playStaticStep).
    test('тайминги кадра работают без «Динамики»: пустая «Задержка 1» → «Показ» → пусто', async ({
        page
    }) => {
        await openAdmin(page);
        // «Динамика» снята: тайминги — 0.6 / 0.4 / 0.2 / 0.5 с
        await singleNodeScenario(page, {
            dynOn: false,
            fields: { 'dyn-delay1': 0.6, 'dyn-duration': 0.4, 'dyn-response': 0.2, 'dyn-delay2': 0.5 }
        });

        await startSampling(page);
        await page.click('#btn-player');
        await page.waitForTimeout(2900);
        const segs = segments(await readSamples(page));
        const firstOn = segs.find((s) => s.on);
        const gap = firstOn ? segs[segs.indexOf(firstOn) + 1] : null;

        expect(firstOn, 'стимул показан').toBeTruthy();
        // «Задержка 1» 0.6 с — экран пустой (раньше здесь стоял стартовый вид)
        expect(firstOn.at, 'перед «Показом» пустая «Задержка 1»').toBeGreaterThanOrEqual(480);
        // 0.6 с задержки + задержка клика/старта плеера (в CI она больше) — верхняя граница с запасом
        expect(firstOn.at).toBeLessThanOrEqual(1300);
        // «Показ» 0.4 с — на экране только он (раньше + «Ожидание ответа»)
        expect(firstOn.ms, '«Показ» из инспектора').toBeGreaterThanOrEqual(280);
        expect(firstOn.ms).toBeLessThanOrEqual(620);
        // «Ожидание ответа» 0.2 + «Задержка 2» 0.5 + «Задержка 1» 0.6 = 1.3 с
        expect(gap.on, 'после «Показа» стимул скрыт').toBe(false);
        expect(gap.ms, '«Ожидание ответа» + «Задержка 2» + «Задержка 1»').toBeGreaterThanOrEqual(1000);
        expect(gap.ms).toBeLessThanOrEqual(1700);
        // и следующий шаг серии снова показывает стимул (после своей «Задержки 1»)
        expect(segs[segs.indexOf(gap) + 1]?.on, 'второй шаг серии').toBe(true);
    });

    // Окно таймингов плеера (#my-player-info): «Задержка 1 / Показ / Ожидание ответа /
    // Задержка 2» в реальном времени — активный слот подсвечен и показывает остаток.
    // Слоты и остаток берутся из движка (getState().timing), поэтому окно идёт вровень
    // с тем, что играется, а не по отдельному таймеру.
    test('окно таймингов в плеере идёт по слотам шага в реальном времени', async ({ page }) => {
        await openAdmin(page);
        // «Динамика» снята: тайминги — 0.6 / 0.4 / 0.3 / 0.5 с, серия из 3 шагов
        await singleNodeScenario(page, {
            dynOn: false,
            fields: { 'dyn-delay1': 0.6, 'dyn-duration': 0.4, 'dyn-response': 0.3, 'dyn-delay2': 0.5 }
        });

        await page.evaluate(() => {
            window.__info = [];
            window.__infoTimer = setInterval(() => {
                const box = document.getElementById('my-player-info');
                if (!box) return;
                const head = box.firstElementChild ? box.firstElementChild.textContent : '';
                const on = Array.from(box.children).find((d) => d.textContent.startsWith('▶'));
                const m = on ? on.textContent.match(/▶\s+(.+?):\s+[\d.]+\s+с\s+→\s+([\d.]+)/) : null;
                window.__info.push({ head, slot: m ? m[1] : '', rem: m ? parseFloat(m[2]) : null });
            }, 50);
        });
        await page.click('#btn-player');
        await page.waitForTimeout(2500);
        const info = await page.evaluate(() => {
            clearInterval(window.__infoTimer);
            return window.__info;
        });

        // порядок слотов: Задержка 1 → Показ → Ожидание ответа → Задержка 2 → 2-й шаг
        const seq = [];
        info.forEach((s) => {
            if (s.slot && seq[seq.length - 1] !== s.slot) seq.push(s.slot);
        });
        expect(seq.slice(0, 5)).toEqual([
            'Задержка 1',
            'Показ',
            'Ожидание ответа',
            'Задержка 2',
            'Задержка 1'
        ]);

        // счётчик шагов идёт с начала «Задержки 1»: всю «Задержку 2» окно ещё
        // показывает сыгранный шаг, а следующий номер появляется со сменой слота
        const iGap = info.findIndex((s) => s.slot === 'Задержка 2');
        expect(info[iGap].head, 'в «Задержке 2» счётчик на сыгранном шаге').toContain('Шаг 1/');
        const iNext = info.findIndex((s, i) => i > iGap && s.slot === 'Задержка 1');
        expect(info[iNext].head, 'номер шага сменился в начале «Задержки 1»').toContain('Шаг 2/');

        // остаток в «Задержке 1» убывает от 0.6 с к нулю (шаг выборки 50 мс → 0.1 с)
        const firstRun = [];
        for (const s of info) {
            if (s.slot === 'Задержка 1' && s.rem != null) firstRun.push(s.rem);
            else if (firstRun.length) break;
        }
        expect(firstRun.length, '«Задержка 1» попала в выборку').toBeGreaterThanOrEqual(4);
        for (let i = 1; i < firstRun.length; i++) {
            expect(firstRun[i], 'остаток не растёт').toBeLessThanOrEqual(firstRun[i - 1]);
        }
        expect(firstRun[0], 'старт «Задержки 1» — 0.6 с').toBeGreaterThan(0.2);
        expect(firstRun[0]).toBeLessThanOrEqual(0.6);
        expect(firstRun[firstRun.length - 1], 'к концу слота остаток меньше').toBeLessThan(0.3);

        // полные длительности слотов — те же, что заданы в инспекторе
        const boxText = await page.evaluate(() => document.getElementById('my-player-info').textContent);
        expect(boxText).toContain('Задержка 1: 0.6 с');
        expect(boxText).toContain('Показ: 0.4 с');
        expect(boxText).toContain('Ожидание ответа: 0.3 с');
        expect(boxText).toContain('Задержка 2: 0.5 с');

        // выход в редактор убирает окно
        await page.click('#btn-exit-player');
        expect(await page.evaluate(() => !!document.getElementById('my-player-info'))).toBe(false);
    });

    // Окно счётчика серий (#my-series-info): «Серия N/M» узла, раскладка серии
    // (✓ верно, ✗ ошибка, — без ответа, · ещё не сыграно), порог зачёта
    // («Критерий правильности») и счёт «Правильных: k из N». ▶ играет все серии
    // «Серий всего» подряд — как плеер пациента; номер серии и сброс её счётчиков
    // меняются в начале первого шага серии, поэтому всю «Задержку 2» после её
    // последнего шага окно ещё показывает итог сыгранной серии.
    test('окно счётчика серий: «Серия N/M», ✓/✗ по шагам, порог и сброс на новой серии', async ({ page }) => {
        await openAdmin(page);
        // «Динамика» снята: тайминги шага — 0.2 / 0.8 / 0 / 0.2 с (их даёт кадр ЖС)
        await singleNodeScenario(page, {
            dynOn: false,
            fields: { 'dyn-delay1': 0.2, 'dyn-duration': 0.8, 'dyn-response': 0, 'dyn-delay2': 0.2 }
        });
        // 2 серии по 2 шага, порог 1, направление всегда «вверх»:
        // ответ «вверх» — ✓, «вниз» — ✗.
        await page.evaluate(() => {
            Object.assign(window.AppState.nodes[0], {
                seriesSize: 2,
                seriesCount: 2,
                seriesThreshold: 1,
                directionMode: 'fixed',
                stimDirectionFixed: 'вверх'
            });
        });

        const seriesText = () =>
            page.evaluate(() => document.getElementById('my-series-info')?.textContent || '');
        const waitSeries = (src) =>
            page.waitForFunction(
                (re) => new RegExp(re).test(document.getElementById('my-series-info')?.textContent || ''),
                src,
                { timeout: 8000 }
            );
        // «Показ» активен — ответ принимается (видно по окну таймингов плеера)
        const waitShow = () =>
            page.waitForFunction(
                () => /▶ Показ/.test(document.getElementById('my-player-info')?.textContent || ''),
                null,
                { timeout: 8000 }
            );

        await page.click('#btn-player');

        // серия 1, шаг 1 — верный ответ
        await waitShow();
        await page.keyboard.press('ArrowUp');
        await waitSeries('Правильных: 1');
        let box = await seriesText();
        expect(box, 'номер серии').toContain('Серия 1/2');
        expect(box, 'порог зачёта из инспектора').toContain('критерий 1');
        expect(box, 'раскладка: ✓ и ещё не сыгранный шаг').toContain('✓ ·');

        // серия 1, шаг 2 — ошибка: серия сыграна (✓ + ✗), зачёт по порогу 1
        await waitShow();
        await page.keyboard.press('ArrowDown');
        await waitSeries('Ошибок: 1');
        box = await seriesText();
        expect(box, 'итог сыгранной серии').toContain('✓ ✗');
        expect(box, 'зачёт серии по порогу').toContain('Правильных: 1 из 1 ✓');
        expect(box).toContain('Ошибок: 1 · без ответа: 0');

        // серия 2: номер и счётчики серии — с начала её первого шага
        await waitSeries('Серия 2/2');
        box = await seriesText();
        expect(box, 'счётчики серии сброшены').toContain('Правильных: 0 из 1');
        expect(box, 'раскладка новой серии пустая').toContain('· ·');

        // выход в редактор убирает окно
        await page.click('#btn-exit-player');
        expect(await page.evaluate(() => !!document.getElementById('my-series-info'))).toBe(false);
    });

    // «Задержка 1» кадра ЖС — пустой экран перед КАЖДЫМ шагом (раньше держала
    // стартовый вид), один раз на шаг: после «Показа» идёт только «Задержка 2»,
    // а перед следующим показом — своя «Задержка 1» (без двойной паузы).
    test('«Задержка 1» с «Динамикой» — пустой экран перед КАЖДЫМ шагом, один раз', async ({ page }) => {
        await openAdmin(page);
        await singleNodeScenario(page, {
            dynOn: true,
            fields: {
                ...LIVE_FRAME_1S,
                'dyn-delay1': 0.5,
                'dyn-duration': 0.4,
                'dyn-response': 0,
                'dyn-delay2': 0.3
            }
        });

        await startSampling(page);
        await page.click('#btn-player');
        await page.waitForTimeout(3200);
        const segs = segments(await readSamples(page));
        const firstOn = segs.find((s) => s.on);
        const gap = firstOn ? segs[segs.indexOf(firstOn) + 1] : null;

        expect(firstOn, 'кадр ЖС показан').toBeTruthy();
        // «Задержка 1» 0.5 с — экран пустой, кадр ещё не рисуется
        expect(firstOn.at, 'перед «Показом» пустая «Задержка 1»').toBeGreaterThanOrEqual(400);
        // 0.5 с задержки + задержка клика/старта плеера (в CI она больше) — верхняя граница с запасом
        expect(firstOn.at).toBeLessThanOrEqual(1150);
        // «Показ» — переход 0.4 с
        expect(firstOn.ms, 'переход 0.4 с').toBeGreaterThanOrEqual(280);
        expect(firstOn.ms).toBeLessThanOrEqual(620);
        // «Задержка 2» 0.3 + «Задержка 1» 0.5 следующего шага = 0.8 с
        expect(gap.on, 'после перехода стимул скрыт').toBe(false);
        expect(gap.ms, '«Задержка 2» 0.3 + «Задержка 1» 0.5').toBeGreaterThanOrEqual(650);
        expect(gap.ms).toBeLessThanOrEqual(1150);
        // второй шаг серии показывает кадр после своей «Задержки 1»
        expect(segs[segs.indexOf(gap) + 1]?.on, 'второй шаг серии').toBe(true);
    });

    // Тот же корень с другой стороны: при включённой «Динамике» тайминги перехода
    // брались из кадра, а «Задержка 2 — пауза после кадра» — из узла (1 с).
    test('«Задержка 2» кадра ЖС — пауза после перехода', async ({ page }) => {
        await openAdmin(page);
        await singleNodeScenario(page, {
            dynOn: true,
            fields: {
                ...LIVE_FRAME_1S,
                'dyn-delay1': 0,
                'dyn-duration': 0.4,
                'dyn-response': 0,
                'dyn-delay2': 0.6
            }
        });

        await startSampling(page);
        await page.click('#btn-player');
        await page.waitForTimeout(1800);
        const segs = segments(await readSamples(page));
        const firstOn = segs.find((s) => s.on);
        const gap = firstOn ? segs[segs.indexOf(firstOn) + 1] : null;

        expect(firstOn, 'кадр ЖС показан').toBeTruthy();
        expect(firstOn.ms, 'переход 0.4 с').toBeGreaterThanOrEqual(250);
        expect(firstOn.ms).toBeLessThanOrEqual(650);
        expect(gap.on, 'после кадра стимул скрыт').toBe(false);
        expect(gap.ms, '«Задержка 2» 0.6 с, а не 1 с из полей узла').toBeGreaterThanOrEqual(400);
        expect(gap.ms).toBeLessThanOrEqual(850);
    });

    // «Показ» короче старой анимации узла («Динамика стимула» 1.2 с): окно показа не
    // короче анимаций узла (showWindowMs) — теперь и у ЖС-кадра тоже
    // (player-engine.js → host.frameTimingFromNode), поэтому время шага не зависит от
    // галочки «Динамика»: раньше ЖС брал только lifecycle кадра (0.4 с), а статика 1.2 с.
    test('«Показ» короче старой анимации узла — время шага одинаково с «Динамикой» и без', async ({
        page
    }) => {
        await openAdmin(page);
        const fields = {
            ...LIVE_FRAME_1S,
            'dyn-delay1': 0,
            'dyn-duration': 0.4,
            'dyn-response': 0,
            'dyn-delay2': 0.3
        };
        // Узел A — «Динамика» снята, узел B — включена; у обоих одна старая анимация узла
        for (let i = 0; i < 2; i++) {
            await addStimNode(page);
            await page.check('#dyn-enabled');
            await setFields(page, fields);
            await page.click('#inp-apply');
            await page.waitForTimeout(300);
        }
        await page.evaluate(() => {
            const st = window.AppState;
            const [a, b] = st.nodes;
            const anim = { singleStimDynamicEnabled: true, singleStimDuration: 1200 };
            Object.assign(a, anim, {
                seriesSize: 2,
                seriesCount: 1,
                isStart: true,
                isActive: true
            });
            Object.assign(b, anim, {
                seriesSize: 2,
                seriesCount: 1,
                isStart: false,
                isActive: true
            });
            a.params.stimulusDynamic.active = false; // «Динамика» снята (как галочкой в инспекторе)
            st.connections.push({ id: 'test-conn-a-b', fromId: a.id, toId: b.id, isLoop: false });
        });

        await startSampling(page);
        await page.click('#btn-player');
        // A: 1.2 + 0.3 + 1.2 с, затем сразу B: 1.2 + 0.3 + 1.2 с (стык серий — без паузы,
        // поэтому 2-й шаг A и 1-й шаг B слились в один отрезок; сравниваем 1-е шаги).
        await page.waitForTimeout(5800);
        const ons = segments(await readSamples(page)).filter((s) => s.on);

        expect(ons.length, 'по два шага на узел').toBeGreaterThanOrEqual(3);
        // окно шага = max(«Показ» 0.4 с, анимация узла 1.2 с) = 1.2 с в обоих режимах
        expect(ons[0].ms, 'узел A без «Динамики»: max(«Показ», анимация узла)').toBeGreaterThanOrEqual(1000);
        expect(ons[0].ms).toBeLessThanOrEqual(1500);
        expect(
            ons[2].ms,
            'узел B с «Динамикой»: max(«Показ», анимация узла), а не 0.4 с кадра'
        ).toBeGreaterThanOrEqual(1000);
        expect(ons[2].ms).toBeLessThanOrEqual(1500);
        expect(Math.abs(ons[2].ms - ons[0].ms), 'время шага не зависит от «Динамики»').toBeLessThanOrEqual(
            250
        );
    });

    // «Динамика» добавляет только временное изменение значений переменных (D, яркость,
    // масштаб, фон). Картинка без неё — ровно стартовый вид кадра ЖС (t = 0), которым
    // начинается переход с включённой «Динамикой», и за весь «Показ» он не меняется
    // (player-engine: viewFrame / paintStatic). Цвета самого узла на картинку не влияют.
    test('картинка без «Динамики» = стартовый вид кадра с «Динамикой» и не меняется за шаг', async ({
        page
    }) => {
        await openAdmin(page);
        const fields = {
            ...LIVE_FRAME_1S,
            'dyn-delay1': 0.6,
            'dyn-duration': 0.8,
            'dyn-response': 0,
            'dyn-delay2': 0.2,
            'dyn-stim-bright-start': 90,
            'dyn-stim-bright-end': 40,
            'dyn-stim-size-start': 100,
            'dyn-stim-size-end': 200,
            'dyn-bg-start': 0.6,
            'dyn-bg-end': 1.6,
            'dyn-bg-bright-start': 80,
            'dyn-bg-bright-end': 30
        };
        await addStimNode(page);
        await setFields(page, fields);
        await page.click('#inp-apply');
        await page.waitForTimeout(300);
        // directionMode: 'fixed' → направление всегда «вверх»: картинка шага
        // детерминирована и её можно сравнить побайтово. Цвета узла «устарели»
        // (зелёный стимул, серый фон) — картинка всё равно берётся из кадра ЖС.
        await page.evaluate(() => {
            Object.assign(window.AppState.nodes[0], {
                seriesSize: 1,
                seriesCount: 1,
                isStart: true,
                isActive: true,
                directionMode: 'fixed',
                stimDirectionFixed: 'вверх',
                stimR: 0,
                stimG: 255,
                stimB: 0,
                stimBrightness: 100,
                bgR: 9,
                bgG: 9,
                bgB: 9,
                bgBrightness: 100
            });
        });

        // Стартовый вид кадра: цвет по D стартового шага × стартовая яркость
        const exp = await page.evaluate(() => {
            const C = window.VissortCore;
            const S = window.VissortStimulus;
            const f = window.AppState.nodes[0].params.stimulusDynamic.frames[0];
            const stim = S.fillFromBg(
                Object.assign({}, C.getColorByD(f.stim.startD, 100)),
                f.stim.startBright
            );
            const bg = S.fillFromBg(Object.assign({}, C.getColorByD(f.bg.startD, 100)), f.bg.startBright);
            return {
                stim: `fill="rgb(${stim.r},${stim.g},${stim.b})"`,
                bg: `rgb(${bg.r},${bg.g},${bg.b})`
            };
        });

        // Снимок картинки: innerHTML #stim (svg + d) и фон оверлея #stim-display
        const startShots = () =>
            page.evaluate(() => {
                window.__pics = [];
                window.__picTimer = setInterval(() => {
                    window.__pics.push({
                        html: (document.getElementById('stim')?.innerHTML || '').replace(/\s+/g, ''),
                        bg: (document.getElementById('stim-display')?.style.backgroundColor || '').replace(
                            /\s+/g,
                            ''
                        )
                    });
                }, 40);
            });
        const readShots = () =>
            page.evaluate(() => {
                clearInterval(window.__picTimer);
                return window.__pics.filter((p) => p.html !== '');
            });

        // 1. «Динамика» снята: пустая «Задержка 1» 0.6 с, затем «Показ» 0.8 с — один и тот же вид
        await startShots();
        await page.click('#btn-player');
        // окно с запасом: «Задержка 1» 0.6 с, «Показ» 0.8 с — выборка должна набрать
        // достаточно кадров даже при дрейфе setInterval под нагрузкой
        await page.waitForTimeout(1500);
        const off = await readShots();
        expect(off.length, 'стимул показан').toBeGreaterThan(5);
        expect(new Set(off.map((p) => p.html)).size, 'без «Динамики» картинка не меняется за весь шаг').toBe(
            1
        );
        expect(new Set(off.map((p) => p.bg)).size).toBe(1);
        expect(off[0].html, 'картинка — стартовый кадр ЖС, а не «устаревший» зелёный узел').toContain(
            exp.stim
        );
        expect(off[0].bg, 'фон — стартовый шаг фона кадра').toBe(exp.bg);
        const offPic = off[0];

        // 2. «Динамика» включена: «Задержка 1» — пустой экран, переход начинается с того же
        //    стартового вида (t = 0), дальше значения уходят к конечным (картинка меняется).
        await page.click('#btn-exit-player');
        await page.waitForTimeout(200);
        await page.check('#dyn-enabled');
        await page.click('#inp-apply');
        await page.waitForTimeout(300);
        await page.evaluate(() => {
            Object.assign(window.AppState.nodes[0], {
                seriesSize: 1,
                seriesCount: 1,
                isStart: true,
                isActive: true,
                directionMode: 'fixed',
                stimDirectionFixed: 'вверх',
                stimR: 0,
                stimG: 255,
                stimB: 0,
                stimBrightness: 100,
                bgR: 9,
                bgG: 9,
                bgB: 9,
                bgBrightness: 100
            });
        });

        // Каждая отрисовка кадра: MutationObserver ловит и самое первое появление стимула
        // (t = 0 перехода) — 40-мс выборка этот кадр проскакивает.
        const startPaints = () =>
            page.evaluate(() => {
                window.__paints = [];
                window.__paintObs = new MutationObserver(() => {
                    const html = (document.getElementById('stim')?.innerHTML || '').replace(/\s+/g, '');
                    if (!html) return;
                    window.__paints.push({
                        html,
                        bg: (document.getElementById('stim-display')?.style.backgroundColor || '').replace(
                            /\s+/g,
                            ''
                        )
                    });
                });
                window.__paintObs.observe(document.getElementById('stim'), {
                    childList: true,
                    subtree: true
                });
            });
        const readPaints = () =>
            page.evaluate(() => {
                window.__paintObs.disconnect();
                return window.__paints;
            });

        await startPaints();
        await page.click('#btn-player');
        await page.waitForTimeout(1250);
        const on = await readPaints();
        expect(on.length).toBeGreaterThan(5);
        expect(on[0].html, 'переход начинается с того же вида, что и «Показ» без «Динамики»').toBe(
            offPic.html
        );
        expect(on[0].bg).toBe(offPic.bg);
        expect(new Set(on.map((p) => p.html)).size, 'с «Динамикой» вид меняется во времени').toBeGreaterThan(
            2
        );
    });

    // «Цифровой дефокус», «Сетка положения» и «Случайность» — свойства узла, которых
    // движок не знает: их накладывает хост (app-player.js → AppUtils, те же функции,
    // что у плеера пациента — buildDefocusFrame / pickSingleGridCell +
    // applySingleGridPosition / applyRandomStimulusPosition). Проверяем ▶ в обоих
    // режимах: «Динамика» снята и включена (у ЖС-кадра украшения обязаны
    // переживать перерисовку на каждом тике, а клетка/смещение — выбираться раз на шаг).
    test('цифровой дефокус, сетка положения и случайное положение стимула — с «Динамикой» и без', async ({
        page
    }) => {
        await openAdmin(page);
        await addStimNode(page);
        await setFields(page, LIVE_FRAME_1S);
        await page.click('#inp-apply');
        await page.waitForTimeout(300);

        // Один узел, стартовый, направление фиксированное: клетка и цвета предсказуемы.
        const prepNode = (props) =>
            page.evaluate((p) => {
                Object.assign(
                    window.AppState.nodes[0],
                    {
                        seriesSize: 1,
                        seriesCount: 1,
                        isStart: true,
                        isActive: true,
                        directionMode: 'fixed',
                        stimDirectionFixed: 'вверх'
                    },
                    p
                );
            }, props);

        const DF = {
            dfEnabled: true,
            dfPeriBg: { r: 0, g: 71, b: 171 },
            dfCenterBg: { r: 204, g: 0, b: 0 },
            dfStimColor: { r: 0, g: 0, b: 0 },
            dfPeriBlur: 0,
            dfCenterRadiusMm: 13
        };
        // Сетка 2×2, клетка (строка 1, столбец 0) — фиксированная, с линиями
        const GRID = {
            singleGridEnabled: true,
            singleGridX: 2,
            singleGridY: 2,
            singleGridRandomCell: false,
            singleGridShowLines: true,
            singleGridFixedRow: 1,
            singleGridFixedCol: 0,
            singleRandomPos: false
        };

        // Снимок отрисовки: кадр дефокуса, фон оверлея, цвет стимула, сдвиг svg, линии сетки
        const shot = () =>
            page.evaluate(() => {
                const sd = document.getElementById('stim-display');
                // Рабочее поле — #stim: клетки сетки считаются от него, а не от зоны.
                const work = document.getElementById('stim');
                const svg = document.querySelector('#stim svg');
                const p = document.querySelector('#stim svg path');
                const aw = work ? work.clientWidth : 0;
                const ah = work ? work.clientHeight : 0;
                return {
                    frame: !!document.getElementById('defocus-frame'),
                    bg: (sd?.style.backgroundColor || '').replace(/\s/g, ''),
                    fill: p ? (p.getAttribute('fill') || '').replace(/\s/g, '') : '',
                    transform: svg ? svg.style.transform : '',
                    overlay: !!document.querySelector('#stim-display .single-grid-overlay'),
                    // клетка (строка 1, столбец 0) сетки 2×2: центр клетки минус центр экрана
                    cell:
                        `translate(${(0 + 0.5) * (aw / 2) - aw / 2}px, ` +
                        `${(1 + 0.5) * (ah / 2) - ah / 2}px)`
                };
            });

        const run = async () => {
            await page.click('#btn-player');
            await page.waitForFunction(() => !!document.querySelector('#stim svg path'), null, {
                timeout: 15000
            });
            await page.waitForTimeout(120);
            const s = await shot();
            await page.click('#btn-exit-player');
            await page.waitForTimeout(150);
            return s;
        };

        // --- «Динамика» снята: дефокус + сетка ---
        await prepNode(Object.assign({}, DF, GRID));
        const offGrid = await run();
        expect(offGrid.frame, 'кадр цифрового дефокуса').toBe(true);
        expect(offGrid.bg, 'фон — периферийный цвет дефокуса').toBe('rgb(0,71,171)');
        expect(offGrid.fill, 'стимул перекрашен в dfStimColor').toBe('rgb(0,0,0)');
        expect(offGrid.overlay, 'линии сетки положения').toBe(true);
        expect(offGrid.transform, 'стимул в клетке (строка 1, столбец 0)').toBe(offGrid.cell);

        // --- «Динамика» снята: случайное положение (без дефокуса и сетки) ---
        await prepNode({ dfEnabled: false, singleGridEnabled: false, singleRandomPos: true });
        const offRandom = await run();
        expect(offRandom.frame).toBe(false);
        expect(offRandom.overlay).toBe(false);
        expect(offRandom.transform, 'случайное положение стимула').toMatch(/^translate\(/);
        expect(offRandom.bg, 'фон — фон стимула, а не периферии дефокуса').not.toBe('rgb(0,71,171)');

        // --- «Динамика» включена: тот же узел, ЖС-кадр ---
        await page.check('#dyn-enabled');
        await page.click('#inp-apply');
        await page.waitForTimeout(300);
        await prepNode(Object.assign({}, DF, GRID));

        // Каждая выборка за «Показ»: кадр дефокуса на месте, сдвиг сетки тот же
        // (клетка выбрана один раз на шаг), стимул в кадре перекрашен в dfStimColor.
        await page.evaluate(() => {
            window.__decor = [];
            window.__decorTimer = setInterval(() => {
                const sd = document.getElementById('stim-display');
                const svg = document.querySelector('#stim svg');
                const p = document.querySelector('#stim svg path');
                window.__decor.push({
                    frame: !!document.getElementById('defocus-frame'),
                    bg: (sd?.style.backgroundColor || '').replace(/\s/g, ''),
                    fill: p ? (p.getAttribute('fill') || '').replace(/\s/g, '') : '',
                    transform: svg ? svg.style.transform : ''
                });
            }, 40);
        });
        await page.click('#btn-player');
        // окно с запасом: «Задержка 1» 0.6 с + «Показ» 0.8 с — выборка не должна
        // упираться в границу кадра при дрейфе setInterval под нагрузкой
        await page.waitForTimeout(1400);
        const dyn = await page.evaluate(() => {
            clearInterval(window.__decorTimer);
            return window.__decor;
        });
        await page.click('#btn-exit-player');

        const shown = dyn.filter((s) => s.fill !== '');
        expect(shown.length, 'ЖС-кадр показан').toBeGreaterThan(5);
        expect(
            shown.every((s) => s.frame),
            'кадр дефокуса не пропадает на тиках ЖС'
        ).toBe(true);
        expect(new Set(shown.map((s) => s.bg)), 'фон кадра дефокуса постоянный').toEqual(
            new Set(['rgb(0,71,171)'])
        );
        expect(new Set(shown.map((s) => s.transform)), 'сдвиг сетки один на шаг').toEqual(
            new Set([offGrid.cell])
        );
        expect(
            new Set(shown.map((s) => s.fill)),
            'дефокус перекрашивает стимул в dfStimColor на каждом тике'
        ).toEqual(new Set(['rgb(0,0,0)']));
    });

    // «Сетка положения» и «🎲 Случайность → Случайное положение стимула» вместе:
    // клетку выбирает сетка (`pickSingleGridCell` + `applySingleGridPosition`), а
    // случайность разбрасывает стимул ВНУТРИ этой клетки (`randomCellOffset`) —
    // сдвиг от её центра, но стимул не выходит за границы клетки; сдвиг новый на
    // каждом шаге. Раньше сетка и случайность были взаимоисключающими (`else if`),
    // и в режиме сетки «Случайность» не работала (запрос владельца 23.12.2026).
    test('сетка положения + случайное положение стимула: случайность работает внутри клетки', async ({
        page
    }) => {
        await openAdmin(page);
        await addStimNode(page);
        // Кадр ЖС: «Показ» 0.3 с, «Задержка 2» 0.05 с → три шага серии укладываются
        // в ~1 с; «Динамика» снята — ЖС-кадр при этом всё равно даёт тайминги шага.
        await setFields(page, Object.assign({}, LIVE_FRAME_1S, { 'dyn-duration': 0.3, 'dyn-delay2': 0.05 }));
        await page.click('#inp-apply');
        await page.waitForTimeout(300);

        await page.evaluate(() => {
            Object.assign(window.AppState.nodes[0], {
                seriesSize: 3,
                seriesCount: 1,
                isStart: true,
                isActive: true,
                directionMode: 'fixed',
                stimDirectionFixed: 'вверх',
                dfEnabled: false,
                singleGridEnabled: true,
                singleGridX: 2,
                singleGridY: 2,
                singleGridRandomCell: false,
                singleGridShowLines: false,
                singleGridFixedRow: 1,
                singleGridFixedCol: 0,
                singleGridCells: [],
                singleRandomPos: true
            });
            // Выборка во время «Показа»: сдвиг стимула и размеры (экрана, стимула)
            window.__cellPos = [];
            window.__cellPosTimer = setInterval(() => {
                const sd = document.getElementById('stim-display');
                // Рабочее поле — #stim: клетки сетки считаются от него, а не от зоны.
                const work = document.getElementById('stim');
                const svg = document.querySelector('#stim svg');
                if (!work || !svg || !svg.style.transform) return;
                const m = /translate\((-?[\d.]+)px,\s*(-?[\d.]+)px\)/.exec(svg.style.transform);
                if (!m) return;
                const rect = svg.getBoundingClientRect();
                window.__cellPos.push({
                    x: parseFloat(m[1]),
                    y: parseFloat(m[2]),
                    w: Math.max(parseFloat(svg.getAttribute('width')) || 0, rect.width),
                    h: Math.max(parseFloat(svg.getAttribute('height')) || 0, rect.height),
                    aw: work.clientWidth,
                    ah: work.clientHeight,
                    // Поле не должно выходить за зону стимула.
                    insideZone:
                        sd &&
                        work.getBoundingClientRect().left >= sd.getBoundingClientRect().left - 1 &&
                        work.getBoundingClientRect().right <= sd.getBoundingClientRect().right + 1 &&
                        work.getBoundingClientRect().bottom <= sd.getBoundingClientRect().bottom + 1
                });
            }, 40);
        });

        await page.click('#btn-player');
        await page.waitForTimeout(1600);
        const samples = await page.evaluate(() => {
            clearInterval(window.__cellPosTimer);
            return window.__cellPos;
        });
        await page.click('#btn-exit-player');

        expect(samples.length, 'стимул показан').toBeGreaterThan(6);
        // Клетка (строка 1, столбец 0) сетки 2×2 — её центр относительно центра экрана
        const offCell = samples.every((s) => {
            const cw = s.aw / 2,
                ch = s.ah / 2;
            const cx = 0.5 * cw - s.aw / 2,
                cy = 1.5 * ch - s.ah / 2;
            return Math.abs(s.x - cx) <= (cw - s.w) / 2 + 1 && Math.abs(s.y - cy) <= (ch - s.h) / 2 + 1;
        });
        expect(offCell, 'стимул не выходит за границы своей клетки').toBe(true);
        expect(
            samples.every((s) => s.insideZone),
            'рабочее поле (и сетка вместе с ним) внутри зоны стимула'
        ).toBe(true);
        expect(
            new Set(samples.map((s) => `${s.x}|${s.y}`)).size,
            'случайный сдвиг внутри клетки новый на каждом шаге'
        ).toBeGreaterThan(1);
    });

    // Размер стимула в ▶ — по измеренной камере дистанции и адаптивной остроте узла.
    // Регрессия (владелец, 30.12.2026): «включена адаптивная острота зрения — размер
    // стимула не меняется при изменении дистанции». Движок брал stimAcuity/stimDistance
    // узла (host.metrics не задавался), поэтому измеренная дистанция не влияла на
    // размер, адаптивная острота в ▶ не работала вовсе (nodeAcuityCurrent не велась),
    // а авто-пересчёт при смене дистанции (app-blink-camera.recalcSizesForNewDistance)
    // ничего не находил: currentPlayingNodeId не выставлялся.
    test('размер стимула — по измеренной дистанции и адаптивной остроте', async ({ page }) => {
        await openAdmin(page);
        await addStimNode(page);
        await setFields(page, {
            'dyn-delay1': 0,
            'dyn-duration': 3,
            'dyn-response': 0,
            'dyn-delay2': 0,
            // значения селектов — строки вида «1.0» (String(1.0) === '1' опцию не находит)
            'inp-acuity': '0.5',
            'inp-end-acuity': '1.0',
            'inp-acuity-step': 0.1,
            'inp-distance': 3
        });
        await page.check('#inp-adaptive-acuity');
        await page.click('#inp-apply');
        await page.waitForTimeout(300);

        const cfg = await page.evaluate(() => {
            const V = window.VissortCore;
            const n = window.AppState.nodes[0];
            Object.assign(n, {
                seriesSize: 1,
                seriesThreshold: 1,
                seriesCount: 2, // 2 серии: после успешной V растёт и следующий показ меньше
                directionMode: 'fixed',
                stimDirectionFixed: 'вверх',
                isStart: true,
                isActive: true
            });
            return {
                acuity: n.stimAcuity,
                distance: n.stimDistance,
                adaptive: n.adaptiveAcuity,
                declared3m: V.acuityToSizePx(0.5, 3, 96),
                measured1m: V.acuityToSizePx(0.5, 1, 96),
                adapted1m: V.acuityToSizePx(0.6, 1, 96),
                measured2m: V.acuityToSizePx(0.6, 2, 96)
            };
        });
        expect(cfg.acuity, 'V старт из инспектора').toBe(0.5);
        expect(cfg.distance, 'дистанция узла из инспектора').toBe(3);
        expect(cfg.adaptive, 'галочка «Адаптивная острота»').toBe(true);
        expect(cfg.declared3m, 'размеры на 3 м и 1 м различаются').not.toBe(cfg.measured1m);

        // Камера редактора измеряет 1 м — размер считается по ней, а не по 3 м узла.
        await page.evaluate(() => {
            window.currentDistanceMeters = 1;
        });
        const svgWidth = () =>
            page.evaluate(() => {
                const s = document.querySelector('#stim svg');
                return s ? Math.round(s.getBoundingClientRect().width) : 0;
            });
        const waitWidth = (w) =>
            page.waitForFunction(
                (want) => {
                    const s = document.querySelector('#stim svg');
                    return !!s && Math.round(s.getBoundingClientRect().width) === want;
                },
                w,
                { timeout: 10000 }
            );

        await page.click('#btn-player');
        await waitWidth(cfg.measured1m);
        expect(await svgWidth(), 'размер по измеренной дистанции 1 м, а не по 3 м').toBe(cfg.measured1m);
        expect(
            await page.evaluate(() => window.AppState.currentPlayingNodeId),
            'текущий узел известен авто-пересчёту'
        ).toBeTruthy();

        // Верный ответ: серия зачтена → адаптивная острота 0.5 → 0.6, показ меньше.
        await page.keyboard.press('ArrowUp');
        await waitWidth(cfg.adapted1m);
        expect(await page.evaluate(() => window.AppState.nodeAcuityCurrent), 'V выросла').toBe(0.6);

        // Смена дистанции на ходу: авто-пересчёт перерисовывает стимул от адаптивной V.
        await page.evaluate(() => {
            window.currentDistanceMeters = 2;
            window.AppBlinkCamera.recalcSizesForNewDistance();
        });
        expect(
            await page.evaluate(() => +document.querySelector('#stim svg').getAttribute('width')),
            'авто-пересчёт: V 0.6 на 2 м'
        ).toBe(cfg.measured2m);

        await page.click('#btn-exit-player');
        expect(
            await page.evaluate(() => window.AppState.currentPlayingNodeId),
            'после выхода текущего узла нет'
        ).toBeNull();
    });
});
