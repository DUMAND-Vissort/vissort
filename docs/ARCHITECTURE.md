# Vissort — Архитектура (актуальная карта)

> Составлено: 23.11.2026 (после HANDOFF 20.11.2026 и правок init/яркость/ЖС). Актуализировано: 23.12.2026 (плеер редактора на `player-engine.js`: v11 → v12, превью-плеер удалён, ⏸/⏹ на движке; шаг 3 — плеер пациента `player-graph.js` тоже хост над движком; 13 тест-файлов / 67 тестов + 39 node).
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
`logger → env → dialog → core → data-layer → voice → keepalive → app-state → vissort-stimulus → player-engine → app-player → app-editor → app-inspector → app-generator → app-scenarios → app-blink-camera → app-auth → app-utils → app.js → clinic.js (только clinic) → header-drag → vissort-ai-generator → inline installSyncUI`

`clinic.html` подключает ту же связку плеера (`vissort-stimulus → player-engine → app-player`): ▶ в клинике идёт через `AppPlayer`, как в админке. Превью-плеер `app-player-preview.js` удалён 23.12.2026 (мёртвый код: его `startPlayer` больше никто не звал с v11).

`app.js` вызывает `init()` сразу (он в конце body). `installZoom` / `installNewScenario` идут **после** `init()` — поэтому `init()` обёрнут в try/catch.

### 3.2 user.html / player.html (defer)
`onboarding → device → voice → user.js/player.js (sync) → logger → env → dialog → core → player-state → player-auth → player-scenarios → player-distance → player-camera → player-animation → player-invalid-detection → player-utils → player-dist-warning → player-reading → player-reading-mode → vissort-stimulus → player-engine → player-graph → player-session → player-single → player-installers → player-overlay → player-runtime`

`player-graph.js` (плеер пациента) с 23.12.2026 — **хост** над `player-engine.js`, как `app-player.js` в редакторе: программа собирается из `PS.gNodes`/`PS.gConnections` (`buildEngineProgram`, id `g<индекс>`), поэтому `vissort-stimulus.js` + `player-engine.js` подключены в `player.html`/`user.html` перед `player-graph.js`. Особые узлы (`COMPARE`/`READING`/`DYNAMIC`) играет модуль, движок ждёт `specialDone(outcome)` (`PHASE.WAIT`); пауза/продолжение/стоп идут через `PlayerGraph.pause()/resume()/stop()` из `player-session.js`.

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
| `player-engine.js` | `PlayerEngine` | универсальный движок воспроизведения: программа (граф/плоский сценарий), показ/ЖС, серия, исход, ветвление, `pause/resume/stop/answer/getState`; хост даёт время, рендер и побочные эффекты. Для плеера пациента: `PHASE.WAIT` + особые узлы (`specialDone`), `hold()/replay()`, повтор по таймауту (`retryOnTimeout`), серия без ответов, хост-колбэки `canShow()`/`retryMs()`/`delay1`/`delay2Ms`/`seriesTotal` |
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
| `app-player.js` | `AppPlayer` | плеер редактора (▶): хост над `PlayerEngine` — оверлей `#stim-display`, стрелки `#my-response-arrows`, клавиатура, мерцание/дефокус, «✕ Выйти в редактор», кнопки оверлея ⏸/⏹ (`stop/togglePause/pauseTraining/resumeTraining/getState`) |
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
| `player-graph.js` | `PlayerGraph` | плеер графа (ветвление по outcome) — **хост над `PlayerEngine`**: `buildEngineProgram`/`compileNode`/`inheritFromConnection`, особые узлы `COMPARE`/`READING`/`DYNAMIC` играет сам (`specialDone`), `holdShow()`/`replay()` для камеры, `pause()/resume()/stop()` для `player-session.js` |
| `player-session.js` | `PlayerSession` | start/stop/saveResult |
| `player-reading-mode.js` | `PlayerReadingMode` | режим чтения |
| `player-auth.js` | `PlayerAuth` | auth плеера |
| `player-scenarios.js` | `PlayerScenarios` | загрузка сценариев |
| `player-runtime.js` | `PlayerRuntime` | bootstrap плеера + обёртки + мосты `window._*` |
| `player-core.js` | `PlayerCore` | тонкая обёртка `playDynamicStimulus` |
| `player.js` / `user.js` | `VissortPlayerOptions` | `{requireDomain, showGamesMenu}` |

> Примечание: `app-player.js` (v12) — больше не самостоятельный плеер, а **хост** над `player-engine.js` (`global.AppPlayer.startPlayer`). Вся клиническая логика (показ/ЖС, серия, исход, ветвление по связям, `pause/resume/stop`) — в движке; в хосте остались разметка оверлея, стрелки, клавиатура, мерцание/дефокус, «Выйти в редактор» и кнопки оверлея ⏸/⏹. С 27.12.2026 хост играет и особый узел `COMPARE` (блок `CMP`: раунды, клетки, «Да/Нет», пары, серии; движок ждёт `specialDone()`), как это делает `player-graph.js` у пациента. Особенности поведения, перенесённые из v10 как есть: `duration` узла — в СЕКУНДАХ, поле `response` не читается (хост обнуляет его перед передачей в движок), мерцание — только для статики (дефокус теперь всегда по текущему узлу, в v10 он «залипал» с прошлого). `player-graph.js` (плеер пациента) с 23.12.2026 — такой же **хост** над `player-engine.js` (шаг 3 миграции, см. §8 в истории ниже). `app-player-preview.js` удалён 23.12.2026: его очередь узлов, серии, чтение и сравнение были недостижимы (▶ идёт через `AppPlayer`), код остался в истории git (`git show 6ca55c9:app-player-preview.js`).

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
4. Плеер (`player-single.js`/`player-graph.js`/`player-reading-mode.js`, а в редакторе — `app-player.js` на `player-engine.js`) читает граф и проигрывает узлы по связям (outcome-переходы).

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

