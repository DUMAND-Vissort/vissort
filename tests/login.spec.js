import { test, expect } from '@playwright/test';

test.describe('Login — admin.html', () => {
    test('открывается страница логина', async ({ page }) => {
        await page.goto('/admin.html', { waitUntil: 'domcontentloaded', timeout: 60000 });
        await expect(page).toHaveTitle(/Vissort/);
        await expect(page.locator('#auth-modal')).toBeVisible();
    });

    test('не-админ редиректится на user.html', async ({ page }) => {
        test.skip(!process.env.TEST_EMAIL || !process.env.TEST_PASSWORD, 'TEST_EMAIL/TEST_PASSWORD не заданы');
        await page.goto('/admin.html');
        await page.waitForSelector('#auth-email', { state: 'visible' });

        await page.fill('#auth-email', process.env.TEST_EMAIL || 'test@vissort.com');
        await page.fill('#auth-password', process.env.TEST_PASSWORD || '459188@Rape');
        await page.click('#auth-submit');

        // Не-админа app-auth.js уводит на user.html. Локальный `npx serve` отдаёт чистый URL /user,
        // прод (GitHub Pages) — /user.html, поэтому ждём именно URL, а не подстроку 'user.html'.
        const playerUrl = /\/(user|user\.html)(\?|$)/;
        await page.waitForURL(playerUrl, { timeout: 20000 });
        expect(page.url()).toMatch(playerUrl);

        // Плеер пациента реально отрисовался: кнопка «Игры» есть только в player.html и user.html.
        await expect(page.locator('#btn-games')).toBeVisible({ timeout: 20000 });
    });

    test('неверный пароль — показывается ошибка', async ({ page }) => {
        await page.route('**/auth/v1/**', async (route) => {
            return route.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ error: 'invalid_grant', error_description: 'Invalid login credentials' }) });
        });
        await page.goto('/admin.html', { waitUntil: 'domcontentloaded', timeout: 60000 });
        await page.waitForSelector('#auth-email', { state: 'visible' });

        await page.fill('#auth-email', 'wrong@vissort.com');
        await page.fill('#auth-password', 'wrong-password-123');

        await page.click('#auth-submit');
        // VissortDialog — HTML-модалка, не нативный alert.
        await page.waitForSelector('#vissort-dialog[open]', { timeout: 10000 });
        const msg = await page.textContent('#vd-msg');
        expect(msg).toMatch(/ошибка|error|invalid/i);
        await page.click('#vd-ok');
    });
});
