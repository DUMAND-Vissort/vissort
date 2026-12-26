// ============================================================
// player-invalid-detection.js
// Детекция наклона/отклонения: аннулирование ответов, инвалидация,
// приостановка показа при потере лица или отклонении дистанции.
// Зависит от PlayerState, PlayerDistWarning.
// Вызывает плеер через callbacks (onPlayGraphStimulus,
// onPlayGraphCompareRound, onShowNextStimulus, onGetNode).
// ============================================================
(function (global) {
    'use strict';

    if (!global.PlayerState) {
        throw new Error('[player-invalid-detection] PlayerState not loaded.');
    }
    const PS = global.PlayerState;

    // Callbacks
    let _callbacks = {
        onPlayGraphStimulus: () => {},
        onPlayGraphCompareRound: () => {},
        onShowNextStimulus: () => {},
        onGetNode: () => null
    };
    function setCallbacks(cb) {
        _callbacks = Object.assign({}, _callbacks, cb || {});
    }

    // ==================== Мгновенная отмена стимула ====================
    function _abortCurrentStimulus(reason) {
        if (!PS.playerRunning || PS.isPaused) return;
        if (PS._waitingStable) return;

        VLog.log(
            '[abort] reason=' +
                reason +
                ' (dist=' +
                (PS.curDistanceM != null ? PS.curDistanceM.toFixed(2) : '?') +
                'm)'
        );

        if (PS.currentShowTimer) {
            clearTimeout(PS.currentShowTimer);
            PS.currentShowTimer = null;
        }

        // Freeze animations
        if (window.PlayerAnimation && window.PlayerAnimation.stopAll) {
            window.PlayerAnimation.stopAll();
        }

        // Граф: движок снимает таймер шага без записи результата; возврат —
        // через PlayerGraph.replay() после стабилизации дистанции.
        if (window.PlayerGraph && window.PlayerGraph.holdShow) window.PlayerGraph.holdShow();

        PS.responsePhaseActive = false;
        const rb = document.getElementById('response-buttons');
        if (rb) rb.style.display = 'none';

        PS._answerBlocked = true;
        PS.lastResponse = { answered: false, isCorrect: false, reactionTimeMs: null };
        PS._waitingStable = true;
        PS._stableSince = 0;
        PS._stableBuf = [];
    }

    // ==================== Детекция быстрого наклона ====================
    window._deviationHistory = window._deviationHistory || [];
    window._fastLeanAt = window._fastLeanAt || 0;
    window._invalidAnswerCount = window._invalidAnswerCount || 0;

    const _LEAN_DROP_PCT = 15;              // Порог наклона (%): |deviation| > X → стимул аннулируется.
    const _DEVIATION_HISTORY_MS = 2000;     // Окно скользящей истории отклонений (мс).
    const _LEAN_VELOCITY_PCT = 8;           // Порог скорости наклона (%), при которой срабатывает fast_lean.
    const _LEAN_LOG_INTERVAL_MS = 2000;     // Антиспам: минимальный интервал логирования velocity (мс).
    const _LEAN_LOG_INTERVAL_SLOW_MS = 3000; // Антиспам: интервал логирования при медленном наклоне (мс).
    const _FAST_LEAN_WINDOW_MS = 2000;      // Окно, в котором fast_lean считается актуальным (мс).
    const _DIM_DURATION_MS = 1500;          // Длительность приглушения стимула после наклона (мс).
    const _TOAST_FADE_MS = 1800;            // Тост: начало fade-out (мс).
    const _TOAST_REMOVE_MS = 2200;          // Тост: удаление из DOM (мс).

    function _recordDeviation(pct) {
        if (!PS.playerRunning) return;
        if (PS.isPaused) return;
        var now = performance.now();
        window._deviationHistory.push({ t: now, dev: pct });
        while (
            window._deviationHistory.length &&
            now - window._deviationHistory[0].t > _DEVIATION_HISTORY_MS
        ) {
            window._deviationHistory.shift();
        }
        var _lastH = window._deviationHistory[window._deviationHistory.length - 2];
        if (_lastH) {
            var _vel = Math.abs(pct - _lastH.dev);
            if (_vel > _LEAN_VELOCITY_PCT) {
                window._fastLeanAt = now;
                var _llog = window._lastLeanLogAt || 0;
                if (now - _llog > _LEAN_LOG_INTERVAL_MS) {
                    VLog.warn('[lean] velocity', _vel.toFixed(1) + '%');
                    window._lastLeanLogAt = now;
                }
            }
        }
        if (Math.abs(pct) > _LEAN_DROP_PCT) {
            window._fastLeanAt = now;
            var _lastLeanLogAt = window._lastLeanLogAt || 0;
            if (now - _lastLeanLogAt > _LEAN_LOG_INTERVAL_SLOW_MS) {
                VLog.warn('[lean]', pct.toFixed(1) + '%');
                window._lastLeanLogAt = now;
            }
        }
    }

    function _isAnswerInvalid() {
        if (!PS.playerRunning) return null;
        if (PS.isPaused) return null;
        var now = performance.now();
        try {
            if (PS.curDistanceM != null && PS.camBaseline != null && global.PlayerDistance) {
                // Единый источник: PlayerDistance (15.1.3).
                const r = global.PlayerDistance.check(PS.curDistanceM);
                if (
                    r.status !== 'no-baseline' &&
                    r.status !== 'unknown' &&
                    Math.abs(r.deviationPct) > _LEAN_DROP_PCT
                ) {
                    return r.deviationPct < 0 ? 'fast_lean' : 'off_distance';
                }
            }
        } catch (e) {}
        if (now - window._fastLeanAt < _FAST_LEAN_WINDOW_MS) return 'fast_lean';
        return null;
    }

    function _markAnswerInvalid(reason) {
        window._invalidAnswerCount++;
        var cnt = document.getElementById('cnt-invalid');
        if (cnt) cnt.textContent = window._invalidAnswerCount;
        var msg =
            reason === 'fast_lean'
                ? '⚠️ Ответ не засчитан — резкий наклон'
                : '⚠️ Ответ не засчитан — вернитесь на дистанцию';
        _showInvalidToast(msg);
    }

    function _updateStimulusDim() {
        var now = performance.now();
        var leanAge = now - (window._fastLeanAt || 0);
        var stim = document.getElementById('stim');
        if (!stim) return;
        if (leanAge < _DIM_DURATION_MS) {
            stim.style.opacity = '0.7';
        } else if (stim.style.opacity === '0.7') {
            stim.style.opacity = '';
        }
    }

    function _showInvalidToast(text) {
        var existing = document.getElementById('invalid-toast');
        if (existing) existing.remove();
        var el = document.createElement('div');
        el.id = 'invalid-toast';
        el.textContent = text;
        el.style.cssText =
            'position:fixed;top:80px;left:50%;transform:translateX(-50%);background:rgba(234,88,12,0.95);color:#fff;padding:14px 24px;border-radius:10px;font-size:16px;font-weight:bold;z-index:99999;box-shadow:0 4px 20px rgba(0,0,0,0.5);pointer-events:none;transition:opacity 0.3s;';
        document.body.appendChild(el);
        setTimeout(function () {
            el.style.opacity = '0';
        }, _TOAST_FADE_MS);
        setTimeout(function () {
            if (el.parentNode) el.remove();
        }, _TOAST_REMOVE_MS);
    }

    // ==================== RESUME AFTER STABLE ====================
    function _resumeAfterStable() {
        PS._waitingStable = false;
        PS._answerBlocked = false;
        PS._stableSince = 0;
        PS._stableBuf = [];
        PS._stimulusDistance = PS.curDistanceM;
        VLog.log(
            '[abort] stable at ' +
                (PS.curDistanceM != null ? PS.curDistanceM.toFixed(2) : '?') +
                'm -- resuming'
        );

        var _n = null;
        try {
            _n = _callbacks.onGetNode(PS.gCurrentNodeId);
        } catch (e) {
            _n = null;
        }
        if (_n && PS.gNodes && PS.gNodes.indexOf(_n) !== -1) {
            // Граф: движок и модуль сами знают, что переигрывать (шаг стимула,
            // раунд сравнения, анимацию ЖС) — см. PlayerGraph.replay().
            if (window.PlayerGraph && typeof window.PlayerGraph.replay === 'function') {
                if (window.PlayerGraph.replay()) return;
            }
            if (_n.nodeType === 'COMPARE') _callbacks.onPlayGraphCompareRound(_n);
            else _callbacks.onPlayGraphStimulus(_n);
            return;
        }
        try {
            _callbacks.onShowNextStimulus();
        } catch (e) {
            VLog.warn('[abort] resume flat failed:', e);
        }
    }

    // ==================== EXPORT ====================
    global.PlayerInvalidDetection = {
        setCallbacks,
        _abortCurrentStimulus,
        _resumeAfterStable,
        _recordDeviation,
        _isAnswerInvalid,
        _markAnswerInvalid,
        _updateStimulusDim,
        _showInvalidToast
    };

    VLog.log('[player-invalid-detection] module installed');
})(window);
