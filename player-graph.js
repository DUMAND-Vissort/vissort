// player-graph.js — граф-режим плеера (§15.1.2 ч.6/7).
// Зависит: VLog, PlayerState, VissortCore, VissortStimulus, PlayerEngine, PlayerReadingMode.
//
// Прохождение графа ведёт общий движок PlayerEngine (player-engine.js) — тот же,
// что играет сценарий пациента в плеере редактора (app-player.js). Модуль остаётся
// хостом движка:
//   • очередь графа → программа движка (узлы + связи «следующий по очереди»);
//   • рисование — через PlayerSingle (displayStimulus/hideStimulus) и анимации;
//   • обратная связь, счётчики, адаптивная острота, время реакции — в событиях;
//   • «особые» узлы (COMPARE, READING, ЖС) играет сам модуль, движок ждёт
//     specialDone(); прерывания камеры — hold()/resume()/replay().
(function (global) {
    'use strict';

    function _PS() { return global.PlayerState; }
    function _el(id) { return document.getElementById(id); }

    var _callbacks = {
        stopPlayer: function () {},
        startPlayer: function () {},
        showStatus: function () {},
        hideStatus: function () {},
        updateCounters: function () {},
        hideStimulus: function () {},
        playGraphStimulus: function () {},
        playGraphCompare: function () {},
        playGraphReading: function () {},
        pauseTraining: function () {},
        defaultCellParams: function () { return { row: 0, col: 0, size: 1, duration: 1000 }; },
        removeSingleGridLines: function () {},
        showDirectionComparison: function () {},
        showFindSameComparison: function () {},
        finishGraphCompareSeries: function () {},
        saveResult: function () {},
        stopSingleStimAnimation: function () {},
        stopSingleBgAnimation: function () {},
        stopCircleAnimation: function () {},
        stopPeripheralAnimation: function () {},
        stopBlinkAnimation: function () {},
        _effectiveDistance: function (d) { return d; },
        displayStimulus: function () {},
        buildDefocusFrame: function () { return null; },
        pickSingleGridCell: function () { return { row: 0, col: 0 }; },
        applySingleGridPosition: function () {},
        randomCellOffset: function () { return { dx: 0, dy: 0 }; },
        applyRandomStimulusPosition: function () {},
        buildPeripheralDots: function () {},
        startSingleStimAnimation: function () {},
        startSingleBgAnimation: function () {},
        startCircleAnimation: function () {},
        startBlinkAnimation: function () {},
        scheduleVoiceCountdown: function () {},
        updateFieldBorder: function () {}
    };

    function setCallbacks(cb) {
        _callbacks = Object.assign({}, _callbacks, cb || {});
    }

    // ==================== Узлы / очередь ====================
    function gGetNode(id) {
        var PS = _PS();
        return PS.gNodes.find(function (n) { return n.id === id; });
    }

    function buildGraphQueue() {
        var PS = _PS();
        PS.gQueue = [];
        if (!PS.gNodes.length) return;
        var startNode = PS.gNodes.find(function (n) { return n.isStart === true; }) || PS.gNodes[0];
        var visited = new Set();
        function visit(nodeId, connection, fromNodeId) {
            if (visited.has(nodeId)) return;
            visited.add(nodeId);
            PS.gQueue.push({ nodeId: nodeId, connection: connection, fromNodeId: fromNodeId });
            PS.gConnections
                .filter(function (c) { return c.fromId === nodeId && c.isLoop && c.toId !== nodeId; })
                .forEach(function (loop) {
                    var lim = loop.loopLimit || 1;
                    for (var i = 0; i < lim; i++) {
                        PS.gQueue.push({ nodeId: loop.toId, connection: loop, fromNodeId: nodeId });
                        PS.gQueue.push({ nodeId: nodeId, connection: loop, fromNodeId: loop.toId });
                    }
                });
            PS.gConnections
                .filter(function (c) { return c.fromId === nodeId && !c.isLoop && c.toId !== nodeId; })
                .forEach(function (conn) { visit(conn.toId, conn, nodeId); });
        }
        visit(startNode.id, null, null);
    }

    // ==================== Движок: состояние хоста ====================
    var engine = null; // PlayerEngine текущего прохождения графа
    var _origByEngineId = {}; // id узла движка → узел графа пациента
    var _specialByEngineId = {}; // id узла движка → 'compare' | 'reading' | 'dynamic'

    function currentOrigNode() {
        if (!engine) return null;
        var s = engine.getState();
        return s.nodeId ? _origByEngineId[s.nodeId] || null : null;
    }

    // «Живой стимул» пациента: непрерывная анимация узла — её играет ядро,
    // движок такой узел не ведёт (особый узел).
    function isDynamicNode(node) {
        return !!(
            node &&
            node.params &&
            node.params.stimulusDynamic &&
            node.params.stimulusDynamic.active === true &&
            node.params.stimulusDynamic.frames &&
            node.params.stimulusDynamic.frames.length > 0
        );
    }

    // «Особый» узел: играет модуль плеера, движок только ждёт specialDone().
    function specialKind(node) {
        if (!node) return null;
        if (node.nodeType === 'COMPARE') return 'compare';
        if (node.nodeType === 'READING') return 'reading';
        if (isDynamicNode(node)) return 'dynamic';
        return null;
    }

    // Окно показа шага пациента (мс): «Показ» + «Ожидание ответа», но не меньше
    // длительности цветовых/круговых анимаций узла (как было в playGraphStimulus).
    function showDurationMs(node) {
        var sd2 = (node.duration != null ? node.duration : 1000) + (node.response != null ? node.response : 0);
        if (node.singleStimDynamicEnabled) sd2 = Math.max(sd2, node.singleStimDuration || 0);
        if (node.singleBgDynamicEnabled) sd2 = Math.max(sd2, node.singleBgDuration || 0);
        if (node.singleCircleEnabled) {
            var ci = node.circleInnerEnabled !== false ? node.circleInnerDuration || 0 : 0;
            var co = node.circleOuterEnabled !== false ? node.circleOuterDuration || 0 : 0;
            sd2 = Math.max(sd2, ci, co);
        }
        return sd2;
    }

    // Узел графа пациента → узел движка. Очередь уже развёрнута (циклы и обход),
    // поэтому переходы — «следующий по очереди», исход серии не важен.
    function compileNode(idx, orig) {
        var kind = specialKind(orig);
        var id = 'g' + idx;
        _origByEngineId[id] = orig;
        if (kind) _specialByEngineId[id] = kind;
        // Вид для рисования: цвет старта анимации — первый цвет (как в плеере).
        var view = orig;
        if (orig.singleStimDynamicEnabled && orig.singleStimColor1 && !orig.singleCircleEnabled) {
            var c1 = orig.singleStimColor1;
            view = Object.assign({}, orig, { stimR: c1.r, stimG: c1.g, stimB: c1.b });
        }
        return {
            id: id,
            nodeType: orig.nodeType,
            special: !!kind,
            // Таймер пациента один — окно показа целиком (в мс).
            durationMs: showDurationMs(orig),
            responseMs: 0,
            delay1Ms: orig.delay1 != null ? orig.delay1 : 0,
            delay2Ms: orig.delay2 != null ? orig.delay2 : 1000,
            seriesSize: orig.seriesSize || 6,
            seriesTotal: orig.seriesCount || 5,
            seriesThreshold: orig.seriesThreshold ? orig.seriesThreshold : null,
            requireAnswer: true,
            directionMode: orig.isActive ? 'random' : 'fixed',
            fixedDirection: orig.stimDirectionFixed || 'вверх',
            // Таймаут не закрывает шаг: стимул повторяется (как было у пациента).
            retryOnTimeout: true,
            raw: view
        };
    }

    // Очередь → программа движка. Неактивные узлы (isActive === false, кроме
    // LOGIC_IF) пропускаются — как раньше в playNextGraphNode. Наследование
    // размера/скорости по связи считается здесь, для каждого вхождения узла
    // в очередь (одна и та же нода может встретиться в очереди несколько раз).
    function buildEngineProgram() {
        var PS = _PS();
        var nodes = [];
        var connections = [];
        _origByEngineId = {};
        _specialByEngineId = {};
        PS.gQueue.forEach(function (item) {
            var src = gGetNode(item.nodeId);
            if (!src) return;
            if (src.isActive === false && src.nodeType !== 'LOGIC_IF') return;
            var orig = inheritFromConnection(src, item);
            nodes.push(compileNode(nodes.length, orig));
            if (nodes.length > 1) {
                connections.push({
                    fromId: 'g' + (nodes.length - 2),
                    outcome: null,
                    toId: 'g' + (nodes.length - 1)
                });
            }
        });
        return { nodes: nodes, connections: connections, startId: 'g0' };
    }

    // «Наследовать размер» / «Наследовать скорость» по входящей связи.
    function inheritFromConnection(src, item) {
        var orig = Object.assign({}, src);
        if (!item || !item.connection) return orig;
        var c = item.connection;
        var fn = gGetNode(item.fromNodeId);
        if (!fn) return orig;
        if (c.inheritSize) {
            orig.stimAcuity = fn.stimAcuity;
            orig.endAcuity = fn.endAcuity;
            orig.stimDistance = fn.stimDistance;
            orig.stimPPI = fn.stimPPI;
        }
        if (c.inheritSpeed) orig.duration = fn.duration;
        return orig;
    }

    // ==================== Движок: хост-адаптер ====================
    function hostNow() {
        return performance.now();
    }
    function hostSchedule(fn, ms) {
        return setTimeout(fn, ms);
    }
    function hostCancel(id) {
        clearTimeout(id);
    }
    function hostRaf(fn) {
        return global.requestAnimationFrame ? global.requestAnimationFrame(fn) : setTimeout(fn, 16);
    }
    function hostCancelRaf(id) {
        if (global.cancelAnimationFrame) global.cancelAnimationFrame(id);
        else clearTimeout(id);
    }
    function hostRandom() {
        return Math.random();
    }

    // Размер стимула: острота узла (адаптивная), дистанция узла, PPI узла.
    function hostMetrics() {
        var PS = _PS();
        var node = currentOrigNode() || {};
        return {
            acuity: PS.gNodeAcuityCurrent != null ? PS.gNodeAcuityCurrent : 1.0,
            distanceM: _callbacks._effectiveDistance(node.stimDistance || 1),
            ppi: node.stimPPI || PS.screenPPI || 96
        };
    }

    // «Можно показывать?» — ожидание стабилизации дистанции и потеря лица.
    function hostCanShow() {
        var PS = _PS();
        if (!PS.playerRunning || PS.isPaused) {
            if (engine) engine.stop();
            return false;
        }
        return !(PS._waitingStable || global._faceLostPause);
    }

    function hostVoice(key) {
        if (global.Voice && key === 'look') global.Voice.sayKey('look', { cancel: true });
    }

    function hostSave(result) {
        var PS = _PS();
        var orig = _origByEngineId[result.nodeId];
        var nodeId = (orig && orig.id) || PS.gCurrentNodeId || 'graph_single';
        _callbacks.saveResult(nodeId, result.reactionTimeMs, result.isCorrect);
    }

    // Рисование шага: порядок ровно тот же, что был в playGraphStimulus.
    function hostRender(visual) {
        var PS = _PS();
        var node = currentOrigNode();
        if (!node) return;
        var eff = visual.size;
        var stt = engine ? engine.getState() : {};
        PS._answerBlocked = false;
        if (node.minDetectPct != null) PS._minDetectPct = node.minDetectPct;
        if (node.tolNearCm != null) PS._tolNearCm = node.tolNearCm;
        if (node.tolFarCm != null) PS._tolFarCm = node.tolFarCm;
        if (node.distControlMode === 'auto') PS._distControlMode = 'auto';
        else PS._distControlMode = 'return';
        PS.responsePhaseActive = true;
        PS.currentSize = eff;
        PS.lastDirection = stt.direction || PS.lastDirection;
        PS.currentCorrectDirection = stt.direction || PS.currentCorrectDirection;
        PS.lastResponse = { answered: false, isCorrect: false, reactionTimeMs: null };
        // Блок ответов и рабочее поле — до раскладки стимула: от высоты блока зависит
        // сторона квадрата, а стимул, сетка и периферия считаются уже внутри поля.
        document.querySelectorAll('.btn-resp[data-dir]').forEach(function (b) { b.style.display = 'flex'; });
        document.querySelectorAll('.btn-resp[data-answer]').forEach(function (b) { b.style.display = 'none'; });
        var rbTop = _el('response-buttons');
        if (rbTop) rbTop.style.display = 'flex';
        _callbacks.updateFieldBorder(node);
        if (node.dfEnabled) {
            var frame = _callbacks.buildDefocusFrame(node, visual.html);
            if (frame) {
                var sd = _el('stim');
                if (sd) { sd.innerHTML = ''; sd.appendChild(frame); }
                var sa = _el('stim-area');
                if (sa)
                    sa.style.backgroundColor =
                        'rgb(' + node.dfPeriBg.r + ',' + node.dfPeriBg.g + ',' + node.dfPeriBg.b + ')';
            } else _callbacks.displayStimulus(visual.html, visual.bg);
        } else _callbacks.displayStimulus(visual.html, visual.bg);
        PS.responseStartTime = performance.now();
        if (node.singleGridEnabled) {
            var gx = node.singleGridX || 1, gy = node.singleGridY || 1;
            var cell = _callbacks.pickSingleGridCell(
                gx,
                gy,
                node.singleGridRandomCell !== false,
                node.singleGridAvoidRepeat !== false,
                node.singleGridFixedRow || 0,
                node.singleGridFixedCol || 0,
                node.singleGridCells || []
            );
            PS.currentSingleCell = cell;
            // «Сетка положения» + «Случайное положение стимула» вместе: клетку выбрала
            // сетка, случайность разбрасывает стимул внутри клетки (не выходя за её
            // границы) — сдвиг считается один раз на шаг.
            _callbacks.applySingleGridPosition(
                eff,
                gx,
                gy,
                cell.row,
                cell.col,
                node.singleGridShowLines === true,
                node.singleRandomPos === true ? _callbacks.randomCellOffset(eff, gx, gy) : null
            );
        } else if (node.singleRandomPos) _callbacks.applyRandomStimulusPosition(eff);
        _callbacks.buildPeripheralDots(node);
        _callbacks.stopBlinkAnimation();
        if (node.singleCircleEnabled) {
            _callbacks.startCircleAnimation(node);
            _callbacks.stopSingleStimAnimation();
        } else {
            _callbacks.stopCircleAnimation();
            if (node.singleStimDynamicEnabled) _callbacks.startSingleStimAnimation(node);
            else _callbacks.stopSingleStimAnimation();
        }
        if (node.singleBgDynamicEnabled) _callbacks.startSingleBgAnimation(node);
        else _callbacks.stopSingleBgAnimation();
        if (node.blinkEnabled) {
            _callbacks.startBlinkAnimation({
                target: node.blinkTarget || 'stim',
                colorA: node.blinkColorA || { r: 255, g: 0, b: 0 },
                colorB: node.blinkColorB || { r: 0, g: 0, b: 255 },
                intervalMs: node.blinkIntervalMs || 500,
                duty: node.blinkDuty != null ? node.blinkDuty : 0.5,
                count: node.blinkCount || 0
            });
        }
        // Озвучку «Смотри» даёт движок (host.voice) — второй раз не говорим.
        _callbacks.scheduleVoiceCountdown(showDurationMs(node));
    }

    // Скрытие стимула: DOM + остановка всех анимаций (как в легаси на таймауте).
    function hostHide() {
        var PS = _PS();
        _callbacks.hideStimulus();
        PS.responsePhaseActive = false;
        _callbacks.stopSingleStimAnimation();
        _callbacks.stopSingleBgAnimation();
        _callbacks.stopCircleAnimation();
        _callbacks.stopPeripheralAnimation();
        _callbacks.stopBlinkAnimation();
        var rb = _el('response-buttons');
        if (rb) rb.style.display = 'none';
    }

    // ==================== Движок: события → легаси-состояние ====================
    function hostOnEvent(type, payload) {
        var PS = _PS();
        var orig = payload && payload.nodeId ? _origByEngineId[payload.nodeId] || null : null;

        if (type === 'node-started') {
            PS.gCurrentNodeId = orig ? orig.id : null;
            PS.gIndex = parseInt(String(payload.nodeId).slice(1), 10) || 0;
            PS.completedSeries = PS.successfulSeries = PS.failedSeries = 0;
            PS.seriesCorrect = PS.seriesIncorrect = PS.seriesNoAnswer = 0;
            PS.seriesStep = 0;
            PS.noAnswerSeriesStreak = 0;
            PS.lastDirection = null;
            PS.currentSingleCell = { row: 0, col: 0 };
            PS.gNodeAcuityCurrent = Math.max(0.1, Math.min(1.0, (orig && orig.stimAcuity) || 1.0));
            _callbacks.updateCounters();
            _callbacks.hideStimulus();
            var rb = _el('response-buttons');
            if (rb) rb.style.display = 'none';
            return;
        }

        if (type === 'special-node') {
            var kind = _specialByEngineId[payload.nodeId];
            if (!orig) return;
            if (kind === 'compare') playGraphCompare(orig);
            else if (kind === 'reading') playGraphReading(orig);
            else if (kind === 'dynamic') playDynamicStimulus(orig);
            return;
        }

        if (type === 'step-finished') {
            var ok = payload.isCorrect === true;
            PS.lastResponse = {
                answered: payload.answer != null,
                isCorrect: ok,
                reactionTimeMs: payload.reactionTimeMs
            };
            if (payload.answer == null) {
                // Таймаут: стимул будет повторён (retryOnTimeout), результат уже записан.
                PS.seriesNoAnswer++;
                _callbacks.updateCounters();
                return;
            }
            if (ok) PS.seriesCorrect++;
            else PS.seriesIncorrect++;
            PS.seriesStep++;
            _callbacks.updateCounters();
            if (global._logAnswer)
                global._logAnswer({
                    rt: payload.reactionTimeMs,
                    valid: true,
                    correct: ok,
                    direction: String(payload.answer)
                });
            if (global.Voice) global.Voice.sayKey(ok ? 'correct' : 'wrong', { cancel: true });
            document.body.style.background = ok ? '#0a3d1a' : '#3d0a0a';
            setTimeout(function () {
                document.body.style.background = '#0b0b0f';
            }, 200);
            return;
        }

        if (type === 'no-answers') {
            VLog.log('[pause] полная серия без ответов, пауза');
            PS.seriesNoAnswer = 0;
            _callbacks.pauseTraining();
            return;
        }

        if (type === 'paused') {
            // Паузу поставил сам движок (серия без ответов) — показываем оверлей.
            if (!PS.isPaused) _callbacks.pauseTraining();
            return;
        }

        if (type === 'series-finished') {
            var okS = payload.ok === true;
            if (payload.allNoAnswers) PS.noAnswerSeriesStreak++;
            else PS.noAnswerSeriesStreak = 0;
            PS.completedSeries++;
            if (okS) PS.successfulSeries++;
            else PS.failedSeries++;
            // Адаптивная острота зрения узла.
            if (orig && orig.adaptiveAcuity !== false) {
                if (okS) {
                    var eA = orig.endAcuity != null ? orig.endAcuity : orig.stimAcuity || 1.0;
                    if (PS.gNodeAcuityCurrent < eA)
                        PS.gNodeAcuityCurrent = Math.min(
                            eA,
                            Math.round((PS.gNodeAcuityCurrent + (orig.acuityStep || 0.1)) * 10) / 10
                        );
                } else {
                    var sA = orig.stimAcuity || 1.0;
                    if (PS.gNodeAcuityCurrent > sA)
                        PS.gNodeAcuityCurrent = Math.max(
                            sA,
                            Math.round((PS.gNodeAcuityCurrent - (orig.acuityStep || 0.1)) * 10) / 10
                        );
                }
            }
            PS.seriesCorrect = PS.seriesIncorrect = PS.seriesNoAnswer = PS.seriesStep = 0;
            PS.lastDirection = null;
            _callbacks.updateCounters();
            // Агрегат времени реакции (отчёт отключён, только лог ответов).
            try {
                if (!global._reactionTimes) global._reactionTimes = [];
                var _rt = PS.lastResponse && PS.lastResponse.reactionTimeMs;
                if (_rt != null) global._reactionTimes.push(_rt);
            } catch (e) {}
            if (PS.noAnswerSeriesStreak >= 3) {
                _callbacks.pauseTraining();
                return;
            }
            return;
        }

        if (type === 'session-finished') {
            if (payload.reason === 'end-of-graph' || payload.reason === 'no-node') {
                _callbacks.stopPlayer();
                _callbacks.showStatus('Граф пройден', 'Серий: ' + PS.completedSeries, 'Ещё раз', function () {
                    _callbacks.hideStatus();
                    _callbacks.startPlayer();
                });
            }
            return;
        }
    }

    // ==================== Запуск / остановка движка ====================
    function startGraphPlay(nodes, connections, books) {
        var PS = _PS();
        PS.graphActive = true;
        PS.gNodes = nodes || [];
        PS.gConnections = connections || [];
        if (books && typeof books === 'object') {
            global._books = global._books || {};
            Object.assign(global._books, books);
        }
        buildGraphQueue();
        var program = PS.gQueue.length ? buildEngineProgram() : { nodes: [] };
        engine = null;
        if (!program.nodes.length || !global.PlayerEngine || typeof global.PlayerEngine.create !== 'function') {
            if (!global.PlayerEngine) VLog.warn('[graph] PlayerEngine не загружен');
            _callbacks.stopPlayer();
            return;
        }
        PS.gIndex = 0;
        PS.gCurrentNodeId = null;
        engine = global.PlayerEngine.create({
            program: program,
            host: {
                now: hostNow,
                schedule: hostSchedule,
                cancel: hostCancel,
                raf: hostRaf,
                cancelRaf: hostCancelRaf,
                random: hostRandom,
                metrics: hostMetrics,
                render: hostRender,
                hide: hostHide,
                voice: hostVoice,
                save: hostSave,
                onEvent: hostOnEvent,
                canShow: hostCanShow,
                retryMs: 500
            }
        });
        engine.start();
    }

    // Пауза (кнопка, камера, серия без ответов): движок снимает свой таймер.
    function pause() {
        return engine ? engine.pause() : false;
    }

    // Возобновление: движок продолжает с места паузы и сам перерисует стимул.
    // Особый узел (сравнение/чтение/ЖС) пауза сняла вместе с его таймерами —
    // его раунд запускается заново (как было в resumeTraining).
    function resume() {
        if (!engine) return false;
        var s = engine.getState();
        var ok = engine.resume();
        if (ok && s.special) {
            var orig = origByEngineId(s.nodeId);
            var kind = _specialByEngineId[s.nodeId];
            if (orig && kind === 'compare') playGraphCompareRound(orig);
            else if (orig && kind === 'reading') playGraphReading(orig);
            else if (orig && kind === 'dynamic') playDynamicStimulus(orig);
        }
        return ok;
    }

    // Стоп: снять таймеры движка (без записи результата).
    function stop() {
        if (!engine) return false;
        var e = engine;
        engine = null;
        e.stop();
        return true;
    }

    // Прервать показ без записи результата (камера: лицо потеряно / отклонение).
    // Вместе с движком снимаются и раунды сравнения — их ведёт модуль.
    function holdShow() {
        clearSpecialTimers();
        return engine ? engine.hold() : false;
    }

    // Переиграть текущий шаг с начала (после holdShow / стабилизации дистанции).
    function replay() {
        if (!engine) return false;
        var s = engine.getState();
        if (s.special) {
            var orig = origByEngineId(s.nodeId);
            var kind = _specialByEngineId[s.nodeId];
            if (!orig) return false;
            if (kind === 'compare') { playGraphCompareRound(orig); return true; }
            if (kind === 'dynamic') { playDynamicStimulus(orig); return true; }
            return false;
        }
        if (s.phase === engine.phases.PAUSED) return engine.resume();
        return engine.replay();
    }

    function origByEngineId(id) {
        return _origByEngineId[String(id)] || null;
    }

    // ==================== Особые узлы: живой стимул ====================
    // ЖС — непрерывная анимация узла (серии нет): её ведёт ядро, движок только
    // ждёт specialDone(), чтобы пойти дальше по очереди.
    function playDynamicStimulus(node) {
        var PS = _PS();
        if (!PS.playerRunning || PS.isPaused) return;
        global.VissortCore.playDynamicStimulus(node, {
            state: PS,
            callbacks: {
                displayStimulus: function (html, bg) {
                    PS.responseStartTime = performance.now();
                    _callbacks.displayStimulus(html, bg);
                },
                hideStimulus: _callbacks.hideStimulus,
                onFrameEnd: function () {
                    PS.seriesStep = 0;
                    if (engine) engine.specialDone('done');
                }
            },
            getStimDisplay: function () {
                return document.getElementById('stim');
            },
            Voice: global.Voice
        });
    }

    // ==================== Совместимость со старым API ====================
    // «Идти дальше»: очередь ведёт движок. Вход нужен тем, кто дёргал плеер
    // снаружи (сессия, камера) — снимает паузу, если она была.
    function playNextGraphNode() {
        var PS = _PS();
        if (!PS.playerRunning || PS.isPaused) return;
        if (!engine) return;
        if (engine.getState().phase === engine.phases.PAUSED) engine.resume();
    }

    // Перезапуск показа текущего узла (старые вызовы из камеры/детекции).
    function playGraphStimulus(node) {
        var PS = _PS();
        if (!PS.playerRunning || PS.isPaused) return;
        if (!engine) return;
        if (isDynamicNode(node)) {
            playDynamicStimulus(node);
            return;
        }
        if (specialKind(node)) return; // сравнение/чтение ведут свои функции
        replay();
    }

    // Серию стимулов закрывает движок (finishStep → finishSeries): снаружи
    // функция больше не нужна, оставлена для совместимости вызовов.
    function finishGraphStimulusSeries() {
        VLog.warn('[graph] finishGraphStimulusSeries: серией управляет PlayerEngine');
        return false;
    }

    // ==================== Ответ на направление ====================
    // Проверки «невалидного» ответа и блокировки остаются здесь; сам шаг
    // закрывает движок (engine.answer → finishStep → saveResult/счётчики).
    function handleGraphDirectionAnswer(dir) {
        var PS = _PS();
        if (!PS.responsePhaseActive) return;
        if (PS._answerBlocked) return;
        var _inv = global._isAnswerInvalid ? global._isAnswerInvalid() : null;
        if (_inv) {
            PS.lastResponse = {
                answered: true,
                isCorrect: false,
                reactionTimeMs: Math.max(0, performance.now() - (PS.responseStartTime || performance.now())),
                invalidReason: _inv
            };
            if (global._logAnswer)
                global._logAnswer({
                    rt: PS.lastResponse.reactionTimeMs,
                    valid: false,
                    correct: false,
                    reason: PS.lastResponse.invalidReason || 'unknown'
                });
            PS.responsePhaseActive = false;
            if (global._markAnswerInvalid) global._markAnswerInvalid(_inv);
            if (global.Voice) global.Voice.sayKey('wrong', { cancel: true });
            document.body.style.background = '#78350f';
            setTimeout(function () {
                document.body.style.background = '#0b0b0f';
            }, 300);
            return;
        }
        if (!engine) return;
        engine.answer(dir);
    }

    // Авто-пересчёт размера стимула под новую дистанцию (§15.1.2 ч.6/7-2a)
    function recalcStimulusSize() {
        var PS = _PS();
        if (!PS.curDistanceM) return;
        var node = gGetNode(PS.gCurrentNodeId);
        if (!node) return;
        var ppi = node.stimPPI || PS.screenPPI || 96;
        var acuityToSizePx = (global.VissortCore && global.VissortCore.acuityToSizePx) || function () { return 16; };
        var eff = acuityToSizePx(PS.gNodeAcuityCurrent || 1.0, PS.curDistanceM, ppi);
        PS.currentSize = eff;
        var svg = document.querySelector('#stim svg');
        if (svg) {
            svg.setAttribute('width', eff);
            svg.setAttribute('height', eff);
            svg.setAttribute('viewBox', '0 0 ' + eff + ' ' + eff);
        }
        PS._stimulusDistance = PS.curDistanceM;
        VLog.log('[auto-recalc] size updated to ' + eff + 'px at ' + PS.curDistanceM.toFixed(2) + 'm');
    }

    // ==================== Особые узлы: сравнение ====================
    // Сравнение и чтение ведёт сам плеер (раунды, DOM), движок только ждёт
    // specialDone(): своих таймеров у них теперь нет — только эти.
    var _specialTimers = [];
    function specialTimer(fn, ms) {
        var id = setTimeout(function () {
            var i = _specialTimers.indexOf(id);
            if (i !== -1) _specialTimers.splice(i, 1);
            fn();
        }, ms);
        _specialTimers.push(id);
        return id;
    }
    function clearSpecialTimers() {
        _specialTimers.forEach(function (t) { clearTimeout(t); });
        _specialTimers = [];
    }

    function playGraphCompare(node) {
        var PS = _PS();
        if (!PS.playerRunning || PS.isPaused) return;
        clearSpecialTimers();
        PS.gCurrentCompareNode = node;
        PS.gCurrentNodeId = node.id;
        PS.completedSeries = PS.successfulSeries = PS.failedSeries = 0;
        PS.seriesCorrect = PS.seriesIncorrect = PS.seriesNoAnswer = 0;
        PS.seriesStep = 0;
        PS.noAnswerSeriesStreak = 0;
        PS.compareMode = node.compareMode || 'direction';
        PS.gridX = Math.max(2, Math.min(6, parseInt(node.gridX) || 3));
        PS.gridY = Math.max(1, Math.min(6, parseInt(node.gridY) || 3));
        PS.activeCells = (node.activeCells || []).slice();
        PS.cellParams = (node.cellParams || []).slice();
        if (PS.activeCells.length < 2)
            PS.activeCells = [
                { row: 0, col: 0 },
                { row: 0, col: 1 }
            ];
        while (PS.cellParams.length < PS.activeCells.length)
            PS.cellParams.push(_callbacks.defaultCellParams());
        _callbacks.updateCounters();
        _callbacks.hideStimulus();
        var rb = _el('response-buttons');
        if (rb) rb.style.display = 'none';
        specialTimer(
            function () {
                if (PS.playerRunning && !PS.isPaused) playGraphCompareRound(node);
            },
            node.delay1 != null ? node.delay1 : 0
        );
    }

    function playGraphCompareRound(node) {
        var PS = _PS();
        if (!PS.playerRunning || PS.isPaused) return;
        if (PS._waitingStable || PS._answerBlocked) {
            specialTimer(function () { playGraphCompareRound(node); }, 500);
            return;
        }
        if (PS.seriesStep >= (node.seriesSize || 6)) {
            finishGraphCompareSeries(node);
            return;
        }
        _callbacks.removeSingleGridLines();
        var sd = _el('stim');
        if (sd) sd.innerHTML = '';
        var sa = _el('stim-area');
        if (sa) sa.style.background = '#000';
        if (PS.compareMode === 'direction') _callbacks.showDirectionComparison();
        else if (PS.compareMode === 'find_same') _callbacks.showFindSameComparison();
        // Раунд сравнения — это тоже фаза ответа (легаси полагался на то, что
        // её выставил предыдущий стимул; теперь выставляем явно).
        PS.responsePhaseActive = true;
        PS.responseStartTime = performance.now();
        PS.lastResponse = { answered: false, isCorrect: false, reactionTimeMs: null };
        var dur = (PS.cellParams[0] && PS.cellParams[0].duration) || node.duration || PS.currentDuration;
        clearSpecialTimers();
        PS.currentShowTimer = specialTimer(function () {
            PS.currentShowTimer = null;
            if (!PS.responsePhaseActive) return;
            PS.lastResponse = { answered: false, isCorrect: false };
            PS.seriesNoAnswer++;
            _callbacks.updateCounters();
            _callbacks.saveResult(PS.gCurrentNodeId || 'graph_compare', null, false);
            var _n31 = gGetNode(PS.gCurrentNodeId) || node;
            if (PS.seriesStep >= (_n31.seriesSize || 6)) {
                finishGraphCompareSeries(_n31);
            } else {
                specialTimer(
                    function () {
                        if (PS.playerRunning && !PS.isPaused) playGraphCompareRound(_n31);
                    },
                    _n31.delay2 || 1000
                );
            }
        }, dur);
    }

    // Ответ на сравнение: тот же порядок, что в легаси, но таймеры — только
    // свои (раунды сравнения), движок их не трогает.
    function handleGraphCompareAnswer(answer) {
        var PS = _PS();
        if (!PS.responsePhaseActive) return;
        if (PS._answerBlocked) return;
        var _inv = global._isAnswerInvalid ? global._isAnswerInvalid() : null;
        if (_inv) {
            PS.lastResponse = {
                answered: true,
                isCorrect: false,
                reactionTimeMs: Math.max(0, performance.now() - (PS.responseStartTime || performance.now())),
                invalidReason: _inv
            };
            if (global._logAnswer)
                global._logAnswer({
                    rt: PS.lastResponse.reactionTimeMs,
                    valid: false,
                    correct: false,
                    reason: PS.lastResponse.invalidReason || 'unknown'
                });
            PS.responsePhaseActive = false;
            if (global._markAnswerInvalid) global._markAnswerInvalid(_inv);
            if (global.Voice) global.Voice.sayKey('wrong', { cancel: true });
            document.body.style.background = '#78350f';
            setTimeout(function () {
                document.body.style.background = '#0b0b0f';
            }, 300);
            return;
        }

        var ok = answer === PS.currentCompareAnswer;

        // Очистка таймера и DOM сразу после ответа
        clearSpecialTimers();
        PS.currentShowTimer = null;
        try {
            var _el34 = document.getElementById('stim');
            if (_el34) _el34.innerHTML = '';
        } catch (e) {}
        try {
            var _ar34 = document.getElementById('stim-display');
            if (_ar34) _ar34.style.backgroundColor = '';
        } catch (e) {}
        try { _callbacks.stopSingleStimAnimation(); } catch (e) {}
        try { _callbacks.stopSingleBgAnimation(); } catch (e) {}
        try { _callbacks.stopCircleAnimation(); } catch (e) {}
        try { _callbacks.stopPeripheralAnimation(); } catch (e) {}
        try { _callbacks.stopBlinkAnimation(); } catch (e) {}
        PS.lastResponse = {
            answered: true,
            isCorrect: ok,
            reactionTimeMs: Math.max(0, performance.now() - (PS.responseStartTime || performance.now()))
        };
        if (global._logAnswer)
            global._logAnswer({
                rt: PS.lastResponse.reactionTimeMs,
                valid: true,
                correct: ok,
                direction: typeof answer !== 'undefined' ? String(answer) : null
            });
        PS.responsePhaseActive = false;
        if (global.Voice) global.Voice.sayKey(ok ? 'correct' : 'wrong', { cancel: true });
        document.body.style.background = ok ? '#0a3d1a' : '#3d0a0a';
        setTimeout(function () {
            document.body.style.background = '#0b0b0f';
        }, 200);
        processGraphCompareAnswer(ok);
    }

    function processGraphCompareAnswer(isCorrect) {
        var PS = _PS();
        if (isCorrect) PS.seriesCorrect++;
        else PS.seriesIncorrect++;
        PS.seriesStep++;
        _callbacks.updateCounters();
        _callbacks.saveResult(PS.gCurrentNodeId || 'graph_compare', PS.lastResponse.reactionTimeMs, isCorrect);
        var node = gGetNode(PS.gCurrentNodeId);
        if (!node) {
            if (engine) engine.specialDone(null);
            return;
        }
        if (PS.seriesStep >= (node.seriesSize || 6)) {
            finishGraphCompareSeries(node);
            return;
        }
        specialTimer(
            function () {
                if (PS.playerRunning && !PS.isPaused) playGraphCompareRound(node);
            },
            node.delay2 || 1000
        );
    }

    // ==================== Завершение серии сравнения ====================
    function finishGraphCompareSeries(node) {
        var PS = _PS();
        clearSpecialTimers();
        if (!node) {
            if (engine) engine.specialDone(null);
            return;
        }
        var getThreshold = (global.VissortCore && global.VissortCore.getThreshold) || function () { return 5; };
        var th = node.seriesThreshold || getThreshold(node.seriesSize || 6);
        var ok = PS.seriesCorrect >= th;
        PS.completedSeries++;
        if (ok) PS.successfulSeries++;
        else PS.failedSeries++;
        PS.seriesCorrect = PS.seriesIncorrect = PS.seriesNoAnswer = PS.seriesStep = 0;
        _callbacks.updateCounters();
        if (PS.completedSeries >= (node.seriesCount || 5)) {
            // Серии узла отработаны — движок идёт дальше по очереди.
            PS.gCurrentCompareNode = null;
            PS.responsePhaseActive = false;
            // Следующий узел нарисует свои границы сам (или это чтение/конец графа).
            _callbacks.updateFieldBorder(null);
            if (engine) engine.specialDone(ok ? 'correct' : 'wrong');
            return;
        }
        specialTimer(
            function () {
                if (PS.playerRunning && !PS.isPaused) playGraphCompareRound(node);
            },
            node.delay2 != null ? node.delay2 : 500
        );
    }

    // ==================== Чтение в графе ====================
    function playGraphReading(node) {
        var PS = _PS();
        if (!PS.playerRunning || PS.isPaused) return;
        PS.gCurrentNodeId = node.id;
        PS._readingFinishGuard = false;
        // Чтение — своя зона (текст), границы рабочего поля стимула убираем.
        _callbacks.updateFieldBorder(null);
        // Повторный запуск (resume после паузы): прошлый таймер чтения снимаем.
        if (PS._readingTimerId) {
            clearTimeout(PS._readingTimerId);
            PS._readingTimerId = null;
        }

        var bid = node.bookId;
        if (!bid && global._books) {
            var keys = Object.keys(global._books);
            if (keys.length) bid = keys[0];
        }
        var bk = bid ? global._books && global._books[bid] : null;
        var text = bk ? bk.text : node.bookText || 'Текст не задан.';

        var dCalc = _callbacks._effectiveDistance(node.readingDistance || 1);

        global.PlayerReadingMode.start({
            mode: 'graph',
            text: text,
            textColor: node.readingTextColor,
            bgMode: node.readingBgMode || 'solid',
            bgColor: node.readingBgColor || { r: 255, g: 255, b: 255 },
            splitLeftWidthPercent: node.readingSplitLeftWidthPercent,
            splitLeftColor: node.readingSplitLeftColor,
            splitRightColor: node.readingSplitRightColor,
            gradientMidEnabled: node.readingGradientMidEnabled,
            gradientLeftColor: node.readingGradientLeftColor,
            gradientMidColor: node.readingGradientMidColor,
            gradientMidPosition: node.readingGradientMidPosition,
            gradientRightColor: node.readingGradientRightColor,
            dynamicMode: node.readingDynamicMode || 'simple',
            dynamicReverse: node.readingDynamicReverse,
            dynamicMidEnabled: node.readingDynamicMidEnabled,
            dynamicStartColor: node.readingDynamicStartColor,
            dynamicMidColor: node.readingDynamicMidColor,
            dynamicEndColor: node.readingDynamicEndColor,
            dynamicDuration: node.readingDynamicDuration,
            dynamicLoop: node.readingDynamicLoop,
            readingFontFamily: node.readingFontFamily || 'Segoe UI',
            readingFontWeight: node.readingFontWeight || 'normal',
            readingLineHeight: node.readingLineHeight || 1.5,
            readingLetterSpacing: node.readingLetterSpacing || 1.0,
            // Границы рабочего поля чтения (квадрат над панелью листания) — как в ▶
            // редактора: галочка узла «🖼 Показывать границы рабочего поля».
            showFieldBorder: node.showFieldBorder !== false,
            // Ширина текста в процентах от ширины поля (110% = во всю ширину, 100% —
            // по умолчанию), уменьшение симметрично относительно оси поля.
            readingTextWidth: node.readingTextWidth || 100,
            acuity: node.readingAcuity || 1.0,
            distance: dCalc,
            duration: node.duration || 60000,
            onFinish: function () {
                finishGraphReading(node);
            }
        });

        // Таймер чтения остаётся в общем списке: его снимают пауза/стоп плеера.
        if (PS._readingTimerId) PS.phaseTimers.push(PS._readingTimerId);
    }

    function finishGraphReading() {
        var PS = _PS();
        if (PS._readingFinishGuard) return;
        PS._readingFinishGuard = true;

        if (PS._readingTimerId) {
            clearTimeout(PS._readingTimerId);
            PS._readingTimerId = null;
        }
        if (global.PlayerReadingMode && global.PlayerReadingMode.hideDOM) global.PlayerReadingMode.hideDOM();
        // Текст прочитан — движок идёт дальше по очереди.
        if (engine) engine.specialDone('done');
    }

    // ==================== Экспорт ====================
    global.PlayerGraph = {
        setCallbacks: setCallbacks,
        gGetNode: gGetNode,
        buildGraphQueue: buildGraphQueue,
        startGraphPlay: startGraphPlay,
        playNextGraphNode: playNextGraphNode,
        playGraphStimulus: playGraphStimulus,
        recalcStimulusSize: recalcStimulusSize,
        finishGraphStimulusSeries: finishGraphStimulusSeries,
        playGraphCompare: playGraphCompare,
        playGraphCompareRound: playGraphCompareRound,
        finishGraphCompareSeries: finishGraphCompareSeries,
        handleGraphCompareAnswer: handleGraphCompareAnswer,
        processGraphCompareAnswer: processGraphCompareAnswer,
        handleGraphDirectionAnswer: handleGraphDirectionAnswer,
        playGraphReading: playGraphReading,
        finishGraphReading: finishGraphReading,
        pause: pause,
        resume: resume,
        stop: stop,
        holdShow: holdShow,
        replay: replay,
        getEngineInfo: function () {
            return engine ? engine.getState() : null;
        }
    };

    VLog.log('[player-graph] module installed');
})(window);
