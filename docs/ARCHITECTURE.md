# Vissort — Архитектура (актуальная карта)

> Составлено: 23.11.2026 (после HANDOFF 20.11.2026 и правок init/яркость/ЖС). Актуализировано: 23.12.2026 (единый размер стимула в статике и ЖС, 12 тест-файлов / 60 тестов).
> Источники: `docs/PROJECT-MAP.md`, `docs/CONTEXT.md`, `docs/NOTES.md`, `HANDOFF.md` + ревизия кода.
> Назначение: единая точка входа «что где лежит и кто кого вызывает».

---

## 1. Что такое Vissort

Веб-платформа тренировки зрительного анализатора. Браузер, офлайн-first. Три задачи: повышение остроты, снятие спазма аккомодации, снятие астенопии. Преемник ColorEyesKeeper.

**Стек:** Vanilla JS + HTML + CSS; Service Worker (офлайн); Web Speech API (голос); face-api.js (камера); Supabase (PostgreSQL + Auth + Edge Functions); DeepSeek через Edge `generate-scenario` (rate-limit 20/час); Sentry через Supabase-прокси.

---

## 2. Точки входа (HTML)

| Файл | Роль | Ключевое |
|---|---|---|
| `admin.html` | Редактор сценариев (врач/методист) | граф узлов, инспектор, генератор, sync, auth |
| `clinic.html` | Клинический редактор (Фаза 6 MVP) | копия admin + `#protocol-panel` (5 полей) + `clinic.js` |
| `user.html` | Плеер пациента | вход, выбор сценария, тренировка, история |
| `player.html` | Плеер разработчика | `?test=1`, `requireDomain: true`, dev-индикаторы |
| `index.html` / `features.html` | Лендинг / фичи | маркетинг |
| `pyatnashki.html`, `differences-wolf.html` | Игры | отдельные мини-приложения |
| `gabor-test.html` | Стенд Габора | SF, ориентация, контраст, σ, γ, дрейф, изолюминантность, кольцевой фланкер |
| `sandbox.html` / `sandbox.js` | Песочница ЖС | эксперименты с цветом/яркостью |

---

## 3. Порядок загрузки (критичен)

**Базовое ядро всегда первым:** `vissort-logger.js` (VLog) → `vissort-env.js` (SUPABASE_URL/ANON_KEY/RELEASE) → `vissort-dialog.js` (VissortDialog) → `vissort-core.js` (VissortCore).

### 3.1 admin.html / clinic.html (sync, без defer)
`logger → env → dialog → core → data-layer → voice → keepalive → app-state → vissort-stimulus → player-engine → app-player → app-player-preview → app-editor → app-inspector → app-generator → app-scenarios → app-blink-camera → app-auth → app-utils → app.js → clinic.js (только clinic) → header-drag → vissort-ai-generator → inline installSyncUI`

В `clinic.html` цепочки `vissort-stimulus → player-engine → app-player` нет: плеера редактора (`AppPlayer`) в клинике не подключают, ▶ там идёт через `AppPlayerPreview`.

`app.js` вызывает `init()` сразу (он в конце body). `installZoom` / `installNewScenario` идут **после** `init()` — поэтому `init()` обёрнут в try/catch.

### 3.2 user.html / player.html (defer)
`onboarding → device → voice → user.js/player.js (sync) → logger → env → dialog → core → player-state → player-auth → player-scenarios → player-distance → player-camera → player-animation → player-invalid-detection → player-utils → player-dist-warning → player-reading → player-reading-mode → player-graph → player-session → player-single → player-installers → player-overlay → player-runtime`

### 3.3 Service Worker
`sw.js` регистрируется только в admin/clinic (через `registerServiceWorker` в `init()`). В user/player — **нет** (TODO). На localhost SW не работает (`IS_DEV`).

---

## 4. Реестр модулей (кто что экспортирует)

Модули оформлены как IIFE `(function(global){...})(window)` и пишут `window.X = ...`.

