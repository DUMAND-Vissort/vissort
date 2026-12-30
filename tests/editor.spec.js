import { test, expect } from '@playwright/test';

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
            // Отключаем онбординг: предзаполняем калибровку для "текущего устройства"
            const fp = 'test-fp';
            sessionStorage.setItem('vissort_fp', fp);
            localStorage.setItem(
                'vissort_device_calib',
                JSON.stringify({
                    [fp]: { ppi: 96, focalLengthPx: 700 }
                })
            );
        },
        [fakeSession]
    );
}

test.describe('Editor — admin.html', () => {
    test.beforeEach(async ({ page }) => {
        await mockAdminLogin(page);
        await page.goto('/admin.html');
        await page.waitForSelector('#main-layout', { state: 'visible', timeout: 20000 });
    });

    test('редактор загружается и холст виден', async ({ page }) => {
        await expect(page.locator('#canvas')).toBeVisible();
        await expect(page.locator('#btn-add-stim')).toBeVisible();
        await expect(page.locator('#btn-save')).toBeVisible();
    });

    // init() в app.js обёрнут в try/catch и логирует «[app] init() failed».
    // Один ReferenceError в середине init() тихо снимает все привязки ниже
    // (сохранение, камера, кнопки плеера, авторизация) — так случилось при
    // удалении app-player-preview.js: init() звал finishReadingNode() оттуда.
    test('init() проходит без ошибок (в консоли нет «[app] init() failed»)', async ({ page }) => {
        const failed = [];
        page.on('console', (m) => {
            const text = m.text() || '';
            if (m.type() === 'error' && text.includes('[app] init() failed')) failed.push(text);
        });
        await page.reload(); // слушатель консоли ставим до загрузки
        await page.waitForSelector('#main-layout', { state: 'visible', timeout: 20000 });
        await page.waitForTimeout(500);
        expect(failed, 'init() дошёл до конца').toEqual([]);
    });

    test('создать узел через кнопку ➕', async ({ page }) => {
        const beforeCount = await page.locator('.scenario-node').count();
        await page.click('#btn-add-stim');
        await page.waitForTimeout(300);
        const afterCount = await page.locator('.scenario-node').count();
        expect(afterCount).toBe(beforeCount + 1);
    });

    test('сохранить и загрузить сценарий из IndexedDB', async ({ page }) => {
        const savedId = await page.evaluate(async () => {
            const record = {
                id: 'test-scenario-' + Date.now(),
                name: 'Test scenario',
                training_type: 'single',
                params: {
                    graph: {
                        nodes: [
                            {
                                id: 'n1',
                                nodeType: 'STIMULUS',
                                x: 100,
                                y: 100,
                                width: 200,
                                height: 180,
                                name: 'Test 1',
                                isStart: true
                            },
                            {
                                id: 'n2',
                                nodeType: 'STIMULUS',
                                x: 400,
                                y: 100,
                                width: 200,
                                height: 180,
                                name: 'Test 2'
                            }
                        ],
                        connections: [{ fromId: 'n1', toId: 'n2', isLoop: false }],
                        books: {}
                    }
                }
            };
            await window.Data.saveScenario(record);
            return record.id;
        });

        expect(savedId).toBeTruthy();

        const found = await page.evaluate(async (id) => {
            const sc = await window.Data.getScenarioById(id);
            return sc ? { id: sc.id, nodeCount: sc.params?.graph?.nodes?.length || 0 } : null;
        }, savedId);

        expect(found).not.toBeNull();
        expect(found.nodeCount).toBe(2);
    });

    // Владелец (30.12.2026): активный сценарий не должен теряться при перезагрузке
    // и переоткрытии редактора (в т.ч. после «Тест в плеере» → «В редактор»). Холст
    // автосохраняется в IndexedDB (app-scenarios.js: scheduleDraftSave / restoreDraft).
    test('активный сценарий переживает перезагрузку редактора (черновик)', async ({ page }) => {
        await page.click('#btn-add-stim');
        await page.waitForTimeout(1100); // отложенная запись черновика (0.7 с)
        const before = await page.evaluate(() => ({
            nodes: (window.AppState.nodes || []).length,
            names: (window.AppState.nodes || []).map((n) => n.name)
        }));
        expect(before.nodes).toBe(1);

        await page.reload();
        await page.waitForSelector('#main-layout', { state: 'visible', timeout: 20000 });
        await page.waitForFunction(() => (window.AppState?.nodes || []).length > 0, { timeout: 10000 });

        const after = await page.evaluate(() => ({
            nodes: (window.AppState.nodes || []).length,
            names: (window.AppState.nodes || []).map((n) => n.name)
        }));
        expect(after.nodes).toBe(1);
        expect(after.names).toEqual(before.names);
        expect(await page.locator('.scenario-node').count()).toBe(1);
    });

    test('кнопка 🆕 очищает холст', async ({ page }) => {
        await page.click('#btn-add-stim');
        await page.waitForTimeout(200);
        const before = await page.locator('.scenario-node').count();
        expect(before).toBeGreaterThan(0);

        await page.click('#btn-new');
        // VissortDialog.confirm — HTML-модалка, закрываем вручную.
        await page.waitForSelector('#vissort-dialog[open]', { timeout: 5000 });
        await page.click('#vd-ok');
        await page.waitForTimeout(200);

        const after = await page.locator('.scenario-node').count();
        expect(after).toBe(0);
    });

    // Кнопка #btn-mode-toggle закомментирована в admin.html (блок тулбара, ~1755),
    // режим «Стимулы» отключён после переноса плеера v10 → тест осознанно пропущен.
    test.skip('переключение режима Узлы ↔ Стимулы (кнопка отключена в admin.html)', async ({ page }) => {
        await expect(page.locator('#canvas')).toBeVisible();
        await page.click('#btn-mode-toggle');
        await page.waitForTimeout(300);
        const canvasVisible = await page.locator('#canvas').isVisible();
        expect(canvasVisible).toBeFalsy();
        await page.click('#btn-mode-toggle');
        await page.waitForTimeout(300);
        await expect(page.locator('#canvas')).toBeVisible();
    });
});

