// ============================================================
// vissort-core.js
// Shared utilities for Vissort Studio (admin + player).
// All functions are exposed via window.VissortCore.
// Извлечено из app.js и player-runtime.js.
// Load BEFORE app.js / player-runtime.js.
// ============================================================
(function (global) {
    'use strict';

    // ==================== CONSTANTS ====================
    const TIME_UNITS = { ms: 1, s: 1000, min: 60000 };

    // Cyrillic direction strings (escaped for encoding safety)
    const DIR = {
        up: '\u0432\u0432\u0435\u0440\u0445', // vverh
        down: '\u0432\u043d\u0438\u0437', // vniz
        left: '\u0432\u043b\u0435\u0432\u043e', // vlevo
        right: '\u0432\u043f\u0440\u0430\u0432\u043e' // vpravo
    };

    // ==================== ACUITY / MATH ====================
    // Коэффициент перевода: 1 угловая минута на 1 м ≈ 0.2909 мм (визуальный угол),
    // но для офтальмологической формулы Сивцева используется 1.454 (табличный коэффициент).
    const ACUITY_MM_COEFF = 1.454;

    function acuityToSizeMm(acuity, distanceMeters) {
        const d = distanceMeters && distanceMeters > 0 ? distanceMeters : 1;
        const V = Math.max(0.01, acuity || 1.0);
        return (d * ACUITY_MM_COEFF) / V;
    }
    function acuityToSizePx(acuity, distanceMeters, ppi) {
        const sizeMm = acuityToSizeMm(acuity, distanceMeters);
        const dpr = window.devicePixelRatio || 1;
        const physicalPx = (sizeMm * (ppi || 96)) / 25.4;
        return Math.round(Math.max(1, Math.min(3000, physicalPx / dpr)));
    }
    function acuityToFontSizePx(acuity, distanceMeters, ppi) {
        const xHeightMm = acuityToSizeMm(acuity, distanceMeters);
        const fontSizeMm = xHeightMm / 0.5;
        const dpr = window.devicePixelRatio || 1;
        const physicalPx = (fontSizeMm * (ppi || 96)) / 25.4;
        return Math.round(Math.max(8, Math.min(2000, physicalPx / dpr)));
    }
    function detectDeviceType() {
        const ua = navigator.userAgent || '';
        if (/iPad|Tablet|PlayBook|Silk/i.test(ua) && !/Mobile/i.test(ua)) return 'tablet';
        if (/Android|iPhone|iPad|iPod|Mobile|Opera Mini|IEMobile/i.test(ua)) return 'mobile';
        return 'desktop';
    }
    function detectPPIHeuristic() {
        const type = detectDeviceType();
        const dpr = window.devicePixelRatio || 1;
        if (type === 'mobile') {
            if (dpr >= 3.5) return 500;
            if (dpr >= 3) return 460;
            if (dpr >= 2.75) return 400;
            if (dpr >= 2) return 320;
            return 220;
        }
        if (type === 'tablet') return dpr >= 2 ? 264 : 160;
        return Math.round(96 * dpr);
    }
    function loadPPI() {
        const s = localStorage.getItem('screenPPI');
        return s && !isNaN(parseInt(s)) ? parseInt(s) : detectPPIHeuristic();
    }

    // ==================== TIME ====================
    function msToUnit(ms, unit) {
        return ms / TIME_UNITS[unit];
    }
    function unitToMs(v, unit) {
        return v * TIME_UNITS[unit];
    }
    function detectUnit(ms) {
        if (ms >= 60000 && ms % 60000 === 0) return 'min';
        if (ms >= 1000 && ms % 1000 === 0) return 's';
        if (ms === 0) return 's';
        return 'ms';
    }

    // ==================== COLORS ====================
    function hexToRgb(hex) {
        const r = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
        return r
            ? { r: parseInt(r[1], 16), g: parseInt(r[2], 16), b: parseInt(r[3], 16) }
            : { r: 0, g: 0, b: 0 };
    }
    function rgbToHex(r, g, b) {
        const s = (c) => Math.min(255, Math.max(0, c || 0));
        return '#' + [s(r), s(g), s(b)].map((c) => c.toString(16).padStart(2, '0')).join('');
    }
    function lerpColor(from, to, t) {
        return {
            r: Math.round(from.r + (to.r - from.r) * t),
            g: Math.round(from.g + (to.g - from.g) * t),
            b: Math.round(from.b + (to.b - from.b) * t)
        };
    }

    // ==================== DYNAMIC PHASES ====================
    function buildGenericDynamicPhases(color1, midEnabled, color3, color2, reverse) {
        const A = color1 || { r: 255, g: 0, b: 0 };
        const B = color2 || { r: 0, g: 0, b: 255 };
        let base;
        if (midEnabled && color3) {
            base = [
                { from: A, to: color3 },
                { from: color3, to: B }
            ];
        } else {
            base = [{ from: A, to: B }];
        }
        if (reverse === true) {
            return base.concat(
                base
                    .slice()
                    .reverse()
                    .map((ph) => ({ from: ph.to, to: ph.from }))
            );
        }
        return base;
    }
    function buildCirclePhases(colorA, midEnabled, colorMid, colorB, reverse) {
        let base;
        if (midEnabled && colorMid) {
            base = [
                { from: colorA, to: colorMid },
                { from: colorMid, to: colorB }
            ];
        } else {
            base = [{ from: colorA, to: colorB }];
        }
        if (reverse === true) {
            return base.concat(
                base
                    .slice()
                    .reverse()
                    .map((ph) => ({ from: ph.to, to: ph.from }))
            );
        }
        return base;
    }

    // ==================== SVG STIMULI ====================
    function generateLetterE(size, r, g, b, angle) {
        const a = angle == null ? 0 : angle;
        const t = size / 5;
        const path =
            'M 0 0 H ' +
            size +
            ' V ' +
            t +
            ' H ' +
            t +
            ' V ' +
            2 * t +
            ' H ' +
            (size - t) +
            ' V ' +
            3 * t +
            ' H ' +
            t +
            ' V ' +
            4 * t +
            ' H ' +
            size +
            ' V ' +
            size +
            ' H 0 Z';
        return (
            '<svg width="' +
            size +
            '" height="' +
            size +
            '" viewBox="0 0 ' +
            size +
            ' ' +
            size +
            '" xmlns="http://www.w3.org/2000/svg" shape-rendering="crispEdges">' +
            '<g transform="rotate(' +
            a +
            ', ' +
            size / 2 +
            ', ' +
            size / 2 +
            ')">' +
            '<path d="' +
            path +
            '" fill="rgb(' +
            r +
            ',' +
            g +
            ',' +
            b +
            ')"/></g></svg>'
        );
    }
    function generateLandoltRing(diameter, gapDirection, r, g, b, bgR, bgG, bgB) {
        const sw = diameter * 0.2;
        const gw = diameter * 0.2;
        const gl = diameter * 0.23;
        const sm = Math.max(1, sw * 0.1);
        const or_ = diameter / 2;
        const cx = diameter / 2;
        const cy = diameter / 2;
        let rx, ry, rw, rh;
        if (gapDirection === DIR.up || gapDirection === DIR.down) {
            rw = gw;
            rh = gl + sm;
            rx = cx - rw / 2;
            ry = gapDirection === DIR.up ? cy - or_ - sm : cy + or_ - rh + sm;
        } else {
            rw = gl + sm;
            rh = gw;
            ry = cy - rh / 2;
            rx = gapDirection === DIR.right ? cx + or_ - rw + sm : cx - or_ - sm;
        }
        return (
            '<svg width="' +
            diameter +
            '" height="' +
            diameter +
            '" viewBox="0 0 ' +
            diameter +
            ' ' +
            diameter +
            '" xmlns="http://www.w3.org/2000/svg">' +
            '<circle cx="' +
            cx +
            '" cy="' +
            cy +
            '" r="' +
            (or_ - sw / 2) +
            '" fill="none" ' +
            'stroke="rgb(' +
            r +
            ',' +
            g +
            ',' +
            b +
            ')" stroke-width="' +
            sw +
            '"/>' +
            '<rect x="' +
            rx +
            '" y="' +
            ry +
            '" width="' +
            rw +
            '" height="' +
            rh +
            '" fill="rgb(' +
            bgR +
            ',' +
            bgG +
            ',' +
            bgB +
            ')"/></svg>'
        );
    }
    function getCircleStimulusSVG(node, size) {
        const uid = 'cg_' + Math.random().toString(36).slice(2, 8);
        const cx = size / 2;
        const cy = size / 2;
        const r = size / 2;
        const innerEnabled = node.circleInnerEnabled !== false;
        const outerEnabled = node.circleOuterEnabled !== false;
        const innerR = Math.max(
            5,
            Math.min(95, node.circleInnerRadiusPct != null ? node.circleInnerRadiusPct : 40)
        );
        const innerFr = innerR / 100;
        const iA = node.circleInnerColor1 || { r: 255, g: 0, b: 0 };
        const iB = node.circleInnerColor2 || { r: 0, g: 0, b: 255 };
        const iMid = node.circleInnerMidEnabled ? node.circleInnerColor3 || { r: 255, g: 255, b: 0 } : null;
        const innerStops = [];
        if (iMid) {
            innerStops.push('<stop offset="0%" stop-color="rgb(' + iA.r + ',' + iA.g + ',' + iA.b + ')"/>');
            innerStops.push(
                '<stop offset="50%" stop-color="rgb(' + iMid.r + ',' + iMid.g + ',' + iMid.b + ')"/>'
            );
            innerStops.push('<stop offset="100%" stop-color="rgb(' + iB.r + ',' + iB.g + ',' + iB.b + ')"/>');
        } else {
            innerStops.push('<stop offset="0%" stop-color="rgb(' + iA.r + ',' + iA.g + ',' + iA.b + ')"/>');
            innerStops.push('<stop offset="100%" stop-color="rgb(' + iB.r + ',' + iB.g + ',' + iB.b + ')"/>');
        }
        const oA = node.circleOuterColor1 || { r: 0, g: 255, b: 0 };
        const oB = node.circleOuterColor2 || { r: 0, g: 128, b: 255 };
        const oMid = node.circleOuterMidEnabled ? node.circleOuterColor3 || { r: 0, g: 255, b: 255 } : null;
        const outerStops = [];
        outerStops.push(
            '<stop offset="0%" stop-color="rgb(' + oA.r + ',' + oA.g + ',' + oA.b + ')" stop-opacity="0"/>'
        );
        outerStops.push(
            '<stop offset="' +
                innerR +
                '%" stop-color="rgb(' +
                oA.r +
                ',' +
                oA.g +
                ',' +
                oA.b +
                ')" stop-opacity="1"/>'
        );
        if (oMid) {
            outerStops.push(
                '<stop offset="' +
                    (innerR + 100) / 2 +
                    '%" stop-color="rgb(' +
                    oMid.r +
                    ',' +
                    oMid.g +
                    ',' +
                    oMid.b +
                    ')"/>'
            );
        }
        outerStops.push('<stop offset="100%" stop-color="rgb(' + oB.r + ',' + oB.g + ',' + oB.b + ')"/>');
        const innerCircle = innerEnabled
            ? '<circle cx="' + cx + '" cy="' + cy + '" r="' + r * innerFr + '" fill="url(#' + uid + '_i)"/>'
            : '';
        const outerCircle = outerEnabled
            ? '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="url(#' + uid + '_o)"/>'
            : '';
        const html =
            '<svg width="' +
            size +
            '" height="' +
            size +
            '" viewBox="0 0 ' +
            size +
            ' ' +
            size +
            '" xmlns="http://www.w3.org/2000/svg"><defs>' +
            '<radialGradient id="' +
            uid +
            '_o" cx="50%" cy="50%" r="50%">' +
            outerStops.join('') +
            '</radialGradient>' +
            '<radialGradient id="' +
            uid +
            '_i" cx="50%" cy="50%" r="50%">' +
            innerStops.join('') +
            '</radialGradient>' +
            '</defs>' +
            outerCircle +
            innerCircle +
            '</svg>';
        return {
            html: html,
            bgColor: 'rgb(' + (node.bgR || 0) + ',' + (node.bgG || 0) + ',' + (node.bgB || 0) + ')',
            size: size,
            uid: uid,
            innerR: innerR,
            outerEnabled: outerEnabled,
            innerEnabled: innerEnabled
        };
    }
    function getStimulusSVG(node, size) {
        // Масштаб стимула (%) — единый множитель размера для статики и анимации:
        // в статике приходит из node.stimSizeScale (стартовое значение меню ЖС),
        // в анимации playDynamicStimulus пересчитывает его на каждом кадре.
        const scalePct = node.stimSizeScale != null ? node.stimSizeScale : 100;
        const sz = Math.max(4, Math.round(size * (Math.max(10, Math.min(300, scalePct)) / 100)));
        if (node.singleCircleEnabled) return getCircleStimulusSVG(node, sz);
        const sb = Math.max(0, Math.min(100, node.stimBrightness != null ? node.stimBrightness : 100)) / 100;
        const bb = Math.max(0, Math.min(100, node.bgBrightness != null ? node.bgBrightness : 100)) / 100;
        const r = Math.round((node.stimR != null ? node.stimR : 255) * sb);
        const g = Math.round((node.stimG != null ? node.stimG : 255) * sb);
        const b = Math.round((node.stimB != null ? node.stimB : 255) * sb);
        const bgR = Math.round((node.bgR || 0) * bb);
        const bgG = Math.round((node.bgG || 0) * bb);
        const bgB = Math.round((node.bgB || 0) * bb);
        let html;
        if (node.stimType === 'LANDOLT') {
            html = generateLandoltRing(
                sz,
                node.stimDirection || DIR.up,
                r,
                g,
                b,
                bgR,
                bgG,
                bgB
            );
        } else {
            const am = {};
            am[DIR.up] = 270;
            am[DIR.right] = 0;
            am[DIR.down] = 90;
            am[DIR.left] = 180;
            html = generateLetterE(sz, r, g, b, am[node.stimDirection] || 0);
        }
        return {
            html: html,
            bgColor: 'rgb(' + bgR + ',' + bgG + ',' + bgB + ')',
            size: sz
        };
    }

    // ==================== UTILS ====================
    function escapeHtml(str) {
        const d = document.createElement('div');
        d.textContent = str;
        return d.innerHTML;
    }

    // Текст книги без HTML-разметки (запрос владельца 29.12.2026): в .txt/.epub/.fb2
    // из интернета внутри текста остаются коды вроде `<ul><a name="3"></a><h2>`.
    // Порядок: сначала `&lt;`/`&gt;` (в книгах так прячут теги), затем снимаются блоки
    // script/style и комментарии, `</p>`/`<br>` дают перенос строки (абзац), потом
    // снимаются все остальные теги, и только затем разворачиваются прочие сущности.
    // Тег — только `<` + имя/слэш/`!`/`?`, поэтому «a < b и c > d» в тексте цело.
    function stripHtml(text) {
        let t = String(text == null ? '' : text);
        if (t.indexOf('<') === -1 && t.indexOf('&') === -1) return t;
        t = t.replace(/&lt;/gi, '<').replace(/&gt;/gi, '>');
        t = t
            .replace(/<(script|style)[\s\S]*?<\/\1\s*>/gi, ' ')
            .replace(/<!--[\s\S]*?-->/g, ' ')
            .replace(/<br\s*\/?>/gi, '\n')
            .replace(
                /<\/(p|div|li|h[1-6]|tr|ul|ol|table|section|article|blockquote|title|subtitle)\s*>/gi,
                '\n'
            )
            .replace(/<[a-zA-Z/!?][^>]*>/g, '');
        t = t
            .replace(/&nbsp;/gi, ' ')
            .replace(/&quot;/gi, '"')
            .replace(/&apos;|&#39;/gi, "'")
            .replace(/&mdash;/gi, '\u2014')
            .replace(/&ndash;/gi, '\u2013')
            .replace(/&hellip;/gi, '\u2026')
            .replace(/&laquo;/gi, '\u00AB')
            .replace(/&raquo;/gi, '\u00BB')
            .replace(/&ldquo;/gi, '\u201C')
            .replace(/&rdquo;/gi, '\u201D')
            .replace(/&#(\d+);/g, (m, d) => String.fromCharCode(parseInt(d, 10)))
            .replace(/&#x([0-9a-f]+);/gi, (m, h) => String.fromCharCode(parseInt(h, 16)))
            .replace(/&amp;/gi, '&');
        return t;
    }
    function getThreshold(size) {
        switch (size) {
            case 4:
                return 3;
            case 5:
                return 4;
            case 6:
                return 4;
            case 7:
                return 5;
            case 8:
                return 6;
            default:
                return Math.ceil(size / 2);
        }
    }
    function randomDirection() {
        const d = [DIR.up, DIR.down, DIR.left, DIR.right];
        return d[Math.floor(Math.random() * d.length)];
    }
    function hashCode(str) {
        let h = 0;
        for (let i = 0; i < str.length; i++) {
            h = (h << 5) - h + str.charCodeAt(i);
            h |= 0;
        }
        return Math.abs(h).toString(36);
    }
    async function sha1(str) {
        if (!window.crypto || !window.crypto.subtle) return 'weak-' + hashCode(str);
        const buf = new TextEncoder().encode(str);
        const hb = await window.crypto.subtle.digest('SHA-1', buf);
        return Array.from(new Uint8Array(hb))
            .map((b) => b.toString(16).padStart(2, '0'))
            .join('');
    }

    // ==================== FLASH CELL ====================
    // Подсветка клетки в compare-режиме «найти одинаковые».
    // Принимает индекс клетки (data-index), а не DOM-элемент.
    function flashCell(idx, kind) {
        const el = document.querySelector('.grid-cell[data-index="' + idx + '"]');
        if (!el) return;
        const ob = el.style.border,
            os = el.style.boxShadow;
        if (kind === 'selected') {
            el.style.border = '3px solid #38bdf8';
            el.style.boxShadow = '0 0 12px #38bdf8';
        } else if (kind === 'found') {
            el.style.border = '4px solid #22c55e';
            el.style.boxShadow = '0 0 20px #22c55e';
        } else if (kind === 'wrong') {
            el.style.border = '4px solid #ef4444';
            el.style.boxShadow = '0 0 20px #ef4444';
            setTimeout(() => {
                el.style.border = ob;
                el.style.boxShadow = os;
            }, 400);
        } else if (kind === 'unselect') {
            el.style.border = ob;
            el.style.boxShadow = os;
        }
    }

    // ==================== РАБОЧЕЕ ПОЛЕ: ГРАНИЦЫ И ГЕОМЕТРИЯ ====================
    // Режимы «Определение» (узел «Стимул») и «Сравнение»: рабочее поле — квадрат,
    // вписанный в зону стимула. Сторона = высота зоны минус высота блока ответов
    // (стрелки направления или «Да / Нет»): квадрат центрируется по горизонтали и
    // занимает полосу над блоком ответов. Всё, что рисует плеер (стимул, сетка,
    // клетки сравнения, периферия), считается от этого квадрата: `applyFieldArea`
    // переносит в квадрат рабочий элемент (#stim), поэтому размеры и соотношения
    // остаются внутри поля. Рамка (#field-border) живёт в контейнере зоны
    // (#stim-display), а не в #stim: #stim плееры чистят на каждом шаге.
    // Клики рамка пропускает (pointer-events: none), включается узлом
    // (`showFieldBorder`).
    const FIELD_BORDER_ID = 'field-border';

    // Сколько высоты зоны занимает блок ответов (его высота + отступ от низа зоны).
    // Скрытый блок (display: none) меряем, временно показав его невидимым: блоки
    // ответов absolute/fixed, на раскладку зоны не влияют, кадр не рисуется —
    // зато сторона поля не зависит от того, успели ли показать кнопки (первый шаг
    // серии не «прыгает» на всю высоту зоны). Если замерить не удалось — берём
    // последний известный замер.
    function fieldBorderReserve(container, block) {
        if (!block) return 0;
        const cr = container.getBoundingClientRect ? container.getBoundingClientRect() : null;
        if (!cr || cr.height <= 0) return block._fbReserve || 0;
        let br = block.getBoundingClientRect ? block.getBoundingClientRect() : null;
        if (!br || br.height <= 0) {
            const prevDisplay = block.style.display;
            const prevVisibility = block.style.visibility;
            block.style.visibility = 'hidden';
            block.style.display = 'flex';
            br = block.getBoundingClientRect();
            block.style.display = prevDisplay;
            block.style.visibility = prevVisibility;
        }
        if (!br || br.height <= 0) return block._fbReserve || 0;
        const reserve = Math.round(cr.bottom - br.top);
        if (reserve <= 0) return 0;
        block._fbReserve = Math.min(Math.round(cr.height), reserve);
        return block._fbReserve;
    }

    // Геометрия рабочего поля относительно зоны: квадрат по центру по горизонтали,
    // прижат к верху. null — зона ещё не разложена.
    function fieldRect(container, block) {
        if (!container) return null;
        const w = container.clientWidth || 0;
        const h = container.clientHeight || 0;
        if (w <= 0 || h <= 0) return null;
        const reserve = fieldBorderReserve(container, block);
        const side = Math.max(0, Math.min(h - reserve, w));
        return { left: Math.round((w - side) / 2), top: 0, side: side, width: side, height: side };
    }

    // Рабочее поле как контейнер: `workEl` (#stim) получает геометрию квадрата —
    // стимул центрируется в поле, а сетка, клетки сравнения и периферия считают
    // размеры от него (они читают clientWidth/clientHeight этого элемента).
    // visible === false возвращает элементу прежний вид (зона целиком).
    function applyFieldArea(container, block, visible, workEl) {
        const rect = visible ? fieldRect(container, block) : null;
        if (workEl && workEl.style) {
            if (rect && rect.side > 0) {
                workEl.style.position = 'absolute';
                workEl.style.left = rect.left + 'px';
                workEl.style.top = rect.top + 'px';
                workEl.style.width = rect.side + 'px';
                workEl.style.height = rect.side + 'px';
                workEl.style.overflow = 'hidden';
            } else if (!visible) {
                workEl.style.position = '';
                workEl.style.left = '';
                workEl.style.top = '';
                workEl.style.width = '';
                workEl.style.height = '';
                workEl.style.overflow = '';
            }
            workEl._fieldRect = rect || null;
        }
        return rect;
    }

    // Рамка + рабочее поле. workEl необязателен (без него двигается только рамка).
    // visible управляет ТОЛЬКО видимостью рамки: рабочее поле — один и тот же квадрат
    // при показанных и скрытых границах (запрос владельца 29.12.2026), иначе снятая
    // галочка меняла бы геометрию стимула/текста, а не только вид границ.
    function updateFieldBorder(container, block, visible, workEl) {
        if (!container) return null;
        const show = visible !== false;
        let el = container.querySelector('#' + FIELD_BORDER_ID);
        if (!el) {
            el = document.createElement('div');
            el.id = FIELD_BORDER_ID;
            el.className = FIELD_BORDER_ID;
            el.style.cssText =
                'position:absolute;box-sizing:border-box;pointer-events:none;z-index:4;' +
                'border:2px solid rgba(255,255,255,0.35);';
            container.appendChild(el);
        }
        el._fbBlock = block || null;
        if (workEl) el._fbWork = workEl;
        el._fbOn = show; // поле включено галочкой (рамка может быть скрыта)
        // Сначала поле, потом рамка: сторона у них одна и та же.
        const rect = applyFieldArea(container, el._fbBlock, true, el._fbWork);
        el.style.display = show && rect ? 'block' : 'none';
        if (!rect) return el; // зона ещё не разложена
        el.style.width = rect.side + 'px';
        el.style.height = rect.side + 'px';
        el.style.left = rect.left + 'px';
        el.style.top = rect.top + 'px';
        return el;
    }

    // Снять поле совсем (режим закрыт): рамка скрыта, рабочему элементу возвращена
    // вся зона. Галочка «Показывать границы» сюда не ведёт — она лишь прячет рамку.
    function hideFieldBorder(container, workEl) {
        const el = container && container.querySelector ? container.querySelector('#' + FIELD_BORDER_ID) : null;
        if (el) {
            el.style.display = 'none';
            el._fbOn = null;
        }
        if (workEl) applyFieldArea(container, el ? el._fbBlock : null, false, workEl);
    }

    // Пересчёт при смене размера окна (поворот экрана, F11, панели браузера).
    // Поле пересчитывается и со скрытой рамкой (_fbOn === true): геометрия от галочки
    // не зависит.
    if (typeof global.addEventListener === 'function') {
        global.addEventListener('resize', function () {
            const list = document.querySelectorAll('#' + FIELD_BORDER_ID);
            for (let i = 0; i < list.length; i++) {
                const el = list[i];
                if (!el.parentElement || el._fbOn === null) continue;
                updateFieldBorder(el.parentElement, el._fbBlock, el._fbOn !== false, el._fbWork);
            }
        });
    }

    // ==================== OKLCH + colorTable ====================
    function rgbToLinear(c) { c /= 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }
    function linearToRgb(c) { return c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055; }
    function rgbToOklch(r, g, b) {
        const lr = rgbToLinear(r), lg = rgbToLinear(g), lb = rgbToLinear(b);
        const L = 0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb;
        const M = 0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb;
        const S = 0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb;
        const l_ = Math.cbrt(L), m_ = Math.cbrt(M), s_ = Math.cbrt(S);
        const L_ok = 0.2104542553 * l_ + 0.7936177850 * m_ - 0.0040720468 * s_;
        const a = 1.9779984951 * l_ - 2.4285922050 * m_ + 0.4505937099 * s_;
        const b_ = 0.0259040371 * l_ + 0.7827717662 * m_ - 0.8086757660 * s_;
        const C = Math.sqrt(a * a + b_ * b_);
        let H = Math.atan2(b_, a) * 180 / Math.PI;
        if (H < 0) H += 360;
        return { L: L_ok * 100, C, H };
    }
    function oklchToRgb(L, C, H) {
        const L_ok = L / 100;
        const a = C * Math.cos(H * Math.PI / 180);
        const b_ = C * Math.sin(H * Math.PI / 180);
        const l_ = L_ok + 0.3963377774 * a + 0.2158037573 * b_;
        const m_ = L_ok - 0.1055613458 * a - 0.0638541728 * b_;
        const s_ = L_ok - 0.0894841775 * a - 1.2914855480 * b_;
        const l = l_ * l_ * l_, m = m_ * m_ * m_, s = s_ * s_ * s_;
        const r_lin =  4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
        const g_lin = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
        const b_lin = -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s;
        return {
            r: Math.round(Math.max(0, Math.min(255, linearToRgb(r_lin) * 255))),
            g: Math.round(Math.max(0, Math.min(255, linearToRgb(g_lin) * 255))),
            b: Math.round(Math.max(0, Math.min(255, linearToRgb(b_lin) * 255)))
        };
    }
    // ==================== ФИЗИОЛОГИЧЕСКАЯ ШКАЛА ДИОПТРИЙ (LCA) ====================
    // D — это НЕ «яркость» и НЕ «контраст», а продольная хроматическая аберрация глаза
    // (longitudinal chromatic aberration, LCA): показатель преломления сред глаза падает
    // с ростом длины волны (нормальная дисперсия, Коши: n(λ) = n0 + B/λ²), поэтому короткие
    // волны преломляются сильнее и фокусируются ближе к хрусталику (относительная миопия).
    // Отсюда шкала D ↔ цвет:
    //     0.0 дптр → красный (≈670 нм, длинноволновой эталон)
    //     2.0 дптр → сине-фиолетовый (≈423 нм)
    //
    // Количественная основа (проверяемая по литературе):
    //   • n (589 нм): роговица 1.376, влага передней камеры 1.336, хрусталик 1.42→1.386,
    //     стекловидное тело 1.336; Δn на 400→700 нм ≈ 0.012…0.02 (нормальная дисперсия);
    //   • редуцированный глаз (Emsley): P = n/r, r = 5.55 мм → P ≈ 60 дптр, поэтому ΔP = Δn/r;
    //   • измеренная LCA глаза: ≈2.4 дптр на 400→700 нм (Bedford & Wyszecki, 1957;
    //     Thibos et al., 1992 — модель «chromatic eye»); на 420→670 нм ≈ 2.0 дптр.
    // Калибровка: CDR(670→400 нм) = 2.4 дптр ⇒ λ(2.0 дптр) ≈ 423 нм, λ(0 дптр) = 670 нм.
    var PHYSIO = {
        MAX_D: 2,             // верх шкалы ЖС, дптр
        REF_NM: 670,          // 0 дптр — длинноволновой красный
        CDR_670_400: 2.4,     // хроматическая разность рефракции 670→400 нм, дптр
        LAMBDA_MIN_NM: 380,   // границы видимого диапазона для λ→RGB
        LAMBDA_MAX_NM: 780
    };
    // Коэффициент Коши (дптр·мкм²): D(λ) = K·(1/λ² − 1/λ_ref²), λ в мкм
    PHYSIO.K = PHYSIO.CDR_670_400 / (1 / Math.pow(0.400, 2) - 1 / Math.pow(0.670, 2));

    // D (дптр) → длина волны (нм): обратная к D(λ) = K·(1/λ² − 1/λ_ref²)
    function defocusToWavelength(D) {
        var d = Math.max(0, Math.min(PHYSIO.MAX_D, isFinite(D) ? D : 0));
        var inv = d / PHYSIO.K + 1 / Math.pow(PHYSIO.REF_NM / 1000, 2);
        var nm = 1000 / Math.sqrt(inv);
        return Math.max(PHYSIO.LAMBDA_MIN_NM, Math.min(PHYSIO.LAMBDA_MAX_NM, nm));
    }

    // Длина волны → RGB: спектральное приближение (Bruton), максимум канала = 255.
    // Точная колориметрия тут не нужна: абсолютная яркость задаётся «Яркость %»/контрастом.
    // Спад видимости на краях сохранён, иначе 670 и 646 нм дают одинаковый «чистый красный»
    // и шаг 0.0 → 0.1 дптр визуально неразличим (V(λ) на 670 нм ≈ 0.06 от максимума).
    function wavelengthToRgb(nm) {
        var r = 0, g = 0, b = 0, f = 1;
        if (nm >= 380 && nm < 440) { r = -(nm - 440) / 60; b = 1; }
        else if (nm < 490) { g = (nm - 440) / 50; b = 1; }
        else if (nm < 510) { g = 1; b = -(nm - 510) / 20; }
        else if (nm < 580) { r = (nm - 510) / 70; g = 1; }
        else if (nm < 645) { r = 1; g = -(nm - 645) / 65; }
        else { r = 1; }
        if (nm > 645) f = Math.max(0.25, 0.65 - 0.0114 * (nm - 670));
        else if (nm < 420) f = 0.3 + 0.7 * (nm - 380) / 40;
        var gamma = 0.8; // как в стандартном алгоритме Bruton
        return {
            r: Math.round(255 * Math.pow(Math.max(0, r) * f, gamma)),
            g: Math.round(255 * Math.pow(Math.max(0, g) * f, gamma)),
            b: Math.round(255 * Math.pow(Math.max(0, b) * f, gamma))
        };
    }

    // Название цвета по длине волны — для подписей D в панелях
    function colorNameByWavelength(nm) {
        if (nm >= 635) return 'Красный';
        if (nm >= 590) return 'Оранжевый';
        if (nm >= 560) return 'Жёлтый';
        if (nm >= 530) return 'Жёлто-зелёный';
        if (nm >= 490) return 'Зелёный';
        if (nm >= 470) return 'Бирюзовый';
        if (nm >= 440) return 'Голубой';
        if (nm >= 420) return 'Синий';
        return 'Фиолетово-синий';
    }

    // Единая шкала (шаг 0.1 дптр, 0.0…2.0 = 21 точка). ИСТОЧНИК ИСТИНЫ для всех панелей.
    var PHYSIO_SCALE = (function () {
        var out = [];
        for (var i = 0; i <= PHYSIO.MAX_D * 10; i++) {
            var d = i / 10;
            var nm = Math.round(defocusToWavelength(d));
            out.push({ diopters: d, wavelength_nm: nm, name: colorNameByWavelength(nm), rgb: wavelengthToRgb(nm) });
        }
        return out;
    })();

    // Совместимость со старыми панелями/сценами: colorTable[i] = цвет при D = i/10
    var colorTable = PHYSIO_SCALE.map(function (p) { return p.rgb; });

    // Белый и чёрный — ВНЕ шкалы LCA (у них нет длины волны), поэтому в меню цвета
    // они стоят первыми отдельными пунктами и передаются строковыми токенами
    // 'white' / 'black' наравне с числовым D (0…2 дптр).
    var COLOR_TOKENS = {
        white: { r: 255, g: 255, b: 255 },
        black: { r: 0, g: 0, b: 0 }
    };
    function isColorToken(v) {
        return v === 'white' || v === 'black';
    }

    // Цвет по D (или токену white/black) с линейной интерполяцией между шагами
    // 0.1 дптр; brightness — % поверх цвета.
    function getColorByD(D, brightness) {
        var br = Math.max(0, Math.min(100, isFinite(brightness) ? brightness : 100)) / 100;
        if (isColorToken(D)) {
            var tok = COLOR_TOKENS[D];
            return {
                r: Math.round(tok.r * br),
                g: Math.round(tok.g * br),
                b: Math.round(tok.b * br)
            };
        }
        var d = Math.max(0, Math.min(PHYSIO.MAX_D, isFinite(D) ? D : 0));
        var idxFloat = d * 10;
        var i1 = Math.floor(idxFloat);
        var i2 = Math.min(PHYSIO_SCALE.length - 1, Math.ceil(idxFloat));
        var t = idxFloat - i1;
        var c1 = PHYSIO_SCALE[i1].rgb, c2 = PHYSIO_SCALE[i2].rgb;
        return {
            r: Math.round((c1.r + (c2.r - c1.r) * t) * br),
            g: Math.round((c1.g + (c2.g - c1.g) * t) * br),
            b: Math.round((c1.b + (c2.b - c1.b) * t) * br)
        };
    }

    // ==================== playDynamicStimulus (общий для preview и графа) ====================
    function playDynamicStimulus(node, opts) {
        var state = opts.state || {};
        var callbacks = opts.callbacks || {};

        if (!state.playerRunning || state.isPaused) return;

        var dyn = node.params.stimulusDynamic;
        var frames = (dyn && dyn.frames) ? dyn.frames : [];
        if (frames.length === 0) return;

        // Берем ТОЛЬКО ОДИН кадр по индексу (передается через opts.frameIndex)
        var frameIndex = opts.frameIndex || 0;
        if (frameIndex >= frames.length) frameIndex = 0; // Зацикливаем, если кадров меньше, чем серия
        var frame = frames[frameIndex];

        // База размера — та же, что у обычного (статичного) показа: физический размер
        // по остроте/дистанции/PPI. Раньше здесь брались 80 % контейнера, поэтому при
        // включении «Динамики» стимул скачком вырастал (100 % кадра ≠ 100 % статики).
        // Множитель кадра (startSize → endSize, %) применяется дальше через stimSizeScale.
        // Острота — адаптивная узла (state.gNodeAcuityCurrent, её ведёт плеер графа),
        // дистанция — измеренная камерой (state.curDistanceM, как effectiveDistance у
        // статики), иначе объявленная узлом: без этого ЖС не реагировал ни на адаптацию
        // остроты, ни на смену дистанции — размер замирал на V старт и дистанции узла.
        var dynAcuity = state.gNodeAcuityCurrent != null ? state.gNodeAcuityCurrent : num(node.stimAcuity, 1.0);
        var declaredDist = num(node.stimDistance, 1);
        var curDist = state.curDistanceM;
        var dynDist =
            typeof curDist === 'number' && isFinite(curDist) && curDist > 0.2 && curDist < 10
                ? curDist
                : declaredDist;
        var eff = acuityToSizePx(dynAcuity, dynDist, num(node.stimPPI, 96));
        var baseNode = JSON.parse(JSON.stringify(node));

        // ==================== ЦВЕТ = ХРОМАТИЧЕСКАЯ ШКАЛА (LCA) ====================
        // D (0…2 дптр) — продольная хроматическая аберрация глаза: 0 = красный (670 нм),
        // 2 = сине-фиолетовый (423 нм). Оттенок стимула и фона считается по единой шкале
        // PHYSIO_SCALE / getColorByD (физика — в разделе «ФИЗИОЛОГИЧЕСКАЯ ШКАЛА ДИОПТРИЙ»).
        // Яркость и масштаб приходят только из полей кадра (startBright/endBright,
        // startSize/endSize): скрытых множителей к цвету узла больше нет.
        function num(v, def) {
            return typeof v === 'number' && isFinite(v) ? v : def;
        }
        function clampBright(v) {
            return Math.max(0, Math.min(100, isFinite(v) ? v : 100));
        }
        function lerpNum(a, b, t) {
            return a + (b - a) * t;
        }

        function renderFrame(frame, t) {
            var st = frame.stim || {};
            var bgs = frame.bg || {};

            // D → цвет по физиологической шкале (0 дптр = красный 670 нм … 2 дптр = 423 нм).
            // Белый/чёрный — вне шкалы (токены 'white'/'black').
            var stimStart = st.startD != null ? st.startD : 0;
            var stimEnd = st.endD != null ? st.endD : stimStart;
            var bgStart = bgs.startD != null ? bgs.startD : 0;
            var bgEnd = bgs.endD != null ? bgs.endD : bgStart;

            // Оба конца — шаги шкалы: интерполируем D (цвет «плывёт» по спектру).
            // Если хотя бы один конец — белый/чёрный, D не определён → интерполируем RGB.
            function baseColor(startVal, endVal, k) {
                if (typeof startVal === 'number' && typeof endVal === 'number') {
                    return getColorByD(lerpNum(startVal, endVal, k));
                }
                var cs = getColorByD(startVal, 100), ce = getColorByD(endVal, 100);
                return {
                    r: Math.round(lerpNum(cs.r, ce.r, k)),
                    g: Math.round(lerpNum(cs.g, ce.g, k)),
                    b: Math.round(lerpNum(cs.b, ce.b, k))
                };
            }

            var stimColor = baseColor(stimStart, stimEnd, t);
            var bgColor = baseColor(bgStart, bgEnd, t);

            // Яркость кадра — АБСОЛЮТНАЯ (0…100 % цвета шкалы), без скрытых множителей:
            // единственный источник яркости — «Яркость %» старт/конец в меню ЖС.
            var stimBright = clampBright(lerpNum(num(st.startBright, 100), num(st.endBright, num(st.startBright, 100)), t));
            var bgBright = clampBright(lerpNum(num(bgs.startBright, 100), num(bgs.endBright, num(bgs.startBright, 100)), t));

            // Масштаб стимула (%) анимируется вместе с D (100 % = как задано).
            var stimSize = lerpNum(num(st.startSize, 100), num(st.endSize, num(st.startSize, 100)), t);

            baseNode.stimR = stimColor.r;
            baseNode.stimG = stimColor.g;
            baseNode.stimB = stimColor.b;
            baseNode.bgR = bgColor.r;
            baseNode.bgG = bgColor.g;
            baseNode.bgB = bgColor.b;
            baseNode.stimBrightness = stimBright;
            baseNode.bgBrightness = bgBright;
            baseNode.stimSizeScale = Math.max(10, Math.min(300, stimSize));

            var svgData = global.VissortCore.getStimulusSVG(baseNode, eff);
            callbacks.displayStimulus(svgData.html, {
                r: Math.round((bgColor.r * bgBright) / 100),
                g: Math.round((bgColor.g * bgBright) / 100),
                b: Math.round((bgColor.b * bgBright) / 100)
            });
        }

        // Тайминги кадра: «Задержка 1» — пауза перед началом перехода (кадр всё это
        // время показан в стартовом виде), «Показ» — длительность перехода.
        // responseTime/delay2 хранятся в кадре для логики серии.
        var lc = frame.lifecycle || {};
        var duration = (lc.duration ? lc.duration : 10) * 1000;
        var delayMs = (lc.delay1 > 0 ? lc.delay1 : 0) * 1000;
        var startTime = performance.now() + delayMs;

        function animate() {
            if (!state.playerRunning || state.isPaused) return;
            // Пока не истекла «Задержка 1», elapsed = 0 → t = 0 (стартовый вид)
            var elapsed = Math.max(0, performance.now() - startTime);
            var t = Math.min(1, elapsed / duration);

            renderFrame(frame, t);

            if (t < 1) {
                requestAnimationFrame(animate);
            } else {
                // Кадр завершен, сообщаем плееру
                if (callbacks.onFrameEnd) callbacks.onFrameEnd(node);
            }
        }

        // Запускаем анимацию
        animate();
    }
    // ==================== СТРАНИЦЫ ЧТЕНИЯ: ПРИВЯЗКА К ТЕКСТУ ====================
    // Текст книги живёт в CSS-колонках (#reading-content внутри #reading-viewport):
    // страница = колонка. При переформатировании (кнопки «Не вижу» / «Вижу хорошо»,
    // смена шрифта) номер страницы ничего не значит — текст перетекает. Поэтому
    // запоминаем привязку — смещение в символах склеенного текста абзацев
    // (pars.join('\n')) первого символа текущей страницы, — а после
    // переформатирования разрезаем абзац по этому месту и просим браузер начать
    // колонку с того же слова (break-before: column).
    // Пустая строка в начале (запрос владельца 29.12.2026): первая строка не уходит
    // под кнопки панели чтения; отступ абзаца снят — ровно одна строка текста.
    const READ_PRE = '<p data-read="pre" style="margin:0"><br></p>';

    // Отрисовать абзацы книги. Текст запоминается на #reading-content (_readPars) —
    // из него потом строится разрез по привязке.
    function renderReadingPages(content, pars) {
        if (!content) return [];
        const list = (pars || []).map(function (s) { return String(s); });
        content._readPars = list;
        content._readAnchor = 0;
        content.innerHTML =
            READ_PRE +
            list.map(function (s) { return '<p data-read="1">' + escapeHtml(s) + '</p>'; }).join('');
        return list;
    }

    // Текстовые узлы абзацев в порядке чтения: { node, start, len }. Абзац,
    // разрезанный привязкой (data-read-cont), продолжает предыдущий — перевода
    // строки в склеенном тексте между ними нет.
    function readingSegments(content) {
        const segs = [];
        if (!content) return segs;
        const list = content.querySelectorAll('p[data-read]');
        let off = 0;
        for (let k = 0; k < list.length; k++) {
            const p = list[k];
            if (p.getAttribute('data-read') === 'pre') continue;
            const node = p.firstChild && p.firstChild.nodeType === 3 ? p.firstChild : null;
            if (!node || !node.data.length) continue;
            if (segs.length && !p.hasAttribute('data-read-cont')) off += 1; // '\n' между абзацами
            segs.push({ node: node, start: off, len: node.data.length });
            off += node.data.length;
        }
        return segs;
    }

    function _readLocate(segs, off) {
        let lo = 0, hi = segs.length - 1, res = 0;
        while (lo <= hi) {
            const mid = (lo + hi) >> 1;
            if (segs[mid].start <= off) { res = mid; lo = mid + 1; } else hi = mid - 1;
        }
        const s = segs[res];
        return { seg: s, i: Math.max(0, Math.min(off - s.start, s.len - 1)) };
    }

    function _readCharLeft(range, loc) {
        range.setStart(loc.seg.node, loc.i);
        range.setEnd(loc.seg.node, Math.min(loc.i + 1, loc.seg.len));
        return range.getBoundingClientRect().left;
    }

    // Привязка текущей страницы: смещение (в символах склеенного текста абзацев)
    // первого её символа. null — текста или раскладки ещё нет.
    function readingPageAnchor(viewport, content) {
        const vp = viewport || document.getElementById('reading-viewport');
        const cnt = content || document.getElementById('reading-content');
        if (!vp || !cnt) return null;
        const W = vp.clientWidth;
        if (W <= 0) return null;
        const segs = readingSegments(cnt);
        if (!segs.length) return null;
        const page = Math.max(0, Math.round(vp.scrollLeft / W));
        // Левый край страницы в координатах текста. Порядок символов совпадает с
        // порядком колонок, поэтому «символ не левее края страницы» монотонен по
        // тексту — годится двоичный поиск.
        const left = page * W;
        const cntLeft = cnt.getBoundingClientRect().left;
        const range = cnt.ownerDocument.createRange();
        const last = segs[segs.length - 1];
        let lo = 0, hi = last.start + last.len - 1, found = -1;
        while (lo <= hi) {
            const mid = (lo + hi) >> 1;
            const x = _readCharLeft(range, _readLocate(segs, mid)) - cntLeft;
            if (x >= left - 0.5) { found = mid; hi = mid - 1; } else lo = mid + 1;
        }
        return found >= 0 ? found : null;
    }

    // Перерисовать текст чтения так, чтобы колонка начиналась с привязки.
    // Возвращает номер страницы (колонки) с привязкой; -1 — текста/привязки нет
    // (вызывающий остаётся на прежнем номере страницы).
    function readingApplyAnchor(viewport, content, anchor) {
        const vp = viewport || document.getElementById('reading-viewport');
        const cnt = content || document.getElementById('reading-content');
        const pars = cnt && cnt._readPars;
        if (!vp || !cnt || !pars || !pars.length) return -1;
        const W = vp.clientWidth;
        if (W <= 0) return -1;
        const off = Math.max(0, Math.floor(anchor || 0));
        // Абзац и место в нём.
        let parIdx = -1, inPar = 0, start = 0;
        for (let k = 0; k < pars.length; k++) {
            const len = pars[k].length;
            if (off >= start && off < start + len) { parIdx = k; inPar = off - start; break; }
            start += len + 1;
        }
        if (parIdx < 0) return -1;
        const html = [READ_PRE];
        for (let k = 0; k < pars.length; k++) {
            if (k !== parIdx) {
                html.push('<p data-read="1">' + escapeHtml(pars[k]) + '</p>');
                continue;
            }
            // Разрез абзаца: вторая часть открывает новую колонку с того же места.
            const head = pars[k].slice(0, inPar);
            const tail = pars[k].slice(inPar);
            if (head) html.push('<p data-read="1">' + escapeHtml(head) + '</p>');
            html.push(
                '<p data-read="1"' +
                    (inPar > 0 ? ' data-read-cont="1"' : '') +
                    ' data-read-break="1"' +
                    ' style="break-before:column;-webkit-column-break-before:always">' +
                    escapeHtml(tail) +
                    '</p>'
            );
        }
        cnt.innerHTML = html.join('');
        cnt._readAnchor = off;
        const pole = cnt.querySelector('p[data-read-break]');
        if (!pole) return 0;
        const pad = parseFloat(global.getComputedStyle(cnt).paddingLeft) || 0;
        const x = pole.getBoundingClientRect().left - cnt.getBoundingClientRect().left - pad;
        return Math.max(0, Math.round(x / W));
    }

    // ==================== ШИРИНА ТЕКСТА ЧТЕНИЯ ====================
    // Запрос владельца 29.12.2026: размер и конфигурация рабочего поля не меняются,
    // меняется только ширина текста внутри него — «окошко» в процентах: 110% — текст
    // во всю ширину поля, 100% (по умолчанию) — уже поля на 5% с каждой стороны,
    // минимум 10%, шаг 5%. Уменьшение симметрично относительно вертикальной оси поля
    // (равные поля слева и справа).
    const READ_TEXT_WIDTH_DEF = 100;
    const READ_TEXT_WIDTH_MIN = 10;
    const READ_TEXT_WIDTH_MAX = 110;
    const READ_TEXT_WIDTH_STEP = 5;

    // Нормализация процента: 10…110 с шагом 5, мусор → 100.
    function readingTextWidthPct(pct) {
        const n = parseFloat(pct);
        if (!Number.isFinite(n)) return READ_TEXT_WIDTH_DEF;
        const q = Math.round(n / READ_TEXT_WIDTH_STEP) * READ_TEXT_WIDTH_STEP;
        return Math.max(READ_TEXT_WIDTH_MIN, Math.min(READ_TEXT_WIDTH_MAX, q));
    }

    // Колонки страниц чтения под ширину текста. Ширина колонки = ширина поля * pct / 110,
    // поля слева и справа равны (симметрия), а шаг колонки остаётся равен ширине поля
    // (column-width + column-gap = поле) — страница по-прежнему равна полю, листание и
    // «страница по привязке к тексту» работают как раньше.
    function readingColumns(viewport, content, pct) {
        const vp = viewport || document.getElementById('reading-viewport');
        const cnt = content || document.getElementById('reading-content');
        if (!vp || !cnt || !cnt.style) return null;
        const F = vp.clientWidth;
        if (!(F > 0)) return null;
        const p = readingTextWidthPct(pct);
        const tw = Math.max(10, (F * p) / 110);
        const m = Math.max(0, (F - tw) / 2);
        cnt.style.paddingLeft = m + 'px';
        cnt.style.paddingRight = m + 'px';
        cnt.style.columnWidth = tw + 'px';
        cnt.style.columnGap = F - tw + 'px';
        cnt._textWidthPct = p;
        return { pct: p, page: F, width: tw, margin: m };
    }

    // ==================== EXCEL (.xlsx) ====================
    // Сборка книги Excel без внешних библиотек: возвращает карту «путь в архиве → XML».
    // Упаковку в zip делает вызывающий код (JSZip в браузере: app-export.js).
    // Ячейки — inline-строки (t="inlineStr"), числа — как есть, объекты/массивы — JSON.
    const XLSX_CELL_MAX = 32767; // предел Excel на длину текста в ячейке
    const XLSX_SHEET_MAX = 31; // предел Excel на длину имени листа

    // Контрольные символы, запрещённые в XML 1.0, вырезаются; &, <, >, кавычки — экранируются.
    function xlsxEsc(v) {
        return String(v == null ? '' : v)
            .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&apos;');
    }

    // Номер столбца (0 → A, 25 → Z, 26 → AA) — ссылки ячеек вида B7.
    function xlsxColName(i) {
        let n = Math.max(0, i | 0);
        let s = '';
        while (true) {
            s = String.fromCharCode(65 + (n % 26)) + s;
            n = Math.floor(n / 26) - 1;
            if (n < 0) break;
        }
        return s;
    }

    function xlsxSheetName(name) {
        let s = String(name == null ? '' : name).replace(/[\[\]\*\?\/\\:]/g, ' ').trim();
        if (!s) s = 'Лист1';
        return s.slice(0, XLSX_SHEET_MAX);
    }

    function xlsxCellValue(v) {
        if (v == null) return { t: 'empty' };
        if (typeof v === 'number' && Number.isFinite(v)) return { t: 'num', v: String(v) };
        if (typeof v === 'boolean') return { t: 'bool', v: v ? '1' : '0' };
        let s = typeof v === 'object' ? JSON.stringify(v) : String(v);
        if (s.length > XLSX_CELL_MAX) s = s.slice(0, XLSX_CELL_MAX);
        return { t: 'str', v: s };
    }

    function xlsxCellXml(ref, val, styleIdx) {
        const st = styleIdx ? ' s="' + styleIdx + '"' : '';
        if (val.t === 'num') return '<c r="' + ref + '"' + st + '><v>' + val.v + '</v></c>';
        if (val.t === 'bool') return '<c r="' + ref + '"' + st + ' t="b"><v>' + val.v + '</v></c>';
        if (val.t === 'str') {
            return (
                '<c r="' +
                ref +
                '"' +
                st +
                ' t="inlineStr"><is><t xml:space="preserve">' +
                xlsxEsc(val.v) +
                '</t></is></c>'
            );
        }
        return st ? '<c r="' + ref + '"' + st + '/>' : '';
    }

    // xlsxFiles(sheetName, header, rows) → { '[Content_Types].xml', '_rels/.rels', ... }
    // header — массив заголовков (жирная первая строка), rows — массив массивов значений.
    function xlsxFiles(sheetName, header, rows) {
        const head = Array.isArray(header) ? header : [];
        const body = Array.isArray(rows) ? rows : [];
        const colCount = Math.max(
            head.length,
            body.reduce((m, r) => Math.max(m, Array.isArray(r) ? r.length : 0), 0)
        );

        // Ширина столбцов: по самому длинному значению, 10…60 символов.
        const widths = [];
        for (let c = 0; c < colCount; c++) {
            let w = 10;
            const scan = (v) => {
                const s = v == null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v);
                w = Math.max(w, Math.min(60, s.length + 2));
            };
            if (head[c] != null) scan(head[c]);
            for (const r of body) if (Array.isArray(r) && r[c] != null) scan(r[c]);
            widths.push(w);
        }

        let sheet = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
        sheet += '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">';
        if (colCount > 0) {
            sheet += '<dimension ref="A1:' + xlsxColName(colCount - 1) + (body.length + 1) + '"/>';
            sheet += '<cols>';
            for (let c = 0; c < colCount; c++) {
                sheet +=
                    '<col min="' + (c + 1) + '" max="' + (c + 1) + '" width="' + widths[c] + '" customWidth="1"/>';
            }
            sheet += '</cols>';
        }
        sheet += '<sheetData>';
        if (colCount > 0) {
            let hrow = '<row r="1">';
            for (let c = 0; c < colCount; c++) {
                hrow += xlsxCellXml(xlsxColName(c) + '1', xlsxCellValue(head[c] == null ? '' : head[c]), 1);
            }
            hrow += '</row>';
            sheet += hrow;
        }
        body.forEach((r, ri) => {
            const rn = ri + 2;
            let row = '<row r="' + rn + '">';
            for (let c = 0; c < colCount; c++) {
                const v = Array.isArray(r) ? r[c] : null;
                const val = xlsxCellValue(v);
                if (val.t !== 'empty') row += xlsxCellXml(xlsxColName(c) + rn, val, 0);
            }
            row += '</row>';
            sheet += row;
        });
        sheet += '</sheetData></worksheet>';

        const workbook =
            '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
            '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" ' +
            'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
            '<sheets><sheet name="' +
            xlsxEsc(xlsxSheetName(sheetName)) +
            '" sheetId="1" r:id="rId1"/></sheets>' +
            '</workbook>';

        const styles =
            '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
            '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
            '<fonts count="2">' +
            '<font><sz val="11"/><name val="Calibri"/></font>' +
            '<font><b/><sz val="11"/><name val="Calibri"/></font>' +
            '</fonts>' +
            '<fills count="2">' +
            '<fill><patternFill patternType="none"/></fill>' +
            '<fill><patternFill patternType="gray125"/></fill>' +
            '</fills>' +
            '<borders count="1"><border/></borders>' +
            '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
            '<cellXfs count="2">' +
            '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
            '<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>' +
            '</cellXfs>' +
            '</styleSheet>';

        const contentTypes =
            '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
            '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
            '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
            '<Default Extension="xml" ContentType="application/xml"/>' +
            '<Override PartName="/xl/workbook.xml" ' +
            'ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
            '<Override PartName="/xl/worksheets/sheet1.xml" ' +
            'ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
            '<Override PartName="/xl/styles.xml" ' +
            'ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
            '</Types>';

        const rootRels =
            '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
            '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
            '<Relationship Id="rId1" ' +
            'Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" ' +
            'Target="xl/workbook.xml"/>' +
            '</Relationships>';

        const workbookRels =
            '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
            '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
            '<Relationship Id="rId1" ' +
            'Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" ' +
            'Target="worksheets/sheet1.xml"/>' +
            '<Relationship Id="rId2" ' +
            'Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" ' +
            'Target="styles.xml"/>' +
            '</Relationships>';

        return {
            '[Content_Types].xml': contentTypes,
            '_rels/.rels': rootRels,
            'xl/workbook.xml': workbook,
            'xl/_rels/workbook.xml.rels': workbookRels,
            'xl/styles.xml': styles,
            'xl/worksheets/sheet1.xml': sheet
        };
    }

    // Строки для xlsxFiles из массива объектов: keys — порядок и состав столбцов,
    // отсутствующее поле даёт пустую ячейку (значение берётся как есть, объекты → JSON).
    function xlsxObjectsToRows(rows, keys) {
        const ks = Array.isArray(keys) ? keys : [];
        return (Array.isArray(rows) ? rows : []).map((r) => ks.map((k) => (r && k in r ? r[k] : null)));
    }

    // ==================== EXPORT ====================
    global.VissortCore = {
        // constants
        TIME_UNITS: TIME_UNITS,
        DIR: DIR,
        // acuity
        acuityToSizeMm: acuityToSizeMm,
        acuityToSizePx: acuityToSizePx,
        acuityToFontSizePx: acuityToFontSizePx,
        detectDeviceType: detectDeviceType,
        detectPPIHeuristic: detectPPIHeuristic,
        loadPPI: loadPPI,
        // time
        msToUnit: msToUnit,
        unitToMs: unitToMs,
        detectUnit: detectUnit,
        // colors
        hexToRgb: hexToRgb,
        rgbToHex: rgbToHex,
        lerpColor: lerpColor,
        playDynamicStimulus: playDynamicStimulus,
        colorTable: colorTable,
        // физиологическая шкала D ↔ λ ↔ RGB (единый источник цвета для ЖС/генератора/чтения)
        PHYSIO: PHYSIO,
        PHYSIO_SCALE: PHYSIO_SCALE,
        getColorByD: getColorByD,
        // вне-шкальные цвета: белый и чёрный (строковые токены вместо D)
        COLOR_TOKENS: COLOR_TOKENS,
        isColorToken: isColorToken,
        defocusToWavelength: defocusToWavelength,
        wavelengthToRgb: wavelengthToRgb,
        colorNameByWavelength: colorNameByWavelength,
        rgbToOklch: rgbToOklch,
        oklchToRgb: oklchToRgb,
        // phases
        buildGenericDynamicPhases: buildGenericDynamicPhases,
        buildCirclePhases: buildCirclePhases,
        // svg
        generateLetterE: generateLetterE,
        generateLandoltRing: generateLandoltRing,
        getCircleStimulusSVG: getCircleStimulusSVG,
        getStimulusSVG: getStimulusSVG,
        // utils
        escapeHtml: escapeHtml,
        stripHtml: stripHtml,
        getThreshold: getThreshold,
        randomDirection: randomDirection,
        hashCode: hashCode,
        sha1: sha1,
        flashCell: flashCell,
        // границы и геометрия рабочего поля «Определение» / «Сравнение»
        fieldRect: fieldRect,
        applyFieldArea: applyFieldArea,
        updateFieldBorder: updateFieldBorder,
        hideFieldBorder: hideFieldBorder,
        // страницы чтения: рендер абзацев и привязка страницы к тексту
        renderReadingPages: renderReadingPages,
        readingPageAnchor: readingPageAnchor,
        readingApplyAnchor: readingApplyAnchor,
        // ширина текста чтения в процентах от ширины рабочего поля (110% = во всю ширину)
        READ_TEXT_WIDTH_DEF: READ_TEXT_WIDTH_DEF,
        READ_TEXT_WIDTH_MIN: READ_TEXT_WIDTH_MIN,
        READ_TEXT_WIDTH_MAX: READ_TEXT_WIDTH_MAX,
        READ_TEXT_WIDTH_STEP: READ_TEXT_WIDTH_STEP,
        readingTextWidthPct: readingTextWidthPct,
        readingColumns: readingColumns,
        // выгрузка в Excel (.xlsx): XML-части книги, zip собирает app-export.js
        xlsxColName: xlsxColName,
        xlsxSheetName: xlsxSheetName,
        xlsxFiles: xlsxFiles,
        xlsxObjectsToRows: xlsxObjectsToRows
    };

    VLog.log('[VissortCore] installed. Functions:', Object.keys(global.VissortCore).length);
})(window);