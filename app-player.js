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

        // ==================== РАБОЧЕЕ ПОЛЕ ====================
        // Режимы «Определение» (узел «Стимул») и «Сравнение»: квадрат со стороной
        // «высота зоны стимула минус блок ответов» (стрелки направления или «Да / Нет»).
        // Ядро (VissortCore.updateFieldBorder) и рисует рамку, и переносит в квадрат
        // рабочий элемент #stim — стимул, сетка, клетки и периферия считаются уже от
        // поля (AppUtils читает clientWidth/clientHeight #stim). Включает узел
        // (`showFieldBorder`).
        function syncFieldBorder(node) {
            const VC = global.VissortCore || {};
            if (!VC.updateFieldBorder || !stimDisplay) return;
            // У «Сравнения» стрелки направлений скрыты, блок ответов — «Да / Нет».
            const block = CMP.node ? cmpAnswers || myArrows : myArrows;
            VC.updateFieldBorder(stimDisplay, block, !!node && node.showFieldBorder !== false, stim);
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
            // Рабочее поле — до раскладки стимула: сдвиг сетки/случайность считаются
            // от квадрата поля, а не от зоны целиком.
            if (node) syncFieldBorder(node);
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
            if (type === 'node-started') {
                // Текущий узел и стартовая острота — как в плеере пациента
                // (player-graph: node-started): по ним считаются размер стимула
                // (host.metrics) и авто-пересчёт при смене дистанции
                // (app-blink-camera.recalcSizesForNewDistance).
                const n = rawById.get(String(payload.nodeId)) || null;
                global.currentPlayingNodeId = payload.nodeId;
                global.nodeAcuityCurrent = Math.max(0.1, Math.min(1.0, (n && n.stimAcuity) || 1.0));
                return;
            }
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
            if (type === 'special-node') {
                // Особый узел играет хост: сравнение — раундами (CMP выше),
                // чтение — текстом книги в #reading-viewport (READ).
                const sn = rawById.get(String(payload.nodeId)) || null;
                if (sn && sn.nodeType === 'COMPARE') cmpStart(sn);
                else if (sn && sn.nodeType === 'READING') readStart(sn);
                else if (engine) engine.specialDone(null);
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
                // Адаптивная острота зрения узла — та же арифметика, что в плеере
                // пациента (player-graph: series-finished): успешная серия поднимает V
                // к «V цель», неуспешная опускает к «V старт» на «Шаг V». От V зависит
                // размер стимула (host.metrics → acuity).
                const n = rawById.get(String(payload.nodeId)) || null;
                if (n && n.adaptiveAcuity !== false) {
                    const cur = Number(global.nodeAcuityCurrent) || n.stimAcuity || 1.0;
                    const step = n.acuityStep || 0.1;
                    if (payload.ok === true) {
                        const eA = n.endAcuity != null ? n.endAcuity : n.stimAcuity || 1.0;
                        if (cur < eA)
                            global.nodeAcuityCurrent = Math.min(eA, Math.round((cur + step) * 10) / 10);
                    } else {
                        const sA = n.stimAcuity || 1.0;
                        if (cur > sA)
                            global.nodeAcuityCurrent = Math.max(sA, Math.round((cur - step) * 10) / 10);
                    }
                }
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
            // Раунды сравнения ведёт хост: его таймеры снимаем, ответ на паузе не
            // принимаем (как в плеере пациента — player-graph.pause).
            clearCmpTimers();
            CMP.responsePhaseActive = false;
            cmpShowAnswerButtons(false);
            // Чтение ведёт хост: таймер показа снимаем, текст прячем (после
            // «Продолжить» узел играется заново — как в player-graph.resume).
            clearReadTimers();
            if (READ.node) readHideDom();
            hideStimulus();
            setRunningUi(true, true);
            return true;
        }
        function resumeRun() {
            if (!engine.resume()) return false;
            // Пауза сняла раунд сравнения — он запускается заново (как в
            // player-graph.resume: playGraphCompareRound).
            if (CMP.node) {
                cmpRound(CMP.node);
                setRunningUi(true, false);
                return true;
            }
            // То же для чтения: узел играется заново целиком (как playGraphReading).
            if (READ.node) {
                readStart(READ.node);
                setRunningUi(true, false);
                return true;
            }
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

        // ==================== СРАВНЕНИЕ (узел COMPARE) ====================
        // До этого узел «Сравнение» ▶ редактора не воспроизводился вовсе: движок
        // знает только «Стимул», а сравнение — особый узел (как в плеере пациента,
        // player-graph.js): хост сам играет раунды, движок ждёт specialDone().
        // Два режима инспектора:
        //   • «Сравнить направления» — две клетки со случайными направлениями,
        //     ответ Да (одинаковые) / Нет (разные);
        //   • «Найти одинаковые» — пары одинаковых клеток, клик по клеткам пары.
        const CMP = {
            node: null,
            timers: [],
            showTimer: null,
            findSame: null,
            answer: null,
            responsePhaseActive: false,
            responseStartTime: 0,
            lastResponse: null,
            duration: 0,
            showEndsAt: 0,
            seriesStep: 0,
            seriesCorrect: 0,
            seriesWrong: 0,
            seriesNoAnswer: 0,
            completedSeries: 0,
            successfulSeries: 0,
            failedSeries: 0,
            stepNumber: 0,
            seriesNumber: 1,
            activeCells: [],
            cellParams: []
        };
        let cmpAnswers = null;

        function cmpTimer(fn, ms) {
            const id = setTimeout(() => {
                const i = CMP.timers.indexOf(id);
                if (i !== -1) CMP.timers.splice(i, 1);
                fn();
            }, ms);
            CMP.timers.push(id);
            return id;
        }
        function clearCmpTimers() {
            CMP.timers.forEach((t) => clearTimeout(t));
            CMP.timers = [];
            CMP.showTimer = null;
        }
        function cmpCanRun() {
            if (!CMP.node) return false;
            const ph = engine.getState().phase;
            return ph !== 'paused' && ph !== 'done';
        }
        function cmpDefaultCell(node) {
            const VC = global.VissortCore || {};
            const dist = (node && node.stimDistance) || 1;
            const ppi = (node && node.stimPPI) || 96;
            const size = VC.acuityToSizePx ? VC.acuityToSizePx(1.0, dist, ppi) : 24;
            return {
                size, acuity: 1.0, distance: dist, ppi,
                stimR: 255, stimG: 255, stimB: 255, bgR: 0, bgG: 0, bgB: 0, duration: 2000
            };
        }
        // Клетка сетки сравнения — как в плеере пациента (player-single.createCellElement):
        // абсолютно позиционированный блок в #stim, стимул — SVG ядра.
        function cmpCell(cell, params, direction, idx) {
            if (!stim || !cell) return null;
            const VC = global.VissortCore || {};
            const gx = Math.max(1, parseInt(CMP.node && CMP.node.gridX, 10) || 3);
            const gy = Math.max(1, parseInt(CMP.node && CMP.node.gridY, 10) || 3);
            const cw = stim.offsetWidth / gx;
            const chh = stim.offsetHeight / gy;
            const el = document.createElement('div');
            el.className = 'grid-cell';
            el.dataset.index = idx != null ? idx : -1;
            el.style.cssText =
                `left:${cell.col * cw}px;top:${cell.row * chh}px;width:${cw}px;height:${chh}px;` +
                'display:flex;align-items:center;justify-content:center;position:absolute;box-sizing:border-box;' +
                `border:3px solid transparent;background:rgb(${params.bgR || 0},${params.bgG || 0},${params.bgB || 0});`;
            const svg = VC.getStimulusSVG
                ? VC.getStimulusSVG(
                      {
                          stimType: 'LETTER_E',
                          stimDirection: direction,
                          stimR: params.stimR != null ? params.stimR : 255,
                          stimG: params.stimG != null ? params.stimG : 255,
                          stimB: params.stimB != null ? params.stimB : 255,
                          bgR: params.bgR || 0,
                          bgG: params.bgG || 0,
                          bgB: params.bgB || 0
                      },
                      params.size || 24
                  )
                : null;
            el.innerHTML = svg ? svg.html : '';
            // «Случайное положение стимула» (узел «Сравнение»): стимул гуляет внутри
            // своей клетки, не выходя за её границы — запас (клетка − рамка − стимул)/2,
            // как в AppUtils.randomCellOffset для «Сетки положения».
            if (CMP.node && CMP.node.singleRandomPos === true) {
                const svgEl = el.querySelector('svg');
                const size = params.size || 24;
                const border = 3;
                const dxM = Math.max(0, (cw - border * 2 - size) / 2);
                const dyM = Math.max(0, (chh - border * 2 - size) / 2);
                if (svgEl && (dxM > 0 || dyM > 0)) {
                    const rnd = () => (Math.random() * 2 - 1);
                    svgEl.style.transform = `translate(${rnd() * dxM}px, ${rnd() * dyM}px)`;
                }
            }
            stim.appendChild(el);
            return el;
        }
        function cmpRandomDirection() {
            const VC = global.VissortCore || {};
            if (typeof VC.randomDirection === 'function') return VC.randomDirection();
            const d = ['\u0432\u0432\u0435\u0440\u0445', '\u0432\u043d\u0438\u0437', '\u0432\u043b\u0435\u0432\u043e', '\u0432\u043f\u0440\u0430\u0432\u043e'];
            return d[Math.floor(Math.random() * d.length)];
        }

        // ---- раунд «Сравнить направления»: две клетки, Да/Нет ----
        function cmpShowDirection(node) {
            const cells = CMP.activeCells.slice().sort(() => Math.random() - 0.5);
            const d1 = cmpRandomDirection();
            const d2 = cmpRandomDirection();
            CMP.answer = d1 === d2;
            CMP.findSame = null;
            const p0 = CMP.cellParams[0] || cmpDefaultCell(node);
            const p1 = CMP.cellParams[1] || p0;
            cmpCell(cells[0], p0, d1, 0);
            cmpCell(cells[1], p1, d2, 1);
        }

        // ---- раунд «Найти одинаковые»: пары клеток, клик по паре ----
        function cmpShowFindSame(node) {
            const want = Math.max(1, Math.min(20, parseInt(node.pairsCount, 10) || 2));
            const pc = CMP.activeCells.length < want * 2 ? Math.floor(CMP.activeCells.length / 2) : want;
            if (pc < 1) return false;
            const sh = CMP.activeCells.slice().sort(() => Math.random() - 0.5);
            const chosen = sh.slice(0, pc * 2);
            const pairs = [];
            for (let i = 0; i < pc; i++) {
                pairs.push({ cells: [chosen[i * 2], chosen[i * 2 + 1]], direction: cmpRandomDirection(), found: false });
            }
            CMP.findSame = { pairs, firstSelectedIdx: null, foundCells: [], cells: chosen, pairsCount: pc };
            chosen.forEach((cell, idx) => {
                const dir = pairs[Math.floor(idx / 2)].direction;
                const params = CMP.cellParams[idx] || CMP.cellParams[CMP.cellParams.length - 1] || cmpDefaultCell(node);
                const el = cmpCell(cell, params, dir, idx);
                if (el)
                    el.addEventListener('click', (e) => {
                        e.stopPropagation();
                        cmpFindSameClick(idx);
                    });
            });
            return true;
        }

        function cmpFindSameClick(idx) {
            if (!CMP.responsePhaseActive || !CMP.findSame) return;
            const fs = CMP.findSame;
            const VC = global.VissortCore || {};
            if (!fs.cells[idx] || fs.foundCells.indexOf(idx) !== -1) return;
            if (fs.firstSelectedIdx === null) {
                fs.firstSelectedIdx = idx;
                if (VC.flashCell) VC.flashCell(idx, 'selected');
                return;
            }
            const fi = fs.firstSelectedIdx;
            if (fi === idx) {
                fs.firstSelectedIdx = null;
                if (VC.flashCell) VC.flashCell(idx, 'unselect');
                return;
            }
            if (Math.floor(fi / 2) === Math.floor(idx / 2)) {
                fs.foundCells.push(fi, idx);
                const pair = fs.pairs[Math.floor(fi / 2)];
                if (pair) pair.found = true;
                if (VC.flashCell) {
                    VC.flashCell(fi, 'found');
                    VC.flashCell(idx, 'found');
                }
                fs.firstSelectedIdx = null;
                if (fs.pairs.every((p) => p.found)) {
                    // Все пары найдены — раунд закрыт верно (как в плеере пациента).
                    CMP.responsePhaseActive = false;
                    clearCmpTimers();
                    CMP.lastResponse = {
                        answered: true,
                        isCorrect: true,
                        reactionTimeMs: Math.max(0, performance.now() - (CMP.responseStartTime || performance.now()))
                    };
                    console.log('[app-player] Сравнение: все пары найдены');
                    hideStimulus();
                    cmpProcessAnswer(true);
                }
            } else {
                if (VC.flashCell) {
                    VC.flashCell(fi, 'unselect');
                    VC.flashCell(idx, 'wrong');
                }
                fs.firstSelectedIdx = null;
            }
        }

        // ---- кнопки ответа «Да / Нет» на оверлее ----
        function ensureCmpAnswers() {
            if (cmpAnswers) return cmpAnswers;
            cmpAnswers = document.createElement('div');
            cmpAnswers.id = 'my-compare-answers';
            cmpAnswers.style.cssText =
                'position: fixed; bottom: 30px; left: 50%; transform: translateX(-50%);' +
                'display: none; gap: 16px; z-index: 10005;';
            const mk = (id, text, val) => {
                const b = document.createElement('button');
                b.id = id;
                b.textContent = text;
                b.style.cssText =
                    'min-width: 150px; height: 64px; border-radius: 12px; background: #1e1e28;' +
                    ' border: 2px solid #3f3f46; color: #fff; font-size: 20px; cursor: pointer;' +
                    " font-family: 'Segoe UI', sans-serif; pointer-events: auto; z-index: 10006;";
                b.addEventListener('click', (e) => {
                    e.stopPropagation();
                    e.preventDefault();
                    cmpHandleAnswer(val);
                });
                return b;
            };
            cmpAnswers.appendChild(mk('cmp-answer-yes', 'Да (одинаковые)', true));
            cmpAnswers.appendChild(mk('cmp-answer-no', 'Нет (разные)', false));
            document.body.appendChild(cmpAnswers);
            return cmpAnswers;
        }
        function cmpShowAnswerButtons(on) {
            if (on) ensureCmpAnswers();
            if (cmpAnswers) cmpAnswers.style.display = on ? 'flex' : 'none';
            // Стрелки направлений на время узла «Сравнение» скрыты всегда: в
            // «направлениях» вместо них «Да/Нет», в «найди пары» ответ — клик по клетке.
            if (myArrows) myArrows.style.display = !on && !CMP.node ? 'flex' : 'none';
        }

        // ---- раунд: показать клетки → ждать ответ (таймер показа) ----
        function cmpRound(node) {
            if (!cmpCanRun()) return;
            clearCmpTimers();
            if (CMP.seriesStep >= (node.seriesSize || 6)) {
                cmpFinishSeries(node);
                return;
            }
            hideStimulus();
            if (stim) stim.innerHTML = '';
            if (stimDisplay) stimDisplay.style.backgroundColor = '#000';
            CMP.stepNumber = CMP.seriesStep + 1;
            const findSame = node.compareMode === 'find_same';
            // Блок ответов и рабочее поле — до раскладки клеток: клетки считаются от
            // квадрата поля, а его сторона зависит от высоты блока ответов.
            cmpShowAnswerButtons(!findSame);
            syncFieldBorder(node);
            let shown = true;
            if (findSame) shown = cmpShowFindSame(node);
            else cmpShowDirection(node);
            if (!shown) {
                // Клеток меньше двух — раунд невозможен, считаем ошибкой.
                CMP.seriesStep++;
                CMP.seriesWrong++;
                cmpTimer(() => { if (cmpCanRun()) cmpRound(node); }, node.delay2 != null ? node.delay2 : 1000);
                return;
            }
            CMP.responsePhaseActive = true;
            CMP.responseStartTime = performance.now();
            CMP.lastResponse = { answered: false, isCorrect: false, reactionTimeMs: null };
            const dur = (CMP.cellParams[0] && CMP.cellParams[0].duration) || node.duration || 2000;
            CMP.duration = dur;
            CMP.showEndsAt = performance.now() + dur;
            CMP.showTimer = cmpTimer(() => {
                CMP.showTimer = null;
                if (!CMP.responsePhaseActive) return;
                CMP.responsePhaseActive = false;
                CMP.seriesNoAnswer++;
                CMP.lastResponse = { answered: false, isCorrect: false };
                console.log(`[app-player] Сравнение: нет ответа (шаг ${CMP.seriesStep + 1})`);
                hideStimulus();
                cmpShowAnswerButtons(false);
                if (CMP.seriesStep >= (node.seriesSize || 6)) cmpFinishSeries(node);
                else
                    cmpTimer(
                        () => { if (cmpCanRun()) cmpRound(node); },
                        node.delay2 != null ? node.delay2 : 1000
                    );
            }, dur);
        }

        function cmpHandleAnswer(answer) {
            if (!CMP.responsePhaseActive || !CMP.node) return;
            const ok = answer === CMP.answer;
            CMP.responsePhaseActive = false;
            clearCmpTimers();
            CMP.lastResponse = {
                answered: true,
                isCorrect: ok,
                reactionTimeMs: Math.max(0, performance.now() - (CMP.responseStartTime || performance.now()))
            };
            hideStimulus();
            cmpShowAnswerButtons(false);
            console.log(`[app-player] Сравнение: ответ ${answer ? 'Да' : 'Нет'}, верно: ${ok}`);
            if (global.Voice) global.Voice.sayKey(ok ? 'correct' : 'wrong', { cancel: true });
            cmpProcessAnswer(ok);
        }

        function cmpProcessAnswer(isCorrect) {
            const node = CMP.node;
            if (!node) return;
            if (isCorrect) CMP.seriesCorrect++;
            else CMP.seriesWrong++;
            CMP.seriesStep++;
            if (CMP.seriesStep >= (node.seriesSize || 6)) {
                cmpFinishSeries(node);
                return;
            }
            cmpTimer(
                () => { if (cmpCanRun()) cmpRound(node); },
                node.delay2 != null ? node.delay2 : 1000
            );
        }

        // Серия сравнения отыграна: порог «Критерий правильности», счёт серий узла
        // («Серий всего») и переход дальше по графу через движок (specialDone).
        function cmpFinishSeries(node) {
            clearCmpTimers();
            const VC = global.VissortCore || {};
            const th = node.seriesThreshold || (VC.getThreshold ? VC.getThreshold(node.seriesSize || 6) : 4);
            const ok = CMP.seriesCorrect >= th;
            CMP.completedSeries++;
            if (ok) CMP.successfulSeries++;
            else CMP.failedSeries++;
            console.log(
                `[app-player] Серия сравнения завершена: ${node.id}, исход: ${ok ? 'correct' : 'wrong'}` +
                    ` (${CMP.successfulSeries}/${node.seriesCount || 5})`
            );
            CMP.seriesCorrect = CMP.seriesWrong = CMP.seriesNoAnswer = 0;
            CMP.seriesStep = 0;
            CMP.findSame = null;
            if (CMP.completedSeries >= (node.seriesCount || 5)) {
                CMP.responsePhaseActive = false;
                // Сначала снимаем узел, потом прячем кнопки ответа: иначе стрелки
                // направлений остались бы скрытыми для следующих узлов графа.
                CMP.node = null;
                cmpShowAnswerButtons(false);
                if (global.VissortCore && global.VissortCore.hideFieldBorder) {
                    // Рамка + возврат #stim ко всей зоне (hideFieldBorder с рабочим элементом).
                    global.VissortCore.hideFieldBorder(stimDisplay, stim);
                }
                if (stim) stim.innerHTML = '';
                if (engine) engine.specialDone(ok ? 'correct' : 'wrong');
                return;
            }
            CMP.seriesNumber++;
            cmpTimer(
                () => { if (cmpCanRun()) cmpRound(node); },
                node.delay2 != null ? node.delay2 : 1000
            );
        }

        function cmpStart(node) {
            if (!node) return;
            clearCmpTimers();
            CMP.node = node;
            CMP.findSame = null;
            CMP.answer = null;
            CMP.responsePhaseActive = false;
            CMP.seriesStep = 0;
            CMP.seriesCorrect = 0;
            CMP.seriesWrong = 0;
            CMP.seriesNoAnswer = 0;
            CMP.completedSeries = 0;
            CMP.successfulSeries = 0;
            CMP.failedSeries = 0;
            CMP.stepNumber = 0;
            CMP.seriesNumber = 1;
            CMP.activeCells = (Array.isArray(node.activeCells) ? node.activeCells : []).filter(
                (c) => c && c.row >= 0 && c.col >= 0
            );
            if (CMP.activeCells.length < 2) CMP.activeCells = [{ row: 0, col: 0 }, { row: 0, col: 1 }];
            CMP.cellParams = (Array.isArray(node.cellParams) ? node.cellParams : []).slice();
            while (CMP.cellParams.length < CMP.activeCells.length) CMP.cellParams.push(cmpDefaultCell(node));
            hideStimulus();
            cmpShowAnswerButtons(false);
            console.log(`[app-player] Сравнение: узел ${node.id}, режим ${node.compareMode || 'direction'}`);
            cmpTimer(
                () => { if (cmpCanRun()) cmpRound(node); },
                node.delay1 != null ? node.delay1 : 0
            );
        }

        // ==================== ЧТЕНИЕ (узел READING) ====================
        // ▶ редактора не воспроизводил «Чтение» вовсе: движок знает только «Стимул»,
        // а чтение — особый узел (как в плеере пациента, player-graph.playGraphReading):
        // хост показывает текст книги в #reading-viewport, движок ждёт specialDone().
        // Вид берётся из тех же полей узла, что у плеера пациента: шрифт/жирность
        // (applyReadingFontForNode), размер по остроте и дистанции (acuityToFontSizePx),
        // цвет текста и фон — готовой функцией редактора applyReadingBackground
        // (сплошной / две половины / градиент / динамический, с индикатором ЖС).
        // Листание и «Пауза» — кнопки #reading-toolbar: их обработчики уже висят в
        // app.js на общем состоянии (readingPage/readingTotalPages/readingPaused).
        const READ = { node: null, timers: [], timerId: null, guard: false };

        function readTimer(fn, ms) {
            const id = setTimeout(() => {
                const i = READ.timers.indexOf(id);
                if (i !== -1) READ.timers.splice(i, 1);
                fn();
            }, ms);
            READ.timers.push(id);
            return id;
        }
        function clearReadTimers() {
            READ.timers.forEach((t) => clearTimeout(t));
            READ.timers = [];
            READ.timerId = null;
        }
        // Текст книги узла: своя книга, иначе первая загруженная (как в плеере пациента).
        function readText(node) {
            const books = global._books || {};
            let bid = node.bookId;
            if (!bid) {
                const keys = Object.keys(books);
                if (keys.length) bid = keys[0];
            }
            const bk = bid ? books[bid] : null;
            return (bk && bk.text) || node.bookText || 'Текст не задан.';
        }

        function readHideDom() {
            const VC = global.VissortCore || {};
            const vp = document.getElementById('reading-viewport');
            const cnt = document.getElementById('reading-content');
            const tb = document.getElementById('reading-toolbar');
            if (global.stopDynamicReadingBackground) global.stopDynamicReadingBackground();
            if (vp) {
                vp.style.display = 'none';
                vp.scrollLeft = 0;
                // Рабочее поле чтения снимаем: рамку и геометрию #reading-viewport
                // вернёт следующий шаг ▶ (syncFieldBorder) или конец прогона.
                if (VC.hideFieldBorder) VC.hideFieldBorder(stimDisplay, vp);
            }
            if (cnt) {
                cnt.innerHTML = '';
                cnt.style.opacity = '1';
                cnt.style.paddingBottom = '';
            }
            if (tb) tb.style.display = 'none';
            // Кнопки панели чтения общие с редактором (app.js): без id узла они молчат.
            global._currentReadingNodeId = null;
            const physio = document.getElementById('physio-indicator');
            if (physio) physio.style.display = 'none';
        }

        // Рабочее поле чтения — тот же квадрат, что у «Определения»/«Сравнения»
        // (VissortCore.updateFieldBorder: высота зоны минус блок ответов), но рабочий
        // элемент здесь сам #reading-viewport: текст книги живёт в поле, а не во всей
        // зоне. Блок ответов чтения — панель листания #reading-toolbar.
        // Галочка узла «🖼 Показывать границы рабочего поля» (node.showFieldBorder)
        // прячет только рамку: рабочее поле (квадрат над панелью листания) одно и то
        // же при показанных и скрытых границах (запрос владельца 29.12.2026).
        function readFieldLayout(node) {
            const VC = global.VissortCore || {};
            const vp = document.getElementById('reading-viewport');
            const cnt = document.getElementById('reading-content');
            const tb = document.getElementById('reading-toolbar');
            if (!vp || !VC.updateFieldBorder || !stimDisplay) return;
            const on = !!node && node.showFieldBorder !== false;
            VC.updateFieldBorder(stimDisplay, tb || myArrows, on, vp);
            // У поля чтения своя прокрутка по страницам: ядро ставит overflow:hidden.
            vp.style.overflowX = 'auto';
            vp.style.overflowY = 'hidden';
            // Рамка поля (у ядра z-index 4) должна быть видна поверх текста (z-index 10).
            const fb = stimDisplay.querySelector('#field-border');
            if (fb) fb.style.zIndex = '12';
            // Панель листания стоит ниже поля при любой галочке: поле всегда квадрат над
            // ней, поэтому нижний отступ «под панель» (120 px из CSS) не нужен.
            if (cnt && cnt.style) cnt.style.paddingBottom = '20px';
        }

        // Переразбивка страниц с сохранением активной страницы: текст перетёк (размер
        // шрифта, ширина поля, окно) — читатель остаётся на своей странице.
        function readReflow() {
            const page = global.readingPage || 0;
            if (global.setupReadingColumns) global.setupReadingColumns();
            if (global.scrollReadingToPage) global.scrollReadingToPage(page);
        }

        // Текст прочитан — идём дальше по графу. Ответ «Закончить» (кнопка панели
        // чтения) закрывает узел сразу, «Время показа» — запасной выход по таймеру:
        // раньше таймер был единственным, и ▶ стоял на чтении до конца времени узла.
        function readFinish(reason) {
            if (READ.guard) return;
            READ.guard = true;
            clearReadTimers();
            readHideDom();
            READ.node = null;
            if (myArrows && !CMP.node) myArrows.style.display = 'flex';
            console.log(`[app-player] Чтение завершено${reason ? ': ' + reason : ''}`);
            if (engine) engine.specialDone('done');
        }

        // «⏹ Закончить» — ответ-подтверждение чтения (как в плеере пациента:
        // player-runtime → finishGraphReading). Свой слушатель, потому что обработчик
        // app.js (finishReadingNode) только прячет панель и чистит текст — ходу ▶ он
        // не сообщает. Когда ▶ не крутит чтение (режим чтения редактора), READ.node
        // пуст и кнопка работает как раньше.
        function onReadFinishClick() {
            if (READ.node) readFinish('кнопка «Закончить»');
        }

        function readStart(node) {
            if (!node) {
                if (engine) engine.specialDone(null);
                return;
            }
            const VC = global.VissortCore || {};
            const vp = document.getElementById('reading-viewport');
            const cnt = document.getElementById('reading-content');
            const tb = document.getElementById('reading-toolbar');
            clearReadTimers();
            READ.node = node;
            READ.guard = false;
            // Стимул и ответы в чтении не нужны — как в плеере пациента: #stim скрыт,
            // стрелки и «Да / Нет» тоже; текст занимает рабочее поле (readFieldLayout).
            hideStimulus();
            if (myArrows) myArrows.style.display = 'none';
            if (cmpAnswers) cmpAnswers.style.display = 'none';
            // Кнопки панели чтения («🔻 Не вижу» / «🔺 Вижу хорошо», шрифт, жирность) —
            // общие с редактором (app.js): им нужен id узла чтения, иначе они молча
            // выходят (window._currentReadingNodeId никто не выставлял).
            global._currentReadingNodeId = node.id;
            if (!vp || !cnt) {
                console.warn('[app-player] Нет #reading-viewport/#reading-content — чтение пропущено');
                readFinish();
                return;
            }
            const esc = VC.escapeHtml || ((s) => String(s));
            // HTML-коды в тексте книги (`<ul><a name="3"></a><h2>`) снимаются до разбивки
            // на абзацы — в том числе у книг, загруженных до чистки при импорте.
            const rawText = readText(node);
            const pars = (VC.stripHtml ? VC.stripHtml(rawText) : rawText)
                .split(/\n+/)
                .map((s) => s.trim())
                .filter((s) => s.length > 0);
            // Пустая строка в начале текста (запрос владельца 29.12.2026): первая
            // строка не уходит под кнопки панели чтения (⏸/■ в правом верхнем углу
            // зоны). Отступ абзаца снят — пустая строка ровно в одну строку текста.
            // Рендер общий (VissortCore): он же запоминает абзацы на #reading-content,
            // чтобы «Не вижу» / «Вижу хорошо» открывали страницу с того же слова.
            if (VC.renderReadingPages) VC.renderReadingPages(cnt, pars);
            else cnt.innerHTML = '<p style="margin:0"><br></p>' + pars.map((s) => `<p>${esc(s)}</p>`).join('');
            const tc = node.readingTextColor;
            cnt.style.color = tc ? `rgb(${tc.r},${tc.g},${tc.b})` : '#000';
            cnt.style.opacity = '1';
            if (global.applyReadingFontForNode) global.applyReadingFontForNode(node);
            // Дистанция и PPI — как в changeAcuityByStep (app.js), иначе «Не вижу» /
            // «Вижу хорошо» пересчитывали бы размер по другой дистанции и текст «прыгал».
            const dist = global.currentDistanceMeters || node.readingDistance || global.readingDistance || 1;
            const ppi = node.readingPPI || (global.AppState && global.AppState.screenPPI) || 96;
            cnt.style.fontSize =
                (VC.acuityToFontSizePx ? VC.acuityToFontSizePx(node.readingAcuity || 1.0, dist, ppi) : 16) + 'px';
            const params =
                (global.nodeToReadingParams && global.nodeToReadingParams(node)) ||
                (global.AppEditor && global.AppEditor.nodeToReadingParams
                    ? global.AppEditor.nodeToReadingParams(node)
                    : null);
            if (params && global.applyReadingBackground) global.applyReadingBackground(params);
            vp.style.display = 'block';
            vp.scrollLeft = 0;
            global.readingPage = 0;
            global.readingPaused = false;
            const ppBtn = document.getElementById('reading-play-pause');
            if (ppBtn) ppBtn.textContent = '\u23F8 Пауза';
            if (tb) tb.style.display = 'flex';
            // Рабочее поле — до разбивки на страницы: колонки считаются от ширины поля.
            readFieldLayout(node);
            if (global.setupReadingColumns) global.setupReadingColumns();
            // Разбивка на страницы — после раскладки текста (как в app.js), с первой.
            readTimer(() => readReflow(), 80);
            // «Время показа» узла — запасной выход, если «Закончить» не нажали;
            // 0 — как у плеера пациента: чтение до 60 с.
            const dur = node.duration > 0 ? node.duration : 60000;
            console.log(`[app-player] Чтение: узел ${node.id}, ${dur} мс (или ответ «⏹ Закончить»)`);
            READ.timerId = readTimer(() => readFinish('время показа'), dur);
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
                // Узлы «Сравнение» и «Чтение» играет хост (см. CMP и READ):
                // движок только сообщает 'special-node' и ждёт specialDone().
                // Без этого ▶ пытался играть их как «Стимул» — пустой экран.
                { special: n.nodeType === 'COMPARE' || n.nodeType === 'READING' },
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
            // Размер стимула — как у пациента (player-graph.hostMetrics): острота
            // узла адаптивная (nodeAcuityCurrent, её ведут node-started и
            // series-finished ниже), дистанция — измеренная камерой, если она есть
            // (currentDistanceMeters), иначе объявленная узлом. Пока метрик не было,
            // движок брал stimAcuity/stimDistance, и при смене дистанции (камера
            // редактора) размер стимула не менялся.
            metrics: () => {
                const A = global.AppState || {};
                const st = engine ? engine.getState() : null;
                const n = (st && rawById.get(String(st.nodeId))) || null;
                const acuity = A.nodeAcuityCurrent != null ? A.nodeAcuityCurrent : (n && n.stimAcuity) || 1.0;
                const measured = A.currentDistanceMeters;
                const dist =
                    typeof measured === 'number' && isFinite(measured) && measured > 0.2 && measured < 10
                        ? measured
                        : (n && n.stimDistance) || 1;
                return { acuity, distanceM: dist, ppi: (n && n.stimPPI) || A.screenPPI || 96 };
            },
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
            if (CMP.node) {
                renderCompareInfo();
                return;
            }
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

        // Окно таймингов для узла «Сравнение»: раунды ведёт хост (CMP), поэтому
        // цифры берём из его состояния, а не из движка (у особого узла слоты пустые).
        function renderCompareInfo() {
            const n = CMP.node;
            const timing = CMP.responsePhaseActive
                ? { slot: 'show', remainingMs: Math.max(0, CMP.showEndsAt - performance.now()) }
                : null;
            const head =
                `Шаг ${CMP.stepNumber || 1}/${n.seriesSize || '—'}` +
                (isPausedRun() ? ' · ПАУЗА' : '');
            const totals = {
                delay1: n.delay1 || 0,
                show: CMP.duration || n.duration || 0,
                response: 0,
                delay2: n.delay2 != null ? n.delay2 : 1000
            };
            let html = `<div style="color:#9ca3af;margin-bottom:4px;">${head}</div>`;
            TIMING_ROWS.forEach(([key, label]) => {
                const total = totals[key] || 0;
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
            if (CMP.node) {
                renderCompareSeries();
                return;
            }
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

        // Окно счётчика серий для узла «Сравнение»: счётчики ведёт хост (CMP).
        function renderCompareSeries() {
            const n = CMP.node;
            const size = n.seriesSize || 6;
            const total = n.seriesCount || 5;
            const threshold = n.seriesThreshold || null;
            const correct = CMP.seriesCorrect || 0;
            const wrong = CMP.seriesWrong || 0;
            const noAnswer = CMP.seriesNoAnswer || 0;
            const marks = [];
            const push = (kind, cnt) => {
                for (let i = 0; i < cnt && marks.length < size; i++)
                    marks.push(`<span style="color:${SERIES_COLOR[kind]};">${SERIES_MARK[kind]}</span>`);
            };
            push('correct', correct);
            push('wrong', wrong);
            push('noAnswer', noAnswer);
            push('pending', size);
            const ok = threshold != null && correct >= threshold;
            const head =
                `Серия ${CMP.seriesNumber}/${total}` +
                (threshold != null ? ` · критерий ${threshold}` : '') +
                (isPausedRun() ? ' · ПАУЗА' : '');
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
            // Чтение: ← / → листают страницы, пробел скрывает/показывает текст —
            // те же клавиши и те же функции, что у отдельного просмотра чтения.
            if (READ.node) {
                if (e.key === 'ArrowLeft') {
                    e.preventDefault();
                    if (global.prevReadingPage) global.prevReadingPage();
                    return;
                }
                if (e.key === 'ArrowRight') {
                    e.preventDefault();
                    if (global.nextReadingPage) global.nextReadingPage();
                    return;
                }
                if (e.key === ' ') {
                    e.preventDefault();
                    if (global.toggleReadingPause) global.toggleReadingPause();
                    return;
                }
            }
            // Сравнение направлений: ← = «Да» (одинаковые), → = «Нет» (разные) —
            // та же раскладка, что в плеере пациента (player-runtime keydown).
            if (CMP.node && CMP.node.compareMode !== 'find_same') {
                if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
                    if (CMP.responsePhaseActive) {
                        e.preventDefault();
                        cmpHandleAnswer(e.key === 'ArrowLeft');
                    }
                    return;
                }
                if (KEY_DIR[e.key]) return; // ▲▼ в сравнении — не ответ
            }
            const dir = KEY_DIR[e.key];
            if (dir) engine.answer(dir);
        }
        document.addEventListener('keydown', onKeyDown);
        // Ответ «Закончить» в панели чтения (свой слушатель на запуск; снимаем в teardown).
        const readFinishBtn = document.getElementById('reading-finish');
        if (readFinishBtn) readFinishBtn.addEventListener('click', onReadFinishClick);

        // ==================== ВЫХОД В РЕДАКТОР ====================
        function teardown() {
            stopBlink();
            // Раунды сравнения — таймеры хоста: снимаем вместе с движком.
            clearCmpTimers();
            CMP.node = null;
            CMP.findSame = null;
            CMP.responsePhaseActive = false;
            if (cmpAnswers) cmpAnswers.style.display = 'none';
            // Чтение ведёт хост: таймер показа снимаем, текст и фон убираем.
            clearReadTimers();
            READ.node = null;
            READ.guard = true;
            readHideDom();
            lastStimulus = null;
            document.removeEventListener('keydown', onKeyDown);
            if (readFinishBtn) readFinishBtn.removeEventListener('click', onReadFinishClick);
            if (stim) stim.style.filter = 'none';
            engine.stop(); // снимает таймеры и кадр ЖС, скрывает стимул
            // Авто-пересчёт размера при смене дистанции (камера редактора) работает
            // по текущему узлу — после ▶ его быть не должно.
            global.currentPlayingNodeId = null;
        }

        function cleanupUi() {
            hidePauseModal();
            clearInterval(infoTimer);
            infoBox.remove();
            seriesBox.remove();
            if (cmpAnswers) {
                cmpAnswers.remove();
                cmpAnswers = null;
            }
            if (global.VissortCore && global.VissortCore.hideFieldBorder) {
                // Рамка + возврат #stim ко всей зоне (hideFieldBorder с рабочим элементом).
                global.VissortCore.hideFieldBorder(stimDisplay, stim);
            }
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

        active = {
            engine,
            teardown,
            cleanupUi,
            pause: pauseRun,
            resume: resumeRun,
            isPaused: isPausedRun,
            // Состояние узла «Сравнение» (для отладки и тестов): раунды ведёт хост,
            // в getState() движка их нет.
            compare: () =>
                CMP.node
                    ? {
                          nodeId: CMP.node.id,
                          mode: CMP.node.compareMode || 'direction',
                          seriesNumber: CMP.seriesNumber,
                          completedSeries: CMP.completedSeries,
                          stepNumber: CMP.stepNumber,
                          seriesStep: CMP.seriesStep,
                          seriesCorrect: CMP.seriesCorrect,
                          seriesWrong: CMP.seriesWrong,
                          seriesNoAnswer: CMP.seriesNoAnswer,
                          responsePhaseActive: CMP.responsePhaseActive,
                          answer: CMP.answer,
                          cells: stim ? stim.querySelectorAll('.grid-cell').length : 0
                      }
                    : null,
            // Состояние узла «Чтение» (для отладки и тестов): текст показывает хост,
            // в getState() движка его нет.
            reading: () => {
                const vp = document.getElementById('reading-viewport');
                const cnt = document.getElementById('reading-content');
                if (!READ.node || !vp || !cnt) return null;
                return {
                    nodeId: READ.node.id,
                    visible: vp.style.display !== 'none',
                    paragraphs: cnt.querySelectorAll('p').length,
                    fontSize: cnt.style.fontSize,
                    color: cnt.style.color,
                    background: vp.style.background,
                    paused: !!global.readingPaused,
                    // Остроту и страницу меняют «🔻 Не вижу» / «🔺 Вижу хорошо» и
                    // листание: активная страница при переформатировании сохраняется.
                    acuity: READ.node.readingAcuity || 1.0,
                    page: global.readingPage || 0,
                    totalPages: global.readingTotalPages || 1
                };
            }
        };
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
        getState: () => (active ? active.engine.getState() : null),
        getCompareState: () => (active && active.compare ? active.compare() : null),
        getReadingState: () => (active && active.reading ? active.reading() : null)
    };
    console.log('[AppPlayer] loaded (v12 — хост над PlayerEngine + ⏸/⏹)');
})(window);
