// Тесты движка свойств стимула (vissort-stimulus.js).
// Главный тест — эквивалентность старому VissortCore.playDynamicStimulus:
// тот же SVG и та же заливка фона в каждой точке t (0…1). Это и есть гарант,
// что 14 эталонных случаев dyn-colors.spec.js останутся зелёными после
// перевода плееров на движок.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSandbox } from './helpers/sandbox.mjs';

const sb = createSandbox({ now: 0 }).loadCore().loadStimulus();
const Core = sb.sandbox.VissortCore;
const S = sb.sandbox.VissortStimulus;

const EFF = Core.acuityToSizePx(1.0, 1, 96);
// P — привести объект из vm-контекста к «своему» виду (см. sandbox.plain).
const P = sb.plain;

function makeNode(over = {}) {
    return Object.assign(
        {
            stimType: 'LETTER_E',
            stimDirection: Core.DIR.up,
            stimAcuity: 1.0,
            stimDistance: 1,
            stimPPI: 96,
            params: {}
        },
        over
    );
}

function makeFrame(lifecycle, stim, bg) {
    return { lifecycle, stim, bg };
}

// Прогон старого playDynamicStimulus: снимки { html, bg } в моменты t.
function legacyShots(node, frame, times) {
    const src = Object.assign({}, node);
    src.params = { stimulusDynamic: { active: true, frames: [frame] } };
    const dur = (frame.lifecycle && frame.lifecycle.duration ? frame.lifecycle.duration : 10) * 1000;

    const shots = [];
    sb.clock.now = 0;
    Core.playDynamicStimulus(src, {
        state: { playerRunning: true, isPaused: false },
        frameIndex: 0,
        callbacks: {
            displayStimulus(html, bg) {
                shots.push({ html, bg });
            },
            onFrameEnd() {}
        }
    });
    const out = [shots[shots.length - 1]];
    times.forEach((t) => {
        sb.clock.now = t * dur;
        sb.flushRaf();
        out.push(shots[shots.length - 1]);
    });
    return out;
}

// Тот же снимок через движок: resolveView + getStimulusSVG.
function engineShot(node, frame, t) {
    const view = S.resolveView(node, frame, t);
    const svg = Core.getStimulusSVG(view, EFF);
    const r = S.resolveFrame(frame, t);
    return { html: svg.html, bg: { r: r.fill.r, g: r.fill.g, b: r.fill.b } };
}

// ---------- ГЛАВНОЕ: эквивалентность старому ядру ----------
const TIMES = [0, 0.1, 0.25, 0.5, 0.75, 0.99, 1];

const FRAMES = [
    {
        name: 'D-шкала + яркость + масштаб',
        frame: makeFrame(
            { delay1: 0, duration: 2, responseTime: 0, delay2: 0 },
            { startD: 0.2, endD: 1.7, startBright: 100, endBright: 35, startSize: 100, endSize: 150 },
            { startD: 0.4, endD: 1.9, startBright: 80, endBright: 20 }
        )
    },
    {
        name: 'токены white/black (RGB-интерполяция)',
        frame: makeFrame(
            { delay1: 0, duration: 2, responseTime: 0, delay2: 0 },
            { startD: 'white', endD: 'black', startBright: 100, endBright: 60 },
            { startD: 'black', endD: 'white', startBright: 100, endBright: 15 }
        )
    },
    {
        name: 'смешанные концы: D → white',
        frame: makeFrame(
            { delay1: 0, duration: 2, responseTime: 0, delay2: 0 },
            { startD: 0.5, endD: 'white', startBright: 90, endBright: 40 },
            { startD: 'black', endD: 1.0 }
        )
    },
    {
        name: 'дефолты: пустые stim/bg, duration 1 с',
        frame: makeFrame({ duration: 1 }, {}, {})
    }
];

FRAMES.forEach(({ name, frame }) => {
    test(`ЖС: движок = старый playDynamicStimulus (${name})`, () => {
        const node = makeNode({ params: { stimulusDynamic: { active: true, frames: [frame] } } });
        const legacy = legacyShots(node, frame, TIMES);
        assert.equal(legacy.length, TIMES.length + 1);
        legacy.forEach((shot, i) => {
            const t = i === 0 ? 0 : TIMES[i - 1];
            assert.ok(shot, 'старое ядро не отрисовало кадр при t=' + t);
            assert.deepEqual(P(engineShot(node, frame, t)), P(shot), `расхождение при t=${t}`);
        });
    });
});