## 8. Актуальный статус и известные проблемы (23.11.2026, дополнено 29.12.2026)

### Сделано в последней сессии
- Починен `init()` в `app.js`: падал на `btnModeToggle` (кнопка `btn-mode-toggle` закомментирована) → `switchMode` обёрнут; `init()` в try/catch → «Новый сценарий» и зум снова работают.
- Яркость стимула/фона (%) добавлена в инспектор и применяется в `getStimulusSVG` + `app-player.js`.
- Контраст (соотношение яркостей стимула и фона): ползунок −100…+100 + «Базовая яркость» в инспекторе (`app-inspector.js`, `bindContrastControls`), живьём пересчитывает яркости с нормировкой; автотесты `tests/contrast.spec.js`. Заодно исправлены `parseInt('0') || 100` (нулевая яркость не сохранялась) и `stimR || 255` (чёрный стимул становился белым).
- ЖС переехал в инспектор и стал **единственным редактором вида стимула**: секция «🎨 Цвет, яркость и динамика» (цвет/D старт/конец + чипы, яркость %, масштаб %, контраст, тайминги кадра, «⚡ Динамика»). Отдельный блок «🎨 Цвета и яркость» удалён: он дублировал параметры и спорил с ЖС; легаси `AppStimulusEditor.render` и `hideExtraInspectorBlocks` не используются.
- **Список цветов** поля «цвет / D»: первыми идут **⚪ Белый** и **⚫ Чёрный** — они не привязаны к диоптриям (нет длины волны) и хранятся в кадре строковыми токенами `'white'`/`'black'`; дальше 21 шаг шкалы LCA (0.0…2.0 D с подписью λ). `VissortCore.getColorByD` понимает и число, и токен; `playDynamicStimulus` интерполирует D по шкале, если оба конца числовые, иначе — RGB (белый/чёрный вне шкалы).
- **Тайминги кадра** (сек): «Задержка 1» (пустой экран перед КАЖДЫМ шагом — и у кадра ЖС, и у статики без «Динамики»), «Показ» (длительность перехода; без «Динамики» — длительность статичного показа старта), «Ожидание ответа» (стимул уже скрыт, но ответ ещё ждём) и «Задержка 2» (пустая пауза после шага). Поля видны и **доступны всегда** — их можно задать заранее, при снятой «Динамике» они не блокируются, и ▶ (`app-player.js` → `frameTimingMs`) берёт их из `frame.lifecycle` при любой галочке.
- «Динамика» управляет **только конечным кадром**: снята → статичный показ **стартовых** значений, блок `#dyn-end-block` («Стимул: цвет / D конец», «Стимул: масштаб конец», «Стимул: яркость конец», «Фон: цвет / D конец», «Фон: яркость конец») скрыт; включена → блок добавляется и старт анимируется к концу. Все поля старта, тайминги кадра, «Шаг (D)» и «Режим» («Плавно»/«Скачками») активны в любом положении галочки. «Применить» пишет производные `node.stimR/G/B` = `getColorByD(startD)`, `stimBrightness/bgBrightness` = стартовые яркости, `stimSizeScale` = стартовый масштаб. Для узлов без кадров ЖС старт подбирается из их текущих цветов: почти серый → токен (`'black'` при максимуме канала ≤ 40, иначе `'white'` + яркость), цветной → `nearestPhysioD` + `brightnessForD`. Белая Е на чёрном так и остаётся белой на чёрном (без «прыжка» в циан).
- Яркость кадра в ЖС стала **абсолютной** (0…100 % цвета шкалы), скрытый множитель к `node.stimBrightness` в `playDynamicStimulus` удалён. Масштаб реализован: `getStimulusSVG` умножает размер на `node.stimSizeScale` (10…300 %), кадр интерполирует `startSize → endSize`.
- **Размер в ЖС = размер статики:** `playDynamicStimulus` берёт базу `acuityToSizePx(node.stimAcuity, node.stimDistance, node.stimPPI)`, а не 80 % контейнера (раньше включение «Динамики» скачком увеличивало стимул). Статические вызовы (`app-player.js`, `app-player-preview.js`) передают `node.stimSizeScale`, сидинг кадра берёт `startSize` из масштаба узла — «Масштаб %» работает одинаково в обоих режимах.
- `app-player.js`: убрана двойная кодировка (кракозябры) — направления теперь из локальной `DIR` (`\u`-эскейпы, как в `vissort-core.js`), кнопки-стрелки и «Выйти в редактор» читаемы, ориентация буквы E / кольца Ландольта в плеере снова корректна.
- Убрано предупреждение `[DOM] … autocomplete`: в `admin.html`/`clinic.html` полям входа добавлены `autocomplete="email"` / `autocomplete="current-password"`.
- **`app-player.js` → `player-engine.js` (v11, первый из трёх плееров)**: ▶ в админке теперь идёт через движок (`normalizeProgram` по `AppState.nodes/connections`, `startId` = первый `isStart && isActive`), хост отдаёт `render`/`hide`/`schedule`/`raf`/события. Закрыт техдолг: «Выйти в редактор» вызывает `engine.stop()` — кадр ЖС и таймеры снимаются, граф дальше не идёт; повторное ▶ сначала останавливает прошлый запуск; слушатель клавиатуры один на запуск (в v10 он добавлялся на каждый шаг и после ответа оставался висеть). Мерцание и дефокус остались в хосте (движок их не знает): мерцание — только для статики, дефокус теперь всегда по текущему узлу (в v10 «залипал» с прошлого). `duration` узла по-прежнему в СЕКУНДАХ, `response` не читается (хост обнуляет его перед движком). Приёмка: `tests/inspector-playback.spec.js` (4 теста; новый — «стоп посреди ЖС», на v10 падает), `dyn-colors`, `dyn-toggle`, полный e2e, `npm run test:node`.
- **Шаг 2: `app-player-preview.js` удалён, ⏸/⏹ на движке (v12, 23.12.2026)**: превью-плеер (очередь `playQueue`, «Проигрывание узлов завершено.», серии узлов, чтение, сравнение) был недостижим — ▶ с v11 идёт через `AppPlayer`; удалён вместе с 35 обёртками в `app.js`, `AppEditorCore.buildPlayQueue` и полями `playQueue/playIndex` в `AppState`; код остался в git (`git show 6ca55c9:app-player-preview.js`). Вместо него `AppPlayer` (v12) получил управление: оверлейные кнопки ⏸/⏹ (`#btn-pause-player` / `#btn-stop-player` — шапку перекрывает `#stim-display`), `stop/togglePause/pauseTraining/resumeTraining/getState`, флаги `AppState.playerRunning/isPaused` (по ним снова работает пауза по морганию из `app-blink-camera.js` → `pauseTraining()` + модалка `#pause-modal`, поднятая над оверлеем: у `.modal` z-index 1500 < 9999). Движок на `resume()` сам перерисовывает текущий вид (статика → тот же стимул, окно ответа ЖС → кадр t = 1), поэтому хост прячет стимул на паузе. `clinic.html` получил ту же связку `vissort-stimulus → player-engine → app-player` (▶ в клинике снова работает при заданном старт-узле); `sw.js` precache: превью убран, три файла плеера добавлены (версия кэша — на релизе). Заодно: `init()` в `app.js` звал `finishReadingNode()` из удалённого превью → падал ReferenceError и снимал все привязки ниже (сохранение, камера, модалка паузы) — функция перенесена в `app.js` (просто закрывает режим чтения), регрессия закрыта тестом `editor.spec.js` «init() проходит без ошибок». Приёмка: `inspector-playback` (6 тестов), `clinic`, `dyn-colors`, `dyn-toggle`, `editor`, `contrast`, полный e2e, `npm run test:node` (27).
- **Шаг 3: `player-graph.js` → `player-engine.js` (23.12.2026)**: плеер пациента (`player.html`/`user.html`) стал хостом над движком, как `app-player.js`. `buildEngineProgram()` собирает программу `{nodes, connections, startId}` из `PS.gNodes`/`PS.gConnections`, `compileNode()` приводит узел к виду `normalizeNode`, id в движке — `g<индекс>`; `inheritFromConnection()` применяет унаследованные от связи размер/скорость на каждое появление узла в очереди (в легаси это делал `playGraphStimulus` при каждом заходе). Хост даёт `schedule/cancel/raf/random/metrics/canShow/voice/save/render/hide`, события движка пишут прежние `PS.*` (`seriesStep`, `completedSeries`, `seriesCorrect/Incorrect/NoAnswer`, `lastResponse`, `gCurrentNodeId`, `graphActive`) — оверлей, камера, `player-camera`/`player-distance` не менялись. Особые узлы (`COMPARE`/`READING`/`DYNAMIC`) движок не играет: встаёт в `PHASE.WAIT` и ждёт `specialDone(outcome)`, а играет модуль на своих таймерах `_specialTimers` (их снимают `holdShow()`/`stop()`). Пауза/продолжение/стоп — `player-session.js` → `PlayerGraph.pause()/resume()/stop()` (раньше `resumeTraining()` переигрывало узел с нуля, на `READING` не делало ничего; `togglePause()` движок не трогало). Камера (`player-invalid-detection.js`): `_abortCurrentStimulus` → `PlayerGraph.holdShow()` (таймер шага снимается без записи результата), `_resumeAfterStable` → `PlayerGraph.replay()` (переигрыш стимула/раунда сравнения/анимации ЖС; без движка — прежний путь через `_callbacks`). `player-runtime.js`: обёртки ответа на сравнение (`handleGraphCompareAnswer`/`processGraphCompareAnswer`/`finishGraphCompareSeries`) удалены (−117 строк) — логика в `PlayerGraph`. `vissort-stimulus.js`: `viewFromNode` переносит поля круглого стимула (`singleCircleEnabled` + `circle*`) в вид, `getCircleStimulusSVG` читает их оттуда — кольца рисуются снова (пациент и редактор). Движок: `PHASE.WAIT`, счётчики серии, особые узлы + `specialDone()`, `hold()/replay()`, `retryOnTimeout` / «нет ответов», `canShow()`/`retryMs()`/`delay1`/`delay2Ms`/`seriesTotal`. ⚠️ `resume()` на `READING` перезапускает чтение с начала (легаси ничего не делал); `playGraphReading()` снимает просроченный `PS._readingTimerId`. Приёмка: `tests/node/graph.test.mjs` (12 тестов, `npm run test:node` — 39), `node --check`, e2e плеера редактора без изменений.