### 4.1 Ядро (общее)
| Файл | Экспорт | Назначение |
|---|---|---|
| `vissort-logger.js` | `VLog` | логгер (no-op в проде, `?debug=1`) |
| `vissort-env.js` | `VissortEnv` | `SUPABASE_URL`, `ANON_KEY`, `RELEASE` |
| `vissort-dialog.js` | `VissortDialog` | `alert/confirm/prompt` (стилизованные, Promise) |
| `vissort-core.js` | `VissortCore` | acuity/time/colors/phases/SVG/utils + `playDynamicStimulus` + `PHYSIO_SCALE`/`colorTable` (шкала D ↔ λ, LCA) |
| `vissort-stimulus.js` | `VissortStimulus` | свойства стимула: D → RGB, яркость/заливка, масштаб, кадр ЖС в момент t (`resolveFrame`/`resolveView`/`frameTiming`), сид узла, контраст; чисто, без DOM/таймеров |
| `player-engine.js` | `PlayerEngine` | универсальный движок воспроизведения: программа (граф/плоский сценарий), показ/ЖС, серия, исход, ветвление, `pause/resume/stop/answer/getState`; хост даёт время, рендер и побочные эффекты |
| `data-layer.js` | `Data` | IndexedDB (9 stores) + Supabase REST + syncQueue (48 методов) |
| `voice.js` | `Voice` | Web Speech + mp3-фразы (`say`, `sayKey`, `readText`…) |
| `vissort-device.js` | `VissortDevice` | fingerprint + калибровка (`vissort_device_calib`) |
| `vissort-onboarding.js` | `Onboarding` | мастер калибровки (PPI + камера) |
| `vissort-ai-generator.js` | `AIGenerator` | DeepSeek через Edge `generate-scenario` |
| `header-drag.js` | — | перетаскивание кнопок шапки (ПКМ) |
| `keepalive.js` | — | кнопка 📡, пинг Supabase |
| `tracker.js` | — | аналитика |
| `sw.js` | — | Service Worker (кэш + precache) |

### 4.2 Редактор (`app-*.js`, вход admin/clinic)
| Файл | Экспорт | Назначение |
|---|---|---|
| `app-state.js` | `AppState` | 90+ полей состояния редактора + шим `window.* ↔ AppState.*` |
| `app-player.js` | `AppPlayer` | плеер редактора (▶): хост над `PlayerEngine` — оверлей `#stim-display`, стрелки `#my-response-arrows`, клавиатура, мерцание/дефокус, «✕ Выйти в редактор» |
| `app-player-preview.js` | `AppPlayerPreview` | плеер-превью внутри редактора (адаптивная острота, blink) |
| `app-editor.js` | `AppEditor` (+ алиас `AppEditorCore`) | граф: узлы, связи, drag/resize, ветвление, порты ✅❌⏱ |
| `app-inspector.js` | `AppInspector` | инспектор узла (стимул/сравнение/чтение/логика + Цвета/Яркость/Анимация) |
| `app-generator.js` | `AppGenerator` | генератор режимов (сетки, круги, периферия, дефокус…) |
| `app-scenarios.js` | `AppScenarios` | сохранение/загрузка, Библиотека, шаблоны, book picker, папки |
| `app-blink-camera.js` | `AppBlinkCamera` | моргание (EAR) + камера редактора |
| `app-auth.js` | `AppAuth` | Supabase auth + SW + `ADMIN_EMAILS` |
| `app-utils.js` | `AppUtils` | утилиты + анимации редактора (дублируют PlayerAnimation) |
| `app.js` | `updateInspector`, `switchMode`, обёртки | bootstrap + `init()` + мосты |

### 4.3 Плеер (`player-*.js`, вход user/player)
| Файл | Экспорт | Назначение |
|---|---|---|
| `player-state.js` | `PlayerState` | ~150 полей состояния плеера (плоский) |
| `player-utils.js` | `PlayerUtils` | rate-limit 100/мин, validateScenario, дистанция |
| `player-dist-warning.js` | `PlayerDistWarning` | баннеры дистанции (мягкий/жёсткий) |
| `player-distance.js` | `PlayerDistance` | check/baseline/effectiveTolerance |
| `player-reading.js` | `PlayerReading` | фон чтения (solid/split/gradient/dynamic) |
| `player-camera.js` | `PlayerCamera` | камера, face-api, EAR, дистанция |
| `player-animation.js` | `PlayerAnimation` | 7 типов анимаций |
| `player-invalid-detection.js` | `PlayerInvalidDetection` | детекция наклона/аннулирование |
| `player-overlay.js` | `PlayerOverlay` | HUD-оверлей |
| `player-installers.js` | `PlayerInstallers` | install* функции |
| `player-single.js` | `PlayerSingle` | плоский + сравнительный режимы |
| `player-graph.js` | `PlayerGraph` | плеер графа (ветвление по outcome) |
| `player-session.js` | `PlayerSession` | start/stop/saveResult |
| `player-reading-mode.js` | `PlayerReadingMode` | режим чтения |
| `player-auth.js` | `PlayerAuth` | auth плеера |
| `player-scenarios.js` | `PlayerScenarios` | загрузка сценариев |
| `player-runtime.js` | `PlayerRuntime` | bootstrap плеера + обёртки + мосты `window._*` |
| `player-core.js` | `PlayerCore` | тонкая обёртка `playDynamicStimulus` |
| `player.js` / `user.js` | `VissortPlayerOptions` | `{requireDomain, showGamesMenu}` |

