// Тесты универсального движка воспроизведения (player-engine.js).
// Хост подменяется детерминированным: виртуальные часы, фиксированный random,
// запись рендеров/событий/результатов. Ни DOM, ни настоящих таймеров.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSandbox } from './helpers/sandbox.mjs';

const sb = createSandbox({ now: 0 }).loadCore().loadStimulus().loadEngine();
const Core = sb.sandbox.VissortCore;
const S = sb.sandbox.VissortStimulus;
const PE = sb.sandbox.PlayerEngine;

const DIR = Core.DIR;

function makeHost(opts = {}) {
    const renders = [];
    const events = [];
    const saved = [];
    const voices = [];
    let hidden = 0;
    let turn = 0;
    const seq = opts.random || [0, 0.3, 0.6, 0.9];
    const host = {
        now: () => sb.clock.now,
        schedule: (fn, ms) => sb.schedule(fn, ms),
        cancel: (id) => sb.cancel(id),
        raf: (fn) => sb.raf(fn),
        cancelRaf: (id) => sb.cancelRaf(id),
        random: () => seq[turn++ % seq.length],
        metrics: () => ({ acuity: 1, distanceM: 1, ppi: 96 }),
        render: (v) => renders.push(v),
        hide: () => {
            hidden++;
        },
        voice: (k) => voices.push(k),
        save: (r) => saved.push(r),
        onEvent: (type, payload) => events.push(Object.assign({ type }, payload))
    };
    return {
        host,
        renders,
        events,
        saved,
        voices,
        get hidden() {
            return hidden;
        },
        eventTypes: () => events.map((e) => e.type)
    };
}

function staticProgram(over = {}) {
    return Object.assign(
        {
            id: 'flat',
            params: {},
            isActive: true,
            seriesSize: 2,
            duration: 5,
            response: 0,
            stimType: 'LETTER_E',
            stimR: 255,
            stimG: 255,
            stimB: 255,
            bgR: 0,
            bgG: 0,
            bgB: 0
        },
        over
    );
}

function frameSpec(over = {}) {
    return Object.assign(
        {
            lifecycle: { delay1: 0.5, duration: 1, responseTime: 0, delay2: 0 },
            stim: { startD: 0, endD: 2, startBright: 100, endBright: 100, startSize: 100, endSize: 100 },
            bg: { startD: 'black', endD: 'black', startBright: 100, endBright: 100 }
        },
        over
    );
}

// Ожидаемый рендер шага: тот же расчёт, что внутри движка.
function expected(rawNode, frame, t, dir) {
    const view = S.resolveView(rawNode, frame, t, dir);
    const svg = Core.getStimulusSVG(view, Core.acuityToSizePx(1, 1, 96));
    const r = S.resolveFrame(frame, t);
    return { html: svg.html, bg: { r: r.fill.r, g: r.fill.g, b: r.fill.b } };
}
function pick(v) {
    return sb.plain({ html: v.html, bg: v.bg });
}

// ==================== СТАТИКА ====================
test('статика: верный ответ → correct, время реакции, серия доигрывается', () => {
    const h = makeHost();
    const e = PE.create({ host: h.host, program: staticProgram({ seriesSize: 2 }) });
    e.start();
    assert.equal(e.getState().phase, 'show');
    assert.equal(h.renders.length, 1);
    assert.deepEqual(h.voices, ['look']);

    const dir = e.getState().direction;
    sb.advance(300);
    assert.equal(e.answer(dir), true);
    assert.equal(h.saved.length, 1);
    assert.deepEqual(sb.plain(h.saved[0]), {
        nodeId: 'flat',
        seriesStep: 0,
        direction: dir,
        answer: dir,
        outcome: 'correct',
        isCorrect: true,
        reactionTimeMs: 300
    });

    // второй шаг уже на экране, направление не повторяется подряд
    assert.equal(h.renders.length, 2);
    const dir2 = e.getState().direction;
    assert.notEqual(dir2, dir);

    sb.advance(200);
    e.answer(dir2);
    assert.equal(h.saved.length, 2);
    assert.ok(h.eventTypes().includes('series-finished'));
    assert.ok(h.eventTypes().includes('session-finished'));
    assert.equal(e.getState().phase, 'done');
    assert.ok(h.hidden >= 2, 'стимул скрывается после каждого шага');
});