- **Фикс ▶ в редакторе (26.12.2026)**: `app-player.js` переводит тайминги узлов редактора (мс) в явные `durationMs`/`delay1Ms`/`delay2Ms` движка (`showWindowMs()` — как v10: «Показ» не короче анимаций узла), `responseMs: 0`. До этого `normalizeNode` умножал `duration` на 1000 (у узла редактора это уже мс), поэтому статический узел висел ≈16.7 мин, а `delay1`/`delay2` не читались вовсе — «сценарий не проигрывается при выключенном ЖС». Тесты ждут появления `#stim svg`, а не фиксированную паузу (`inspector-playback`, `dyn-colors`, `dyn-toggle`).

- **Тайминги инспектора = тайминги шага (26.12.2026)**: «Тайминги кадра (с)» — единственный UI таймингов узла «Стимул», поэтому `app-player.js` → `frameTimingMs(node)` отдаёт движку `delay1Ms`/`durationMs`/`responseMs`/`delay2Ms` из `node.params.stimulusDynamic.frames[0].lifecycle` **при любой галочке** «Динамика» («Показ» — переход старт → конец с ней и длительность статичного показа старта без неё). До этого статический путь играл по невидимым полям узла `node.duration/delay1/delay2` = 1000/1000/1000 мс (мигание 1 Гц мимо 3/5/3/3 с из инспектора), а «Задержка 2» кадра не читалась даже при включённом ЖС (пауза после кадра — `node.delay2Ms` = 1 с). Узлы без блока ЖС (сравнение, чтение, логика) получают прежние мс-поля (`showWindowMs` = `max(node.duration, длительности анимаций узла)`); `animationWindowMs()` отделён, чтобы «Показ 0.4 с» не поднимался до `node.duration`. Тесты: `inspector-playback` +2 (отрезки «стимул на экране / скрыт» по выборке 40 мс).

