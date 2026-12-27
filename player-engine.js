// ============================================================
// player-engine.js — универсальный движок воспроизведения (PlayerEngine)
//
// Один движок для плеера пациента (user.html / player.html) и плеера
// редактора (admin.html / clinic.html). Здесь вся клиническая логика:
//   • что показать (вид стимула — через vissort-stimulus.js + VissortCore);
//   • сколько держать и когда ждать ответ;
//   • что делать с ответом (исход correct/wrong), как считать серию;
//   • когда двигаться к следующему узлу графа.
// Хост (кто встраивает движок) даёт только состояние, рендер и побочные
// эффекты — тогда «пациент» и «редактор» перестают быть двумя копиями плеера.
//
// Контракт хоста (все методы, кроме перечисленных как «может отсутствовать», обязательны):
//   now()                                  → текущее время, мс
//   schedule(fn, ms) → id / cancel(id)     → отложенный вызов
//   raf(fn) → id / cancelRaf(id)           → кадр анимации
//   random() → [0,1)                       → источник случайности (для тестов — детерминированный)
//   metrics() → { acuity, distanceM, ppi } → текущие острота/дистанция/PPI
//   acuityToSizePx(acuity, distanceM, ppi) → px (по умолчанию — VissortCore)
//   render(visual)                         → показать { html, bg:{r,g,b}, size, kind }
//   hide()                                 → скрыть стимул
//   voice(key)                             → озвучка (может отсутствовать)
//   save(result)                           → запись результата (может отсутствовать)
//   onEvent(type, payload)                 → события движка (может отсутствовать)
//   canShow(rawNode) → bool                → «можно показывать?» (может отсутствовать; false → ретрай)
//   retryMs → мс                           → пауза между ретраями canShow (по умолчанию 500)
//
// События: node-started, stimulus, frame-end, step-finished, no-answer, no-answers,
// series-finished, special-node, special-finished, held, paused, resumed, stopped,
// session-finished.
//
// Движок чистый: ни DOM, ни собственных таймеров — всё время и весь ввод-вывод
// приходят от хоста. Поэтому он одинаково работает в браузере и в Node-тестах.
// Загружать ПОСЛЕ vissort-core.js и vissort-stimulus.js.
// ============================================================
(function (global) {
    'use strict';

    var PHASE = {
        IDLE: 'idle',
        WAIT: 'wait', // ожидание перед показом: «Задержка 1», пауза между шагами, ретрай canShow
        DELAY: 'delay', // «Задержка 1» кадра ЖС: стимул уже на экране (t = 0)
        ANIM: 'anim', // переход кадра ЖС: t идёт 0 → 1
        SHOW: 'show', // стимул на экране, идёт окно показа/ответа
        PAUSED: 'paused',
        DONE: 'done'
    };

    var DIR_FALLBACK = {
        up: '\u0432\u0432\u0435\u0440\u0445',
        down: '\u0432\u043d\u0438\u0437',
        left: '\u0432\u043b\u0435\u0432\u043e',
        right: '\u0432\u043f\u0440\u0430\u0432\u043e'
    };

    function dirList() {
        var c = global.VissortCore;
        var d = (c && c.DIR) || DIR_FALLBACK;
        return [d.up, d.down, d.left, d.right];
    }

    // Порог «серия успешна» по размеру серии — из ядра (как в плеере пациента).
    function defaultThreshold(size) {
        var c = global.VissortCore;
        if (c && typeof c.getThreshold === 'function') return c.getThreshold(size);
        return Math.ceil((size || 0) / 2);
    }

    // ==================== НОРМАЛИЗАЦИЯ ПРОГРАММЫ ====================
    // Программа — то, что умеет играть движок. Два формата на входе:
    //   • граф:   { nodes: [...], connections: [{fromId, outcome, toId}], startId? };
    //   • плоский: { params: {...} } или сам узел (сценарий пациента без графа).
    // На выходе — один формат: nodes (по id) + links + start.
    function normalizeNode(raw) {
        raw = raw || {};
        var p = raw.params || {};
        var dyn = p.stimulusDynamic || raw.stimulusDynamic || null;
        // «Особый» узел играет сам хост (сравнение, чтение, живой стимул пациента):
        // движок только сообщает 'special-node' и ждёт specialDone().
        var special = raw.special === true;
        // Кадры ЖС есть у узла, открытого в инспекторе, всегда; играются они только
        // при active === true. Стартовый кадр (frames[0]) нужен и БЕЗ «Динамики»:
        // «Динамика» добавляет только временное изменение значений, а картинка
        // статики — ровно стартовый вид кадра (см. viewFrame / paintStatic).
        var dynFrames =
            !special && dyn && Array.isArray(dyn.frames) && dyn.frames.length > 0 ? dyn.frames : null;
        var frames = dynFrames && dyn.active === true ? dynFrames : null;
        var dirs = dirList();
        return {
            id: String(raw.id != null ? raw.id : 'node'),
            type: raw.nodeType || raw.type || 'STIMULUS',
            isStart: raw.isStart === true,
            special: special,
            seriesSize: raw.seriesSize || 6,
            // сколько серий играется подряд на одном узле (граф пациента: node.seriesCount)
            seriesTotal: raw.seriesTotal != null ? Math.max(1, parseInt(raw.seriesTotal, 10) || 1) : 1,
            // порог «серия успешна» (по умолчанию — VissortCore.getThreshold)
            seriesThreshold: raw.seriesThreshold != null ? raw.seriesThreshold : null,
            requireAnswer: raw.requireAnswer != null ? raw.requireAnswer === true : raw.isActive !== false,
            directionMode:
                raw.directionMode === 'fixed' || raw.directionMode === 'random'
                    ? raw.directionMode
                    : raw.isActive === false
                      ? 'fixed'
                      : 'random',
            fixedDirection: raw.stimDirectionFixed || dirs[0],
            // статика: «Показ» и «Ожидание ответа»; явные durationMs/responseMs — в мс
            durationMs:
                raw.durationMs != null ? raw.durationMs : (raw.duration != null ? raw.duration : 5) * 1000,
            responseMs:
                raw.responseMs != null ? raw.responseMs : (raw.response != null ? raw.response : 0) * 1000,
            // паузы вокруг шага (мс): перед показом и после шага/серии
            delay1Ms: raw.delay1Ms != null ? Math.max(0, raw.delay1Ms) : 0,
            delay2Ms: raw.delay2Ms != null ? Math.max(0, raw.delay2Ms) : 0,
            // таймаут не закрывает шаг: он повторяется, пока не будет ответа
            retryOnTimeout: raw.retryOnTimeout === true,
            frames: frames,
            // Вид статики: стартовый кадр ЖС (t = 0) — первый кадр блока «Живой
            // стимул», тот же, что играет первый шаг серии с «Динамикой».
            viewFrame: dynFrames ? dynFrames[0] : null,
            acuity: raw.stimAcuity != null ? raw.stimAcuity : 1.0,
            distanceM: raw.stimDistance != null ? raw.stimDistance : 1,
            ppi: raw.stimPPI != null ? raw.stimPPI : null,
            raw: raw
        };
    }

    function normalizeProgram(src) {
        src = src || {};

        // Граф: список узлов + связи.
        if (Array.isArray(src.nodes) && src.nodes.length > 0) {
            var nodes = {};
            src.nodes.forEach(function (raw) {
                var n = normalizeNode(raw);
                nodes[n.id] = n;
            });
            var links = [];
            (src.connections || []).forEach(function (c) {
                if (c && c.fromId != null && c.toId != null) {
                    links.push({
                        from: String(c.fromId),
                        outcome: c.outcome != null ? c.outcome : null,
                        to: String(c.toId)
                    });
                }
            });
            var start = src.startId != null ? String(src.startId) : null;
            if (start == null) {
                for (var i = 0; i < src.nodes.length; i++) {
                    if (src.nodes[i] && src.nodes[i].isStart) {
                        start = String(src.nodes[i].id);
                        break;
                    }
                }
            }
            if (start == null) start = String(src.nodes[0].id);
            return { kind: 'graph', nodes: nodes, links: links, start: start };
        }

        // Плоский сценарий: один «узел» без переходов. Параметры сценария
        // (params) и сам объект сливаются в один узел.
        var flatRaw = src.params ? Object.assign({}, src.params, src) : src;
        if (flatRaw.id == null) flatRaw.id = 'flat';
        var flatNode = normalizeNode(flatRaw);
        var flatNodes = {};
        flatNodes[flatNode.id] = flatNode;
        return { kind: 'flat', nodes: flatNodes, links: [], start: flatNode.id };
    }

    // ==================== ДВИЖОК ====================
    function create(opts) {
        opts = opts || {};
        var host = opts.host || {};
        var program = normalizeProgram(opts.program || opts);

        var st = {
            phase: PHASE.IDLE,
            nodeId: null,
            seriesStep: 0,
            seriesIndex: 0,
            seriesCorrect: 0,
            seriesNoAnswer: 0,
            direction: null,
            lastDirection: null
        };

        var node = null; // текущий нормализованный узел
        var pending = null; // единственный таймер фазы { id, fn, startedAt, remaining }
        var anim = null; // кадр ЖС в работе { frame, startAt, durationMs, elapsed, responseMs }
        var rafId = null;
        var step = null; // состояние шага { shownAt, answeredAt, answer, frame }
        var paused = null; // { phase } — фаза до паузы
        var waitFn = null; // продолжение, отложенное до таймера/возврата с паузы
        var waitMs = 0;
        var waitSlot = null; // слот ожидания для окна таймингов: 'delay1' | 'delay2' | null

        // ---- служебное ----
        function now() {
            return host.now ? host.now() : 0;
        }
        function emit(type, payload) {
            if (host.onEvent) host.onEvent(type, payload || {});
        }
        function schedule(fn, ms) {
            unschedule();
            pending = {
                fn: fn,
                startedAt: now(),
                remaining: Math.max(0, ms || 0),
                total: Math.max(0, ms || 0),
                id: null
            };
            pending.id = host.schedule(function () {
                var p = pending;
                pending = null;
                if (p && p.fn) p.fn();
            }, pending.remaining);
        }
        function unschedule() {
            if (pending && pending.id != null && host.cancel) host.cancel(pending.id);
            if (pending) pending.id = null;
        }
        function raf(fn) {
            rafId = host.raf(fn);
            return rafId;
        }
        function cancelRaf() {
            if (rafId != null && host.cancelRaf) host.cancelRaf(rafId);
            rafId = null;
        }

        // ---- таймлайн шага (окно таймингов плеера) ----
        // getState().timing показывает, какая часть шага идёт СЕЙЧАС и сколько в ней
        // осталось: { slot, remainingMs, totalMs }, где slot — 'delay1' | 'show' |
        // 'response' | 'delay2' (те же «Задержка 1 / Показ / Ожидание ответа /
        // Задержка 2», что в инспекторе). Время берётся от now() хоста, поэтому
        // окно обновляется в реальном времени без единого лишнего таймера:
        // границы слотов известны с начала шага (step.timeline), а «Задержка 2» —
        // это ожидание goWait(..., 'delay2') между шагами.
        function makeTimeline(t0, parts) {
            var tl = [];
            var at = t0;
            (parts || []).forEach(function (p) {
                var ms = Math.max(0, p && p.ms ? p.ms : 0);
                if (ms > 0) tl.push({ slot: p.slot, from: at, to: at + ms });
                at += ms;
            });
            return tl;
        }
        function slotAt(tl, t) {
            if (!tl || !tl.length) return null;
            for (var i = 0; i < tl.length; i++) {
                if (t < tl[i].to) {
                    return {
                        slot: tl[i].slot,
                        remainingMs: Math.max(0, tl[i].to - Math.max(t, tl[i].from)),
                        totalMs: tl[i].to - tl[i].from
                    };
                }
            }
            var last = tl[tl.length - 1];
            return { slot: last.slot, remainingMs: 0, totalMs: last.to - last.from };
        }
        function timingNow() {
            if (st.phase === PHASE.PAUSED && paused && paused.timing) return paused.timing;
            var t = now();
            if (step && step.timeline) {
                var s = slotAt(step.timeline, t);
                if (s) return s;
            }
            if (pending && waitSlot) {
                return {
                    slot: waitSlot,
                    remainingMs: Math.max(0, pending.remaining - (t - pending.startedAt)),
                    totalMs: pending.total != null ? pending.total : pending.remaining
                };
            }
            return null;
        }

        // ---- направление показа ----
        function pickDirection(n) {
            if (n.directionMode === 'fixed') return n.fixedDirection;
            var dirs = dirList();
            var rnd = host.random || Math.random;
            var d = dirs[0];
            for (var i = 0; i < 8; i++) {
                d = dirs[Math.floor(rnd() * dirs.length) % dirs.length];
                if (d !== st.lastDirection) break;
            }
            return d;
        }

        // ---- размер ----
        function sizePx(n) {
            var m = (host.metrics && host.metrics()) || {};
            var dist = m.distanceM != null ? m.distanceM : n.distanceM;
            var ppi = m.ppi != null ? m.ppi : n.ppi != null ? n.ppi : 96;
            var acuity = m.acuity != null ? m.acuity : n.acuity;
            if (host.acuityToSizePx) return host.acuityToSizePx(acuity, dist, ppi);
            return global.VissortStimulus.baseSizePx(acuity, dist, ppi);
        }

        // ---- рисование ----
        function viewFill(view) {
            return global.VissortStimulus.fillFromBg(
                { r: view.bgR, g: view.bgG, b: view.bgB },
                view.bgBrightness
            );
        }
        function paint(view) {
            var svg = global.VissortCore.getStimulusSVG(view, sizePx(node));
            host.render({
                html: svg.html,
                bg: viewFill(view),
                size: svg.size,
                kind: view.stimType,
                dynamic: !!step && !!step.frame
            });
        }
        function paintFrame(frame, t) {
            var view = global.VissortStimulus.resolveView(node.raw, frame, t, st.direction);
            paint(view);
        }
        // Вид без «Динамики»: ровно стартовый вид кадра ЖС (t = 0), тот же расчёт,
        // что у первого кадра перехода. «Динамика» добавляет только временное
        // изменение значений переменных, поэтому картинка (цвет, яркость, масштаб,
        // фон) при вкл и выкл галочке одна и та же — даже если цвета/яркости узла
        // разошлись с кадром (старые данные, импорт, ручная правка).
        function paintStatic() {
            paint(global.VissortStimulus.resolveView(node.raw, node.viewFrame, 0, st.direction));
        }

        // ---- отложенное продолжение ----
        // Отложить продолжение на ms: ms <= 0 — сразу (без таймера), иначе таймером.
        // Если хост поставил паузу (в т.ч. прямо в обработчике события), продолжение
        // запоминается и запустится из resume(). slot — метка паузы для окна
        // таймингов ('delay1' / 'delay2' / null).
        function goWait(fn, ms, slot) {
            waitFn = fn || null;
            waitMs = Math.max(0, ms || 0);
            waitSlot = slot || null;
            if (st.phase === PHASE.PAUSED) {
                if (paused) paused.phase = PHASE.WAIT;
                return;
            }
            if (st.phase === PHASE.DONE) {
                waitFn = null;
                return;
            }
            if (waitMs === 0) {
                waitFn = null;
                if (fn) fn();
                return;
            }
            st.phase = PHASE.WAIT;
            schedule(function () {
                var f = waitFn;
                waitFn = null;
                if (f) f();
            }, waitMs);
        }

        // ---- переходы по графу ----
        function findLink(fromId, outcome) {
            var key = outcome === 'correct' || outcome === 'wrong' ? outcome : 'timeout';
            var link = null;
            program.links.forEach(function (l) {
                if (!link && l.from === fromId && l.outcome === key) link = l;
            });
            if (!link) {
                program.links.forEach(function (l) {
                    if (!link && l.from === fromId && (l.outcome == null || l.outcome === '')) link = l;
                });
            }
            return link && program.nodes[link.to] ? link : null;
        }

        // ---- шаги серии ----
        function startNode(id) {
            node = program.nodes[String(id)];
            if (!node) {
                finish('no-node');
                return;
            }
            st.nodeId = node.id;
            st.seriesStep = 0;
            st.seriesIndex = 0;
            st.seriesCorrect = 0;
            st.seriesNoAnswer = 0;
            emit('node-started', {
                nodeId: node.id,
                type: node.type,
                special: node.special,
                seriesSize: node.seriesSize,
                seriesTotal: node.seriesTotal
            });
            if (st.phase === PHASE.DONE) return;
            if (node.special) {
                // Узел играет хост (сравнение / чтение / ЖС): движок ждёт specialDone().
                waitFn = null;
                waitMs = 0;
                waitSlot = null;
                st.phase = PHASE.WAIT;
                emit('special-node', { nodeId: node.id, type: node.type });
                return;
            }
            // «Задержка 1»: по умолчанию — пауза пустого экрана перед узлом (пациент).
            // Хост может попросить держать её ВНУТРИ шага стартовым видом
            // (`host.delay1HoldsView`) — тогда перед каждым шагом на экране стоит
            // стартовый вид delay1Ms: так работает ▶ редактора (одинаково с «Динамикой»
            // и без неё), и «Задержка 1» не теряется на 2-м и следующих шагах серии.
            goWait(playStep, host.delay1HoldsView ? 0 : node.delay1Ms, 'delay1');
        }

        function playStep() {
            if (st.phase === PHASE.DONE) return;
            if (!node) return;
            // Хост может попросить подождать (потеря лица, ожидание стабилизации).
            if (host.canShow && host.canShow(node.raw) === false) {
                goWait(playStep, host.retryMs != null ? host.retryMs : 500);
                return;
            }
            if (st.seriesStep >= node.seriesSize) return finishSeries(null);
            st.direction = pickDirection(node);
            st.lastDirection = st.direction;
            step = { shownAt: now(), answeredAt: null, answer: null, frame: null };
            if (host.voice) host.voice('look');
            if (node.frames) playDynamicStep();
            else playStaticStep();
        }

        // Статика: показать → ждать ответ до «Показ + Ожидание ответа».
        // С `host.delay1HoldsView` стартовый вид (он же статичный) стоит на экране
        // ещё и «Задержку 1» — как стартовый вид кадра ЖС: экранное время шага
        // одинаковое с «Динамикой» и без неё (Задержка 1 → Показ → Ожидание ответа).
        // Картинка — стартовый вид кадра ЖС (paintStatic) и за весь шаг не меняется:
        // без «Динамики» значений переменных никто не меняет.
        function playStaticStep() {
            st.phase = PHASE.SHOW;
            var hold = host.delay1HoldsView ? node.delay1Ms : 0;
            // Таймлайн шага: стартовый вид (Задержка 1) → показ → ожидание ответа.
            // Один таймер на весь шаг, поэтому границы слотов считаем от его старта.
            step.timeline = makeTimeline(now(), [
                { slot: 'delay1', ms: hold },
                { slot: 'show', ms: node.durationMs },
                { slot: 'response', ms: node.responseMs }
            ]);
            paintStatic();
            emit('stimulus', { nodeId: st.nodeId, direction: st.direction, t: 0, dynamic: false });
            schedule(
                function () {
                    finishStep('timeout');
                },
                hold + node.durationMs + node.responseMs
            );
        }

        // Тайминги шага ЖС. Хост ▶ редактора просит брать их из мс-полей узла
        // (host.frameTimingFromNode: «Тайминги кадра (с)» инспектора →
        // app-player.frameTimingMs) — тогда «Задержка 1 / Показ / Ожидание ответа»
        // одни и те же при вкл и выкл «Динамике»: статика и ЖС-кадр играют по одному
        // источнику (у многошкального узла у frames[1..] свой lifecycle, а «Показ»
        // короче старых анимаций узла в ЖС-режиме не удлинялся). Без флага
        // (плеер пациента) — как раньше: frame.lifecycle самого кадра.
        function stepTiming(frame) {
            if (host.frameTimingFromNode && node && node.delay1Ms != null) {
                return { delay1Ms: node.delay1Ms, durationMs: node.durationMs, responseMs: node.responseMs };
            }
            return global.VissortStimulus.frameTiming(frame);
        }

        // Живой стимул: «Задержка 1» → переход кадра (t: 0 → 1) → окно ответа.
        function playDynamicStep() {
            var frames = node.frames;
            var frame = frames[st.seriesStep % frames.length];
            step.frame = frame;
            var tm = stepTiming(frame);
            // Таймлайн шага ЖС: стартовый вид (Задержка 1) → переход (Показ) →
            // окно ответа. Совпадает с таймерами ниже (delay1, длительность анимации,
            // responseMs), поэтому окно таймингов идёт вровень с картинкой.
            step.timeline = makeTimeline(now(), [
                { slot: 'delay1', ms: tm.delay1Ms },
                { slot: 'show', ms: tm.durationMs },
                { slot: 'response', ms: tm.responseMs }
            ]);
            st.phase = PHASE.DELAY;
            paintFrame(frame, 0);
            emit('stimulus', {
                nodeId: st.nodeId,
                direction: st.direction,
                t: 0,
                dynamic: true,
                frameIndex: st.seriesStep % frames.length
            });
            if (tm.delay1Ms > 0) {
                schedule(function () {
                    startAnim(frame, tm);
                }, tm.delay1Ms);
            } else {
                startAnim(frame, tm);
            }
        }

        function startAnim(frame, tm) {
            st.phase = PHASE.ANIM;
            anim = {
                frame: frame,
                startAt: now(),
                durationMs: tm.durationMs,
                elapsed: 0,
                responseMs: tm.responseMs
            };
            animTick();
        }

        function animTick() {
            if (st.phase !== PHASE.ANIM || !anim) return;
            var t = Math.min(1, Math.max(0, (now() - anim.startAt) / anim.durationMs));
            paintFrame(anim.frame, t);
            if (t < 1) {
                raf(animTick);
                return;
            }
            rafId = null;
            st.phase = PHASE.SHOW;
            emit('frame-end', { nodeId: st.nodeId, direction: st.direction, t: 1 });
            if (anim.responseMs > 0) {
                schedule(function () {
                    finishStep('timeout');
                }, anim.responseMs);
            } else {
                finishStep('timeout');
            }
        }

        // ---- завершение шага/серии/сессии ----
        function finishStep(outcome) {
            unschedule();
            cancelRaf();
            if (host.hide) host.hide();

            var rt = step && step.answeredAt != null ? step.answeredAt - step.shownAt : null;
            var result = {
                nodeId: st.nodeId,
                seriesStep: st.seriesStep,
                direction: st.direction,
                answer: step ? step.answer : null,
                outcome: outcome,
                isCorrect: outcome === 'correct',
                reactionTimeMs: rt
            };
            if (host.save) host.save(result);
            emit('step-finished', result);

            anim = null;
            step = null;
            if (st.phase === PHASE.DONE) return;

            // «Повтор без ответа» (пациент): таймаут не закрывает шаг — он играется заново.
            if (node.retryOnTimeout && outcome === 'timeout') {
                st.seriesNoAnswer++;
                emit('no-answer', {
                    nodeId: st.nodeId,
                    seriesStep: st.seriesStep,
                    seriesSize: node.seriesSize,
                    noAnswer: st.seriesNoAnswer
                });
                // Полная серия без единого ответа — движок сам ставит паузу.
                if (st.seriesStep === 0 && st.seriesNoAnswer >= node.seriesSize) {
                    emit('no-answers', { nodeId: st.nodeId, seriesSize: node.seriesSize });
                    pause();
                    goWait(playStep, node.delay2Ms, 'delay2');
                    return;
                }
                goWait(playStep, node.delay2Ms, 'delay2');
                return;
            }

            if (outcome === 'correct') st.seriesCorrect++;
            st.seriesStep++;
            if (st.seriesStep >= node.seriesSize) finishSeries(outcome);
            else goWait(playStep, node.delay2Ms, 'delay2');
        }

        function finishSeries(outcome) {
            var threshold =
                node.seriesThreshold != null ? node.seriesThreshold : defaultThreshold(node.seriesSize);
            emit('series-finished', {
                nodeId: st.nodeId,
                seriesIndex: st.seriesIndex,
                seriesTotal: node.seriesTotal,
                seriesSize: node.seriesSize,
                seriesCorrect: st.seriesCorrect,
                seriesNoAnswer: st.seriesNoAnswer,
                threshold: threshold,
                ok: st.seriesCorrect >= threshold,
                allNoAnswers: st.seriesCorrect === 0 && st.seriesNoAnswer >= node.seriesSize,
                outcome: outcome || null
            });
            if (st.phase === PHASE.DONE) return;

            // Следующая серия того же узла (граф пациента: node.seriesCount).
            if (st.seriesIndex + 1 < node.seriesTotal) {
                st.seriesIndex++;
                st.seriesStep = 0;
                st.seriesCorrect = 0;
                st.seriesNoAnswer = 0;
                goWait(playStep, node.delay2Ms, 'delay2');
                return;
            }

            if (program.kind !== 'graph') return finish('series-finished');

            // Ветка графа по исходу серии.
            var link = findLink(st.nodeId, outcome);
            if (link)
                return goWait(function () {
                    startNode(link.to);
                }, 0);
            finish('end-of-graph');
        }

        function finish(reason) {
            unschedule();
            cancelRaf();
            waitFn = null;
            waitMs = 0;
            waitSlot = null;
            anim = null;
            step = null;
            st.phase = PHASE.DONE;
            if (host.hide) host.hide();
            emit('session-finished', { reason: reason || null });
        }

        // ==================== ПУБЛИЧНОЕ API ====================
        function start(id) {
            if (st.phase === PHASE.PAUSED) stop();
            if (id != null) program.start = String(id);
            st.phase = PHASE.IDLE;
            st.seriesStep = 0;
            st.seriesIndex = 0;
            st.seriesCorrect = 0;
            st.seriesNoAnswer = 0;
            st.lastDirection = null;
            anim = null;
            step = null;
            paused = null;
            waitFn = null;
            waitMs = 0;
            waitSlot = null;
            startNode(program.start);
            return engine;
        }

        // Ответ пациента/редактора: значение = направление ('вверх', …).
        // Принимается в любой активной фазе шага (статика, задержка, переход).
        function answer(value) {
            if (st.phase === PHASE.IDLE || st.phase === PHASE.PAUSED || st.phase === PHASE.DONE) return false;
            if (!node || !node.requireAnswer) return false;
            if (!step || step.answeredAt != null) return false;
            step.answer = value;
            step.answeredAt = now();
            finishStep(value === st.direction ? 'correct' : 'wrong');
            return true;
        }

        function pause() {
            if (st.phase === PHASE.IDLE || st.phase === PHASE.PAUSED || st.phase === PHASE.DONE) return false;
            // Слот с остатком на момент паузы — окно таймингов замирает вместе с шагом.
            paused = { phase: st.phase, at: now(), timing: timingNow() };
            if (pending) {
                if (pending.id != null && host.cancel) host.cancel(pending.id);
                pending.id = null;
                pending.remaining = Math.max(0, pending.remaining - (now() - pending.startedAt));
            }
            if (anim) {
                anim.elapsed = Math.max(0, now() - anim.startAt);
                cancelRaf();
            }
            st.phase = PHASE.PAUSED;
            emit('paused', { phase: paused.phase });
            return true;
        }

        function resume() {
            if (st.phase !== PHASE.PAUSED || !paused) return false;
            var pausedAt = paused.at != null ? paused.at : now();
            st.phase = paused.phase;
            paused = null;
            // Таймлайн шага сдвигается на длительность паузы: слот и остаток в окне
            // таймингов продолжают с того же места, что и таймеры/анимация.
            var shift = Math.max(0, now() - pausedAt);
            if (step && step.timeline && shift > 0) {
                step.timeline.forEach(function (seg) {
                    seg.from += shift;
                    seg.to += shift;
                });
            }
            if (pending) {
                pending.startedAt = now();
                pending.id = host.schedule(function () {
                    var p = pending;
                    pending = null;
                    if (p && p.fn) p.fn();
                }, pending.remaining);
            }
            if (anim && st.phase === PHASE.ANIM) {
                anim.startAt = now() - anim.elapsed;
                animTick();
            } else if (node && step) {
                // Хост вправе скрыть стимул на паузе (событие 'paused'), поэтому
                // возврат рисует движок сам: «Задержка 1» — стартовый вид (t = 0),
                // окно показа — последний кадр ЖС (t = 1) или статику узла.
                if (step.frame) paintFrame(step.frame, st.phase === PHASE.SHOW ? 1 : 0);
                else paintStatic();
            }
            // Пауза застала «ожидание» (перед показом / после шага / у особого узла) —
            // продолжаем отложенное действие.
            if (st.phase === PHASE.WAIT && !pending && waitFn) {
                var f = waitFn;
                waitFn = null;
                if (waitMs > 0) {
                    schedule(function () {
                        if (f) f();
                    }, waitMs);
                } else if (f) {
                    f();
                }
            }
            emit('resumed', { phase: st.phase });
            return true;
        }

        // Особый узел отыгран хостом (сравнение / чтение / ЖС) — идём дальше по связи.
        function specialDone(outcome) {
            if (st.phase === PHASE.DONE || st.phase === PHASE.IDLE || !node || !node.special) return false;
            emit('special-finished', { nodeId: st.nodeId, type: node.type, outcome: outcome || null });
            if (st.phase === PHASE.DONE) return true;
            if (program.kind !== 'graph') {
                finish('series-finished');
                return true;
            }
            var link = findLink(st.nodeId, null);
            if (link) {
                goWait(function () {
                    startNode(link.to);
                }, 0);
                return true;
            }
            finish('end-of-graph');
            return true;
        }

        // Прервать показ без записи результата (камера: лицо потеряно, отклонение).
        // Таймеры/анимация снимаются, стимул скрывается; продолжение — replay().
        function hold() {
            if (st.phase === PHASE.IDLE || st.phase === PHASE.PAUSED || st.phase === PHASE.DONE) return false;
            unschedule();
            cancelRaf();
            anim = null;
            step = null;
            waitFn = null;
            waitMs = 0;
            waitSlot = null;
            if (host.hide) host.hide();
            st.phase = PHASE.WAIT;
            emit('held', { nodeId: st.nodeId });
            return true;
        }

        // Переиграть текущий шаг с начала (после hold() или возврата с камеры).
        function replay() {
            if (st.phase === PHASE.IDLE || st.phase === PHASE.PAUSED || st.phase === PHASE.DONE) return false;
            if (!node || node.special) return false;
            unschedule();
            cancelRaf();
            anim = null;
            step = null;
            waitFn = null;
            waitMs = 0;
            waitSlot = null;
            st.phase = PHASE.WAIT;
            playStep();
            return true;
        }

        function stop() {
            unschedule();
            cancelRaf();
            if (host.hide) host.hide();
            anim = null;
            step = null;
            paused = null;
            waitFn = null;
            waitMs = 0;
            waitSlot = null;
            node = null;
            st.phase = PHASE.DONE;
            emit('stopped', {});
            return engine;
        }

        function getState() {
            return {
                phase: st.phase,
                nodeId: st.nodeId,
                seriesStep: st.seriesStep,
                seriesSize: node ? node.seriesSize : null,
                seriesIndex: st.seriesIndex,
                seriesTotal: node ? node.seriesTotal : null,
                seriesCorrect: st.seriesCorrect,
                seriesNoAnswer: st.seriesNoAnswer,
                direction: st.direction,
                lastDirection: st.lastDirection,
                special: node ? !!node.special : false,
                kind: program.kind,
                // Что идёт прямо сейчас: { slot, remainingMs, totalMs } | null.
                // slot: 'delay1' | 'show' | 'response' | 'delay2' — см. timingNow().
                timing: timingNow()
            };
        }

        var engine = {
            program: program,
            phases: PHASE,
            start: start,
            stop: stop,
            pause: pause,
            resume: resume,
            answer: answer,
            hold: hold,
            replay: replay,
            specialDone: specialDone,
            getState: getState
        };
        return engine;
    }

    global.PlayerEngine = {
        version: 1,
        phases: PHASE,
        create: create,
        normalizeProgram: normalizeProgram,
        normalizeNode: normalizeNode
    };
})(typeof window !== 'undefined' ? window : globalThis);
