// Тесты сборки книги Excel (vissort-core.js): XML-части .xlsx без внешних библиотек.
// Проверяем ссылки ячеек, экранирование, типы (строка/число/объект → JSON),
// состав частей книги и переход столбцов A…Z → AA.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSandbox } from './helpers/sandbox.mjs';

const sb = createSandbox({ now: 0 }).loadCore();
const Core = sb.sandbox.VissortCore;

test('xlsxColName: A…Z, затем AA, AB', () => {
    assert.equal(Core.xlsxColName(0), 'A');
    assert.equal(Core.xlsxColName(25), 'Z');
    assert.equal(Core.xlsxColName(26), 'AA');
    assert.equal(Core.xlsxColName(27), 'AB');
    assert.equal(Core.xlsxColName(51), 'AZ');
    assert.equal(Core.xlsxColName(52), 'BA');
});

test('xlsxSheetName: запрещённые символы вырезаны, длина ≤ 31, пустое → Лист1', () => {
    assert.equal(Core.xlsxSheetName('Пользователи'), 'Пользователи');
    assert.equal(Core.xlsxSheetName('a/b:c*d?e[f]g\\h'), 'a b c d e f g h');
    assert.equal(Core.xlsxSheetName(''), 'Лист1');
    assert.equal(Core.xlsxSheetName(null), 'Лист1');
    assert.equal(Core.xlsxSheetName('x'.repeat(50)).length, 31);
});

test('xlsxFiles: обязательные части книги на месте', () => {
    const files = sb.plain(Core.xlsxFiles('Сценарии', ['Название'], [['Тест']]));
    const paths = Object.keys(files).sort();
    assert.deepEqual(paths, [
        '[Content_Types].xml',
        '_rels/.rels',
        'xl/_rels/workbook.xml.rels',
        'xl/styles.xml',
        'xl/workbook.xml',
        'xl/worksheets/sheet1.xml'
    ]);
    assert.match(files['[Content_Types].xml'], /spreadsheetml\.sheet\.main\+xml/);
    assert.match(files['_rels/.rels'], /Target="xl\/workbook\.xml"/);
    assert.match(files['xl/workbook.xml'], /<sheet name="Сценарии" sheetId="1" r:id="rId1"\/>/);
    assert.match(files['xl/_rels/workbook.xml.rels'], /Target="worksheets\/sheet1\.xml"/);
    assert.match(files['xl/_rels/workbook.xml.rels'], /Target="styles\.xml"/);
});

test('xlsxFiles: заголовок жирный (s=1), строки — inlineStr, ссылки ячеек по столбцам', () => {
    const files = sb.plain(
        Core.xlsxFiles('Лист', ['Email', 'Возраст'], [['a@b.c', 42], ['d@e.f', 7]])
    );
    const sheet = files['xl/worksheets/sheet1.xml'];
    assert.match(sheet, /<dimension ref="A1:B3"\/>/);
    assert.match(sheet, /<row r="1"><c r="A1" s="1" t="inlineStr"><is><t xml:space="preserve">Email<\/t><\/is><\/c>/);
    assert.match(sheet, /<c r="B1" s="1" t="inlineStr"><is><t xml:space="preserve">Возраст<\/t><\/is><\/c>/);
    assert.match(sheet, /<c r="A2" t="inlineStr"><is><t xml:space="preserve">a@b\.c<\/t><\/is><\/c>/);
    assert.match(sheet, /<c r="B2"><v>42<\/v><\/c>/, 'число остаётся числом');
    assert.match(sheet, /<row r="3"><c r="A3" t="inlineStr"><is><t xml:space="preserve">d@e\.f<\/t><\/is><\/c>/);
    assert.match(sheet, /<c r="B3"><v>7<\/v><\/c>/);
});

test('xlsxFiles: экранирование XML и контрольных символов, объекты → JSON, пустые ячейки пропущены', () => {
    const files = sb.plain(
        Core.xlsxFiles('Лист', ['A', 'B', 'C'], [['<b>&"\'</b>', { n: 1 }, null], ['x\u0007y', true, undefined]])
    );
    const sheet = files['xl/worksheets/sheet1.xml'];
    assert.match(sheet, /&lt;b&gt;&amp;&quot;&apos;&lt;\/b&gt;/);
    assert.doesNotMatch(sheet, /\u0007/);
    assert.match(sheet, /\{&quot;n&quot;:1\}/, 'объект сериализован в JSON');
    assert.match(sheet, /<c r="B3" t="b"><v>1<\/v><\/c>/, 'boolean → t="b"');
    // пустые значения не дают ячеек: в строке 2 только A и B
    assert.match(sheet, /<row r="2"><c r="A2" t="inlineStr">.*<\/c><c r="B2" t="inlineStr">.*<\/c><\/row>/);
});

test('xlsxFiles: ширины столбцов в <cols> в пределах 10…60', () => {
    const files = sb.plain(Core.xlsxFiles('Лист', ['a'], [['x'.repeat(200)], ['yy']]));
    const sheet = files['xl/worksheets/sheet1.xml'];
    assert.match(sheet, /<cols><col min="1" max="1" width="60" customWidth="1"\/><\/cols>/);
});

test('xlsxFiles: пустые данные не ломают книгу', () => {
    const files = sb.plain(Core.xlsxFiles('Лист', [], []));
    assert.match(files['xl/worksheets/sheet1.xml'], /<sheetData><\/sheetData>/);
    assert.doesNotMatch(files['xl/worksheets/sheet1.xml'], /<dimension/);
});

test('xlsxObjectsToRows: порядок ключей задаёт столбцы, отсутствующее поле → null', () => {
    const rows = sb.plain(
        Core.xlsxObjectsToRows([{ email: 'a@b.c', id: '1', extra: 'x' }, { id: '2' }], ['email', 'full_name', 'id'])
    );
    assert.deepEqual(rows, [
        ['a@b.c', null, '1'],
        [null, null, '2']
    ]);
});