- **«Задержка 1» — стартовый вид перед каждым шагом (26.12.2026; заменено 29.12.2026, см. ниже)**: замер ▶ показал, что без «Динамики» движок ждал `node.delay1Ms` только один раз перед узлом (`startNode`), а с «Динамикой» — ещё и держал стартовый вид кадра (`playDynamicStep`), т.е. на первом шаге пауза удваивалась, а на 2-м и следующих при снятой «Динамике» пропадала. Введён флаг хоста **`host.delay1HoldsView`** (`player-engine.js`): `startNode` не ждёт `delay1Ms`, `playStaticStep` держит стартовый вид `delay1Ms` внутри шага (таймер шага = `delay1Ms + durationMs + responseMs`), у ЖС это и так было. Флаг ставит только `app-player.js`; `player-graph.js` (пациент) его не задаёт — у него «Задержка 1» остаётся паузой пустого экрана перед узлом. Экранное время шага теперь одинаковое: 3/5/3/3 → на экране 11 с (3 стартовый вид + 5 переход/показ + 3 ожидание), пусто 3 с. Тесты: `tests/node/engine.test.mjs` +2 (с флагом и без), `inspector-playback` — тест без «Динамики» переписан под новое поведение + новый ««Задержка 1» с «Динамикой» — стартовый вид перед КАЖДЫМ шагом, без двойной паузы».

- **Тайминги шага не зависят от «Динамики» (26.12.2026)**: ЖС-кадр теперь играет по мс-полям узла (`host.frameTimingFromNode` → `player-engine.stepTiming(frame)` → `node.delay1Ms/durationMs/responseMs`, их даёт `app-player.frameTimingMs`), а не по `frame.lifecycle` своего кадра — у многошкального узла (`frames[1..]`) и при «Показ» короче старых анимаций узла (`animationWindowMs`) время шага с галочкой и без расходилось. Без флага (плеер пациента) — `VissortStimulus.frameTiming(frame)`, как было. `frameTimingMs` берёт `frames[0].lifecycle`, а при его отсутствии — первый кадр с `lifecycle`. Замер прода (3/5/3/3, серия 2 шага, выборка 50 мс): без «Динамики» на экране 11 000 → пусто 3 050 → 11 000 мс, с «Динамикой» 11 050 → 3 000 → 11 000 мс. Тесты: `engine.test.mjs` +2, `inspector-playback` +1 (««Показ» короче старой анимации узла — время шага одинаково с «Динамикой» и без»).

- **Картинка без «Динамики» = стартовый вид кадра ЖС (27.12.2026)**: «Динамика» добавляет только временное изменение значений (D, яркость, масштаб, фон), поэтому вид статики обязан совпадать со стартовым видом кадра (t = 0). Было: `playStaticStep` и статическая ветка `resume()` рисовали `resolveView(node.raw, null, 0, dir)` → `viewFromNode(node)`, т.е. цвета/яркости/масштаб самого узла; у узла с блоком ЖС они расходятся с кадром (инспектор пишет `frames[0].start*`, старые данные, импорт) — ▶ без галочки показывал одно, с галочкой в первый момент (t = 0) другое. Фикс (`player-engine.js`): `normalizeNode` держит **`viewFrame = stimulusDynamic.frames[0]`** для любого узла с кадрами (независимо от `active`; сами `frames` по-прежнему играются только при `active === true`), новая `paintStatic()` = `resolveView(node.raw, node.viewFrame, 0, st.direction)` (тот же расчёт, что у первого кадра перехода) — ею пользуются `playStaticStep()` и статическая ветка `resume()`; `emit('stimulus', { t })` для статики стал `0` (было `1`). Контракт: html `#stim` и фон `#stim-display` статики побайтово равны виду кадра при t = 0, за шаг статики картинка рисуется один раз и не меняется; узлы без блока ЖС (`viewFrame === null`) — по цветам узла, как раньше (плеер пациента идёт через тот же движок и получил то же поведение). Миниатюры редактора (`app-editor.js` → `getStimulusSVG(node)`) и `player-single.js` (не на движке) не менялись. Тесты: `engine.test.mjs` +2 («статика без «Динамики»: картинка — стартовый вид кадра ЖС, а не цвета узла», «картинка шага одна и та же при вкл и выкл «Динамике»; «Динамика» меняет только значения во времени») + проверки `viewFrame` в `normalizeProgram`; `inspector-playback` +1 («картинка без «Динамики» = стартовый вид кадра с «Динамикой» и не меняется за шаг»).

