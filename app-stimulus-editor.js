// ==================== APP-STIMULUS-EDITOR.JS ====================
// УСТАРЕЛО (deprecated): редактор больше нигде не монтируется — внешний вид стимула
// задаётся в инспекторе, в секции «🎨 Цвет, яркость и динамика» (app-inspector.js).
// Поля этого файла (в т.ч. «Масштаб (%)» → frame.stim.startSize/endSize) НЕ читаются
// ядром: масштаб теперь живёт в node.stimSizeScale и применяется в getStimulusSVG.
// Файл оставлен как справочник по жизненному циклу кадров до полного удаления.
(function () {
    'use strict';

    const VLog = window.VLog || { log() {}, warn() {}, error() {} };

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

    // Цвета шагов D — из единой физиологической шкалы VissortCore:
    // 0.0 дптр = красный (≈670 нм) … 2.0 дптр = сине-фиолетовый (≈423 нм).
    // Локальной копии палитры быть не должно — иначе снова появляются «две цветовые системы».
    const colorTable = (window.VissortCore && window.VissortCore.colorTable) || [];
    const physioScale = (window.VissortCore && window.VissortCore.PHYSIO_SCALE) || [];

    function render(node, container) {
        if (!node.params) node.params = {};
        const params = node.params;

        if (!params.stimulusDynamic || typeof params.stimulusDynamic !== 'object') {
            params.stimulusDynamic = {};
        }
        const dyn = params.stimulusDynamic;
        
        if (!Array.isArray(dyn.frames) || dyn.frames.length === 0) {
            dyn.frames = [{
                lifecycle: { delay1: 0, duration: 5, responseTime: 0, delay2: 0 },
                stim: { startD: 0, endD: 2, startBright: 100, endBright: 100, startSize: 100, endSize: 100, startBlur: 0, endBlur: 0, align: true, level: 70 },
                bg: { startD: 0, endD: 0, startBright: 100, endBright: 100, align: true, level: 70 },
                repeats: 1, step: 0.1, mode: 'smooth'
            }];
        }
        
        dyn.framesCount = dyn.frames.length;
        const frames = dyn.frames;

        // Подпись шага D: «1.0 D (Зелёный, 506 нм)» — из единой шкалы VissortCore
        const dLabel = (idx) => {
            const p = physioScale[idx];
            return p ? `${p.diopters.toFixed(1)} D (${p.name}, ${p.wavelength_nm} нм)` : `${(idx / 10).toFixed(1)} D`;
        };

        const makeOpts = (selD) => {
            let o = '';
            for (let i = 0; i <= 20; i++) {
                const D = (i / 10).toFixed(1);
                o += `<option value="${D}" ${Math.round(selD*10)===i?'selected':''}>${dLabel(i)}</option>`;
            }
            return o;
        };

        const makeEndOpts = (frame, selD) => {
            let o = '';
            const sInt = Math.round((frame.stim?.startD || 0) * 10);
            const stepInt = Math.round(parseFloat(frame.step || 0.1) * 10) || 1;
            for (let i = sInt; i <= 20; i += stepInt) {
                const D = (i / 10).toFixed(1);
                o += `<option value="${D}" ${Math.round(selD*10)===i?'selected':''}>${dLabel(i)}</option>`;
            }
            return o;
        };

        let html = `
            <div id="dyn-stimulus-editor-root" class="panel-section" style="background:#1a0a2a;border-color:#8b5cf6;">
                <h3 style="color:#a78bfa;border-color:#8b5cf6; display:block;">✨ Живой стимул</h3>
                <div style="font-size:10px; color:#9ca3af; margin-bottom:6px;">D — продольная хроматическая аберрация глаза (LCA): 0.0 D = красный (≈670 нм) … 2.0 D = сине-фиолетовый (≈423 нм), цвет шага берётся из единой шкалы VissortCore. Из «🎨 Цвета и яркость» при активном ЖС работает только яркость (контраст); «Ярк %» — множитель к базовой. Одинаковый D у стимула и фона = стимул не виден.</div>
                
                <div style="display: flex; gap: 10px; margin-bottom: 10px; align-items: center; flex-wrap: wrap; background: #0b0b12; padding: 6px; border-radius: 4px;">
                    <label style="font-size: 11px; color: #eee; display: flex; align-items: center; gap: 5px;">
                        <input type="checkbox" id="dyn-enabled" ${dyn.active === true ? 'checked' : ''} style="margin:0;">
                        Живой стимул активен
                    </label>
                </div>

                <div id="dyn-frames-container">
        `;

        frames.forEach((frame, idx) => {
            html += `
                <div style="border:1px solid #333; border-radius:4px; margin-bottom:8px; background:#16161a; padding:6px;">
                                        <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px;">
                        <div>
                            <div style="background:#0b0b12; padding:5px; border-radius:4px;">
                                <div style="font-size:10px; color:#aaa; margin-bottom:3px;">Жизненный цикл (сек):</div>
                                <div style="display:flex; gap:3px; margin-bottom:3px; align-items:center;">
                                    <label style="font-size:10px; width:60px;">Задержка 1:</label>
                                    <input type="number" class="dyn-delay1" data-idx="${idx}" value="${frame.lifecycle?.delay1 || 0}" step="0.1" style="width:100%; padding:2px; background:#16161a; color:#fff; border:1px solid #333;">
                                </div>
                                <div style="display:flex; gap:3px; margin-bottom:3px; align-items:center;">
                                    <label style="font-size:10px; width:60px;">Показ:</label>
                                    <input type="number" class="dyn-duration" data-idx="${idx}" value="${frame.lifecycle?.duration || 5}" step="0.1" style="width:100%; padding:2px; background:#16161a; color:#fff; border:1px solid #333;">
                                </div>
                                <div style="display:flex; gap:3px; margin-bottom:3px; align-items:center;">
                                    <label style="font-size:10px; width:60px;">Ожидание:</label>
                                    <input type="number" class="dyn-response" data-idx="${idx}" value="${frame.lifecycle?.responseTime || 0}" step="0.1" style="width:100%; padding:2px; background:#16161a; color:#fff; border:1px solid #333;">
                                </div>
                                <div style="display:flex; gap:3px; margin-bottom:3px; align-items:center;">
                                    <label style="font-size:10px; width:60px;">Задержка 2:</label>
                                    <input type="number" class="dyn-delay2" data-idx="${idx}" value="${frame.lifecycle?.delay2 || 0}" step="0.1" style="width:100%; padding:2px; background:#16161a; color:#fff; border:1px solid #333;">
                                </div>
                            </div>
                            <div style="background:#0b0b12; padding:5px; border-radius:4px; margin-top:5px;">
                                <div style="font-size:10px; color:#aaa; margin-bottom:3px;">Параметры кадра:</div>
                                
                                <div style="display:flex; gap:3px; margin-bottom:3px; align-items:center;">
                                    <label style="font-size:10px; width:60px;">Шаг (D):</label>
                                    <select class="dyn-step" data-idx="${idx}" style="width:100%; padding:2px; background:#16161a; color:#fff; border:1px solid #333; font-size:10px;">
                                        ${[0.1,0.2,0.3,0.4,0.5,1.0].map(s => `<option value="${s}" ${frame.step==s?'selected':''}>${s}</option>`).join('')}
                                    </select>
                                </div>
                                <div style="display:flex; gap:3px; align-items:center;">
                                    <label style="font-size:10px; width:60px;">Режим:</label>
                                    <select class="dyn-mode" data-idx="${idx}" style="width:100%; padding:2px; background:#16161a; color:#fff; border:1px solid #333; font-size:10px;">
                                        <option value="smooth" ${frame.mode==='smooth'?'selected':''}>Плавно</option>
                                        <option value="jump" ${frame.mode==='jump'?'selected':''}>Скачками</option>
                                    </select>
                                </div>
                            </div>
                        </div>
                        <div>
                            <div style="background:#0b0b12; padding:5px; border-radius:4px; margin-bottom:3px;">
                                <div style="font-size:10px; color:#8b5cf6; margin-bottom:3px;">Стимул:</div>
                                <div style="display:flex; gap:3px; margin-bottom:3px; align-items:center;">
                                    <label style="font-size:10px; width:40px;">Нач. D:</label>
                                    <select class="dyn-stim-start" data-idx="${idx}" style="flex:1; padding:2px; background:#16161a; color:#fff; border:1px solid #333; font-size:10px;">${makeOpts(frame.stim?.startD || 0)}</select>
                                </div>
                                <div style="display:flex; gap:3px; margin-bottom:3px; align-items:center;">
                                    <label style="font-size:10px; width:40px;">Кон. D:</label>
                                    <select class="dyn-stim-end" data-idx="${idx}" style="flex:1; padding:2px; background:#16161a; color:#fff; border:1px solid #333; font-size:10px;">${makeEndOpts(frame, frame.stim?.endD || 0)}</select>
                                </div>
                                <div style="display:flex; gap:3px; margin-bottom:3px; align-items:center;">
                                    <label style="font-size:10px; width:40px;">Ярк %:</label>
                                    <input type="number" class="dyn-stim-bright-start" data-idx="${idx}" value="${frame.stim?.startBright || 100}" style="width:40px; padding:2px; background:#16161a; color:#fff; border:1px solid #333;">
                                    <input type="number" class="dyn-stim-bright-end" data-idx="${idx}" value="${frame.stim?.endBright || 100}" style="width:40px; padding:2px; background:#16161a; color:#fff; border:1px solid #333;">
                                </div>
                                <div style="display:flex; gap:3px; margin-bottom:3px; align-items:center;">
                                    <label style="font-size:10px; width:40px;">Масштаб (%):</label>
                                    <input type="number" class="dyn-stim-size-start" data-idx="${idx}" value="${frame.stim?.startSize || 100}" style="width:40px; padding:2px; background:#16161a; color:#fff; border:1px solid #333;">
                                    <input type="number" class="dyn-stim-size-end" data-idx="${idx}" value="${frame.stim?.endSize || 100}" style="width:40px; padding:2px; background:#16161a; color:#fff; border:1px solid #333;">
                                </div>
                            </div>
                            <div style="background:#0b0b12; padding:5px; border-radius:4px;">
                                <div style="font-size:10px; color:#8b5cf6; margin-bottom:3px;">Фон:</div>
                                <div style="display:flex; gap:3px; margin-bottom:3px; align-items:center;">
                                    <label style="font-size:10px; width:40px;">Нач. D:</label>
                                    <select class="dyn-bg-start" data-idx="${idx}" style="flex:1; padding:2px; background:#16161a; color:#fff; border:1px solid #333; font-size:10px;">${makeOpts(frame.bg?.startD || 0)}</select>
                                </div>
                                <div style="display:flex; gap:3px; margin-bottom:3px; align-items:center;">
                                    <label style="font-size:10px; width:40px;">Кон. D:</label>
                                    <select class="dyn-bg-end" data-idx="${idx}" style="flex:1; padding:2px; background:#16161a; color:#fff; border:1px solid #333; font-size:10px;">${makeEndOpts(frame, frame.bg?.endD || 0)}</select>
                                </div>
                                <div style="display:flex; gap:3px; margin-bottom:3px; align-items:center;">
                                    <label style="font-size:10px; width:40px;">Ярк %:</label>
                                    <input type="number" class="dyn-bg-bright-start" data-idx="${idx}" value="${frame.bg?.startBright || 100}" style="width:40px; padding:2px; background:#16161a; color:#fff; border:1px solid #333;">
                                    <input type="number" class="dyn-bg-bright-end" data-idx="${idx}" value="${frame.bg?.endBright || 100}" style="width:40px; padding:2px; background:#16161a; color:#fff; border:1px solid #333;">
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            `;
        });

        html += `
                </div>
                <div style="display:flex; gap:5px; margin-top:10px; align-items:center;">
                    <button id="dyn-calib-stim" style="flex:1; padding:5px; background:#f59e0b; color:#fff; border:none; border-radius:3px; font-size:10px; cursor:pointer;">🎯 Калибр. (Стимул)</button>
                    <button id="dyn-calib-bg" style="flex:1; padding:5px; background:#f59e0b; color:#fff; border:none; border-radius:3px; font-size:10px; cursor:pointer;">🎯 Калибр. (Фон)</button>
                </div>
            </div>
        `;

        container.querySelectorAll('#dyn-stimulus-editor-root').forEach(function(el) { el.remove(); });
        container.insertAdjacentHTML('beforeend', html);

        const $ = (id) => document.getElementById(id);
        // === БЛОКИРОВКА КОНЕЧНЫХ ПОЛЕЙ ПРИ ВЫКЛЮЧЕННОМ ЖС ===
        function updateLock() {
            const dynCb = document.getElementById('dyn-enabled');
            if (!dynCb) return;
            const isActive = dynCb.checked;
            
            // Блокируем: конечные значения, шаг, режим
            const endFields = container.querySelectorAll(
                '.dyn-stim-end, .dyn-bg-end, ' +
                '.dyn-stim-bright-end, .dyn-bg-bright-end, ' +
                '.dyn-step, .dyn-mode'
            );
            endFields.forEach(el => {
                el.disabled = !isActive;
                const parent = el.closest('div');
                if (parent) {
                    parent.style.opacity = isActive ? '1' : '0.5';
                    parent.style.pointerEvents = isActive ? 'auto' : 'none';
                }
            });
            
            // Разблокируем: начальные значения
            const startFields = container.querySelectorAll(
                '.dyn-stim-start, .dyn-bg-start, ' +
                '.dyn-stim-bright-start, .dyn-bg-bright-start'
            );
            startFields.forEach(el => {
                el.disabled = false;
                const parent = el.closest('div');
                if (parent) {
                    parent.style.opacity = '1';
                    parent.style.pointerEvents = 'auto';
                }
            });
        }
        // === КОНЕЦ ФУНКЦИИ ===
        const updateParams = () => {
            const cb = $('dyn-enabled');
            if (cb) dyn.active = cb.checked;
            
            frames.forEach((frame, idx) => {
                if (!frame.lifecycle) frame.lifecycle = {};
                if (!frame.stim) frame.stim = {};
                if (!frame.bg) frame.bg = {};

                let el = document.querySelector(`.dyn-delay1[data-idx="${idx}"]`);
                if (el) frame.lifecycle.delay1 = parseFloat(el.value) || 0;
                
                el = document.querySelector(`.dyn-duration[data-idx="${idx}"]`);
                if (el) frame.lifecycle.duration = parseFloat(el.value) || 5;
                
                el = document.querySelector(`.dyn-response[data-idx="${idx}"]`);
                if (el) frame.lifecycle.responseTime = parseFloat(el.value) || 0;
                
                el = document.querySelector(`.dyn-delay2[data-idx="${idx}"]`);
                if (el) frame.lifecycle.delay2 = parseFloat(el.value) || 0;
                
                el = document.querySelector(`.dyn-repeats[data-idx="${idx}"]`);
                if (el) frame.repeats = parseInt(el.value) || 1;
                
                el = document.querySelector(`.dyn-step[data-idx="${idx}"]`);
                if (el) frame.step = parseFloat(el.value) || 0.1;
                
                el = document.querySelector(`.dyn-mode[data-idx="${idx}"]`);
                if (el) frame.mode = el.value;

                el = document.querySelector(`.dyn-stim-start[data-idx="${idx}"]`);
                if (el) frame.stim.startD = parseFloat(el.value) || 0;
                
                el = document.querySelector(`.dyn-stim-end[data-idx="${idx}"]`);
                if (el) frame.stim.endD = parseFloat(el.value) || 0;
                
                el = document.querySelector(`.dyn-stim-bright-start[data-idx="${idx}"]`);
                if (el) frame.stim.startBright = parseFloat(el.value) || 100;
                
                el = document.querySelector(`.dyn-stim-bright-end[data-idx="${idx}"]`);
                if (el) frame.stim.endBright = parseFloat(el.value) || 100;
                
                el = document.querySelector(`.dyn-stim-size-start[data-idx="${idx}"]`);
                if (el) frame.stim.startSize = parseFloat(el.value) || 100;
                
                el = document.querySelector(`.dyn-stim-size-end[data-idx="${idx}"]`);
                if (el) frame.stim.endSize = parseFloat(el.value) || 100;

                el = document.querySelector(`.dyn-bg-start[data-idx="${idx}"]`);
                if (el) frame.bg.startD = parseFloat(el.value) || 0;
                
                el = document.querySelector(`.dyn-bg-end[data-idx="${idx}"]`);
                if (el) frame.bg.endD = parseFloat(el.value) || 0;
                
                el = document.querySelector(`.dyn-bg-bright-start[data-idx="${idx}"]`);
                if (el) frame.bg.startBright = parseFloat(el.value) || 100;
                
                el = document.querySelector(`.dyn-bg-bright-end[data-idx="${idx}"]`);
                if (el) frame.bg.endBright = parseFloat(el.value) || 100;
            });
        };

        container.querySelectorAll('#dyn-stimulus-editor-root input, #dyn-stimulus-editor-root select').forEach(el => {
            el.addEventListener('input', updateParams);
            el.addEventListener('change', updateParams);
        });

        $('dyn-frames-count')?.addEventListener('change', () => {
            const newCount = parseInt($('dyn-frames-count').value) || 1;
            if (newCount > frames.length) {
                for (let i = frames.length; i < newCount; i++) {
                    frames.push({
                        lifecycle: { delay1: 0, duration: 5, responseTime: 0, delay2: 0 },
                        stim: { startD: 0, endD: 2, startBright: 100, endBright: 100, startSize: 100, endSize: 100 },
                        bg: { startD: 0, endD: 0, startBright: 100, endBright: 100 },
                        repeats: 1, step: 0.1, mode: 'smooth'
                    });
                }
            } else if (newCount < frames.length) {
                frames.splice(newCount);
            }
            dyn.framesCount = newCount;
            render(node, container);
        });

        $('dyn-calib-stim')?.addEventListener('click', () => {
            // Калибровка по слабому: самый тёмный цвет среди шагов D стимула (шкала LCA)
            const frame = frames[0];
            const stepInt = Math.round(parseFloat(frame.step || 0.1) * 10) || 1;
            const start = Math.round((frame.stim?.startD || 0) * 10);
            const end = Math.round((frame.stim?.endD ?? frame.stim?.startD ?? 0) * 10);
            let minL = 100;
            for (let i = start; i <= end; i += stepInt) {
                const c = colorTable[i];
                if (!c) continue;
                const L = rgbToOklch(c.r, c.g, c.b).L;
                if (isFinite(L) && L < minL) minL = L;
            }
            if (minL === 100) minL = 50;
            frames[0].stim.weakCalibL = minL;
            updateParams();
            alert(`Калибровка стимула: L = ${minL.toFixed(1)}% (по шагам D)`);
        });

        $('dyn-calib-bg')?.addEventListener('click', () => {
            // Калибровка по слабому: самый тёмный цвет среди шагов D фона (шкала LCA)
            const frame = frames[0];
            const stepInt = Math.round(parseFloat(frame.step || 0.1) * 10) || 1;
            const start = Math.round((frame.bg?.startD || 0) * 10);
            const end = Math.round((frame.bg?.endD ?? frame.bg?.startD ?? 0) * 10);
            let minL = 100;
            for (let i = start; i <= end; i += stepInt) {
                const c = colorTable[i];
                if (!c) continue;
                const L = rgbToOklch(c.r, c.g, c.b).L;
                if (isFinite(L) && L < minL) minL = L;
            }
            if (minL === 100) minL = 50;
            frames[0].bg.weakCalibL = minL;
            updateParams();
            alert(`Калибровка фона: L = ${minL.toFixed(1)}% (по шагам D)`);
        });
    }

    window.AppStimulusEditor = {
        render,
        rgbToOklch,
        oklchToRgb,
        colorTable
    };

    VLog.log('[app-stimulus-editor] AppStimulusEditor экспортирован (без кнопки)');
})();