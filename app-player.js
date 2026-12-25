// ============================================================
// app-player.js — плеер редактора (admin.html, кнопка ▶)
//
// Версия 11: на PlayerEngine. Клиническая логика (что показать, сколько
// держать и ждать ответ, серия, исход, ветвление графа, остановка) живёт
// в player-engine.js + vissort-stimulus.js. Здесь остался только «хост»:
// оверлей #stim-display, свои кнопки-стрелки #my-response-arrows,
// клавиатура, мерцание/дефокус и кнопка «✕ Выйти в редактор».
// Загружать ПОСЛЕ vissort-core.js, vissort-stimulus.js, player-engine.js.
// ============================================================
(function (global) {
    'use strict';

    // Направления — те же строки, что в vissort-core.js (DIR).
    // \u-escape: чтобы кириллица не «побилась» при пересохранении в другой кодировке.
    const DIR = (global.VissortCore && global.VissortCore.DIR) || {
        up: '\u0432\u0432\u0435\u0440\u0445',
        down: '\u0432\u043d\u0438\u0437',
        left: '\u0432\u043b\u0435\u0432\u043e',
        right: '\u0432\u043f\u0440\u0430\u0432\u043e'
    };
    const ALL_DIRS = [DIR.up, DIR.down, DIR.left, DIR.right];
    const ARROW = {
        [DIR.up]: '\u25B2',
        [DIR.down]: '\u25BC',
        [DIR.left]: '\u25C0',
        [DIR.right]: '\u25B6'
    };
    const KEY_DIR = {
        ArrowUp: DIR.up,
        ArrowDown: DIR.down,
        ArrowLeft: DIR.left,
        ArrowRight: DIR.right
    };

    let active = null; // текущий запуск: { teardown, cleanupUi }

    // Снимает предыдущий запуск (повторное ▶): движок останавливается, а не
    // «доигрывает» сценарий в скрытый оверлей, как это было в v10.
    function stopActive() {
        const a = active;
        if (!a) return;
        active = null;
        a.teardown();
        a.cleanupUi();
    }

    function startPlayer() {
        const nodes = global.AppState?.nodes || [];
        const startNode = nodes.find(n => n.isStart && n.isActive);
        if (!startNode) {
            console.warn('[app-player] Нет стартового узла (isStart = true)');
            return;
        }
        if (!global.PlayerEngine || !global.VissortStimulus) {
            console.error('[app-player] Не загружены player-engine.js / vissort-stimulus.js');
            return;
        }

        stopActive();

        const stimDisplay = document.getElementById('stim-display');
        const stim = document.getElementById('stim');
        const canvas = document.getElementById('canvas');
        // Сырые узлы — нужны только для свойств, которых движок не знает
        // (мерцание, дефокус): приходят по id в событиях движка.
        const rawById = new Map(nodes.map(n => [String(n.id), n]));

        if (canvas) canvas.style.display = 'none';
        if (stimDisplay) {
            stimDisplay.style.display = 'flex';
            stimDisplay.style.position = 'fixed';
            stimDisplay.style.zIndex = '9999';
            stimDisplay.style.width = '100vw';
            stimDisplay.style.height = '100vh';
            stimDisplay.style.top = '0';
            stimDisplay.style.left = '0';
            stimDisplay.style.backgroundColor = '#000';
        }
        if (stim) {
            stim.style.display = 'flex';
            stim.style.alignItems = 'center';
            stim.style.justifyContent = 'center';
            stim.style.width = '100%';
            stim.style.height = '100%';
        }

        // ==================== МЕРЦАНИЕ И ДЕФОКУС ====================
        // Ни того, ни другого движок не знает: это свойства узла, которые
        // накладываются на уже нарисованный стимул.
        let blinkTimer = null;

        function stopBlink() {
            if (blinkTimer != null) {
                clearInterval(blinkTimer);
                blinkTimer = null;
            }
        }

        // Мерцание — как в v10: цвет пути `#stim svg path` переключается A/B каждые
        // blinkIntervalMs (`blinkDuty` и `blinkCount` плеер по-прежнему не использует).
        function startBlink(node) {
            stopBlink();
            if (!stim || !node || !node.blinkEnabled) return;
            const colorA = node.blinkColorA || { r: 255, g: 0, b: 0 };
            const colorB = node.blinkColorB || { r: 0, g: 0, b: 255 };
            let on = true;
            blinkTimer = setInterval(() => {
                on = !on;
                const c = on ? colorA : colorB;
                const path = stim.querySelector('svg path');
                if (path) path.setAttribute('fill', `rgb(${c.r},${c.g},${c.b})`);
            }, node.blinkIntervalMs || 500);
        }

        // Дефокус периферии: dfPeriBlur (%) → blur 0…20 px на весь стимул.
        // В v10 фильтр ставился только в статике и «залипал» на следующем узле —
        // теперь всегда соответствует текущему.
        function applyBlur(node) {
            if (!stim) return;
            const px = node && node.dfEnabled && node.dfPeriBlur > 0 ? (node.dfPeriBlur / 100) * 20 : 0;
            stim.style.filter = px > 0 ? `blur(${px}px)` : 'none';
        }

        // ==================== ХОСТ ДВИЖКА ====================
        function renderVisual(visual) {
            if (stim) stim.innerHTML = visual.html;
            if (stimDisplay) stimDisplay.style.backgroundColor = `rgb(${visual.bg.r},${visual.bg.g},${visual.bg.b})`;
        }

        function hideStimulus() {
            stopBlink();
            if (stim) stim.innerHTML = '';
        }

        function onEvent(type, payload) {
            if (type === 'stimulus') {
                const node = rawById.get(String(payload.nodeId)) || null;
                applyBlur(node);
                if (payload.dynamic) {
                    stopBlink();
                    console.log('[app-player] Запуск узла:', payload.nodeId, '| ЖС, кадр', (payload.frameIndex || 0) + 1, '| направление:', payload.direction);
                } else {
                    startBlink(node);
                    console.log('[app-player] Запуск узла:', payload.nodeId, '| направление:', payload.direction);
                }
                return;
            }
            if (type === 'step-finished') {
                if (payload.answer != null) {
                    console.log(`[app-player] Ответ: ${payload.answer}, правильный: ${payload.direction}, верно: ${payload.isCorrect}`);
                } else {
                    console.log(`[app-player] Таймаут: ${payload.nodeId} (шаг ${payload.seriesStep + 1})`);
                }
                return;
            }
            if (type === 'series-finished') {
                console.log(`[app-player] Серия завершена: ${payload.nodeId}, исход: ${payload.outcome}`);
                return;
            }
            if (type === 'session-finished') {
                document.removeEventListener('keydown', onKeyDown);
                console.log(payload.reason === 'end-of-graph'
                    ? '[app-player] Граф завершён'
                    : `[app-player] Сценарий завершён: ${payload.reason}`);
                return;
            }
            if (type === 'stopped') {
                console.log('[app-player] Плеер остановлен');
            }
        }

        // v10 ждал ответ ровно `duration` секунд и поле `response` не читал
        // (у узлов редактора оно в миллисекундах, по умолчанию 1000). Движок
        // складывает «Показ + Ожидание ответа», поэтому здесь `response` обнуляем —
        // поведение ▶ остаётся прежним. ЖС это не касается: там тайминги кадра
        // свои (frame.lifecycle, секунды) и движок берёт их сам.
        const programNodes = nodes.map(n => (n.response != null ? Object.assign({}, n, { response: 0 }) : n));

        const host = {
            now: () => (global.performance ? global.performance.now() : Date.now()),
            schedule: (fn, ms) => setTimeout(fn, ms),
            cancel: (id) => clearTimeout(id),
            raf: (fn) => requestAnimationFrame(fn),
            cancelRaf: (id) => cancelAnimationFrame(id),
            random: Math.random,
            // Острота/дистанция/PPI берутся из узла (как в v10): host.metrics не задаём.
            acuityToSizePx: (acuity, distance, ppi) => global.VissortCore.acuityToSizePx(acuity, distance, ppi),
            render: renderVisual,
            hide: hideStimulus,
            onEvent: onEvent
        };

        const engine = global.PlayerEngine.create({
            program: {
                nodes: programNodes,
                connections: global.AppState?.connections || [],
                startId: startNode.id
            },
            host
        });

        // ==================== ВВОД: СТРЕЛКИ И КЛАВИАТУРА ====================
        let myArrows = document.getElementById('my-response-arrows');
        if (myArrows) myArrows.remove();

        myArrows = document.createElement('div');
        myArrows.id = 'my-response-arrows';
        myArrows.style.cssText = `
            position: fixed; bottom: 30px; left: 50%; transform: translateX(-50%);
            display: flex; gap: 10px; z-index: 10005;
        `;

        ALL_DIRS.forEach(dir => {
            const btn = document.createElement('button');
            btn.textContent = ARROW[dir];
            btn.dataset.dir = dir;
            btn.style.cssText = `
                width: 64px; height: 64px; border-radius: 12px;
                background: #1e1e28; border: 1px solid #3f3f46;
                color: #fff; font-size: 28px; cursor: pointer;
                pointer-events: auto; z-index: 10006;
            `;
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                e.preventDefault();
                console.log('[my-arrow] Клик:', dir);
                engine.answer(dir);
            });
            myArrows.appendChild(btn);
        });
        document.body.appendChild(myArrows);

        // Один слушатель на запуск (в v10 он добавлялся на каждый шаг и снимался
        // только по таймауту — после ответа оставался висеть).
        function onKeyDown(e) {
            const dir = KEY_DIR[e.key];
            if (dir) engine.answer(dir);
        }
        document.addEventListener('keydown', onKeyDown);

        // ==================== ВЫХОД В РЕДАКТОР ====================
        function teardown() {
            stopBlink();
            document.removeEventListener('keydown', onKeyDown);
            if (stim) stim.style.filter = 'none';
            engine.stop(); // снимает таймеры и кадр ЖС, скрывает стимул
        }

        function cleanupUi() {
            if (stimDisplay) stimDisplay.style.display = 'none';
            if (canvas) canvas.style.display = 'block';
            if (myArrows) myArrows.style.display = 'none';
            exitBtn.remove();
            const btnPlay = document.getElementById('btn-player');
            if (btnPlay) btnPlay.disabled = false;
        }

        const oldExit = document.getElementById('btn-exit-player');
        if (oldExit) oldExit.remove();

        const exitBtn = document.createElement('button');
        exitBtn.id = 'btn-exit-player';
        exitBtn.textContent = '\u2715 Выйти в редактор';
        exitBtn.style.cssText = `
            position: fixed; top: 20px; right: 20px; z-index: 10001;
            background: #dc2626; color: white; border: 2px solid white;
            border-radius: 6px; padding: 10px 20px; font-size: 16px;
            font-weight: bold; cursor: pointer; box-shadow: 0 4px 10px rgba(0,0,0,0.5);
            font-family: 'Segoe UI', sans-serif;
        `;
        exitBtn.addEventListener('click', () => {
            stopActive();
            console.log('[app-player] Выход в редактор');
        });
        document.body.appendChild(exitBtn);

        active = { teardown, cleanupUi };
        engine.start();
    }

    global.AppPlayer = { startPlayer };
    console.log('[AppPlayer] loaded (v11 — хост над PlayerEngine)');
})(window);
