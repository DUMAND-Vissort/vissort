// Тесты граф-режима плеера пациента (player-graph.js) как хоста PlayerEngine.
// Настоящие ядро/стимул/движок + заглушки PlayerState/PlayerSingle/чтения:
// проверяем, что очередь графа играется движком (показ, повтор по таймауту,
// серии, особые узлы, пауза/удержание) и что легаси-состояние PS ведётся верно.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSandbox } from './helpers/sandbox.mjs';

function stimNode(over = {}) {
    return Object.assign(
        {
            id: 'a',
            nodeType: 'STIMULUS',
            isActive: true,
            isStart: false,
            stimType: 'LETTER_E',
            stimAcuity: 1,
            stimDistance: 1,
            stimPPI: 96,
            duration: 1000,
            response: 0,
            delay2: 500,
            seriesSize: 2,
            seriesCount: 1,
            params: {}
        },
        over
    );
}

function makeGraph() {
    const sb = createSandbox({ now: 0 });
    sb.loadCore().loadStimulus().loadEngine().load('player-graph.js');

    const logs = {
        displays: [],
        saves: [],
        hides: 0,
        counters: 0,
        paused: 0,
        statuses: [],
        stopped: 0,
        compareRounds: 0,
        readingStarts: [],
        readingHidden: 0
    };

    const PS = {
        playerRunning: true,
        isPaused: false,
        graphActive: true,
        phaseTimers: [],
        gNodes: [],
        gConnections: [],
        gQueue: [],
        gIndex: 0,
        gCurrentNodeId: null,
        gCurrentCompareNode: null,
        gNodeAcuityCurrent: 1,
        completedSeries: 0,
        successfulSeries: 0,
        failedSeries: 0,
        seriesCorrect: 0,
        seriesIncorrect: 0,
        seriesNoAnswer: 0,
        seriesStep: 0,
        noAnswerSeriesStreak: 0,
        responsePhaseActive: false,
        responseStartTime: 0,
        currentSize: 0,
        currentShowTimer: null,
        lastResponse: null,
        lastDirection: null,
        currentCorrectDirection: null,
        currentCompareAnswer: null,
        _answerBlocked: false,
        _waitingStable: false,
        _readingFinishGuard: false,
        screenPPI: 96,
        curDistanceM: 1
    };
    sb.sandbox.PlayerState = PS;

    sb.sandbox.PlayerReadingMode = {
        start: function (opts) {
            logs.readingStarts.push(opts);
            PS._readingTimerId = sb.schedule(function () {
                PS._readingTimerId = null;
                if (typeof opts.onFinish === 'function') opts.onFinish();
            }, opts.duration);
        },
        hideDOM: function () {
            logs.readingHidden++;
        }
    };

    const PG = sb.sandbox.PlayerGraph;
    PG.setCallbacks({
        displayStimulus: function (html, bg) {
            logs.displays.push({ html: html, bg: bg });
        },
        hideStimulus: function () {
            logs.hides++;
        },
        updateCounters: function () {
            logs.counters++;
        },
        saveResult: function (nodeId, rt, ok) {
            logs.saves.push({ nodeId: nodeId, rt: rt, ok: ok });
        },
        pauseTraining: function () {
            logs.paused++;
            PS.isPaused = true;
            PG.pause();
        },
        stopPlayer: function () {
            logs.stopped++;
            PS.playerRunning = false;
            PG.stop();
        },
        showStatus: function (title, sub) {
            logs.statuses.push({ title: title, sub: sub });
        },
        showDirectionComparison: function () {
            logs.compareRounds++;
            PS.currentCompareAnswer = true;
        }
    });

    return { sb, PG, PS, logs };
}

const DIRS = ['вверх', 'вниз', 'влево', 'вправо'];

function answerCorrect(PG) {
    PG.handleGraphDirectionAnswer(PG.getEngineInfo().direction);
}

function answerWrong(PG) {
    const d = PG.getEngineInfo().direction;
    PG.handleGraphDirectionAnswer(DIRS.find((x) => x !== d));
}

function playTwoNodes(over = {}) {
    const g = makeGraph();
    const a = stimNode(
        Object.assign({ id: 'a', isStart: true, seriesSize: 2, seriesCount: 2, delay2: 500 }, over.a)
    );
    const b = stimNode(Object.assign({ id: 'b', seriesSize: 1, seriesCount: 1, delay2: 300 }, over.b));
    g.PG.startGraphPlay([a, b], [{ fromId: 'a', toId: 'b', outcome: null }], {});
    return Object.assign(g, { a: a, b: b });
}

