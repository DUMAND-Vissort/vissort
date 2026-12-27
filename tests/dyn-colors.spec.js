import { test, expect } from '@playwright/test';

// Регрессия: цвет в ЖС задаётся ТОЛЬКО шкалой D ↔ λ (продольная хроматическая аберрация).
//   0.0 D → красный  ≈670 нм
//   2.0 D → сине-фиолетовый ≈423 нм
// Единый источник — VissortCore.PHYSIO_SCALE / colorTable / getColorByD (см. физику в ядре).
// Из «🎨 Цвета и яркость» при активном ЖС работает только ЯРКОСТЬ (контраст):
// «Яркость %» кадра — множитель к базовой яркости узла (100 % = как задано).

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

// Записывает значения в поля инспектора (они скрыты, пока ЖС выключен)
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

// Запускает плеер и считывает отрисованные цвета.
// Стимул появляется не мгновенно: у узла своя «Задержка 1» (по умолчанию 1000 мс),
// поэтому ждём сам стимул, а не фиксированную паузу.
async function playAndReadColors(page) {
    await page.evaluate(() => {
        window.AppState.nodes.forEach((n) => {
            n.isStart = true;
            n.isActive = true;
        });
    });
    await page.click('#btn-player');
    await page.waitForFunction(() => !!document.querySelector('#stim svg path'), null, { timeout: 15000 });

    return page.evaluate(() => {
        const sd = document.getElementById('stim-display');
        const path = document.querySelector('#stim svg path');
        return {
            bg: (sd?.style.backgroundColor || '').replace(/\s/g, ''),
            fill: (path?.getAttribute('fill') || '').replace(/\s/g, '')
        };
    });
}

const rgbStr = (c) => `rgb(${c.r},${c.g},${c.b})`;

// Запускает плеер и возвращает фактическую ширину нарисованного SVG (px)
async function playAndReadStimSize(page) {
    await page.evaluate(() => {
        window.AppState.nodes.forEach((n) => {
            n.isStart = true;
            n.isActive = true;
        });
    });
    await page.click('#btn-player');
    await page.waitForFunction(() => !!document.querySelector('#stim svg'), null, { timeout: 15000 });
    return page.evaluate(() => {
        const svg = document.querySelector('#stim svg');
        return svg ? Math.round(svg.getBoundingClientRect().width) : 0;
    });
}