// Связи нескольких узлов: из одного узла может идти несколько связей — ветки
// correct/wrong/timeout из портов, обычная «Связать» и петля. Раньше элементы
// связи хранились по ключу from_to, поэтому вторая связь между той же парой
// перезаписывала первую (одна линия вместо двух, вторую нельзя было удалить),
// а обычная связь рисовалась тем же зелёным, что и ветка «правильный ответ».
test.describe('Связи узлов — admin.html', () => {
    const GREEN = 'rgb(34, 197, 94)'; // ветка «✅ правильный ответ»
    const BLUE = 'rgb(56, 189, 248)'; // обычная связь «Связать»

    test.beforeEach(async ({ page }) => {
        await mockAdminLogin(page);
        await page.goto('/admin.html');
        await page.waitForSelector('#main-layout', { state: 'visible', timeout: 20000 });
    });

    async function seedNodes(page) {
        await page.evaluate(() => {
            const st = window.AppState;
            st.nodes.length = 0;
            st.connections.length = 0;
            window.AppEditor.createNewNode('STIMULUS', 60, 60);
            window.AppEditor.createNewNode('STIMULUS', 480, 60);
            window.AppEditor.createNewNode('STIMULUS', 60, 380);
            window.AppEditor.requestRenderGraph();
        });
        await page.waitForTimeout(300);
        return page.evaluate(() => window.AppState.nodes.map((n) => n.id));
    }

    async function dragPortTo(page, fromId, outcome, toId) {
        const pb = await page
            .locator(`.scenario-node[data-node-id="${fromId}"] .node-port[data-outcome="${outcome}"]`)
            .boundingBox();
        // цель — превью узла (.node-content): центр узла занят кнопками, а клик по
        // .node-btn обработчик связи игнорирует
        const tb = await page.locator(`.scenario-node[data-node-id="${toId}"] .node-content`).boundingBox();
        await page.mouse.move(pb.x + pb.width / 2, pb.y + pb.height / 2);
        await page.mouse.down();
        await page.mouse.move(tb.x + tb.width / 2, tb.y + tb.height / 2, { steps: 8 });
        await page.mouse.up();
        await page.waitForTimeout(200);
    }

    test('две ветки в один узел — две линии, удаление одной не трогает вторую', async ({ page }) => {
        const errors = [];
        page.on('pageerror', (e) => errors.push(String(e)));
        const [n1, n2] = await seedNodes(page);
        await page.locator(`.scenario-node[data-node-id="${n1}"] .branch-checkbox`).click();
        await page.waitForTimeout(300);
        await dragPortTo(page, n1, 'correct', n2);
        await dragPortTo(page, n1, 'wrong', n2);

        const state = await page.evaluate(() => ({
            conns: window.AppState.connections.map((c) => c.outcome),
            keys: [...window.AppState.connectionElements.keys()],
            lines: document.querySelectorAll('#canvas .html-graph-line').length
        }));
        expect(state.conns).toEqual(['correct', 'wrong']);
        expect(new Set(state.keys).size, 'у каждой связи свой элемент').toBe(2);
        expect(state.lines, 'две ветки в один узел — две линии').toBe(2);

        // правый клик по зелёной ветке «правильный ответ» → удалить
        await page.locator('#canvas .html-graph-line[data-outcome="correct"]').click({ button: 'right' });
        await page.waitForTimeout(200);
        await page.locator('#connection-menu button.btn-danger').click();
        await page.waitForTimeout(300);

        const after = await page.evaluate(() => ({
            conns: window.AppState.connections.map((c) => c.outcome),
            lines: [...document.querySelectorAll('#canvas .html-graph-line')].map((el) => el.style.background)
        }));
        expect(after.conns).toEqual(['wrong']);
        expect(after.lines.length, 'вторая ветка осталась на месте').toBe(1);
        expect(after.lines[0], 'осталась красная ветка «ошибка»').toBe('rgb(239, 68, 68)');
        expect(errors, 'без исключений на странице').toEqual([]);
    });

    test('обычная связь «Связать» и ветка «✅» различаются цветом', async ({ page }) => {
        const [n1, n2, n3] = await seedNodes(page);
        await page.locator(`.scenario-node[data-node-id="${n1}"] .branch-checkbox`).click();
        await page.waitForTimeout(300);
        await dragPortTo(page, n1, 'correct', n2);
        await page.locator(`.scenario-node[data-node-id="${n1}"] .btn-node-connect`).click();
        await page.locator(`.scenario-node[data-node-id="${n3}"] .node-content`).click();
        await page.waitForTimeout(400);

        const lines = await page.evaluate(() =>
            [...document.querySelectorAll('#canvas .html-graph-line')].map((el) => ({
                outcome: el.dataset.outcome,
                to: el.dataset.toId,
                bg: el.style.background
            }))
        );
        expect(lines.length, 'ветка + обычная связь = две линии').toBe(2);
        expect(lines.find((l) => l.outcome === 'correct').bg, 'ветка «✅» — зелёная').toBe(GREEN);
        expect(lines.find((l) => l.to === n3).bg, 'обычная связь — синяя, не зелёная').toBe(BLUE);
    });

    test('петля и обычная связь одной пары рисуются раздельно, узел тащится без ошибок', async ({ page }) => {
        const errors = [];
        page.on('pageerror', (e) => errors.push(String(e)));
        const [n1, n2] = await seedNodes(page);
        await page.evaluate(
            ([a, b]) => {
                const st = window.AppState;
                st.connections.push({ fromId: a, toId: b, isLoop: false });
                st.connections.push({ fromId: a, toId: b, isLoop: true, loopLimit: 2 });
                window.AppEditor.renderGraph();
            },
            [n1, n2]
        );
        await page.waitForTimeout(200);

        const before = await page.evaluate(() => ({
            keys: [...window.AppState.connectionElements.keys()],
            lines: [...document.querySelectorAll('#canvas .html-graph-line')].map((el) => ({
                dashed: el.classList.contains('line-dashed'),
                borderTop: el.style.borderTopColor
            }))
        }));
        expect(before.keys.length, 'петля и обычная связь — разные элементы').toBe(2);
        expect(before.lines.length).toBe(2);
        expect(before.lines.find((l) => l.dashed).borderTop, 'петля окрашена сразу при создании').toBe(
            'rgb(168, 85, 247)'
        );

        // перетаскивание узла: линии пересчитываются по своим ключам
        const hb = await page.locator(`.scenario-node[data-node-id="${n1}"] .node-header`).boundingBox();
        await page.mouse.move(hb.x + hb.width - 30, hb.y + 8);
        await page.mouse.down();
        await page.mouse.move(hb.x + hb.width + 20, hb.y + 60, { steps: 6 });
        await page.mouse.up();
        await page.waitForTimeout(200);

        const moved = await page.evaluate((id) => {
            const n = window.AppState.nodes.find((x) => x.id === id);
            return { x: n.x, y: n.y, lines: document.querySelectorAll('#canvas .html-graph-line').length };
        }, n1);
        expect(moved.x, 'узел сдвинулся').toBeGreaterThan(60);
        expect(moved.lines).toBe(2);
        expect(errors, 'без исключений на странице').toEqual([]);
    });
});