> Примечание: `app-player.js` (v11) — больше не самостоятельный плеер, а **хост** над `player-engine.js` (`global.AppPlayer.startPlayer`). Вся клиническая логика (показ/ЖС, серия, исход, ветвление по связям, `stop()`) — в движке; в хосте остались разметка оверлея, стрелки, клавиатура, мерцание/дефокус и «Выйти в редактор». Особенности поведения, перенесённые из v10 как есть: `duration` узла — в СЕКУНДАХ, поле `response` не читается (хост обнуляет его перед передачей в движок), мерцание — только для статики (дефокус теперь всегда по текущему узлу, в v10 он «залипал» с прошлого). `app-player-preview.js` и `player-graph.js` пока на движок не переведены.

### 4.4 Клиника
| Файл | Экспорт | Назначение |
|---|---|---|
| `clinic.js` | `VissortClinicOptions` | генерация узлов, сохранение с `doctor_id`, назначение |

---

## 5. Потоки данных

### 5.1 Редактор → сценарий → плеер
1. `app-editor.js` создаёт узлы/связи в `AppState.nodes/connections` (типы: `STIMULUS`, `COMPARE`, `READING`, `LOGIC_IF`; ветвление через `node.branching.outcomes = {correct,wrong,timeout}`).
2. `app-scenarios.js` сериализует в `{graph:{nodes,connections,books}, trainingType, ...}` с `schemaVersion: 2` (`migrateScenario` при загрузке).
3. Сохранение: папка `Vissort/Сценарии` (File System Access) + IndexedDB + syncQueue → Supabase.
4. Плеер (`player-single.js`/`player-graph.js`/`player-reading-mode.js`, а в редакторе — `app-player-preview.js` или `app-player.js` на `player-engine.js`) читает граф и проигрывает узлы по связям (outcome-переходы).

### 5.2 Результаты
`saveResult` → IndexedDB → syncQueue → Supabase (`test_results`, `training_sessions`). Реакции/калибровка синхронизируются по `fingerprint|userId`.

---

## 6. Состояние и глобалы

- **Редактор:** `window.AppState` (единый объект, ~90 полей) + шим `window.xxx ↔ AppState.xxx` (в `app-state.js`).
- **Плеер:** `window.PlayerState` (плоский объект, ~150 полей).
- **Ad-hoc глобалы:** ~30 `window._*` (книги, сценарий, мосты камеры/детекции) — задокументированы в PROJECT-MAP §6.
- **Zoom:** `window.__vissort_zoom` (читает `app-editor.js`), `window.__vissort_newScenario` (debug).

---

## 7. Ключевые паттерны и грабли

1. **IIFE-модули** пишут `window.X = ...` через `(function(global){...})(window)`.
2. **Тонкие обёртки — не модули** (`function f() { return window.X.y(); }`).
3. **Порядок загрузки критичен** — `VLog`/`VissortEnv`/`VissortDialog`/`VissortCore` до всех.
4. **Callbacks-контракты** (`PlayerCamera/PlayerAnimation/PlayerInvalidDetection.setCallbacks`) — вложены тройкой, задокументированы в PROJECT-MAP §5.
5. **Дублирование** ~3000 строк между `app-*.js` и `player-*.js` — признано адаптацией к state, не баг (PROJECT-MAP §8).
6. **Три системы дистанции** (редактор / плеер / наклон) — частично унифицированы через `player-distance.js` (PROJECT-MAP §7).
7. **Кириллица UTF-8 без BOM**; `.tmp` для больших PowerShell-патчей; `node --check` не ест `.tmp`.

---

## 8. Актуальный статус и известные проблемы (23.11.2026, дополнено 23.12.2026)