- **Окно таймингов в плеере (28.12.2026)**: на экране ▶ появилось окно `#my-player-info` (левый верхний угол, `z-index: 10005`, `pointer-events: none`) — «Задержка 1 / Показ / Ожидание ответа / Задержка 2» в реальном времени: активный слот подсвечен и показывает остаток (`▶ Задержка 1: 0.6 с → 0.4 с`), шапка — «Шаг N/M» (+ «· ПАУЗА»). Источник данных — сам движок: `player-engine.js` держит `step.timeline` (границы слотов `delay1` → `show` → `response` от `now()` хоста; у статики один таймер на шаг, поэтому слоты считаются по времени, у ЖС — `delay1` / длительность перехода / `responseMs`) и `getState().timing` = `{ slot, remainingMs, totalMs } | null` (`timingNow()`); между шагами слот даёт ожидание `goWait(fn, ms, slot)` с меткой `'delay2'`/`'delay1'`. `pause()` запоминает `timing` (окно замирает), `resume()` сдвигает `timeline` на длительность паузы, так что остаток идёт с того же места. Отдельных таймеров на подсветку нет. Полные длины слотов берёт `app-player.js` (`timingById` из `programNodes` — `delay1Ms/durationMs/responseMs/delay2Ms`, т.е. ровно те, по которым играет движок), окно обновляется `setInterval(…, 50)` и снимается в `cleanupUi()` вместе с таймером. Тесты: `engine.test.mjs` +2 («окно таймингов: слоты шага идут по порядку, остаток убывает (статика)», «окно таймингов: ЖС-шаг по слотам, пауза замирает и продолжает с того же места»); `inspector-playback` +1 («окно таймингов в плеере идёт по слотам шага в реальном времени»).

- **Слоты шага: «Задержка 1» — пусто, «Показ» — стимул, «Ожидание ответа» — стимул скрыт (29.12.2026)**: требование владельца — «1. задержка 1: стимул не виден, ответы не ожидаются; 2. показ: генерируется новый стимул, стимул виден, ответы ожидаются; 3. ожидание ответа: стимул не виден, ответы ожидаются; 4. задержка 2: стимул не виден, ответы не ожидаются». В `player-engine.js` слоты разведены фазами `PHASE.DELAY → SHOW/ANIM → RESPONSE → WAIT`: флаг `host.delay1HoldsView` удалён (и из `app-player.js`), «Задержка 1» у всех хостов — пустой экран перед КАЖДЫМ шагом (стимул не рисуется, `answer()` возвращает `false` — `step.live` поднимается только со «Показа»). Статика: `playStaticStep` (таймлайн + таймер задержки) → `startStaticShow` (`paintStatic` + `stimulus` + `voice('look')`, `shownAt` = момент появления, таймер `durationMs`) → `endStaticShow` (при `responseMs > 0`: `host.hide`, фаза `response`, таймер `responseMs`; иначе `finishStep`). ЖС: `playDynamicStep` (пусто `delay1`) → `startAnim` (t = 0 + `stimulus` + `voice`) → `animTick` на t = 1 → при `responseMs > 0`: `host.hide`, фаза `response`, таймер; иначе `finishStep`. `step.timeline` не менялся — картинка и таймеры идут ровно по его границам. `resume()` рисует стимул только при `step.visible` («Показ»), в «Задержке 1» и «Ожидании ответа» экран остаётся пустым; `reactionTimeMs` считается от появления стимула. `app-player.js` → `resumeRun()` вешает мерцание/дефокус только при активном слоте `show`. Плеер пациента изменений не потребовал: у его узлов `responseMs: 0` (слота «Ожидание ответа» нет), `host.hide` по-прежнему вызывается только в конце шага. Тесты: `engine.test.mjs` (новый ««Задержка 1» — пустой экран без ответов, «Показ» — стимул и ответы, «Ожидание ответа» — без стимула» вместо двух тестов про `delay1HoldsView`; ЖС-тесты ждут кадр со «Показа», фаза после перехода — `response`; «пауза: возврат в «Ожидание ответа» не рисует стимул»), `inspector-playback` (три теста переписаны на пустую «Задержку 1» и скрытый стимул в «Ожидании ответа»), `dyn-colors` (««Задержка 1» — пустой экран перед кадром, переход стартует с t = 0»). Счётчик шагов окна (`getState().stepNumber`, 1…N) идёт с начала «Задержки 1»: `startNode` ставит 1, `playStep` — `seriesStep + 1`, поэтому всю «Задержку 2» окно показывает сыгранный шаг, а не следующий (`app-player.js` → `renderInfo()` берёт номер из движка). Прогон: `npm run test:node` 46, полный `npx playwright test --workers=1` — 71 passed / 2 skipped.