// Режим «Сравнение» (узел COMPARE ⚖️):
//   • «💾 Применить» не сохранял настройки — applyInspectorChanges знал только STIMULUS,
//     поэтому правки инспектора терялись при перерисовке;
//   • ▶ редактора не воспроизводил узел вовсе — движок играл его как «Стимул»
//     (пустой экран, стрелки вместо Да/Нет). Теперь сравнение ведёт хост
//     (app-player.js → CMP), как в плеере пациента (player-graph.js).
test.describe('Режим «Сравнение» — admin.html', () => {
    test.beforeEach(async ({ page }) => {
        await mockAdminLogin(page);
        await page.goto('/admin.html');
        await page.waitForSelector('#main-layout', { state: 'visible', timeout: 20000 });
    });

    test('«💾 Применить» сохраняет настройки сравнения', async ({ page }) => {
        const cmpId = await page.evaluate(() => {
            const st = window.AppState;
            st.nodes.length = 0;
            st.connections.length = 0;
            window.AppEditor.createNewNode('COMPARE', 100, 100);
            window.AppEditor.requestRenderGraph();
            return st.nodes[0].id;
        });
        await page.waitForTimeout(300);

        await page.selectOption('#inp-cmp-mode', 'find_same');
        await page.fill('#inp-cmp-pairs', '3');
        await page.fill('#inp-cmp-gx', '4');
        await page.fill('#inp-cmp-gy', '2');
        await page.fill('#inp-cmp-ss', '4');
        await page.fill('#inp-cmp-st', '3');
        await page.fill('#inp-cmp-sc', '7');
        await page.fill('#inp-cmp-dist', '2.5');
        await page.check('#inp-cmp-random-pos');
        // Границы рабочего поля: по умолчанию включены, здесь выключаем
        await expect(page.locator('#inp-field-border')).toBeChecked();
        await page.uncheck('#inp-field-border');
        // Тайминги: единицы измерения — как их показал инспектор (мс/с/мин)
        await page.fill('#inp-cmp-d1', '2');
        await page.fill('#inp-cmp-dur', '1.5');
        await page.selectOption('#inp-cmp-dur-unit', 's');
        await page.fill('#inp-cmp-d2', '250');
        await page.selectOption('#inp-cmp-d2-unit', 'ms');
        // Цвета клетки: пикеры стимула и фона (жалоба «не сохраняет цвета в инспекторе»).
        await page.fill('#insp-cmp-cells .cmp-cell-block:nth-child(1) .cmp-sc', '#ff0000');
        await page.fill('#insp-cmp-cells .cmp-cell-block:nth-child(1) .cmp-bg', '#0000ff');
        await page.selectOption('#insp-cmp-cells .cmp-cell-block:nth-child(1) .cmp-a', '0.4');
        await page.fill('#insp-cmp-cells .cmp-cell-block:nth-child(1) .cmp-d', '1500');
        await page.click('#inp-apply');
        await page.waitForTimeout(300);

        const node = await page.evaluate((nid) => {
            const n = window.AppState.nodes.find((x) => x.id === nid);
            return {
                compareMode: n.compareMode,
                pairsCount: n.pairsCount,
                gridX: n.gridX,
                gridY: n.gridY,
                seriesSize: n.seriesSize,
                seriesThreshold: n.seriesThreshold,
                seriesCount: n.seriesCount,
                delay1: n.delay1,
                duration: n.duration,
                delay2: n.delay2,
                stimDistance: n.stimDistance,
                singleRandomPos: n.singleRandomPos,
                showFieldBorder: n.showFieldBorder,
                uiFieldBorder: document.getElementById('inp-field-border')?.checked,
                cellSize: n.cellParams[0] && n.cellParams[0].size,
                cellDistance: n.cellParams[0] && n.cellParams[0].distance,
                cellStimR: n.cellParams[0] && n.cellParams[0].stimR,
                cellStimG: n.cellParams[0] && n.cellParams[0].stimG,
                cellBgB: n.cellParams[0] && n.cellParams[0].bgB,
                cellAcuity: n.cellParams[0] && n.cellParams[0].acuity,
                cellDuration: n.cellParams[0] && n.cellParams[0].duration,
                uiCellAcuity: document.querySelector('#insp-cmp-cells .cmp-cell-block .cmp-a')?.value,
                uiCellDuration: document.querySelector('#insp-cmp-cells .cmp-cell-block .cmp-d')?.value,
                uiCellStim: document.querySelector('#insp-cmp-cells .cmp-cell-block .cmp-sc')?.value,
                uiCellBg: document.querySelector('#insp-cmp-cells .cmp-cell-block .cmp-bg')?.value,
                expectedSize: window.VissortCore.acuityToSizePx(0.4, 2.5, n.stimPPI || 96),
                uiDist: document.getElementById('inp-cmp-dist')?.value,
                uiRandomPos: document.getElementById('inp-cmp-random-pos')?.checked,
                uiMode: document.getElementById('inp-cmp-mode')?.value,
                uiPairs: document.getElementById('inp-cmp-pairs')?.value,
                uiSeriesCount: document.getElementById('inp-cmp-sc')?.value,
                uiGridX: document.getElementById('inp-cmp-gx')?.value,
                uiGridY: document.getElementById('inp-cmp-gy')?.value,
                uiSeriesSize: document.getElementById('inp-cmp-ss')?.value,
                uiSeriesThreshold: document.getElementById('inp-cmp-st')?.value,
                uiDelay1: document.getElementById('inp-cmp-d1')?.value,
                uiDelay1Unit: document.getElementById('inp-cmp-d1-unit')?.value,
                uiDuration: document.getElementById('inp-cmp-dur')?.value,
                uiDurationUnit: document.getElementById('inp-cmp-dur-unit')?.value,
                uiDelay2: document.getElementById('inp-cmp-d2')?.value,
                uiDelay2Unit: document.getElementById('inp-cmp-d2-unit')?.value
            };
        }, cmpId);

        expect(node.compareMode).toBe('find_same');
        expect(node.pairsCount).toBe(3);
        expect(node.gridX).toBe(4);
        expect(node.gridY).toBe(2);
        expect(node.seriesSize).toBe(4);
        expect(node.seriesThreshold).toBe(3);
        expect(node.seriesCount).toBe(7);
        expect(node.delay1, '«Задержка 1»: 2 в поле → 2000 мс').toBe(2000);
        expect(node.duration, '«Время показа»: 1.5 с → 1500 мс').toBe(1500);
        expect(node.delay2, '«Задержка 2»: 250 мс').toBe(250);
        expect(node.stimDistance, '«Дистанция (м)»: 2.5').toBe(2.5);
        expect(node.singleRandomPos, '«Случайное положение стимула» включено').toBe(true);
        // Размер стимула в клетке пересчитан от новой дистанции и новой V (0.4)
        expect(node.cellDistance).toBe(2.5);
        expect(Math.abs(node.cellSize - node.expectedSize)).toBeLessThan(0.01);
        expect(node.uiDist).toBe('2.5');
        expect(node.uiRandomPos).toBe(true);
        expect(node.showFieldBorder, '«Границы рабочего поля» выключены').toBe(false);
        expect(node.uiFieldBorder, 'чек-блок границ после Apply').toBe(false);
        // Инспектор перерисован из сохранённого узла — значения не сбросились
        expect(node.uiMode).toBe('find_same');
        expect(node.uiPairs).toBe('3');
        expect(node.uiSeriesCount).toBe('7');
        expect(node.uiGridX, 'сетка X после Apply').toBe('4');
        expect(node.uiGridY, 'сетка Y после Apply').toBe('2');
        expect(node.uiSeriesSize, 'циклов в серии после Apply').toBe('4');
        expect(node.uiSeriesThreshold, 'критерий серии после Apply').toBe('3');
        expect(node.uiDelay1, '«Задержка 1»: 2000 мс = 2 с').toBe('2');
        expect(node.uiDelay1Unit, 'единица «Задержки 1»').toBe('s');
        expect(node.uiDuration, '«Время показа»: 1500 мс').toBe('1500');
        expect(node.uiDurationUnit, 'единица «Времени показа»').toBe('ms');
        expect(node.uiDelay2, '«Задержка 2»: 250 мс').toBe('250');
        expect(node.uiDelay2Unit, 'единица «Задержки 2»').toBe('ms');
        // Цвета клетки сохранены в узел и показаны в перерисованном инспекторе
        expect(node.cellStimR, 'цвет стимула клетки 1: R').toBe(255);
        expect(node.cellStimG, 'цвет стимула клетки 1: G').toBe(0);
        expect(node.cellBgB, 'цвет фона клетки 1: B').toBe(255);
        expect(node.cellAcuity, 'V клетки 1').toBe(0.4);
        expect(node.cellDuration, 'время клетки 1').toBe(1500);
        expect(node.uiCellStim, 'пикер стимула после Apply').toBe('#ff0000');
        expect(node.uiCellBg, 'пикер фона после Apply').toBe('#0000ff');
        expect(node.uiCellAcuity, 'V клетки после Apply').toBe('0.4');
        expect(node.uiCellDuration, 'время клетки после Apply').toBe('1500');

        // Повторный выбор узла: инспектор рисуется с нуля, значения — из узла
        const again = await page.evaluate((nid) => {
            window.AppEditor.selectNode(nid);
            return {
                stim: document.querySelector('#insp-cmp-cells .cmp-cell-block .cmp-sc')?.value,
                bg: document.querySelector('#insp-cmp-cells .cmp-cell-block .cmp-bg')?.value,
                acuity: document.querySelector('#insp-cmp-cells .cmp-cell-block .cmp-a')?.value,
                duration: document.querySelector('#insp-cmp-cells .cmp-cell-block .cmp-d')?.value
            };
        }, cmpId);
        expect(again, 'пикеры клетки после повторного выбора узла').toEqual({
            stim: '#ff0000',
            bg: '#0000ff',
            acuity: '0.4',
            duration: '1500'
        });
    });

    // Цвета клеток привязаны к месту в сетке (строка/столбец), а не к индексу в списке:
    // клик по превью сетки меняет набор и порядок клеток — цвета не должны «переезжать».
    test('цвета клеток сохраняются при смене набора клеток сетки', async ({ page }) => {
        const cmpId = await page.evaluate(() => {
            const st = window.AppState;
            st.nodes.length = 0;
            st.connections.length = 0;
            window.AppEditor.createNewNode('COMPARE', 100, 100);
            const n = st.nodes[0];
            n.gridX = 3;
            n.gridY = 2;
            n.activeCells = [{ row: 0, col: 0 }, { row: 0, col: 1 }];
            n.cellParams = [0, 1].map((i) =>
                Object.assign({}, n.cellParams[0], {
                    stimR: i === 0 ? 255 : 0,
                    stimG: i === 0 ? 0 : 255,
                    stimB: 0
                })
            );
            window.AppEditor.requestRenderGraph();
            // Инспектор рисовался при создании узла — перерисовываем с новыми цветами
            window.AppInspector.updateCompareInspector(n);
            return n.id;
        });
        await page.waitForTimeout(300);

        // Добавили третью клетку кликом в превью сетки (порядок стал построчным)
        await page.click('#insp-cmp-grid .cmp-grid-cell[data-row="1"][data-col="0"]');
        const uiColors = await page.evaluate(() =>
            Array.from(document.querySelectorAll('#insp-cmp-cells .cmp-cell-block')).map(
                (d) => d.querySelector('.cmp-sc').value
            )
        );
        expect(uiColors.slice(0, 2), 'цвета первых двух клеток после клика').toEqual(['#ff0000', '#00ff00']);

        await page.click('#inp-apply');
        await page.waitForTimeout(200);
        const saved = await page.evaluate((nid) => {
            const n = window.AppState.nodes.find((x) => x.id === nid);
            const byCell = {};
            n.activeCells.forEach((c, i) => {
                const p = n.cellParams[i] || {};
                byCell[`${c.row},${c.col}`] = `${p.stimR},${p.stimG}`;
            });
            return byCell;
        }, cmpId);
        expect(saved['0,0'], 'клетка (1,1) — красный стимул').toBe('255,0');
        expect(saved['0,1'], 'клетка (1,2) — зелёный стимул').toBe('0,255');
    });
});