test('статика: нет ответа → timeout по «Показ + Ожидание ответа»', () => {
    const h = makeHost();
    const e = PE.create({
        host: h.host,
        program: staticProgram({ seriesSize: 1, duration: 5, response: 1 })
    });
    e.start();
    // «Показ» 5 с заканчивается на 16-мс тике песочницы (5008), затем «Ожидание
    // ответа» 1 с — шаг закрывается на следующем тике после 6000.
    sb.advance(5999);
    assert.equal(h.saved.length, 0);
    sb.advance(20);
    assert.equal(h.saved.length, 1);
    assert.equal(h.saved[0].outcome, 'timeout');
    assert.equal(h.saved[0].reactionTimeMs, null);
    assert.equal(h.events.at(-1).type, 'session-finished');
});

test('статика: неверный ответ → wrong', () => {
    const h = makeHost();
    const e = PE.create({ host: h.host, program: staticProgram({ seriesSize: 1 }) });
    e.start();
    const wrong = Object.values(DIR).find((d) => d !== e.getState().direction);
    sb.advance(120);
    e.answer(wrong);
    assert.equal(h.saved[0].outcome, 'wrong');
    assert.equal(h.saved[0].isCorrect, false);
    assert.equal(h.saved[0].answer, wrong);
    assert.equal(h.saved[0].reactionTimeMs, 120);
});

// Счётчики окна «Счётчик серий» (#my-series-info в плеере редактора): номер
// серии и ✓/✗/— по шагам. Ошибки считаются своим счётчиком seriesWrong, потому
// что seriesStep в finishSeries обнуляется под следующую серию. Итог сыгранной
// серии держится всю «Задержку 2», а номер серии и сброс счётчиков — в начале
// первого шага следующей серии (как stepNumber у шага).
test('счётчики серии: ✓/✗/— по шагам, итог в «Задержке 2» и сброс на новой серии', () => {
    const h = makeHost();
    const e = PE.create({
        host: h.host,
        program: staticProgram({
            seriesSize: 3,
            seriesTotal: 2,
            seriesThreshold: 2,
            duration: 1,
            response: 0,
            delay2Ms: 300
        })
    });
    e.start();
    let s = e.getState();
    assert.equal(s.seriesNumber, 1);
    assert.equal(s.seriesTotal, 2);
    assert.equal(s.seriesThreshold, 2);
    assert.deepEqual(
        [s.seriesCorrect, s.seriesWrong, s.seriesTimeout, s.seriesNoAnswer],
        [0, 0, 0, 0]
    );

    // шаг 1 — верный ответ
    sb.advance(100);
    assert.equal(e.answer(e.getState().direction), true);
    s = e.getState();
    assert.deepEqual([s.seriesCorrect, s.seriesWrong, s.seriesTimeout], [1, 0, 0]);

    // шаг 2 — ошибка: ✗ своим счётчиком, а не «шаг минус верные»
    sb.advance(400); // «Задержка 2» 300 мс, затем шаг 2 на экране
    const wrongDir = Object.values(DIR).find((d) => d !== e.getState().direction);
    assert.equal(e.answer(wrongDir), true);
    s = e.getState();
    assert.deepEqual([s.seriesCorrect, s.seriesWrong, s.seriesTimeout], [1, 1, 0]);

    // шаг 3 — без ответа: «—» по таймауту «Показа» 1 с
    sb.advance(1400);
    s = e.getState();
    assert.deepEqual([s.seriesCorrect, s.seriesWrong, s.seriesTimeout, s.seriesNoAnswer], [1, 1, 1, 0]);
    // серия сыграна, идёт «Задержка 2» — окно ещё показывает её итог
    assert.equal(s.seriesIndex, 1);
    assert.equal(s.seriesNumber, 1);

    // новая серия: номер меняется и счётчики сбрасываются в начале её шага
    sb.advance(320);
    s = e.getState();
    assert.equal(s.seriesNumber, 2);
    assert.equal(s.seriesStep, 0);
    assert.deepEqual([s.seriesCorrect, s.seriesWrong, s.seriesTimeout], [0, 0, 0]);
});

test('узел без ответа: направление фиксировано, ответы игнорируются', () => {
    const h = makeHost();
    const e = PE.create({
        host: h.host,
        program: staticProgram({ isActive: false, seriesSize: 1, duration: 1 })
    });
    e.start();
    assert.equal(e.getState().direction, DIR.up);
    assert.equal(e.answer(DIR.up), false);
    sb.advance(1000);
    assert.equal(h.saved.length, 1);
    assert.equal(h.saved[0].outcome, 'timeout');
});

