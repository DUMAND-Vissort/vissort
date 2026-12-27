// ============================================================
// app-player.js — плеер редактора (admin.html, кнопка ▶)
//
// Версия 12: на PlayerEngine + кнопки плеера. Клиническая логика (что
// показать, сколько держать и ждать ответ, серия, исход, ветвление графа,
// остановка) живёт в player-engine.js + vissort-stimulus.js. Здесь остался
// только «хост»: оверлей #stim-display, свои кнопки-стрелки
// #my-response-arrows, клавиатура, мерцание/дефокус, кнопка «✕ Выйти в
// редактор» и управление запуском — кнопки оверлея ⏸/⏹ (#btn-pause-player /
// #btn-stop-player) + модалка #pause-modal (пауза по морганию).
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

    // Текущий запуск: { engine, teardown, cleanupUi, pause, resume, isPaused }.
    let active = null;

    // ==================== КНОПКИ ПЛЕЕРА И ФЛАГИ ====================
    // ⏸/⏹ живут на оверлее плеера (#btn-pause-player / #btn-stop-player):
    // оверлей занимает весь экран и перекрывает шапку, поэтому кнопки шапки
    // (#btn-player-pause / #btn-player-stop) из ▶ недоступны — как и в v11.
    // Флаги AppState.playerRunning / isPaused держим в актуальном состоянии:
    // по ним работает пауза по морганию (app-blink-camera.js → pauseTraining()).
    function setRunningUi(running, paused) {
        const st = global.AppState;
        if (st) {
            st.playerRunning = !!running;
            st.isPaused = !!paused;
        }
        const btnPlay = document.getElementById('btn-player');
        if (btnPlay) btnPlay.disabled = !!running;
        const btnPause = document.getElementById('btn-pause-player');
        if (btnPause) {
            btnPause.textContent = paused ? '\u25B6 Продолжить' : '\u23F8 Пауза';
            btnPause.title = paused ? 'Продолжить' : 'Пауза';
        }
    }

    // `.modal` в admin.html имеет z-index 1500 — ниже оверлея плеера (9999),
    // поэтому на время паузы поднимаем модалку над оверлеем.
    function showPauseModal() {
        const m = document.getElementById('pause-modal');
        if (!m) return;
        m.style.zIndex = '10003';
        m.style.display = 'flex';
    }
    function hidePauseModal() {
        const m = document.getElementById('pause-modal');
        if (!m) return;
        m.style.display = 'none';
        m.style.zIndex = '';
    }

    // Снимает предыдущий запуск (повторное ▶): движок останавливается, а не
    // «доигрывает» сценарий в скрытый оверлей, как это было в v10.
    function stopActive() {
        const a = active;
        if (!a) return;
        active = null;
        a.teardown();
        a.cleanupUi();
    }

    // ==================== УПРАВЛЕНИЕ ЗАПУСКОМ (⏸ / ⏹ / пауза) ====================
    function stop() {
        hidePauseModal();
        stopActive();
    }
    function togglePause() {
        if (!active) return false;
        return active.isPaused() ? active.resume() : active.pause();
    }
    // Пауза по морганию (app-blink-camera.js → pauseTraining()): движок стоит,
    // поверх — модалка «Пауза» с «Продолжить» / «Выход».
    function pauseTraining() {
        if (!active) return false;
        if (!active.pause()) return false;
        showPauseModal();
        return true;
    }
    function resumeTraining() {
        if (!active) return false;
        hidePauseModal();
        if (!active.isPaused()) return false;
        return active.resume();
    }

    // Длительности «старых» анимаций узла (цвет/фон/круги) — окно показа не может
    // быть короче них (как в v10). Без node.duration: у узла с блоком ЖС «Показ»
    // задаёт инспектор, а не поле узла (1000 мс по умолчанию).
    function animationWindowMs(node) {
        let ms = 0;
        if (node.singleStimDynamicEnabled) ms = Math.max(ms, node.singleStimDuration || 0);
        if (node.singleBgDynamicEnabled) ms = Math.max(ms, node.singleBgDuration || 0);
        if (node.singleCircleEnabled) {
            const inner = node.circleInnerEnabled !== false ? node.circleInnerDuration || 0 : 0;
            const outer = node.circleOuterEnabled !== false ? node.circleOuterDuration || 0 : 0;
            ms = Math.max(ms, inner, outer);
        }
        return ms;
    }

    // Окно показа статического узла (мс): «Время показа» не короче анимаций узла —
    // ровно как в v10 (`sd = node.duration || 1000`, затем максимум с длительностями
    // цветовой/фоновой/круговой анимаций). Узел с блоком ЖС идёт через
    // frameTimingMs: там «Показ» задаёт инспектор.
    function showWindowMs(node) {
        return Math.max(node.duration || 1000, animationWindowMs(node));
    }

    // Тайминги шага из кадра ЖС (frame.lifecycle, СЕКУНДЫ → мс) — «Тайминги кадра (с)»
    // инспектора: единственный UI таймингов узла. Работают при ЛЮБОЙ галочке
    // «Динамика»: с ней «Показ» — длительность перехода старт → конец, без неё —
    // длительность статичного показа стартового вида; «Задержка 1/2» — паузы до и
    // после шага, «Ожидание ответа» — окно ответа после показа. Раньше статический
    // путь брал node.duration/delay1/delay2 (1000/1000/1000 мс) и стимул мигал
    // 1 Гц независимо от полей инспектора, а «Задержка 2» кадра не читалась вовсе
    // (пауза после кадра бралась из узла — 1 с вместо заданных секунд).
    // Секунды читаем так же, как vissort-stimulus.frameTiming: 0/пусто → 10 с.
    // Кадр-источник — тот, что правит инспектор (frames[0]); если у него нет
    // lifecycle (старые данные), берём первый кадр с lifecycle: узел не должен
    // играть по мс-полям узла только из-за галочки «Динамика».
    // Картинку берёт движок из того же frames[0] (player-engine: viewFrame /
    // paintStatic), поэтому тайминги и вид при вкл и выкл «Динамике» одни и те же.
    function frameTimingMs(node) {
        const dyn = node && node.params && node.params.stimulusDynamic;
        const frames = dyn && Array.isArray(dyn.frames) ? dyn.frames : [];
        const frame =
            (frames[0] && frames[0].lifecycle ? frames[0] : frames.find((f) => f && f.lifecycle)) || null;
        const lc = frame && frame.lifecycle;
        if (!lc) return null;
        const secs = (v, def) => {
            const n = parseFloat(v);
            return Math.max(0, Number.isFinite(n) ? n : def);
        };
        return {
            delay1Ms: secs(lc.delay1, 0) * 1000,
            durationMs: Math.max((lc.duration ? lc.duration : 10) * 1000, animationWindowMs(node)),
            responseMs: secs(lc.responseTime, 0) * 1000,
            delay2Ms: secs(lc.delay2, 0) * 1000
        };
    }

    function startPlayer() {
        const nodes = global.AppState?.nodes || [];
        const startNode = nodes.find((n) => n.isStart && n.isActive);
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
        const rawById = new Map(nodes.map((n) => [String(n.id), n]));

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
        let lastStimulus = null; // последний показанный стимул (для возврата с паузы)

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

        // Дефокус периферии. Цифровой дефокус рисуется кадром (buildDefocusFrame в
        // renderVisual): периферийное размытие у него своё (radial-gradient по
        // dfPeriBlur), поэтому CSS-blur поверх кадра не ставим — он остаётся только
        // для узла с dfEnabled, у которого кадр не построился (нулевая область).
        let dfFrameShown = false;
        function applyBlur(node) {
            if (!stim) return;
            if (dfFrameShown) {
                stim.style.filter = 'none';
                return;
            }
            const px = node && node.dfEnabled && node.dfPeriBlur > 0 ? (node.dfPeriBlur / 100) * 20 : 0;
            stim.style.filter = px > 0 ? `blur(${px}px)` : 'none';
        }

        // ==================== ХОСТ ДВИЖКА ====================
        // Картинку (html + фон) отдаёт движок. Свойства узла, которых движок не
        // знает, накладываются на неё здесь же — теми же функциями, что у плеера
        // пациента (app-utils.js): «Цифровой дефокус» (кадр с центральным кругом и
        // своей периферией), «Сетка положения» (стимул в клетке, по желанию — с
        // линиями) и «Случайное положение стимула». Работают при вкл и выкл
        // «Динамике»: ЖС-кадр перерисовывается на каждом тике, поэтому украшения
        // применяются к каждой отрисовке, а клетка сетки / случайное смещение
        // выбираются один раз на шаг (stepDecor) — кадр не дрожит.
        // «Сетка положения» и «Случайное положение стимула» вместе: клетку выбирает
        // сетка, случайность разбрасывает стимул внутри этой клетки (стимул не
        // выходит за её границы) — AppUtils.randomCellOffset.
        let stepDecor = { key: null, cell: null, offset: null, gridOffset: null };

        function resetStepDecor() {
            stepDecor = { key: null, cell: null, offset: null, gridOffset: null };
        }

        // Ключ шага: узел + номер шага серии + направление. Новый шаг — новое
        // положение стимула; тики одного шага ключ не меняют.
        function stepDecorKey() {
            const s = engine.getState();
            return `${s.nodeId}:${s.seriesStep}:${s.direction}`;
        }

        function applyStimPosition(node, size) {
            const utils = global.AppUtils;
            if (!utils || !stimDisplay) return;
            const key = stepDecorKey();
            if (stepDecor.key !== key) {
                resetStepDecor();
                stepDecor.key = key;
                if (node.singleGridEnabled) {
                    stepDecor.cell = utils.pickSingleGridCell(
                        node.singleGridX || 1,
                        node.singleGridY || 1,
                        node.singleGridRandomCell !== false,
                        node.singleGridAvoidRepeat !== false,
                        node.singleGridFixedRow || 0,
                        node.singleGridFixedCol || 0,
                        node.singleGridCells || []
                    );
                    // «Избегать повтора» pickSingleGridCell смотрит в window.currentSingleCell
                    global.currentSingleCell = stepDecor.cell;
                    // Сетка и «Случайное положение стимула» работают вместе: клетку
                    // выбирает сетка, случайность разбрасывает стимул внутри этой
                    // клетки (не выходя за её границы) — см. AppUtils.randomCellOffset.
                    stepDecor.gridOffset =
                        node.singleRandomPos === true && utils.randomCellOffset
                            ? utils.randomCellOffset(size, node.singleGridX || 1, node.singleGridY || 1)
                            : null;
                } else if (node.singleRandomPos) {
                    // Смещение считает та же функция, что у плеера пациента: зовём её
                    // один раз и запоминаем transform — на тиках ЖС он тот же.
                    utils.applyRandomStimulusPosition(size);
                    const svg = stimDisplay.querySelector('svg');
                    stepDecor.offset = svg ? svg.style.transform : '';
                }
            }
            if (node.singleGridEnabled && stepDecor.cell) {
                utils.applySingleGridPosition(
                    size,
                    node.singleGridX || 1,
                    node.singleGridY || 1,
                    stepDecor.cell.row,
                    stepDecor.cell.col,
                    node.singleGridShowLines === true,
                    stepDecor.gridOffset
                );
            } else if (node.singleRandomPos && stepDecor.offset) {
                const svg = stimDisplay.querySelector('svg');
                if (svg) svg.style.transform = stepDecor.offset;
            }
        }

        function renderVisual(visual) {
            const st = engine.getState();
            const node = rawById.get(String(st.nodeId)) || null;
            const utils = global.AppUtils;
            const frame =
                node && node.dfEnabled && utils && utils.buildDefocusFrame
                    ? utils.buildDefocusFrame(node, visual.size, visual.html, st.direction)
                    : null;
            // Фон кадра дефокуса — периферийный цвет узла (как в v10); без кадра — фон стимула.
            const bg = frame ? node.dfPeriBg || { r: 0, g: 71, b: 171 } : visual.bg;
            dfFrameShown = !!frame;
            if (stim) {
                if (frame) {
                    stim.innerHTML = '';
                    stim.appendChild(frame.html);
                    stim.style.filter = 'none';
                } else {
                    stim.innerHTML = visual.html;
                }
            }
            if (stimDisplay) stimDisplay.style.backgroundColor = `rgb(${bg.r},${bg.g},${bg.b})`;
            if (node) applyStimPosition(node, visual.size);
        }

        function hideStimulus() {
            stopBlink();
            if (global.AppUtils && global.AppUtils.removeSingleGridLines) {
                global.AppUtils.removeSingleGridLines();
            }
            // Клетка/смещение шага не сбрасываются: после паузы стимул вернётся
            // туда же, куда его выбрал шаг (новый шаг меняет ключ stepDecorKey).
            dfFrameShown = false;
            if (stim) stim.innerHTML = '';
        }

        function onEvent(type, payload) {
            if (type === 'stimulus') {
                lastStimulus = payload;
                decorate(payload);
                if (payload.dynamic) {
                    console.log(
                        '[app-player] Запуск узла:',
                        payload.nodeId,
                        '| ЖС, кадр',
                        (payload.frameIndex || 0) + 1,
                        '| направление:',
                        payload.direction
                    );
                } else {
                    console.log(
                        '[app-player] Запуск узла:',
                        payload.nodeId,
                        '| направление:',
                        payload.direction
                    );
                }
                return;
            }
            if (type === 'step-finished') {
                if (payload.answer != null) {
                    console.log(
                        `[app-player] Ответ: ${payload.answer}, правильный: ${payload.direction}, верно: ${payload.isCorrect}`
                    );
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
                // Пауза после конца сценария уже ничего не остановит — кнопку гасим.
                const btnPause = document.getElementById('btn-pause-player');
                if (btnPause) btnPause.disabled = true;
                console.log(
                    payload.reason === 'end-of-graph'
                        ? '[app-player] Граф завершён'
                        : `[app-player] Сценарий завершён: ${payload.reason}`
                );
                return;
            }
            if (type === 'stopped') {
                console.log('[app-player] Плеер остановлен');
            }
        }

        // ==================== ПАУЗА / ПРОДОЛЖЕНИЕ ЗАПУСКА ====================
        // Хост прячет стимул на паузе (как в плеере пациента), а движок сам
        // перерисовывает текущий вид на resume() — см. player-engine.js.
        function pauseRun() {
            if (!engine.pause()) return false;
            hideStimulus();
            setRunningUi(true, true);
            return true;
        }
        function resumeRun() {
            if (!engine.resume()) return false;
            // Мерцание/дефокус — поверх стимула, а он есть только в «Показе»:
            // в «Задержке 1» и «Ожидании ответа» экран пустой, украшать нечего.
            const timing = engine.getState().timing;
            if (lastStimulus && timing && timing.slot === 'show') decorate(lastStimulus);
            setRunningUi(true, false);
            return true;
        }
        function isPausedRun() {
            return engine.getState().phase === 'paused';
        }

        // Мерцание и дефокус — по данным последнего показанного стимула.
        function decorate(payload) {
            const node = rawById.get(String(payload.nodeId)) || null;
            applyBlur(node);
            if (payload.dynamic) stopBlink();
            else startBlink(node);
        }

        // Тайминги шага. У узла «Стимул» их задаёт только кадр ЖС (frame.lifecycle,
        // секунды) — см. frameTimingMs; берём их и при выключенной «Динамике»,
        // иначе статический узел играл по node.duration/delay1/delay2
        // (1000/1000/1000 мс → мигал 1 Гц мимо полей инспектора). Слоты шага движок
        // играет сам: «Задержка 1» (пустой экран) → «Показ» (стимул на экране) →
        // «Ожидание ответа» (стимул скрыт, ответы идут) — см. player-engine.js.
        // У остальных узлов (нет блока ЖС: сравнение, чтение, логика) — старые
        // мс-поля узла, как в v10: «Показ» не короче анимаций, «Ожидание ответа» 0.
        const programNodes = nodes.map((n) =>
            Object.assign(
                {},
                n,
                // «Серий всего» инспектора: движок играет все серии узла подряд —
                // как плеер пациента (seriesCount → seriesTotal). Иначе ▶ играл бы
                // одну серию, а поле «Серий всего» ни на что не влияло.
                { seriesTotal: Math.max(1, parseInt(n.seriesCount, 10) || 1) },
                frameTimingMs(n) || {
                    durationMs: showWindowMs(n),
                    responseMs: 0,
                    delay1Ms: n.delay1 > 0 ? n.delay1 : 0,
                    delay2Ms: n.delay2 > 0 ? n.delay2 : 1000
                }
            )
        );

        // Окно таймингов (#my-player-info) берёт полные длительности слотов из тех же
        // мс-полей узла, по которым его играет движок (programNodes выше), а «что идёт
        // сейчас + остаток» — из самого движка (getState().timing).
        const timingById = new Map(
            programNodes.map((n) => [
                String(n.id),
                {
                    delay1: n.delay1Ms || 0,
                    show: n.durationMs || 0,
                    response: n.responseMs || 0,
                    delay2: n.delay2Ms || 0
                }
            ])
        );

        const host = {
            now: () => (global.performance ? global.performance.now() : Date.now()),
            schedule: (fn, ms) => setTimeout(fn, ms),
            cancel: (id) => clearTimeout(id),
            raf: (fn) => requestAnimationFrame(fn),
            cancelRaf: (id) => cancelAnimationFrame(id),
            random: Math.random,
            // Острота/дистанция/PPI берутся из узла (как в v10): host.metrics не задаём.
            acuityToSizePx: (acuity, distance, ppi) =>
                global.VissortCore.acuityToSizePx(acuity, distance, ppi),
            // Тайминги шага ЖС — из тех же мс-полей узла (frameTimingMs), что и у
            // статики: «Задержка 1 / Показ / Ожидание ответа» не зависят от галочки
            // «Динамика», даже если кадров несколько или у кадра свой lifecycle.
            frameTimingFromNode: true,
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

        ALL_DIRS.forEach((dir) => {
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

        // ==================== ОКНО ТАЙМИНГОВ ====================
        // «Задержка 1 / Показ / Ожидание ответа / Задержка 2» в реальном времени:
        // активный слот подсвечен и показывает остаток, как он идёт по таймеру.
        // Источник — движок (getState().timing), поэтому окно показывает ровно то,
        // что играется: статика, ЖС, пауза (замирает), «Задержка 2» между шагами.
        const TIMING_ROWS = [
            ['delay1', 'Задержка 1'],
            ['show', 'Показ'],
            ['response', 'Ожидание ответа'],
            ['delay2', 'Задержка 2']
        ];
        const secs = (ms) => `${(Math.max(0, ms) / 1000).toFixed(1)} с`;

        const oldInfo = document.getElementById('my-player-info');
        if (oldInfo) oldInfo.remove();

        const infoBox = document.createElement('div');
        infoBox.id = 'my-player-info';
        infoBox.style.cssText = `
            position: fixed; top: 20px; left: 20px; z-index: 10005;
            min-width: 250px; padding: 8px 12px; border-radius: 8px;
            background: rgba(0, 0, 0, 0.75); border: 1px solid #3f3f46;
            color: #e5e7eb; font: 12px/1.6 Consolas, 'Courier New', monospace;
            pointer-events: none; white-space: nowrap;
        `;
        document.body.appendChild(infoBox);

        function renderInfo() {
            const st = engine.getState();
            const totals = timingById.get(String(st.nodeId)) || null;
            const timing = st.timing || null;
            // Номер шага — из движка: он меняется в начале «Задержки 1», поэтому
            // в «Задержке 2» окно ещё показывает сыгранный шаг, а не следующий.
            const stepNo =
                st.stepNumber ||
                (st.seriesSize ? Math.min(st.seriesStep + 1, st.seriesSize) : st.seriesStep + 1);
            const head = `Шаг ${stepNo}/${st.seriesSize || '—'}` + (st.phase === 'paused' ? ' · ПАУЗА' : '');
            let html = `<div style="color:#9ca3af;margin-bottom:4px;">${head}</div>`;
            TIMING_ROWS.forEach(([key, label]) => {
                const total = totals ? totals[key] : 0;
                const on = !!timing && timing.slot === key;
                const color = on ? '#fde047' : '#94a3b8';
                const rest = on ? ` → ${secs(timing.remainingMs)}` : '';
                html +=
                    `<div style="color:${color};${on ? 'font-weight:bold;' : ''}">` +
                    `${on ? '▶ ' : '&nbsp;&nbsp;'}${label}: ${total > 0 ? secs(total) : '—'}${rest}</div>`;
            });
            infoBox.innerHTML = html;
        }

        // ==================== ОКНО СЧЁТЧИКА СЕРИЙ ====================
        // «Серия N/M» узла и раскладка серии: ✓ верные ответы, ✗ ошибки, — без
        // ответа (таймаут), · ещё не сыграно; ниже — порог зачёта («Критерий
        // правильности» инспектора) и счёт «Правильных: k из N ✓». Источник —
        // движок (getState()), поэтому окно идёт вровень с игрой: номер серии и
        // сброс её счётчиков — в начале первого шага серии, а всю «Задержку 2»
        // после её последнего шага окно ещё показывает итог сыгранной серии.
        const oldSeries = document.getElementById('my-series-info');
        if (oldSeries) oldSeries.remove();

        const seriesBox = document.createElement('div');
        seriesBox.id = 'my-series-info';
        seriesBox.style.cssText = `
            position: fixed; top: 145px; left: 20px; z-index: 10005;
            min-width: 250px; padding: 8px 12px; border-radius: 8px;
            background: rgba(0, 0, 0, 0.75); border: 1px solid #3f3f46;
            color: #e5e7eb; font: 12px/1.6 Consolas, 'Courier New', monospace;
            pointer-events: none; white-space: nowrap;
        `;
        document.body.appendChild(seriesBox);

        // Значки раскладки серии: что уже сыграно и как.
        const SERIES_MARK = {
            correct: '\u2713',
            wrong: '\u2717',
            noAnswer: '\u2014',
            pending: '\u00B7'
        };
        const SERIES_COLOR = {
            correct: '#4ade80',
            wrong: '#f87171',
            noAnswer: '#94a3b8',
            pending: '#475569'
        };

        function renderSeries() {
            const st = engine.getState();
            if (!st.nodeId || !st.seriesSize) {
                seriesBox.innerHTML = '';
                return;
            }
            const size = st.seriesSize;
            const total = st.seriesTotal || 1;
            const no = st.seriesNumber || st.seriesIndex + 1;
            const threshold = st.seriesThreshold != null ? st.seriesThreshold : null;
            const correct = st.seriesCorrect || 0;
            const timeouts = st.seriesTimeout || 0;
            const noAnswer = timeouts + (st.seriesNoAnswer || 0);
            // Ошибки — из своего счётчика движка: seriesStep в finishSeries
            // обнуляется под следующую серию, и по нему итог серии не вывести.
            const wrong = st.seriesWrong || 0;
            // Раскладка: сначала верные, потом ошибки, потом «без ответа», остальное —
            // ещё не сыгранные шаги серии (значков ровно seriesSize).
            const marks = [];
            const push = (kind, n) => {
                for (let i = 0; i < n && marks.length < size; i++)
                    marks.push(`<span style="color:${SERIES_COLOR[kind]};">${SERIES_MARK[kind]}</span>`);
            };
            push('correct', correct);
            push('wrong', wrong);
            push('noAnswer', noAnswer);
            push('pending', size);
            const ok = threshold != null && correct >= threshold;
            const head =
                `Серия ${no}/${total}` +
                (threshold != null ? ` · критерий ${threshold}` : '') +
                (st.phase === 'paused' ? ' · ПАУЗА' : '');
            const verdict = threshold != null ? ` из ${threshold}${ok ? ' \u2713' : ''}` : '';
            let html = `<div style="color:#9ca3af;margin-bottom:4px;">${head}</div>`;
            html += `<div style="letter-spacing:2px;margin-bottom:2px;">${marks.join(' ')}</div>`;
            html += `<div style="color:${ok ? '#4ade80' : '#e5e7eb'};">Правильных: ${correct}${verdict}</div>`;
            html += `<div style="color:#94a3b8;">Ошибок: ${wrong} · без ответа: ${noAnswer}</div>`;
            seriesBox.innerHTML = html;
        }

        const infoTimer = setInterval(() => {
            renderInfo();
            renderSeries();
        }, 50);
        renderInfo();
        renderSeries();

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
            lastStimulus = null;
            document.removeEventListener('keydown', onKeyDown);
            if (stim) stim.style.filter = 'none';
            engine.stop(); // снимает таймеры и кадр ЖС, скрывает стимул
        }

        function cleanupUi() {
            hidePauseModal();
            clearInterval(infoTimer);
            infoBox.remove();
            seriesBox.remove();
            if (stimDisplay) stimDisplay.style.display = 'none';
            if (canvas) canvas.style.display = 'block';
            if (myArrows) myArrows.style.display = 'none';
            exitBtn.remove();
            controls.remove();
            setRunningUi(false, false);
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

        // ==================== КНОПКИ ОВЕРЛЕЯ: ⏸ / ⏹ ====================
        // Оверлей занимает весь экран, поэтому управление — рядом с «Выйти».
        const oldControls = document.getElementById('my-player-controls');
        if (oldControls) oldControls.remove();

        const controls = document.createElement('div');
        controls.id = 'my-player-controls';
        controls.style.cssText = `
            position: fixed; top: 20px; right: 230px; z-index: 10002;
            display: flex; gap: 10px;
        `;

        function controlBtn(id, text, title, onClick) {
            const b = document.createElement('button');
            b.id = id;
            b.textContent = text;
            b.title = title;
            b.style.cssText = `
                background: #1e1e28; color: white; border: 2px solid #3f3f46;
                border-radius: 6px; padding: 10px 18px; font-size: 15px;
                font-weight: bold; cursor: pointer; box-shadow: 0 4px 10px rgba(0,0,0,0.5);
                font-family: 'Segoe UI', sans-serif;
            `;
            b.addEventListener('click', (e) => {
                e.stopPropagation();
                e.preventDefault();
                onClick();
            });
            return b;
        }

        controls.appendChild(
            controlBtn('btn-pause-player', '\u23F8 Пауза', 'Пауза', () => {
                togglePause();
                console.log('[app-player] Пауза/продолжение:', isPausedRun() ? 'пауза' : 'продолжение');
            })
        );
        controls.appendChild(
            controlBtn('btn-stop-player', '\u23F9 Стоп', 'Стоп', () => {
                stop();
                console.log('[app-player] Стоп');
            })
        );
        document.body.appendChild(controls);

        active = { engine, teardown, cleanupUi, pause: pauseRun, resume: resumeRun, isPaused: isPausedRun };
        setRunningUi(true, false);
        engine.start();
    }

    global.AppPlayer = {
        startPlayer,
        stop,
        togglePause,
        pauseTraining,
        resumeTraining,
        isRunning: () => !!active,
        isPaused: () => !!active && active.isPaused(),
        getState: () => (active ? active.engine.getState() : null)
    };
    console.log('[AppPlayer] loaded (v12 — хост над PlayerEngine + ⏸/⏹)');
})(window);