// ▶ редактора для узла «Сравнение»: раньше узел игрался как «Стимул» — пустой экран
// и стрелки направлений вместо Да/Нет. Теперь раунды ведёт хост (app-player.js → CMP).
test.describe('Воспроизведение сравнения — admin.html', () => {
    test.beforeEach(async ({ page }) => {
        await mockAdminLogin(page);
        await page.goto('/admin.html');
        await page.waitForSelector('#main-layout', { state: 'visible', timeout: 20000 });
    });

    test('▶ «Сравнить направления»: две клетки, ответ Да/Нет, переход к стимулу', async ({ page }) => {
        const errors = [];
        const logs = [];
        page.on('console', (m) => logs.push(m.text() || ''));
        page.on('pageerror', (e) => errors.push(String(e)));

        const ids = await page.evaluate(() => {
            const st = window.AppState;
            st.nodes.length = 0;
            st.connections.length = 0;
            window.AppEditor.createNewNode('COMPARE', 100, 100);
            window.AppEditor.createNewNode('STIMULUS', 420, 100);
            const [cmp, stim] = st.nodes;
            cmp.isStart = true;
            cmp.compareMode = 'direction';
            cmp.activeCells = [{ row: 0, col: 0 }, { row: 0, col: 1 }];
            // Разные цвета клеток: ▶ обязан брать их из cellParams узла
            cmp.cellParams = cmp.cellParams.map((c, i) =>
                Object.assign({}, c, {
                    duration: 8000,
                    stimR: i === 0 ? 255 : 0,
                    stimG: i === 0 ? 0 : 255,
                    stimB: 0,
                    bgR: i === 0 ? 0 : 10,
                    bgG: 0,
                    bgB: i === 0 ? 255 : 30
                })
            );
            cmp.seriesSize = 2;
            cmp.seriesCount = 1;
            cmp.seriesThreshold = 1;
            cmp.delay1 = 50;
            cmp.delay2 = 50;
            cmp.singleRandomPos = true;
            stim.duration = 400;
            stim.seriesSize = 1;
            stim.seriesCount = 1;
            stim.delay1 = 30;
            stim.delay2 = 30;
            st.connections.push({ fromId: cmp.id, toId: stim.id, isLoop: false, outcome: null });
            window.AppEditor.requestRenderGraph();
            return { cmpId: cmp.id, stimId: stim.id };
        });
        await page.waitForTimeout(300);
        await page.click('#btn-player');

        await page.waitForFunction(
            () => {
                const st = window.AppPlayer?.getCompareState?.();
                return st && st.responsePhaseActive && st.cells === 2;
            },
            { timeout: 10000 }
        );
        expect(await page.locator('#stim .grid-cell').count(), 'две клетки сравнения').toBe(2);
        // Цвета клеток в ▶ — из cellParams узла (стимул — fill SVG, фон — фон клетки)
        const cellColors = await page.evaluate(() =>
            Array.from(document.querySelectorAll('#stim .grid-cell')).map((el) => ({
                bg: el.style.background,
                fill: el.querySelector('path')?.getAttribute('fill') || ''
            }))
        );
        expect(cellColors[0], 'клетка 1: красная буква на синем фоне').toEqual({
            bg: 'rgb(0, 0, 255)',
            fill: 'rgb(255,0,0)'
        });
        expect(cellColors[1], 'клетка 2: зелёная буква на тёмном фоне').toEqual({
            bg: 'rgb(10, 0, 30)',
            fill: 'rgb(0,255,0)'
        });
        const offsets = await page.evaluate(() =>
            Array.from(document.querySelectorAll('#stim .grid-cell svg')).map((s) => s.style.transform || '')
        );
        expect(offsets.length, 'стимул в каждой клетке').toBe(2);
        offsets.forEach((t, i) => {
            expect(t, `случайное положение стимула в клетке ${i + 1}`).toMatch(/^translate\(-?[\d.]+px, -?[\d.]+px\)$/);
        });
        await expect(page.locator('#cmp-answer-yes'), 'кнопка «Да» на оверлее').toBeVisible();
        await expect(page.locator('#cmp-answer-no'), 'кнопка «Нет» на оверлее').toBeVisible();
        expect(
            await page.evaluate(() => document.getElementById('my-response-arrows')?.style.display),
            'стрелки направлений в сравнении скрыты'
        ).toBe('none');

        // Границы рабочего поля сравнения: квадрат «высота зоны минус блок ответов»
        // (здесь блок ответов — кнопки «Да / Нет», стрелки направлений скрыты).
        const fieldBox = await page.evaluate(() => {
            const b = document.getElementById('field-border');
            const zone = document.getElementById('stim-display');
            const work = document.getElementById('stim');
            const answers = document.getElementById('my-compare-answers');
            if (!b || !zone) return null;
            const br = b.getBoundingClientRect();
            const zr = zone.getBoundingClientRect();
            const ar = answers ? answers.getBoundingClientRect() : null;
            const wr = work ? work.getBoundingClientRect() : null;
            return {
                shown: b.style.display !== 'none',
                w: Math.round(br.width),
                h: Math.round(br.height),
                left: Math.round(br.left - zr.left),
                zoneW: Math.round(zr.width),
                zoneH: Math.round(zr.height),
                reserve: ar && ar.height > 0 ? Math.round(zr.bottom - ar.top) : 0,
                // Рабочий элемент #stim — та же геометрия, что у рамки: стимул и сетка
                // считаются от поля, а не от зоны целиком.
                work: wr
                    ? {
                          w: Math.round(wr.width),
                          h: Math.round(wr.height),
                          left: Math.round(wr.left - zr.left),
                          top: Math.round(wr.top - zr.top)
                      }
                    : null,
                cellsOut: Array.from(document.querySelectorAll('#stim .grid-cell')).filter((c) => {
                    const cr = c.getBoundingClientRect();
                    return (
                        cr.left < wr.left - 1 ||
                        cr.top < wr.top - 1 ||
                        cr.right > wr.right + 1 ||
                        cr.bottom > wr.bottom + 1
                    );
                }).length
            };
        });
        expect(fieldBox.shown, 'границы рабочего поля сравнения показаны').toBe(true);
        expect(fieldBox.reserve, 'блок «Да / Нет» виден и учтён').toBeGreaterThan(0);
        expect(fieldBox.w, 'рабочее поле — квадрат').toBe(fieldBox.h);
        expect(fieldBox.h, 'сторона = высота зоны минус блок ответов').toBe(fieldBox.zoneH - fieldBox.reserve);
        expect(Math.abs(fieldBox.left - Math.round((fieldBox.zoneW - fieldBox.h) / 2)), 'по центру зоны').toBeLessThanOrEqual(1);
        expect(fieldBox.work, 'рабочий элемент #stim есть').not.toBeNull();
        expect(fieldBox.work.w, 'рабочий элемент — тот же квадрат').toBe(fieldBox.w);
        expect(fieldBox.work.h, 'рабочий элемент — тот же квадрат по высоте').toBe(fieldBox.h);
        expect(fieldBox.work.left, 'рабочий элемент по центру зоны').toBe(fieldBox.left);
        expect(fieldBox.work.top, 'рабочий элемент прижат к верху').toBe(0);
        expect(fieldBox.cellsOut, 'клетки сравнения не выходят за рабочее поле').toBe(0);

        for (let i = 0; i < 2; i++) {
            await page.waitForFunction(() => window.AppPlayer.getCompareState()?.responsePhaseActive === true, {
                timeout: 10000
            });
            const st = await page.evaluate(() => window.AppPlayer.getCompareState());
            await page.click(st.answer ? '#cmp-answer-yes' : '#cmp-answer-no');
            await page.waitForTimeout(200);
        }

        // Оба шага серии верны → серия засчитана, движок идёт к следующему узлу графа
        await page.waitForFunction((sid) => window.AppPlayer.getState()?.nodeId === sid, ids.stimId, {
            timeout: 10000
        });
        expect(
            logs.some((l) => l.includes('Серия сравнения завершена') && l.includes('исход: correct')),
            'серия сравнения засчитана'
        ).toBe(true);
        expect(
            await page.evaluate(() => document.getElementById('my-response-arrows')?.style.display),
            'после сравнения стрелки направлений вернулись'
        ).toBe('flex');
        expect(errors, 'без исключений на странице').toEqual([]);
        await page.click('#btn-stop-player');
    });

    test('▶ «Найти одинаковые»: пары клеток по клику закрывают раунд', async ({ page }) => {
        const errors = [];
        const logs = [];
        page.on('console', (m) => logs.push(m.text() || ''));
        page.on('pageerror', (e) => errors.push(String(e)));

        await page.evaluate(() => {
            const st = window.AppState;
            st.nodes.length = 0;
            st.connections.length = 0;
            window.AppEditor.createNewNode('COMPARE', 100, 100);
            const n = st.nodes[0];
            n.isStart = true;
            n.compareMode = 'find_same';
            n.gridX = 3;
            n.gridY = 2;
            n.activeCells = [
                { row: 0, col: 0 },
                { row: 0, col: 1 },
                { row: 1, col: 0 },
                { row: 1, col: 1 }
            ];
            n.pairsCount = 2;
            n.cellParams = [0, 1, 2, 3].map(() => ({
                size: 16,
                acuity: 1,
                stimR: 255,
                stimG: 255,
                stimB: 255,
                bgR: 0,
                bgG: 0,
                bgB: 0,
                duration: 8000
            }));
            n.seriesSize = 1;
            n.seriesCount = 1;
            n.seriesThreshold = 1;
            n.delay1 = 50;
            n.delay2 = 50;
            window.AppEditor.requestRenderGraph();
        });
        await page.waitForTimeout(300);
        await page.click('#btn-player');

        await page.waitForFunction(
            () => {
                const st = window.AppPlayer?.getCompareState?.();
                return st && st.responsePhaseActive && st.cells === 4;
            },
            { timeout: 10000 }
        );
        expect(await page.locator('#cmp-answer-yes').isVisible(), 'кнопки Да/Нет в «найти пары» не нужны').toBe(
            false
        );

        for (const [a, b] of [
            [0, 1],
            [2, 3]
        ]) {
            await page.locator(`#stim .grid-cell[data-index="${a}"]`).click();
            await page.waitForTimeout(120);
            await page.locator(`#stim .grid-cell[data-index="${b}"]`).click();
            await page.waitForTimeout(200);
        }

        await page.waitForFunction(() => window.AppPlayer.getState()?.phase === 'done', { timeout: 10000 });
        expect(logs.some((l) => l.includes('все пары найдены')), 'пары найдены').toBe(true);
        expect(
            logs.some((l) => l.includes('Серия сравнения завершена') && l.includes('исход: correct')),
            'серия засчитана'
        ).toBe(true);
        expect(errors, 'без исключений на странице').toEqual([]);
    });
});