// ==================== СЛОТЫ ШАГА (ЗАДЕРЖКА 1 / ПОКАЗ / ОЖИДАНИЕ ОТВЕТА) ====================
// Шаг серии — четыре слота подряд, одинаково у статики и у кадра ЖС:
//   1. «Задержка 1» — пустой экран перед КАЖДЫМ шагом: стимул ещё не показан,
//      ответы НЕ принимаются;
//   2. «Показ» — стимул на экране (у ЖС это переход t 0 → 1), ответы идут;
//   3. «Ожидание ответа» — стимул уже скрыт, но ответы ЕЩЁ принимаются;
//   4. «Задержка 2» — пауза пустого экрана между шагами.
test('«Задержка 1» — пустой экран без ответов, «Показ» — стимул и ответы, «Ожидание ответа» — без стимула', () => {
    const node = staticProgram({
        seriesSize: 2,
        durationMs: 400,
        responseMs: 300,
        delay1Ms: 500,
        delay2Ms: 200
    });
    const h = makeHost();
    const e = PE.create({ host: h.host, program: node });
    e.start();
    const dir = e.getState().direction;

    // 1. «Задержка 1» (0.5 с): экран пустой, ответы не принимаются
    assert.equal(e.getState().phase, 'delay');
    assert.equal(h.renders.length, 0, 'в «Задержке 1» стимул ещё не показан');
    assert.equal(e.getState().stepNumber, 1, 'счётчик шагов идёт с начала «Задержки 1»');
    assert.equal(e.answer(dir), false, 'в «Задержке 1» ответ не принимается');
    sb.advance(499);
    assert.equal(h.renders.length, 0);

    // 2. «Показ» (0.4 с): стимул на экране, ответы принимаются
    sb.advance(1);
    assert.equal(e.getState().phase, 'show');
    assert.equal(h.renders.length, 1);
    assert.deepEqual(h.voices, ['look'], 'озвучка «Смотри» — вместе со стимулом, а не раньше');
    sb.advance(399);
    assert.equal(h.saved.length, 0);
    const hiddenBefore = h.hidden;

    // 3. «Ожидание ответа» (0.3 с): стимул скрыт, но ответ ещё принимается
    sb.advance(1);
    assert.equal(e.getState().phase, 'response');
    assert.equal(h.hidden, hiddenBefore + 1, 'на «Ожидании ответа» стимул с экрана снят');
    assert.equal(h.saved.length, 0, 'шаг ещё не закрыт — ответ ждём');
    assert.equal(e.answer(dir), true, 'в «Ожидании ответа» ответ принимается');
    const saved = sb.plain(h.saved[0]);
    assert.equal(saved.outcome, 'correct');
    assert.equal(saved.seriesStep, 0);
    assert.equal(saved.reactionTimeMs, 400, 'время реакции — от появления стимула, без «Задержки 1»');

    // 4. «Задержка 2» 200 мс — пустой экран, затем 2-й шаг снова со «Задержкой 1».
    // Счётчик шагов: всю «Задержку 2» это ещё сыгранный 1-й шаг, а 2-й номер
    // появляется ровно с началом «Задержки 1» следующего шага.
    sb.advance(199);
    assert.equal(h.renders.length, 1, '«Задержка 2» — пустой экран');
    assert.equal(e.getState().stepNumber, 1, 'в «Задержке 2» счётчик ещё на сыгранном шаге');
    sb.advance(1);
    assert.equal(e.getState().phase, 'delay');
    assert.equal(e.getState().stepNumber, 2, 'номер шага сменился в начале «Задержки 1»');
    sb.advance(500);
    assert.equal(h.renders.length, 2, 'перед 2-м шагом «Задержка 1» тоже пустая');

    // второй шаг закрывается по таймауту «Показ + Ожидание ответа»
    sb.advance(1000);
    assert.equal(h.saved.length, 2);
    assert.equal(h.saved[1].outcome, 'timeout');
    assert.equal(e.getState().phase, 'done');
});

