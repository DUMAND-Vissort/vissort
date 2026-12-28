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