// Узел «Чтение»: та же дыра в «💾 Применить» (applyInspectorChanges знал только STIMULUS).
test.describe('«Применить» у узла «Чтение» — admin.html', () => {
    test.beforeEach(async ({ page }) => {
        await mockAdminLogin(page);
        await page.goto('/admin.html');
        await page.waitForSelector('#main-layout', { state: 'visible', timeout: 20000 });
    });

    test('сохраняет шрифт, остроту, дистанцию, фон и время показа', async ({ page }) => {
        const id = await page.evaluate(() => {
            const st = window.AppState;
            st.nodes.length = 0;
            st.connections.length = 0;
            window.AppEditor.createNewNode('READING', 100, 100);
            window.AppEditor.requestRenderGraph();
            return st.nodes[0].id;
        });
        await page.waitForTimeout(300);

        // Межстрочный / межзнаковый интервал: диапазон 1.0–5.0 с шагом 0.5,
        // значения по умолчанию — 1.5 и 1.0.
        const fields = await page.evaluate(() => {
            const grab = (fid) => {
                const el = document.getElementById(fid);
                return el ? { value: el.value, min: el.min, max: el.max, step: el.step } : null;
            };
            const n = window.AppState.nodes[0];
            return {
                lh: grab('inp-reading-line-height'),
                ls: grab('inp-reading-letter-spacing'),
                tw: grab('inp-reading-text-width'),
                defLh: n.readingLineHeight,
                defLs: n.readingLetterSpacing,
                defTw: n.readingTextWidth
            };
        });
        expect(fields.lh, 'поле межстрочного интервала: 1.0–5.0, шаг 0.5, по умолчанию 1.5').toEqual({
            value: '1.5',
            min: '1',
            max: '5',
            step: '0.5'
        });
        expect(fields.ls, 'поле межзнакового интервала: 1.0–5.0, шаг 0.5, по умолчанию 1.0').toEqual({
            value: '1.0',
            min: '1',
            max: '5',
            step: '0.5'
        });
        expect(
            fields.tw,
            'поле ширины текста: 10–110% от поля, шаг 5, по умолчанию 100%'
        ).toEqual({ value: '100', min: '10', max: '110', step: '5' });
        expect(fields.defLh).toBe(1.5);
        expect(fields.defLs).toBe(1);
        expect(fields.defTw).toBe(100);

        await page.fill('#inp-reading-font', 'Arial');
        await page.check('#inp-reading-bold');
        await page.selectOption('#inp-reading-acuity', '0.5');
        await page.fill('#inp-reading-distance', '2');
        await page.fill('#inp-reading-line-height', '2.5');
        await page.fill('#inp-reading-letter-spacing', '2');
        // Ширина текста: 52% → шаг 5% → 50% (проверяем и нормализацию шага).
        await page.fill('#inp-reading-text-width', '52');
        await page.selectOption('#inp-reading-bg-mode', 'split');
        await page.fill('#inp-rd-split-left-width', '30');
        await page.fill('#inp-reading-duration', '45');
        await page.selectOption('#inp-reading-duration-unit', 's');
        await page.uncheck('#inp-reading-autosave');
        await page.click('#inp-apply');
        await page.waitForTimeout(300);

        const node = await page.evaluate((nid) => {
            const n = window.AppState.nodes.find((x) => x.id === nid);
            return {
                font: n.readingFontFamily,
                weight: n.readingFontWeight,
                acuity: n.readingAcuity,
                distance: n.readingDistance,
                lineHeight: n.readingLineHeight,
                letterSpacing: n.readingLetterSpacing,
                textWidth: n.readingTextWidth,
                bgMode: n.readingBgMode,
                splitLeft: n.readingSplitLeftWidthPercent,
                duration: n.duration,
                autoSave: n.autoSaveBookmark,
                uiBgMode: document.getElementById('inp-reading-bg-mode')?.value
            };
        }, id);

        expect(node.font).toBe('Arial');
        expect(node.weight).toBe('bold');
        expect(node.acuity).toBe(0.5);
        expect(node.distance).toBe(2);
        expect(node.lineHeight, 'межстрочный интервал 2.5').toBe(2.5);
        expect(node.letterSpacing, 'межзнаковый интервал 2.0').toBe(2);
        expect(node.textWidth, 'ширина текста 52% → шаг 5% → 50%').toBe(50);
        expect(node.bgMode).toBe('split');
        expect(node.splitLeft).toBe(30);
        expect(node.duration, '45 с → 45000 мс').toBe(45000);
        expect(node.autoSave).toBe(false);
        expect(node.uiBgMode, 'инспектор перерисован из сохранённого узла').toBe('split');
    });
});