// ==================== ОКНО ТАЙМИНГОВ (getState().timing) ====================
// Плеер показывает «Задержка 1 / Показ / Ожидание ответа / Задержка 2» в
// реальном времени: движок отдаёт активный слот и остаток в нём, посчитанные
// от now() хоста (без отдельных таймеров на подсветку).
test('окно таймингов: слоты шага идут по порядку, остаток убывает (статика)', () => {
    const h = makeHost();
    const e = PE.create({
        host: h.host,
        program: staticProgram({
            seriesSize: 2,
            durationMs: 1000,
            responseMs: 400,
            delay1Ms: 500,
            delay2Ms: 700
        })
    });
    e.start();

    // «Задержка 1» — пустой экран 0.5 с (стимул ещё не показан)
    assert.deepEqual(sb.plain(e.getState().timing), { slot: 'delay1', remainingMs: 500, totalMs: 500 });
    assert.equal(h.renders.length, 0, '«Задержка 1» — экран пустой');
    sb.advance(300);
    assert.deepEqual(sb.plain(e.getState().timing), { slot: 'delay1', remainingMs: 200, totalMs: 500 });

    // «Показ» — 1.0 с, стимул на экране
    sb.advance(300);
    assert.deepEqual(sb.plain(e.getState().timing), { slot: 'show', remainingMs: 900, totalMs: 1000 });
    assert.equal(h.renders.length, 1, '«Показ» — стимул на экране');

    // «Ожидание ответа» — 0.4 с, стимул уже скрыт
    sb.advance(900);
    assert.deepEqual(sb.plain(e.getState().timing), { slot: 'response', remainingMs: 400, totalMs: 400 });
    sb.advance(100);
    assert.deepEqual(sb.plain(e.getState().timing), { slot: 'response', remainingMs: 300, totalMs: 400 });

    // Ответ → перерыв между шагами идёт как «Задержка 2»
    assert.equal(e.answer(e.getState().direction), true);
    assert.deepEqual(sb.plain(e.getState().timing), { slot: 'delay2', remainingMs: 700, totalMs: 700 });
    sb.advance(200);
    assert.deepEqual(sb.plain(e.getState().timing), { slot: 'delay2', remainingMs: 500, totalMs: 700 });

    // 2-й шаг снова начинается с «Задержки 1» (таймер срабатывает на 16-мс тике
    // песочницы, поэтому остаток сверяем с допуском)
    sb.advance(600);
    const t2 = sb.plain(e.getState().timing);
    assert.equal(t2.slot, 'delay1');
    assert.equal(t2.totalMs, 500);
    assert.ok(Math.abs(t2.remainingMs - 400) <= 16, `остаток «Задержки 1» ≈ 400 мс, а не ${t2.remainingMs}`);
});

test('окно таймингов: ЖС-шаг по слотам, пауза замирает и продолжает с того же места', () => {
    const f = frameSpec({ lifecycle: { delay1: 0.5, duration: 1, responseTime: 0.3, delay2: 0 } });
    const node = staticProgram({ seriesSize: 1, params: { stimulusDynamic: { active: true, frames: [f] } } });
    const h = makeHost();
    const e = PE.create({ host: h.host, program: node });
    e.start();

    assert.deepEqual(sb.plain(e.getState().timing), { slot: 'delay1', remainingMs: 500, totalMs: 500 });
    sb.advance(500);
    // переход t 0→1 — это «Показ»
    assert.deepEqual(sb.plain(e.getState().timing), { slot: 'show', remainingMs: 1000, totalMs: 1000 });
    sb.advance(400);
    assert.deepEqual(sb.plain(e.getState().timing), { slot: 'show', remainingMs: 600, totalMs: 1000 });

    // Пауза в середине «Показа»: окно таймингов стоит
    e.pause();
    assert.equal(e.getState().phase, 'paused');
    assert.deepEqual(sb.plain(e.getState().timing), { slot: 'show', remainingMs: 600, totalMs: 1000 });
    sb.advance(2000);
    assert.deepEqual(sb.plain(e.getState().timing), { slot: 'show', remainingMs: 600, totalMs: 1000 });

    // После возврата остаток идёт с того же места, затем «Ожидание ответа»
    e.resume();
    assert.deepEqual(sb.plain(e.getState().timing), { slot: 'show', remainingMs: 600, totalMs: 1000 });
    sb.advance(600);
    assert.deepEqual(sb.plain(e.getState().timing), { slot: 'response', remainingMs: 300, totalMs: 300 });
    sb.advance(300);
    assert.equal(h.saved.length, 1);
    assert.equal(e.getState().timing, null, 'после конца серии активного слота нет');
});