- **Связи нескольких узлов в редакторе (27.12.2026)**: DOM-элементы связей (`AppState.connectionElements`) хранились по ключу `fromId_toId`, поэтому две связи между одной парой узлов (ветки `correct`/`wrong`/`timeout` в один узел, петля + обычная связь) перезаписывали друг друга: рисовалась одна линия, цвет и «Удалить связь» из меню принадлежали только последней. Введён `connectionKey()` = `fromId_toId_[L]outcome` (`plain` — связь без ветвления) во всех местах: рендер, чистка при переключении галочки ветвления, `onDragMove`/`onResizeMove`. Ветки теперь стартуют из своего порта (`connectionEndpoints()`, 35/50/65 % высоты узла), обычная связь «Связать» — синяя `#38bdf8` вместо зелёной `#10b981` (совпадала с веткой «✅ правильный ответ» `#22c55e`), цвет линии ставится ПОСЛЕ `cssText` (петля раньше создавалась без цвета), у линий появились подсказки `title` и `data-outcome/from-id/to-id`, `updateConnectionElements` пропускает отсутствующие элементы. Тесты: `tests/editor.spec.js` +3 (две ветки в один узел и удаление одной из них, цвет «Связать» ≠ цвет ветки, петля + обычная связь одной пары и перетаскивание узла без исключений).

- **Режим «Сравнение» в редакторе (27.12.2026)**: (1) «💾 Применить» у узла `COMPARE` (и `READING`) ничего не сохранял — `applyInspectorChanges()` (`app-inspector.js`) знал только `STIMULUS`, а `updateInspector()` тут же перерисовывал инспектор из нетронутого узла. Добавлены `applyCompareInspectorChanges()` (режим, `pairsCount`, сетка, активные клетки и `cellParams` из превью, `seriesSize`/`seriesThreshold`/`seriesCount`/`adaptiveAcuity`, тайминги с единицами через `unitToMs`) и `applyReadingInspectorChanges()` (шрифт/жирность, острота, дистанция, цвет текста, фон `bgMode` + solid/split/gradient/dynamic, `readingDynamic*`, `duration`, `autoSaveBookmark`), общие имя/`isActive` — `applyCommonInspectorFields()`. (2) ▶ редактора (`app-player.js`) играл `COMPARE` как обычный «Стимул»: пустой экран и стрелки направлений. Теперь `programNodes` помечает такой узел `special: true`, а хост ведёт раунды сам (блок `CMP`): `cmpStart` → `cmpRound` (клетки `.grid-cell` в `#stim`, `getStimulusSVG` ядра) → ответ → `cmpProcessAnswer` → `cmpFinishSeries` → `engine.specialDone(...)` (переход к следующему узлу графа). «Сравнить направления» — две клетки, кнопки «Да (одинаковые)»/«Нет (разные)» на оверлее (`#my-compare-answers`) и ←/→ с клавиатуры (стрелки направлений скрыты); «Найти одинаковые» — `pairsCount` пар, клик по паре, `VissortCore.flashCell`. Пауза снимает таймеры и перезапускает раунд на «Продолжить», «Стоп»/«Выйти» — `clearCmpTimers()` в `teardown`. Окна `#my-player-info`/`#my-series-info` для узла сравнения рисуются из состояния хоста (`renderCompareInfo`/`renderCompareSeries`), наружу — `AppPlayer.getCompareState()`. Тесты: `tests/editor.spec.js` +4 (Apply сравнения; ▶ «Сравнить направления» с переходом к «Стимулу»; ▶ «Найти одинаковые»; Apply «Чтения»).

- **Сравнение: дистанция и случайное положение стимула (27.12.2026)**: у узла `COMPARE` не было ни поля дистанции, ни случайного положения стимула — размер стимула в клетках считался от `node.stimDistance || 1`. В инспекторе появилась секция «👁️ Дистанция и положение» (`#inp-cmp-dist` → `node.stimDistance`, `#inp-cmp-random-pos` → `node.singleRandomPos`), `applyCompareInspectorChanges()` пишет `stimDistance`/`stimPPI`/`singleRandomPos` до чтения клеток, а `readCells()` берёт дистанцию из поля — `cellParams[].size` пересчитывается `acuityToSizePx(V, d, ppi)`. Воспроизведение: `cmpCell` (`app-player.js`) и `createCellElement` (`player-single.js`) при `singleRandomPos` сдвигают SVG стимула внутри его клетки на случайную величину с запасом `(клетка − рамка − стимул) / 2` (аналог `AppUtils.randomCellOffset`), `defaultCellParams()` пациента берёт дистанцию узла раньше `userScenario.params.distanceMeters`. Новые узлы и загрузка сценария получают `stimDistance`/`stimPPI`/`singleRandomPos` по умолчанию (`app-editor.js`, `app-scenarios.js`). Тесты дописаны в существующие в `tests/editor.spec.js` (Apply сравнения и ▶ направлений).