// Узел «Чтение» в ▶: до этого он игрался как «Стимул» (пустой экран) — движок знает
// только «Стимул», а чтение играет хост (READ в app-player.js), как в плеере пациента.
test.describe('Воспроизведение чтения — admin.html', () => {
    test.beforeEach(async ({ page }) => {
        await mockAdminLogin(page);
        await page.goto('/admin.html');
        await page.waitForSelector('#main-layout', { state: 'visible', timeout: 20000 });
    });

    test('▶ «Чтение»: текст книги с настройками узла, затем переход к стимулу', async ({ page }) => {
        const errors = [];
        const logs = [];
        page.on('console', (m) => logs.push(m.text() || ''));
        page.on('pageerror', (e) => errors.push(String(e)));

        const ids = await page.evaluate(() => {
            const st = window.AppState;
            st.nodes.length = 0;
            st.connections.length = 0;
            window._books = window._books || {};
            window._books['test-book'] = {
                name: 'test.txt',
                text: 'Первый абзац книги.\nВторой абзац книги.'
            };
            window.AppEditor.createNewNode('READING', 100, 100);
            window.AppEditor.createNewNode('STIMULUS', 420, 100);
            const [rd, stim] = st.nodes;
            rd.isStart = true;
            rd.bookId = 'test-book';
            rd.bookName = 'test.txt';
            rd.readingFontFamily = 'Arial';
            rd.readingFontWeight = 'bold';
            rd.readingAcuity = 0.5;
            rd.readingDistance = 2;
            rd.readingLineHeight = 2.5;
            rd.readingLetterSpacing = 2.0;
            // Ширина текста в процентах от поля (60% → текст уже поля, поля симметричны).
            rd.readingTextWidth = 60;
            rd.readingTextColor = { r: 10, g: 20, b: 30 };
            rd.readingBgMode = 'solid';
            rd.readingBgColor = { r: 5, g: 6, b: 7 };
            rd.duration = 900;
            stim.duration = 400;
            stim.seriesSize = 1;
            stim.seriesCount = 1;
            stim.delay1 = 30;
            stim.delay2 = 30;
            st.connections.push({ fromId: rd.id, toId: stim.id, isLoop: false, outcome: null });
            window.AppEditor.requestRenderGraph();
            return { rdId: rd.id, stimId: stim.id, ppi: rd.readingPPI || 96 };
        });
        await page.waitForTimeout(300);
        await page.click('#btn-player');

        await page.waitForFunction(
            () => {
                const s = window.AppPlayer?.getReadingState?.();
                // 2 абзаца книги + пустая строка в начале текста.
                return s && s.visible && s.paragraphs === 3;
            },
            { timeout: 10000 }
        );
        const read = await page.evaluate(() => {
            const cnt = document.getElementById('reading-content');
            return {
                text: cnt.textContent,
                // Пустая строка в начале текста (запрос владельца 29.12.2026): первый
                // абзац пуст и занимает ровно одну строку.
                firstBlank: (cnt.querySelector('p')?.textContent || '').trim() === '',
                firstLine: Math.round(cnt.querySelector('p')?.getBoundingClientRect().height || 0),
                lineH: Math.round(parseFloat(getComputedStyle(cnt).lineHeight) || 0),
                align: getComputedStyle(cnt).textAlign,
                alignP: getComputedStyle(cnt.querySelector('p') || cnt).textAlign,
                hyphens: getComputedStyle(cnt).hyphens,
                lineRatio:
                    Math.round(
                        (parseFloat(getComputedStyle(cnt).lineHeight) /
                            parseFloat(getComputedStyle(cnt).fontSize)) *
                            100
                    ) / 100,
                letterRatio:
                    Math.round(
                        (parseFloat(getComputedStyle(cnt).letterSpacing) /
                            parseFloat(getComputedStyle(cnt).fontSize)) *
                            100
                    ) / 100,
                font: cnt.style.fontFamily,
                weight: cnt.style.fontWeight,
                fontSize: cnt.style.fontSize,
                color: cnt.style.color.replace(/\s+/g, ''),
                bg: document.getElementById('reading-viewport').style.background.replace(/\s+/g, ''),
                toolbar: document.getElementById('reading-toolbar').style.display,
                stimEmpty: (document.getElementById('stim').innerHTML || '') === '',
                arrows: document.getElementById('my-response-arrows')?.style.display,
                // Ширина текста в процентах от ширины рабочего поля: колонка = поле * 60/110,
                // поля слева и справа равны (уменьшение симметрично оси поля).
                field: Math.round(document.getElementById('reading-viewport').clientWidth),
                col: Math.round(parseFloat(cnt.style.columnWidth) || 0),
                pl: Math.round(parseFloat(getComputedStyle(cnt).paddingLeft) || 0),
                pr: Math.round(parseFloat(getComputedStyle(cnt).paddingRight) || 0)
            };
        });
        expect(read.text, 'текст книги из node.bookId').toContain('Первый абзац книги.');
        expect(read.firstBlank, 'первая строка текста пустая').toBe(true);
        expect(
            Math.abs(read.firstLine - read.lineH),
            'пустая строка ровно в одну строку текста'
        ).toBeLessThanOrEqual(2);
        expect(read.font).toContain('Arial');
        expect(read.weight).toBe('bold');
        expect(
            read.fontSize,
            'размер по остроте и дистанции узла'
        ).toBe(
            await page.evaluate(
                ([acuity, dist, ppi]) => window.VissortCore.acuityToFontSizePx(acuity, dist, ppi) + 'px',
                [0.5, 2, ids.ppi]
            )
        );
        expect(read.color, 'цвет текста узла').toBe('rgb(10,20,30)');
        expect(read.bg, 'фон узла').toBe('rgb(5,6,7)');
        expect(read.toolbar, 'панель листания видна').toBe('flex');
        expect(read.stimEmpty, 'стимул в чтении не рисуется').toBe(true);
        expect(read.arrows, 'стрелки направлений скрыты').toBe('none');
        expect(read.align, 'текст чтения по ширине').toBe('justify');
        expect(read.alignP, 'абзацы чтения по ширине').toBe('justify');
        expect(read.hyphens, 'переносы слов включены').toBe('auto');
        expect(read.lineRatio, 'межстрочный интервал узла (2.5)').toBe(2.5);
        expect(
            read.letterRatio,
            'межзнаковый интервал узла (2.0 → 0.2 кегля между знаками)'
        ).toBe(0.2);
        // Ширина текста в процентах от поля: 60% → колонка = поле * 60/110, поля равны.
        expect(
            Math.abs(read.col - (read.field * 60) / 110),
            'ширина текста = поле * 60/110'
        ).toBeLessThanOrEqual(1);
        expect(Math.abs(read.pl - read.pr), 'поля слева и справа равны').toBeLessThanOrEqual(1);
        expect(read.pl, 'уже поля — по бокам есть отступ').toBeGreaterThan(0);

        // Время показа вышло — чтение закрылось и ▶ пошёл по связи к «Стимулу».
        await page.waitForFunction((sid) => window.AppPlayer.getState()?.nodeId === sid, ids.stimId, {
            timeout: 10000
        });
        expect(
            await page.evaluate(() => document.getElementById('reading-viewport').style.display),
            'текст убран после чтения'
        ).toBe('none');
        expect(logs.some((l) => l.includes('[app-player] Чтение завершено')), 'чтение завершено').toBe(true);
        expect(errors, 'без исключений на странице').toEqual([]);
        await page.click('#btn-stop-player');
    });

    // Запрос владельца: «в чтении нет ответов» → чтение должно закрываться по ответу
    // («⏹ Закончить» в панели чтения), а не только по «Времени показа» узла.
    test('⏹ «Закончить» закрывает чтение по ответу, не дожидаясь «Времени показа»', async ({
        page
    }) => {
        const errors = [];
        const logs = [];
        page.on('console', (m) => logs.push(m.text() || ''));
        page.on('pageerror', (e) => errors.push(String(e)));

        const ids = await page.evaluate(() => {
            const st = window.AppState;
            st.nodes.length = 0;
            st.connections.length = 0;
            window._books = window._books || {};
            window._books['test-book'] = { name: 'test.txt', text: 'Текст для чтения по ответу.' };
            window.AppEditor.createNewNode('READING', 100, 100);
            window.AppEditor.createNewNode('STIMULUS', 420, 100);
            const [rd, stim] = st.nodes;
            rd.isStart = true;
            rd.bookId = 'test-book';
            // Полминуты: по таймеру ▶ стоял бы на чтении всё это время.
            rd.duration = 30000;
            stim.duration = 400;
            stim.seriesSize = 1;
            stim.seriesCount = 1;
            stim.delay1 = 30;
            stim.delay2 = 30;
            st.connections.push({ fromId: rd.id, toId: stim.id, isLoop: false, outcome: null });
            window.AppEditor.requestRenderGraph();
            return { rdId: rd.id, stimId: stim.id };
        });
        await page.waitForTimeout(300);
        await page.click('#btn-player');

        await page.waitForFunction(
            () => {
                const s = window.AppPlayer?.getReadingState?.();
                // 1 абзац + пустая строка в начале текста.
                return s && s.visible && s.paragraphs === 2;
            },
            { timeout: 10000 }
        );
        const started = Date.now();
        await page.click('#reading-finish');
        await page.waitForFunction((sid) => window.AppPlayer.getState()?.nodeId === sid, ids.stimId, {
            timeout: 5000
        });
        expect(Date.now() - started, 'узел закрыт кнопкой, а не «Временем показа» (30 с)').toBeLessThan(
            5000
        );
        expect(
            await page.evaluate(() => document.getElementById('reading-viewport').style.display),
            'текст убран после ответа'
        ).toBe('none');
        expect(
            logs.some((l) => l.includes('[app-player] Чтение завершено')),
            'чтение завершено по ответу'
        ).toBe(true);
        expect(errors, 'без исключений на странице').toEqual([]);
        await page.click('#btn-stop-player');
    });

    // Запрос владельца 27.12.2026: чтение — в рабочем поле, как «Определение» и
    // «Сравнение» (квадрат «высота зоны минус панель листания»); «🔻 Не вижу» —
    // острота −0.1, «🔺 Вижу хорошо» — +0.1, текст переформатируется, а активная
    // страница сохраняется (раньше кнопки в ▶ молчали, а переформатирование
    // сбрасывало на первую страницу).
    test('▶ «Чтение»: рабочее поле; «Не вижу»/«Вижу хорошо» — острота ±0.1 и та же страница', async ({
        page
    }) => {
        const errors = [];
        page.on('pageerror', (e) => errors.push(String(e)));

        const ids = await page.evaluate(() => {
            const st = window.AppState;
            st.nodes.length = 0;
            st.connections.length = 0;
            st.currentDistanceMeters = null;
            st.readingDistance = 1;
            window._books = window._books || {};
            // Длинный текст: страниц заведомо больше одной и при 0.5, и при 0.4.
            const par = 'Съешь же ещё этих мягких французских булок, да выпей чаю. '.repeat(4).trim();
            window._books['long-book'] = {
                name: 'long.txt',
                text: Array.from({ length: 90 }, (_, i) => `Абзац ${i + 1}. ${par}`).join('\n')
            };
            window.AppEditor.createNewNode('READING', 100, 100);
            window.AppEditor.createNewNode('STIMULUS', 420, 100);
            const [rd, stim] = st.nodes;
            rd.isStart = true;
            rd.bookId = 'long-book';
            rd.bookName = 'long.txt';
            rd.readingAcuity = 0.5;
            rd.readingDistance = 1;
            rd.duration = 60000;
            stim.duration = 400;
            stim.seriesSize = 1;
            stim.seriesCount = 1;
            stim.delay1 = 30;
            stim.delay2 = 30;
            st.connections.push({ fromId: rd.id, toId: stim.id, isLoop: false, outcome: null });
            window.AppEditor.requestRenderGraph();
            return { rdId: rd.id, ppi: rd.readingPPI || st.screenPPI || 96 };
        });
        await page.waitForTimeout(300);
        await page.click('#btn-player');
        await page.waitForFunction(
            () => {
                const s = window.AppPlayer?.getReadingState?.();
                // 90 абзацев + пустая строка в начале текста.
                return s && s.visible && s.paragraphs === 91 && s.totalPages > 1;
            },
            null,
            { timeout: 10000 }
        );

        // 1. Рабочее поле: тот же квадрат, что у «Определения», рамка поверх текста.
        const geo = await page.evaluate(() => {
            const b = document.getElementById('field-border');
            const zone = document.getElementById('stim-display');
            const vp = document.getElementById('reading-viewport');
            const tb = document.getElementById('reading-toolbar');
            const zr = zone.getBoundingClientRect();
            const vr = vp.getBoundingClientRect();
            const br = b ? b.getBoundingClientRect() : null;
            const tr = tb.getBoundingClientRect();
            return {
                frame: b ? b.style.display : 'absent',
                frameZ: b ? parseInt(b.style.zIndex || '0', 10) : 0,
                vpZ: parseInt(vp.style.zIndex || '10', 10),
                w: Math.round(vr.width),
                h: Math.round(vr.height),
                left: Math.round(vr.left - zr.left),
                top: Math.round(vr.top - zr.top),
                zoneW: Math.round(zr.width),
                zoneH: Math.round(zr.height),
                reserve: Math.round(zr.bottom - tr.top),
                frameW: br ? Math.round(br.width) : 0,
                frameH: br ? Math.round(br.height) : 0
            };
        });
        expect(geo.frame, 'рамка рабочего поля нарисована').not.toBe('none');
        expect(geo.w, 'текст живёт в квадратном поле').toBe(geo.h);
        expect(geo.h, 'сторона = высота зоны минус панель листания').toBe(geo.zoneH - geo.reserve);
        expect([geo.frameW, geo.frameH], 'рамка — тот же квадрат').toEqual([geo.w, geo.h]);
        expect(geo.top, 'поле прижато к верху зоны').toBe(0);
        expect(
            Math.abs(geo.left - Math.round((geo.zoneW - geo.h) / 2)),
            'поле по центру зоны по горизонтали'
        ).toBeLessThanOrEqual(1);
        expect(geo.frameZ, 'рамка видна поверх текста').toBeGreaterThan(geo.vpZ);
        // 2. Листаем на вторую страницу и меняем остроту кнопками панели.
        const settled = (idx) =>
            page.waitForFunction(
                (i) => {
                    const vp = document.getElementById('reading-viewport');
                    return Math.abs(vp.scrollLeft - i * vp.clientWidth) <= 2;
                },
                idx,
                { timeout: 5000 }
            );
        // Прокрутка встала на границу любой страницы (номер после переформатирования
        // меняется: страница открывается с того же слова, а не под тем же номером).
        const settledAny = () =>
            page.waitForFunction(
                () => {
                    const vp = document.getElementById('reading-viewport');
                    const w = vp.clientWidth;
                    const k = Math.round(vp.scrollLeft / w);
                    return w > 0 && Math.abs(vp.scrollLeft - k * w) <= 2;
                },
                null,
                { timeout: 5000 }
            );
        // Начало видимой страницы: текст у левого края колонки в её первой строке.
        // Меряем независимо от привязки VissortCore — точкой в поле страницы.
        const topText = () =>
            page.evaluate(() => {
                const vp = document.getElementById('reading-viewport');
                const r = vp.getBoundingClientRect();
                for (let dy = 4; dy < 200; dy += 3) {
                    const rg = document.caretRangeFromPoint(r.left + 41, r.top + dy);
                    const n = rg && rg.startContainer;
                    if (!n || n.nodeType !== 3) continue;
                    const t = n.data.slice(rg.startOffset, rg.startOffset + 30).replace(/^\s+/, '');
                    if (t) return t.replace(/\s+/g, ' ');
                }
                return '';
            });
        const shot = () =>
            page.evaluate(() => {
                const s = window.AppPlayer.getReadingState();
                const vp = document.getElementById('reading-viewport');
                const node = window.AppState.nodes.find((n) => n.nodeType === 'READING');
                return {
                    acuity: s.acuity,
                    fontSize: s.fontSize,
                    page: s.page,
                    totalPages: s.totalPages,
                    nodeAcuity: node.readingAcuity,
                    pageWidth: vp.clientWidth,
                    info: document.getElementById('reading-page-info').textContent
                };
            });
        const fontFor = (acuity) =>
            page.evaluate(
                ([a, ppi]) => window.VissortCore.acuityToFontSizePx(a, 1, ppi) + 'px',
                [acuity, ids.ppi]
            );

        await page.click('#reading-next');
        await settled(1);
        const before = await shot();
        const anchorBefore = await page.evaluate(() => window.VissortCore.readingPageAnchor());
        const textBefore = await topText();
        expect(before.page, 'листание: вторая страница').toBe(1);
        expect(before.fontSize, 'шрифт исходной остроты 0.5').toBe(await fontFor(0.5));
        expect(anchorBefore, 'привязка второй страницы — смещение в тексте').toBeGreaterThan(0);
        expect(textBefore.length, 'начало страницы читается').toBeGreaterThan(9);

        await page.click('#reading-not-see');
        await page.waitForFunction(
            (prev) => {
                const s = window.AppPlayer.getReadingState();
                // Острота меняется сразу, разбивка на страницы — после переформатирования.
                return s && Math.abs(s.acuity - 0.4) < 0.001 && s.totalPages !== prev;
            },
            before.totalPages,
            { timeout: 5000 }
        );
        await settledAny();
        const notSee = await shot();
        const anchorNotSee = await page.evaluate(() => window.VissortCore.readingPageAnchor());
        expect(notSee.nodeAcuity, '«Не вижу»: острота зрения узла −0.1').toBe(0.4);
        expect(notSee.fontSize, '«Не вижу»: текст переформатирован под 0.4').toBe(await fontFor(0.4));
        expect(notSee.totalPages, 'текст перетёк: страниц стало больше').toBeGreaterThan(
            before.totalPages
        );
        // Место в книге сохраняется привязкой к тексту, а не номером страницы.
        expect(anchorNotSee, '«Не вижу»: страница начинается с того же места текста').toBe(
            anchorBefore
        );
        expect(await topText(), '«Не вижу»: страница начинается с тех же слов').toBe(textBefore);
        expect(notSee.info, 'счётчик страниц — по новой раскладке').toContain(
            `Стр. ${notSee.page + 1}`
        );
        expect(before.acuity, 'острота до нажатий').toBe(0.5);

        await page.click('#reading-see-well');
        await page.waitForFunction(
            (prev) => {
                const s = window.AppPlayer.getReadingState();
                return s && Math.abs(s.acuity - 0.5) < 0.001 && s.totalPages !== prev;
            },
            notSee.totalPages,
            { timeout: 5000 }
        );
        await settledAny();
        const seeWell = await shot();
        expect(seeWell.nodeAcuity, '«Вижу хорошо»: острота зрения узла +0.1').toBe(0.5);
        expect(seeWell.fontSize, '«Вижу хорошо»: текст переформатирован под 0.5').toBe(
            await fontFor(0.5)
        );
        // Разрез абзаца под привязку может добавить одну страницу (колонка до
        // привязки заполнена не до конца) — меньше, чем было, страниц не станет.
        expect(seeWell.totalPages, 'страниц снова не меньше, чем было').toBeGreaterThanOrEqual(
            before.totalPages
        );
        expect(
            await page.evaluate(() => window.VissortCore.readingPageAnchor()),
            '«Вижу хорошо»: то же место текста'
        ).toBe(anchorBefore);
        expect(await topText(), '«Вижу хорошо»: страница начинается с тех же слов').toBe(textBefore);

        // 3. Галочка «🖼 Показывать границы рабочего поля» у узла чтения: снята —
        // рамка не рисуется, но рабочее поле то же (запрос владельца 29.12.2026).
        await page.click('#btn-stop-player');
        await page.waitForTimeout(200);
        await page.evaluate((rid) => window.AppEditor.selectNode(rid), ids.rdId);
        await expect(
            page.locator('#inp-field-border'),
            'чек-блок границ в инспекторе чтения'
        ).toBeChecked();
        await page.uncheck('#inp-field-border');
        await page.click('#inp-apply');
        await page.waitForTimeout(300);
        expect(
            await page.evaluate(
                (rid) => window.AppState.nodes.find((n) => n.id === rid).showFieldBorder,
                ids.rdId
            ),
            'чек-блок сохраняется в узле чтения'
        ).toBe(false);

        await page.click('#btn-player');
        await page.waitForFunction(
            () => {
                const s = window.AppPlayer?.getReadingState?.();
                // 90 абзацев + пустая строка в начале текста.
                return s && s.visible && s.paragraphs === 91;
            },
            null,
            { timeout: 10000 }
        );
        await page.waitForTimeout(200);
        const off = await page.evaluate(() => {
            const b = document.getElementById('field-border');
            const zone = document.getElementById('stim-display');
            const vp = document.getElementById('reading-viewport');
            const zr = zone.getBoundingClientRect();
            const vr = vp.getBoundingClientRect();
            return {
                frame: b ? b.style.display : 'absent',
                w: Math.round(vr.width),
                h: Math.round(vr.height),
                left: Math.round(vr.left - zr.left),
                top: Math.round(vr.top - zr.top),
                zoneW: Math.round(zr.width),
                zoneH: Math.round(zr.height)
            };
        });
        expect(off.frame, 'при выключенном чек-блоке рамка не рисуется').toBe('none');
        // Границы поля те же, что при показанной рамке: снятая галочка меняет только
        // видимость линий, геометрия поля (и раскладка текста) остаётся прежней.
        expect([off.w, off.h], 'поле — тот же квадрат со скрытой рамкой').toEqual([
            geo.w,
            geo.h
        ]);
        expect(off.left, 'поле там же по горизонтали').toBe(geo.left);
        expect(off.top, 'поле прижато к верху зоны').toBe(0);
        expect(
            off.w,
            'поле уже зоны (не растянуто на всю зону)'
        ).toBeLessThan(off.zoneW);
        expect(errors, 'без исключений на странице').toEqual([]);
        await page.click('#btn-stop-player');
    });
});

