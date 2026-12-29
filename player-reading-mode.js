// player-reading-mode.js — режим чтения (UI + логика страниц + события).
// Перенесено из player-runtime.js (§15.1.2 ч.3/7).
// Зависит: VLog (vissort-logger.js), PlayerState (player-state.js),
//          PlayerReading (player-reading.js), PlayerOverlay (player-overlay.js).
(function (global) {
    'use strict';

    function _el(id) { return document.getElementById(id); }
    function _vp() { return _el('reading-viewport'); }
    function _cnt() { return _el('reading-content'); }
    function _tb() { return _el('reading-toolbar'); }
    function _PS() { return global.PlayerState; }

    // Включено ли рабочее поле у текущего чтения (нужно пересчёту при resize окна).
    var _lastFieldOn = true;

    var _callbacks = {
        onFinish: function () {},
        onChangeAcuity: function (delta) {}
    };

    function setCallbacks(cb) {
        _callbacks = Object.assign({}, _callbacks, cb || {});
    }

    // ==================== UI ====================
    function applyReadingFont(p) {
        var cnt = _cnt();
        if (!cnt) return;
        var family = (p.readingFontFamily && p.readingFontFamily.trim()) || 'Segoe UI';
        var safe = family.replace(/['"]/g, '');
        cnt.style.fontFamily = safe.toLowerCase() === 'sivtsev'
            ? "'Sivtsev', 'Segoe UI', sans-serif"
            : "'" + safe + "', 'Segoe UI', Tahoma, sans-serif";
        cnt.style.fontWeight = p.readingFontWeight || 'normal';
        // Межстрочный интервал (множитель line-height) и межзнаковый (десятые доли
        // кегля: 1.0 → 0.1em … 5.0 → 0.5em) — из узла «Чтение» / параметров сценария.
        var lh = p.readingLineHeight || 1.5;
        var ls = p.readingLetterSpacing || 1.0;
        cnt.style.lineHeight = String(lh);
        cnt.style.letterSpacing = Math.round(ls * 10) / 100 + 'em';
        // Ширина текста в процентах от ширины рабочего поля (110% = во всю ширину,
        // 100% по умолчанию = по 5% поля слева и справа). Процент запоминается на
        // элементе — пересчёт колонок идёт и при смене окна, и при смене кегля.
        var VCw = global.VissortCore || {};
        cnt._textWidthPct = VCw.readingTextWidthPct
            ? VCw.readingTextWidthPct(p.readingTextWidth)
            : p.readingTextWidth || 100;
    }

    function setupReadingColumns() {
        var vp = _vp(), cnt = _cnt();
        if (!vp || !cnt) return;
        var VC = global.VissortCore || {};
        if (VC.readingColumns) {
            // Колонки под ширину текста: ширина = поле * pct / 110, поля слева и справа
            // равны (симметрия), шаг колонки = ширина поля (страница = поле).
            VC.readingColumns(vp, cnt, cnt._textWidthPct);
            return;
        }
        var vw = vp.clientWidth;
        if (vw <= 0) return;
        var sp = 80;
        var tw = Math.max(200, vw - sp);
        cnt.style.columnWidth = tw + 'px';
        cnt.style.columnGap = sp + 'px';
    }

    function calcReadingTotalPages() {
        var vp = _vp(), cnt = _cnt();
        if (!vp || !cnt) return 1;
        var W = vp.clientWidth;
        if (W <= 0) return 1;
        return Math.max(1, Math.round(cnt.scrollWidth / W));
    }

    function scrollReadingToPage(page) {
        var vp = _vp(), cnt = _cnt();
        if (!vp || !cnt) return;
        var PS = _PS();
        PS.readingTotalPages = calcReadingTotalPages();
        PS.readingPage = Math.max(0, Math.min(page, PS.readingTotalPages - 1));
        vp.scrollLeft = PS.readingPage * vp.clientWidth;
        var info = _el('reading-page-info');
        if (info) info.textContent = 'Стр. ' + (PS.readingPage + 1) + ' / ' + PS.readingTotalPages;
    }

    function prevReadingPage() {
        var PS = _PS();
        if (PS.readingPage > 0) scrollReadingToPage(PS.readingPage - 1);
    }

    function nextReadingPage() {
        var PS = _PS();
        if (PS.readingPage < PS.readingTotalPages - 1) scrollReadingToPage(PS.readingPage + 1);
    }

    function toggleReadingPause() {
        var PS = _PS();
        var cnt = _cnt();
        PS.readingPaused = !PS.readingPaused;
        var b = _el('reading-play-pause');
        if (PS.readingPaused) {
            if (cnt) cnt.style.opacity = '0';
            if (b) b.textContent = '▶ Чтение';
        } else {
            if (cnt) cnt.style.opacity = '1';
            if (b) b.textContent = '⏸ Пауза';
        }
    }

    // ==================== Обёртки над PlayerReading ====================
    function applyReadingBackground(p) {
        var vp = _vp();
        if (vp && global.PlayerReading) global.PlayerReading.applyBackground(p, vp);
    }

    function startReadingDynamicBg(p) {
        var vp = _vp();
        if (vp && global.PlayerReading) {
            global.PlayerReading.startDynamicBg(p, vp, function () {
                var PS = _PS();
                return PS && PS.readingPaused;
            });
        }
    }

    function stopReadingDynamicBg() {
        if (global.PlayerReading) global.PlayerReading.stopDynamicBg();
    }

    // Рабочее поле чтения — тот же квадрат, что у «Определения»/«Сравнения»
    // (VissortCore.updateFieldBorder: высота зоны минус блок ответов), но рабочий
    // элемент здесь сам #reading-viewport: текст книги живёт в поле, а не во всей
    // зоне. Блок ответов чтения — панель листания #reading-toolbar.
    // Галочка узла «🖼 Показывать границы рабочего поля» (showFieldBorder) прячет
    // только рамку: рабочее поле (квадрат над панелью листания) одно и то же при
    // показанных и скрытых границах (запрос владельца 29.12.2026).
    function applyReadingField(p) {
        var VC = global.VissortCore || {};
        var zone = _el('stim-display'), vp = _vp(), cnt = _cnt(), tb = _tb();
        if (!zone || !vp || !VC.updateFieldBorder) return;
        var on = !p || p.showFieldBorder !== false;
        _lastFieldOn = on;
        VC.updateFieldBorder(zone, tb || _el('response-buttons'), on, vp);
        // У поля чтения своя прокрутка по страницам: ядро ставит overflow:hidden.
        vp.style.overflowX = 'auto';
        vp.style.overflowY = 'hidden';
        // Рамка поля (у ядра z-index 4) должна быть видна поверх текста (z-index 10).
        var fb = zone.querySelector('#field-border');
        if (fb) fb.style.zIndex = '12';
        // Панель листания стоит ниже поля при любой галочке: поле всегда квадрат над
        // ней, поэтому нижний отступ «под панель» (120 px из CSS) не нужен.
        if (cnt && cnt.style) cnt.style.paddingBottom = '20px';
    }

    // ==================== Старт / Финиш ====================
    // opts: { text, textColor, bgMode, ..., fontFamily, fontWeight, acuity, distance, duration, mode }
    function start(opts) {
        var PS = _PS();
        var p = opts || {};
        var text = p.text || '';
        var esc = (global.VissortCore && global.VissortCore.escapeHtml) || function (s) { return s; };
        // HTML-коды в тексте книги (`<ul><a name="3"></a><h2>`) снимаются до разбивки
        // на абзацы — в том числе у книг, загруженных до чистки при импорте.
        var strip = (global.VissortCore && global.VissortCore.stripHtml) || function (s) { return s; };
        text = strip(text);
        var pars = text.split(/\n+/).map(function (x) { return x.trim(); }).filter(function (x) { return x.length > 0; });
        var cnt = _cnt();
        if (!cnt) return;

        // Пустая строка в начале текста (запрос владельца 29.12.2026): первая строка
        // не уходит под кнопки панели чтения. Отступ абзаца снят — пустая строка
        // ровно в одну строку текста. Рендер общий (VissortCore): он же запоминает
        // абзацы на #reading-content — «Не вижу» / «Вижу хорошо» открывают страницу
        // с того же слова.
        var pages = global.VissortCore && global.VissortCore.renderReadingPages;
        if (pages) pages(cnt, pars);
        else cnt.innerHTML = '<p style="margin:0"><br></p>' +
            pars.map(function (x) { return '<p>' + esc(x) + '</p>'; }).join('');
        cnt.style.color = p.textColor
            ? 'rgb(' + p.textColor.r + ',' + p.textColor.g + ',' + p.textColor.b + ')'
            : '#000';

        applyReadingBackground(p);

        var stimDisplay = _el('stim');
        var responseButtons = _el('response-buttons');
        if (stimDisplay) stimDisplay.style.display = 'none';
        if (responseButtons) responseButtons.style.display = 'none';

        var vp = _vp();
        if (vp) {
            vp.style.display = 'block';
            vp.scrollLeft = 0;
        }
        PS.readingPaused = false;
        var pp = _el('reading-play-pause');
        if (pp) pp.textContent = '⏸ Пауза';
        cnt.style.opacity = '1';

        applyReadingFont(p);
        // Панель листания и рабочее поле — до разбивки на страницы: колонки и
        // страницы считаются от ширины поля (квадрат над панелью).
        var tb = _tb();
        if (tb) tb.style.display = 'flex';
        applyReadingField(p);
        setupReadingColumns();

        var dCalc = p.distance || 1;
        var acuity = (p.acuity != null) ? p.acuity : PS.currentAcuity;
        var acuityToFontSizePx = (global.VissortCore && global.VissortCore.acuityToFontSizePx) || function () { return 16; };
        cnt.style.fontSize = acuityToFontSizePx(acuity, dCalc, PS.screenPPI) + 'px';

        setTimeout(function () {
            PS.readingTotalPages = calcReadingTotalPages();
            PS.readingPage = 0;
            scrollReadingToPage(0);
        }, 80);

        // Таймер на duration — только для графа
        if (p.duration > 0) {
            PS._readingFinishGuard = false;
            if (PS._readingTimerId) {
                clearTimeout(PS._readingTimerId);
                PS._readingTimerId = null;
            }
            PS._readingTimerId = setTimeout(function () {
                PS._readingTimerId = null;
                if (typeof p.onFinish === 'function') {
                    p.onFinish();
                } else {
                    _callbacks.onFinish(p.mode || 'flat');
                }
            }, p.duration);
        }
    }

    function hideDOM() {
        var tb = _tb(), vp = _vp(), cnt = _cnt();
        if (tb) tb.style.display = 'none';
        if (vp) {
            vp.style.display = 'none';
            vp.scrollLeft = 0;
            // Рабочее поле чтения снимаем: рамку и геометрию #reading-viewport
            // вернёт следующий шаг плеера или следующий узел графа.
            var VC = global.VissortCore || {};
            if (VC.hideFieldBorder) VC.hideFieldBorder(_el('stim-display'), vp);
        }
        if (cnt) {
            cnt.innerHTML = '';
            cnt.style.paddingBottom = '';
        }
        var stimDisplay = _el('stim');
        if (stimDisplay) stimDisplay.style.display = '';
        stopReadingDynamicBg();
    }

    function finish() {
        hideDOM();
    }

    // Смена размера окна (F11, поворот экрана, панели браузера): ядро заново
    // вписывает #reading-viewport в квадрат поля, но возвращает ему overflow:hidden —
    // чтению нужна прокрутка по страницам, поэтому поле и колонки пересчитываем сами.
    if (global.addEventListener) {
        global.addEventListener('resize', function () {
            var vp = _vp();
            if (!vp || vp.style.display !== 'block') return;
            applyReadingField({ showFieldBorder: _lastFieldOn });
            setupReadingColumns();
            var PS = _PS();
            if (PS) {
                PS.readingTotalPages = calcReadingTotalPages();
                scrollReadingToPage(PS.readingPage || 0);
            }
        });
    }

    // ==================== События ====================
    function initEvents(cb) {
        if (cb) setCallbacks(cb);

        var prev = _el('reading-prev');
        if (prev) prev.addEventListener('click', prevReadingPage);
        var next = _el('reading-next');
        if (next) next.addEventListener('click', nextReadingPage);
        var pp = _el('reading-play-pause');
        if (pp) pp.addEventListener('click', toggleReadingPause);

        // Scroll → определение страницы
        var vp = _vp();
        if (vp) {
            var scrollTimer = null;
            vp.addEventListener('scroll', function () {
                if (vp.style.display === 'none' || scrollTimer) return;
                scrollTimer = setTimeout(function () {
                    scrollTimer = null;
                    var W = vp.clientWidth;
                    if (W <= 0) return;
                    var np = Math.round(vp.scrollLeft / W);
                    var PS = _PS();
                    if (np !== PS.readingPage) {
                        PS.readingPage = Math.max(0, Math.min(np, PS.readingTotalPages - 1));
                        var info = _el('reading-page-info');
                        if (info) info.textContent = 'Стр. ' + (PS.readingPage + 1) + ' / ' + PS.readingTotalPages;
                    }
                }, 100);
            });
        }

        // Keyboard: стрелки + пробел — только когда viewport видим
        document.addEventListener('keydown', function (e) {
            var vp2 = _vp();
            if (!vp2 || vp2.style.display !== 'block') return;
            if (e.key === 'ArrowLeft') { e.preventDefault(); prevReadingPage(); return; }
            if (e.key === 'ArrowRight') { e.preventDefault(); nextReadingPage(); return; }
            if (e.key === ' ') { e.preventDefault(); toggleReadingPause(); return; }
        });

        VLog.log('[player-reading-mode] events attached');
    }

    global.PlayerReadingMode = {
        setCallbacks: setCallbacks,
        start: start,
        finish: finish,
        hideDOM: hideDOM,
        initEvents: initEvents,
        prevReadingPage: prevReadingPage,
        nextReadingPage: nextReadingPage,
        toggleReadingPause: toggleReadingPause,
        scrollReadingToPage: scrollReadingToPage,
        calcReadingTotalPages: calcReadingTotalPages,
        applyReadingFont: applyReadingFont,
        applyReadingField: applyReadingField,
        setupReadingColumns: setupReadingColumns,
        applyReadingBackground: applyReadingBackground,
        startReadingDynamicBg: startReadingDynamicBg,
        stopReadingDynamicBg: stopReadingDynamicBg
    };

    VLog.log('[player-reading-mode] module installed');
})(window);
