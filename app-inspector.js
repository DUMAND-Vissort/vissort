// ==================== APP-INSPECTOR.JS ====================
(function () {
    'use strict';

    const VLog = window.VLog || { log() {}, warn() {}, error() {} };
    const VissortDialog = window.VissortDialog;
    const state = window.AppState;
    const { acuityToSizeMm, acuityToSizePx, rgbToHex, hexToRgb, escapeHtml, detectUnit, msToUnit, unitToMs } = window.VissortCore;

    const inspectorEl = document.getElementById('inspector');

    const getNode = (id) => window.AppEditor.getNode(id);
    const getNodeComputedSizeMm = (node) => window.AppEditor.getNodeComputedSizeMm(node);
    const getNodeComputedSize = (node) => window.AppEditor.getNodeComputedSize(node);
    const requestRenderGraph = () => window.AppEditor.requestRenderGraph();

    // ==================== ГЛАВНЫЙ ВХОД ====================
    function updateInspector() {
        const node = getNode(state.activeNodeId);
        if (!node) {
            inspectorEl.innerHTML = '<h2>Инспектор</h2><p>Нет выбранного узла</p>';
            return;
        }
        if (node.nodeType === 'READING') { updateReadingInspector(node); return; }
        if (node.nodeType === 'LOGIC_IF') { updateLogicInspector(node); return; }
        if (node.nodeType === 'COMPARE') { updateCompareInspector(node); return; }
        updateStimulusInspector(node);
    }

    // ==================== GRID PREVIEW ====================
    function renderInspectorGridPreview() {
        const p = document.getElementById('insp-grid-preview');
        if (!p) return;
        const gx = Math.max(1, Math.min(10, parseInt(document.getElementById('inp-grid-x')?.value) || 3));
        const gy = Math.max(1, Math.min(10, parseInt(document.getElementById('inp-grid-y')?.value) || 3));
        let sel = [];
        try { sel = JSON.parse(p.dataset.selected || '[]'); } catch (_) { sel = []; }
        sel = sel.filter((c) => c && c.row >= 0 && c.row < gy && c.col >= 0 && c.col < gx);
        p.style.gridTemplateColumns = `repeat(${gx}, 30px)`;
        p.innerHTML = '';
        for (let r = 0; r < gy; r++)
            for (let c = 0; c < gx; c++) {
                const isSel = sel.some((x) => x.row === r && x.col === c);
                const cell = document.createElement('div');
                cell.style.cssText = `width:30px;height:30px;border:1px solid #444;border-radius:2px;cursor:pointer;transition:background 0.15s;background:${isSel ? '#22c55e' : '#1a1a1a'};`;
                cell.dataset.row = r; cell.dataset.col = c; cell.dataset.selected = isSel ? '1' : '0';
                cell.addEventListener('click', () => {
                    const was = cell.dataset.selected === '1';
                    cell.dataset.selected = was ? '0' : '1';
                    cell.style.background = was ? '#1a1a1a' : '#22c55e';
                    const list = [];
                    p.querySelectorAll('[data-selected="1"]').forEach((e2) => list.push({ row: parseInt(e2.dataset.row), col: parseInt(e2.dataset.col) }));
                    p.dataset.selected = JSON.stringify(list);
                    const h = document.getElementById('insp-grid-preview-hint');
                    if (h) h.textContent = list.length === 0 ? 'Пусто = все клетки.' : `Выбрано: ${list.length}`;
                });
                p.appendChild(cell);
            }
    }

    // ==================== СЕКЦИИ ====================
    function renderPeriInspectorSection(node) {
        return `<div class="panel-section" style="background:#0a1a15;border-color:#10b981;">
        <h3 style="color:#34d399;border-color:#10b981;">🟢 Периферийные точки</h3>
        <label><input type="checkbox" id="inp-peri-enabled" ${node.periEnabled ? 'checked' : ''}> Включить точки</label>
        <div id="insp-peri-settings" style="display:${node.periEnabled ? 'block' : 'none'};margin-top:6px;">
            <label>Количество (1–12)</label><input type="number" id="inp-peri-count" value="${node.periCount || 4}" min="1" max="12">
            <label>V размера</label><input type="number" id="inp-peri-acuity" value="${node.periAcuity ?? 0.3}" min="0.1" max="1.0" step="0.1">
            <label>Радиус min (%)</label><input type="number" id="inp-peri-rmin" value="${node.periRadiusMinPct ?? 60}" min="20" max="100">
            <label>Радиус max (%)</label><input type="number" id="inp-peri-rmax" value="${node.periRadiusMaxPct ?? 90}" min="20" max="100">
            <label>Цвет точки</label><input type="color" id="inp-peri-color" value="${rgbToHex(node.periColor?.r, node.periColor?.g, node.periColor?.b)}">
            <label>Движение</label><select id="inp-peri-motion">
                <option value="static" ${(node.periMotion || 'static') === 'static' ? 'selected' : ''}>Статично</option>
                <option value="rotate" ${node.periMotion === 'rotate' ? 'selected' : ''}>Вращение</option>
                <option value="pulse" ${node.periMotion === 'pulse' ? 'selected' : ''}>Пульс</option></select>
            <label>Скорость</label><input type="number" id="inp-peri-speed" value="${node.periSpeed ?? 0.3}" min="0.02" max="5" step="0.05">
            <label><input type="checkbox" id="inp-peri-random" ${node.periRandomAngles !== false ? 'checked' : ''}> Случайные углы</label>
        </div></div>`;
    }
    function renderDefocusInspectorSection(node) {
        return `<div class="panel-section" style="background:#1a0a0a;border-color:#dc2626;">
        <h3 style="color:#f87171;border-color:#dc2626;">🔴 Цифровой дефокус</h3>
        <label><input type="checkbox" id="inp-df-enabled" ${node.dfEnabled ? 'checked' : ''}> Включить дефокус</label>
        <div id="insp-df-settings" style="display:${node.dfEnabled ? 'block' : 'none'};margin-top:6px;">
            <label>Радиус центра (мм)</label><input type="number" id="inp-df-radius-mm" value="${node.dfCenterRadiusMm || 13}" min="3" max="50" step="1">
            <label>Фон центра</label><input type="color" id="inp-df-center-bg" value="${rgbToHex(node.dfCenterBg?.r, node.dfCenterBg?.g, node.dfCenterBg?.b)}">
            <label>Цвет стимула</label><input type="color" id="inp-df-stim-color" value="${rgbToHex(node.dfStimColor?.r, node.dfStimColor?.g, node.dfStimColor?.b)}">
            <label>Фон периферии</label><input type="color" id="inp-df-peri-bg" value="${rgbToHex(node.dfPeriBg?.r, node.dfPeriBg?.g, node.dfPeriBg?.b)}">
            <label>Размытие к краю (%)</label><input type="number" id="inp-df-blur" value="${node.dfPeriBlur || 0}" min="0" max="100" step="5">
        </div></div>`;
    }
    function renderBlinkAnimationInspectorSection(node) {
        return `<div class="panel-section" style="background:#1a0a05;border-color:#f97316;">
        <h3 style="color:#fb923c;border-color:#f97316;">🔦 Моргание</h3>
        <label><input type="checkbox" id="inp-blink-enabled" ${node.blinkEnabled ? 'checked' : ''}> Включить моргание</label>
        <div id="insp-blink-settings" style="display:${node.blinkEnabled ? 'block' : 'none'};margin-top:6px;">
            <label>Цель</label><select id="inp-blink-target">
                <option value="stim" ${(node.blinkTarget || 'stim') === 'stim' ? 'selected' : ''}>Только стимул</option>
                <option value="bg" ${node.blinkTarget === 'bg' ? 'selected' : ''}>Только фон</option>
                <option value="both" ${node.blinkTarget === 'both' ? 'selected' : ''}>Стимул + фон</option></select>
            <label>Цвет A</label><input type="color" id="inp-blink-cA" value="${rgbToHex(node.blinkColorA?.r, node.blinkColorA?.g, node.blinkColorA?.b)}">
            <label>Цвет B</label><input type="color" id="inp-blink-cB" value="${rgbToHex(node.blinkColorB?.r, node.blinkColorB?.g, node.blinkColorB?.b)}">
            <label>Период (мс)</label><input type="number" id="inp-blink-interval" value="${node.blinkIntervalMs || 500}" min="50" max="5000" step="50">
            <label>Доля A</label><input type="number" id="inp-blink-duty" value="${node.blinkDuty ?? 0.5}" min="0.05" max="0.95" step="0.05">
            <label>Морганий (0 = ∞)</label><input type="number" id="inp-blink-count" value="${node.blinkCount || 0}" min="0" max="9999" step="1">
        </div></div>`;
    }

    // ==================== ВИД СТИМУЛА: ЦВЕТ, ЯРКОСТЬ, МАСШТАБ, ДИНАМИКА ====================
    // ЕДИНСТВЕННОЕ место, где задаётся внешний вид стимула. Отдельного блока
    // «🎨 Цвета и яркость» больше нет: он дублировал эти же параметры и спорил с ЖС.
    //
    // Галочка «Динамика» (id="dyn-enabled") управляет ТОЛЬКО конечным кадром:
    //   • снята  — на экране статично показаны СТАРТОВЫЕ значения (цвет/D, яркость %,
    //              масштаб %); тайминги кадра, шаг D и режим остаются доступными
    //              (их задают заранее — они вступают в силу при включении анимации),
    //              а блок «… конец» (цвет/D, масштаб, яркость стимула и фона) скрыт;
    //   • стоит  — блок «… конец» добавляется, и стартовые значения анимируются
    //              к конечным (тайминги кадра, шаг D + режим), как работал ЖС.
    // «Применить» всегда пишет node.stimR/G/B, яркости и stimSizeScale из стартовых
    // значений — поэтому статический путь плеера/графа/генератора видит тот же вид.
    // «D» в кадре может быть числом (шаг шкалы 0…2) или строковым токеном
    // 'white'/'black' — белый и чёрный стоят первыми в списке цветов и не
    // привязаны к диоптриям (у них нет длины волны).
    function isDToken(v) {
        return v === 'white' || v === 'black';
    }

    function dynChipColor(D) {
        const VC = window.VissortCore;
        const val = isDToken(D) || D === '' || D == null ? (isDToken(D) ? D : 0) : Number(D) || 0;
        const c = VC && typeof VC.getColorByD === 'function' ? VC.getColorByD(val) : { r: 0, g: 0, b: 0 };
        return `rgb(${c.r},${c.g},${c.b})`;
    }

    // Пункты списка цветов: ПЕРВЫМИ — белый и чёрный (вне шкалы D), затем 21 шаг
    // физиологической шкалы LCA (0.0 D = красный 670 нм … 2.0 D = 423 нм).
    function dynColorOptions(value) {
        const VC = window.VissortCore;
        const scale = (VC && Array.isArray(VC.PHYSIO_SCALE)) ? VC.PHYSIO_SCALE : [];
        const sel = (v) => (String(value) === String(v) ? ' selected' : '');
        let out = `<option value="white"${sel('white')}>⚪ Белый — вне шкалы D</option>`
            + `<option value="black"${sel('black')}>⚫ Чёрный — вне шкалы D</option>`;
        scale.forEach((p) => {
            out += `<option value="${p.diopters}"${sel(p.diopters)}>${p.diopters.toFixed(1)} D — ${p.name}, ${p.wavelength_nm} нм</option>`;
        });
        return out;
    }

    function dynColorSelect(id, value, disabled) {
        const v = value == null ? 0 : value;
        return `<select id="${id}"${disabled ? ' disabled' : ''}>${dynColorOptions(v)}</select>`;
    }

    function dynSwatch(id, D) {
        return `<span id="${id}" style="display:inline-block;width:26px;height:10px;border:1px solid #000;vertical-align:middle;margin-left:4px;background:${dynChipColor(D)}"></span>`;
    }

    // Ближайший шаг шкалы к произвольному цвету. Нужен для узлов без кадров ЖС
    // (генератор, старые сценарии): чтобы первое «Применить» не подменяло
    // их палитру дефолтной красно-зелёной парой, а сохраняло оттенок.
    function nearestPhysioD(rgb) {
        const VC = window.VissortCore;
        if (!VC || !Array.isArray(VC.PHYSIO_SCALE) || !rgb) return 0;
        const r0 = rgb.r != null ? rgb.r : 255;
        const g0 = rgb.g != null ? rgb.g : 255;
        const b0 = rgb.b != null ? rgb.b : 255;
        let best = 0, bestDist = Infinity;
        VC.PHYSIO_SCALE.forEach((p) => {
            const dr = p.rgb.r - r0, dg = p.rgb.g - g0, db = p.rgb.b - b0;
            const d2 = dr * dr + dg * dg + db * db;
            if (d2 < bestDist) { bestDist = d2; best = p.diopters; }
        });
        return best;
    }

    // Яркость (%), при которой пиковый канал цвета совпадает с пиковым каналом узла:
    // чёрный фон остаётся чёрным, цветной — не «выцветает» при миграции.
    function brightnessForD(D, rgb) {
        const VC = window.VissortCore;
        if (!VC || typeof VC.getColorByD !== 'function' || !rgb) return 100;
        const base = VC.getColorByD(D, 100);
        const peakBase = Math.max(base.r, base.g, base.b, 1);
        const peakNode = Math.max(rgb.r || 0, rgb.g || 0, rgb.b || 0);
        return clampBright(Math.round((peakNode / peakBase) * 100));
    }

    // Стартовое D/яркость для одного цвета узла. Почти серый цвет шагом LCA не
    // выразить, поэтому он раскладывается в токен: тёмный → 'black', светлый →
    // 'white' + яркость (белый 50 % = средний серый), так вид узла не «прыгает».
    function seedChannel(rgb) {
        const r = rgb.r != null ? rgb.r : 255;
        const g = rgb.g != null ? rgb.g : 255;
        const b = rgb.b != null ? rgb.b : 255;
        const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
        if (mx - mn <= 24) {
            if (mx <= 40) return { D: 'black', bright: 100 };
            return { D: 'white', bright: clampBright(Math.round((mx / 255) * 100)) };
        }
        const D = nearestPhysioD(rgb);
        return { D, bright: brightnessForD(D, rgb) };
    }

    // Стартовые значения для узла без кадров ЖС — из его текущих цветов/яркостей.
    function seedFromNodeColors(node) {
        const s = seedChannel({ r: node.stimR, g: node.stimG, b: node.stimB });
        const b = seedChannel({ r: node.bgR, g: node.bgG, b: node.bgB });
        return { stimD: s.D, stimBright: s.bright, bgD: b.D, bgBright: b.bright };
    }

    // Конец анимации по умолчанию: белый уходит в 2.0 D (сине-фиолетовый),
    // чёрный остаётся чёрным, числовой D сдвигается на +2 с упором в 2.0.
    function defaultEndD(startD) {
        if (startD === 'white') return 2;
        if (startD === 'black') return 'black';
        const n = parseFloat(startD);
        return Math.min(2, Math.round(((Number.isFinite(n) ? n : 0) + 2) * 10) / 10);
    }

    function renderDynamicInspectorSection(node) {
        if (!node.params) node.params = {};
        const dyn = node.params.stimulusDynamic || {};
        if (!Array.isArray(dyn.frames) || dyn.frames.length === 0) {
            // Узел без ЖС (генератор, импорт): старт берём из его текущих цветов —
            // белый/чёрный как токены, иначе ближайший шаг шкалы + яркость,
            // сохраняющая пиковый канал. Иначе первое «Применить» перекрасило бы узел.
            const seed = seedFromNodeColors(node);
            // Стартовый масштаб кадра = текущий масштаб узла: иначе первое «Применить»
            // сбрасывал вид статики на 100 % и включение «Динамики» меняло размер.
            const startScale = node.stimSizeScale != null ? node.stimSizeScale : 100;
            dyn.frames = [{
                lifecycle: { delay1: 0, duration: 5, responseTime: 0, delay2: 0 },
                stim: {
                    startD: seed.stimD, endD: defaultEndD(seed.stimD),
                    startBright: seed.stimBright, endBright: seed.stimBright,
                    startSize: startScale, endSize: startScale
                },
                bg: { startD: seed.bgD, endD: seed.bgD, startBright: seed.bgBright, endBright: seed.bgBright },
                repeats: 1, step: 0.1, mode: 'smooth'
            }];
        }
        const fr = dyn.frames[0] || {};
        const stim = fr.stim || {}, bg = fr.bg || {};
        // ВАЖНО: чекбокс отмечаем только при явном active === true.
        // Раньше было `dyn.active !== false` → у обычного узла (без ЖС) галочка стояла,
        // «Применить» писал active: true, плеер уходил в динамический путь.
        // Плеерные пути (app-player.js / player-graph.js / app-player-preview.js) проверяют active === true.
        const active = dyn.active === true;
        const stepSel = [0.1, 0.2, 0.3, 0.4, 0.5, 1.0].map((s) => `<option value="${s}" ${Math.abs((fr.step || 0.1) - s) < 1e-9 ? 'selected' : ''}>${s}</option>`).join('');
        const sb = clampBright(stim.startBright ?? 100), bb = clampBright(bg.startBright ?? 100);
        const c = contrastFromBrightness(sb, bb);
        const base = clampBright((sb + bb) / 2);
        const lc = fr.lifecycle || {};
        const secs = (v, def) => {
            const n = parseFloat(v);
            return Number.isFinite(n) && n >= 0 ? n : def;
        };
        return `<div class="panel-section" style="background:#1a0a2a;border-color:#8b5cf6;">
        <h3 style="color:#fde047;border-color:#eab308;">🎨 Цвет, яркость и динамика</h3>
        <div style="font-size:11px;color:#9ca3af;margin-bottom:6px;"><b>⚪ Белый</b> и <b>⚫ Чёрный</b> — первые в списке и не привязаны к диоптриям; дальше шкала LCA: <b>0.0 D = красный (≈670 нм)</b> … <b>2.0 D = сине-фиолетовый (≈423 нм)</b>. <b>«Динамика» снята</b> — статично показаны стартовые значения; <b>включена</b> — они анимируются к конечным. Одинаковый D у стимула и фона = стимул не виден (различие — яркостью/масштабом).</div>
        <label style="display:block;margin-bottom:6px;font-weight:bold;"><input type="checkbox" id="dyn-enabled" ${active ? 'checked' : ''}> ⚡ Динамика (живой стимул)</label>
        <div id="dyn-settings" style="margin-top:6px;">
            <div style="font-size:10px;color:#fde047;margin-bottom:4px;">Старт — этот вид показан и без динамики</div>
            <label>Стимул: цвет / D старт ${dynSwatch('dyn-sw-stim-start', stim.startD ?? 0)}</label>${dynColorSelect('dyn-stim-start', stim.startD ?? 0)}
            <label>Стимул: масштаб (%)</label><input type="number" id="dyn-stim-size-start" value="${stim.startSize ?? 100}" min="10" max="300" step="5">
            <label>Стимул: яркость (%)</label><input type="number" id="dyn-stim-bright-start" value="${sb}" min="0" max="100" step="1">
            <label>Фон: цвет / D старт ${dynSwatch('dyn-sw-bg-start', bg.startD ?? 0)}</label>${dynColorSelect('dyn-bg-start', bg.startD ?? 0)}
            <label>Фон: яркость (%)</label><input type="number" id="dyn-bg-bright-start" value="${bb}" min="0" max="100" step="1">
            <label style="margin-top:8px;border-top:1px dashed #eab308;padding-top:8px;display:block;">Контраст стимул/фон (%)</label>
            <input type="range" id="inp-contrast" min="-100" max="100" step="1" value="${c}" style="width:100%;">
            <div style="display:flex;justify-content:space-between;font-size:10px;color:#94a3b8;margin-top:-4px;"><span>−100</span><span id="inp-contrast-val">${c}</span><span>+100</span></div>
            <label>Базовая яркость (%)</label><input type="number" id="inp-base-brightness" value="${base}" min="0" max="100" step="1">
            <div id="inp-contrast-hint" style="font-size:10px;color:#fde047;margin-top:4px;">Стимул ${sb}% · Фон ${bb}%${sb === bb ? ' · изолюминантно' : ''}</div>
            <div id="dyn-anim" style="margin-top:8px;border-top:1px dashed #8b5cf6;padding-top:6px;">
                <div style="font-size:10px;color:#a78bfa;margin-bottom:4px;">Анимация «старт → конец» — при включённой «Динамике». Тайминги работают всегда: без неё «Показ» держит стартовый вид; шаг и режим — только для перехода</div>
                <div style="font-size:10px;color:#a78bfa;margin:4px 0;">Тайминги кадра (с)</div>
                <label>Задержка 1 — пауза перед стартом</label><input type="number" id="dyn-delay1" value="${secs(lc.delay1, 0)}" min="0" step="0.1">
                <label>Показ — длительность перехода / показа</label><input type="number" id="dyn-duration" value="${secs(lc.duration, 5)}" min="0.1" step="0.1">
                <label>Ожидание ответа</label><input type="number" id="dyn-response" value="${secs(lc.responseTime, 0)}" min="0" step="0.1">
                <label>Задержка 2 — пауза после кадра</label><input type="number" id="dyn-delay2" value="${secs(lc.delay2, 0)}" min="0" step="0.1">
                <label style="margin-top:6px;display:block;">Шаг (D)</label><select id="dyn-step">${stepSel}</select>
                <label>Режим</label><select id="dyn-mode">
                    <option value="smooth" ${fr.mode !== 'jump' ? 'selected' : ''}>Плавно</option>
                    <option value="jump" ${fr.mode === 'jump' ? 'selected' : ''}>Скачками</option></select>
                <div id="dyn-end-block" style="display:${active ? 'block' : 'none'};margin-top:8px;border-top:1px dashed #8b5cf6;padding-top:6px;">
                    <div style="font-size:10px;color:#a78bfa;margin-bottom:4px;">Конец перехода — добавляется при включённой «Динамике»</div>
                    <label>Стимул: цвет / D конец ${dynSwatch('dyn-sw-stim-end', stim.endD ?? 2)}</label>${dynColorSelect('dyn-stim-end', stim.endD ?? 2)}
                    <label>Стимул: масштаб конец (%)</label><input type="number" id="dyn-stim-size-end" value="${stim.endSize ?? 100}" min="10" max="300" step="5">
                    <label>Стимул: яркость конец (%)</label><input type="number" id="dyn-stim-bright-end" value="${stim.endBright ?? 100}" min="0" max="100" step="1">
                    <label>Фон: цвет / D конец ${dynSwatch('dyn-sw-bg-end', bg.endD ?? 2)}</label>${dynColorSelect('dyn-bg-end', bg.endD ?? 2)}
                    <label>Фон: яркость конец (%)</label><input type="number" id="dyn-bg-bright-end" value="${bg.endBright ?? 100}" min="0" max="100" step="1">
                </div>
            </div>
            <div id="dyn-mode-hint" style="font-size:10px;color:#a78bfa;margin-top:6px;">${active ? 'Анимация включена: старт → конец' : 'Статичный показ стартовых значений (конечные значения появятся при включённой «Динамике»)'}</div>
        </div></div>`;
    }

    // ==================== ИНСПЕКТОР: СТИМУЛ ====================
    function updateStimulusInspector(node) {
        const mm = getNodeComputedSizeMm(node), px = getNodeComputedSize(node);
        let html = '<h2>Инспектор</h2><div class="insp-cols">';
        
        // --- ИНФОРМАЦИЯ ---
        html += '<div class="panel-section"><h3>📋 Информация</h3>';
        html += `<label>Название узла</label><input type="text" id="inp-name" value="${escapeHtml(node.name)}">`;
        html += `<label style="display:block; margin-top:6px; margin-bottom:6px; font-weight:bold;"><input type="checkbox" id="inp-active" ${node.isActive !== false ? 'checked' : ''}> 👁️ Ожидать ответы</label>`;
        html += `<label>Тип стимула</label><select id="inp-type">
            <option value="LETTER_E" ${node.stimType === 'LETTER_E' ? 'selected' : ''}>Буква Е</option>
            <option value="LANDOLT" ${node.stimType === 'LANDOLT' ? 'selected' : ''}>Кольцо Ландольта</option></select>`;
        html += `</div>`;

        // --- ВИД СТИМУЛА: цвет (шкала D), яркость, масштаб, динамика ---
        // Блок «🎨 Цвета и яркость» удалён: он дублировал эти параметры и спорил с ЖС.
        // Единственный владелец вида стимула — секция «Цвет, яркость и динамика».
        html += renderDynamicInspectorSection(node);

        // --- ОСТРОТА ---
        let acOpts = '';
        for (let i = 1; i <= 10; i++) {
            const v = i / 10;
            const m = acuityToSizeMm(v, 1);
            acOpts += `<option value="${v.toFixed(1)}">${v.toFixed(1)} — ${m.toFixed(2)} мм</option>`;
        }
        const sV = (node.stimAcuity || 1.0).toFixed(1);
        const eV = (node.endAcuity != null ? node.endAcuity : node.stimAcuity || 1.0).toFixed(1);
        html += '<div class="panel-section" style="background:#101a10;border-color:#00aa55;">';
        html += '<h3 style="color:#00ff88;border-color:#00aa55;">👁️ Острота зрения</h3>';
        html += `<label>V старт</label><select id="inp-acuity">${acOpts.replace(`value="${sV}"`, `value="${sV}" selected`)}</select>`;
        html += `<label>V цель</label><select id="inp-end-acuity">${acOpts.replace(`value="${eV}"`, `value="${eV}" selected`)}</select>`;
        html += `<label>Шаг V</label><input type="number" id="inp-acuity-step" value="${node.acuityStep || 0.1}" min="0.05" max="1" step="0.05">`;
        html += `<label>Дистанция (м)</label><input type="number" id="inp-distance" value="${(node.stimDistance || 1).toFixed(1)}" min="0.1" max="20" step="0.1">`;
        html += `<input type="hidden" id="inp-ppi" value="${state.screenPPI || 96}">`;
        html += `<div style="margin-top:6px;padding:6px;background:#000;border-radius:3px;text-align:center;">
            <div style="color:#ffcc00;font-size:13px;font-weight:bold;" id="preview-mm">📐 ${mm.toFixed(2)} мм</div>
            <div style="color:#888;font-size:10px;" id="preview-px">≈ ${px}px @ ${node.stimPPI || state.screenPPI || 96} PPI</div></div>`;
        html += `<label><input type="checkbox" id="inp-adaptive-acuity" ${node.adaptiveAcuity !== false ? 'checked' : ''}> 👁️ Адаптивная острота</label></div>`;

        // --- СЕРИЯ ---
        html += '<div class="panel-section" style="background:#1a0a1a;border-color:#a855f7;">';
        html += '<h3 style="color:#c084fc;border-color:#a855f7;">📊 Серия</h3>';
        html += `<label>Циклов в серии</label><input type="number" id="inp-series-size" value="${node.seriesSize || 6}" min="1" max="20">`;
        html += `<label>Критерий правильности</label><input type="number" id="inp-series-threshold" value="${node.seriesThreshold || 4}" min="1" max="20"></div>`;

        // --- СЕТКА ---
        const cells = Array.isArray(node.singleGridCells) ? node.singleGridCells : [];
        html += '<div class="panel-section" style="background:#0a1a10;border-color:#22c55e;">';
        html += '<h3 style="color:#4ade80;border-color:#22c55e;">🔲 Сетка положения</h3>';
        html += `<label><input type="checkbox" id="inp-grid-enabled" ${node.singleGridEnabled ? 'checked' : ''}> Включить сетку</label>`;
        html += `<div id="insp-grid-settings" style="display:${node.singleGridEnabled ? 'block' : 'none'};margin-top:6px;">`;
        html += `<label>Столбцов (X)</label><input type="number" id="inp-grid-x" value="${node.singleGridX || 3}" min="1" max="10" step="1">`;
        html += `<label>Строк (Y)</label><input type="number" id="inp-grid-y" value="${node.singleGridY || 3}" min="1" max="10" step="1">`;
        html += `<label><input type="checkbox" id="inp-grid-random" ${node.singleGridRandomCell !== false ? 'checked' : ''}> Случайная клетка</label>`;
        html += `<label><input type="checkbox" id="inp-grid-avoid-repeat" ${node.singleGridAvoidRepeat !== false ? 'checked' : ''}> Избегать повтора</label>`;
        html += `<div style="margin-top:10px;padding-top:8px;border-top:1px dashed #22c55e;">`;
        html += `<label style="color:#4ade80;">Активные клетки</label>`;
        html += `<div style="font-size:10px;color:#94a3b8;margin-bottom:6px;" id="insp-grid-preview-hint">${cells.length === 0 ? 'Пусто = все клетки.' : `Выбрано: ${cells.length}`}</div>`;
        html += `<div id="insp-grid-preview" style="display:grid;gap:3px;"></div></div></div></div>`;

        // --- ПЕРИФЕРИЯ, ДЕФОКУС, МОРГАНИЕ ---
        html += renderPeriInspectorSection(node);
        html += renderDefocusInspectorSection(node);
        html += renderBlinkAnimationInspectorSection(node);

        // --- СЛУЧАЙНОСТЬ ---
        html += '<div class="panel-section" style="background:#0a1a20;border-color:#0ea5e9;">';
        html += '<h3 style="color:#38bdf8;border-color:#0ea5e9;">🎲 Случайность</h3>';
        html += `<label><input type="checkbox" id="inp-random-pos" ${node.singleRandomPos ? 'checked' : ''}> Случайное положение стимула</label>`;
        html += '</div>';

        // --- РАБОЧЕЕ ПОЛЕ ---
        // Границы рабочего поля режима «Определение»: квадрат со стороной «высота
        // зоны стимула минус блок стрелок». Рисуют плееры (VissortCore.updateFieldBorder)
        // по узлу: ▶ редактора и плеер пациента. Галочка прячет только рамку — поле
        // (и геометрия стимула) при снятой галочке то же (запрос владельца 29.12.2026).
        html += '<div class="panel-section" style="background:#0a1a20;border-color:#0ea5e9;">';
        html += '<h3 style="color:#38bdf8;border-color:#0ea5e9;">🖼 Рабочее поле</h3>';
        html += `<label><input type="checkbox" id="inp-field-border" ${node.showFieldBorder !== false ? 'checked' : ''}> Показывать границы рабочего поля</label>`;
        html += '</div>';

        // --- СЦЕНАРИЙ ---
        html += '<div class="panel-section" style="background:#0a1a10;border-color:#22c55e;">';
        html += '<h3 style="color:#4ade80;border-color:#22c55e;">📈 Сценарий</h3>';
        html += `<label>Серий всего</label><input type="number" id="inp-series-count" value="${node.seriesCount || 10}" min="1" max="50"></div>`;

        html += '</div>'; // конец insp-cols

        // НИЖНЯЯ КНОПКА ПРИМЕНИТЬ
        html += '<button class="btn btn-success" id="inp-apply" style="width:100%;margin-top:6px; padding:8px;">💾 Применить</button>';

        inspectorEl.innerHTML = html;

        // === «Цвет, яркость и динамика»: блокировка анимации + живой цвет по D ===
        // Привязка синхронная: поля уже в DOM после `inspectorEl.innerHTML = html`,
        // иначе первые события (быстрая правка сразу после открытия) терялись.
        (() => {
            const dynCb = document.getElementById('dyn-enabled');
            if (!dynCb) return;
            const animBox = document.getElementById('dyn-anim');
            const endBlock = document.getElementById('dyn-end-block');
            const modeHint = document.getElementById('dyn-mode-hint');
            // «Динамика» управляет ТОЛЬКО конечным кадром: снятая галочка = статичный
            // показ стартовых значений, блок «… конец» (цвет/D, масштаб, яркость
            // стимула и фона) не показывается. Тайминги кадра, шаг и режим остаются
            // доступными — их задают заранее, они вступают в силу при включении анимации.
            const updateLock = () => {
                const isActive = dynCb.checked === true;
                if (endBlock) endBlock.style.display = isActive ? 'block' : 'none';
                if (animBox) animBox.style.opacity = '1';
                if (modeHint) {
                    modeHint.textContent = isActive
                        ? 'Анимация включена: старт → конец'
                        : 'Статичный показ стартовых значений (конечные значения появятся при включённой «Динамике»)';
                }
            };
            dynCb.addEventListener('change', updateLock);
            updateLock();

            // Чипы предпросмотра: D → λ → цвет (единая шкала LCA из ядра)
            const VC = window.VissortCore;
            const pairs = [
                ['dyn-stim-start', 'dyn-sw-stim-start'],
                ['dyn-stim-end', 'dyn-sw-stim-end'],
                ['dyn-bg-start', 'dyn-sw-bg-start'],
                ['dyn-bg-end', 'dyn-sw-bg-end']
            ];
            if (VC && typeof VC.getColorByD === 'function') {
                const paint = () => {
                    pairs.forEach(([fieldId, swId]) => {
                        const f = document.getElementById(fieldId);
                        const sw = document.getElementById(swId);
                        if (!f || !sw) return;
                        const raw = f.value;
                        const token = isDToken(raw);
                        const D = token ? raw : Math.max(0, Math.min(2, parseFloat(raw) || 0));
                        const c = VC.getColorByD(D);
                        sw.style.background = `rgb(${c.r},${c.g},${c.b})`;
                        sw.title = token
                            ? (raw === 'white' ? 'Белый — вне шкалы D' : 'Чёрный — вне шкалы D')
                            : `${D.toFixed(1)} D ≈ ${Math.round(VC.defocusToWavelength(D))} нм`;
                    });
                };
                pairs.forEach(([fieldId]) => {
                    const f = document.getElementById(fieldId);
                    if (!f) return;
                    f.addEventListener('input', paint);
                    f.addEventListener('change', paint);
                });
                paint();
            }
        })();

        // === ЗАЩИТА ГАЛОЧКИ "ОЖИДАТЬ ОТВЕТЫ" ===
        const forceShowActive = () => {
            const cb = document.getElementById('inp-active');
            if (cb) {
                cb.style.display = '';
                const lbl = cb.closest('label');
                if (lbl) lbl.style.setProperty('display', 'block', 'important');
            }
        };
        forceShowActive();
        setTimeout(forceShowActive, 50);
        setTimeout(forceShowActive, 200);

        // === ПРОЧИЕ ПРИВЯЗКИ ===
        const p = document.getElementById('insp-grid-preview');
        if (p) { p.dataset.selected = JSON.stringify(cells); renderInspectorGridPreview(); }
        const ai = document.getElementById('inp-acuity'), di = document.getElementById('inp-distance'), pp = document.getElementById('inp-ppi');
        const upd = () => {
            const v = parseFloat(ai?.value) || 1.0, d = parseFloat(di?.value) || 1, ppi = parseInt(pp?.value) || state.screenPPI || 96;
            const m = document.getElementById('preview-mm');
            if (m) m.textContent = `📐 ${acuityToSizeMm(v, d).toFixed(2)} мм`;
            const x = document.getElementById('preview-px');
            if (x) x.textContent = `≈ ${acuityToSizePx(v, d, ppi)}px @ ${ppi} PPI`;
        };
        if (ai) ai.addEventListener('change', upd);
        if (di) di.addEventListener('input', upd);
        if (pp) pp.addEventListener('input', upd);

        const bind = (id, target) => {
            const c = document.getElementById(id), t = document.getElementById(target);
            if (c && t) c.addEventListener('change', () => { t.style.display = c.checked ? 'block' : 'none'; });
        };
        bind('inp-grid-enabled', 'insp-grid-settings');
        bind('inp-peri-enabled', 'insp-peri-settings');
        bind('inp-df-enabled', 'insp-df-settings');
        bind('inp-blink-enabled', 'insp-blink-settings');
        
        const gxI = document.getElementById('inp-grid-x'), gyI = document.getElementById('inp-grid-y');
        if (gxI) gxI.addEventListener('input', renderInspectorGridPreview);
        if (gyI) gyI.addEventListener('input', renderInspectorGridPreview);

        // Контраст: ползунок ↔ яркости стимула/фона
        bindContrastControls();
    }

    // ==================== КОНТРАСТ (соотношение яркостей) ====================
    // Ползунок контраста живьём пересчитывает поля «Яркость %» стимула и фона
    // в секции «Цвет, яркость и динамика» (стартовые яркости).
    // При включённой «Динамике» старт берётся как есть (без скрытых множителей).
    function clampBright(v) {
        const n = Number(v);
        if (!Number.isFinite(n)) return 100;
        return Math.max(0, Math.min(100, Math.round(n)));
    }

    function contrastFromBrightness(sb, bb) {
        const sum = sb + bb;
        if (!(sum > 0)) return 0;
        return Math.max(-100, Math.min(100, Math.round(((sb - bb) / sum) * 100)));
    }

    function bindContrastControls() {
        const slider = document.getElementById('inp-contrast');
        const baseInp = document.getElementById('inp-base-brightness');
        const stimInp = document.getElementById('dyn-stim-bright-start') || document.getElementById('inp-stim-brightness');
        const bgInp = document.getElementById('dyn-bg-bright-start') || document.getElementById('inp-bg-brightness');
        const valEl = document.getElementById('inp-contrast-val');
        const hintEl = document.getElementById('inp-contrast-hint');
        if (!slider || !baseInp || !stimInp || !bgInp) return;

        const showHint = () => {
            if (valEl) valEl.textContent = slider.value;
            if (hintEl) {
                hintEl.textContent = `Стимул ${stimInp.value}% · Фон ${bgInp.value}%` +
                    (String(stimInp.value) === String(bgInp.value) ? ' · изолюминантно' : '');
            }
        };

        // Контраст + базовая яркость → яркости стимула и фона
        const applyContrast = () => {
            const c = (parseInt(slider.value, 10) || 0) / 100;
            const base = clampBright(baseInp.value);
            let s = base * (1 + c);
            let b2 = base * (1 - c);
            // Нормировка: чтобы соотношение сохранялось, а не «срезалось» в 100%
            const mx = Math.max(s, b2);
            if (mx > 100) { const k = 100 / mx; s *= k; b2 *= k; }
            stimInp.value = String(clampBright(s));
            bgInp.value = String(clampBright(b2));
            showHint();
        };

        // Ручная правка яркостей → пересчёт ползунка и базовой (обратная задача)
        const syncFromBrightness = () => {
            const sb = clampBright(stimInp.value);
            const bb = clampBright(bgInp.value);
            baseInp.value = String(clampBright((sb + bb) / 2));
            slider.value = String(contrastFromBrightness(sb, bb));
            showHint();
        };

        slider.addEventListener('input', applyContrast);
        baseInp.addEventListener('input', applyContrast);
        stimInp.addEventListener('input', syncFromBrightness);
        bgInp.addEventListener('input', syncFromBrightness);
        showHint();
    }

    // ==================== ИНСПЕКТОР: ЛОГИКА ====================
    function updateLogicInspector(node) {
        let html = '<h2>Инспектор</h2><div class="panel-section"><h3>🧠 Логика</h3>';
        html += `<label>Название узла</label><input type="text" id="inp-name" value="${escapeHtml(node.name)}">`;
        html += '<div class="acuity-hint">Логика условных переходов появится позже.</div></div>';
        inspectorEl.innerHTML = html;
    }

    // ==================== ИНСПЕКТОР: СРАВНЕНИЕ ====================
    function updateCompareInspector(node) {
        let html = '<h2>Инспектор</h2><div class="insp-cols">';
        html += '<div class="panel-section"><h3>📋 Информация</h3>';
        html += `<label style="display:block; margin-bottom:6px; margin-top:6px; font-weight:bold; border-top:1px dashed #f59e0b; padding-top:6px;"><input type="checkbox" id="inp-active" ${node.isActive !== false ? 'checked' : ''}> 👁️ Ожидать ответы</label>`;
        html += `<label>Название узла</label><input type="text" id="inp-name" value="${escapeHtml(node.name)}">`;
        html += `</div>`;
        html += '<div class="panel-section" style="background:#1a0a1a;border-color:#a855f7;">';
        html += '<h3 style="color:#c084fc;border-color:#a855f7;">⚖️ Режим</h3>';
        html += `<label>Тип</label><select id="inp-cmp-mode">
            <option value="direction" ${(node.compareMode || 'direction') === 'direction' ? 'selected' : ''}>Сравнить направления (Да/Нет)</option>
            <option value="find_same" ${node.compareMode === 'find_same' ? 'selected' : ''}>Найти одинаковые (клик по парам)</option></select>`;
        html += `<div id="insp-cmp-pairs-block" style="display:${node.compareMode === 'find_same' ? 'block' : 'none'};margin-top:6px;">`;
        html += `<label>Количество пар</label><input type="number" id="inp-cmp-pairs" value="${node.pairsCount || 2}" min="1" max="20"></div></div>`;
        html += '<div class="panel-section" style="background:#0a1a10;border-color:#22c55e;">';
        html += '<h3 style="color:#4ade80;border-color:#22c55e;">🔲 Сетка</h3>';
        html += `<label>Столбцов (X)</label><input type="number" id="inp-cmp-gx" value="${node.gridX || 3}" min="2" max="6">`;
        html += `<label>Строк (Y)</label><input type="number" id="inp-cmp-gy" value="${node.gridY || 3}" min="1" max="6">`;
        html += '<div id="insp-cmp-grid" class="cmp-grid-preview"></div></div>';
        html += '<div class="panel-section" style="background:#101a10;border-color:#00aa55;">';
        html += '<h3 style="color:#00ff88;border-color:#00aa55;">👁️ Дистанция и положение</h3>';
        html += `<label>Дистанция (м)</label><input type="number" id="inp-cmp-dist" value="${(node.stimDistance || 1).toFixed(1)}" min="0.1" max="20" step="0.1">`;
        html += `<label><input type="checkbox" id="inp-cmp-random-pos" ${node.singleRandomPos ? 'checked' : ''}> 🎲 Случайное положение стимула</label>`;
        // Границы рабочего поля «Сравнения»: квадрат «высота зоны минус блок ответов
        // («Да / Нет» или стрелки)» — рисуют плееры (VissortCore.updateFieldBorder);
        // галочка прячет только рамку, поле остаётся тем же.
        html += `<label><input type="checkbox" id="inp-field-border" ${node.showFieldBorder !== false ? 'checked' : ''}> 🖼 Показывать границы рабочего поля</label>`;
        html += '</div>';
        html += '<div class="panel-section" style="background:#1a1a0a;border-color:#eab308;">';
        html += '<h3 style="color:#fde047;border-color:#eab308;">🎨 Параметры клеток</h3><div id="insp-cmp-cells"></div></div>';
        html += '<div class="panel-section" style="background:#1a1000;border-color:#f59e0b;">';
        html += '<h3 style="color:#fbbf24;border-color:#f59e0b;">🔄 Цикл показа</h3>';
        var _tfCmp = [
            { id: 'inp-cmp-d1', label: 'Задержка 1', value: node.delay1 || 0 },
            { id: 'inp-cmp-dur', label: 'Время показа', value: node.duration || 0 },
            { id: 'inp-cmp-resp', label: 'Ожидание ответа', value: node.response || 0 },
            { id: 'inp-cmp-d2', label: 'Задержка 2', value: node.delay2 || 0 }
        ];
        _tfCmp.forEach(function (f) {
            var u = detectUnit(f.value), dv = msToUnit(f.value, u);
            html += `<label>${f.label}</label><div class="time-group">
                <input type="number" id="${f.id}" value="${dv}" step="any" min="0">
                <select id="${f.id}-unit"><option value="ms" ${u === 'ms' ? 'selected' : ''}>мс</option><option value="s" ${u === 's' ? 'selected' : ''}>с</option><option value="min" ${u === 'min' ? 'selected' : ''}>мин</option></select>
            </div>`;
        });
        html += '</div>';
        html += '<div class="panel-section" style="background:#1a0a1a;border-color:#a855f7;">';
        html += '<h3 style="color:#c084fc;border-color:#a855f7;">📊 Серия</h3>';
        html += `<label>Циклов в серии</label><input type="number" id="inp-cmp-ss" value="${node.seriesSize || 6}" min="1" max="20">`;
        html += `<label>Критерий правильности серии</label><input type="number" id="inp-cmp-st" value="${node.seriesThreshold || 4}" min="1" max="20">`;
        html += `<label><input type="checkbox" id="inp-cmp-adaptive" ${node.adaptiveAcuity !== false ? 'checked' : ''}> 👁️ Адаптивная острота зрения</label>`;
        html += '</div>';
        html += '<div class="panel-section" style="background:#0a1a10;border-color:#22c55e;">';
        html += '<h3 style="color:#4ade80;border-color:#22c55e;">📈 Сценарий</h3>';
        html += `<label>Серий всего</label><input type="number" id="inp-cmp-sc" value="${node.seriesCount || 10}" min="1" max="50">`;
        html += '</div>';
        html += '</div>';
        html += '<button class="btn btn-success" id="inp-apply" style="width:100%;margin-top:6px; padding:8px;">💾 Применить</button>';
        inspectorEl.innerHTML = html;

        const previewEl = document.getElementById('insp-cmp-grid');
        previewEl.dataset.selected = JSON.stringify(node.activeCells || []);
        // Параметры клетки из узла по её месту в сетке (строка/столбец). Нужно потому,
        // что инспектор каждый раз перерисовывается с пустым #insp-cmp-cells: без этого
        // пикеры показывали бы значения по умолчанию (белый стимул, чёрный фон) —
        // «цвета не сохраняются в инспекторе».
        const nodeCells = Array.isArray(node.activeCells) ? node.activeCells : [];
        const nodeCellParams = Array.isArray(node.cellParams) ? node.cellParams : [];
        const nodeParamFor = (cell) => {
            const i = nodeCells.findIndex((c) => c && cell && c.row === cell.row && c.col === cell.col);
            return i >= 0 && nodeCellParams[i] ? nodeCellParams[i] : null;
        };
        // Порядок клеток на прежней отрисовке — чтобы перенести правки по строке/столбцу,
        // а не по индексу (при смене размера сетки список клеток меняется).
        let prevSel = [];
        function renderGrid() {
            const gx = Math.max(2, Math.min(6, parseInt(document.getElementById('inp-cmp-gx')?.value) || 3));
            const gy = Math.max(1, Math.min(6, parseInt(document.getElementById('inp-cmp-gy')?.value) || 3));
            let sel = [];
            try { sel = JSON.parse(previewEl.dataset.selected || '[]'); } catch (_) { sel = []; }
            sel = sel.filter((c) => c && c.row < gy && c.col < gx);
            if (sel.length < 2) sel = [{ row: 0, col: 0 }, { row: 0, col: 1 }].filter((c) => c.row < gy && c.col < gx);
            previewEl.dataset.selected = JSON.stringify(sel);
            previewEl.style.gridTemplateColumns = `repeat(${gx}, 42px)`;
            previewEl.innerHTML = '';
            for (let r = 0; r < gy; r++)
                for (let c = 0; c < gx; c++) {
                    const on = sel.some((x) => x.row === r && x.col === c);
                    const cEl = document.createElement('div');
                    cEl.className = 'cmp-grid-cell' + (on ? ' active' : '');
                    cEl.textContent = `${r + 1},${c + 1}`;
                    cEl.dataset.row = r;
                    cEl.dataset.col = c;
                    cEl.dataset.on = on ? '1' : '0';
                    cEl.addEventListener('click', () => {
                        const cur = JSON.parse(previewEl.dataset.selected || '[]');
                        const was = cEl.dataset.on === '1';
                        if (was && cur.length <= 2) {
                            VissortDialog.alert('Нужно минимум 2 активные клетки');
                            return;
                        }
                        cEl.dataset.on = was ? '0' : '1';
                        cEl.classList.toggle('active', !was);
                        const list = [];
                        previewEl.querySelectorAll('[data-on="1"]').forEach((e2) => list.push({ row: parseInt(e2.dataset.row), col: parseInt(e2.dataset.col) }));
                        previewEl.dataset.selected = JSON.stringify(list);
                        renderCells();
                    });
                    previewEl.appendChild(cEl);
                }
            renderCells();
        }
        function readCells() {
            const c = document.getElementById('insp-cmp-cells');
            if (!c) return [];
            const res = [];
            c.querySelectorAll('.cmp-cell-block').forEach((div) => {
                const V = parseFloat(div.querySelector('.cmp-a').value) || 1.0;
                const sc = hexToRgb(div.querySelector('.cmp-sc').value);
                const bc = hexToRgb(div.querySelector('.cmp-bg').value);
                const d = parseInt(div.querySelector('.cmp-d').value) || 2000;
                // Дистанцию берём из поля инспектора (её могли только что поменять):
                // от неё зависит размер стимула в клетке — acuityToSizePx(V, d, ppi).
                const distInput = document.getElementById('inp-cmp-dist');
                const typedDist = distInput ? parseFloat(distInput.value) : NaN;
                const dist =
                    Number.isFinite(typedDist) && typedDist > 0
                        ? typedDist
                        : node.stimDistance || state.trainingNode?.params?.distanceMeters || state.generalDistance || 1;
                const ppi = node.stimPPI || state.screenPPI || 96;
                res.push({
                    acuity: V, distance: dist, ppi, size: acuityToSizePx(V, dist, ppi),
                    stimR: sc.r, stimG: sc.g, stimB: sc.b,
                    bgR: bc.r, bgG: bc.g, bgB: bc.b, duration: d
                });
            });
            return res;
        }
        function renderCells() {
            const c = document.getElementById('insp-cmp-cells');
            if (!c) return;
            let sel = [];
            try { sel = JSON.parse(previewEl.dataset.selected || '[]'); } catch (_) { sel = []; }
            // Значения уже нарисованных блоков (порядок prevSel) переносятся на клетки
            // по строке/столбцу; при первой отрисовке блоков нет — берём node.cellParams.
            const raw = readCells();
            const saved = sel.map((cell) => {
                const i = prevSel.findIndex((x) => x && cell && x.row === cell.row && x.col === cell.col);
                return i >= 0 ? raw[i] || null : null;
            });
            const last = saved.filter(Boolean).pop() || null;
            c.innerHTML = '';
            sel.forEach((cell, idx) => {
                const p =
                    saved[idx] ||
                    nodeParamFor(cell) ||
                    last || { acuity: 1, stimR: 255, stimG: 255, stimB: 255, bgR: 0, bgG: 0, bgB: 0, duration: 2000 };
                const div = document.createElement('div');
                div.className = 'cmp-cell-block';
                let opts = '';
                for (let i = 1; i <= 10; i++) {
                    const v = i / 10;
                    opts += `<option value="${v.toFixed(1)}" ${Math.abs((p.acuity || 1) - v) < 0.001 ? 'selected' : ''}>${v.toFixed(1)}</option>`;
                }
                div.innerHTML = `<label><b>Клетка (${cell.row + 1}, ${cell.col + 1})</b></label>
                    <label>V</label><select class="cmp-a">${opts}</select>
                    <label>Цвет стимула</label><input type="color" class="cmp-sc" value="${rgbToHex(p.stimR, p.stimG, p.stimB)}">
                    <label>Цвет фона</label><input type="color" class="cmp-bg" value="${rgbToHex(p.bgR, p.bgG, p.bgB)}">
                    <label>Время (мс)</label><input type="number" class="cmp-d" value="${p.duration || 2000}" min="200" max="5000">`;
                c.appendChild(div);
            });
            prevSel = sel.slice();
        }
        inspectorEl._cmpReadCells = readCells;
        inspectorEl._cmpReadGrid = () => JSON.parse(previewEl.dataset.selected || '[]');
        renderGrid();
        document.getElementById('inp-cmp-gx')?.addEventListener('input', renderGrid);
        document.getElementById('inp-cmp-gy')?.addEventListener('input', renderGrid);
        document.getElementById('inp-cmp-mode')?.addEventListener('change', (e) => {
            const b = document.getElementById('insp-cmp-pairs-block');
            if (b) b.style.display = e.target.value === 'find_same' ? 'block' : 'none';
        });
    }

    // ==================== ИНСПЕКТОР: ЧТЕНИЕ ====================
    function updateReadingInspector(node) {
        const hasOwn = !!(node.bookId && window._books[node.bookId]);
        let bookHtml;
        if (hasOwn) bookHtml = `<span style="color:#7dd3fc;">${escapeHtml(node.bookName || '(без имени)')}</span>`;
        else if (node.bookName) bookHtml = `<span style="color:#f59e0b;">${escapeHtml(node.bookName)} ⚠</span>`;
        else bookHtml = `<span style="color:#94a3b8;">Книга из сессии</span>`;
        let html = '<h2>Инспектор</h2><div class="insp-cols">';
        html += '<div class="panel-section"><h3>📖 Чтение</h3>';
        html += `<label>Название узла</label><input type="text" id="inp-name" value="${escapeHtml(node.name)}">`;
        html += `<label>Книга</label><div style="padding:6px 8px;background:#0b0b14;border-radius:3px;font-size:11px;margin-bottom:4px;">${bookHtml}</div>`;
        html += `<button class="btn btn-reading" id="inp-reading-choose-book" style="width:100%;margin-bottom:4px;">📚 ${hasOwn ? 'Сменить книгу' : 'Задать книгу'}</button></div>`;
        html += '<div class="panel-section" style="background:#0a1020;border-color:#0ea5e9;">';
        html += '<h3 style="color:#38bdf8;border-color:#0ea5e9;">Отображение</h3>';
        html += `<label>Шрифт</label><input type="text" id="inp-reading-font" value="${escapeHtml(node.readingFontFamily || 'Segoe UI')}">`;
        html += `<label><input type="checkbox" id="inp-reading-bold" ${node.readingFontWeight === 'bold' ? 'checked' : ''}> Жирный</label>`;
        let acOpts = '';
        for (let i = 1; i <= 10; i++) {
            const v = i / 10, m = acuityToSizeMm(v, 1);
            acOpts += `<option value="${v.toFixed(1)}" ${Math.abs((node.readingAcuity || 1.0) - v) < 0.001 ? 'selected' : ''}>${v.toFixed(1)} — ${m.toFixed(2)} мм</option>`;
        }
        html += `<label>Острота зрения V</label><select id="inp-reading-acuity">${acOpts}</select>`;
        html += `<label>Дистанция чтения (м)</label><input type="number" id="inp-reading-distance" value="${(node.readingDistance || state.readingDistance || 1).toFixed(1)}" min="0.1" max="20" step="0.1">`;
        html += `<label>Цвет текста</label><input type="color" id="inp-reading-text-color" value="${rgbToHex(node.readingTextColor?.r, node.readingTextColor?.g, node.readingTextColor?.b)}">`;
        // Межстрочный интервал — множитель CSS line-height (1.5 — как было по умолчанию);
        // межзнаковый — десятые доли кегля (обычная шкала трекинга): 1.0 → 0.1em … 5.0 → 0.5em.
        // Оба диапазона 1.0–5.0 с шагом 0.5 (запрос владельца 29.12.2026).
        html += `<label>Межстрочный интервал (1.0–5.0)</label><input type="number" id="inp-reading-line-height" value="${(node.readingLineHeight || 1.5).toFixed(1)}" min="1" max="5" step="0.5">`;
        html += `<label>Межзнаковый интервал (1.0–5.0 = 0.1–0.5 кегля)</label><input type="number" id="inp-reading-letter-spacing" value="${(node.readingLetterSpacing || 1.0).toFixed(1)}" min="1" max="5" step="0.5">`;
        // Границы рабочего поля чтения: текст книги живёт в том же квадрате, что стимул
        // «Определения» (сторона = высота зоны минус панель листания), а не во всей зоне.
        // Рисует ▶ редактора (VissortCore.updateFieldBorder); галочка прячет только рамку —
        // само поле при снятой галочке то же (запрос владельца 29.12.2026).
        html += `<label><input type="checkbox" id="inp-field-border" ${node.showFieldBorder !== false ? 'checked' : ''}> 🖼 Показывать границы рабочего поля</label>`;
        // Ширина текста в процентах от ширины рабочего поля (запрос владельца 29.12.2026):
        // 110% — текст во всю ширину поля, 100% (по умолчанию) — по 5% поля слева и справа,
        // минимум 10%, шаг 5%; уменьшение симметрично относительно вертикальной оси поля.
        html += `<label>Ширина текста (% от поля, 110 = во всю ширину)</label><input type="number" id="inp-reading-text-width" value="${(window.VissortCore.readingTextWidthPct(node.readingTextWidth))}" min="10" max="110" step="5"></div>`;
        html += '<div class="panel-section" style="background:#0a1a1a;border-color:#14b8a6;">';
        html += '<h3 style="color:#2dd4bf;border-color:#14b8a6;">Фон</h3>';
        html += `<label>Тип фона</label><select id="inp-reading-bg-mode">
            <option value="solid" ${(node.readingBgMode || 'solid') === 'solid' ? 'selected' : ''}>Сплошной</option>
            <option value="split" ${node.readingBgMode === 'split' ? 'selected' : ''}>Две половины</option>
            <option value="gradient" ${node.readingBgMode === 'gradient' ? 'selected' : ''}>Градиент</option>
            <option value="dynamic" ${node.readingBgMode === 'dynamic' ? 'selected' : ''}>Динамический</option></select>`;
        html += `<div id="insp-rd-solid" style="display:${(node.readingBgMode || 'solid') === 'solid' ? 'block' : 'none'};margin-top:6px;"><label>Цвет фона</label><input type="color" id="inp-rd-bg-color" value="${rgbToHex(node.readingBgColor?.r, node.readingBgColor?.g, node.readingBgColor?.b)}"></div>`;
        html += `<div id="insp-rd-split" style="display:${node.readingBgMode === 'split' ? 'block' : 'none'};margin-top:6px;"><label>Ширина левой (%)</label><input type="number" id="inp-rd-split-left-width" value="${node.readingSplitLeftWidthPercent ?? 50}" min="0" max="100"><label>Цвет левой</label><input type="color" id="inp-rd-split-left-color" value="${rgbToHex(node.readingSplitLeftColor?.r, node.readingSplitLeftColor?.g, node.readingSplitLeftColor?.b)}"><label>Цвет правой</label><input type="color" id="inp-rd-split-right-color" value="${rgbToHex(node.readingSplitRightColor?.r, node.readingSplitRightColor?.g, node.readingSplitRightColor?.b)}"></div>`;
        html += `<div id="insp-rd-gradient" style="display:${node.readingBgMode === 'gradient' ? 'block' : 'none'};margin-top:6px;"><label><input type="checkbox" id="inp-rd-grad-mid-enabled" ${node.readingGradientMidEnabled !== false ? 'checked' : ''}> Цвет 3</label><label>Цвет 1</label><input type="color" id="inp-rd-grad-left-color" value="${rgbToHex(node.readingGradientLeftColor?.r, node.readingGradientLeftColor?.g, node.readingGradientLeftColor?.b)}"><div id="insp-rd-grad-mid-row" style="display:${node.readingGradientMidEnabled !== false ? 'block' : 'none'};"><label>Цвет 3</label><input type="color" id="inp-rd-grad-mid-color" value="${rgbToHex(node.readingGradientMidColor?.r, node.readingGradientMidColor?.g, node.readingGradientMidColor?.b)}"><label>Позиция (%)</label><input type="number" id="inp-rd-grad-mid-pos" value="${node.readingGradientMidPosition ?? 50}" min="0" max="100"></div><label>Цвет 2</label><input type="color" id="inp-rd-grad-right-color" value="${rgbToHex(node.readingGradientRightColor?.r, node.readingGradientRightColor?.g, node.readingGradientRightColor?.b)}"></div>`;
        html += `<div id="insp-rd-dynamic" style="display:${node.readingBgMode === 'dynamic' ? 'block' : 'none'};margin-top:6px;"><label>Режим динамики</label><select id="inp-rd-dyn-mode"><option value="simple" ${(node.readingDynamicMode || 'simple') === 'simple' ? 'selected' : ''}>A→B</option><option value="rgb" ${node.readingDynamicMode === 'rgb' ? 'selected' : ''}>RGB</option><option value="physiological" ${node.readingDynamicMode === 'physiological' ? 'selected' : ''}>Физиологический</option></select><label>Цвет A</label><input type="color" id="inp-rd-dyn-start" value="${rgbToHex(node.readingDynamicStartColor?.r, node.readingDynamicStartColor?.g, node.readingDynamicStartColor?.b)}"><label>Цвет B</label><input type="color" id="inp-rd-dyn-end" value="${rgbToHex(node.readingDynamicEndColor?.r, node.readingDynamicEndColor?.g, node.readingDynamicEndColor?.b)}"><label>Время цикла (с)</label><input type="number" id="inp-rd-dyn-duration" value="${(node.readingDynamicDuration || 10000) / 1000}" min="0.1" step="0.1"><label><input type="checkbox" id="inp-rd-dyn-loop" ${node.readingDynamicLoop ? 'checked' : ''}> Повторять</label><label><input type="checkbox" id="inp-rd-dyn-reverse" ${node.readingDynamicReverse ? 'checked' : ''}> Пинг-понг</label></div></div>`;
        html += '<div class="panel-section" style="background:#0a1a0a;border-color:#10b981;">';
        html += '<h3 style="color:#34d399;border-color:#10b981;">⏱ Время показа</h3>';
        const du = detectUnit(node.duration || 0), dv = node.duration > 0 ? msToUnit(node.duration, du) : 0;
        html += `<div class="time-group"><input type="number" id="inp-reading-duration" value="${dv}" step="any" min="0"><select id="inp-reading-duration-unit"><option value="ms" ${du === 'ms' ? 'selected' : ''}>мс</option><option value="s" ${du === 's' ? 'selected' : ''}>с</option><option value="min" ${du === 'min' ? 'selected' : ''}>мин</option></select></div>`;
        html += `<div class="acuity-hint" style="margin-top:4px;">0 = до кнопки</div>`;
        html += `<label><input type="checkbox" id="inp-reading-autosave" ${node.autoSaveBookmark !== false ? 'checked' : ''}> Автосохранение</label>`;
        html += `<label><input type="checkbox" id="inp-active" ${node.isActive !== false ? 'checked' : ''}> Активный узел</label></div></div>`;
        html += '<button class="btn btn-success" id="inp-apply" style="width:100%;margin-top:6px; padding:8px;">💾 Применить</button>';
        inspectorEl.innerHTML = html;
        const bgModeSel = document.getElementById('inp-reading-bg-mode');
        if (bgModeSel)
            bgModeSel.addEventListener('change', () => {
                const m = bgModeSel.value;
                document.getElementById('insp-rd-solid').style.display = m === 'solid' ? 'block' : 'none';
                document.getElementById('insp-rd-split').style.display = m === 'split' ? 'block' : 'none';
                document.getElementById('insp-rd-gradient').style.display = m === 'gradient' ? 'block' : 'none';
                document.getElementById('insp-rd-dynamic').style.display = m === 'dynamic' ? 'block' : 'none';
            });
        const gmc = document.getElementById('inp-rd-grad-mid-enabled');
        if (gmc) gmc.addEventListener('change', () => {
            document.getElementById('insp-rd-grad-mid-row').style.display = gmc.checked ? 'block' : 'none';
        });
    }

    // ==================== ПРИМЕНЕНИЕ ====================
    function initInspectorEvents() {
        inspectorEl.addEventListener('click', (e) => {
            if (e.target.id === 'inp-apply') applyInspectorChanges();
            else if (e.target.id === 'inp-reading-choose-book') window.openBookPicker();
        });
    }

    function applyInspectorChanges() {
        if (!state.activeNodeId) return;
        const node = getNode(state.activeNodeId);
        if (!node) return;
        if (node.nodeType === 'STIMULUS') {
            applyStimulusInspectorChanges(node);
        } else if (node.nodeType === 'COMPARE') {
            applyCompareInspectorChanges(node);
        } else if (node.nodeType === 'READING') {
            applyReadingInspectorChanges(node);
        }
        requestRenderGraph();
        updateInspector();
    }

    // Имя и «ожидать ответы» — общие поля всех инспекторов. Возвращает false,
    // если имя занято (тогда остальные поля узла не трогаем, как у «Стимула»).
    function applyCommonInspectorFields(node) {
        const nameEl = document.getElementById('inp-name');
        if (nameEl) {
            const newName = nameEl.value.trim();
            const isDuplicate = state.nodes.some(n => n.id !== node.id && n.name === newName);
            if (isDuplicate) {
                VissortDialog.alert('Имя "' + newName + '" уже занято. Выберите другое.');
                return false;
            }
            node.name = newName || 'Без имени';
        }
        const actEl = document.getElementById('inp-active');
        if (actEl) node.isActive = actEl.checked;
        return true;
    }

    // ==================== ПРИМЕНЕНИЕ: СРАВНЕНИЕ ====================
    // Раньше «💾 Применить» у узла «Сравнение» ничего не сохраняло: applyInspectorChanges
    // знал только STIMULUS, поэтому правки инспектора терялись при перерисовке.
    function applyCompareInspectorChanges(node) {
        if (!applyCommonInspectorFields(node)) return;
        const v = (id) => document.getElementById(id);
        const intIn = (id, def, min, max) => {
            const el = v(id);
            if (!el) return def;
            const n = parseInt(el.value, 10);
            return Math.max(min, Math.min(max, Number.isFinite(n) ? n : def));
        };
        // Тайминги: значение + единица измерения → мс (0 — «без паузы»).
        const msIn = (id, def) => {
            const el = v(id);
            if (!el) return def;
            const unit = v(id + '-unit')?.value || 'ms';
            const n = parseFloat(el.value);
            return Math.max(0, Math.round(unitToMs(Number.isFinite(n) ? n : msToUnit(def, unit), unit)));
        };
        if (v('inp-cmp-mode')) node.compareMode = v('inp-cmp-mode').value === 'find_same' ? 'find_same' : 'direction';
        node.pairsCount = intIn('inp-cmp-pairs', node.pairsCount || 2, 1, 20);
        node.gridX = intIn('inp-cmp-gx', node.gridX || 3, 2, 6);
        node.gridY = intIn('inp-cmp-gy', node.gridY || 3, 1, 6);
        // Дистанция (м) и «Случайное положение стимула» — до чтения клеток: размер
        // стимула в клетке считается от дистанции (readCells → acuityToSizePx).
        const distEl = v('inp-cmp-dist');
        if (distEl) {
            const typed = parseFloat(distEl.value);
            node.stimDistance = Math.max(0.1, Math.min(20, Number.isFinite(typed) ? typed : node.stimDistance || 1));
        }
        node.stimPPI = state.screenPPI || node.stimPPI || 96;
        const rndEl = v('inp-cmp-random-pos');
        if (rndEl) node.singleRandomPos = rndEl.checked;
        const fbEl = v('inp-field-border');
        if (fbEl) node.showFieldBorder = fbEl.checked;
        node.seriesSize = intIn('inp-cmp-ss', node.seriesSize || 6, 1, 20);
        node.seriesThreshold = intIn('inp-cmp-st', node.seriesThreshold || 4, 1, 20);
        node.seriesCount = intIn('inp-cmp-sc', node.seriesCount || 10, 1, 50);
        const adapt = v('inp-cmp-adaptive');
        if (adapt) node.adaptiveAcuity = adapt.checked;
        node.delay1 = msIn('inp-cmp-d1', node.delay1 || 0);
        node.duration = msIn('inp-cmp-dur', node.duration || 0);
        node.response = msIn('inp-cmp-resp', node.response || 0);
        node.delay2 = msIn('inp-cmp-d2', node.delay2 || 0);
        // Активные клетки и параметры клеток — из превью инспектора (как у «Сетки»
        // стимула): dataset.selected + блоки .cmp-cell-block.
        if (typeof inspectorEl._cmpReadGrid === 'function') {
            const cells = (inspectorEl._cmpReadGrid() || []).filter(
                (c) => c && c.row >= 0 && c.row < node.gridY && c.col >= 0 && c.col < node.gridX
            );
            if (cells.length >= 2) node.activeCells = cells;
        }
        if (typeof inspectorEl._cmpReadCells === 'function') {
            const params = inspectorEl._cmpReadCells() || [];
            if (params.length) node.cellParams = params;
        }
    }

    // ==================== ПРИМЕНЕНИЕ: ЧТЕНИЕ ====================
    // Та же дыра, что у сравнения: «💾 Применить» у узла «Чтение» молча терял правки.
    function applyReadingInspectorChanges(node) {
        if (!applyCommonInspectorFields(node)) return;
        const v = (id) => document.getElementById(id);
        const num = (id, def, min, max) => {
            const el = v(id);
            if (!el) return def;
            const n = parseFloat(el.value);
            return Math.max(min, Math.min(max, Number.isFinite(n) ? n : def));
        };
        if (v('inp-reading-font')) node.readingFontFamily = v('inp-reading-font').value.trim() || 'Segoe UI';
        if (v('inp-reading-bold')) node.readingFontWeight = v('inp-reading-bold').checked ? 'bold' : 'normal';
        if (v('inp-reading-acuity')) node.readingAcuity = num('inp-reading-acuity', node.readingAcuity || 1.0, 0.1, 1.0);
        if (v('inp-reading-distance')) node.readingDistance = num('inp-reading-distance', node.readingDistance || 1, 0.1, 20);
        if (v('inp-reading-text-color')) node.readingTextColor = hexToRgb(v('inp-reading-text-color').value);
        // Межстрочный / межзнаковый интервал: диапазон 1.0–5.0, шаг 0.5 (как в поле ввода).
        const half = (id, def) => Math.round(num(id, def, 1, 5) * 2) / 2;
        if (v('inp-reading-line-height')) node.readingLineHeight = half('inp-reading-line-height', node.readingLineHeight || 1.5);
        if (v('inp-reading-letter-spacing')) node.readingLetterSpacing = half('inp-reading-letter-spacing', node.readingLetterSpacing || 1.0);
        // Ширина текста в процентах от ширины поля: 10…110 с шагом 5 (110 = во всю ширину).
        if (v('inp-reading-text-width'))
            node.readingTextWidth = window.VissortCore.readingTextWidthPct(v('inp-reading-text-width').value);
        if (v('inp-reading-bg-mode')) node.readingBgMode = v('inp-reading-bg-mode').value;
        if (v('inp-rd-bg-color')) node.readingBgColor = hexToRgb(v('inp-rd-bg-color').value);
        if (v('inp-rd-split-left-width')) node.readingSplitLeftWidthPercent = num('inp-rd-split-left-width', 50, 0, 100);
        if (v('inp-rd-split-left-color')) node.readingSplitLeftColor = hexToRgb(v('inp-rd-split-left-color').value);
        if (v('inp-rd-split-right-color')) node.readingSplitRightColor = hexToRgb(v('inp-rd-split-right-color').value);
        if (v('inp-rd-grad-mid-enabled')) node.readingGradientMidEnabled = v('inp-rd-grad-mid-enabled').checked;
        if (v('inp-rd-grad-left-color')) node.readingGradientLeftColor = hexToRgb(v('inp-rd-grad-left-color').value);
        if (v('inp-rd-grad-mid-color')) node.readingGradientMidColor = hexToRgb(v('inp-rd-grad-mid-color').value);
        if (v('inp-rd-grad-mid-pos')) node.readingGradientMidPosition = num('inp-rd-grad-mid-pos', 50, 0, 100);
        if (v('inp-rd-grad-right-color')) node.readingGradientRightColor = hexToRgb(v('inp-rd-grad-right-color').value);
        if (v('inp-rd-dyn-mode')) node.readingDynamicMode = v('inp-rd-dyn-mode').value;
        if (v('inp-rd-dyn-start')) node.readingDynamicStartColor = hexToRgb(v('inp-rd-dyn-start').value);
        if (v('inp-rd-dyn-end')) node.readingDynamicEndColor = hexToRgb(v('inp-rd-dyn-end').value);
        if (v('inp-rd-dyn-duration')) node.readingDynamicDuration = Math.round(num('inp-rd-dyn-duration', 10, 0.1, 600) * 1000);
        if (v('inp-rd-dyn-loop')) node.readingDynamicLoop = v('inp-rd-dyn-loop').checked;
        if (v('inp-rd-dyn-reverse')) node.readingDynamicReverse = v('inp-rd-dyn-reverse').checked;
        if (v('inp-reading-autosave')) node.autoSaveBookmark = v('inp-reading-autosave').checked;
        // Границы (и рабочее поле) чтения — как у «Определения» и «Сравнения».
        if (v('inp-field-border')) node.showFieldBorder = v('inp-field-border').checked;
        // Время показа: 0 = «до кнопки» (как в подсказке инспектора).
        const durEl = v('inp-reading-duration');
        if (durEl) {
            const unit = v('inp-reading-duration-unit')?.value || 'ms';
            const n = parseFloat(durEl.value);
            node.duration = Math.max(0, Math.round(unitToMs(Number.isFinite(n) ? n : 0, unit)));
        }
    }

    function applyStimulusInspectorChanges(node) {
        if (!node.params) node.params = {};
        if (!node.params.stimulusDynamic) node.params.stimulusDynamic = {};
        const dynCb = document.getElementById('dyn-enabled');
        if (dynCb) node.params.stimulusDynamic.active = dynCb.checked === true;

        const v = (id) => document.getElementById(id);
        if (v('inp-name')) {
            const newName = v('inp-name').value.trim();
            const isDuplicate = state.nodes.some(n => n.id !== node.id && n.name === newName);
            if (isDuplicate) {
                VissortDialog.alert('Имя "' + newName + '" уже занято. Выберите другое.');
                return;
            }
            node.name = newName || 'Без имени';
        }
        if (v('inp-type')) node.stimType = v('inp-type').value;
        if (v('inp-active')) node.isActive = v('inp-active').checked;
        if (v('inp-acuity')) node.stimAcuity = parseFloat(v('inp-acuity').value) || 1.0;
        if (v('inp-end-acuity')) node.endAcuity = parseFloat(v('inp-end-acuity').value) || node.stimAcuity;
        if (v('inp-acuity-step')) node.acuityStep = parseFloat(v('inp-acuity-step').value) || 0.1;
        if (v('inp-distance')) node.stimDistance = parseFloat(v('inp-distance').value) || 1;
        node.stimPPI = state.screenPPI || 96;
        if (v('inp-series-count')) node.seriesCount = Math.max(1, parseInt(v('inp-series-count').value) || 10);
        if (v('inp-adaptive-acuity')) node.adaptiveAcuity = v('inp-adaptive-acuity').checked;
        if (v('inp-series-size')) node.seriesSize = Math.max(1, parseInt(v('inp-series-size').value) || 6);
        if (v('inp-series-threshold')) node.seriesThreshold = Math.max(1, parseInt(v('inp-series-threshold').value) || 4);
        // Вид стимула (цвет по D, яркость, масштаб) задаётся только в секции
        // «🎨 Цвет, яркость и динамика» — отдельных пикеров цвета больше нет.
        if (v('inp-random-pos')) node.singleRandomPos = v('inp-random-pos').checked;
        // Границы рабочего поля «Определения» (квадрат «высота зоны минус стрелки»).
        if (v('inp-field-border')) node.showFieldBorder = v('inp-field-border').checked;
        if (v('inp-grid-enabled')) node.singleGridEnabled = v('inp-grid-enabled').checked;
        if (v('inp-grid-x')) node.singleGridX = Math.max(1, Math.min(10, parseInt(v('inp-grid-x').value) || 3));
        if (v('inp-grid-y')) node.singleGridY = Math.max(1, Math.min(10, parseInt(v('inp-grid-y').value) || 3));
        if (v('inp-grid-random')) node.singleGridRandomCell = v('inp-grid-random').checked;
        if (v('inp-grid-avoid-repeat')) node.singleGridAvoidRepeat = v('inp-grid-avoid-repeat').checked;
        
        const prev = document.getElementById('insp-grid-preview');
        if (prev) {
            try {
                const cells = JSON.parse(prev.dataset.selected || '[]');
                const gx = node.singleGridX || 3, gy = node.singleGridY || 3;
                node.singleGridCells = cells.filter(c => c && typeof c.row === 'number' && typeof c.col === 'number' && c.row >= 0 && c.row < gy && c.col >= 0 && c.col < gx);
            } catch (_) { node.singleGridCells = []; }
        }

        const vp = (id) => document.getElementById(id);
        if (vp('inp-peri-enabled')) node.periEnabled = vp('inp-peri-enabled').checked;
        if (vp('inp-df-enabled')) node.dfEnabled = vp('inp-df-enabled').checked;
        if (vp('inp-blink-enabled')) node.blinkEnabled = vp('inp-blink-enabled').checked;

        // === ВИД СТИМУЛА: стартовые значения → узел (статика и база анимации) ===
        const dyn = node.params.stimulusDynamic;
        if (!Array.isArray(dyn.frames) || dyn.frames.length === 0) {
            const seed = seedFromNodeColors(node);
            // Стартовый масштаб кадра = текущий масштаб узла (см. updateInspector)
            const startScale = node.stimSizeScale != null ? node.stimSizeScale : 100;
            dyn.frames = [{
                lifecycle: { delay1: 0, duration: 5, responseTime: 0, delay2: 0 },
                stim: {
                    startD: seed.stimD, endD: defaultEndD(seed.stimD),
                    startBright: seed.stimBright, endBright: seed.stimBright,
                    startSize: startScale, endSize: startScale
                },
                bg: { startD: seed.bgD, endD: seed.bgD, startBright: seed.bgBright, endBright: seed.bgBright },
                repeats: 1, step: 0.1, mode: 'smooth'
            }];
        }
        const fr = dyn.frames[0];
        if (!fr.stim) fr.stim = {};
        if (!fr.bg) fr.bg = {};
        if (!fr.lifecycle) fr.lifecycle = { delay1: 0, duration: 5, responseTime: 0, delay2: 0 };
        // parseFloat('0') || 100 давало 100 — нулевую яркость нельзя было сохранить
        const pct = (raw, def) => {
            const n = parseFloat(raw);
            return Math.max(0, Math.min(100, Number.isFinite(n) ? n : def));
        };
        // D: шаг шкалы (число 0…2) либо вне-шкальный токен 'white'/'black'
        const dp = (raw, def) => {
            if (isDToken(raw)) return raw;
            const n = parseFloat(raw);
            return Math.max(0, Math.min(2, Number.isFinite(n) ? Math.round(n * 10) / 10 : def));
        };
        const scale = (raw, def) => {
            const n = parseFloat(raw);
            return Math.max(10, Math.min(300, Number.isFinite(n) ? n : def));
        };
        const secs = (raw, def, min) => {
            const n = parseFloat(raw);
            return Math.max(min, Number.isFinite(n) ? n : def);
        };
        if (v('dyn-mode')) fr.mode = v('dyn-mode').value;
        if (v('dyn-step')) fr.step = parseFloat(v('dyn-step').value) || 0.1;
        // Тайминги кадра (сек): задержка 1 / показ / ожидание ответа / задержка 2
        if (v('dyn-delay1')) fr.lifecycle.delay1 = secs(v('dyn-delay1').value, 0, 0);
        if (v('dyn-duration')) fr.lifecycle.duration = secs(v('dyn-duration').value, 5, 0.1);
        if (v('dyn-response')) fr.lifecycle.responseTime = secs(v('dyn-response').value, 0, 0);
        if (v('dyn-delay2')) fr.lifecycle.delay2 = secs(v('dyn-delay2').value, 0, 0);
        if (v('dyn-stim-start')) fr.stim.startD = dp(v('dyn-stim-start').value, 'white');
        if (v('dyn-stim-end')) fr.stim.endD = dp(v('dyn-stim-end').value, 2);
        if (v('dyn-stim-size-start')) fr.stim.startSize = scale(v('dyn-stim-size-start').value, 100);
        if (v('dyn-stim-size-end')) fr.stim.endSize = scale(v('dyn-stim-size-end').value, 100);
        if (v('dyn-stim-bright-start')) fr.stim.startBright = pct(v('dyn-stim-bright-start').value, 100);
        if (v('dyn-stim-bright-end')) fr.stim.endBright = pct(v('dyn-stim-bright-end').value, 100);
        if (v('dyn-bg-start')) fr.bg.startD = dp(v('dyn-bg-start').value, 'black');
        if (v('dyn-bg-end')) fr.bg.endD = dp(v('dyn-bg-end').value, 'black');
        if (v('dyn-bg-bright-start')) fr.bg.startBright = pct(v('dyn-bg-bright-start').value, 100);
        if (v('dyn-bg-bright-end')) fr.bg.endBright = pct(v('dyn-bg-bright-end').value, 100);
        dyn.framesCount = dyn.frames.length;

        // Цвет узла = цвет стартового D по единой шкале LCA: так статика, превью,
        // граф и генератор видят ровно тот вид, что задан в меню (второго источника нет).
        const VC = window.VissortCore;
        const stimD = fr.stim.startD, bgD = fr.bg.startD;
        if (VC && typeof VC.getColorByD === 'function') {
            const sc = VC.getColorByD(stimD, 100);
            node.stimR = sc.r; node.stimG = sc.g; node.stimB = sc.b;
            const bc = VC.getColorByD(bgD, 100);
            node.bgR = bc.r; node.bgG = bc.g; node.bgB = bc.b;
        }
        node.stimBrightness = clampBright(fr.stim.startBright ?? 100);
        node.bgBrightness = clampBright(fr.bg.startBright ?? 100);
        node.stimSizeScale = fr.stim.startSize ?? 100;
    }

    window.AppInspector = {
        updateInspector, renderInspectorGridPreview,
        updateStimulusInspector, updateLogicInspector,
        updateCompareInspector, updateReadingInspector,
        initInspectorEvents, applyInspectorChanges, applyStimulusInspectorChanges,
        applyCompareInspectorChanges, applyReadingInspectorChanges,
        bindContrastControls, contrastFromBrightness,
        nearestPhysioD, brightnessForD
    };

    const observer = new MutationObserver(() => {
        const cb = document.getElementById('inp-active');
        if (cb) {
            const lbl = cb.closest('label');
            if (lbl && lbl.style.display === 'none') {
                lbl.style.setProperty('display', 'block', 'important');
            }
        }
    });
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', () => observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['style'] }));
    } else {
        observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['style'] });
    }

    VLog.log('[app-inspector] AppInspector экспортирован (нижняя кнопка)');
})();