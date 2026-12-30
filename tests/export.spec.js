// Выгрузка облачных списков в Excel (admin.html): иконочные кнопки шапки 👤 (`#btn-export-users`),
// 🗂 (`#btn-export-scenarios`), 📊 (`#btn-export-results`), 🧾 (`#btn-export-user-results` —
// результаты одного пользователя). Проверяем: кнопки в шапке, скачивание .xlsx
// (профили, сценарии, результаты тренировок одной таблицей с Email и ФИО, результаты одного
// пользователя по введённому имени), содержимое листа (заголовки + строки),
// уведомление при пустом облаке / неизвестном имени, а также новую раскладку шапки —
// скрытая вторая строка и порядок «Открыть → Сохранить».
import { test, expect } from '@playwright/test';
import fs from 'node:fs';

const USERS = [
    { id: 'u-1', email: 'a@test.ru', full_name: 'Иван Иванов', role: 'doctor', created_at: '2026-01-01' },
    { id: 'u-2', email: 'b@test.ru', full_name: 'Пётр Петров', role: 'user', created_at: '2026-01-02' }
];
const SCENARIOS = [
    {
        id: 'sc-1',
        name: 'Сценарий «А»',
        training_type: 'single',
        created_at: '2026-01-03T10:00:00Z',
        updated_at: '2026-01-04T10:00:00Z',
        created_by: 'u-1',
        params: { graph: { nodes: [{ id: 'n1' }] } }
    }
];
const RESULTS = [
    {
        id: 'r-1',
        user_id: 'u-1',
        session_id: 'sess-1',
        node_id: 'user_single',
        response_time_ms: 850,
        is_correct: true,
        distance_m: 0.35,
        created_at: '2026-01-05T10:00:00Z'
    },
    {
        id: 'r-2',
        user_id: 'u-2',
        session_id: 'sess-2',
        node_id: 'user_compare',
        response_time_ms: null,
        is_correct: false,
        distance_m: null,
        created_at: '2026-01-06T11:30:00Z'
    }
];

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
            localStorage.setItem('sb-hzvypwdpdhsjzaclxmbm-auth-token', JSON.stringify(session));
            const fp = 'test-fp';
            sessionStorage.setItem('vissort_fp', fp);
            localStorage.setItem('vissort_device_calib', JSON.stringify({ [fp]: { ppi: 96, focalLengthPx: 700 } }));
        },
        [fakeSession]
    );
}

async function mockCloud(page, { users = USERS, scenarios = SCENARIOS, results = RESULTS } = {}) {
    // Общая заглушка — раньше конкретных (Playwright берёт последний совпавший маршрут).
    await page.route('**/rest/v1/**', (route) =>
        route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([]) })
    );
    await page.route('**/rest/v1/profiles**', (route) =>
        route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(users) })
    );
    await page.route('**/rest/v1/scenarios**', (route) =>
        route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(scenarios) })
    );
    await page.route('**/rest/v1/test_results**', (route) =>
        route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(results) })
    );
}

// Распаковать скачанный .xlsx в браузере (JSZip подключён в admin.html) и вернуть sheet1.xml.
async function readSheetXml(page, download) {
    const filePath = await download.path();
    const bytes = Array.from(fs.readFileSync(filePath));
    return page.evaluate(async (arr) => {
        const zip = await window.JSZip.loadAsync(new Uint8Array(arr));
        return zip.file('xl/worksheets/sheet1.xml').async('string');
    }, bytes);
}