// ==================== ЖИВОЙ СТИМУЛ ====================
test('ЖС: «Задержка 1» (пусто) → переход t 0→1 → второй кадр серии → конец серии', () => {
    const f1 = frameSpec();
    const f2 = frameSpec({ lifecycle: { delay1: 0, duration: 1, responseTime: 0, delay2: 0 } });
    const node = staticProgram({
        seriesSize: 2,
        params: { stimulusDynamic: { active: true, frames: [f1, f2] } }
    });
    const h = makeHost();
    const e = PE.create({ host: h.host, program: node });
    e.start();
    const dir = e.getState().direction;

    // кадр 1, «Задержка 1»: экран пустой — кадр ещё не рисуется, ответы не идут
    assert.equal(e.getState().phase, 'delay');
    assert.equal(h.renders.length, 0, 'в «Задержке 1» кадр ЖС не рисуется');
    assert.equal(e.answer(dir), false, 'в «Задержке 1» ответ не принимается');

    sb.advance(500);
    assert.equal(e.getState().phase, 'anim');
    assert.deepEqual(pick(h.renders[0]), expected(node, f1, 0, dir));

    sb.advance(250);
    assert.deepEqual(pick(h.renders.at(-1)), expected(node, f1, 0.25, dir));

    sb.advance(750); // t = 1 → кадр 1 завершён, пошёл кадр 2
    assert.ok(
        h.renders.some((r) => r.html === expected(node, f1, 1, dir).html),
        'финальный кадр t=1 отрисован'
    );
    assert.equal(h.saved.length, 1);
    assert.equal(h.saved[0].outcome, 'timeout');
    assert.equal(h.saved[0].seriesStep, 0);
    assert.equal(e.getState().seriesStep, 1);

    sb.advance(1000); // кадр 2 завершён → серия окончена
    assert.equal(h.saved.length, 2);
    assert.equal(h.saved[1].seriesStep, 1);
    assert.equal(h.events.filter((x) => x.type === 'frame-end').length, 2);
    assert.equal(h.events.at(-1).type, 'session-finished');
});

test('ЖС: ответ принимается во время анимации', () => {
    const f = frameSpec({ lifecycle: { delay1: 0, duration: 1, responseTime: 0, delay2: 0 } });
    const node = staticProgram({ seriesSize: 1, params: { stimulusDynamic: { active: true, frames: [f] } } });
    const h = makeHost();
    const e = PE.create({ host: h.host, program: node });
    e.start();
    const dir = e.getState().direction;
    sb.advance(400);
    assert.equal(e.answer(dir), true);
    assert.equal(h.saved[0].outcome, 'correct');
    assert.equal(h.saved[0].reactionTimeMs, 400);
    assert.equal(e.getState().phase, 'done');
});

// ==================== КАРТИНКА НЕ ЗАВИСИТ ОТ «ДИНАМИКИ» ====================
// «Динамика» добавляет только временное изменение значений переменных (D, яркость,
// масштаб, фон). Вид без неё — ровно стартовый вид кадра ЖС (t = 0): тот же расчёт
// `resolveView(node.raw, frames[0], 0, dir)`, что у первого кадра перехода, и он не
// меняется за весь шаг. Цвета/яркости самого узла на картинку не влияют, даже если
// они разошлись с кадром (старые данные, импорт, ручная правка).
test('статика без «Динамики»: картинка — стартовый вид кадра ЖС, а не цвета узла', () => {
    const f = frameSpec({ lifecycle: { delay1: 0, duration: 1, responseTime: 0, delay2: 0 } });
    const node = staticProgram({
        seriesSize: 1,
        delay1Ms: 0,
        durationMs: 400,
        responseMs: 0,
        delay2Ms: 0,
        params: { stimulusDynamic: { active: false, frames: [f] } }
    });
    const h = makeHost();
    const e = PE.create({ host: h.host, program: node });
    e.start();
    const dir = e.getState().direction;
    assert.deepEqual(
        pick(h.renders[0]),
        expected(node, f, 0, dir),
        'вид = кадр t=0 (D = startD), а не белый стимул узла'
    );

    // за весь статичный показ картинка не меняется — значений никто не меняет
    sb.advance(399);
    assert.equal(h.renders.length, 1);
    sb.advance(1);
    assert.equal(h.renders.length, 1, 'статичный шаг рисует один вид за шаг');
    assert.equal(h.saved.length, 1);
});

test('картинка шага одна и та же при вкл и выкл «Динамике»; «Динамика» меняет только значения во времени', () => {
    const f = frameSpec({ lifecycle: { delay1: 0, duration: 1, responseTime: 0, delay2: 0 } });
    const mk = (active) =>
        staticProgram({
            seriesSize: 1,
            delay1Ms: 0,
            durationMs: 1000,
            responseMs: 0,
            delay2Ms: 0,
            params: { stimulusDynamic: { active, frames: [f] } }
        });
    const stat = makeHost();
    const dyn = makeHost();
    const s = PE.create({ host: stat.host, program: mk(false) });
    const d = PE.create({ host: dyn.host, program: mk(true) });
    s.start();
    d.start();

    // random у обоих хостов один → направление шага то же
    const dir = s.getState().direction;
    assert.equal(d.getState().direction, dir);
    assert.deepEqual(pick(stat.renders[0]), expected(mk(false), f, 0, dir));
    assert.deepEqual(pick(dyn.renders[0]), expected(mk(true), f, 0, dir));
    assert.equal(stat.renders[0].html, dyn.renders[0].html, 'в начале шага картинка побайтово одна');
    assert.deepEqual(pick(stat.renders[0]).bg, pick(dyn.renders[0]).bg, 'и фон тоже');

    // дальше «Динамика» ведёт значения к конечным, статика стоит на стартовом виде
    sb.advance(500);
    assert.equal(stat.renders.length, 1, 'без «Динамики» картинка не меняется');
    assert.deepEqual(pick(dyn.renders.at(-1)), expected(mk(true), f, 0.5, dir));
    assert.notEqual(dyn.renders.at(-1).html, dyn.renders[0].html, 'с «Динамикой» вид меняется во времени');
    sb.advance(500);
    assert.deepEqual(pick(dyn.renders.at(-1)), expected(mk(true), f, 1, dir));
    assert.equal(stat.renders.length, 1, 'без «Динамики» за весь шаг тот же стартовый вид');
    assert.equal(stat.saved[0].outcome, 'timeout', 'шаг закрыт по таймауту');
});