// ---------- ТАЙМИНГИ КАДРА ----------
test('frameTiming: секунды → мс, дефолт «Показ» = 10 с', () => {
    assert.deepEqual(P(S.frameTiming({ lifecycle: { delay1: 1.5, duration: 2, responseTime: 3, delay2: 0.5 } })), {
        delay1Ms: 1500,
        durationMs: 2000,
        responseMs: 3000,
        delay2Ms: 500
    });
    assert.deepEqual(P(S.frameTiming({ lifecycle: { duration: 0 } })), {
        delay1Ms: 0,
        durationMs: 10000,
        responseMs: 0,
        delay2Ms: 0
    });
    assert.deepEqual(P(S.frameTiming({})), { delay1Ms: 0, durationMs: 10000, responseMs: 0, delay2Ms: 0 });
});

// ---------- ЗАЛИВКА ФОНА ----------
test('fillFromBg: round(канал × яркость / 100), яркость клампится 0…100', () => {
    assert.deepEqual(P(S.fillFromBg({ r: 200, g: 100, b: 33 }, 50)), { r: 100, g: 50, b: 17 });
    assert.deepEqual(P(S.fillFromBg({ r: 181, g: 0, b: 0 }, 150)), { r: 181, g: 0, b: 0 });
    assert.deepEqual(P(S.fillFromBg({ r: 181, g: 0, b: 0 }, -20)), { r: 0, g: 0, b: 0 });
    assert.deepEqual(P(S.fillFromBg({ r: 181, g: 0, b: 0 }, 'нет')), { r: 181, g: 0, b: 0 });
});

// ---------- ВИД УЗЛА ----------
test('viewFromNode: дефолты и клампы как в getStimulusSVG', () => {
    const v = S.viewFromNode({});
    assert.equal(v.stimType, 'LETTER_E');
    assert.equal(v.stimDirection, Core.DIR.up);
    assert.equal(v.stimR, 255);
    assert.equal(v.stimG, 255);
    assert.equal(v.stimB, 255);
    assert.equal(v.bgR, 0);
    assert.equal(v.stimBrightness, 100);
    assert.equal(v.bgBrightness, 100);
    assert.equal(v.stimSizeScale, 100);

    const v2 = S.viewFromNode({
        stimBrightness: 250,
        bgBrightness: -10,
        stimType: 'LANDOLT',
        stimDirectionFixed: Core.DIR.left,
        stimSizeScale: 150
    });
    assert.equal(v2.stimBrightness, 100);
    assert.equal(v2.bgBrightness, 0);
    assert.equal(v2.stimType, 'LANDOLT');
    assert.equal(v2.stimDirection, Core.DIR.left);
    assert.equal(v2.stimSizeScale, 150);
});

test('resolveView: без кадра — статика узла; с кадром t=0 — стартовый вид кадра', () => {
    const node = { stimType: 'LANDOLT', stimR: 10, stimG: 20, stimB: 30, bgR: 40, bgG: 50, bgB: 60, stimBrightness: 70, bgBrightness: 80 };
    const stat = S.resolveView(node, null, 0, Core.DIR.down);
    assert.equal(stat.stimDirection, Core.DIR.down);
    assert.equal(stat.stimR, 10);
    assert.equal(stat.stimBrightness, 70);
    assert.equal(stat.bgBrightness, 80);

    const frame = makeFrame({ duration: 1 }, { startD: 0, endD: 2, startBright: 50, endBright: 100, startSize: 120, endSize: 80 }, { startD: 'black', endD: 'white' });
    const v0 = S.resolveView(node, frame, 0);
    const r0 = S.resolveFrame(frame, 0);
    assert.equal(v0.stimR, r0.stim.r);
    assert.equal(v0.stimBrightness, 50);
    assert.equal(v0.bgBrightness, 100);
    assert.equal(v0.stimSizeScale, 120);
    assert.equal(v0.stimType, 'LANDOLT');
    // направление серии не должно затираться кадром
    assert.equal(S.resolveView(node, frame, 0, Core.DIR.left).stimDirection, Core.DIR.left);
});

test('resolveFrame: t клампится в 0…1, масштаб — в 10…300 %', () => {
    const frame = makeFrame({ duration: 1 }, { startD: 0, endD: 2, startSize: 5, endSize: 500 }, { startD: 0, endD: 0 });
    assert.equal(S.resolveFrame(frame, 0).stim.sizeScale, 10);
    assert.equal(S.resolveFrame(frame, 1).stim.sizeScale, 300);
    assert.deepEqual(S.resolveFrame(frame, -5).stim, S.resolveFrame(frame, 0).stim);
    assert.deepEqual(S.resolveFrame(frame, 5).stim, S.resolveFrame(frame, 1).stim);
    // без числа t → стартовый вид
    assert.deepEqual(S.resolveFrame(frame, 'abc').stim, S.resolveFrame(frame, 0).stim);
});

