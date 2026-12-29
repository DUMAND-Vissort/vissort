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
            name: 'Test reading scenario',
            training_type: 'reading',
            params: {
                trainingType: 'reading',
                text: 'Первое предложение текста.\nВторое предложение.\nТретье предложение для чтения.\nЧетвёртое предложение тоже есть.\nПятое предложение завершает блок.',
                textColor: { r: 0, g: 0, b: 0 },
                bgMode: 'solid',
                bgColor: { r: 255, g: 255, b: 255 },
                readingDistance: 1,
                readingLineHeight: 2,
                readingLetterSpacing: 1.5,
                ppi: 96,
                duration: 600000,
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

test.describe('Reading — player.html', () => {
    test.beforeEach(async ({ page }) => {
        await mockUserLogin(page);
        await page.goto('/player.html');
        await killOnboarding(page);
        await page.waitForSelector('#btn-player', { state: 'visible', timeout: 15000 });
    });

    test('страница плеера загружается для чтения', async ({ page }) => {
        await expect(page).toHaveTitle(/Vissort/);
        await expect(page.locator('#btn-player')).toBeVisible();
    });

    test('старт открывает viewport чтения', async ({ page }) => {
        await page.waitForFunction(
            () => {
                const b = document.getElementById('btn-player');
                return b && !b.disabled;
            },
            { timeout: 15000 }
        );

        await page.click('#btn-player');

        // Ждём, что reading-viewport стал видимым
        await page.waitForFunction(
            () => {
                const v = document.getElementById('reading-viewport');
                return v && getComputedStyle(v).display === 'block';
            },
            { timeout: 15000 }
        );

        const viewportVisible = await page.evaluate(() => {
            const v = document.getElementById('reading-viewport');
            return v && getComputedStyle(v).display === 'block';
        });
        expect(viewportVisible).toBeTruthy();
    });

    test('текст из сценария отображается', async ({ page }) => {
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
                const c = document.getElementById('reading-content');
                return c && c.textContent.trim().length > 0;
            },
            { timeout: 15000 }
        );

        const content = await page.evaluate(() => {
            return document.getElementById('reading-content')?.textContent || '';
        });

        expect(content).toContain('Первое предложение');
        expect(
            await page.evaluate(() => getComputedStyle(document.getElementById('reading-content')).textAlign),
            'текст чтения по ширине (слева и справа)'
        ).toBe('justify');
        expect(
            await page.evaluate(() => getComputedStyle(document.getElementById('reading-content')).hyphens),
            'переносы слов включены'
        ).toBe('auto');
        // Межстрочный и межзнаковый интервал из параметров сценария (множители).
        const spacing = await page.evaluate(() => {
            const cs = getComputedStyle(document.getElementById('reading-content'));
            const fs = parseFloat(cs.fontSize);
            return {
                line: Math.round((parseFloat(cs.lineHeight) / fs) * 100) / 100,
                letter: Math.round((parseFloat(cs.letterSpacing) / fs) * 100) / 100
            };
        });
        expect(spacing.line, 'межстрочный интервал из сценария (2.0)').toBe(2);
        expect(spacing.letter, 'межзнаковый интервал из сценария (1.5 → 0.15 кегля)').toBe(0.15);
    });

    // Запрос владельца 29.12.2026: рабочее поле (квадрат над панелью листания) и в
    // плеере пациента, как в ▶ редактора; плюс пустая строка в начале текста.
    test('рабочее поле чтения — квадрат над панелью листания, текст с пустой строки', async ({
        page
    }) => {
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
                const v = document.getElementById('reading-viewport');
                return v && getComputedStyle(v).display === 'block';
            },
            { timeout: 15000 }
        );

        const read = await page.evaluate(() => {
            const b = document.getElementById('field-border');
            const zone = document.getElementById('stim-display');
            const vp = document.getElementById('reading-viewport');
            const tb = document.getElementById('reading-toolbar');
            const cnt = document.getElementById('reading-content');
            const zr = zone.getBoundingClientRect();
            const vr = vp.getBoundingClientRect();
            const br = b ? b.getBoundingClientRect() : null;
            const tr = tb.getBoundingClientRect();
            return {
                frame: b ? b.style.display : 'absent',
                frameZ: b ? parseInt(b.style.zIndex || '0', 10) : 0,
                w: Math.round(vr.width),
                h: Math.round(vr.height),
                fw: br ? Math.round(br.width) : 0,
                fh: br ? Math.round(br.height) : 0,
                top: Math.round(vr.top - zr.top),
                aboveToolbar: Math.round(tr.top - vr.bottom),
                zoneW: Math.round(zr.width),
                firstBlank: (cnt.querySelector('p')?.textContent || '').trim() === '',
                firstLine: Math.round(cnt.querySelector('p')?.getBoundingClientRect().height || 0),
                lineH: Math.round(parseFloat(getComputedStyle(cnt).lineHeight) || 0)
            };
        });

        expect(read.frame, 'рамка рабочего поля видна').toBe('block');
        expect(read.h, 'поле чтения — квадрат').toBe(read.w);
        expect([read.fw, read.fh], 'рамка совпадает с полем').toEqual([read.w, read.h]);
        expect(read.frameZ, 'рамка поверх текста').toBeGreaterThan(10);
        expect(read.top, 'поле прижато к верху зоны').toBe(0);
        expect(read.aboveToolbar, 'поле заканчивается над панелью листания').toBeGreaterThanOrEqual(
            -2
        );
        expect(read.w, 'поле уже зоны').toBeLessThanOrEqual(read.zoneW);
        expect(read.firstBlank, 'первая строка текста пустая').toBe(true);
        expect(
            Math.abs(read.firstLine - read.lineH),
            'пустая строка ровно в одну строку текста'
        ).toBeLessThanOrEqual(2);
    });

    // Плоский сценарий (без узлов) не имеет инспектора узла: галочка «🖼 Показывать
    // границы рабочего поля» живёт в окне генератора и уходит в params.showFieldBorder.
    // Галочка прячет только рамку: рабочее поле при снятой галочке то же.
    test('плоский сценарий: showFieldBorder в params управляет рамкой поля', async ({ page }) => {
        const frame = async (flag) => {
            await page.evaluate((f) => {
                window.PlayerReadingMode.start({
                    mode: 'flat',
                    text: 'Первое предложение. Второе предложение.',
                    textColor: { r: 0, g: 0, b: 0 },
                    showFieldBorder: f
                });
            }, flag);
            await page.waitForTimeout(250);
            return page.evaluate(() => {
                const b = document.getElementById('field-border');
                const vp = document.getElementById('reading-viewport');
                const vr = vp.getBoundingClientRect();
                return {
                    frame: b ? b.style.display : 'absent',
                    w: Math.round(vr.width),
                    h: Math.round(vr.height)
                };
            });
        };
        const on = await frame(undefined);
        expect(on.frame, 'без параметра границы включены').toBe('block');
        const off = await frame(false);
        expect(off.frame, 'снятая галочка убирает рамку').toBe('none');
        expect([off.w, off.h], 'поле со скрытой рамкой — прежний квадрат').toEqual([
            on.w,
            on.h
        ]);
        expect(off.h, 'поле по-прежнему квадрат').toBe(off.w);
        expect((await frame(true)).frame, 'включённая галочка возвращает рамку').toBe('block');
    });

    // Абзацы отделяются пустой строкой (запрос владельца 29.12.2026): отступ между
    // абзацами равен одной строке текста — так же, как пустая строка в начале.
    test('абзацы отделяются пустой строкой', async ({ page }) => {
        await page.evaluate(() => {
            window.PlayerReadingMode.start({
                mode: 'flat',
                text: 'Первый абзац книги.\nВторой абзац книги.',
                textColor: { r: 0, g: 0, b: 0 }
            });
        });
        await page.waitForTimeout(250);
        const gap = await page.evaluate(() => {
            const cnt = document.getElementById('reading-content');
            const pars = cnt.querySelectorAll('p[data-read="1"]');
            const a = pars[0] ? pars[0].getBoundingClientRect() : null;
            const b = pars[1] ? pars[1].getBoundingClientRect() : null;
            return {
                count: pars.length,
                gap: a && b ? Math.round(b.top - a.bottom) : -1,
                lineH: Math.round(parseFloat(getComputedStyle(cnt).lineHeight) || 0)
            };
        });
        expect(gap.count, 'оба абзаца отрисованы').toBe(2);
        expect(gap.gap, 'между абзацами есть отступ').toBeGreaterThan(0);
        expect(Math.abs(gap.gap - gap.lineH), 'отступ = одна строка текста').toBeLessThanOrEqual(2);
    });

    // Запрос владельца 29.12.2026: ширина текста в процентах от ширины рабочего поля —
    // 110% это во всю ширину поля, 100% (по умолчанию) — по 5% поля с каждой стороны,
    // минимум 10%, шаг 5%; уменьшение симметрично относительно вертикальной оси поля.
    test('ширина текста в процентах от поля: 110% = во всю ширину, меньше — симметрично', async ({
        page
    }) => {
        const geo = async (pct) => {
            await page.evaluate((p) => {
                window.PlayerReadingMode.start({
                    mode: 'flat',
                    text: 'Первое предложение. Второе предложение.',
                    textColor: { r: 0, g: 0, b: 0 },
                    readingTextWidth: p
                });
            }, pct);
            await page.waitForTimeout(250);
            return page.evaluate(() => {
                const vp = document.getElementById('reading-viewport');
                const cnt = document.getElementById('reading-content');
                const cs = getComputedStyle(cnt);
                return {
                    field: vp.clientWidth,
                    col: parseFloat(cnt.style.columnWidth) || 0,
                    gap: parseFloat(cnt.style.columnGap) || 0,
                    pl: parseFloat(cs.paddingLeft) || 0,
                    pr: parseFloat(cs.paddingRight) || 0
                };
            });
        };

        const full = await geo(110);
        expect(Math.abs(full.col - full.field), '110% — текст во всю ширину поля').toBeLessThanOrEqual(1);
        expect([full.pl, full.pr], '110% — полей по бокам нет').toEqual([0, 0]);

        const def = await geo(undefined);
        expect(
            Math.abs(def.col - def.field * (100 / 110)),
            'по умолчанию 100% — текст уже поля'
        ).toBeLessThanOrEqual(1);
        expect(Math.abs(def.pl - def.pr), 'поля слева и справа равны').toBeLessThanOrEqual(1);
        expect(def.pl, 'по умолчанию есть отступ с боков').toBeGreaterThan(0);

        const narrow = await geo(40);
        expect(
            Math.abs(narrow.col - narrow.field * (40 / 110)),
            '40% — ширина текста = поле * 40/110'
        ).toBeLessThanOrEqual(1);
        expect(Math.abs(narrow.pl - narrow.pr), 'уменьшение симметрично оси поля').toBeLessThanOrEqual(1);
        expect(narrow.pl, 'уже текст — больше поле сбоку').toBeGreaterThan(def.pl);
        expect(
            Math.abs(narrow.col + narrow.gap - narrow.field),
            'шаг колонки остаётся равен ширине поля (страница = поле)'
        ).toBeLessThanOrEqual(1);

        const min = await geo(5);
        expect(
            Math.abs(min.col - min.field * (10 / 110)),
            'ниже минимума — 10% от поля'
        ).toBeLessThanOrEqual(1);
    });

    // Запрос владельца 29.12.2026: в тексте книг из интернета остаются HTML-коды
    // (`<ul><a name="3"></a><h2>`) — снимаются и при импорте, и при показе текста.
    test('HTML-коды книги снимаются — в ядре и в области чтения', async ({ page }) => {
        const plain = await page.evaluate(() => {
            const s = window.VissortCore.stripHtml;
            return {
                tags: s('<ul><a name="3"></a><h2>Глава 1</h2><li>Пункт</li></ul>Текст&nbsp;дальше'),
                escaped: s('&lt;p&gt;Абзац&lt;/p&gt;'),
                math: s('a < b и c > d')
            };
        });
        expect(plain.tags, 'теги сняты, сущности развёрнуты').toBe(
            'Глава 1\nПункт\n\nТекст дальше'
        );
        expect(plain.escaped.trim(), 'спрятанные &lt;p&gt; — тоже теги').toBe('Абзац');
        expect(plain.math, 'сравнение «a < b» в тексте цело').toBe('a < b и c > d');

        await page.evaluate(() => {
            window.PlayerReadingMode.start({
                text: '<ul><a name="3"></a><h2>Глава</h2><li>Строка списка</li></ul>Тело&nbsp;текста.',
                textColor: { r: 0, g: 0, b: 0 }
            });
        });
        const shown = await page.evaluate(() => {
            const c = document.getElementById('reading-content');
            return {
                text: c ? c.textContent : '',
                pars: c ? Array.from(c.querySelectorAll('p')).map((p) => p.textContent) : []
            };
        });
        expect(shown.text, 'в области чтения нет угловых скобок разметки').not.toContain('<');
        expect(shown.pars, 'строка списка стала абзацем').toContain('Строка списка');
        expect(shown.pars, 'текст абзаца сохранён').toContain('Тело текста.');
    });

    test('toolbar чтения видим при активном чтении', async ({ page }) => {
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
                const t = document.getElementById('reading-toolbar');
                return t && getComputedStyle(t).display === 'flex';
            },
            { timeout: 15000 }
        );

        const toolbarVisible = await page.evaluate(() => {
            const t = document.getElementById('reading-toolbar');
            return t && getComputedStyle(t).display === 'flex';
        });
        expect(toolbarVisible).toBeTruthy();
    });

    test('кнопка Закончить закрывает чтение', async ({ page }) => {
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
                const t = document.getElementById('reading-toolbar');
                return t && getComputedStyle(t).display === 'flex';
            },
            { timeout: 15000 }
        );

        // Нажимаем Закончить
        await page.click('#reading-finish');
        await page.waitForTimeout(800);

        // Viewport скрыт
        const viewportHidden = await page.evaluate(() => {
            const v = document.getElementById('reading-viewport');
            return !v || getComputedStyle(v).display === 'none';
        });
        expect(viewportHidden).toBeTruthy();
    });
});