// ==================== ТАЙМИНГИ ШАГА НЕ ЗАВИСЯТ ОТ «ДИНАМИКИ» ====================
// host.frameTimingFromNode: ЖС-кадр играет по тем же мс-полям узла, что и статика
// (их даёт app-player.frameTimingMs из «Таймингов кадра (с)» инспектора) — «Задержка 1 /
// Показ / Ожидание ответа» одинаковы при вкл и выкл «Динамике», даже если кадров
// несколько и у каждого свой lifecycle.
test('ЖС + host.frameTimingFromNode: тайминги шага — из узла (инспектора), не из кадра', () => {
    const f1 = frameSpec(); // lifecycle 0.5 / 1 / 0 / 0 — движок обязан его игнорировать
    const f2 = frameSpec({ lifecycle: { delay1: 0, duration: 0.2, responseTime: 0, delay2: 0 } });
    const node = staticProgram({
        seriesSize: 2,
        delay1Ms: 300,
        durationMs: 400,
        responseMs: 200,
        delay2Ms: 100,
        params: { stimulusDynamic: { active: true, frames: [f1, f2] } }
    });
    const h = makeHost();
    h.host.frameTimingFromNode = true; // как в хосте ▶ редактора (app-player.js)
    const e = PE.create({ host: h.host, program: node });
    e.start();
    const dir = e.getState().direction;
    // «Задержка 1» 300 мс из узла (у кадра было бы 500): пока пустой экран
    assert.equal(e.getState().phase, 'delay');
    assert.equal(h.renders.length, 0, 'в «Задержке 1» кадр ещё не рисуется');
    sb.advance(299);
    assert.equal(e.getState().phase, 'delay');
    sb.advance(1);
    assert.equal(e.getState().phase, 'anim');
    assert.deepEqual(pick(h.renders[0]), expected(node, f1, 0, dir));

    // переход 400 мс из узла (у кадра было бы 1000)
    sb.advance(400);
    // «Ожидание ответа»: стимул с экрана снят, но ответ ещё ждём
    assert.equal(e.getState().phase, 'response');
    assert.equal(h.events.filter((x) => x.type === 'frame-end').length, 1);
    assert.equal(h.saved.length, 0);

    // «Ожидание ответа» 200 мс из узла (у кадра было бы 0)
    sb.advance(199);
    assert.equal(h.saved.length, 0);
    sb.advance(1);
    assert.equal(h.saved.length, 1, 'шаг закрыт по таймауту 300 + 400 + 200');
    assert.equal(h.saved[0].outcome, 'timeout');

    // второй шаг — кадр f2 со своим lifecycle, но тайминги те же: 300 / 400 / 200
    sb.advance(100); // «Задержка 2» 100 мс из узла
    sb.advance(300);
    assert.equal(e.getState().phase, 'anim');
    sb.advance(400);
    assert.equal(h.saved.length, 1);
    sb.advance(200);
    assert.equal(h.saved.length, 2, 'у второго шага те же 300 / 400 / 200 — как у статики без «Динамики»');
});

test('без frameTimingFromNode: ЖС-кадр играет по своему lifecycle (как было у пациента)', () => {
    const f = frameSpec({ lifecycle: { delay1: 0.5, duration: 1, responseTime: 0.25, delay2: 0.1 } });
    const node = staticProgram({
        seriesSize: 1,
        delay1Ms: 0,
        durationMs: 5000,
        responseMs: 5000,
        params: { stimulusDynamic: { active: true, frames: [f] } }
    });
    const h = makeHost();
    const e = PE.create({ host: h.host, program: node });
    e.start();
    sb.advance(499);
    assert.equal(e.getState().phase, 'delay');
    sb.advance(1);
    assert.equal(e.getState().phase, 'anim');
    sb.advance(1000);
    assert.equal(e.getState().phase, 'response');
    assert.equal(h.saved.length, 0);
    sb.advance(249);
    assert.equal(h.saved.length, 0);
    sb.advance(1);
    assert.equal(h.saved.length, 1);
});