// Границы рабочего поля (запрос владельца 27.12.2026): в режимах «Определение» (узел
// «Стимул») и «Сравнение» рисуется квадрат со стороной «высота зоны стимула минус блок
// ответов» (стрелки направления или «Да / Нет»); чек-блок «🖼 Показывать границы
// рабочего поля» в инспекторе эти границы скрывает.
test.describe('Границы рабочего поля — admin.html', () => {
    test.beforeEach(async ({ page }) => {
        await mockAdminLogin(page);
        await page.goto('/admin.html');
        await page.waitForSelector('#main-layout', { state: 'visible', timeout: 20000 });
    });

    test('▶ «Определение»: квадрат «высота зоны минус блок стрелок», чек-блок скрывает границы', async ({
        page
    }) => {
        const errors = [];
        page.on('pageerror', (e) => errors.push(String(e)));

        const id = await page.evaluate(() => {
            const st = window.AppState;
            st.nodes.length = 0;
            st.connections.length = 0;
            window.AppEditor.createNewNode('STIMULUS', 100, 100);
            const n = st.nodes[0];
            n.isStart = true;
            n.isActive = true;
            n.duration = 8000;
            n.response = 0;
            n.delay1 = 30;
            n.delay2 = 30;
            n.seriesSize = 1;
            n.seriesCount = 1;
            // Сетка положения с линиями + случайное положение стимула: сетка и стимул
            // должны считаться от рабочего поля, а не от зоны целиком.
            n.singleGridEnabled = true;
            n.singleGridX = 2;
            n.singleGridY = 2;
            n.singleGridRandomCell = false;
            n.singleGridShowLines = true;
            n.singleGridFixedRow = 1;
            n.singleGridFixedCol = 0;
            n.singleRandomPos = true;
            window.AppEditor.requestRenderGraph();
            return n.id;
        });
        await page.waitForTimeout(300);

        // Чек-блок границ есть в инспекторе «Определения» и включён по умолчанию
        await expect(page.locator('#inp-field-border'), 'чек-блок границ в инспекторе').toBeChecked();

        await page.click('#btn-player');
        await page.waitForFunction(
            () => {
                const b = document.getElementById('field-border');
                return !!b && b.style.display !== 'none';
            },
            null,
            { timeout: 10000 }
        );
        await page.waitForFunction(() => !!document.querySelector('#stim svg'), null, { timeout: 10000 });

        const box = await page.evaluate(() => {
            const b = document.getElementById('field-border');
            const zone = document.getElementById('stim-display');
            const work = document.getElementById('stim');
            const arrows = document.getElementById('my-response-arrows');
            const svg = document.querySelector('#stim svg');
            const overlay = document.querySelector('#stim .single-grid-overlay');
            if (!b || !zone) return null;
            const br = b.getBoundingClientRect();
            const zr = zone.getBoundingClientRect();
            const kr = arrows ? arrows.getBoundingClientRect() : null;
            const wr = work ? work.getBoundingClientRect() : null;
            const sr = svg ? svg.getBoundingClientRect() : null;
            const orr = overlay ? overlay.getBoundingClientRect() : null;
            return {
                w: Math.round(br.width),
                h: Math.round(br.height),
                left: Math.round(br.left - zr.left),
                top: Math.round(br.top - zr.top),
                zoneW: Math.round(zr.width),
                zoneH: Math.round(zr.height),
                reserve: kr && kr.height > 0 ? Math.round(zr.bottom - kr.top) : 0,
                // Рабочий элемент #stim — та же геометрия, что у рамки.
                work: wr
                    ? {
                          w: Math.round(wr.width),
                          h: Math.round(wr.height),
                          left: Math.round(wr.left - zr.left),
                          top: Math.round(wr.top - zr.top)
                      }
                    : null,
                // Линии сетки накрывают рабочее поле целиком и не выходят за него.
                overlay: orr
                    ? {
                          w: Math.round(orr.width),
                          h: Math.round(orr.height),
                          left: Math.round(orr.left - wr.left),
                          top: Math.round(orr.top - wr.top)
                      }
                    : null,
                // Стимул (со сдвигом сетки/случайности) — внутри рабочего поля.
                stimInside:
                    !!sr &&
                    !!wr &&
                    sr.left >= wr.left - 1 &&
                    sr.top >= wr.top - 1 &&
                    sr.right <= wr.right + 1 &&
                    sr.bottom <= wr.bottom + 1,
                stimTransform: svg ? svg.style.transform || '' : ''
            };
        });
        expect(box.reserve, 'блок стрелок виден и учтён').toBeGreaterThan(0);
        expect(box.w, 'рабочее поле — квадрат').toBe(box.h);
        expect(box.h, 'сторона = высота зоны минус блок стрелок').toBe(box.zoneH - box.reserve);
        expect(box.top, 'квадрат прижат к верху зоны').toBe(0);
        expect(
            Math.abs(box.left - Math.round((box.zoneW - box.h) / 2)),
            'квадрат по центру зоны по горизонтали'
        ).toBeLessThanOrEqual(1);
        expect(box.work, 'рабочий элемент #stim есть').not.toBeNull();
        expect(box.work.w, 'рабочий элемент — тот же квадрат').toBe(box.w);
        expect(box.work.h, 'рабочий элемент — тот же квадрат по высоте').toBe(box.h);
        expect(box.work.left, 'рабочий элемент по центру зоны').toBe(box.left);
        expect(box.work.top, 'рабочий элемент прижат к верху').toBe(0);
        expect(box.overlay, 'линии сетки лежат в рабочем поле').not.toBeNull();
        expect([box.overlay.w, box.overlay.h], 'сетка = размер поля').toEqual([box.work.w, box.work.h]);
        expect([box.overlay.left, box.overlay.top], 'сетка начинается от угла поля').toEqual([0, 0]);
        expect(box.stimInside, 'стимул не выходит за рабочее поле').toBe(true);
        expect(box.stimTransform, 'сдвиг стимула — от сетки поля').toMatch(/^translate\(/);

        await page.click('#btn-stop-player');
        await page.waitForTimeout(200);

        // Выключаем чек-блок → «💾 Применить» → ▶ больше границ не рисует
        await page.uncheck('#inp-field-border');
        await page.click('#inp-apply');
        await page.waitForTimeout(300);
        expect(
            await page.evaluate((nid) => window.AppState.nodes.find((n) => n.id === nid).showFieldBorder, id),
            'чек-блок сохраняется в узле'
        ).toBe(false);

        await page.click('#btn-player');
        await page.waitForFunction(() => !!document.querySelector('#stim svg'), null, { timeout: 10000 });
        const off = await page.evaluate(() => {
            const b = document.getElementById('field-border');
            return b ? b.style.display : 'absent';
        });
        expect(off, 'при выключенном чек-блоке границы не показываются').toBe('none');
        expect(errors, 'без исключений на странице').toEqual([]);
        await page.click('#btn-stop-player');
    });

    // Плоский сценарий (без узлов) не имеет инспектора узла — галочка границ живёт
    // в окне генератора («Режимы» → Чтение) и уходит в params.showFieldBorder.
    test('генератор: галочка «Показывать границы рабочего поля» → params.showFieldBorder', async ({
        page
    }) => {
        const out = await page.evaluate(() => {
            const tt = document.getElementById('gen-training-type');
            const cb = document.getElementById('gen-reading-field-border');
            if (!tt || !cb) return { ui: false };
            tt.value = 'reading';
            const def = window.AppGenerator.buildModeParamsFromUI().showFieldBorder;
            cb.checked = false;
            const off = window.AppGenerator.buildModeParamsFromUI().showFieldBorder;
            cb.checked = true;
            return { ui: true, def, off };
        });
        expect(out.ui, 'галочка есть в окне генератора').toBe(true);
        expect(out.def, 'по умолчанию границы включены').toBe(true);
        expect(out.off, 'снятая галочка уходит в params').toBe(false);
    });

    // Ширина текста чтения в плоском сценарии: «окошко» в окне генератора
    // («Режимы» → Чтение) → params.readingTextWidth (10…110%, шаг 5, по умолчанию 100%).
    test('генератор: ширина текста в % → params.readingTextWidth', async ({ page }) => {
        const out = await page.evaluate(() => {
            const tt = document.getElementById('gen-training-type');
            const inp = document.getElementById('gen-reading-text-width');
            if (!tt || !inp) return { ui: false };
            tt.value = 'reading';
            const def = window.AppGenerator.buildModeParamsFromUI().readingTextWidth;
            inp.value = '65';
            const narrow = window.AppGenerator.buildModeParamsFromUI().readingTextWidth;
            inp.value = '133';
            const tooWide = window.AppGenerator.buildModeParamsFromUI().readingTextWidth;
            inp.value = '3';
            const tooNarrow = window.AppGenerator.buildModeParamsFromUI().readingTextWidth;
            inp.value = '100';
            return {
                ui: true,
                def,
                narrow,
                tooWide,
                tooNarrow,
                min: inp.min,
                max: inp.max,
                step: inp.step
            };
        });
        expect(out.ui, 'окошко ширины текста есть в окне генератора').toBe(true);
        expect([out.min, out.max, out.step], 'диапазон 10…110%, шаг 5').toEqual(['10', '110', '5']);
        expect(out.def, 'по умолчанию 100%').toBe(100);
        expect(out.narrow, '65% уходит в params').toBe(65);
        expect(out.tooWide, 'выше 110% — обрезка до 110%').toBe(110);
        expect(out.tooNarrow, 'ниже 10% — обрезка до 10%').toBe(10);
    });

    // Узел «Чтение» из генератора (граф) получает ту же ширину текста.
    test('генератор: ширина текста переходит в узел «Чтение»', async ({ page }) => {
        const node = await page.evaluate(() => {
            const st = window.AppState;
            st.nodes.length = 0;
            st.connections.length = 0;
            window.AppGenerator.modeParamsToReadingNode({ readingTextWidth: 65 });
            window.AppEditor.requestRenderGraph();
            const n = st.nodes.find((x) => x.nodeType === 'READING');
            return n ? n.readingTextWidth : null;
        });
        expect(node, 'node.readingTextWidth = 65 из окна генератора').toBe(65);
    });
});