test('граф играется движком: серии узла, переход по связи, конец графа', () => {
    const g = playTwoNodes();
    // Первый шаг показан сразу на старте движка.
    assert.equal(g.logs.displays.length, 1);
    assert.match(g.logs.displays[0].html, /<svg/);
    assert.equal(g.PS.gCurrentNodeId, 'a');

    // Узел A: 2 шага × 2 серии. Первые три шага — внутри узла A.
    for (let i = 0; i < 3; i++) {
        answerCorrect(g.PG);
        g.sb.advance(500); // задержка 2 между шагами/сериями
    }
    assert.equal(g.logs.displays.length, 4);
    assert.equal(g.logs.saves.length, 3);
    assert.ok(g.logs.saves.every((s) => s.ok === true && s.nodeId === 'a' && s.rt >= 0));
    assert.equal(g.PS.gCurrentNodeId, 'a');
    assert.equal(g.PS.seriesStep, 1);
    assert.equal(g.PG.getEngineInfo().seriesIndex, 1);
    assert.equal(g.PS.gNodeAcuityCurrent, 1);

    // Последний шаг узла A → серия 2 закрыта → движок пошёл по связи на B.
    answerCorrect(g.PG);
    assert.equal(g.PS.gCurrentNodeId, 'b');
    assert.equal(g.PG.getEngineInfo().nodeId, 'g1');
    assert.equal(g.logs.displays.length, 5);
    assert.equal(g.PS.completedSeries, 0); // счётчики сброшены на старте узла B
    assert.equal(g.logs.stopped, 0);

    // Узел B: одна серия из одного шага → конец графа.
    answerCorrect(g.PG);
    assert.equal(g.logs.saves.length, 5);
    assert.equal(g.logs.saves[4].nodeId, 'b');
    assert.equal(g.logs.saves[4].ok, true);
    assert.equal(g.logs.stopped, 1);
    assert.equal(g.logs.statuses.length, 1);
    assert.equal(g.logs.statuses[0].title, 'Граф пройден');
    assert.equal(g.PS.playerRunning, false);
    assert.equal(g.PG.getEngineInfo(), null); // хост отпустил движок (stopPlayer → stop)
});

test('неверный ответ засчитывается в серию и учитывается в счётчиках', () => {
    const g = playTwoNodes({ b: { seriesSize: 1, seriesCount: 1 } });
    answerWrong(g.PG);
    assert.equal(g.logs.saves[0].ok, false);
    assert.equal(g.PS.seriesIncorrect, 1);
    assert.equal(g.PS.seriesStep, 1);
    assert.equal(g.PG.getEngineInfo().seriesStep, 1);
    g.sb.advance(500);
    assert.equal(g.logs.displays.length, 2);
    assert.ok(g.PS.lastDirection);
});

test('таймаут не закрывает шаг: стимул повторяется после задержки 2', () => {
    const g = playTwoNodes({ a: { seriesSize: 2, seriesCount: 1, duration: 1000, delay2: 700 } });
    assert.equal(g.logs.displays.length, 1);
    g.sb.advance(1000);
    // Результат записан как «нет ответа», шаг серии не сдвинут.
    assert.deepEqual(g.sb.plain(g.logs.saves[0]), { nodeId: 'a', rt: null, ok: false });
    assert.equal(g.PS.seriesNoAnswer, 1);
    assert.equal(g.PS.seriesStep, 0);
    assert.equal(g.PG.getEngineInfo().seriesStep, 0);
    assert.equal(g.PG.getEngineInfo().seriesNoAnswer, 1);
    // Повтор — только после delay2.
    assert.equal(g.logs.displays.length, 1);
    g.sb.advance(699);
    assert.equal(g.logs.displays.length, 1);
    g.sb.advance(1);
    assert.equal(g.logs.displays.length, 2);
    assert.equal(g.PS.responsePhaseActive, true);
    // Ответ после повтора закрывает шаг как обычно.
    answerCorrect(g.PG);
    assert.equal(g.logs.saves.length, 2);
    assert.equal(g.logs.saves[1].ok, true);
    assert.equal(g.PS.seriesStep, 1);
});

test('серия без ответов ставит паузу; resume продолжает с того же места', () => {
    const g = playTwoNodes({ a: { seriesSize: 2, seriesCount: 1, duration: 1000, delay2: 400 } });
    g.sb.advance(1000); // 1-й таймаут
    g.sb.advance(400);
    assert.equal(g.logs.displays.length, 2);
    assert.equal(g.logs.paused, 0);
    g.sb.advance(1000); // 2-й таймаут: шагов с ответом нет → пауза
    assert.equal(g.logs.paused, 1);
    assert.equal(g.PS.isPaused, true);
    assert.equal(g.PG.getEngineInfo().phase, 'paused');
    assert.equal(g.PS.seriesNoAnswer, 0); // сброшен перед паузой
    // На паузе время идёт — новых показов нет.
    g.sb.advance(5000);
    assert.equal(g.logs.displays.length, 2);

    g.PS.isPaused = false;
    assert.equal(g.PG.resume(), true);
    g.sb.advance(400);
    assert.equal(g.logs.displays.length, 3);
    assert.equal(g.PS.responsePhaseActive, true);
    answerCorrect(g.PG);
    g.sb.advance(400);
    assert.equal(g.logs.displays.length, 4);
});