### Сделано в последней сессии
- Починен `init()` в `app.js`: падал на `btnModeToggle` (кнопка `btn-mode-toggle` закомментирована) → `switchMode` обёрнут; `init()` в try/catch → «Новый сценарий» и зум снова работают.
- Яркость стимула/фона (%) добавлена в инспектор и применяется в `getStimulusSVG` + `app-player.js`.
- Контраст (соотношение яркостей стимула и фона): ползунок −100…+100 + «Базовая яркость» в инспекторе (`app-inspector.js`, `bindContrastControls`), живьём пересчитывает яркости с нормировкой; автотесты `tests/contrast.spec.js`. Заодно исправлены `parseInt('0') || 100` (нулевая яркость не сохранялась) и `stimR || 255` (чёрный стимул становился белым).
- ЖС переехал в инспектор и стал **единственным редактором вида стимула**: секция «🎨 Цвет, яркость и динамика» (цвет/D старт/конец + чипы, яркость %, масштаб %, контраст, тайминги кадра, «⚡ Динамика»). Отдельный блок «🎨 Цвета и яркость» удалён: он дублировал параметры и спорил с ЖС; легаси `AppStimulusEditor.render` и `hideExtraInspectorBlocks` не используются.
- **Список цветов** поля «цвет / D»: первыми идут **⚪ Белый** и **⚫ Чёрный** — они не привязаны к диоптриям (нет длины волны) и хранятся в кадре строковыми токенами `'white'`/`'black'`; дальше 21 шаг шкалы LCA (0.0…2.0 D с подписью λ). `VissortCore.getColorByD` понимает и число, и токен; `playDynamicStimulus` интерполирует D по шкале, если оба конца числовые, иначе — RGB (белый/чёрный вне шкалы).
- **Тайминги кадра** (сек): «Задержка 1» (пауза перед стартом, кадр показан в стартовом виде), «Показ» (длительность перехода — читается ядром), «Ожидание ответа» и «Задержка 2» (хранятся в `frame.lifecycle` для логики серии). Поля видны всегда, но `disabled`, пока «Динамика» снята.
- «Динамика» снята → статичный показ **стартовых** значений; `disabled` только у «исполнительных» полей конечного кадра (масштаб/яркость конца, тайминги, шаг, режим), а списки цветов старт/конец остаются **доступными** — белый/чёрный и шаги шкалы можно задать заранее. Включена → анимация старт→конец. «Применить» пишет производные `node.stimR/G/B` = `getColorByD(startD)`, `stimBrightness/bgBrightness` = стартовые яркости, `stimSizeScale` = стартовый масштаб. Для узлов без кадров ЖС старт подбирается из их текущих цветов: почти серый → токен (`'black'` при максимуме канала ≤ 40, иначе `'white'` + яркость), цветной → `nearestPhysioD` + `brightnessForD`. Белая Е на чёрном так и остаётся белой на чёрном (без «прыжка» в циан).
- Яркость кадра в ЖС стала **абсолютной** (0…100 % цвета шкалы), скрытый множитель к `node.stimBrightness` в `playDynamicStimulus` удалён. Масштаб реализован: `getStimulusSVG` умножает размер на `node.stimSizeScale` (10…300 %), кадр интерполирует `startSize → endSize`.
- **Размер в ЖС = размер статики:** `playDynamicStimulus` берёт базу `acuityToSizePx(node.stimAcuity, node.stimDistance, node.stimPPI)`, а не 80 % контейнера (раньше включение «Динамики» скачком увеличивало стимул). Статические вызовы (`app-player.js`, `app-player-preview.js`) передают `node.stimSizeScale`, сидинг кадра берёт `startSize` из масштаба узла — «Масштаб %» работает одинаково в обоих режимах.
- `app-player.js`: убрана двойная кодировка (кракозябры) — направления теперь из локальной `DIR` (`\u`-эскейпы, как в `vissort-core.js`), кнопки-стрелки и «Выйти в редактор» читаемы, ориентация буквы E / кольца Ландольта в плеере снова корректна.
- Убрано предупреждение `[DOM] … autocomplete`: в `admin.html`/`clinic.html` полям входа добавлены `autocomplete="email"` / `autocomplete="current-password"`.
- **`app-player.js` → `player-engine.js` (v11, первый из трёх плееров)**: ▶ в админке теперь идёт через движок (`normalizeProgram` по `AppState.nodes/connections`, `startId` = первый `isStart && isActive`), хост отдаёт `render`/`hide`/`schedule`/`raf`/события. Закрыт техдолг: «Выйти в редактор» вызывает `engine.stop()` — кадр ЖС и таймеры снимаются, граф дальше не идёт; повторное ▶ сначала останавливает прошлый запуск; слушатель клавиатуры один на запуск (в v10 он добавлялся на каждый шаг и после ответа оставался висеть). Мерцание и дефокус остались в хосте (движок их не знает): мерцание — только для статики, дефокус теперь всегда по текущему узлу (в v10 «залипал» с прошлого). `duration` узла по-прежнему в СЕКУНДАХ, `response` не читается (хост обнуляет его перед движком). Приёмка: `tests/inspector-playback.spec.js` (4 теста; новый — «стоп посреди ЖС», на v10 падает), `dyn-colors`, `dyn-toggle`, полный e2e, `npm run test:node`.