// ==================== ПАУЗА / ПРОДОЛЖЕНИЕ ====================
test('пауза: таймер шага стоит, ответы не принимаются', () => {
    const h = makeHost();
    const e = PE.create({ host: h.host, program: staticProgram({ seriesSize: 1, duration: 5 }) });
    e.start();
    sb.advance(1000);
    assert.equal(e.pause(), true);
    assert.equal(e.getState().phase, 'paused');

    sb.advance(10000);
    assert.equal(h.saved.length, 0, 'на паузе шаг не завершается');
    assert.equal(e.answer(DIR.up), false, 'на паузе ответ не принимается');

    assert.equal(e.resume(), true);
    sb.advance(3999);
    assert.equal(h.saved.length, 0);
    sb.advance(1);
    assert.equal(h.saved.length, 1);
    assert.equal(h.saved[0].outcome, 'timeout');
});

test('пауза: кадр ЖС продолжается с того же t', () => {
    const f = frameSpec({ lifecycle: { delay1: 0, duration: 1, responseTime: 0, delay2: 0 } });
    const node = staticProgram({ seriesSize: 1, params: { stimulusDynamic: { active: true, frames: [f] } } });
    const h = makeHost();
    const e = PE.create({ host: h.host, program: node });
    e.start();
    const dir = e.getState().direction;

    sb.advance(400); // t = 0.4
    assert.deepEqual(pick(h.renders.at(-1)), expected(node, f, 0.4, dir));

    e.pause();
    sb.advance(5000); // на паузе кадр стоит
    assert.deepEqual(pick(h.renders.at(-1)), expected(node, f, 0.4, dir));

    e.resume();
    assert.deepEqual(pick(h.renders.at(-1)), expected(node, f, 0.4, dir));

    sb.advance(600); // t = 1 → кадр завершён
    assert.equal(h.saved.length, 1);
    assert.ok(h.renders.some((r) => r.html === expected(node, f, 1, dir).html));
});

test('пауза: возврат перерисовывает статичный стимул (хост прячет его на паузе)', () => {
    const h = makeHost();
    const e = PE.create({ host: h.host, program: staticProgram({ seriesSize: 1, duration: 5 }) });
    e.start();
    assert.equal(h.renders.length, 1);

    sb.advance(500);
    assert.equal(e.pause(), true);
    assert.equal(h.renders.length, 1, 'на паузе движок сам не рисует');

    assert.equal(e.resume(), true);
    assert.equal(h.renders.length, 2, 'resume возвращает стимул на экран');
    assert.equal(h.renders[1].html, h.renders[0].html);
    assert.deepEqual(sb.plain(h.renders[1].bg), sb.plain(h.renders[0].bg));

    // и шаг доводится до таймаута уже после возврата
    sb.advance(4500);
    assert.equal(h.saved.length, 1);
    assert.equal(h.saved[0].outcome, 'timeout');
});

test('пауза: возврат в «Ожидание ответа» не рисует стимул — ответ всё ещё принимается', () => {
    const f = frameSpec({ lifecycle: { delay1: 0, duration: 1, responseTime: 5, delay2: 0 } });
    const node = staticProgram({ seriesSize: 1, params: { stimulusDynamic: { active: true, frames: [f] } } });
    const h = makeHost();
    const e = PE.create({ host: h.host, program: node });
    e.start();
    const dir = e.getState().direction;

    sb.advance(1000); // t = 1 → «Ожидание ответа»: стимул скрыт
    assert.equal(e.getState().phase, 'response');
    assert.equal(h.hidden, 1, 'на «Ожидании ответа» стимул снят с экрана');

    assert.equal(e.pause(), true);
    const before = h.renders.length;
    assert.equal(e.resume(), true);
    assert.equal(h.renders.length, before, 'возврат в «Ожидание ответа» стимул не рисует');
    assert.equal(e.getState().phase, 'response');

    // ответ в окне ответа, как и до паузы, закрывает шаг
    assert.equal(e.answer(dir), true);
    assert.equal(h.saved.length, 1);
    assert.equal(h.saved[0].outcome, 'correct');
});