test('узел COMPARE играет модуль, движок ждёт specialDone и идёт дальше', () => {
    const g = makeGraph();
    const c = {
        id: 'c',
        nodeType: 'COMPARE',
        isActive: true,
        isStart: true,
        compareMode: 'direction',
        seriesSize: 1,
        seriesCount: 1,
        delay1: 100,
        delay2: 100,
        duration: 1000,
        params: {}
    };
    const d = stimNode({ id: 'd', seriesSize: 1, seriesCount: 1, delay2: 100 });
    g.PG.startGraphPlay([c, d], [{ fromId: 'c', toId: 'd', outcome: null }], {});

    // Особый узел: движок молчит, раунд сравнения запустится после delay1.
    assert.equal(g.logs.displays.length, 0);
    assert.equal(g.PG.getEngineInfo().special, true);
    assert.equal(g.logs.compareRounds, 0);
    g.sb.advance(100);
    assert.equal(g.logs.compareRounds, 1);
    assert.equal(g.PS.responsePhaseActive, true);

    // Ответ на сравнение закрывает серию узла и пускает движок к узлу d.
    g.PG.handleGraphCompareAnswer(true);
    assert.equal(g.logs.saves.length, 1);
    assert.deepEqual(g.sb.plain(g.logs.saves[0]).nodeId, 'c');
    assert.equal(g.PS.gCurrentNodeId, 'd');
    assert.equal(g.PG.getEngineInfo().nodeId, 'g1');
    assert.equal(g.logs.displays.length, 1);
});

test('узел READING играет PlayerReadingMode, по onFinish движок идёт дальше', () => {
    const g = makeGraph();
    const r = {
        id: 'r',
        nodeType: 'READING',
        isActive: true,
        isStart: true,
        duration: 1000,
        readingDistance: 1
    };
    const d = stimNode({ id: 'd', seriesSize: 1, seriesCount: 1, delay2: 100 });
    g.PG.startGraphPlay([r, d], [{ fromId: 'r', toId: 'd', outcome: null }], {});

    assert.equal(g.logs.readingStarts.length, 1);
    assert.equal(g.logs.readingStarts[0].mode, 'graph');
    assert.equal(g.logs.readingStarts[0].duration, 1000);
    assert.equal(g.logs.displays.length, 0);

    g.sb.advance(999);
    assert.equal(g.PS.gCurrentNodeId, 'r');
    g.sb.advance(1);
    assert.equal(g.logs.readingHidden, 1);
    assert.equal(g.PS.gCurrentNodeId, 'd');
    assert.equal(g.logs.displays.length, 1);
});

test('пауза на узле READING: resume перезапускает чтение', () => {
    const g = makeGraph();
    const r = {
        id: 'r',
        nodeType: 'READING',
        isActive: true,
        isStart: true,
        duration: 1000,
        readingDistance: 1
    };
    const d = stimNode({ id: 'd', seriesSize: 1, seriesCount: 1, delay2: 100 });
    g.PG.startGraphPlay([r, d], [{ fromId: 'r', toId: 'd', outcome: null }], {});
    assert.equal(g.logs.readingStarts.length, 1);
    g.sb.advance(400);

    // pauseTraining снимает таймер чтения (он в общем списке phaseTimers).
    g.PG.pause();
    g.PS.phaseTimers.forEach((t) => g.sb.cancel(t));
    g.PS.phaseTimers = [];
    g.sb.advance(5000);
    assert.equal(g.PS.gCurrentNodeId, 'r');

    g.PS.isPaused = false;
    assert.equal(g.PG.resume(), true);
    assert.equal(g.logs.readingStarts.length, 2); // чтение перезапущено
    g.sb.advance(1000);
    assert.equal(g.PS.gCurrentNodeId, 'd');
    assert.equal(g.logs.displays.length, 1);
});