// ---------- СИД УЗЛА (для узлов без кадров ЖС) ----------
test('seedChannel: серые → токены, цветные → ближайший шаг шкалы D', () => {
    assert.deepEqual(P(S.seedChannel({ r: 0, g: 0, b: 0 })), { D: 'black', bright: 100 });
    assert.deepEqual(P(S.seedChannel({ r: 255, g: 255, b: 255 })), { D: 'white', bright: 100 });
    assert.deepEqual(P(S.seedChannel({ r: 128, g: 128, b: 128 })), { D: 'white', bright: 50 });
    assert.deepEqual(P(S.seedChannel({ r: 30, g: 30, b: 30 })), { D: 'black', bright: 100 });

    const red = S.seedChannel({ r: 255, g: 0, b: 0 });
    assert.equal(red.D, S.nearestPhysioD({ r: 255, g: 0, b: 0 }));
    assert.equal(red.bright, 100); // пик узла 255 ≥ пика шкалы → яркость 100 %

    assert.deepEqual(P(S.seedFromNode({ stimR: 255, stimG: 255, stimB: 255, bgR: 0, bgG: 0, bgB: 0 })), {
        stimD: 'white',
        stimBright: 100,
        bgD: 'black',
        bgBright: 100
    });
});

test('defaultEndD: white → 2.0 D, black → black, число + 2 с упором в 2.0', () => {
    assert.equal(S.defaultEndD('white'), 2);
    assert.equal(S.defaultEndD('black'), 'black');
    assert.equal(S.defaultEndD(0), 2);
    assert.equal(S.defaultEndD(0.5), 2);
    assert.equal(S.defaultEndD(-1), 1);
});

test('defaultFrame: тот же кадр, что собирал инспектор (сид + масштаб узла)', () => {
    const node = { stimR: 255, stimG: 255, stimB: 255, bgR: 0, bgG: 0, bgB: 0, stimSizeScale: 150 };
    assert.deepEqual(P(S.defaultFrame(node)), {
        lifecycle: { delay1: 0, duration: 5, responseTime: 0, delay2: 0 },
        stim: {
            startD: 'white',
            endD: 2,
            startBright: 100,
            endBright: 100,
            startSize: 150,
            endSize: 150
        },
        bg: { startD: 'black', endD: 'black', startBright: 100, endBright: 100 },
        repeats: 1,
        step: 0.1,
        mode: 'smooth'
    });

    // Красный узел: старт — ближайший шаг шкалы, кадр при t=0 остаётся красным
    const red = { stimR: 255, stimG: 0, stimB: 0, bgR: 0, bgG: 0, bgB: 0 };
    const frame = S.defaultFrame(red);
    assert.equal(frame.stim.startD, 0.1);
    const view = S.resolveView(red, frame, 0);
    assert.ok(view.stimR >= 200, 'красный канал сохраняется');
    assert.equal(view.stimG, 0);
    assert.ok(view.stimB <= 10, 'почти нет синего');
    assert.equal(view.bgR + view.bgG + view.bgB, 0, 'чёрный фон остаётся чёрным');
});

// ---------- КОНТРАСТ ----------
test('контраст ↔ яркости: формулы инспектора, обратимость', () => {
    // Ползунок −100…+100 (целое) ↔ «Яркость %» стимула и фона
    const r = S.brightnessFromContrast(24, 50);
    assert.deepEqual(P(r), { stim: 62, bg: 38 });
    assert.equal(S.contrastFromBrightness(r.stim, r.bg), 24);
    assert.equal(S.baseFromBrightness(r.stim, r.bg), 50);

    // Нормировка: соотношение сохраняется, а не «срезается» в 100 %
    assert.deepEqual(P(S.brightnessFromContrast(100, 60)), { stim: 100, bg: 0 });
    assert.deepEqual(P(S.brightnessFromContrast(0, 40)), { stim: 40, bg: 40 });
    assert.deepEqual(P(S.brightnessFromContrast(-100, 60)), { stim: 0, bg: 100 });

    // Изолюминантно: контраст 0
    assert.equal(S.contrastFromBrightness(50, 50), 0);
    assert.equal(S.contrastFromBrightness(0, 0), 0);
    assert.equal(S.contrastFromBrightness(100, 0), 100);
    assert.equal(S.contrastFromBrightness(0, 100), -100);
});