test.describe('Экспорт списков в Excel — admin.html', () => {
    test.beforeEach(async ({ page }) => {
        await mockAdminLogin(page);
        await mockCloud(page);
        await page.goto('/admin.html');
        await page.waitForSelector('#main-layout', { state: 'visible', timeout: 20000 });
    });

    test('кнопки «Пользователи», «Сценарии», «Результаты» и «Результаты пользователя» видны в шапке', async ({
        page
    }) => {
        await expect(page.locator('#btn-export-users')).toBeVisible();
        await expect(page.locator('#btn-export-scenarios')).toBeVisible();
        await expect(page.locator('#btn-export-results')).toBeVisible();
        await expect(page.locator('#btn-export-user-results')).toBeVisible();
    });

    test('кнопки выгрузки — иконочные, размером как остальные кнопки шапки', async ({ page }) => {
        const boxes = await page.evaluate(() => {
            const ids = [
                'btn-save',
                'btn-library',
                'btn-export-users',
                'btn-export-scenarios',
                'btn-export-results',
                'btn-export-user-results'
            ];
            return ids.map((id) => {
                const el = document.getElementById(id);
                const r = el.getBoundingClientRect();
                return {
                    id,
                    w: Math.round(r.width),
                    h: Math.round(r.height),
                    icon: el.classList.contains('btn-icon'),
                    text: el.textContent.trim()
                };
            });
        });
        const ref = boxes[0];
        for (const b of boxes.slice(1)) {
            expect(b.icon, b.id + ' — класс btn-icon').toBe(true);
            expect(b.h, b.id + ' — высота как у остальных кнопок').toBe(ref.h);
            expect(b.w, b.id + ' — ширина как у иконочных кнопок шапки').toBeLessThanOrEqual(ref.w + 2);
            expect([...b.text].length, b.id + ' — одна иконка без подписи').toBeLessThanOrEqual(2);
        }
    });

    test('вторая строка шапки (Диоптрии/Возраст) скрыта', async ({ page }) => {
        await expect(page.locator('#protocol-panel')).toBeHidden();
    });

    test('порядок в шапке: Открыть (Библиотека) → Сохранить', async ({ page }) => {
        const open = await page.locator('#btn-library').boundingBox();
        const save = await page.locator('#btn-save').boundingBox();
        expect(open, 'кнопка Открыть на месте').not.toBeNull();
        expect(save, 'кнопка Сохранить на месте').not.toBeNull();
        expect(open.x, 'Открыть левее Сохранить').toBeLessThan(save.x);
    });

    test('«Пользователи» → .xlsx с профилями из облака', async ({ page }) => {
        const [download] = await Promise.all([page.waitForEvent('download'), page.click('#btn-export-users')]);
        expect(download.suggestedFilename()).toMatch(/^Пользователи_\d{4}-\d{2}-\d{2}\.xlsx$/);
        const xml = await readSheetXml(page, download);
        expect(xml).toContain('Email');
        expect(xml).toContain('ФИО');
        expect(xml).toContain('Роль');
        expect(xml).toContain('a@test.ru');
        expect(xml).toContain('Иван Иванов');
        expect(xml).toContain('b@test.ru');
        // 1 заголовок + 2 строки данных
        expect(xml).toContain('<row r="3">');
        expect(xml).not.toContain('<row r="4">');
    });

    test('«Сценарии» → .xlsx с параметрами сценария (JSON)', async ({ page }) => {
        const [download] = await Promise.all([page.waitForEvent('download'), page.click('#btn-export-scenarios')]);
        expect(download.suggestedFilename()).toMatch(/^Сценарии_\d{4}-\d{2}-\d{2}\.xlsx$/);
        const xml = await readSheetXml(page, download);
        expect(xml).toContain('Название');
        expect(xml).toContain('Параметры (JSON)');
        expect(xml).toContain('Сценарий «А»');
        expect(xml).toContain('single');
        expect(xml).toContain('{&quot;graph&quot;:{&quot;nodes&quot;:[{&quot;id&quot;:&quot;n1&quot;}]}}');
    });

    test('«Результаты» → .xlsx: все результаты одной таблицей с Email и ФИО', async ({ page }) => {
        const [download] = await Promise.all([page.waitForEvent('download'), page.click('#btn-export-results')]);
        expect(download.suggestedFilename()).toMatch(/^Результаты_\d{4}-\d{2}-\d{2}\.xlsx$/);
        const xml = await readSheetXml(page, download);
        // Заголовки объединённой таблицы
        expect(xml).toContain('Дата и время');
        expect(xml).toContain('Email');
        expect(xml).toContain('ФИО');
        expect(xml).toContain('Сессия');
        expect(xml).toContain('Узел');
        expect(xml).toContain('Время реакции (мс)');
        expect(xml).toContain('Верно');
        expect(xml).toContain('Дистанция (м)');
        // Строки двух разных пользователей с подставленными Email/ФИО
        expect(xml).toContain('a@test.ru');
        expect(xml).toContain('Иван Иванов');
        expect(xml).toContain('user_single');
        expect(xml).toContain('b@test.ru');
        expect(xml).toContain('Пётр Петров');
        expect(xml).toContain('user_compare');
        // 1 заголовок + 2 записи
        expect(xml).toContain('<row r="3">');
        expect(xml).not.toContain('<row r="4">');
    });

    test('«Результаты пользователя» → спрашивает имя и скачивает .xlsx только этого пользователя', async ({ page }) => {
        await page.click('#btn-export-user-results');
        const dialog = page.locator('#vissort-dialog');
        await expect(dialog).toBeVisible();
        await expect(page.locator('#vd-input')).toBeVisible();
        await page.fill('#vd-input', 'b@test.ru');
        const [download] = await Promise.all([page.waitForEvent('download'), page.click('#vd-ok')]);
        expect(download.suggestedFilename()).toMatch(/^Результаты_Пётр Петров_\d{4}-\d{2}-\d{2}\.xlsx$/);
        const xml = await readSheetXml(page, download);
        expect(xml).toContain('b@test.ru');
        expect(xml).toContain('Пётр Петров');
        expect(xml).toContain('user_compare');
        // Чужих результатов в файле нет
        expect(xml).not.toContain('a@test.ru');
        expect(xml).not.toContain('user_single');
        // 1 заголовок + 1 запись
        expect(xml).toContain('<row r="2">');
        expect(xml).not.toContain('<row r="3">');
    });

    test('«Результаты пользователя»: поиск по части ФИО', async ({ page }) => {
        await page.click('#btn-export-user-results');
        await expect(page.locator('#vd-input')).toBeVisible();
        await page.fill('#vd-input', 'иван');
        const [download] = await Promise.all([page.waitForEvent('download'), page.click('#vd-ok')]);
        expect(download.suggestedFilename()).toMatch(/^Результаты_Иван Иванов_\d{4}-\d{2}-\d{2}\.xlsx$/);
        const xml = await readSheetXml(page, download);
        expect(xml).toContain('a@test.ru');
        expect(xml).toContain('user_single');
        expect(xml).not.toContain('Пётр Петров');
    });

    test('«Результаты пользователя»: неизвестное имя → уведомление, файл не скачивается', async ({ page }) => {
        let downloaded = false;
        page.on('download', () => (downloaded = true));
        await page.click('#btn-export-user-results');
        await expect(page.locator('#vd-input')).toBeVisible();
        await page.fill('#vd-input', 'нет такого пользователя');
        await page.click('#vd-ok');
        await expect(page.locator('#vd-msg')).toContainText('Пользователь не найден');
        await page.click('#vd-ok');
        expect(downloaded, 'файл не должен скачиваться').toBe(false);
    });

    test('«Результаты пользователя»: отмена ввода → файл не скачивается', async ({ page }) => {
        let downloaded = false;
        page.on('download', () => (downloaded = true));
        await page.click('#btn-export-user-results');
        await expect(page.locator('#vd-input')).toBeVisible();
        await page.click('#vd-cancel');
        await expect(page.locator('#vissort-dialog')).toBeHidden();
        expect(downloaded, 'файл не должен скачиваться').toBe(false);
    });

    test('«Результаты» при пустом облаке → уведомление, файл не скачивается', async ({ page }) => {
        await mockCloud(page, { results: [] });
        await page.reload();
        await page.waitForSelector('#main-layout', { state: 'visible', timeout: 20000 });
        let downloaded = false;
        page.on('download', () => (downloaded = true));
        await page.click('#btn-export-results');
        await expect(page.locator('#vissort-dialog')).toBeVisible();
        await expect(page.locator('#vd-msg')).toContainText('нет результатов тренировок');
        await page.click('#vd-ok');
        expect(downloaded, 'файл не должен скачиваться').toBe(false);
    });

    test('пустое облако → уведомление, файл не скачивается', async ({ page }) => {
        await mockCloud(page, { users: [], scenarios: [] });
        await page.reload();
        await page.waitForSelector('#main-layout', { state: 'visible', timeout: 20000 });
        let downloaded = false;
        page.on('download', () => (downloaded = true));
        await page.click('#btn-export-users');
        await expect(page.locator('#vissort-dialog')).toBeVisible();
        await expect(page.locator('#vd-msg')).toContainText('нет пользователей');
        await page.click('#vd-ok');
        expect(downloaded, 'файл не должен скачиваться').toBe(false);
    });
});
