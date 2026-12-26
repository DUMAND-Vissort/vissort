// ============================================================
// vissort-stimulus.js — движок свойств стимула (VissortStimulus)
//
// Один источник истины на вопрос «как выглядит стимул»:
//   • D (0…2 дптр или токен 'white'/'black') → RGB (шкала LCA из vissort-core.js);
//   • яркость стимула и фона (%) и фактическая заливка экрана;
//   • масштаб стимула (%);
//   • кадр «Живого стимула» в момент t (0…1) и его тайминги;
//   • стартовые значения (сид) из цветов узла — для узлов без кадров ЖС;
//   • контраст: яркости ↔ ползунок −100…+100 + «Базовая яркость».
//
// Правила модуля:
//   • чисто: без DOM, без таймеров, без performance.now — время приходит как t;
//     поэтому одинаково работает в браузере, в плеере пациента, в плеере
//     редактора и в Node-тестах;
//   • порядок округлений ровно как в vissort-core.js (getStimulusSVG /
//     playDynamicStimulus) и app-inspector.js — иначе разъедутся эталонные
//     тесты dyn-colors / contrast;
//   • загружать ПОСЛЕ vissort-core.js (нужны getColorByD, PHYSIO_SCALE, DIR).
// ============================================================
(function (global) {
    'use strict';

    // Направления — те же строки, что в vissort-core.js (DIR).
    // \u-escape: чтобы кириллица не «побилась» при пересохранении в другой кодировке.
    var DIR_FALLBACK = {
        up: '\u0432\u0432\u0435\u0440\u0445',
        down: '\u0432\u043d\u0438\u0437',
        left: '\u0432\u043b\u0435\u0432\u043e',
        right: '\u0432\u043f\u0440\u0430\u0432\u043e'
    };

    function core() {
        return global.VissortCore || null;
    }
    function DIR() {
        var c = core();
        return (c && c.DIR) || DIR_FALLBACK;
    }

    // Поля круглого стимула (getCircleStimulusSVG читает их из узла).
    var CIRCLE_FIELDS = [
        'circleInnerEnabled',
        'circleOuterEnabled',
        'circleInnerRadiusPct',
        'circleInnerColor1',
        'circleInnerColor2',
        'circleInnerMidEnabled',
        'circleInnerColor3',
        'circleOuterColor1',
        'circleOuterColor2',
        'circleOuterMidEnabled',
        'circleOuterColor3'
    ];

    // ==================== ЧИСЛА ====================
    // Число из входа (как в playDynamicStimulus): не число → def.
    function num(v, def) {
        return typeof v === 'number' && isFinite(v) ? v : def;
    }
    function clamp(v, lo, hi) {
        return Math.max(lo, Math.min(hi, v));
    }
    function lerp(a, b, t) {
        return a + (b - a) * t;
    }
    // Яркость как в vissort-core.getStimulusSVG / playDynamicStimulus:
    // 0…100 без округления, нечисло → 100.
    function clampBright(v) {
        return clamp(isFinite(v) ? v : 100, 0, 100);
    }
    // Яркость как в app-inspector.clampBright: целое 0…100, нечисло → 100.
    function clampBrightInt(v) {
        var n = Number(v);
        if (!isFinite(n)) return 100;
        return clamp(Math.round(n), 0, 100);
    }

    // ==================== ЦВЕТ ПО D ====================
    function isColorToken(v) {
        var c = core();
        if (c && typeof c.isColorToken === 'function') return c.isColorToken(v);
        return v === 'white' || v === 'black';
    }

    // D (0…2) или токен 'white'/'black' → RGB; brightness — % поверх цвета.
    // Делегирует в ядро (единая шкала LCA); фолбэк — только для токенов
    // (если модуль загрузили без ядра, например в юнит-тесте).
    function colorByD(D, brightness) {
        var c = core();
        if (c && typeof c.getColorByD === 'function') return c.getColorByD(D, brightness);
        var br = clampBright(isFinite(brightness) ? brightness : 100) / 100;
        var base = D === 'white' ? { r: 255, g: 255, b: 255 } : { r: 0, g: 0, b: 0 };
        return {
            r: Math.round(base.r * br),
            g: Math.round(base.g * br),
            b: Math.round(base.b * br)
        };
    }

    // ==================== ТАЙМИНГИ КАДРА ЖС ====================
    // «Задержка 1» — пауза перед началом перехода (кадр всё это время показан
    // в стартовом виде), «Показ» — длительность перехода. Единицы в кадре —
    // секунды (как в инспекторе), наружу отдаём миллисекунды.
    function frameTiming(frame) {
        var lc = (frame && frame.lifecycle) || {};
        var dur = lc.duration ? lc.duration : 10; // как в ядре: 0/undefined → 10 с
        return {
            delay1Ms: (lc.delay1 > 0 ? lc.delay1 : 0) * 1000,
            durationMs: dur * 1000,
            responseMs: num(lc.responseTime, 0) * 1000,
            delay2Ms: num(lc.delay2, 0) * 1000
        };
    }

    // ==================== КАДР ЖС В МОМЕНТ t ====================
    // Точная копия renderFrame из vissort-core.playDynamicStimulus:
    // D интерполируется по шкале (цвет «плывёт» по спектру), если оба конца —
    // числа; если хотя бы один конец — токен white/black, интерполируется RGB.
    // Яркость кадра линейно анимируется в % (0…100), масштаб — в % (10…300).
    function resolveFrame(frame, t) {
        var k = clamp(isFinite(t) ? t : 0, 0, 1);
        var st = (frame && frame.stim) || {};
        var bgs = (frame && frame.bg) || {};

        var stimStart = st.startD != null ? st.startD : 0;
        var stimEnd = st.endD != null ? st.endD : stimStart;
        var bgStart = bgs.startD != null ? bgs.startD : 0;
        var bgEnd = bgs.endD != null ? bgs.endD : bgStart;

        function baseColor(startVal, endVal, kk) {
            if (typeof startVal === 'number' && typeof endVal === 'number') {
                return colorByD(lerp(startVal, endVal, kk));
            }
            var cs = colorByD(startVal, 100);
            var ce = colorByD(endVal, 100);
            return {
                r: Math.round(lerp(cs.r, ce.r, kk)),
                g: Math.round(lerp(cs.g, ce.g, kk)),
                b: Math.round(lerp(cs.b, ce.b, kk))
            };
        }

        var stimColor = baseColor(stimStart, stimEnd, k);
        var bgColor = baseColor(bgStart, bgEnd, k);

        // Яркость — абсолютная (0…100 % цвета шкалы), без скрытых множителей.
        var stimBright = clampBright(
            lerp(num(st.startBright, 100), num(st.endBright, num(st.startBright, 100)), k)
        );
        var bgBright = clampBright(
            lerp(num(bgs.startBright, 100), num(bgs.endBright, num(bgs.startBright, 100)), k)
        );

        var stimSize = lerp(num(st.startSize, 100), num(st.endSize, num(st.startSize, 100)), k);

        return {
            stim: {
                r: stimColor.r,
                g: stimColor.g,
                b: stimColor.b,
                brightness: stimBright,
                sizeScale: clamp(stimSize, 10, 300)
            },
            bg: { r: bgColor.r, g: bgColor.g, b: bgColor.b, brightness: bgBright },
            fill: fillFromBg(bgColor, bgBright)
        };
    }

    // Фактическая заливка экрана: цвет фона × яркость фона / 100.
    // Три места считали это руками (ядро, app-player.js, инспектор) — теперь здесь.
    function fillFromBg(bgColor, bgBright) {
        var b = bgColor || { r: 0, g: 0, b: 0 };
        var bb = clampBright(bgBright != null ? bgBright : 100);
        return {
            r: Math.round((b.r * bb) / 100),
            g: Math.round((b.g * bb) / 100),
            b: Math.round((b.b * bb) / 100)
        };
    }

    // ==================== ВИД УЗЛА (СТАТИКА) ====================
    // Ровно те поля, что читает VissortCore.getStimulusSVG: тип, направление,
    // цвета, яркости, масштаб. Отсюда вид статики и вид кадра ЖС приходят в
    // рисование в одном формате — «статика ≡ ЖС при t = 0».
    function viewFromNode(node) {
        var n = node || {};
        var params = n.params || {};
        var dir = DIR();
        var view = {
            stimType: n.stimType || params.type || 'LETTER_E',
            stimDirection: n.stimDirection || n.stimDirectionFixed || dir.up,
            stimR: n.stimR != null ? n.stimR : 255,
            stimG: n.stimG != null ? n.stimG : 255,
            stimB: n.stimB != null ? n.stimB : 255,
            bgR: n.bgR || 0,
            bgG: n.bgG || 0,
            bgB: n.bgB || 0,
            stimBrightness: clampBright(n.stimBrightness != null ? n.stimBrightness : 100),
            bgBrightness: clampBright(n.bgBrightness != null ? n.bgBrightness : 100),
            stimSizeScale: n.stimSizeScale != null ? n.stimSizeScale : 100
        };
        // Круглый стимул: getStimulusSVG/getCircleStimulusSVG читают поля круга
        // прямо из узла — переносим их в вид, чтобы рисование было одним путём.
        if (n.singleCircleEnabled === true || params.singleCircleEnabled === true) {
            view.singleCircleEnabled = true;
            CIRCLE_FIELDS.forEach(function (k) {
                if (n[k] != null) view[k] = n[k];
                else if (params[k] != null) view[k] = params[k];
            });
        }
        return view;
    }

    // Вид стимула в момент t кадра ЖС (frame == null → чистая статика узла).
    // direction — направление текущего показа серии (движок его выбирает).
    function resolveView(node, frame, t, direction) {
        var view = viewFromNode(node);
        if (frame) {
            var r = resolveFrame(frame, t);
            view.stimR = r.stim.r;
            view.stimG = r.stim.g;
            view.stimB = r.stim.b;
            view.bgR = r.bg.r;
            view.bgG = r.bg.g;
            view.bgB = r.bg.b;
            view.stimBrightness = r.stim.brightness;
            view.bgBrightness = r.bg.brightness;
            view.stimSizeScale = r.stim.sizeScale;
        }
        if (direction) view.stimDirection = direction;
        return view;
    }

    // Габарит для рисования: физический размер по остроте/дистанции/PPI.
    // База одна и та же для статики и ЖС (масштаб кадра применяется внутри
    // getStimulusSVG через stimSizeScale).
    function baseSizePx(acuity, distanceM, ppi) {
        var c = core();
        if (c && typeof c.acuityToSizePx === 'function') return c.acuityToSizePx(acuity, distanceM, ppi);
        return 16;
    }

    // ==================== СИД УЗЛА (БЕЗ КАДРОВ ЖС) ====================
    // Ближайший шаг шкалы к произвольному цвету.
    function nearestPhysioD(rgb) {
        var c = core();
        if (!c || !Array.isArray(c.PHYSIO_SCALE) || !rgb) return 0;
        var r0 = rgb.r != null ? rgb.r : 255;
        var g0 = rgb.g != null ? rgb.g : 255;
        var b0 = rgb.b != null ? rgb.b : 255;
        var best = 0;
        var bestDist = Infinity;
        c.PHYSIO_SCALE.forEach(function (p) {
            var dr = p.rgb.r - r0;
            var dg = p.rgb.g - g0;
            var db = p.rgb.b - b0;
            var d2 = dr * dr + dg * dg + db * db;
            if (d2 < bestDist) {
                bestDist = d2;
                best = p.diopters;
            }
        });
        return best;
    }

    // Яркость (%), при которой пиковый канал цвета шкалы совпадает с пиковым
    // каналом узла: чёрный фон остаётся чёрным, цветной не «выцветает».
    function brightnessForD(D, rgb) {
        var c = core();
        if (!c || typeof c.getColorByD !== 'function' || !rgb) return 100;
        var base = c.getColorByD(D, 100);
        var peakBase = Math.max(base.r, base.g, base.b, 1);
        var peakNode = Math.max(rgb.r || 0, rgb.g || 0, rgb.b || 0);
        return clampBrightInt(Math.round((peakNode / peakBase) * 100));
    }

    // Стартовое D/яркость для одного цвета узла. Почти серый цвет шагом LCA
    // не выразить, поэтому он раскладывается в токен: тёмный → 'black',
    // светлый → 'white' + яркость (белый 50 % = средний серый).
    function seedChannel(rgb) {
        var c = rgb || {};
        var r = c.r != null ? c.r : 255;
        var g = c.g != null ? c.g : 255;
        var b = c.b != null ? c.b : 255;
        var mx = Math.max(r, g, b);
        var mn = Math.min(r, g, b);
        if (mx - mn <= 24) {
            if (mx <= 40) return { D: 'black', bright: 100 };
            return { D: 'white', bright: clampBrightInt(Math.round((mx / 255) * 100)) };
        }
        var D = nearestPhysioD(rgb);
        return { D: D, bright: brightnessForD(D, rgb) };
    }

    // Стартовые значения для узла без кадров ЖС — из его текущих цветов.
    function seedFromNode(node) {
        var n = node || {};
        var s = seedChannel({ r: n.stimR, g: n.stimG, b: n.stimB });
        var b = seedChannel({ r: n.bgR, g: n.bgG, b: n.bgB });
        return { stimD: s.D, stimBright: s.bright, bgD: b.D, bgBright: b.bright };
    }

    // Конец анимации по умолчанию: белый уходит в 2.0 D (сине-фиолетовый),
    // чёрный остаётся чёрным, числовой D сдвигается на +2 с упором в 2.0.
    function defaultEndD(startD) {
        if (startD === 'white') return 2;
        if (startD === 'black') return 'black';
        var n = parseFloat(startD);
        return Math.min(2, Math.round(((Number.isFinite(n) ? n : 0) + 2) * 10) / 10);
    }

    // Кадр ЖС по умолчанию для узла без кадров: старт = сид из цветов узла,
    // старт равен концу (статичный кадр), масштаб = масштаб узла.
    // Раньше этот кадр собирался дважды — при рендере инспектора и при «Применить».
    function defaultFrame(node) {
        var n = node || {};
        var seed = seedFromNode(n);
        var startScale = n.stimSizeScale != null ? n.stimSizeScale : 100;
        return {
            lifecycle: { delay1: 0, duration: 5, responseTime: 0, delay2: 0 },
            stim: {
                startD: seed.stimD,
                endD: defaultEndD(seed.stimD),
                startBright: seed.stimBright,
                endBright: seed.stimBright,
                startSize: startScale,
                endSize: startScale
            },
            bg: {
                startD: seed.bgD,
                endD: seed.bgD,
                startBright: seed.bgBright,
                endBright: seed.bgBright
            },
            repeats: 1,
            step: 0.1,
            mode: 'smooth'
        };
    }

    // ==================== КОНТРАСТ (П1) ====================
    // Ползунок −100…+100 ↔ яркости стимула и фона (%) с нормировкой,
    // чтобы соотношение сохранялось, а не «срезалось» в 100 %.
    function contrastFromBrightness(sb, bb) {
        var a = clampBrightInt(sb);
        var b = clampBrightInt(bb);
        var sum = a + b;
        if (!(sum > 0)) return 0;
        return Math.max(-100, Math.min(100, Math.round(((a - b) / sum) * 100)));
    }

    function brightnessFromContrast(c, base) {
        var cc = clamp(Number(c) || 0, -100, 100) / 100;
        var b0 = clampBrightInt(base);
        var s = b0 * (1 + cc);
        var b2 = b0 * (1 - cc);
        var mx = Math.max(s, b2);
        if (mx > 100) {
            var k = 100 / mx;
            s *= k;
            b2 *= k;
        }
        return { stim: clampBrightInt(s), bg: clampBrightInt(b2) };
    }

    // Базовая яркость по паре яркостей (обратная задача ползунка).
    function baseFromBrightness(sb, bb) {
        return clampBrightInt((clampBrightInt(sb) + clampBrightInt(bb)) / 2);
    }

    global.VissortStimulus = {
        // числа
        num: num,
        clamp: clamp,
        clampBright: clampBright,
        clampBrightInt: clampBrightInt,
        lerp: lerp,
        // цвет
        isColorToken: isColorToken,
        colorByD: colorByD,
        // кадр ЖС
        frameTiming: frameTiming,
        resolveFrame: resolveFrame,
        fillFromBg: fillFromBg,
        // вид для рисования
        viewFromNode: viewFromNode,
        resolveView: resolveView,
        baseSizePx: baseSizePx,
        // сид узла
        nearestPhysioD: nearestPhysioD,
        brightnessForD: brightnessForD,
        seedChannel: seedChannel,
        seedFromNode: seedFromNode,
        defaultEndD: defaultEndD,
        defaultFrame: defaultFrame,
        // контраст
        contrastFromBrightness: contrastFromBrightness,
        brightnessFromContrast: brightnessFromContrast,
        baseFromBrightness: baseFromBrightness
    };
})(typeof window !== 'undefined' ? window : globalThis);