test('stop: серия прерывается, таймеры сняты', () => {
    const h = makeHost();
    const e = PE.create({ host: h.host, program: staticProgram({ seriesSize: 3, duration: 1 }) });
    e.start();
    sb.advance(100);
    e.stop();
    assert.equal(e.getState().phase, 'done');
    sb.advance(10000);
    assert.equal(h.saved.length, 0, 'после stop результаты не пишутся');
    assert.ok(h.eventTypes().includes('stopped'));
    assert.equal(e.answer(DIR.up), false);
});

// ==================== ГРАФ ====================
function graphProgram() {
    const base = { nodeType: 'STIMULUS', isActive: true, seriesSize: 1, duration: 1, stimType: 'LETTER_E' };
    return {
        nodes: [
            Object.assign(
                { id: 'A', isStart: true, stimR: 255, stimG: 255, stimB: 255, bgR: 0, bgG: 0, bgB: 0 },
                base
            ),
            Object.assign({ id: 'B', stimR: 255, stimG: 0, stimB: 0, bgR: 0, bgG: 0, bgB: 0 }, base),
            Object.assign({ id: 'C', stimR: 0, stimG: 0, stimB: 255, bgR: 0, bgG: 0, bgB: 0 }, base)
        ],
        connections: [
            { fromId: 'A', outcome: 'correct', toId: 'B' },
            { fromId: 'A', outcome: 'wrong', toId: 'C' }
        ]
    };
}

test('граф: верный исход серии → ветка correct', () => {
    const h = makeHost();
    const e = PE.create({ host: h.host, program: graphProgram() });
    e.start();
    assert.equal(e.getState().nodeId, 'A');
    e.answer(e.getState().direction);
    assert.equal(e.getState().nodeId, 'B');
    assert.equal(e.getState().seriesStep, 0);

    e.answer(e.getState().direction);
    assert.equal(e.getState().phase, 'done');
    assert.equal(h.events.at(-1).type, 'session-finished');
    assert.equal(h.events.at(-1).reason, 'end-of-graph');
});

test('граф: неверный исход серии → ветка wrong, кадры ЖС узла играются', () => {
    const program = graphProgram();
    program.nodes[2].params = {
        stimulusDynamic: { active: true, frames: [frameSpec({ lifecycle: { delay1: 0, duration: 1 } })] }
    };
    const h = makeHost();
    const e = PE.create({ host: h.host, program });
    e.start();
    const wrong = Object.values(DIR).find((d) => d !== e.getState().direction);
    e.answer(wrong);
    assert.equal(e.getState().nodeId, 'C');
    assert.equal(e.getState().phase, 'anim');
    sb.advance(1000);
    assert.equal(e.getState().phase, 'done');
});

// ==================== ПРОГРАММА ====================
test('normalizeProgram: плоский сценарий и граф дают один формат', () => {
    const flatFrame = { lifecycle: { duration: 1 } };
    const flat = PE.normalizeProgram({
        params: { stimulusDynamic: { active: false, frames: [flatFrame] } },
        seriesSize: 3,
        duration: 2,
        response: 1,
        isActive: false
    });
    assert.equal(flat.kind, 'flat');
    assert.equal(flat.start, 'flat');
    const n = flat.nodes.flat;
    assert.equal(n.seriesSize, 3);
    assert.equal(n.durationMs, 2000);
    assert.equal(n.responseMs, 1000);
    assert.equal(n.requireAnswer, false);
    assert.equal(n.directionMode, 'fixed');
    assert.equal(n.frames, null, 'кадры играются только при active === true');
    assert.equal(n.viewFrame, flatFrame, 'стартовый вид статики — frames[0] и без «Динамики»');
    assert.equal(PE.normalizeProgram({ seriesSize: 1 }).nodes.flat.viewFrame, null, 'без ЖС — цвета узла');

    const g = PE.normalizeProgram({
        nodes: [
            {
                id: 1,
                nodeType: 'STIMULUS',
                isStart: true,
                seriesSize: 6,
                params: { stimulusDynamic: { active: true, frames: [{ lifecycle: { duration: 1 } }] } }
            }
        ],
        connections: [{ fromId: 1, outcome: 'correct', toId: '2' }]
    });
    assert.equal(g.kind, 'graph');
    assert.equal(g.start, '1');
    assert.equal(g.nodes['1'].seriesSize, 6);
    assert.equal(g.nodes['1'].frames.length, 1);
    assert.equal(g.nodes['1'].requireAnswer, true);
    assert.equal(g.nodes['1'].directionMode, 'random');
    assert.deepEqual(sb.plain(g.links), [{ from: '1', outcome: 'correct', to: '2' }]);
});