- **Границы рабочего поля «Определение» / «Сравнение» (27.12.2026)**: в режимах «Определение» (узел `STIMULUS`/`DYNAMIC`) и «Сравнение» (`COMPARE`) рисуется рабочее поле — квадрат, вписанный в зону стимула, сторона = высота зоны минус блок ответов (высота блока + его отступ от низа зоны: 64 + 30 px у `#response-buttons` пациента и у `#my-response-arrows` / `#my-compare-answers` редактора). Ядро: `VissortCore.updateFieldBorder(container, block, visible)` кладёт в контейнер зоны (`#stim-display`) элемент `#field-border` (`position: absolute`, `pointer-events: none`, `z-index: 4`, рамка `2px rgba(255,255,255,.35)`), центрирует по горизонтали, прижимает к верху; замер блока запоминается (`block._fbReserve`), поэтому пока ответы скрыты (`display: none`) сторона не «прыгает» на всю зону; `window.resize` пересчитывает видимые рамки; `VissortCore.hideFieldBorder(container)` — скрыть. Включение — свойство узла `showFieldBorder` (по умолчанию `true`) из инспектора: чек-блок «🖼 Показывать границы рабочего поля» (`#inp-field-border`) в новой секции «🖼 Рабочее поле» у «Стимула» и строкой в секции «👁️ Дистанция и положение» у «Сравнения»; пишут `applyStimulusInspectorChanges()` / `applyCompareInspectorChanges()`, значения по умолчанию — `app-editor.js` и `app-scenarios.js`. Воспроизведение: ▶ редактора (`app-player.js` → `syncFieldBorder(node)` в `renderVisual` и `cmpRound`, скрытие в `cmpFinishSeries`/`cleanupUi`) и плеер пациента (`player-single.js` → `updateFieldBorder(node)` в `showNextStimulus`/`showDirectionComparison`/`showFindSameComparisonInternal`, `_callbacks.updateFieldBorder` в `player-graph.js`: «Стимул» — после показа стрелок, чтение и конец серии сравнения — скрытие; `player-session.stopPlayer` — скрытие). Плоский сценарий пациента (без узла) — границы включены. Тесты: `tests/editor.spec.js` (Apply сравнения — чек-блок сохраняется; ▶ направлений — квадрат «высота зоны минус блок «Да / Нет»»; новый ▶ «Определение» с проверкой скрытия чек-блоком), `tests/player.spec.js` (рамка у пациента).

### Известные хвосты (не закрыты)
- Внешние библиотеки: `cdn.jsdelivr.net` отдаёт 403 (Cloudflare-челлендж), поэтому всё, что оттуда грузилось, перенесено в репозиторий: `supabase.min.js` (UMD 2.121.0), `jszip.min.js` (3.10.1) и `sentry.min.js` — корень; `face-api.min.js` (0.22.2) — корень, веса `tiny_face_detector_model-*` / `face_landmark_68_model-*` (manifest + shard1) — `models/` (`loadFromUri('/models')` в `app-blink-camera.js`, `player-camera.js`, `vissort-onboarding.js`), шрифт Сивцева — `assets/fonts/Sivtsev-Eye-Chart.otf` (`FONT_URL` в `app.js` / `player-runtime.js`). Всё подключено локально в `admin.html` / `clinic.html` / `player.html` / `user.html` (лендинги почищены там же), CSP этих страниц больше не упоминает `cdn.jsdelivr.net`, файлы добавлены в `PRECACHE_URLS` `sw.js` (ветка jsdelivr в обработчике `fetch` осталась только для закэшированных старых HTML — комментарий «legacy»). `player-camera.js` использует только CPU-бэкенд face-api: wasm-бэкенд тянул jsdelivr. Внешних CDN-загрузок в рантайме не осталось — следит `tests/no-cdn.spec.js` (6 тестов).
- Калибровка и изолюминантность для ЖС — не реализованы.
- Контраст живёт в инспекторе (`app-inspector.js` → `bindContrastControls`); отдельной функции в `vissort-core` нет — если контраст понадобится в `gabor-test.html`, вынести расчёт в `VissortCore`.
- Периферийные точки — в инспекторе есть, в `app-player.js` не отрисованы (v11/v12 рисуют только то, что даёт движок: буква E / кольцо Ландольта). `buildPeripheralDots` остался в `player-animation.js`/`app-utils.js`, но из плеера редактора его больше никто не зовёт (превью-плеер удалён). Цифровой дефокус, сетка положения и случайное положение стимула из этого списка вышли 29.12.2026: их накладывает хост `app-player.js` (`renderVisual` → `AppUtils.buildDefocusFrame` / `pickSingleGridCell` + `applySingleGridPosition` / `applyRandomStimulusPosition`, клетка и смещение — один раз на шаг через `stepDecor`), при вкл и выкл «Динамике»; CSS-blur по `dfPeriBlur` остался только запасным путём (кадр не построился). Сетка и «Случайность» не взаимоисключающие (29.12.2026): клетку выбирает сетка, `randomCellOffset(size, gx, gy)` (`app-utils.js`, `player-animation.js`) даёт сдвиг стимула внутри клетки с запасом `(клетка − стимул) / 2` (стимул не выходит за границы клетки), `applySingleGridPosition(..., offset)` прибавляет его к центру клетки; смещение считается один раз на шаг — и в хосте (`stepDecor.gridOffset`), и у плеера пациента (`player-graph.js`, `player-single.js`).
- Узел `READING` в плеере редактора (`app-player.js`) не проигрывается: движок знает только стимул (статика/ЖС), а режим чтения живёт в `player-reading-mode.js`, которого в `admin.html` нет. Превью-плеер умел его играть, но был недостижим из ▶ — код в git (`6ca55c9:app-player-preview.js`). `COMPARE` из этого списка вышел 27.12.2026: раунды ведёт хост (блок `CMP` в `app-player.js`, см. §8).
- Габор — только стенд `gabor-test.html`, в основной редактор не перенесён.