test('пауза на узле COMPARE: resume запускает новый раунд сравнения', () => {
    const g = makeGraph();
    const c = {
        id: 'c',
        nodeType: 'COMPARE',
        isActive: true,
        isStart: true,
        compareMode: 'direction',
        seriesSize: 2,
        seriesCount: 1,
        delay1: 0,
        delay2: 500,
        duration: 1000,
        params: {}
    };
    const d = stimNode({ id: 'd', seriesSize: 1, seriesCount: 1, delay2: 100 });
    g.PG.startGraphPlay([c, d], [{ fromId: 'c', toId: 'd', outcome: null }], {});
    g.sb.advance(1);
    assert.equal(g.logs.compareRounds, 1);

    // Пауза плеера: таймер раунда снят, фаза ответа погашена.
    g.PG.pause();
    if (g.PS.currentShowTimer) g.sb.cancel(g.PS.currentShowTimer);
    g.PS.currentShowTimer = null;
    g.PS.phaseTimers.forEach((t) => g.sb.cancel(t));
    g.PS.phaseTimers = [];
    g.PS.responsePhaseActive = false;
    g.sb.advance(3000);
    assert.equal(g.logs.compareRounds, 1);
    assert.equal(g.logs.saves.length, 0);

    g.PS.isPaused = false;
    assert.equal(g.PG.resume(), true);
    assert.equal(g.logs.compareRounds, 2);
    assert.equal(g.PS.responsePhaseActive, true);
});

test('holdShow прерывает показ без записи результата, replay проигрывает шаг заново', () => {
    const g = playTwoNodes({ a: { seriesSize: 2, seriesCount: 1, duration: 1000, delay2: 500 } });
    assert.equal(g.logs.displays.length, 1);

    assert.equal(g.PG.holdShow(), true);
    assert.equal(g.logs.hides, 2); // старт узла + удержание показа
    assert.equal(g.PS.responsePhaseActive, false);

    // Пока показ удержан — ни таймаута, ни записи результата.
    g.sb.advance(3000);
    assert.equal(g.logs.saves.length, 0);
    assert.equal(g.logs.displays.length, 1);

    assert.equal(g.PG.replay(), true);
    assert.equal(g.logs.displays.length, 2);
    assert.equal(g.PS.responsePhaseActive, true);
    answerCorrect(g.PG);
    assert.equal(g.logs.saves.length, 1);
    assert.equal(g.logs.saves[0].ok, true);
});

test('камера: показ не идёт до стабилизации (canShow), затем стимул показывается', () => {
    const g = makeGraph();
    g.PS._waitingStable = true;
    const a = stimNode({ id: 'a', isStart: true, seriesSize: 1, seriesCount: 1 });
    g.PG.startGraphPlay([a], [], {});
    assert.equal(g.logs.displays.length, 0);
    g.sb.advance(2000);
    assert.equal(g.logs.displays.length, 0);

    g.PS._waitingStable = false;
    g.sb.advance(500); // шаг ретрая (retryMs)
    assert.equal(g.logs.displays.length, 1);
    assert.equal(g.PS.responsePhaseActive, true);
});

test('пауза снимает таймер показа, resume доигрывает остаток окна', () => {
    const g = playTwoNodes({ a: { seriesSize: 1, seriesCount: 1, duration: 1000, delay2: 100 } });
    assert.equal(g.logs.displays.length, 1);

    g.sb.advance(300);
    assert.equal(g.PG.pause(), true);
    assert.equal(g.PG.getEngineInfo().phase, 'paused');
    g.sb.advance(5000);
    assert.equal(g.logs.saves.length, 0);

    assert.equal(g.PG.resume(), true);
    assert.equal(g.logs.displays.length, 2); // движок сам перерисовал шаг
    assert.equal(g.PS.responsePhaseActive, true);
    g.sb.advance(699);
    assert.equal(g.logs.saves.length, 0);
    g.sb.advance(1); // осталось 700 мс из 1000
    assert.equal(g.logs.saves.length, 1);
    assert.equal(g.logs.saves[0].ok, false);
});

test('невалидный ответ не закрывает шаг и не пишется в результат', () => {
    const g = playTwoNodes({ a: { seriesSize: 2, seriesCount: 1, duration: 1000, delay2: 100 } });
    const marks = [];
    g.sb.sandbox._isAnswerInvalid = function () {
        return 'fast';
    };
    g.sb.sandbox._markAnswerInvalid = function (r) {
        marks.push(r);
    };

    answerCorrect(g.PG);
    assert.equal(marks.length, 1);
    assert.equal(g.logs.saves.length, 0);
    assert.equal(g.PS.responsePhaseActive, false);
    assert.equal(g.PG.getEngineInfo().seriesStep, 0);

    // Повторный ответ до нового показа не принимается.
    g.sb.sandbox._isAnswerInvalid = function () {
        return null;
    };
    answerCorrect(g.PG);
    assert.equal(g.logs.saves.length, 0);

    // Таймаут возвращает показ — и обычный ответ снова работает.
    g.sb.advance(1000);
    g.sb.advance(100);
    assert.equal(g.logs.displays.length, 2);
    answerCorrect(g.PG);
    assert.equal(g.logs.saves.length, 2); // таймаут + верный ответ
    assert.equal(g.logs.saves[1].ok, true);
});
