// Тесты ширины текста чтения (vissort-core.js): процент от ширины рабочего поля.
// 110% — текст во всю ширину поля, 100% (по умолчанию) — по 5% поля слева и справа,
// минимум 10%, шаг 5%; уменьшение симметрично относительно вертикальной оси поля.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSandbox } from './helpers/sandbox.mjs';

const sb = createSandbox({ now: 0 }).loadCore();
const Core = sb.sandbox.VissortCore;

// Заглушки DOM: setupReadingColumns/readingColumns читают только clientWidth и style.
function makePair(F) {
    return { vp: { clientWidth: F }, cnt: { style: {} } };
}

test('readingTextWidthPct: диапазон 10…110 с шагом 5, мусор → 100', () => {
    assert.equal(Core.readingTextWidthPct(undefined), 100, 'по умолчанию 100%');
    assert.equal(Core.readingTextWidthPct(null), 100);
    assert.equal(Core.readingTextWidthPct('abc'), 100);
    assert.equal(Core.readingTextWidthPct(110), 110);
    assert.equal(Core.readingTextWidthPct(10), 10);
    assert.equal(Core.readingTextWidthPct(5), 10, 'ниже минимума → 10%');
    assert.equal(Core.readingTextWidthPct(500), 110, 'выше максимума → 110%');
    assert.equal(Core.readingTextWidthPct(52), 50, 'шаг 5%');
    assert.equal(Core.readingTextWidthPct('75'), 75);
});

test('readingColumns: 110% — во всю ширину поля, полей нет, шаг колонки = поле', () => {
    const { vp, cnt } = makePair(600);
    const g = sb.plain(Core.readingColumns(vp, cnt, 110));
    assert.equal(g.width, 600);
    assert.equal(g.margin, 0);
    assert.equal(cnt.style.paddingLeft, '0px');
    assert.equal(cnt.style.paddingRight, '0px');
    assert.equal(cnt.style.columnWidth, '600px');
    assert.equal(cnt.style.columnGap, '0px');
    assert.equal(cnt._textWidthPct, 110);
});

test('readingColumns: 100% — текст уже поля, поля слева и справа равны (симметрия)', () => {
    const { vp, cnt } = makePair(550);
    const g = Core.readingColumns(vp, cnt, undefined);
    assert.equal(g.pct, 100);
    assert.ok(Math.abs(g.width - (550 * 100) / 110) < 1e-9, 'ширина = поле * 100/110');
    assert.ok(Math.abs(g.margin - (550 - g.width) / 2) < 1e-9, 'поля симметричны');
    assert.equal(parseFloat(cnt.style.paddingLeft), parseFloat(cnt.style.paddingRight));
    assert.ok(
        Math.abs(parseFloat(cnt.style.columnWidth) + parseFloat(cnt.style.columnGap) - 550) < 1e-9,
        'шаг колонки остаётся равен ширине поля — страница = поле'
    );
});

test('readingColumns: уменьшение ширины симметрично и не меняет шаг страницы', () => {
    const F = 800;
    const wide = makePair(F);
    Core.readingColumns(wide.vp, wide.cnt, 100);
    const narrow = makePair(F);
    Core.readingColumns(narrow.vp, narrow.cnt, 40);
    const mw = parseFloat(wide.cnt.style.paddingLeft);
    const mn = parseFloat(narrow.cnt.style.paddingLeft);
    assert.ok(mn > mw, 'уже текст — шире поля по бокам');
    assert.equal(parseFloat(narrow.cnt.style.paddingLeft), parseFloat(narrow.cnt.style.paddingRight));
    assert.ok(
        Math.abs(parseFloat(narrow.cnt.style.columnWidth) - (F * 40) / 110) < 1e-9,
        'ширина = поле * pct/110'
    );
    assert.ok(
        Math.abs(parseFloat(narrow.cnt.style.columnWidth) + parseFloat(narrow.cnt.style.columnGap) - F) <
            1e-9,
        'шаг колонки = поле'
    );
    // Поле нулевой ширины — раскладки нет, ничего не портим.
    const zero = makePair(0);
    assert.equal(Core.readingColumns(zero.vp, zero.cnt, 100), null);
});