### Техдолг (из PROJECT-MAP §12–13)
- P1: SW не precache'ит все модули; CSP без `frame-ancestors` (закрыто), дубли кода, мёртвые функции/константы, магические числа, смешение языков.

---

## 9. Тесты

`tests/*.spec.js` (15 файлов, 98 тестов, Playwright): ai-generator, camera, clinic, contrast, dyn-colors, dyn-toggle, editor, inspector-playback, login, no-cdn, offline, player, reading, schema, user. Запуск: `npx playwright test` — на 29.12.2026: **96 passed / 2 skipped** (`editor.spec.js` «переключение режима» — кнопка закомментирована в `admin.html`, см. HANDOFF грабли №8; `login.spec.js` «не-админ редиректится» — пропускается без `TEST_EMAIL`/`TEST_PASSWORD`, с ними 97 passed / 1 skipped). `user.spec.js` — 9 тестов на плеер пациента: модалка входа, сценарий и меню игр, старт/стоп, история, выход, отсутствие JS-ошибок и CDN-запросов, мастер калибровки камеры (2 теста: шаг камеры видит «Нет лица» → «Готово» сохраняет калибровку → камера плеера возвращается; «Пропустить всё» возвращает камеру). В CI (`.github/workflows/test.yml`) перед Playwright идут `npm run lint` (0 errors) и `npm run test:node`. `no-cdn.spec.js` — сторож против возврата внешних CDN: в HTML, скриптах и `sw.js` не должно быть загрузок с `cdn.jsdelivr.net`, локальные `face-api.min.js` / `models/*` / шрифт должны отдаваться (200) и лежать в precache. Локальный стенд: `npx --yes http-server -p 5500 -c-1`.

`inspector-playback.spec.js` (15 тестов) — проигрывание СЦЕНАРИЯ кнопкой ▶ в инспекторе `admin.html`: статика → таймаут → ЖС по связи → конец графа (цвета ЖС по шкале D, фон — шаг шкалы), переход по ответу стрелкой (`#my-response-arrows`), «✕ Выйти в редактор» (`#btn-exit-player`), остановка кадра посреди ЖС, пауза/продолжение/стоп кнопками оверлея (`#btn-pause-player` / `#btn-stop-player`), пауза по морганию с модалкой `#pause-modal`, тайминги кадра с «Динамикой» и без, окно таймингов `#my-player-info`. Что важно знать по этому пути:
- ▶ в админке запускает `AppPlayer` (`app-player.js`, v12 — хост над `player-engine.js`) — `app.js:860`; превью-плеер `app-player-preview.js` (очередь `playQueue`, «Проигрывание узлов завершено.») удалён 23.12.2026;
- кнопки ⏹/⏸ шапки (`#btn-player-stop` / `#btn-player-pause`) из ▶ по-прежнему `disabled` и перекрыты оверлеем — управление живёт на оверлее: `#btn-pause-player` / `#btn-stop-player` (и «✕ Выйти в редактор»);
- тайминги узла — в МИЛЛИСЕКУНДАХ: `normalizeNode` читает `duration`/`response` как секунды, поэтому хост переводит поля редактора в явные `durationMs`/`delay1Ms`/`delay2Ms` (`showWindowMs`: «Показ» не короче анимаций узла), а `response` обнуляет (v10 его не читал); у ЖС тайминги свои — `frame.lifecycle` (сек);
- пауза: движок стоит, хост прячет стимул; на `resume()` движок сам перерисовывает текущий вид, но только в «Показе» (в «Задержке 1» и «Ожидании ответа» экран пустой — стимул не возвращается);
- «Выйти в редактор» и ⏹ больше не «доигрывают» сценарий: `engine.stop()` снимает таймеры и rAF-кадр (`#stim` остаётся пустым, оверлей скрыт).

`tests/node/*.test.mjs` (47 тестов, `node --test` через `npm run test:node`, браузер не нужен, ~0.6 с): песочница `tests/node/helpers/sandbox.mjs` грузит браузерные IIFE (`vissort-core.js`, `vissort-stimulus.js`, `player-engine.js`) в vm-контекст с виртуальными часами (у `document` — заглушка с `body.style` и `querySelectorAll`). `stimulus.test.mjs` — эквивалентность `vissort-stimulus.js` старому `VissortCore.playDynamicStimulus` (SVG + заливка фона в каждой точке t) + тайминги/заливка/вид/сид/контраст; `engine.test.mjs` — `player-engine.js` (статический шаг, ЖС по кадрам, серия, пауза/продолжение с перерисовкой вида, stop, ветвление графа, `normalizeProgram`); `graph.test.mjs` — хост `player-graph.js` над движком: серии узла, переход по связи, конец графа, счётчики неверных ответов, повтор по «Задержке 2», серия без ответов → пауза + resume с того же места, особые узлы `COMPARE`/`READING`, пауза на них и возврат, `holdShow`/`replay`, `canShow` (показ ждёт стабилизации), пауза снимает таймер показа и `resume` доигрывает остаток окна, невалидный ответ не закрывает шаг (стенд: реальные `vissort-core`/`vissort-stimulus`/`player-engine` + заглушки `PlayerState`, `PlayerReadingMode`, `PlayerGraph.setCallbacks`). Playwright их не подхватывает: `testMatch: '**/*.spec.js'` в `playwright.config.js`.

---

*Составлено по `docs/PROJECT-MAP.md` (2026-10-19) + ревизия кода 23.11.2026, актуализация 23.12.2026 и 29.12.2026.*