test.describe('ЖС — цвета по шкале диоптрий (LCA: 0 D = 670 нм, 2 D = 423 нм)', () => {
    test.beforeEach(async ({ page }) => {
        await mockAdminLogin(page);
        await page.goto('/admin.html');
        await page.waitForSelector('#main-layout', { state: 'visible', timeout: 20000 });
        await page.click('#btn-add-stim');
        await page.waitForSelector('#inp-contrast', { state: 'visible', timeout: 10000 });
    });

    test('шкала D ↔ λ монотонна: 0.0 D = 670 нм, 2.0 D ≈ 423 нм', async ({ page }) => {
        const scale = await page.evaluate(() => window.VissortCore.PHYSIO_SCALE);

        expect(scale).toHaveLength(21);
        expect(scale[0].diopters).toBe(0);
        expect(scale[20].diopters).toBe(2);
        expect(scale[0].wavelength_nm).toBe(670);
        // LCA: синий конец ≈ 423 нм (CDR 670→400 нм = 2.4 дптр)
        expect(Math.abs(scale[20].wavelength_nm - 423)).toBeLessThanOrEqual(2);

        // длина волны падает с ростом D, шаг 0.1 дптр — монотонный
        for (let i = 1; i < scale.length; i++) {
            expect(scale[i].wavelength_nm).toBeLessThan(scale[i - 1].wavelength_nm);
        }
        // цвет 0.0 D — красный, 2.0 D — сине-фиолетовый
        const first = scale[0].rgb;
        const last = scale[20].rgb;
        expect(first.r).toBeGreaterThan(first.g + first.b);
        expect(last.b).toBeGreaterThan(last.r);
    });

    test('D = 0 рисует красный шаг шкалы (670 нм) — и на экране, и в цвете узла', async ({ page }) => {
        const table = await page.evaluate(() => window.VissortCore.colorTable);

        await setFields(page, {
            'dyn-stim-start': 0,
            'dyn-stim-end': 0,
            'dyn-stim-bright-start': 100,
            'dyn-bg-start': 1,
            'dyn-bg-end': 1,
            'dyn-bg-bright-start': 100
        });
        await page.click('#inp-apply');
        await page.waitForTimeout(300);

        // «Динамика» снята, но цвет узла всё равно выводится из стартового D:
        // второго источника цвета (пикеров) больше нет.
        const node = await activeNode(page);
        expect({ r: node.stimR, g: node.stimG, b: node.stimB }).toEqual(table[0]);

        const shown = await playAndReadColors(page);

        // Стимул — шаг 0.0 D (670 нм, ≈ rgb(181,0,0)), фон — шаг 1.0 D (≈ 506 нм)
        expect(shown.fill).toBe(rgbStr(table[0]));
        expect(shown.bg).toBe(rgbStr(table[10]));
    });

    test('D = 2 даёт сине-фиолетовый шаг (423 нм), а не прежний «чистый синий»', async ({ page }) => {
        const table = await page.evaluate(() => window.VissortCore.colorTable);

        await page.check('#dyn-enabled');
        await setFields(page, {
            'dyn-stim-start': 2,
            'dyn-stim-end': 2,
            'dyn-stim-bright-start': 100,
            'dyn-bg-start': 1,
            'dyn-bg-end': 1
        });
        await page.click('#inp-apply');
        await page.waitForTimeout(300);

        const shown = await playAndReadColors(page);

        expect(shown.fill).toBe(rgbStr(table[20]));
        // Синий канал доминирует, красный не нулевой (фиолетовый оттенок 423 нм)
        expect(table[20].b).toBeGreaterThan(table[20].r);
        expect(table[20].r).toBeGreaterThan(0);
    });

    test('«Яркость %» кадра абсолютна: 50 % = половина цвета шкалы, без скрытых множителей', async ({ page }) => {
        const table = await page.evaluate(() => window.VissortCore.colorTable);

        await page.check('#dyn-enabled');
        await setFields(page, {
            'dyn-stim-start': 0,
            'dyn-stim-end': 0,
            'dyn-stim-bright-start': 50,
            'dyn-stim-bright-end': 50,
            'dyn-bg-start': 1
        });
        await page.click('#inp-apply');
        await page.waitForTimeout(300);

        const node = await activeNode(page);
        expect(node.stimBrightness).toBe(50);

        const shown = await playAndReadColors(page);

        expect(shown.fill).toBe(
            rgbStr({
                r: Math.round(table[0].r * 0.5),
                g: Math.round(table[0].g * 0.5),
                b: Math.round(table[0].b * 0.5)
            })
        );
    });

    test('цвет узла полностью выводится из D — ручных пикеров больше нет', async ({ page }) => {
        const table = await page.evaluate(() => window.VissortCore.colorTable);

        // Блок «🎨 Цвета и яркость» удалён: единственный владелец вида — меню ЖС
        expect(await page.locator('#inp-color').count()).toBe(0);
        expect(await page.locator('#inp-bg').count()).toBe(0);

        // Даже «свой» зелёный в узле будет перезаписан цветом шкалы при «Применить»
        await page.evaluate(() => {
            const st = window.AppState;
            const n = st.nodes.find((x) => x.id === st.activeNodeId) || st.nodes[0];
            n.stimR = 0; n.stimG = 255; n.stimB = 0;
        });

        await setFields(page, { 'dyn-stim-start': 1, 'dyn-stim-end': 1, 'dyn-stim-bright-start': 100, 'dyn-bg-start': 1 });
        await page.click('#inp-apply');
        await page.waitForTimeout(300);

        const node = await activeNode(page);
        expect({ r: node.stimR, g: node.stimG, b: node.stimB }).toEqual(table[10]);

        const shown = await playAndReadColors(page);
        expect(shown.fill).toBe(rgbStr(table[10]));
    });

    test('чипы предпросмотра у полей D показывают цвет шага шкалы', async ({ page }) => {
        const table = await page.evaluate(() => window.VissortCore.colorTable);

        await page.check('#dyn-enabled');
        await setFields(page, {
            'dyn-stim-start': 1,
            'dyn-bg-start': 2
        });
        await page.waitForTimeout(300);

        const swatches = await page.evaluate(() => {
            const pick = (id) => {
                const el = document.getElementById(id);
                return el ? el.style.background.replace(/\s/g, '') : '';
            };
            return {
                stim: pick('dyn-sw-stim-start'),
                bg: pick('dyn-sw-bg-start')
            };
        });

        expect(swatches.stim).toBe(rgbStr(table[10]));
        expect(swatches.bg).toBe(rgbStr(table[20]));
    });

    test('«Динамика» управляет только конечным кадром: без неё доступны старт, тайминги, шаг и режим', async ({ page }) => {
        // Снятая «Динамика» = статичный показ стартовых значений: доступны ВСЕ поля
        // старта, тайминги кадра, шаг (D) и режим («Плавно»/«Скачками») — их задают
        // заранее. Блок «… конец» (цвет/D, масштаб, яркость стимула и фона) скрыт и
        // добавляется только при включённой «Динамике».
        const before = await page.evaluate(() => {
            const q = (id) => document.getElementById(id);
            const shown = (id) => q(id).offsetParent !== null;
            return {
                startDisabled: q('dyn-stim-start').disabled,
                sizeDisabled: q('dyn-stim-size-start').disabled,
                brightDisabled: q('dyn-stim-bright-start').disabled,
                bgDisabled: q('dyn-bg-start').disabled,
                bgBrightDisabled: q('dyn-bg-bright-start').disabled,
                delay1Disabled: q('dyn-delay1').disabled,
                durationDisabled: q('dyn-duration').disabled,
                responseDisabled: q('dyn-response').disabled,
                delay2Disabled: q('dyn-delay2').disabled,
                stepDisabled: q('dyn-step').disabled,
                modeDisabled: q('dyn-mode').disabled,
                mode: q('dyn-mode').value,
                endBlockShown: shown('dyn-end-block'),
                endStimShown: shown('dyn-stim-end'),
                endBlockDisplay: q('dyn-end-block').style.display
            };
        });
        expect(before).toEqual({
            startDisabled: false,
            sizeDisabled: false,
            brightDisabled: false,
            bgDisabled: false,
            bgBrightDisabled: false,
            delay1Disabled: false,
            durationDisabled: false,
            responseDisabled: false,
            delay2Disabled: false,
            stepDisabled: false,
            modeDisabled: false,
            mode: 'smooth',
            endBlockShown: false,
            endStimShown: false,
            endBlockDisplay: 'none'
        });

        await page.check('#dyn-enabled');
        await page.waitForTimeout(150);

        const after = await page.evaluate(() => {
            const q = (id) => document.getElementById(id);
            return {
                endBlockShown: q('dyn-end-block').offsetParent !== null,
                endDisabled: q('dyn-stim-end').disabled,
                bgEndDisabled: q('dyn-bg-end').disabled,
                sizeEndDisabled: q('dyn-stim-size-end').disabled,
                brightEndDisabled: q('dyn-stim-bright-end').disabled,
                bgBrightEndDisabled: q('dyn-bg-bright-end').disabled,
                hint: q('dyn-mode-hint').textContent
            };
        });
        expect(after).toEqual({
            endBlockShown: true,
            endDisabled: false,
            bgEndDisabled: false,
            sizeEndDisabled: false,
            brightEndDisabled: false,
            bgBrightEndDisabled: false,
            hint: 'Анимация включена: старт → конец'
        });

        // Сняли галочку — конечный кадр снова скрыт, остальное по-прежнему доступно
        await page.uncheck('#dyn-enabled');
        await page.waitForTimeout(150);
        const off = await page.evaluate(() => ({
            endBlockShown: document.getElementById('dyn-end-block').offsetParent !== null,
            modeDisabled: document.getElementById('dyn-mode').disabled,
            hint: document.getElementById('dyn-mode-hint').textContent
        }));
        expect(off.endBlockShown).toBe(false);
        expect(off.modeDisabled).toBe(false);
        expect(off.hint).toContain('Статичный показ');
    });

    test('без «Динамики» плеер показывает старт, а не конечное значение', async ({ page }) => {
        const table = await page.evaluate(() => window.VissortCore.colorTable);

        await setFields(page, {
            'dyn-stim-start': 0,
            'dyn-stim-end': 2,
            'dyn-stim-bright-start': 100,
            'dyn-bg-start': 1,
            'dyn-bg-end': 1
        });
        await page.click('#inp-apply');
        await page.waitForTimeout(300);

        // Динамика снята: плеер обязан показать старт (D = 0), а не конечное D = 2
        const shown = await playAndReadColors(page);
        expect(shown.fill).toBe(rgbStr(table[0]));
        expect(shown.fill).not.toBe(rgbStr(table[20]));
    });

    test('масштаб стимула (%) — реальный множитель размера SVG', async ({ page }) => {
        const sizes = await page.evaluate(() => {
            const base = {
                stimType: 'LETTER_E',
                stimDirection: 'up',
                stimR: 255, stimG: 255, stimB: 255,
                bgR: 0, bgG: 0, bgB: 0
            };
            const withScale = (pct) => window.VissortCore.getStimulusSVG(Object.assign({}, base, { stimSizeScale: pct }), 200).size;
            return { full: withScale(100), half: withScale(50), double: withScale(200) };
        });
        expect(sizes.full).toBe(200);
        expect(sizes.half).toBe(100);
        expect(sizes.double).toBe(400);
    });

    test('белый и чёрный — первые пункты списка цветов и не привязаны к диоптриям', async ({ page }) => {
        const opts = await page.$$eval('#dyn-stim-start option', (els) =>
            els.map((o) => ({ v: o.value, t: o.textContent }))
        );
        // 2 вне-шкальных цвета + 21 шаг LCA (0.0…2.0 D)
        expect(opts).toHaveLength(23);
        expect(opts[0].v).toBe('white');
        expect(opts[1].v).toBe('black');
        expect(opts[0].t).toContain('Белый');
        expect(opts[1].t).toContain('Чёрный');
        expect(opts[2].v).toBe('0');
        expect(opts[2].t).toContain('670 нм');
        expect(opts[22].v).toBe('2');

        // Белый/чёрный — первые пункты в КАЖДОМ списке цветов (стимул/фон × старт/конец)
        // и списки доступны независимо от режима «Динамика» (по умолчанию она снята).
        const lists = await page.$$eval(
            '#dyn-stim-start, #dyn-stim-end, #dyn-bg-start, #dyn-bg-end',
            (els) => els.map((el) => ({
                id: el.id,
                n: el.options.length,
                head: Array.from(el.options).slice(0, 2).map((o) => o.value),
                firstText: el.options[0].textContent,
                disabled: el.disabled
            }))
        );
        expect(lists).toHaveLength(4);
        lists.forEach((l) => {
            expect(l.n, l.id).toBe(23);
            expect(l.head, l.id).toEqual(['white', 'black']);
            expect(l.firstText, l.id).toContain('Белый');
            expect(l.disabled, l.id).toBe(false);
        });

        await setFields(page, {
            'dyn-stim-start': 'white',
            'dyn-stim-end': 'white',
            'dyn-stim-bright-start': 100,
            'dyn-bg-start': 'black',
            'dyn-bg-end': 'black',
            'dyn-bg-bright-start': 100
        });

        // Чипы предпросмотра показывают чистый белый/чёрный (без шага шкалы)
        const chips = await page.evaluate(() => ({
            stim: document.getElementById('dyn-sw-stim-start').style.background.replace(/\s/g, ''),
            bg: document.getElementById('dyn-sw-bg-start').style.background.replace(/\s/g, '')
        }));
        expect(chips.stim).toBe('rgb(255,255,255)');
        expect(chips.bg).toBe('rgb(0,0,0)');

        await page.click('#inp-apply');
        await page.waitForTimeout(300);

        const node = await activeNode(page);
        const frame = node.params?.stimulusDynamic?.frames?.[0];
        expect(frame?.stim?.startD).toBe('white');
        expect(frame?.bg?.startD).toBe('black');
        expect({ r: node.stimR, g: node.stimG, b: node.stimB }).toEqual({ r: 255, g: 255, b: 255 });
        expect({ r: node.bgR, g: node.bgG, b: node.bgB }).toEqual({ r: 0, g: 0, b: 0 });

        const shown = await playAndReadColors(page);
        expect(shown.fill).toBe('rgb(255,255,255)');
        expect(shown.bg).toBe('rgb(0,0,0)');
    });

    test('тайминги кадра: поля в секции ЖС доступны всегда, значения уходят в lifecycle', async ({ page }) => {
        const before = await page.evaluate(() => ({
            delay1: document.getElementById('dyn-delay1').value,
            duration: document.getElementById('dyn-duration').value,
            response: document.getElementById('dyn-response').value,
            delay2: document.getElementById('dyn-delay2').value,
            disabled: document.getElementById('dyn-delay1').disabled
        }));
        // Без «Динамики» тайминги видны и доступны — их задают заранее
        expect(before).toEqual({ delay1: '0', duration: '5', response: '0', delay2: '0', disabled: false });

        // Заданные без «Динамики» значения сохраняются в кадр
        await setFields(page, { 'dyn-delay1': 0.7, 'dyn-duration': 3 });
        await page.click('#inp-apply');
        await page.waitForTimeout(300);
        const preset = await page.evaluate(() => {
            const st = window.AppState;
            const n = st.nodes.find((x) => x.id === st.activeNodeId) || st.nodes[0];
            return n.params?.stimulusDynamic?.frames?.[0]?.lifecycle;
        });
        expect(preset.delay1).toBe(0.7);
        expect(preset.duration).toBe(3);

        await page.check('#dyn-enabled');
        await setFields(page, {
            'dyn-delay1': 0.5,
            'dyn-duration': 2,
            'dyn-response': 1.5,
            'dyn-delay2': 0.3,
            'dyn-stim-start': 0,
            'dyn-stim-end': 1
        });
        await page.click('#inp-apply');
        await page.waitForTimeout(300);

        const saved = await page.evaluate(() => {
            const st = window.AppState;
            const n = st.nodes.find((x) => x.id === st.activeNodeId) || st.nodes[0];
            return {
                lifecycle: n.params?.stimulusDynamic?.frames?.[0]?.lifecycle,
                durationDisabled: document.getElementById('dyn-duration').disabled
            };
        });
        expect(saved.lifecycle).toEqual({ delay1: 0.5, duration: 2, responseTime: 1.5, delay2: 0.3 });
        expect(saved.durationDisabled).toBe(false);
    });

    test('«Задержка 1» — пустой экран перед кадром, переход стартует с t = 0', async ({ page }) => {
        const table = await page.evaluate(() => window.VissortCore.colorTable);

        await page.check('#dyn-enabled');
        await setFields(page, {
            'dyn-delay1': 3,
            'dyn-duration': 5,
            'dyn-stim-start': 0,
            'dyn-stim-end': 2,
            'dyn-bg-start': 1,
            'dyn-bg-end': 1
        });
        await page.click('#inp-apply');
        await page.waitForTimeout(300);

        await page.evaluate(() => {
            window.AppState.nodes.forEach((n) => {
                n.isStart = true;
                n.isActive = true;
            });
            // Первая же отрисовка стимула — t = 0 перехода (как и при «Динамике» выкл).
            window.__firstFill = '';
            const stim = document.getElementById('stim');
            window.__fillObs = new MutationObserver(() => {
                if (window.__firstFill) return;
                const p = stim.querySelector('svg path');
                if (p) window.__firstFill = (p.getAttribute('fill') || '').replace(/\s/g, '');
            });
            window.__fillObs.observe(stim, { childList: true, subtree: true });
        });
        await page.click('#btn-player');

        // «Задержка 1» (3 с) — экран пустой: стимул ещё не нарисован
        await page.waitForTimeout(1500);
        expect(await page.evaluate(() => !!document.querySelector('#stim svg path'))).toBe(false);

        // затем переход стартует с t = 0: ловим самую первую отрисовку кадра
        await page.waitForFunction(() => !!document.querySelector('#stim svg path'), null, { timeout: 15000 });
        const shown = await page.evaluate(() => {
            const sd = document.getElementById('stim-display');
            return {
                bg: (sd?.style.backgroundColor || '').replace(/\s/g, ''),
                fill: window.__firstFill || ''
            };
        });
        expect(shown.fill).toBe(rgbStr(table[0]));
    });

    test('размер стимула одинаков при выключенной и включённой «Динамике»', async ({ page }) => {
        // Калибровка теста: 96 PPI. Ожидание считаем той же формулой, что и плеер:
        // размер = острота → мм → px (acuityToSizePx), масштаб кадра 100 %.
        await setFields(page, {
            'dyn-stim-start': 0,
            'dyn-stim-end': 0,
            'dyn-stim-size-start': 100,
            'dyn-stim-size-end': 100,
            'dyn-stim-bright-start': 100,
            'dyn-bg-start': 1
        });
        await page.click('#inp-apply');
        await page.waitForTimeout(300);

        const expected = await page.evaluate(() => {
            const st = window.AppState;
            const n = st.nodes.find((x) => x.id === st.activeNodeId) || st.nodes[0];
            return window.VissortCore.acuityToSizePx(
                n.stimAcuity || 1.0,
                n.stimDistance || 1,
                n.stimPPI || 96
            );
        });
        expect(expected).toBeGreaterThan(0);

        // Динамика снята — обычный показ по остроте
        const staticSize = await playAndReadStimSize(page);
        await page.click('#btn-exit-player');
        await page.waitForTimeout(200);

        // Динамика включена — база та же (не 80 % контейнера)
        await page.check('#dyn-enabled');
        await page.click('#inp-apply');
        await page.waitForTimeout(300);
        const dynamicSize = await playAndReadStimSize(page);

        expect(staticSize).toBe(expected);
        expect(dynamicSize).toBe(expected);
    });

    test('«Масштаб %» статики и ЖС совпадают: 200 % удваивает размер в обоих режимах', async ({ page }) => {
        await setFields(page, {
            'dyn-stim-start': 0,
            'dyn-stim-end': 0,
            'dyn-stim-size-start': 200,
            'dyn-stim-size-end': 200,
            'dyn-stim-bright-start': 100,
            'dyn-bg-start': 1
        });
        await page.click('#inp-apply');
        await page.waitForTimeout(300);

        const expected = await page.evaluate(() => {
            const st = window.AppState;
            const n = st.nodes.find((x) => x.id === st.activeNodeId) || st.nodes[0];
            return window.VissortCore.getStimulusSVG(n, 200).size; // 200 px × 200 %
        });
        expect(expected).toBe(400);

        // Статика уважает node.stimSizeScale (раньше масштаб работал только в ЖС)
        const staticSize = await playAndReadStimSize(page);
        await page.click('#btn-exit-player');
        await page.waitForTimeout(200);

        await page.check('#dyn-enabled');
        await page.click('#inp-apply');
        await page.waitForTimeout(300);
        const dynamicSize = await playAndReadStimSize(page);

        const base = await page.evaluate(() => {
            const st = window.AppState;
            const n = st.nodes.find((x) => x.id === st.activeNodeId) || st.nodes[0];
            return window.VissortCore.acuityToSizePx(
                n.stimAcuity || 1.0,
                n.stimDistance || 1,
                n.stimPPI || 96
            );
        });
        expect(staticSize).toBeGreaterThan(base);
        expect(dynamicSize).toBe(staticSize);
    });
});