### Известные хвосты (не закрыты)
- Калибровка и изолюминантность для ЖС — не реализованы.
- Контраст живёт в инспекторе (`app-inspector.js` → `bindContrastControls`); отдельной функции в `vissort-core` нет — если контраст понадобится в `gabor-test.html`, вынести расчёт в `VissortCore`.
- Периферийные точки — в инспекторе есть, в `app-player.js` не отрисованы (v11 рисует только то, что даёт движок: буква E / кольцо Ландольта; дефокус — только `blur`).
- Габор — только стенд `gabor-test.html`, в основной редактор не перенесён.

### Техдолг (из PROJECT-MAP §12–13)
- P1: SW не precache'ит все модули; CSP без `frame-ancestors` (закрыто), дубли кода, мёртвые функции/константы, магические числа, смешение языков.

---

## 9. Тесты

`tests/*.spec.js` (13 файлов, 64 теста, Playwright): ai-generator, camera, clinic, contrast, dyn-colors, dyn-toggle, editor, inspector-playback, login, offline, player, reading, schema. Запуск: `npx playwright test` — на 23.12.2026: **62 passed / 2 skipped** (`editor.spec.js` «переключение режима» — кнопка закомментирована в `admin.html`, см. HANDOFF грабли №8; `login.spec.js` «не-админ редиректится»). Локальный стенд: `npx --yes http-server -p 5500 -c-1`.

`inspector-playback.spec.js` (4 теста) — проигрывание СЦЕНАРИЯ кнопкой ▶ в инспекторе `admin.html`: статика → таймаут → ЖС по связи → конец графа (цвета ЖС по шкале D, фон — шаг шкалы), переход по ответу стрелкой (`#my-response-arrows`), «✕ Выйти в редактор» (`#btn-exit-player`), остановка кадра посреди ЖС. Что важно знать по этому пути:
- ▶ в админке запускает `AppPlayer` (`app-player.js`, v11 — хост над `player-engine.js`) — `app.js:861`, а НЕ `AppPlayerPreview`: очередь `playQueue`, диалог «Проигрывание узлов завершено.» и кнопки ⏹/⏸ (`#btn-player-stop` / `#btn-player-pause`) из ▶ недоступны и остаются `disabled`;
- `duration` узла — в СЕКУНДАХ, `response` не читается (хост обнуляет его: у узлов редактора это поле в мс, по умолчанию 1000); у ЖС тайминги свои — `frame.lifecycle` (сек);
- «Выйти в редактор» больше не «доигрывает» сценарий: `engine.stop()` снимает таймеры и rAF-кадр (`#stim` остаётся пустым, оверлей скрыт). Это и проверяет последний тест — на v10 он падал.

`tests/node/*.test.mjs` (25 тестов, `node --test` через `npm run test:node`, браузер не нужен, ~0.3 с): песочница `tests/node/helpers/sandbox.mjs` грузит браузерные IIFE (`vissort-core.js`, `vissort-stimulus.js`, `player-engine.js`) в vm-контекст с виртуальными часами. `stimulus.test.mjs` — эквивалентность `vissort-stimulus.js` старому `VissortCore.playDynamicStimulus` (SVG + заливка фона в каждой точке t) + тайминги/заливка/вид/сид/контраст; `engine.test.mjs` — `player-engine.js` (статический шаг, ЖС по кадрам, серия, пауза/продолжение, stop, ветвление графа, `normalizeProgram`). Playwright их не подхватывает: `testMatch: '**/*.spec.js'` в `playwright.config.js`.

---

*Составлено по `docs/PROJECT-MAP.md` (2026-10-19) + ревизия кода 23.11.2026, актуализация 23.12.2026.*
