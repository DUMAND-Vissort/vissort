# Vissort — HANDOFF (актуально на 29.12.2026)

> ## 🚀 Точка входа для нового чата (29.12.2026)
>
> **Состояние:** ветка `main`, рабочее дерево чистое, всё запушено в `origin/main` (последний коммит — этот блок
> документации; перед ним три задачи выгрузки: `d8d060c`, `070e2bd`, `217e5d0`). Прод — GitHub Pages
> (vissort.com). SW cache-first для JS → клиентам после деплоя нужен второй refresh; `CACHE_VERSION` поднимает бот
> (`chore: bump SW cache [skip ci]`), поэтому перед push — `git fetch` + `git rebase origin/main`.
>
> **Проверка на этот момент:** `npm run lint` — 0 errors (224 warnings); `npm run test:node` — 59 pass / 0 fail;
> `npx playwright test` — **122 passed / 2 skipped** (124 теста, 16 файлов `tests/*.spec.js`). CI
> (`.github/workflows/test.yml`): `npm run lint` → `npm run test:node` → `npx playwright test`.
>
> **Последние три задачи — кнопки выгрузки в Excel в шапке админки** (`app-export.js`, `window.AppExport`; данные
> берутся из облака: `Data.fetchCloudUsers/fetchCloudScenarios/fetchCloudResults`):
> - `d8d060c` — `#btn-export-results`: все результаты тренировок одной таблицей, `test_results` + `profiles`
>   через `mergeResults` (Email, ФИО), лист «Результаты», файл `Результаты_YYYY-MM-DD.xlsx`.
> - `070e2bd` — `#btn-export-user-results`: `VissortDialog.prompt` спрашивает email/ФИО, `findUser()` (сначала
>   точное совпадение email, затем ФИО/ID, затем вхождение подстроки; без учёта регистра), `test_results`
>   фильтруются по `user_id`, лист «Результаты <ФИО>», файл `Результаты_<ФИО или email>_YYYY-MM-DD.xlsx`
>   (`fileSafe`), пустой ввод / пользователь не найден / нет записей → уведомление, файл не создаётся.
>   `exportList` принимает `sheetName`/`filePrefix`/`emptyText` как значение или функцию от строк (`val()`).
> - `217e5d0` — все четыре кнопки выгрузки переведены на `btn-icon` (26×26, как остальные кнопки шапки), подписи
>   переехали в `title`: `#btn-export-users` 👤, `#btn-export-scenarios` 🗂, `#btn-export-results` 📊,
>   `#btn-export-user-results` 🧾. Inline `font-size: 12px` убран.
> - Тесты выгрузок — `tests/export.spec.js` (13, мок облака + чтение листа из zip), разбор xlsx — `tests/node/xlsx.test.mjs`.
>
> **В силе с прошлых сессий:** `#protocol-panel` скрыт в `admin.html` (в `clinic.html` оставлен — на нём `tests/clinic.spec.js`);
> в шапке порядок «📚 Открыть (Библиотека) → 💾 Сохранить»; CDN-хвост закрыт (`tests/no-cdn.spec.js`), `face-api.min.js`,
> `models/*` и шрифт Сивцева — локальные; плеер пациента `user.html` под тестами (`tests/user.spec.js`).
>
> **Бэклог (детали — в §🎯 Бэклог), ничего не начато:** П2 — калибровка/изолюминантность ЖС; П3 — периферийные точки
> и `READING` в плеере редактора; П4 — Габор в основном редакторе; П5 — идеи.
>
> **Возможные следующие просьбы владельца:** вернуть текстовые подписи на кнопках выгрузки (тогда они шире остальных
> кнопок шапки — компромисс обсуждён 29.12.2026), фильтр/диапазон дат в выгрузках, отдельные листы по узлам.
>
> **Как работать (правила владельца):** первое сообщение для нового чата — готовый шаблон `docs/NEW-CHAT-MESSAGE.md`;
> в ответе только итог — результат → файлы/коммит → проверка (команда и её
> итог) → что осталось; без планов, рассуждений, пересказа прочитанных файлов и диффов. Один коммит = одна задача,
> сообщение на русском. После правок: `npm run lint` (0 errors), точечные спеки, затем полный `npx playwright test`.
> Терминал VS Code периодически теряет shell integration — длинные прогоны писать в файл
> (`npx playwright test > pw.txt 2>&1`) и читать результат из файла; флак `reading.spec.js` (грабли №18) —
> перезапустить, а не «лечить».

---

> **Релиз 25.12.2026: ветка влита в `main` и выложена на vissort.com** (merge-коммит `c71184c`, бот поднял `CACHE_VERSION`
> → `vissort-20261225-c71184c`). Проверено на проде: `admin.html` грузит `player-core.js → vissort-stimulus.js →
> player-engine.js → app-player.js`, `AppPlayerPreview` = `undefined`, `[AppPlayer] loaded (v12 …)`, `[app] init() failed`
> в консоли нет; `app-player-preview.js` и `Neyroikonika.pdf` отдают 404. Клиентам с установленным SW после деплоя нужен
> второй refresh (HTML network-first, JS cache-first).
>
> Переписано **по факту кода**. Предыдущая версия (20.11.2026) устарела: в ней `init()` числился сломанным,
> а яркость — «непроверенной». Оба пункта уже закрыты.
>
> Ветка: `feature/branching-wip` (влита в `main`, ветка сохранена как архив).
> Коммиты: `b9f83ac` (init/зум), `5fc668e` (яркость/ЖС/кодировка), `9bea25f` (autocomplete), `af6f0f9` (ARCHITECTURE),
> `9cb48b4` + `77ecebf` (шкала D ↔ λ, LCA), `0665ebc` (единый вид стимула: цвет/яркость/размер в статике и ЖС),
> `6ca55c9` (плеер редактора → `player-engine.js`, v11), `64e4818` (превью-плеер удалён, ⏸/⏹ на движке, v12),
> `2b45ffb` (фикс `init()` + модалка паузы над оверлеем), `cc4efd0` (precache дозаполнен, PDF в `.gitignore`),
> `c71184c` (мерж в `main`).
> Проверка 25.12.2026: `npx playwright test` → 65 passed / 2 skipped (`npm run test:node` → 27 passed), дерево чистое.
>
> **Обновление 26.12.2026 (уже на проде):** `65e1499` — лишний `<script>` в `admin.html` (ломал inline-fallback) +
> `VLog` в `eslint.config.js`; `7b90fe9` — шаг 3 миграции: `player-graph.js` → `player-engine.js` (см. §8);
> фикс ▶ в редакторе — тайминги узлов в мс (см. §9). `CACHE_VERSION` бот поднял до `vissort-20261226-7b90fe9`
> (и ещё раз после фикса §9). e2e: `editor` 10+1 skip, `inspector-playback` 6, `dyn-colors` 14, `dyn-toggle` 4,
> `schema` 3, `contrast`, `reading`, `player` 5, `camera`+`clinic` 10, `npm run test:node` 39 — зелёные.
> **Правка 26.12.2026 (после §11):** «Задержка 1» = стартовый вид на экране перед каждым шагом, одинаково
> при вкл/выкл «Динамике» (`host.delay1HoldsView` в `player-engine.js`, ставит `app-player.js`) — см. §12.
> **Заменено 29.12.2026:** «Задержка 1» снова пустой экран (стимул не виден, ответы не принимаются), «Показ» —
> стимул на экране, «Ожидание ответа» — стимул скрыт, ответы идут, «Задержка 2» — пусто; флаг `delay1HoldsView`
> удалён — см. §12 (последний абзац).
> **Уточнение 26.12.2026:** тайминги шага не зависят от «Динамики» и у ЖС-кадра — `host.frameTimingFromNode`
> (`player-engine.js` → `stepTiming(frame)`), см. §12.
> **Фикс 27.12.2026:** картинка без «Динамики» = стартовый вид кадра ЖС (t = 0), а не цвета узла —
> `viewFrame` / `paintStatic()` в `player-engine.js`. «Динамика» добавляет только изменение значений во времени,
> сама картинка от галочки не зависит, см. §12.
>
> **29.12.2026 (ветка `main`):** CDN-хвост закрыт — `face-api.min.js`, веса `models/*` и шрифт Сивцева
> `assets/fonts/Sivtsev-Eye-Chart.otf` лежат в репозитории, `cdn.jsdelivr.net` убран из CSP, сторож —
> `tests/no-cdn.spec.js` (6 тестов); флейк тайминг-тестов `inspector-playback` вылечен (слоты меряются по
> `performance.now()`); в CI добавлены `npm run lint` (0 errors) и `npm run test:node`; плеер пациента `user.html`
> впервые под функциональными тестами (`tests/user.spec.js`, 9 тестов, включая калибровку камеры); починен мастер
> калибровки на `user.html`: шаг «Калибровка камеры» больше не виснет на «Проверка…» — на время мастера глушится
> цикл детекции камеры плеера (CPU-бэкенд вешал главный поток). Полный прогон:
> `npx playwright test` — **89 passed / 2 skipped** (91 тест, 15 файлов), `npm run test:node` — 47. Подробности — §12 (последние блоки).
>
> **Фикс 27.12.2026 (связи нескольких узлов, `app-editor.js`):** DOM-элементы связей хранились по ключу `fromId_toId`,
> поэтому между одной парой узлов рисовалась только одна линия — вторая ветка (`correct`/`wrong`/`timeout`) или петля
> перезаписывала первую и не удалялась из меню; обычная связь «Связать» рисовалась зелёным `#10b981`, почти как ветка
> «✅ правильный ответ» `#22c55e` (на графе два зелёных луча из узла), а петля при создании оставалась без цвета
> (`cssText` затирал `borderTopColor`). Теперь ключ `AppEditor.connectionKey()` = `fromId_toId_[L]outcome`
> (`plain` — без ветвления), ветки стартуют из своего порта (35/50/65 % высоты узла), обычная связь — синяя `#38bdf8`,
> у линий есть подсказки (`title`), `updateConnectionElements` пропускает отсутствующие элементы. Тесты:
> `tests/editor.spec.js` +3 (две ветки в один узел и удаление одной из них, цвет «Связать» ≠ цвет ветки, петля + обычная
> связь одной пары и перетаскивание узла без исключений). Полный прогон: `npx playwright test` — **92 passed / 2 skipped**
> (94 теста, 15 файлов), `npm run lint` — 0 errors, `npm run test:node` — 47.
>
> **Фикс 27.12.2026 (режим «Сравнение», `app-inspector.js` + `app-player.js`):** «💾 Применить» в инспекторе сравнения ничего
> не сохранял (`applyInspectorChanges` знал только `STIMULUS` — та же дыра была у «Чтения»), а ▶ редактора не играл узел
> `COMPARE` вовсе: движок играл его как «Стимул» (пустой экран, стрелки направлений вместо Да/Нет). Теперь есть
> `applyCompareInspectorChanges` / `applyReadingInspectorChanges`, а особый узел ведёт хост `app-player.js` (блок `CMP`:
> две клетки + «Да (одинаковые)»/«Нет (разные)» и ←/→ для направлений, пары по клику для «Найти одинаковые», серии по
> `seriesThreshold`/`seriesCount`, пауза/продолжение, переход к следующему узлу через `specialDone`). Тесты:
> `tests/editor.spec.js` +4 (Apply сравнения и чтения, ▶ направлений с переходом к «Стимулу», ▶ «Найти одинаковые»).
> Полный прогон: `npx playwright test` — **96 passed / 2 skipped** (98 тестов, 15 файлов; был один флак `reading.spec.js`
> «старт открывает viewport чтения» — при перезапуске 5/5, см. грабли №18), `npm run lint` — 0 errors (224 warnings),
> `npm run test:node` — 47. `READING` в плеере редактора не играл (бэклог П3; закрыт 27.12.2026 — см. блок ниже).
>
> **Фикс 27.12.2026 (сравнение: дистанция и «Случайное положение стимула»):** жалоба владельца — у узла `COMPARE`
> нельзя было задать дистанцию (размер стимула в клетках считался от жёстких 1 м) и не было случайного положения стимула.
> В инспектор сравнения добавлена секция «👁️ Дистанция и положение»: `#inp-cmp-dist` → `node.stimDistance`,
> `#inp-cmp-random-pos` → `node.singleRandomPos`; `readCells()` берёт дистанцию из поля, поэтому `Apply` пересчитывает
> `cellParams[].size` (`acuityToSizePx(V, d, ppi)`). В плеере редактора (`app-player.js` → `cmpCell`) и у пациента
> (`player-single.js` → `createCellElement`) при `singleRandomPos` стимул смещается внутри своей клетки на случайный
> сдвиг с запасом `(клетка − рамка − стимул) / 2`; `defaultCellParams` пациента берёт дистанцию узла
> (`gCurrentCompareNode.stimDistance`). Новые узлы и загрузка сценария получают `stimDistance`/`stimPPI`/`singleRandomPos`
> по умолчанию (`app-editor.js`, `app-scenarios.js`). Тесты дописаны в существующие (Apply сравнения — дистанция,
> пересчёт размера, случайное положение; ▶ направлений — `translate` у стимула в клетках): `tests/editor.spec.js`
> 12 passed + 1 skip, полный `npx playwright test` — **96 passed / 2 skipped**, `npm run lint` — 0 errors (224 warnings).
>
> **Фикс 27.12.2026 (границы рабочего поля «Определение» и «Сравнение»):** запрос владельца — «для режимов определение
> и сравнение надо создать границы рабочего поля… квадрат со стороной равной высоте без высоты блока стрелок, сделай
> чек-блок включения-отключения видимости». В `vissort-core.js` добавлены `updateFieldBorder(container, block, visible)` /
> `hideFieldBorder(container)`: в зону стимула (`#stim-display`) кладётся `#field-border` — квадрат со стороной
> «высота зоны минус блок ответов» (высота блока + его отступ от низа зоны, у редактора и пациента это 64 + 30 = 94 px),
> по центру зоны по горизонтали, `pointer-events: none`, пересчёт на `resize` (запас запоминается на блоке — пока ответы
> скрыты, границы не «прыгают»). В инспекторе появился чек-блок «🖼 Показывать границы рабочего поля»
> (`#inp-field-border` → `node.showFieldBorder`, по умолчанию `true`) — секция «🖼 Рабочее поле» у «Стимула» и строка в
> секции «👁️ Дистанция и положение» у «Сравнения». Рисуют: ▶ редактора (`app-player.js` → `syncFieldBorder` в
> `renderVisual` и `cmpRound`) и плеер пациента (`player-single.js` → `updateFieldBorder` в `showNextStimulus` /
> `showDirectionComparison` / `showFindSameComparisonInternal`, `_callbacks.updateFieldBorder` в `player-graph.js`:
> «Стимул» после показа стрелок, чтение и конец серии сравнения — скрытие, `player-session.stopPlayer` — скрытие).
> Тесты: `tests/editor.spec.js` (Apply — чек-блок выключается и сохраняется; ▶ направлений — квадрат «высота зоны минус
> блок «Да / Нет»»; новый ▶ «Определение» — квадрат, прижатый к верху зоны, и скрытие выключенным чек-блоком),
> `tests/player.spec.js` (границы у пациента в плоском «Определении»). Полный прогон: `npx playwright test` —
> **97 passed / 2 skipped** (99 тестов, 15 файлов), `npm run lint` — 0 errors (224 warnings), `npm run test:node` — 47.
>
> **Фикс 27.12.2026 (всё воспроизведение внутри рабочего поля):** запрос владельца — «проигрывание сценариев и отображение
> стимулов и сетки должно располагаться в пределах рабочего поля; все размеры и соотношения только в пределах этого поля».
> Раньше рамка `#field-border` была только разметкой поверх зоны, а стимул, сетка положения, клетки «Сравнения» и периферия
> считались от всей зоны стимула (`#stim-display`). Теперь **рабочее поле — это сам контейнер стимула**: в
> `vissort-core.js` появились `fieldRect(container, block)` (квадрат: сторона = высота зоны минус блок ответов, по центру,
> `top: 0`) и `applyFieldArea(container, block, visible, workEl)` — она переносит `#stim` в этот квадрат
> (`position: absolute`, `left/top/width/height`, `overflow: hidden`), а `updateFieldBorder(container, block, visible, workEl)`
> делает и поле, и рамку одним замером (`hideFieldBorder(container, workEl)` возвращает `#stim` ко всей зоне). Заодно
> `fieldBorderReserve` меряет скрытый блок ответов, временно показав его `visibility: hidden` — сторона поля больше не
> «прыгает» на всю зону на первом шаге серии. Раскладка читает размеры от `#stim`, а не от зоны:
> `player-animation.js` и `app-utils.js` (сетка положения, `randomCellOffset`, случайное положение стимула, периферия и
> её слой `#peri-layer`, линии `.single-grid-overlay`, кадр дефокуса — теперь они внутри поля), `player-single.js`
> (`createCellElement` — клетки поля) и `app-player.js` (`cmpCell` — клетки поля). Порядок: блок ответов и поле ставятся
> ДО раскладки стимула/клеток (`showNextStimulus`, `showDirectionComparison`, `showFindSameComparisonInternal`,
> `player-graph.hostRender`, `renderVisual`, `cmpRound`); размеры стимула по остроте/дистанции/PPI остались физическими
> (это размер в мире, а не доля поля). Тесты: `tests/editor.spec.js` (▶ «Определение» — `#stim` = рамка, линии сетки = поле,
> стимул со случайным сдвигом внутри поля; ▶ направлений — `#stim` = рамка, клетки не выходят за поле),
> `tests/player.spec.js` (у пациента `#stim` = рамка, стимул внутри поля), `tests/inspector-playback.spec.js` (ожидания
> сдвига сетки считаются от `#stim` + проверка, что поле внутри зоны). Полный прогон: `npx playwright test` —
> **97 passed / 2 skipped** (99 тестов, 15 файлов), `npm run lint` — 0 errors (224 warnings), `npm run test:node` — 47.
>
> **Фикс 27.12.2026 (сравнение: цвета и параметры клеток в инспекторе):** жалоба владельца — «не сохраняет цвета
> в инспекторе». Причина: `updateCompareInspector` рисует `#insp-cmp-cells` с нуля, а `renderCells()` брал значения
> только из уже нарисованных блоков (`readCells()` пустого контейнера = `[]`) → пикеры показывали значения по умолчанию
> (белый стимул, чёрный фон, V 1.0, 2000 мс), хотя в `node.cellParams` цвета сохранялись. Теперь `renderCells()` берёт
> параметры из `node.cellParams` по месту клетки в сетке (`nodeParamFor` — строка/столбец), а правки, сделанные до
> перерисовки (смена размера сетки), переносятся по `prevSel`, а не по индексу. Заодно у пациента в графе
> `showFindSameComparison` (`player-single.js`) читает «Количество пар» из узла (`gCurrentCompareNode.pairsCount`), а не
> только из плоского сценария, и `defaultCellParams` учитывает `node.stimPPI`. Тесты: `tests/editor.spec.js` — Apply
> сравнения (цвета стимула/фона, V, время клетки, повторный выбор узла) и все поля инспектора после Apply (сетка, серия,
> тайминги с единицами), ▶ направлений (цвета клеток в плеере: `fill` SVG и фон клетки). Прогон:
> `tests/editor.spec.js` + `tests/player.spec.js` — **18 passed / 1 skipped**, `npm run lint` — 0 errors (224 warnings),
> `npm run test:node` — 47. Открытый вопрос: поле «Ожидание ответа» (`node.response`) у сравнения в плеерах не
> используется — окно ответа равно «Времени (мс)» клетки/«Времени показа» узла.
>
> **Фикс 27.12.2026 (чтение в ▶ редактора):** жалоба владельца — «проверь чтение. не работает». Причина та же, что у
> сравнения: движок знает только «Стимул», а узел «Чтение» играл хост — до этого `programNodes` (`app-player.js`) отдавал
> `READING` движку как обычный «Стимул» (пустой экран: у узла нет `stimType`). Теперь `READING` помечается `special` и его
> ведёт хост (блок `READ` в `app-player.js`), как в плеере пациента (`player-graph.playGraphReading`): текст книги узла
> (`node.bookId` → `window._books`, иначе первая книга, иначе `node.bookText`/«Текст не задан.») в `#reading-viewport`,
> шрифт и жирность — `applyReadingFontForNode`, размер — `acuityToFontSizePx(readingAcuity, readingDistance, readingPPI)`,
> цвет текста — `readingTextColor`, фон — `applyReadingBackground` (`nodeToReadingParams`: сплошной / две половины /
> градиент / динамический с индикатором ЖС). Листание — кнопки `#reading-toolbar` и ←/→, пробел — скрыть/показать текст
> (те же функции `app.js`, общее состояние `readingPage`/`readingPaused`); «Время показа» 0 — как у пациента, чтение до
> 60 с; по истечении — `specialDone('done')` и переход по связи. Пауза снимает таймер и прячет текст, «Продолжить»
> переигрывает узел заново (как `PlayerGraph.resume`). Тест: `tests/editor.spec.js` — «Воспроизведение чтения —
> admin.html» (текст из книги, шрифт/жирность/размер/цвет/фон из полей узла, панель видна, `#stim` пуст, стрелки скрыты,
> затем переход к «Стимулу» по связи и скрытие текста). Прогон: `npx playwright test` (все спеки) —
> **99 passed / 2 skipped** (101 тест), `npm run lint` — 0 errors (224 warnings), `npm run test:node` — 47.
>
> **Ответ в чтении (27.12.2026, вслед за фиксом):** жалоба владельца — «в чтении нет ответов» → чтение в ▶
> закрывалось только «Временем показа» узла, ответить было нечем. Теперь узел закрывает и «⏹ Закончить» в панели
> чтения — как в плеере пациента (`player-runtime.js` → `finishGraphReading`): `app-player.js`, `onReadFinishClick` →
> `readFinish('кнопка «Закончить»')` (свой слушатель на запуск, снимается в `teardown`), «Время показа» остался
> запасным выходом (0 — 60 с). Когда ▶ не крутит чтение (режим чтения редактора), `READ.node` пуст и кнопка работает
> как раньше (`finishReadingNode` в `app.js` — он только прячет панель и чистит текст, ходу ▶ не сообщает, поэтому
> слушатель у хоста свой). Тест: `tests/editor.spec.js` → «⏹ «Закончить» закрывает чтение по ответу, не дожидаясь
> «Времени показа»» (`duration` 30 с, узел закрывается быстрее 5 с, текст убран, в логе «Чтение завершено»). Прогон:
> `npx playwright test` — **100 passed / 2 skipped** (102 теста), `npm run lint` — 0 errors (224 warnings).
>
> **Рабочее поле чтения и кнопки остроты (27.12.2026):** требование владельца — «установи для чтения рабочее поле,
> как для других режимов; «Не вижу» — размер шрифта на остроту −0.1, «Вижу хорошо» — +0.1; при переформатировании
> текста всегда сохраняется активная страница». (1) Рабочее поле: `app-player.js` → `readFieldLayout(node)` после
> показа панели листания — `VissortCore.updateFieldBorder(stimDisplay, #reading-toolbar, node.showFieldBorder !== false,
> #reading-viewport)`, то есть текст живёт в том же квадрате, что стимул «Определения» (сторона = высота зоны минус
> панель листания), а не во всей зоне; рамке поднят `z-index` 12 (у ядра 4, у текста 10 — иначе не видна),
> `overflow-x: auto` для листания по страницам, нижний `padding` `#reading-content` 20 px (отступ «под панель» нужен
> только без поля); `readHideDom` снимает поле (`hideFieldBorder(stimDisplay, vp)`) и возвращает отступ. (2) Кнопки
> панели: `readStart` выставляет `window._currentReadingNodeId`, поэтому общий обработчик `app.js` →
> `changeAcuityByStep` меняет `node.readingAcuity` ±0.1 (кламп 0.1…1.0) и размер шрифта (раньше id узла никто не
> выставлял и кнопки молча выходили); дистанция в `readStart` теперь та же, что в `changeAcuityByStep`
> (`currentDistanceMeters || node.readingDistance || readingDistance || 1`) — иначе размер «прыгал» после нажатия.
> (3) Активная страница при переформатировании сохраняется: `changeAcuityByStep`, загрузка шрифта и «Жирный» в
> `app.js` скроллят на `readingPage` (было — на 0), то же у плеера пациента (`player-runtime.js`, «Не вижу»/«Вижу
> хорошо» → `wasPage`); хост в `readStart` сбрасывает `readingPage = 0` и разбивает страницы через `readReflow()`
> (колонки + `scrollReadingToPage(readingPage)`). (4) Инспектор чтения (`app-inspector.js`: `updateReadingInspector`
> / `applyReadingInspectorChanges`) получил чек-блок «🖼 Показывать границы рабочего поля» (`#inp-field-border` →
> `node.showFieldBorder`, по умолчанию поле включено). `AppPlayer.getReadingState()` отдаёт ещё
> `acuity`/`page`/`totalPages`. Тест: `tests/editor.spec.js` → «▶ «Чтение»: рабочее поле; «Не вижу»/«Вижу хорошо» —
> острота ±0.1 и та же страница» (квадрат = зона минус панель, рамка = поле и поверх текста; «Не вижу» → V 0.4,
> шрифт под 0.4, страниц стало больше, остались на 2-й; «Вижу хорошо» → V 0.5, шрифт и страницы как были, снова 2-я;
> снятая галочка — поле выключено, текст на всю зону). Прогон: `npx playwright test` — **101 passed / 2 skipped**
> (103 теста), `npm run lint` — 0 errors (224 warnings), `npm run test:node` — 47 pass.
>
> **Текст чтения по ширине с переносами (29.12.2026):** «справа не форматируется, форматирование надо с переносами,
> межстрочный интервал 1,5» — в `#reading-content` (`admin.html`, `clinic.html`, `player.html`, `user.html`) стоит
> `text-align: justify; text-justify: inter-word`, переносы включены (`-webkit-hyphens: auto; hyphens: auto`,
> `word-break: normal` — было `hyphens: none; word-break: keep-all`, из-за чего при крупном шрифте и узкой колонке
> слова не влезали и правый край не выравнивался), `line-height: 1.5` задан и на `#reading-content` (`<html lang="ru">`
> на всех страницах — словарь переносов Chromium русский, работает). JS выравнивание не перебивает. Проверки — в
> существующих тестах: `tests/editor.spec.js` (▶ «Чтение» — `justify` у текста и абзаца, `hyphens: auto`, межстрочный
> 1,5), `tests/reading.spec.js` (текст из сценария — `justify` + `hyphens: auto`). Прогон:
> `tests/reading.spec.js tests/editor.spec.js` — 22 passed / 1 skipped.
>
> **Межстрочный и межзнаковый интервал чтения (29.12.2026):** запрос владельца — «окошко задания значения
> межстрочного интервала в диапазоне 1.0–5.0 с шагом 0.5» и такое же «межзнакового». В инспекторе «Чтение»
> (`app-inspector.js`, секция «Отображение») два поля: `#inp-reading-line-height` → `node.readingLineHeight`
> (по умолчанию 1.5 — множитель CSS `line-height`) и `#inp-reading-letter-spacing` → `node.readingLetterSpacing`
> (по умолчанию 1.0; **шкала — десятые доли кегля**: `letter-spacing = (k / 10)em`, т.е. 1.0 → 0.1em … 5.0 → 0.5em,
> шаг 0.05em — обычная шкала трекинга, растёт вместе с размером по остроте; уточнено владельцем 29.12.2026,
> раньше было `(k − 1)em`). «💾 Применить»
> клампит 1.0…5.0 и округляет к шагу 0.5. Применение: `applyReadingFontForNode` (`app.js` — редактор и ▶
> редактора через `app-player.js`), `PlayerReadingMode.applyReadingFont` (`player-reading-mode.js` — плеер
> пациента, параметры из узла через `player-graph.js`, у плоского сценария — из его `params`). Дефолты узла —
> `app-editor.js` (`createNewNode`) и `app-generator.js` (`modeParamsToReadingNode`), нормализация старых
> сценариев — `app-scenarios.js`. Тесты: `tests/editor.spec.js` («Применить» — диапазон/шаг/дефолты полей плюс
> сохранение 2.5 и 2.0; ▶ «Чтение» — межстрочный 2.5 и межзнаковый 0.2 кегля), `tests/reading.spec.js`
> (сценарий — 2.0 и 0.15 кегля).
>
> **Рабочее поле чтения в плеере пациента + пустая строка в начале текста (29.12.2026):** запрос владельца —
> «нужно рабочее поле для чтения в плеере пациента» и «во всех текстах добавляй 1 пустую строку в начале
> текста». Плеер пациента получил то же поле, что ▶ редактора: `PlayerReadingMode.applyReadingField`
> (`player-reading-mode.js`) вызывает `VissortCore.updateFieldBorder(#stim-display, #reading-toolbar, on,
> #reading-viewport)` — рабочий элемент сам `#reading-viewport`, поэтому текст живёт в квадрате «высота зоны
> минус панель листания», а не во всей зоне; рамка поднята на `z-index: 12` (поверх текста), `overflow-x: auto`
> сохранён (ядро ставит `hidden`), нижний отступ `#reading-content` — 20px при включённом поле и прежний CSS
> без поля. Поле включается узлом (`showFieldBorder !== false`, `player-graph.js` передаёт его в
> `PlayerReadingMode.start`; у плоского сценария — дефолт «включено»), снимается в `hideDOM`
> (`hideFieldBorder`, сброс `paddingBottom`). При `resize` окна поле, колонки и страницы пересчитываются
> заново. Первая строка текста: оба рендерера (`app-player.js` `readStart`, `player-reading-mode.js` `start`)
> ставят перед абзацами пустой `<p style="margin:0"><br></p>` — ровно одна строка текста, первая строка больше
> не уходит под кнопки панели чтения (⏸/■ в правом верхнем углу зоны). В `AppPlayer.getReadingState()` число
> абзацев выросло на 1 (2 → 3, 1 → 2, 90 → 91). Тесты: `tests/reading.spec.js` (новый кейс — рамка поля видна,
> поле — квадрат, рамка совпадает с полем, поле над панелью листания, первая строка пустая и ровно в одну
> строку), `tests/editor.spec.js` (▶ «Чтение» — пустая первая строка и её высота = `line-height`).
>
> **Чтение: HTML-коды книги снимаются (29.12.2026):** запрос владельца — «при форматировании текста убрать
> html коды типа `<ul><a name=3></a><h2>`». Чистка одна на весь проект — `VissortCore.stripHtml(text)`
> (`vissort-core.js`, ядро грузится и в `admin.html`, и в `player.html`/`user.html`): сначала разворачиваются
> `&lt;`/`&gt;` (в книгах так прячут теги), затем снимаются `<script>/<style>` с содержимым и комментарии,
> `</p> </div> </li> </h1…6> </tr> </ul> </ol> </table> </section> </article> </blockquote> </title> </subtitle>`
> и `<br>` дают перенос строки (абзац), потом снимаются все теги вида `<буква|/|!|?>…>`, и только затем
> разворачиваются сущности (`&nbsp; &quot; &apos; &mdash; &ndash; &hellip; &laquo; &raquo; &ldquo; &rdquo;
> `&#N;`/`&#xH;`, `&amp;` последним). Тег — только `<` + имя/слэш/`!`/`?`, поэтому «a < b и c > d» в тексте цело.
> Где применяется: при импорте книги — `handleBookPickerFileUpload` (`app-scenarios.js`) и загрузка текста в
> генератор (`app.js`, `#reading-file-input`), т.е. в `window._books` хранится уже чистый текст; и дополнительно
> при показе — `app-player.js` (`readStart`, ▶ редактора) и `player-reading-mode.js` (`start`, плеер пациента),
> чтобы чистились и книги, загруженные раньше. Тест: `tests/reading.spec.js` → «HTML-коды книги снимаются — в
> ядре и в области чтения». Прогон: `npx playwright test` — **103 passed / 2 skipped** (105 тестов).
>
> **Чтение: границы рабочего поля в плоском сценарии (29.12.2026):** вопрос владельца был — в плоском
> сценарии (без узлов) галочки «🖼 Показывать границы рабочего поля» негде было снять, а код считал поле
> включённым по умолчанию. Решение владельца: добавить галочку в настройки самого сценария, по умолчанию
> включена. Сделано: чек-бокс `#gen-reading-field-border` в окне генератора «Режимы» → «Чтение»
> (`admin.html` и `clinic.html`, одинаковый блок), `buildModeParamsFromUI` (`app-generator.js`) пишет
> `params.showFieldBorder`; перенос в узел — `modeParamsToReadingNode` (`node.showFieldBorder =
> modeParams.showFieldBorder !== false`), новый узел «Чтение» — `showFieldBorder: true` в `createNewNode`
> (`app-editor.js`), нормализация старых сценариев — `normalizeNode` (`app-scenarios.js`). Плеер уже читал
> этот параметр (`player-reading-mode.js` → `applyReadingField`, `player-graph.js`). Тесты:
> `tests/reading.spec.js` → «плоский сценарий: showFieldBorder в params управляет рамкой поля»,
> `tests/editor.spec.js` → «генератор: галочка «Показывать границы рабочего поля» → params.showFieldBorder».
> Прогон: `npx playwright test` — **105 passed / 2 skipped** (107 тестов), `npm run lint` — 0 errors
> (224 warnings), `npm run test:node` — 47 pass / 0 fail.
>
> **Чтение: страница при смене кегля начинается с тех же слов (29.12.2026):** требование владельца —
> «при изменении размера шрифта кнопками „не вижу“ или „вижу хорошо“ должно сохраняться начало страницы
> с одних и тех же слов или знаков». Раньше сохранялся НОМЕР страницы (`wasPage`), а текст перетекал —
> читатель оказывался на других словах. Теперь сохраняется привязка к тексту: в `vissort-core.js` добавлены
> `renderReadingPages(content, pars)` (общий рендер абзацев + пустая строка в начале, текст запоминается на
> `#reading-content._readPars`), `readingPageAnchor(viewport, content)` (смещение в символах склеенного
> текста `pars.join('\n')` первого символа текущей страницы: двоичный поиск по `Range.getBoundingClientRect`
> text-узлов, порядок символов совпадает с порядком колонок) и `readingApplyAnchor(viewport, content, anchor)`
> (перерисовка текста с разрезом абзаца по привязке и `break-before: column` на второй части — колонка
> начинается ровно с этого слова; возвращает номер страницы). Абзац-продолжение помечается `data-read-cont`
> (в склеенном тексте без `\n`), страница-привязка — `data-read-break`. Применили: `changeAcuityByStep`
> (`app.js`, ▶ редактора), `changeReaderAcuity` (`player-runtime.js`, плеер пациента), рендеры текста —
> `app-player.js` `readStart` и `player-reading-mode.js` `start` переведены на `VissortCore.renderReadingPages`.
> Прыжок на новую страницу мгновенный (`scrollBehavior = 'auto'` на время `scrollReadingToPage`), без
> «пролёта» по промежуточным страницам. Разрез может добавить одну страницу (колонка до привязки заполнена
> не до конца). Тест: `tests/editor.spec.js` → «▶ «Чтение»: рабочее поле; «Не вижу»/«Вижу хорошо» — острота
> ±0.1 и та же страница» (сверяет `readingPageAnchor()` до/после и первые буквы страницы точкой
> `caretRangeFromPoint`). Прогон: `npx playwright test` — **105 passed / 2 skipped** (107 тестов),
> `npm run lint` — 0 errors (224 warnings).
>
> **Чтение: ширина текста в процентах от рабочего поля (29.12.2026):** требование владельца — «размер поля
> и конфигурация одна и та же», меняется только ширина текста внутри поля. «Окошко» в процентах:
> **110% — текст во всю ширину поля**, **100% (по умолчанию) — по 5% поля слева и справа**, минимум **10%**,
> шаг **5%**; уменьшение симметрично относительно вертикальной оси поля. Ядро (`vissort-core.js`):
> `readingTextWidthPct(pct)` (нормализация 10…110 с шагом 5, мусор → 100) и
> `readingColumns(viewport, content, pct)` — ширина колонки = `поле * pct/110`, поля `padding-left/right`
> равны `(поле − ширина)/2`, `column-gap = поле − ширина`, поэтому **шаг колонки остался равен ширине поля**
> (страница = поле, листание и привязка к тексту не изменились). Обе реализации `setupReadingColumns`
> (`app.js` и `player-reading-mode.js`) делегируют в `readingColumns`, процент хранится на
> `#reading-content._textWidthPct` (его ставят `applyReadingFontForNode` и `applyReadingFont`). Источники:
> инспектор узла «Чтение» — `#inp-reading-text-width` → `node.readingTextWidth` (дефолт в `createNewNode`,
> нормализация в `normalizeNode`), окно генератора «Режимы» → «Чтение» — `#gen-reading-text-width`
> (`admin.html`, `clinic.html`) → `params.readingTextWidth` → `modeParamsToReadingNode`;
> в плеере пациента `player-graph.js` передаёт `readingTextWidth` в `PlayerReadingMode.start`.
> Тесты: `tests/node/reading.test.mjs` (4 теста ядра), `tests/reading.spec.js` → «ширина текста в процентах
> от поля: 110% = во всю ширину, меньше — симметрично», `tests/editor.spec.js` → поля инспектора
> (`#inp-reading-text-width`, шаг 5%), ширина текста в ▶ (`node.readingTextWidth = 60`),
> генератор (`params.readingTextWidth`, перенос в узел). Прогон: `npx playwright test` — **108 passed /
> 2 skipped** (110 тестов), `npm run lint` — 0 errors (224 warnings), `npm run test:node` — **51 pass**.

> **Чтение: абзацы отделяются пустой строкой + поле не зависит от галочки границ (29.12.2026):**
> требования владельца — «абзацы отделяются пустой строкой» и «границы рабочего поля одни и те же,
> что при показе границ, что при их скрытии». (1) Абзацы: `#reading-content p` в `admin.html`,
> `clinic.html`, `player.html`, `user.html` — `margin: 0 0 1em 0; margin: 0 0 1lh 0;` (отступ = одна
> строка текста; `line-height` приходит из `readingLineHeight` 1.0–5.0, поэтому `1em` давал 0.67
> строки; `1em` оставлен запасом для браузеров без `lh`), у `h1…h6` то же; пустая строка в начале
> (`<p data-read="pre" style="margin:0">`) и привязка к тексту не менялись. (2) Поле: `updateFieldBorder`
> (`vissort-core.js`) теперь всегда вписывает рабочий элемент в квадрат, а `visible === false` только
> прячет рамку (`el._fbOn = show`); `hideFieldBorder` — по-прежнему «снять поле совсем» (режим закрыт,
> `_fbOn = null`, рабочему элементу возвращена зона); `resize` пересчитывает поле и со скрытой рамкой.
> `applyReadingField` (`player-reading-mode.js`) и `readFieldLayout` (`app-player.js`) держат
> `padding-bottom: 20px` у `#reading-content` при любой галочке. Тесты: `tests/reading.spec.js` —
> «абзацы отделяются пустой строкой», «плоский сценарий: showFieldBorder…» (поле со скрытой рамкой —
> прежний квадрат); `tests/editor.spec.js` — «▶ «Чтение»…» (рамки нет, поле и место те же).
> Прогон: `npx playwright test` — **109 passed / 2 skipped** (111 тестов), `npm run lint` — 0 errors
> (224 warnings), `npm run test:node` — 51 pass / 0 fail.
>
> **Шапка админки: «Открыть» перед «Сохранить», вторая строка скрыта, выгрузка списков в Excel (29.12.2026):**
> три требования владельца. (1) `admin.html` — кнопка «Открыть файл (Библиотека)» 📚 (`#btn-library`) стоит
> перед «Сохранить» 💾 (`#btn-save`); в `clinic.html` не менялось (там своя раскладка файлов). (2) Вторая строка
> шапки — `#protocol-panel` («Диоптрии, Возраст, Тип, Время, Моргание») — скрыта в `admin.html` правилом
> `#protocol-panel { display: none !important; }` в том же `<style>`-блоке, что и `#btn-open`; в `clinic.html`
> панель осталась (это её единственная форма протокола, на ней держатся `tests/clinic.spec.js`). (3) Две кнопки
> в шапке (`section-files`, `#btn-export-users` «⬇ Пользователи» и `#btn-export-scenarios` «⬇ Сценарии»):
> новый модуль `app-export.js` (`window.AppExport`) берёт данные **напрямую из облака** —
> `Data.fetchCloudUsers()` (`profiles?select=*&order=email.asc`) и `Data.fetchCloudScenarios()`
> (`scenarios?select=*&order=updated_at.desc`) в `data-layer.js` (без кэша и локальных слияний), — собирает
> книгу `.xlsx` и отдаёт файл `Пользователи_YYYY-MM-DD.xlsx` / `Сценарии_YYYY-MM-DD.xlsx`. Excel собирается
> **без новых библиотек**: `VissortCore.xlsxFiles(sheetName, header, rows)` + `xlsxObjectsToRows` в
> `vissort-core.js` пишут XML-части книги (`[Content_Types].xml`, `_rels/.rels`, `xl/workbook.xml`,
> `xl/_rels/workbook.xml.rels`, `xl/styles.xml`, `xl/worksheets/sheet1.xml`), zip пакует уже подключённый
> `jszip.min.js`; заголовки — жирным (`s=1`), строки — `inlineStr`, числа — числами, объекты (`params`) — JSON,
> контрольные символы XML вырезаются, ширина столбцов 10…60, имя листа чистится под правила Excel.
> Столбцы: известные поля по-русски (`email→Email`, `full_name→ФИО`, `role→Роль`, `name→Название`,
> `training_type→Тип`, `created_at/updated_at→Создан/Обновлён`, `params→Параметры (JSON)`), незнакомые — как в
> базе. Пустой ответ облака → уведомление `VissortDialog`, файл не создаётся; ошибка REST → уведомление с
> текстом ошибки. `app-export.js` добавлен в `admin.html` (после `app.js`) и в precache `sw.js`. Тесты:
> `tests/node/xlsx.test.mjs` (8 тестов ядра), `tests/export.spec.js` (6 тестов: кнопки видны, `#protocol-panel`
> скрыт, порядок 📚 → 💾, `.xlsx` профилей и сценариев с проверкой листа через JSZip, пустое облако).
> Прогон: `npx playwright test` — **115 passed / 2 skipped** (117 тестов), `npm run lint` — 0 errors
> (224 warnings), `npm run test:node` — 59 pass / 0 fail.
>
> **Шапка админки: кнопка «⬇ Результаты» — все результаты тренировок одной таблицей (29.12.2026):**
> запрос владельца — «создай кнопку "Результаты": при нажатии скачиваются результаты тренировок всех
> пользователей в виде объединённой таблицы excel». `admin.html`: третья кнопка в `section-files` —
> `#btn-export-results` «⬇ Результаты» (title: «Скачать результаты тренировок всех пользователей из облака»).
> `data-layer.js`: `Data.fetchCloudResults()` → `test_results?select=*&order=created_at.desc`. `app-export.js`:
> `AppExport.exportResults()` — параллельно тянет `test_results` и `profiles`, `mergeResults(results, users)`
> подставляет к каждой записи `email` и `full_name` по `user_id` (незнакомые поля сохраняются как есть),
> лист «Результаты», файл `Результаты_YYYY-MM-DD.xlsx`. Столбцы: Дата и время, Email, ФИО, Сессия, Узел,
> Время реакции (мс), Верно, Дистанция (м), ID, ID пользователя (+ всё остальное из `test_results` в конец).
> `exportList` принимает `rows` (своя функция загрузки) вместо `fetchName` — общий механизм тот же:
> блокировка кнопки ⏳, уведомление при пустом облаке («В облаке нет результатов тренировок») и при ошибке.
> Тесты: `tests/export.spec.js` +2 (всего 8): `.xlsx` результатов с подставленными Email/ФИО двух разных
> пользователей, пустое облако; в мок добавлен `rest/v1/test_results`.
> Прогон: `npx playwright test` — **117 passed / 2 skipped** (119 тестов), `npm run lint` — 0 errors
> (224 warnings), `npm run test:node` — 59 pass / 0 fail.
>
> **Шапка админки: кнопка «⬇ Результаты пользователя» — Excel по одному пользователю (29.12.2026):**
> запрос владельца — «создай кнопку "результаты пользователя": при нажатии создаётся и скачивается excel
> файл с результатами юзера, имя которого задаётся при нажатии кнопки». `admin.html`: четвёртая кнопка в
> `section-files` — `#btn-export-user-results` «⬇ Результаты пользователя». `app-export.js`:
> `AppExport.exportUserResults()` — сначала `VissortDialog.prompt` («Результаты какого пользователя
> выгрузить? Введите email или ФИО», есть fallback на `window.prompt`), отмена → ничего не происходит,
> пустой ввод → уведомление «Не указано имя пользователя»; затем `findUser(users, query)` — точное
> совпадение по email, потом по ФИО/ID, потом вхождение подстроки в email/ФИО (без учёта регистра);
> найденный `id` фильтрует `test_results`, строки те же, что у общей кнопки (Email/ФИО подставлены
> `mergeResults`), лист «Результаты <ФИО>», файл `Результаты_<ФИО или email>_YYYY-MM-DD.xlsx`
> (`fileSafe` вырезает `\ / : * ? " < > |` и управляющие символы, режет до 60 знаков). Если пользователь не
> найден → «Пользователь не найден: «…»», если у него нет записей → «У пользователя «…» нет результатов
> тренировок»; файл в обоих случаях не создаётся. `exportList` теперь принимает `sheetName`, `filePrefix`,
> `emptyText` как константу или функцию от строк (`val()`), поэтому имя файла считается по данным.
> Тесты: `tests/export.spec.js` +4 (всего 12): выгрузка по email (файл `Результаты_Пётр Петров_…`, в листе
> только его записи), поиск по части ФИО («иван» → Иван Иванов), неизвестное имя → уведомление, отмена
> ввода → файла нет.
> Прогон: `npx playwright test` — **121 passed / 2 skipped** (123 теста), `npm run lint` — 0 errors
> (224 warnings), `npm run test:node` — 59 pass / 0 fail.
>
> **Шапка админки: кнопки выгрузки — иконочные, стандартного размера (29.12.2026):**
> запрос владельца — «сделай кнопки Пользователи, результаты, сценарии, результаты пользователя
> стандартных размеров по ширине как остальные кнопки в приложении». Текстовые подписи в шапке были
> шириной 90–180 px (плюс inline `font-size: 12px`), тогда как все остальные кнопки шапки — иконочные
> 26×26. `admin.html`: четыре кнопки `section-files` переведены на класс `btn-icon` и одну иконку,
> полные названия остались в `title` (всплывающая подсказка): `#btn-export-users` 👤 «Скачать список
> «Пользователи» из облака (Excel, .xlsx)», `#btn-export-scenarios` 🗂 «Скачать список сценариев…»,
> `#btn-export-results` 📊 «Скачать результаты тренировок всех пользователей…», `#btn-export-user-results`
> 🧾 «Скачать результаты тренировок одного пользователя (имя спрашивается при нажатии…)». Inline
> `font-size` убран, JS не менялся. Тесты: `tests/export.spec.js` +1 (всего 13) — новый тест
> «кнопки выгрузки — иконочные, размером как остальные кнопки шапки»: у всех четырёх есть `btn-icon`,
> высота равна высоте `#btn-save`, ширина не больше ширины `#btn-save` + 2 px, в тексте одна иконка.
> Прогон: `npx playwright test tests/export.spec.js` — 13/13, полный `npx playwright test` —
> **122 passed / 2 skipped** (124 теста), `npm run lint` — 0 errors (224 warnings).

---

## ✅ Сделано и работает

### 1. `init()`, зум, «Новый сценарий» (`app.js`) — `b9f83ac`
- `init()` больше не падает на отсутствующих кнопках (`btnModeToggle` и др. обёрнуты в `if`).
- «Новый сценарий» работает; кнопка помечается `btn._bound = true`, резервный inline-скрипт в `admin.html` не дублирует обработчик.
- Зум (`installZoom`) устанавливается.
- Признак нормы в консоли: `[zoom] installed`, `[new] installed`, **без** fallback-логов `[fix]`.

### 2. Цвет, яркость и контраст — теперь внутри меню ЖС (одно место)
- UI: `app-inspector.js:109-184` — секция «🎨 Цвет, яркость и динамика». Отдельного блока «🎨 Цвета и яркость» **больше нет**: он дублировал параметры и спорил с ЖС.
- Поля: «Стимул: цвет / D старт» + чип цвета, «Стимул: масштаб %», «Стимул: яркость %», «Фон: цвет / D старт» + чип, «Фон: яркость %», ползунок «Контраст стимул/фон %» −100…+100, «Базовая яркость %», контрастная справка, «Тайминги кадра (с)».
- Список цвета — `<select>`: **первыми** «⚪ Белый — вне шкалы D» и «⚫ Чёрный — вне шкалы D» (токены `'white'`/`'black'`, не привязаны к диоптриям), затем 21 шаг LCA «0.5 D — Зелёный, 541 нм». `VissortCore.getColorByD` принимает и число, и токен.
- Сохранение: `app-inspector.js:709-761` → `frame.stim/bg` + **производные** `node.stimR/G/B`, `node.bgR/G/B` (из D по шкале LCA), `node.stimBrightness`, `node.bgBrightness`, `node.stimSizeScale`. Нуль яркости сохраняется (см. грабли №6).
- Контраст: `app-inspector.js:366-437` (`clampBright`, `contrastFromBrightness`, `bindContrastControls`) — работает с полями `dyn-stim-bright-start` / `dyn-bg-bright-start`; ползунок живьём пересчитывает две яркости и **обратно** синхронизируется при ручной правке.
- Формула: `stim = base×(1+c)`, `bg = base×(1−c)`, затем нормировка `k = 100/max(stim,bg)` при переполнении — соотношение не «срезается».
- Ядро: `vissort-core.js:361-399` — яркость умножает RGB стимула и фона при сборке SVG, там же применяется `stimSizeScale`.
- Плеер: вид собирает `vissort-stimulus.js` (`viewFromNode`/`resolveView` — цвета стимула через `!= null`, чтобы чёрный 0 не превращался в 255), яркость применяет `VissortCore.getStimulusSVG`, заливку фона — `VissortStimulus.fillFromBg` (вызывает `player-engine.js`; в редакторе хост — `app-player.js`).
- Автотесты: `tests/contrast.spec.js` — 5 кейсов (ползунок, −100%, сохранение нуля, обратная синхронизация, чёрная буква в ядре).
- Визуальная проверка (24.11): ползунок двигает яркость живьём; регрессия «ЖС включён по умолчанию» исправлена (грабли №9, `tests/dyn-toggle.spec.js`).

### 3. ЖС-анимация = единственный редактор вида стимула
- Секция «🎨 Цвет, яркость и динамика» — `app-inspector.js:109-184`; она видна **всегда** (раньше при выключенном ЖС скрывалась целиком — из-за этого цвета задавались в другом блоке).
- Галочка «⚡ Динамика (живой стимул)» (`id="dyn-enabled"`):
  - **снята** — статичный показ СТАРТОВЫХ значений (D → цвет по LCA, яркость %, масштаб %); **все** поля старта, тайминги кадра, «Шаг (D)» и «Режим» («Плавно»/«Скачками») активны — их задают заранее; блок «… конец» (`#dyn-end-block`: цвет/D, масштаб, яркость стимула и фона) скрыт и **добавляется только при включённой «Динамике»** (см. §10);
  - **стоит** — старт анимируется к концу (шаг D + режим), как раньше «живой стимул».
- Поля: «Тайминги кадра (с)» — задержка 1 (пауза перед стартом), показ (длительность перехода), ожидание ответа, задержка 2; шаг D, режим (плавно/скачками), цвет/D старт/конец, масштаб старт/конец, яркость старт/конец — отдельно для стимула и фона. В каждом списке цвета первыми идут ⚪ Белый и ⚫ Чёрный (вне шкалы D), сами списки активны в любом режиме «Динамики».
- «Задержка 1» реализована в ядре: до её истечения `t = 0` и кадр показан в стартовом виде; «Показ» задаёт длительность перехода (`lifecycle.duration`). `responseTime`/`delay2` сохраняются в кадре для логики серии.
- **Важно:** чекбокс называется `dyn-enabled` (не `inp-dyn-enabled`); отмечается только при явном `stimulusDynamic.active === true` (`app-inspector.js:145-149`). Плеерные пути (`player-engine.js` → `normalizeNode`, `player-graph.js`, `app-player-preview.js`) тоже проверяют `active === true` — UI и плеер совпадают (грабли №9).
- **Цвет по D — из шкалы LCA:** `playDynamicStimulus` (`vissort-core.js:602-694`) считает оттенок стимула и фона по `getColorByD(D)` из `VissortCore.PHYSIO_SCALE` (0.0 D = 670 нм, 2.0 D = 423 нм). Яркость кадра **абсолютная** (0…100 % цвета шкалы, скрытых множителей нет), масштаб анимируется через `baseNode.stimSizeScale`.
- **Размер стимула не зависит от «Динамики»:** база в `playDynamicStimulus` — `acuityToSizePx(node.stimAcuity, node.stimDistance, node.stimPPI)`, как у обычного показа (раньше было 80 % контейнера → при включении галочки Е скачком вырастала). Статика (`app-player.js`, `app-player-preview.js`) тоже передаёт `node.stimSizeScale`, а сидинг кадра берёт `startSize` из масштаба узла — «Масштаб %» работает в обоих режимах (тесты `tests/dyn-colors.spec.js`: «размер стимула одинаков…», «Масштаб % статики и ЖС совпадают»).
- Дефолт нового узла не «красно-зелёный ГОСТ»: при первом открытии инспектора старт вычисляется из текущих цветов узла. Почти серый цвет раскладывается в токен: тёмный → `'black'`, светлый → `'white'` + яркость (белый 50 % = средний серый); цветной → ближайший шаг шкалы (`nearestPhysioD`) + яркость, сохраняющая пиковый канал (`brightnessForD`). Белая Е на чёрном (255,255,255 / 11,11,13) даёт `'white'` 100 % / `'black'` — вид узла не «прыгает» при первом «Применить».
- Анимация со «вне-шкальным» цветом: если оба конца — числовой D, интерполируется D (спектральный перелив по LCA); если хотя бы один конец `'white'`/`'black'` — интерполируется RGB (у белого/чёрного нет длины волны).


### 4. Кодировка `app-player.js` — `5fc668e`
- `DIR` больше не зависит от кодировки файла: локальный объект с `\u`-эскейпами + fallback на `VissortCore.DIR`.
- Исправлены: направления стимула (буква E / Ландольт ориентируются верно), стрелки кнопок, `keyMap`, «✕ Выйти в редактор».
- Проверка: `node --check app-player.js` → exit 0.

### 5. Прочее
- `autocomplete="email"` / `autocomplete="current-password"` на полях входа (`admin.html`, `clinic.html`) — `9bea25f`.
- `docs/ARCHITECTURE.md` — карта модулей, потоков и состояния (`af6f0f9`).
- `admin.html`: убран **лишний открывающий `<script>`** (строка 3068, регресс коммита `0665ebc6` от 23.12.2026 — при удалении инлайнового блока про блокировку цветов ЖС остался висеть его `<script>`). Из-за него инлайновый блок «Принудительная привязка кнопок (если init() в app.js падает)» не исполнялся: браузер получал `<script>` внутри скрипта → `Uncaught SyntaxError: Unexpected token '<'` на проде в `admin.html:3070`. Найдено проверкой прода (`https://vissort.com/admin.html` в Chromium): после правки локально ошибок страницы нет, `window.__vissort_zoom` выставляется; e2e `editor` (10 passed, 1 skip), `contrast`, `inspector-playback` (6 passed) — зелёные. На прод уедет с ближайшим деплоем `main`.
- `eslint.config.js`: в `globals` добавлен `VLog` (логгер `vissort-logger.js` пишет в `window.VLog`, а в конфиге его не было) — `no-undef` давал **177 ошибок** `'VLog' is not defined` по всему репо, в том числе 15 в файлах шага 3. Было 4501 проблем (3385 ошибок), стало 4324 (3208 ошибок); предупреждения (1116) не менялись. Формат Prettier по-прежнему не навязан: `npx prettier --check` ругается на весь репозиторий, поэтому отформатирован только новый `tests/node/graph.test.mjs`.

### 6. `app-player.js` → `player-engine.js` (v11, 23.12.2026)
- ▶ в админке теперь идёт через универсальный движок: `admin.html` грузит `vissort-stimulus.js` + `player-engine.js` перед `app-player.js`. Программа — `{nodes, connections, startId}` из `AppState` (`startId` — первый узел с `isStart && isActive`, как в v10).
- В `app-player.js` остался только хост: оверлей `#stim-display`, стрелки `#my-response-arrows`, клавиатура, мерцание/дефокус и «✕ Выйти в редактор». Движок отдаёт события (`stimulus` / `step-finished` / `series-finished` / `session-finished` / `stopped`) — по ним пишутся прежние логи `[app-player] …`.
- ⚠️ Тайминги узлов редактора — в МИЛЛИСЕКУНДАХ (`app-editor.js:183` → `response: 1000`), а `normalizeNode` читает `duration`/`response` как секунды. В v11 это ошибочно приняли за «как в v10» (v10-превью использовал `node.duration` в мс) — из-за этого статический узел в ▶ висел ≈16.7 мин; исправлено в §9 (`durationMs`/`delay1Ms`/`delay2Ms` из хоста), `response` по-прежнему обнуляется.
- Что починилось: «Выйти в редактор» → `engine.stop()` (кадр и таймеры снимаются, граф не идёт дальше); повторное ▶ сначала останавливает прошлый запуск; один слушатель клавиатуры на запуск (раньше добавлялся на каждый шаг и после ответа оставался висеть); дефокус всегда по текущему узлу (раньше «залипал» с прошлого). Кнопки ⏹/⏸ шапки в админке остались `disabled` (`#btn-player-pause` / `#btn-player-stop`) — управление сделано кнопками оверлея в п. 7.
- Приёмка: `tests/inspector-playback.spec.js` (4 теста; новый — «стоп посреди ЖС», на v10 падает), `dyn-colors`, `dyn-toggle`, полный e2e, `npm run test:node`.

### 7. `app-player-preview.js` удалён, ⏸/⏹ на движке (v12, 23.12.2026)
- Превью-плеер (`AppPlayerPreview`) удалён целиком: его `startPlayer()` с v11 никто не звал (`app.js` ▶ → `AppPlayer`), то есть очередь `playQueue`, диалог «Проигрывание узлов завершено.», серии узлов, чтение и сравнение были **мёртвым кодом**. Вместе с ним ушли 35 обёрток в `app.js:857-866`, `AppEditorCore.buildPlayQueue` (`app-editor.js`) и поля `playQueue`/`playIndex` в `AppState` (и их алиасы).
- Код превью (в т.ч. проигрывание `READING`/`COMPARE`) сохранён в истории: `git show 6ca55c9:app-player-preview.js`. Движок эти типы узлов не знает — в плеере редактора они, как и в v10, идут как статический стимул.
- `app-player.js` (v12) получил управление запуском: `stop / togglePause / pauseTraining / resumeTraining / isRunning / isPaused / getState`; флаги `AppState.playerRunning` / `isPaused` теперь реально переключаются (раньше их выставлял только удалённый preview) — заработала пауза по морганию: `app-blink-camera.js` → `pauseTraining()` → движок на паузе + модалка `#pause-modal` («Продолжить» → `resumeTraining()`, «Выход» → стоп).
- Кнопки ⏸/⏹ — **на оверлее**: `#btn-pause-player` («⏸ Пауза» ↔ «▶ Продолжить») и `#btn-stop-player` («⏹ Стоп») рядом с «✕ Выйти в редактор» (`#my-player-controls`, right: 230px). В шапке они недоступны: `#stim-display` — `position: fixed` на весь экран с `z-index: 9999` и перекрывает `header`. Кнопки шапки (`#btn-player-pause` / `#btn-player-stop`) остались `disabled`, как в v11.
- Движок: `resume()` теперь **сам перерисовывает текущий вид** (статика — тот же стимул, «Задержка 1» — t = 0, окно ответа ЖС — кадр t = 1), поэтому хост прячет стимул на паузе. Тесты: `tests/node/engine.test.mjs` (+2: возврат после паузы в статике и в окне ответа ЖС).
- `clinic.html`: вместо превью подключает ту же связку `vissort-stimulus → player-engine → app-player` — ▶ в клинике теперь работает так же, как в админке (нужен узел с галочкой «старт»: `AppPlayer` ищет `isStart && isActive`).
- `sw.js`: из `PRECACHE_URLS` убран `/app-player-preview.js`, добавлены `/vissort-stimulus.js`, `/player-engine.js`, `/app-player.js`. **Версия кэша (`CACHE_VERSION`) не менялась** — поднять на релизе (JS отдаётся cache-first, иначе у клиентов с установленным SW останется старый `app.js`).
- ⚠️ **Побочка удаления, которую поймали тестом:** `init()` в `app.js:1119` вешал кнопку «Закончить» панели чтения на `finishReadingNode()` — она жила в превью. `init()` падал с `ReferenceError: finishReadingNode is not defined` **внутри try/catch**, и всё, что привязывается ниже (сохранение сценария, камера, `#pause-continue`/`#pause-exit`, авторизация), молча не работало. Функция перенесена в `app.js` (после `changeAcuityByStep`): просто закрывает режим чтения (тулбар + viewport). Регрессия закрыта тестом `editor.spec.js` «init() проходит без ошибок (в консоли нет «[app] init() failed»)».
- Пауза по морганию: у `.modal` в `admin.html` `z-index: 1500`, а оверлей плеера — 9999, поэтому `#pause-modal` на время паузы поднимается над оверлеем (`showPauseModal()` → `zIndex = 10003`, `hidePauseModal()` возвращает пусто).
- Приёмка: `inspector-playback` (6 тестов: + «⏸ ставит на паузу и возвращает тот же кадр, ⏹ закрывает плеер», + «пауза по морганию: модалка #pause-modal, «Продолжить» и «Выход»»), `clinic` (переписан тест «Space = пауза в превью» → «▶ запускает плеер редактора: пауза и стоп на оверлее»), `dyn-colors`, `dyn-toggle`, `editor` (+ тест про `init()`), `contrast`, полный e2e, `npm run test:node` (27).

### 8. `player-graph.js` → `player-engine.js` (шаг 3 миграции, 23.12.2026)
- `player.html` / `user.html` подключают `vissort-stimulus.js` + `player-engine.js` **перед** `player-graph.js` (как `admin.html`/`clinic.html` — в §6/§7).
- `player-graph.js` — теперь **хост** над движком: `buildEngineProgram()` собирает программу `{nodes, connections, startId}` из `PS.gNodes`/`PS.gConnections`, `compileNode()` переносит узел в `normalizeNode`-совместимый вид, id в движке — `g<индекс>`. Хост даёт `schedule/cancel/raf/random/metrics/canShow/voice/save/render/hide` и слушает события движка (`stimulus` / `step-finished` / `series-finished` / `session-finished` / `stopped`) — по ним пишутся прежние `PS.*` (`seriesStep`, `completedSeries`, `seriesCorrect/Incorrect/NoAnswer`, `lastResponse`, `gCurrentNodeId`, `graphActive`) и логи, поэтому оверлей, камера и `player-camera`/`player-distance` работают без правок.
- `inheritFromConnection()` применяет унаследованные от связи размер/скорость **на каждое появление узла в очереди** (в легаси это делал `playGraphStimulus` при каждом заходе).
- Особые узлы (`COMPARE`, `READING`, `DYNAMIC`) движок не играет: он встаёт в `PHASE.WAIT` и ждёт `specialDone(outcome)`. Играет модуль — `playGraphCompare` / `playGraphReading` / `playDynamicStimulus` — на собственных таймерах `_specialTimers`, которые снимают `holdShow()` и `stop()`.
- Пауза / продолжение / стоп: `player-session.js` зовёт `PlayerGraph.pause()/resume()/stop()` (раньше `resumeTraining()` само переигрывало узел с нуля, а на `READING` не делало ничего; `togglePause()` движок не ставило). `stopPlayer()` зовёт `PlayerGraph.stop()` всегда — при отсутствии движка это no-op.
- Камера / дистанция (`player-invalid-detection.js`): `_abortCurrentStimulus` → `PlayerGraph.holdShow()` (движок снимает таймер шага **без** записи результата), `_resumeAfterStable` → `PlayerGraph.replay()` (переигрывает текущий шаг: стимул, раунд сравнения, анимацию ЖС). Если движка нет — прежний путь через `_callbacks.onPlayGraphCompareRound` / `onPlayGraphStimulus`.
- `player-runtime.js`: обёртки ответа на сравнение (`handleGraphCompareAnswer` / `processGraphCompareAnswer` / `finishGraphCompareSeries`) удалены (−117 строк) — логика (проверка «невалидного» ответа, свои таймеры раундов, `compareMode`) живёт в `PlayerGraph`, куда они и делегируют.
- `vissort-stimulus.js`: `viewFromNode` переносит поля круглого стимула (`singleCircleEnabled` + `circle*`) в вид — `getCircleStimulusSVG` читает их из вида, кольца снова рисуются (и в плеере пациента, и в плеере редактора).
- Движок (`player-engine.js`) получил: `PHASE.WAIT`, счётчики серии, «особые» узлы + `specialDone()`, `hold()` / `replay()`, `retryOnTimeout` / «нет ответов», хост-колбэки `canShow()` / `retryMs()` / `delay1` / `delay2Ms` / `seriesTotal`.
- ⚠️ Поведенческое отличие: `resume()` на узле `READING` **перезапускает чтение с начала** (легаси на resume не делал ничего). Шаг `playGraphReading()` перед запуском снимает просроченный `PS._readingTimerId`, иначе после паузы текст закрывался старым таймером.
- Тесты: `tests/node/graph.test.mjs` (12 тестов) — серии узла, переход по связи, конец графа, счётчики неверных ответов, повтор по «Задержке 2», серия без ответов → пауза + resume с того же места, узлы `COMPARE` и `READING`, пауза на `READING`/`COMPARE` и возврат (перезапуск), `holdShow`/`replay`, `canShow` (показ ждёт стабилизации), пауза снимает таймер показа и `resume` доигрывает остаток окна, невалидный ответ не закрывает шаг. Стенд — реальные `vissort-core` / `vissort-stimulus` / `player-engine` + заглушки `PlayerState`, `PlayerReadingMode`, `PlayerGraph.setCallbacks`. `npm run test:node` — **39 тестов**.
- Приёмка: `node --check` по всем правленым файлам, `npm run test:node`, e2e (`inspector-playback`, `clinic`, `dyn-colors`, `dyn-toggle`, `editor`, `contrast`) — плеер редактора не затронут (общие только движок и `vissort-stimulus.viewFromNode`).

### 9. ▶ в редакторе: тайминги узлов — в миллисекундах (26.12.2026)
- Симптом: «сценарий не проигрывается при выключенном живом стимуле» (кнопка ▶ в `admin.html`). Узел без ЖС показывался и висел: `AppPlayer` отдавал узлы редактора в движок как есть, а `player-engine.normalizeNode` читает `duration`/`response` как **секунды** (`(raw.duration ?? 5) * 1000`), тогда как в узлах редактора все тайминги в **мс** (`duration: 1000` = 1 с, `delay1/delay2: 1000`). «Показ 1000» превращался в 1 000 000 мс (≈16.7 мин) — шаг не оттаймаутивался, серия не шла; `delay1`/`delay2` не читались вовсе (у движка есть только `delay1Ms`/`delay2Ms`). С включённым ЖС работало: там тайминги берутся из кадра (`frame.lifecycle`, секунды — `VissortStimulus.frameTiming`).
- Регресс миграции `app-player.js` на движок (v11, `6ca55c9`): в v10 (`archive/app-player-preview_v19_*.js:515`) было `let sd = node.duration || 1000` — миллисекунды, `node.delay1 || 0`, `node.delay2 || 1000` — тоже мс. При переносе решили, что `duration` в секундах (так и записано в коммите), и e2e-сценарий подогнали под это (`duration: 0.4`).
- Фикс — только в хосте (`app-player.js`), движок не менялся: `programNodes` получает явные поля движка `durationMs: showWindowMs(n)`, `responseMs: 0`, `delay1Ms: n.delay1 > 0 ? n.delay1 : 0`, `delay2Ms: n.delay2 > 0 ? n.delay2 : 1000`. `showWindowMs()` — окно показа как в v10: `duration || 1000`, но не короче анимаций узла (`singleStimDuration`, `singleBgDuration`, `circleInner/OuterDuration`). «Ожидание ответа» по-прежнему обнуляется (v10 поле `response` не читал).
- Тесты: `inspector-playback.spec.js` — `buildScenario` переведён в мс (`staticDurationMs` 400/8000 вместо секунд 0.4/8); `dyn-toggle.spec.js` и `dyn-colors.spec.js` больше не ждут фиксированные 0.8/0.9 с после ▶, а ждут появления `#stim svg` (раньше «Задержка 1» игнорировалась и стимул появлялся мгновенно, поэтому 0.9 с хватало). Приёмка: `inspector-playback` (6), `dyn-colors` (14), `dyn-toggle` (4), `schema` (3), `editor` (10 + 1 skip), `contrast`, `reading`, `player` (5), `camera` + `clinic` (10), `npm run test:node` (39) — зелёные.

### 10. Поля ЖС в инспекторе: «Динамика» управляет только конечным кадром (26.12.2026)
- Требование (владелец): «для неактивного ЖС должны быть активными и доступными для задания значений все переменные, включая режим „Плавно“; для активного ЖС добавляются значения на втором рисунке».
- Было: при снятой галочке «⚡ Динамика» блок `#dyn-anim` затемнялся (`opacity: 0.5`), а `updateLock()` держал `disabled` на «Задержке 1/2», «Показе», «Ожидании ответа», «Шаге (D)», «Режиме» и на конечных размерах/яркостях — задать их заранее было нельзя, при этом конечные цвета (`#dyn-stim-end`, `#dyn-bg-end`) оставались активными (несогласованно).
- Стало (`app-inspector.js`): «Динамика» управляет **только конечным кадром**. Все поля старта, тайминги кадра, «Шаг (D)» и «Режим» активны всегда (без `disabled`); конечный кадр собран в `#dyn-end-block` («Стимул: цвет / D конец», «Стимул: масштаб конец (%)», «Стимул: яркость конец (%)», «Фон: цвет / D конец», «Фон: яркость конец (%)») и показывается только при включённой галочке (`display: block/none` в `updateLock`, начальное состояние — по `dyn.active === true`). Затемнение блока убрано, подпись под ним: «Анимация включена: старт → конец» ↔ «Статичный показ стартовых значений (конечные значения появятся при включённой «Динамике»)».
- Значения, заданные при снятой «Динамике», сохраняются в `frame.lifecycle` / кадр как обычно — «Применить» читает поля по id, скрытость блока на это не влияет. Статический показ берёт вид из стартовых значений (`stimR/G/B`, яркости, `stimSizeScale`), а тайминги — из кадра (см. §11).
- Тесты (`tests/dyn-colors.spec.js`): тест «цвета старт/конец доступны всегда…» переписан в ««Динамика» управляет только конечным кадром: без неё доступны старт, тайминги, шаг и режим» (проверяет отсутствие `disabled` у 11 полей, `#dyn-end-block` скрыт → показан → снова скрыт, `hint`); тест «тайминги кадра…» проверяет `disabled: false` и сохранение `dyn-delay1`/`dyn-duration` в `lifecycle` при снятой галочке. Прогон: `dyn-colors` 14 passed.

### 11. Тайминги инспектора снова работают: ▶ берёт их из кадра ЖС (26.12.2026)
- Симптом (владелец): «тайминг задан как на рисунке (3 / 5 / 3 / 3), в реальности стимул мигает без задержек с частотой 1 Гц».
- Причина: «Тайминги кадра (с)» — единственный UI таймингов узла «Стимул», но при снятой «Динамике» ▶ шёл статическим путём движка, а хост (`app-player.js`) отдавал ему поля узла `node.duration/delay1/delay2 = 1000/1000/1000` мс (значения из `app-editor.js`, в инспекторе их не видно) → показ 1 с / пауза 1 с = мигание 1 Гц мимо полей инспектора. Вторая половина того же корня: при **включённой** «Динамике» движок брал из кадра «Задержку 1»/«Показ»/«Ожидание ответа», а «Задержка 2 — пауза после кадра» вообще не читалась (`finishStep` → `node.delay2Ms` = 1 с).
- Фикс (только хост, движок не менялся): `app-player.js` → `frameTimingMs(node)` — тайминги шага из `node.params.stimulusDynamic.frames[0].lifecycle` (секунды → мс) **при любой галочке**: «Задержка 1» — пауза до шага, «Показ» — длительность перехода (с «Динамикой») или статичного показа старта (без неё), «Ожидание ответа» — окно ответа после показа, «Задержка 2» — пауза после шага. Узлы без блока ЖС (сравнение, чтение, логика) получают прежние мс-поля узла (`showWindowMs`), т.е. поведение v10 не поехало. `showWindowMs()` разложен на `animationWindowMs()` (только длительности анимаций узла — «Показ» не короче них) + `Math.max(node.duration || 1000, …)`, чтобы «Показ 0.4 с» из инспектора не поднимался до `node.duration` 1000 мс. Секунды читаются как в `vissort-stimulus.frameTiming`: 0/пусто у «Показа» → 10 с.
- Следствие: у нового узла (ЖС-блок ещё не трогали) значения по умолчанию 0 / 5 / 0 / 0 → статичный узел показывается 5 с без паузы (раньше 1 с / 1 с — по невидимым полям узла). Для узлов без `frame.lifecycle` (старые сценарии, где инспектор не открывали) всё по-прежнему.
- Подсказки в инспекторе (`app-inspector.js`): «Анимация «старт → конец» — при включённой «Динамике». Тайминги работают всегда: без неё «Показ» держит стартовый вид; шаг и режим — только для перехода»; подпись поля — «Показ — длительность перехода / показа».
- Тесты: `tests/inspector-playback.spec.js` +2 — «тайминги кадра работают без «Динамики»: задержка 1 / показ / ответ / задержка 2» (0.6/0.4/0.2/0.5 с, по отрезкам «стимул на экране / скрыт»; на старом коде падает — 1 с / 1 с) и ««Задержка 2» кадра ЖС — пауза после перехода» (0.4 с переход, пауза 0.6 с вместо 1 с из полей узла); в `dyn-toggle.spec.js` поправлен комментарий про «Задержку 1». Прогон: `inspector-playback` 8 passed.

### 12. «Задержка 1» — стартовый вид на экране перед КАЖДЫМ шагом (26.12.2026)
- Симптом (владелец): «не работает задержка 1». Замер зондом (отрезки «стимул на экране / скрыт», 40 мс) при «Задержка 1» 2 с / «Показ» 0.4 / «Задержка 2» 0.3 показал две разные несостыковки:
  - **без «Динамики»**: пусто 2.0 с → показ 0.4 → пусто 0.3 → показ 0.4 → пусто 0.3 → показ 0.4 — «Задержка 1» применялась движком **только один раз перед узлом** (`startNode` → `goWait(playStep, node.delay1Ms)`), а перед 2-м и 3-м шагами серии паузы уже не было (визуально «не работает»);
  - **с «Динамикой»**: пусто 2.0 с → стартовый вид кадра стоит 2.0 с → переход 0.4 → пусто 0.3 → снова 2.0 с + 0.4 — «Задержка 1» применялась **дважды** на первом шаге (пустой экран `node.delay1Ms` + удержание стартового вида `frame.lifecycle.delay1` в `playDynamicStep`), дальше по одному разу.
- Решение (владелец): «Задержка 1» — **стартовый вид на экране перед каждым шагом** (`3 с стартовый вид → 5 с переход → 3 с ожидание → 3 с пусто`), одинаково при включённой и снятой «Динамике».
- Фикс: `player-engine.js` — новый флаг хоста **`host.delay1HoldsView`**: `startNode` тогда не ждёт `node.delay1Ms` (пустого экрана перед узлом нет), а `playStaticStep` держит стартовый вид `delay1Ms` внутри шага: таймер шага = `delay1Ms + durationMs + responseMs`. У ЖС это уже так (`playDynamicStep` рисует `t = 0` и ждёт `frame.lifecycle.delay1`), поэтому экранное время шага стало одинаковым в обоих режимах. Флаг ставит только `app-player.js` (▶ редактора); плеер пациента (`player-graph.js`) его не задаёт — у него «Задержка 1» остаётся паузой пустого экрана перед узлом, как было.
- Замер после фикса (те же поля): **без «Динамики»** — на экране 2.44 с → пусто 0.32 → на экране 2.40 → пусто 0.32 → на экране 2.40; **с «Динамикой»** — ровно то же (2.44 / 0.32 / 2.40 / 0.32 / 2.40). Т.е. 3/5/3/3 = на экране 3 + 5 + 3 = 11 с, пусто 3 с, и так каждый шаг серии.
- Тесты: `tests/node/engine.test.mjs` +2 — «статика + host.delay1HoldsView: «Задержка 1» держит стартовый вид на каждом шаге» (500 + 400 + 100 мс, два шага) и «без delay1HoldsView: «Задержка 1» — пауза перед узлом (как было у пациента)»; `tests/inspector-playback.spec.js`: тест «тайминги кадра работают без «Динамики»…» переписан под новое поведение (стимул на экране сразу, 0.6 + 0.4 + 0.2 = 1.2 с, пауза 0.5 с) и +1 тест ««Задержка 1» с «Динамикой» — стартовый вид перед КАЖДЫМ шагом, без двойной паузы» (0.5 + 0.4 = 0.9 с, пауза 0.3 с). Прогон: `npm run test:node` 41, `inspector-playback` 9, `dyn-colors`/`dyn-toggle`/`editor`/`contrast` 28 + 1 skip, `clinic`/`reading`/`player`/`camera` (по одному прогону `reading` 5 — в общем пакете был таймаут `page.goto`), eslint по правленым файлам чисто.
- Замер прода по вашему сценарию 3 / 5 / 3 / 3 (серия 2 шага, выборка 50 мс): **без «Динамики»** — на экране 11 000 мс → пусто 3 050 → на экране 11 000; **с «Динамикой»** — 11 050 → 3 000 → 11 000. Тайминги совпали; разница только в картинке: с «Динамикой» внутри этих 11 с видно 3 с стартового вида → 5 с перехода → 3 с конечного вида, без неё те же 11 с стоит стартовый вид.
- **Уточнение владельца: «все тайминги не должны зависеть от включения/выключения „Динамика“»** — закрыты два оставшихся расхождения:
  - ЖС-кадр играл по `frame.lifecycle` **своего** кадра (`playDynamicStep` → `VissortStimulus.frameTiming(frame)`), а статика — по мс-полям узла из `frameTimingMs`: у многошкального узла (`frames[1..]` со своим lifecycle) и при «Показ» короче старых анимаций узла (`animationWindowMs` → `showWindowMs`) время шага с «Динамикой» и без неё расходилось. Новый флаг хоста **`host.frameTimingFromNode`** (`app-player.js` ставит, `player-engine.js` → `stepTiming(frame)`): при нём ЖС-шаг берёт `node.delay1Ms/durationMs/responseMs` — те же, что статика. Без флага (плеер пациента) — `VissortStimulus.frameTiming(frame)`, как было.
  - `frameTimingMs(node)` ищет кадр-источник как `frames[0]` с `lifecycle`, а если у него lifecycle нет — первый кадр с `lifecycle` (раньше строго `frames[0]` → такой узел уходил на мс-поля узла).
  - Тесты: `tests/node/engine.test.mjs` +2 — «ЖС + host.frameTimingFromNode: тайминги шага — из узла (инспектора), не из кадра» (два кадра со своим lifecycle; 300/400/200 мс на обоих шагах) и «без frameTimingFromNode: ЖС-кадр играет по своему lifecycle (как было у пациента)»; `tests/inspector-playback.spec.js` +1 — ««Показ» короче старой анимации узла — время шага одинаково с «Динамикой» и без» (два узла с анимацией 1200 мс и «Показ» 0.4 с: оба шага 1.2 с). Прогон: `npm run test:node` 43, `inspector-playback`+`dyn-toggle`+`dyn-colors`+`player` 33 passed.
- **Картинка без «Динамики» = стартовый вид кадра ЖС (27.12.2026)** — требование владельца: «при выключенной „Динамике“ картинка должна быть ровно как в начале кадра, „Динамика“ добавляет только изменение значений во времени, а не картинку».
  - Было: `playStaticStep` и статическая ветка `resume()` рисовали `resolveView(node.raw, null, 0, dir)` → `viewFromNode(node)`, т.е. **цвета/яркости/масштаб самого узла**. У узла с блоком ЖС они расходятся с кадром (правка кадра в инспекторе пишет `frames[0].start*`, старые данные, импорт, ручная правка) — ▶ без «Динамики» показывал одно, а первый момент с «Динамикой» (t = 0, `playDynamicStep` → `paintFrame(frame, 0)`) — другое (в замере прода: узел `stimR=181…` против красного стартового шага кадра).
  - Фикс (`player-engine.js`): `normalizeNode` держит **`viewFrame`** — `stimulusDynamic.frames[0]` для любого узла с кадрами (независимо от `active`, как и `frames` — только при `active === true`); новая `paintStatic()` = `resolveView(node.raw, node.viewFrame, 0, st.direction)` — ровно тот же расчёт, что у первого кадра перехода; ею пользуются `playStaticStep()` и статическая ветка `resume()`. `emit('stimulus', { t })` для статики — `0` (было `1`: t = 1 у ЖС — это конечный вид, статика к нему не относится). Комментарий в `app-player.js` → `frameTimingMs`: тайминги и картинка берутся из одного `frames[0]`.
  - Контракт: **вид статики ≡ стартовый вид кадра (t = 0) побайтово** (html `#stim` + фон оверлея `#stim-display`), за шаг статики картинка не меняется (рисуется один раз, значений никто не меняет). Узлы без блока ЖС (`viewFrame === null`) — как раньше, по цветам узла; плеер пациента (`player-graph.js`) идёт через тот же движок, поэтому получил то же поведение.
  - Тесты: `tests/node/engine.test.mjs` +2 — «статика без «Динамики»: картинка — стартовый вид кадра ЖС, а не цвета узла» (белый стимул узла с «устаревшими» цветами против кадра; html+фон совпадают с `resolveView(raw, frames[0], 0, dir)`, за весь показ ровно один рендер) и «картинка шага одна и та же при вкл и выкл «Динамике»; «Динамика» меняет только значения во времени» (t = 0 побайтово равен, дальше у ЖС вид уходит к конечному, у статики стоит); в тесте `normalizeProgram` — проверки `viewFrame` = `frames[0]` при `active: false` и `viewFrame === null` без ЖС. `tests/inspector-playback.spec.js` +1 — «картинка без «Динамики» = стартовый вид кадра с «Динамикой» и не меняется за шаг» (узел с «устаревшими» зелёными цветами и `directionMode: 'fixed'`; два прогона ▶ по выборке 40 мс: без галочки один и тот же вид = стартовый шаг кадра (цвет + фон), с галочкой первый момент тот же побайтово, дальше вид меняется).
  - Прогон: `npm run test:node` 45, `tests/inspector-playback.spec.js` 11, полный `npx playwright test` — 70 passed / 2 skipped, eslint и prettier по правленым файлам чисто.
  - Не менялось: миниатюры узлов в редакторе (`app-editor.js` → `getStimulusSVG(node)`) и одиночный плеер пациента (`player-single.js`, он не на движке) рисуют по цветам узла, как раньше.

- **Окно таймингов в плеере (28.12.2026)** — запрос владельца: «добавь на экран плеера окошко для вывода информации в формате „задержка1 / ожидание ответа / задержка2“ в реальном времени, как проигрывается в соответствии с таймингом».
  - `player-engine.js`: у шага появился `step.timeline` (границы слотов `delay1` → `show` → `response` от `now()` хоста; у статики один таймер на весь шаг, поэтому слоты считаются по времени, у ЖС — `delay1` / длительность перехода / `responseMs`), а `getState()` отдаёт **`timing`** = `{ slot, remainingMs, totalMs } | null` (`timingNow()`); между шагами слот даёт ожидание `goWait(fn, ms, slot)` с меткой `'delay2'` / `'delay1'`. `pause()` запоминает `timing` (окно замирает), `resume()` сдвигает `timeline` на длительность паузы, так что остаток идёт с того же места. Отдельных таймеров на подсветку нет — остаток считается от `now()` хоста.
  - `app-player.js`: окно `#my-player-info` (левый верхний угол, `z-index: 10005`, `pointer-events: none`, моно-шрифт) — шапка «Шаг N/M» (+ «· ПАУЗА»), строки «Задержка 1 / Показ / Ожидание ответа / Задержка 2: <полная длина> с», активный слот подсвечен (`▶ … → остаток с`), обновление `setInterval(renderInfo, 50)`, в `cleanupUi()` снимается вместе с таймером (выход в редактор/стоп). Полные длины слотов — `timingById` из `programNodes` (`delay1Ms/durationMs/responseMs/delay2Ms` — те же, по которым играет движок).
  - Тесты: `tests/node/engine.test.mjs` +2 («окно таймингов: слоты шага идут по порядку, остаток убывает (статика)», «окно таймингов: ЖС-шаг по слотам, пауза замирает и продолжает с того же места»); `tests/inspector-playback.spec.js` +1 («окно таймингов в плеере идёт по слотам шага в реальном времени» — порядок слотов Задержка 1 → Показ → Ожидание ответа → Задержка 2 → 2-й шаг, убывание остатка, длины из инспектора, окно снимается по «✕ Выйти в редактор»).
  - Прогон: `npm run test:node` 47, полный `npx playwright test --workers=1` — **71 passed / 2 skipped**, eslint и prettier по правленым файлам чисто.

- **Слоты шага по требованию владельца (29.12.2026)** — «1. задержка 1: стимул не виден, ответы не ожидаются; 2. показ: генерируется новый стимул, стимул виден, ответы ожидаются; 3. ожидание ответа: стимул не виден, ответы ожидаются; 4. задержка 2: стимул не виден, ответы не ожидаются».
  - Было (после §12): «Задержка 1» держала на экране стартовый вид (`host.delay1HoldsView`), «Показ» и «Ожидание ответа» показывали стимул одинаково (один таймер на `delay1 + duration + response`), ответ принимался в любой момент шага.
  - Стало (`player-engine.js`): слоты разведены фазами **`PHASE.DELAY → SHOW/ANIM → RESPONSE → WAIT`**, `host.delay1HoldsView` **удалён** (и из `app-player.js`) — «Задержка 1» у всех хостов (редактор и пациент) это пустой экран перед КАЖДЫМ шагом: стимул не рисуется, `answer()` возвращает `false` (`step.live` поднимается только со «Показа»). Статика: `playStaticStep` (таймлайн `delay1 → show → response` + таймер задержки) → `startStaticShow` (`paintStatic` + `emit('stimulus')` + `voice('look')`, `shownAt` = момент появления, таймер `durationMs`) → `endStaticShow` (при `responseMs > 0`: `host.hide`, фаза `response`, таймер `responseMs`; иначе `finishStep`). ЖС: `playDynamicStep` (пусто `delay1`) → `startAnim` (t = 0 + `stimulus` + `voice`) → `animTick` на t = 1 → при `responseMs > 0`: `host.hide`, фаза `response`, таймер; иначе `finishStep`. `step.timeline` не менялся — картинка и таймеры идут ровно по его границам, поэтому окно `#my-player-info` показывает то же, что играется.
  - Пауза: `resume()` рисует стимул только при `step.visible` («Показ»), в «Задержке 1» и «Ожидании ответа» экран остаётся пустым (хост его и так спрятал); `reactionTimeMs` считается от появления стимула, а не от старта шага. `app-player.js`: `resumeRun()` вешает мерцание/дефокус только при активном слоте `show`.
  - Плеер пациента (`player-graph.js`) правок не потребовал: `compileNode` отдаёт `responseMs: 0` (слота «Ожидание ответа» у пациента нет), поэтому `host.hide` по-прежнему вызывается только в конце шага; «Задержка 1» у него и раньше была пустым экраном.
  - Тесты: `tests/node/engine.test.mjs` — два теста про `delay1HoldsView` заменены одним ««Задержка 1» — пустой экран без ответов, «Показ» — стимул и ответы, «Ожидание ответа» — без стимула» (500/400/300/200 мс, 2 шага, `reactionTimeMs` = 400); «ЖС: «Задержка 1» (пусто) → переход t 0→1…», «ЖС + host.frameTimingFromNode…», «без frameTimingFromNode…» — кадр ждём со «Показа», фаза после перехода `response`; «пауза: возврат в «Ожидание ответа» не рисует стимул — ответ всё ещё принимается» (вместо «рисует последний кадр (t = 1)»); в тесте таймаута учтён 16-мс тик песочницы. `npm run test:node` — 46. `tests/inspector-playback.spec.js`: «тайминги кадра работают без «Динамики»: пустая «Задержка 1» → «Показ» → пусто» (0.6/0.4/0.2/0.5: стимул виден 0.4 с через 0.6 с, пауза 1.3 с), ««Задержка 1» с «Динамикой» — пустой экран перед КАЖДЫМ шагом, один раз» (виден 0.4 с через 0.5 с, пауза 0.8 с), «картинка без «Динамики» = стартовый вид кадра…» — динамическую часть ловит `MutationObserver` (t = 0 больше не держится всю «Задержку 1»); `tests/dyn-colors.spec.js` — ««Задержка 1» — пустой экран перед кадром, переход стартует с t = 0» (первая отрисовка = стартовый цвет).
  - Счётчик шагов окна идёт с начала «Задержки 1» (29.12.2026): `getState().stepNumber` (1…N) ставится в `playStep` (`seriesStep + 1`) и сбрасывается в `startNode` в 1, поэтому всю «Задержку 2» окно показывает сыгранный шаг, а следующий номер появляется ровно со сменой слота на «Задержку 1»; `app-player.js` → `renderInfo()` берёт номер из движка. Тесты: `engine.test.mjs` (в ««Задержка 1» — пустой экран без ответов…»: 1 в «Задержке 1», 1 всю «Задержку 2», 2 в начале следующей «Задержки 1»); `inspector-playback` («окно таймингов…»: шапка «Шаг 1/…» в «Задержке 2», «Шаг 2/…» на следующей «Задержке 1»).
  - Прогон: `npm run test:node` 46, полный `npx playwright test --workers=1` — **71 passed / 2 skipped**, eslint и prettier по правленым файлам чисто (`dyn-colors.spec.js` был не по prettier и до правки — форматирование файла целиком не трогали).

- **Цифровой дефокус, сетка положения и случайность в плеере редактора (29.12.2026)** — запрос владельца: «случайность не работает. сетка положения не работает. цифровой дефокус не работает. при включенном и не включенном режиме Динамика».
  - Было: ▶ в админке идёт через движок, а движок отдаёт только картинку (`html` + фон: буква E / кольцо Ландольта по шкале D). «Цифровой дефокус» (`buildDefocusFrame`), «Сетка положения» (`pickSingleGridCell` + `applySingleGridPosition`) и «Случайное положение стимула» (`applyRandomStimulusPosition`) звал превью-плеер `app-player-preview.js`, удалённый в v12; в хосте `app-player.js` от дефокуса остался только CSS-blur по `dfPeriBlur`, а сетка и случайность не вызывались вовсе (ARCHITECTURE, «Известные хвосты»). У плеера пациента (`player-graph.js`) всё это было и работает.
  - Стало (`app-player.js`, только хост — движок не менялся): `renderVisual()` берёт из `engine.getState()` текущий узел и направление и накладывает свойства узла теми же функциями `AppUtils`, что у плеера пациента: при `dfEnabled` — кадр `buildDefocusFrame(node, size, html, dir)` (центр `dfCenterBg`/`dfStimColor`, периферия `dfPeriBg` + `dfPeriBlur` радиальным градиентом, фон оверлея = `dfPeriBg`); при `singleGridEnabled` — клетка `pickSingleGridCell` и `applySingleGridPosition(..., showLines)`; иначе при `singleRandomPos` — `applyRandomStimulusPosition(size)`. CSS-blur по `dfPeriBlur` остался только как запасной путь (кадр не построился) — поверх кадра он не ставится. `hideStimulus()` снимает линии сетки (`removeSingleGridLines`) и сбрасывает выбранное положение.
  - «Динамика» вкл/выкл: ЖС-кадр перерисовывается на каждом тике, поэтому украшения применяются к каждой отрисовке, а клетка сетки и случайное смещение выбираются **один раз на шаг** (`stepDecor` с ключом «узел : шаг серии : направление») — кадр не дрожит, повтор шага даёт новую клетку.
  - Тесты: `tests/inspector-playback.spec.js` +1 — «цифровой дефокус, сетка положения и случайное положение стимула — с «Динамикой» и без» (без «Динамики»: кадр `#defocus-frame`, фон `rgb(0,71,171)`, стимул `rgb(0,0,0)`, линии `.single-grid-overlay`, сдвиг svg = центр клетки (1,0) сетки 2×2; случайное положение — `translate(...)` без кадра; с «Динамикой»: 40-мс выборка за «Показ» — кадр на каждом тике, фон и сдвиг постоянные, цвет стимула = `dfStimColor`). Движок не менялся — `npm run test:node` 46.
  - Прогон: `npm run test:node` 46; `inspector-playback` в этом окружении не прогонялся целиком — CDN `cdn.jsdelivr.net` отдаёт 403, и `init()` админки падает на `supabase.createClient` (падают и старые тесты файла). Поведение проверено тем же сценарием через временный spec с заглушкой supabase-js (удалён): дефокус/сетка/случайность работают в обоих режимах «Динамики». eslint и prettier по `app-player.js` и `tests/inspector-playback.spec.js` чисто.

- **«Сетка положения» + «Случайное положение стимула» вместе (29.12.2026)** — запрос владельца: «в режиме сетка не работает случайность».
  - Было: сетка и случайность были взаимоисключающими — `if (node.singleGridEnabled) … else if (node.singleRandomPos)`: при включённой сетке «🎲 Случайность» ничего не делала (и в хосте `app-player.js`, и у плеера пациента — так было и в удалённом превью-плеере). Сама «Случайная клетка» сетки работала: проверено — за 6 шагов 5 разных клеток, с «Динамикой» и без.
  - Стало (решение владельца): клетку выбирает сетка, «Случайность» разбрасывает стимул **внутри** этой клетки. Новая `randomCellOffset(size, gx, gy)` в `app-utils.js` и `player-animation.js` даёт сдвиг от центра клетки с запасом `(клетка − стимул) / 2` — стимул не выходит за границы клетки (если стимул почти с клетку — сдвига нет); `applySingleGridPosition(..., offset)` прибавляет его к центру клетки (7-й необязательный аргумент, старые вызовы не меняются). Сдвиг считается **один раз на шаг**: в хосте `app-player.js` — в `stepDecor.gridOffset` (тики ЖС не дрожат), у пациента — на месте вызова (`player-graph.js`, `player-single.js`). Проброшено через `app.js` (шим), `player-runtime.js` (функция + `setCallbacks`).
  - Тесты: `tests/inspector-playback.spec.js` +1 — «сетка положения + случайное положение стимула: случайность работает внутри клетки» (сетка 2×2, клетка (1,0) фиксированная, 3 шага: все выборки внутри клетки, сдвиги разные). `npm run test:node` 46. Поведение (вкл/выкл «Динамика») проверено временным spec с заглушкой supabase (удалён): 3 шага — 3 разных сдвига внутри клетки, на тиках ЖС сдвиг постоянный.

- **«Не работает вход» — supabase-js и jszip переехали с CDN в репозиторий (29.12.2026)** — жалоба владельца: «не работает вход».
  - Причина: `cdn.jsdelivr.net` стал отдавать 403 — Cloudflare-челлендж («Just a moment…», `Cf-Mitigated: challenge`) на любой запрос, в том числе на `npm/@supabase/supabase-js@2`. `<script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2">` не загружался → `window.supabase` не определён → `initSupabase()` падал на `window.supabase.createClient` → `init()` админки уходил в catch («[app] init() failed»), кнопка «Войти» и окно входа не работали; плеер (`player-auth.js`) ломался так же. Это же и было причиной, почему e2e не шли в этом окружении (§12 выше).
  - Стало: `supabase.min.js` (UMD `@supabase/supabase-js@2.121.0` с unpkg) и `jszip.min.js` (`jszip@3.10.1`) лежат в корне рядом с `sentry.min.js`; `admin.html`, `clinic.html`, `player.html`, `user.html` грузят их локально (`<script src="supabase.min.js">`, `jszip.min.js` c `defer`); оба добавлены в `PRECACHE_URLS` (`sw.js`) — CSP менять не пришлось (`script-src 'self'` уже разрешён), `*.min.js` игнорируются eslint и prettier.
  - Проверка: `npx playwright test --workers=1` — **73 passed / 2 skipped** (полный прогон впервые здесь проходит; `login.spec.js` — «страница логина открывается», «не-админ редиректится на user.html», «неверный пароль — показывается ошибка» — зелёные); отдельно проверено: окно входа открывается, `signInWithPassword` с неверным паролем получает от сервера «Invalid login credentials». `npm run test:node` 46.
  - CDN-хвоста больше нет: `face-api.js`, веса и шрифт Сивцева перенесены в репозиторий 29.12.2026 (блок ниже).

- **CDN-хвост закрыт: face-api, веса моделей и шрифт Сивцева — в репозитории (29.12.2026)**
  - После переезда `supabase-js`/`jszip` на `cdn.jsdelivr.net` оставались `face-api.js` + веса (`app-blink-camera.js`, `player-camera.js`, `vissort-onboarding.js`) и шрифт Сивцева (`FONT_URL` в `app.js` / `player-runtime.js`): из-за 403-челленджа моргание-камера и автотест размера шрифта молча деградировали.
  - Стало: `face-api.min.js` (0.22.2) — в корне (`<script defer src="face-api.min.js">` в `admin.html` / `clinic.html` / `player.html` / `user.html`); веса `tiny_face_detector_model-*` и `face_landmark_68_model-*` (manifest + shard1) — в `models/`, загрузка через `loadFromUri('/models')`; шрифт — `assets/fonts/Sivtsev-Eye-Chart.otf`, `FONT_URL = '/assets/fonts/Sivtsev-Eye-Chart.otf'`, флаг в localStorage переименован `sivtsevFontLoaded` → `sivtsevFontLocal`, чтобы старые клиенты перекачали шрифт. `player-camera.js` лишился wasm-бэкенда face-api (он тянул jsdelivr) — остался CPU-бэкенд.
  - CSP: `cdn.jsdelivr.net` убран из `script-src` / `font-src` / `connect-src` в четырёх страницах-приложениях; лендинги (`index.html`, `features.html`, `pyatnashki.html`, `differences-wolf.html`) почищены там же. `sw.js`: новые файлы в `PRECACHE_URLS`; ветка jsdelivr в обработчике `fetch` оставлена только для закэшированных старых HTML (комментарий «legacy»), `CACHE_VERSION` по-прежнему поднимает бот. `models/` и `assets/fonts/` — в `.prettierignore`.
  - Регрессия: `tests/no-cdn.spec.js` (6 тестов) — в HTML/JS/`sw.js` не осталось загрузок с `cdn.jsdelivr.net`, локальные `face-api.min.js` / `models/*` / шрифт существуют и отдаются (200), `window.faceapi` определён, файлы моделей и шрифта есть в precache. Прогон: `no-cdn` 6 passed, `npm run test:node` 47, полный `npx playwright test` — **80 passed / 2 skipped**.

- **Флейк тайминг-тестов плеера: слоты меряются по меткам времени (29.12.2026)**
  - Причина: `tests/inspector-playback.spec.js` → `segments()` считал длительности по номинальному шагу `setInterval(…, 40)`. Под нагрузкой (CI) интервал дрейфует, и «Показ 0.4 с» мерился как 0.28 с, пауза 1.3 с как 0.84 с — тесты падали на нижних границах.
  - Стало: `startSampling()` пишет `t = performance.now()`, `segments()` считает `ms` и `at` по разнице меток (последняя выборка — с шагом предыдущей). Верхние границы «at» расширены с учётом задержки клика/старта плеера (0.9 → 1.3 с и 0.85 → 1.15 с), допуск «время шага с «Динамикой» и без» 160 → 250 мс (погрешность ±40 мс на замер), окна выборки 1.25 → 1.5 с («картинка без «Динамики»») и 0.9 → 1.4 с (дефокус/сетка/случайное положение) — счётчики кадров перестали упираться в границу окна.
  - Прогон: `inspector-playback` 15/15; тайминг-тесты ×3 повтора — 18/18; полный `npx playwright test` — **80 passed / 2 skipped**.

- **CI: lint и node-тесты в пайплайне, eslint — 0 ошибок (29.12.2026)**
  - `.github/workflows/test.yml`: перед Playwright добавлены шаги `Lint` (`npm run lint`) и `Run node tests` (`npm run test:node`) — падение линта и юнит-тестов видно сразу, а не после браузерного прогона.
  - `eslint.config.js`: `ignores` — `archive/**`, `_archive/**`, `_backup_*/**` (архив давал 2510 ошибок `no-undef` из 3208); в `globals` добавлены 117 имён классических скриптов — браузерные (`Audio`, `Event`, `name`) и кросс-файловые (`VissortDialog`, `hexToRgb`, `blinkThreshold`, `readingTotalPages`, `escapeHtml` и др., список сверен с объявлениями в root `*.js`); `no-redeclare` — с `builtinGlobals: false`, иначе flat-config глобалы считались «встроенными» и объявление имени в своём же файле (`let acuityToSizePx = …` в `app.js`) давало ложное «already defined as a built-in global variable».
  - Итог: `npm run lint` → **0 errors / 225 warnings** (только `no-unused-vars`, не блокируют), `npm run test:node` → 47 passed. `.prettierignore`: `archive/`, `_archive/`, `_backup_*/`. Prettier по репозиторию целиком НЕ применялся: `prettier --check .` показывает 131 файл и до этих правок, шага prettier в CI нет.

- **`tests/user.spec.js` — функциональные тесты плеера пациента (29.12.2026)**
  - Пробел: `user.html` проверялся только косвенно — `login.spec.js` (редирект не-админа, тест пропускается без `TEST_EMAIL`/`TEST_PASSWORD`) и `no-cdn.spec.js` (нет запросов на CDN). Ни формы входа, ни сценариев из БД, ни меню игр, ни старта/стопа, ни истории тесты не трогали.
  - Новый спек (7 тестов; мок Supabase как в `tests/player.spec.js` — сессия в `localStorage` + заглушки `auth/v1`, `rest/v1/user_scenarios`, `rest/v1/scenarios`, `rest/v1/test_results`): без сессии открывается `#auth-modal` и «▶ Начать» заблокирована; после входа — `#hdr-user` = email, `#hdr-scenario` = имя сценария, кнопка «🎮 Игры» с меню из двух ссылок (`/pyatnashki.html`, `/differences-wolf.html`, закрывается по Esc); «▶ Начать» рисует стимул, нажатие `.btn-resp[data-dir]` попадает в счётчики (`cnt-correct`/`cnt-incorrect`/`cnt-noanswer`); «⏹ Стоп» возвращает «▶ Начать»; «📊 История» показывает «Пока нет результатов»; «Выйти» возвращает форму входа; за весь сценарий — ни одной JS-ошибки и ни одного запроса на `cdn.jsdelivr.net` / `unpkg.com` / `cdnjs.cloudflare.com`.
  - Проверено на реальном бэкенде (разовый spec, удалён): вход `test@vissort.com` на `admin.html` → редирект на `user.html` (локально `npx serve` отдаёт чистый URL `/user`, на проде — `/user.html`), `#hdr-user` = email, сценарий из БД «Сценарий 01.10.2026, 20:24:34» (single) подхватился, оверлей скрыт, «▶ Начать» активна, `pageerror` — 0. В консоли только известный шум: `frame-ancestors` в `<meta>` игнорируется (см. PROJECT-MAP и грабли №16); блок CSP для `wss://mc.yandex.ru/solid.ws` (Метрика) тогда же и убрали — см. блок ниже.
  - Прогон: `user` 7/7; полный `npx playwright test` — **87 passed / 2 skipped** (89 тестов, 15 файлов); с заданными `TEST_EMAIL`/`TEST_PASSWORD` — **88 passed / 1 skipped** (зеленеет «не-админ редиректится на user.html»); `npm run test:node` 47; `npm run lint` — 0 errors.

- **Чистка шума в консоли + честный тест редиректа + секреты в CI (29.12.2026)**
  - CSP: в `connect-src` всех четырёх страниц (`admin.html`, `clinic.html`, `player.html`, `user.html`) добавлен `wss://mc.yandex.ru` — вебвизор Метрики открывает `wss://mc.yandex.ru/solid.ws`, и браузер ругался `Refused to connect … violates … Content Security Policy`. Разовый spec (удалён) на `user.html`: до правки — ошибка CSP, после — в консоли остался только `frame-ancestors` в `<meta>` (это не лечится, см. грабли №16). `frame-ancestors 'none'` оставлен во всех страницах — это осознанный P1-фикс (`303a093`).
  - `tests/login.spec.js` «не-админ редиректится на user.html»: было `location.href.includes('user.html')` с запасной веткой «видна `#btn-games`» — локально (`npx serve` отдаёт чистый `/user`) тест был зелёным только по запасной ветке. Стало: `const playerUrl = /\/(user|user\.html)(\?|$)/` → `await page.waitForURL(playerUrl)` → `expect(page.url()).toMatch(playerUrl)` → `await expect(page.locator('#btn-games')).toBeVisible()`. Работает и на `/user`, и на `/user.html`.
  - CI: в шаг `Run Playwright tests` (`.github/workflows/test.yml`) добавлены `env: TEST_EMAIL / TEST_PASSWORD` из `secrets`. Секреты необязательны: пока их нет в настройках репозитория, переменные пустые и тест пропускается, как раньше; заведёшь секреты — реальный логин-редирект пойдёт в CI.
  - Прогон: `login` 3/3 (с кредами), `user` 7/7, `no-cdn` 6/6 → **16 passed**; `npx eslint tests/login.spec.js tests/user.spec.js` — 0 errors.

- **Калибровка камеры на `user.html` (кнопка 📐) — вечное «Проверка…» из-за цикла камеры плеера (29.12.2026)**
  - Симптом: на `user.html` (и `player.html` — код общий) «📐 Калибровка экрана и камеры» (`#btn-calibrate`) → шаг 2 «Калибровка камеры» замирал на «Проверка…», «Готово» не включалась, страница подвисала (клики и `page.evaluate` в Playwright висели по 30–40 с).
  - Причина (замерено мок-камерой в headless Chromium, разовые спеки удалены): `Onboarding.restart()` открывал мастер поверх работающего цикла камеры плеера (`player-camera.js`: `detectSingleFace` c `inputSize 320` каждые 200 мс на **CPU**-бэкенде + в ветке «лица нет» ещё `withFaceLandmarks()`). `camStats.avgDetectMs = 2202 мс` при `intervalMs = 200` — цикл занимал главный поток целиком: отклик страницы **3.4–4.4 с** при включённом цикле против **2–3 мс** при выключенном (`PlayerCamera.disableCamera()`), сам вызов `detectSingleFace(320)+landmarks` ≈ 1.7 с, `detectSingleFace(224)+landmarks` мастера ≈ 0.8 с. Мастер не получал ни кадра, ни ответа `getUserMedia` (на части устройств вторая сессия камеры при уже открытой первой вообще даёт ошибку/чёрное видео). Раньше мастер работал только при первом входе — там камера плеера включается уже после `onDone`.
  - Что сделано:
    - `player-runtime.js` (`#btn-calibrate`): перед `Onboarding.restart(cb)` вызывается `disableCamera()` (если камера была включена), а мастеру передаётся колбэк, который возвращает камеру после «Готово» и после «Пропустить»; при исключении камера тоже поднимается.
    - `vissort-onboarding.js`: детекция в шаге 2 — последовательный `setTimeout`-цикл вместо `setInterval` (при CPU-детекции запросы накладывались и очередь росла) + флаг `faceLoopStopped`; `stopCamera()` в `restart()` и в `Onboarding.skip()`; `restart()` сбрасывает `ppiValue`/`focalValue` (старые значения включали «Готово» до детекции); `waitForFaceApi()` теперь возвращает `false`, и мастер пишет «❌ Модель лица не загрузилась» вместо вечного «Проверка…» (раньше ошибка `detectSingleFace` глушилась пустым `catch`); `finishOnboarding()` синхронизирует `PlayerState.screenPPI` / `PlayerState.focalLengthPx` — перекалибровка действует без перезагрузки страницы.
  - Регрессия: `tests/user.spec.js` → блок «User — калибровка камеры (user.html)», 2 теста (мок-камера как в `tests/camera.spec.js` — canvas-поток без лица, поэтому проверяется честная детекция): «📐 открывает мастер, шаг камеры видит «Нет лица», «Готово» сохраняет калибровку» (проверяет, что на время мастера `PlayerState.camActive === false`, «Нет лица» появляется без подмены детекции, после подмены `detectSingleFace` на «лицо найдено» «Готово» включается, калибровка попадает в `localStorage` и в `PlayerState`, камера возвращается) и ««Пропустить всё» в мастере возвращает камеру плеера». На старом коде оба падают (проверено `git stash` правок `player-runtime.js` / `vissort-onboarding.js`) — тесты ловят именно эту регрессию.
  - Прогон: `user` 9/9; полный `npx playwright test` — **88 passed / 2 skipped** (+1 флейк `inspector-playback` «окно счётчика серий», в изоляции зелёный — нагрузка контейнера; с ретраями CI проходит); `npm run lint` — 0 errors / 225 warnings; `npm run test:node` 47.

- **Связи нескольких узлов в редакторе (27.12.2026)**
  - Жалоба владельца: «на рисунке зелёная связь отмечена красной стрелкой, зелёных связей две» — из «Стимул 1» шли два зелёных луча (ветка ✅ в «Стимул 2» и обычная связь «Связать» в «Стимул 3»), плюс серая ветка ⏱ в «Стимул 4»; по цвету ветка и обычная связь не различались.
  - Причина: `connectionColor`/`createConnectionElements` красили связь без `outcome` в `#10b981`, а ветку «✅ правильный ответ» — в `#22c55e` (два почти одинаковых зелёных). Вторая причина — DOM-элементы связей (`AppState.connectionElements`) хранились по ключу `fromId + '_' + toId`: две связи между одной парой (ветки `correct`/`wrong` в один узел, петля + обычная связь) перезаписывали друг друга — на графе одна линия вместо двух, цвет и «✕ Удалить связь» из меню принадлежали только последней, вторую нельзя было удалить из UI. Третья: `line.style.cssText = …` выполнялся ПОСЛЕ `borderTopColor`, поэтому петля создавалась без цвета до первого обновления линии.
  - Что сделано (`app-editor.js`): `connectionKey(c)` = `fromId_toId_[L]outcome` (`plain` — связь без ветвления) — в `renderGraph`, в чистке элементов при переключении галочки ветвления, в `onDragMove`/`onResizeMove`; `connectionColor()` — петля `#a855f7`, ветки `#22c55e`/`#ef4444`/`#64748b`, обычная связь **синяя `#38bdf8`**; `connectionEndpoints()` — ветка стартует из центра своего порта (35/50/65 % высоты узла, как в «ПОРТАХ ВЕТВЛЕНИЯ»), обычная связь — из пересечения с ребром узла по направлению к цели; `connectionTitle()` → `title` у линии и стрелки («Ветка: правильный ответ» / «Связь по умолчанию (без ветвления)» / «Петля ×N») + `data-outcome/from-id/to-id` (по ним тесты различают линии); цвет ставится ПОСЛЕ `cssText`; `updateConnectionElements` выходит, если элементов нет. Экспорт: `AppEditor.connectionKey/connectionColor/connectionEndpoints`.
  - Регрессия: `tests/editor.spec.js` → блок «Связи узлов — admin.html», 3 теста: «две ветки в один узел — две линии, удаление одной не трогает вторую» (после удаления ✅ остаётся красная ❌), «обычная связь «Связать» и ветка «✅» различаются цветом» (зелёная `#22c55e` против синей `#38bdf8`), «петля и обычная связь одной пары рисуются раздельно, узел тащится без ошибок» (петля окрашена сразу при создании, перетаскивание узла не бросает исключений). На старом коде все три падают (проверено `git stash` правки `app-editor.js`: 3 failed / 5 passed / 1 skipped).
  - Прогон: `editor` 8 passed + 1 skip; полный `npx playwright test` — **91 passed / 2 skipped / 1 флейк** (`user` «Пропустить всё» — таймаут `beforeEach` на загруженной машине, в изоляции 9/9); `npm run lint` — 0 errors / 225 warnings; `npm run test:node` 47.

- **Режим «Сравнение»: «Применить» не сохранял настройки, ▶ не воспроизводил (27.12.2026)** — жалоба владельца: «режим сравнение. проверь полностью. не воспроизводится, не сохраняет настройки по кнопке применить».
  - Причина 1 (настройки): `applyInspectorChanges()` (`app-inspector.js`) знал только `STIMULUS` — у узла «Сравнение» (и «Чтение») кнопка «💾 Применить» ничего не писала в узел, а `updateInspector()` тут же перерисовывал инспектор из нетронутого узла, поэтому правки визуально «откатывались».
  - Причина 2 (воспроизведение): `app-player.js` (▶ редактора) не знал особых узлов — `programNodes` отдавал `COMPARE` движку как обычный «Стимул»: у узла нет `stimType`, экран пустой, вместо «Да/Нет» — стрелки направлений (в бэклоге это и было записано как «`READING`/`COMPARE` в плеере редактора не проигрываются», П3). Плеер пациента (`player.html`/`user.html` → `player-graph.js`) сравнение играл и играет — проверено мок-сессией на графе из одного узла `COMPARE`.
  - Что сделано (`app-inspector.js`): `applyCompareInspectorChanges(node)` — режим (`direction`/`find_same`), `pairsCount`, `gridX`/`gridY`, активные клетки и `cellParams` из превью инспектора (`_cmpReadGrid`/`_cmpReadCells`), `seriesSize`/`seriesThreshold`/`seriesCount`/`adaptiveAcuity`, тайминги `delay1`/`duration`/`response`/`delay2` с учётом единиц (`unitToMs`, 0 — «без паузы»), имя и `isActive` (общий `applyCommonInspectorFields`, занятое имя — `VissortDialog.alert`). Там же `applyReadingInspectorChanges(node)` — та же дыра у «Чтения» (шрифт/жирность, острота, дистанция, цвет текста, фон `bgMode` + solid/split/gradient/dynamic, `readingDynamic*`, `duration` с единицами, `autoSaveBookmark`, `isActive`). Экспорт: `AppInspector.applyCompareInspectorChanges` / `applyReadingInspectorChanges`.
  - Что сделано (`app-player.js`, только хост — движок не менялся): `programNodes` помечает узел `COMPARE` как `special: true`; хост ведёт раунды сам (блок `CMP`): `cmpStart` (состояние узла → `activeCells`/`cellParams`, «Задержка 1») → `cmpRound` (клетки `.grid-cell` в `#stim` через `cmpCell` — SVG ядра `getStimulusSVG`; таймер показа = `cellParams[0].duration` / `node.duration`) → ответ → `cmpProcessAnswer` → `cmpFinishSeries` (порог `seriesThreshold`/`getThreshold`, `seriesCount` серий, затем `engine.specialDone(...)` — движок идёт к следующему узлу графа). «Сравнить направления»: две случайные клетки, ответ — **кнопки «Да (одинаковые)» / «Нет (разные)»** на оверлее (`#my-compare-answers`, `#cmp-answer-yes` / `#cmp-answer-no`, стрелки скрыты) и клавиатура ← = Да, → = Нет (как у пациента). «Найти одинаковые»: `pairsCount` пар клеток с одинаковым направлением, клик по клетке — `VissortCore.flashCell` (`selected`/`found`/`wrong`), все пары найдены → шаг верный. Пауза снимает таймеры (`responsePhaseActive = false`), на «Продолжить» раунд запускается заново (как `player-graph.resume`); «Стоп»/«Выйти» — `clearCmpTimers()` в `teardown`, кнопки/оверлей убираются в `cleanupUi`. Окна `#my-player-info`/`#my-series-info` для узла сравнения рисуются из состояния хоста (`renderCompareInfo`/`renderCompareSeries`). Для тестов/отладки: `AppPlayer.getCompareState()`.
  - Тесты (`tests/editor.spec.js`, +4): «Режим «Сравнение» — admin.html» → ««💾 Применить» сохраняет настройки сравнения» (режим, пары, сетка, серии, тайминги с единицами; после Apply инспектор показывает сохранённое); «Воспроизведение сравнения — admin.html» → «▶ «Сравнить направления»…» (две клетки, кнопки Да/Нет видны, стрелки скрыты, два верных ответа → серия засчитана, движок ушёл на следующий узел «Стимул») и «▶ «Найти одинаковые»…» (4 клетки, клики по парам → «все пары найдены», серия засчитана); ««Применить» у узла «Чтение» — admin.html» (шрифт/жирность, острота, дистанция, фон `split`, 45 с → 45000 мс, автосохранение). На старом коде все четыре падают (проверено `git stash` правок `app-player.js` / `app-inspector.js`: «Применить» — 2 failed, воспроизведение — 2 failed по таймауту ожидания `getCompareState`).
  - Прогон: `editor` 12 passed + 1 skip; полный `npx playwright test` — **96 passed / 2 skipped** (98 тестов, 15 файлов), `npm run lint` — 0 errors (224 warnings), `npm run test:node` — 47. Открытым остался только `READING` в плеере редактора (▶ «Чтения» по-прежнему идёт как «Стимул» — бэклог П3).

- **Сравнение: дистанция и «Случайное положение стимула» (27.12.2026)** — жалоба владельца: «сравнение. отсутствует случайное положение стимула. отсутствует задание значения дистанции».
  - Что сделано (`app-inspector.js`): в инспектор узла `COMPARE` добавлена секция «👁️ Дистанция и положение» — `#inp-cmp-dist` (м, 0.1…20) и `#inp-cmp-random-pos`; `applyCompareInspectorChanges` пишет `node.stimDistance` / `node.stimPPI` / `node.singleRandomPos` до чтения клеток, `readCells()` берёт дистанцию из поля, поэтому `cellParams[].size` пересчитывается через `acuityToSizePx(V, d, ppi)` (раньше размер считался от `node.stimDistance || … || 1` и дистанцию задать было негде).
  - Что сделано (воспроизведение): `cmpCell` (`app-player.js`, ▶ редактора) при `singleRandomPos` смещает SVG стимула внутри его клетки — сдвиг случаен в пределах `(клетка − рамка 3px − стимул) / 2`, как `AppUtils.randomCellOffset` у «Сетки положения»; у пациента то же в `player-single.js` → `createCellElement` (по `PS.gCurrentCompareNode.singleRandomPos`), `defaultCellParams()` берёт дистанцию узла (`stimDistance`) раньше `userScenario.params.distanceMeters`.
  - Значения по умолчанию: `app-editor.js` (новый узел `COMPARE`: `stimDistance`, `stimPPI`, `singleRandomPos: false`), `app-scenarios.js` (загрузка сценария — те же поля, если их нет).
  - Тесты (`tests/editor.spec.js`, дописаны в существующие): Apply сравнения — `stimDistance` 2.5, `singleRandomPos` true, `cellParams[0].size` совпадает с `acuityToSizePx(1.0, 2.5, ppi)`, инспектор показывает введённое; ▶ «Сравнить направления» — у стимула в обеих клетках `transform: translate(...)`. Прогон: `editor` 12 passed + 1 skip, полный `npx playwright test` — **96 passed / 2 skipped**, `npm run lint` — 0 errors (224 warnings), `npm run test:node` — 47.

- **Границы рабочего поля «Определение» / «Сравнение» (27.12.2026)** — запрос владельца: «для режимов определение и сравнение надо создать границы рабочего поля. пусть это будет квадрат со стороной равной высоте без высоты блока стрелок. сделай чек-блок включения - отключения видимости этих границ».
  - Ядро (`vissort-core.js`): `updateFieldBorder(container, block, visible)` рисует в контейнере зоны стимула (`#stim-display`) элемент `#field-border` — квадрат со стороной «высота зоны минус блок ответов»: `side = container.clientHeight − (низ зоны − верх блока ответов)`, т. е. высота блока (64 px) + его отступ от низа зоны (30 px у `#response-buttons` пациента и `#my-response-arrows` / `#my-compare-answers` редактора). Квадрат по центру зоны по горизонтали, прижат к верху (`top: 0`), `pointer-events: none` (клики по клеткам «Найти одинаковые» проходят), `box-sizing: border-box`, рамка `2px rgba(255,255,255,.35)`. Запас запоминается на блоке ответов (`block._fbReserve`): пока блок скрыт (`display: none`, rect нулевой), берётся последний замер — границы не «прыгают» на всю зону. `hideFieldBorder(container)` — скрыть; `window.resize` пересчитывает видимые рамки. Экспорт: `VissortCore.updateFieldBorder` / `VissortCore.hideFieldBorder`.
  - Инспектор (`app-inspector.js`): чек-блок «🖼 Показывать границы рабочего поля» (`#inp-field-border`) — новая секция «🖼 Рабочее поле» у узла «Стимул» и строка в секции «👁️ Дистанция и положение» у «Сравнения»; `applyStimulusInspectorChanges` / `applyCompareInspectorChanges` пишут `node.showFieldBorder` (по умолчанию `true`: `showFieldBorder !== false`). Значения по умолчанию для новых узлов и загрузки сценария — `app-editor.js`, `app-scenarios.js` (`showFieldBorder: true`).
  - ▶ редактора (`app-player.js`): `syncFieldBorder(node)` в `renderVisual` (узлы «Стимул»/«Динамика») и в `cmpRound` после `cmpShowAnswerButtons` (у сравнения блок ответов — «Да / Нет»); скрытие — в `cmpFinishSeries` (серии узла отработаны) и в `cleanupUi`.
  - Пациент (`player-single.js`, `player-graph.js`, `player-runtime.js`, `player-session.js`): `PlayerSingle.updateFieldBorder(node)` — зовётся в `showNextStimulus` (плоский сценарий, параметры без `showFieldBorder` → включено), `showDirectionComparison`, `showFindSameComparisonInternal`; в графе — `_callbacks.updateFieldBorder` (по умолчанию пустая): «Стимул» после показа стрелок (`hostShow`), чтение (`playGraphReading`) и конец серии сравнения (`finishGraphCompareSeries`) — скрытие; `stopPlayer` тоже скрывает.
  - Тесты: `tests/editor.spec.js` — Apply сравнения (чек-блок по умолчанию включён, выключается и сохраняется в `node.showFieldBorder`, инспектор показывает `false`), ▶ «Сравнить направления» (рамка — квадрат, сторона = высота зоны минус блок «Да / Нет», по центру), новый тест «Границы рабочего поля — admin.html» → «▶ «Определение»: квадрат «высота зоны минус блок стрелок», чек-блок скрывает границы»; `tests/player.spec.js` — «кнопка Старт активирует плеер и появляется стимул» дополнен проверкой рамки у пациента. Прогон: `npx playwright test` — **97 passed / 2 skipped** (99 тестов, 15 файлов), `npm run lint` — 0 errors (224 warnings), `npm run test:node` — 47.

- **Всё воспроизведение внутри рабочего поля (27.12.2026)** — запрос владельца: «проигрывание сценариев и отображение стимулов и сетки должно располагаться в пределах рабочего поля. все размеры и соотношения только в пределах этого поля» (к предыдущему пункту: рамка была только разметкой, а стимул/сетка/клетки считались от всей зоны `#stim-display`).
  - Ядро (`vissort-core.js`): рабочее поле стало контейнером стимула. `fieldRect(container, block)` — геометрия квадрата (`left` по центру зоны, `top: 0`, `side = min(высота зоны − блок ответов, ширина зоны)`); `applyFieldArea(container, block, visible, workEl)` переносит `workEl` (`#stim`) в квадрат (`position: absolute`, `left/top/width/height`, `overflow: hidden`) и при `visible === false` возвращает ему зону целиком; `updateFieldBorder(container, block, visible, workEl)` считает поле один раз и по нему же ставит рамку (рабочий элемент запоминается на рамке — `el._fbWork`, `resize` пересчитывает и то, и другое); `hideFieldBorder(container, workEl)` скрывает рамку и отдаёт `#stim` зону. `fieldBorderReserve` меряет скрытый блок ответов, временно показав его `visibility: hidden; display: flex` (блоки ответов `absolute`/`fixed`, на раскладку не влияют) — сторона поля одна и та же с первого шага, кэш `block._fbReserve` остался запасным вариантом. Экспорт: `fieldRect` / `applyFieldArea` / `updateFieldBorder` / `hideFieldBorder`.
  - Раскладка от поля (`#stim`), а не от зоны: `player-animation.js` и `app-utils.js` — `applySingleGridPosition`, `randomCellOffset`, `applyRandomStimulusPosition`, `buildPeripheralDots`, `buildDefocusFrame` читают `stimDisplay.clientWidth/clientHeight`, а слой периферии `#peri-layer` и линии сетки `.single-grid-overlay` кладутся в `#stim` (были в `#stim-display`); `player-single.js` → `createCellElement` и `app-player.js` → `cmpCell` берут размеры клеток от `#stim` (клетки и так его дети — теперь он сам размером с поле).
  - Порядок: блок ответов и поле ставятся ДО раскладки стимула/клеток — `showNextStimulus` (кнопки направления + `updateFieldBorder(p)` сразу после проверки размера серии), `showDirectionComparison`, `showFindSameComparisonInternal`, `player-graph.js` → `hostRender` (снят прежний блок показа стрелок в конце), `app-player.js` → `renderVisual` (`syncFieldBorder` до `innerHTML` и `applyStimPosition`), `cmpRound` (кнопки «Да / Нет» и `syncFieldBorder` до `cmpShowDirection`/`cmpShowFindSame`; `stim.style.position = 'relative'` больше не ставится — поле само `position: absolute`). Фон (`stimArea.style.backgroundColor`) остался у зоны целиком.
  - Размер стимула по остроте/дистанции/PPI (`acuityToSizePx`) — физический, не доля поля: поле ограничивает раскладку (сетка, случайное положение, клетки, периферия), а не масштаб оптотипа.
  - Ограничение: на `window.resize` пересчитываются рамка и поле (линии сетки тянутся за полем, `inset: 0`), а сдвиг стимула (`translate` от клетки/случайности) остаётся от прежнего замера до следующего шага — как и до этой правки.
  - Тесты: `tests/editor.spec.js` — ▶ «Определение» дополнен сеткой 2×2 с линиями и случайным положением (рабочий элемент = рамка, линии сетки = поле от угла, стимул со сдвигом внутри поля), ▶ «Сравнить направления» — `#stim` = рамка и клетки не выходят за поле; `tests/player.spec.js` — у пациента `#stim` = рамка, стимул внутри поля; `tests/inspector-playback.spec.js` — ожидания сдвига сетки считаются от `#stim` (и проверка, что поле внутри зоны). Прогон: `npx playwright test` — **97 passed / 2 skipped** (99 тестов, 15 файлов), `npm run lint` — 0 errors (224 warnings), `npm run test:node` — 47.

### 13. Не менялось, работает как раньше
- Граф (`app-editor.js`): узлы, связи, ветвление по `outcome`, автоимена, уникальность имён.
- Плеер пациента (`player-graph.js`) — с §8 хост над `player-engine.js`; поведение графа (серии, ветвление по `outcome`, отложенная пауза «без ответов», чтение, сравнение) сохранено.
- Стенд Габора (`gabor-test.html`): SF, ориентация, контраст, σ, γ, дрейф, изолюминантность, кольцевой фланкер.

---

## 🚨 Грабли (не наступить)

1. **`hideExtraInspectorBlocks()` (`app.js:1909`)** скрывает секцию с заголовком «Цвета». Сейчас **закомментирована**. Если включить — пропадут цвета и яркость.
2. **Два id для ЖС:** новый `dyn-enabled`; старый обработчик `inp-dyn-enabled` (`app.js:1872-1906`) — мёртвый код (безвреден, но не путать).
3. **Кодировка:** файлы с CRLF/LF вперемешку. Не пересохранять целиком; кириллицу, участвующую в сравнениях, писать `\u`-эскейпами.
4. **Не трогать** ветвление в `app-editor.js` / `player-engine.js` — работает.
5. PowerShell-скрипты с регулярками по JS-файлам **ломали** файлы — править через git/редактор, а не `-replace`.
6. **`parseInt(x) || 100`** — классическая ловушка: `parseInt('0') || 100` = 100, нулевая яркость терялась. Правильно: `Number.isFinite(n) ? n : 100`. Уже исправлено в `app-inspector.js`; не возвращать.
7. **Чёрный стимул:** `node.stimR || 255` превращает 0 в 255. Только `!= null` (сейчас — `vissort-stimulus.viewFromNode` и `vissort-core.getStimulusSVG`).
8. **Тест `editor.spec.js` «переключение режима»** помечен `test.skip` — кнопка `#btn-mode-toggle` закомментирована в `admin.html`. Не «чинить» тест, пока режим не вернут.
9. **`dyn.active !== false` — ловушка «ЖС включён по умолчанию».** Для узла без ЖС `dyn.active` = `undefined`, `undefined !== false` → true → чекбокс «Живой стимул активен» отрисован отмеченным, «Применить» писал `active: true`, и плеер уходил в динамический путь. Там D = 0 маппится в `colorTable[0]` = `rgb(255,0,0)` (vissort-core.js:503) и **стимул, и фон** → экран целиком красный, буквы не видно. Правильно: `dyn.active === true` (исправлено в `app-inspector.js:118-123` и `app-stimulus-editor.js:101`). Регрессия закрыта тестом `tests/dyn-toggle.spec.js`.
10. **Три палитры для одного D (исправлено).** Диоптрия — оптическая сила, а не «затухание контраста»: D привязано к длине волны (продольная хроматическая аберрация, LCA). Раньше цвета жили в трёх местах: `colorTable` в ядре («радуга»), жёсткая таблица в `app-generator.js` и её копия в `player-reading.js`; плюс была попытка (коммит `9cb48b4`) вообще убрать `colorTable` из плеера и красить ЖС цветами узла — тогда «2.0 D = синий» потерялось. Теперь единственный источник — `VissortCore.PHYSIO_SCALE` (редуцированный глаз Emsley + дисперсия Коши, калибровка CDR(670→400 нм) = 2.4 дптр): **0.0 D = 670 нм (красный), 2.0 D = 423 нм (сине-фиолетовый)**. Не заводить локальных копий палитры (исключение — автономный `sandbox.html`/`sandbox.js`, он не грузит ядро), не возвращать «дефокус-затухание» и не подменять оттенок цветом узла при активном ЖС. Белый и чёрный — вне шкалы, живут токенами `'white'`/`'black'` (без диоптрий). Регрессия — `tests/dyn-colors.spec.js` (14 кейсов).
11. **Оверлей плеера перекрывает шапку.** `#stim-display` при ▶ становится `position: fixed; 100vw×100vh; z-index: 9999`, поэтому кнопки шапки (`#btn-player-pause` / `#btn-player-stop`) из плеера не нажать — они так и остаются `disabled`. Управление плеером живёт **на оверлее**: `#my-player-controls` (`#btn-pause-player` / `#btn-stop-player`) + «✕ Выйти в редактор» (`z-index` 10001–10002). Не «включать» кнопки шапки, не поднимать `header` над оверлеем.
12. **`AppPlayer` стартует только с узла `isStart && isActive`** (`app-player.js`). В клинике сгенерированный протокол (`clinic.js`) — узел без галочки «старт»; ▶ ничего не запустит, пока её не поставить (чекбокс `.start-checkbox` на узле). В админке то же правило — это ожидаемое поведение, не баг.
13. **Удаляешь инлайновый `<script>` в HTML — удаляй и его теги.** В `admin.html` после удаления блока про блокировку цветов ЖС (`0665ebc6`, 23.12.2026) остался висеть пустой открывающий `<script>` (строка 3068) перед следующим блоком — браузер читал `<script>` как **текст скрипта** и валил весь инлайновый блок «Принудительная привязка кнопок»: `Uncaught SyntaxError: Unexpected token '<'` (`admin.html:3070`). Живёт на проде (релиз `c71184c`) до ближайшего деплоя; нашлось только проверкой страницы в браузере (Playwright ловит `pageerror`, e2e — нет). Правило: после правки HTML, где есть инлайновые скрипты, открыть страницу и посмотреть консоль; или `grep -n '^<script>$' admin.html` — на два подряд идущих открывающих тега сразу видно.
14. **Удаляешь файл — ищи, кто на него ссылался из `init()`.** `init()` обёрнут в `try/catch` и только пишет `[app] init() failed` в консоль: один `ReferenceError` в середине тихо снимает все привязки ниже (сохранение, камера, модалка паузы, авторизация). Так было при удалении `app-player-preview.js` (`finishReadingNode`). Тест `editor.spec.js` «init() проходит без ошибок» ловит это в e2e; вживую — искать в консоли `[app] init() failed`.

15. **Новое кросс-файловое имя → строка в `eslint.config.js` → `globals`.** Классические скрипты (`<script>`-теги, ES-модулей нет) делят одну глобальную область, а ESLint линтует файлы по одному: `let/const/function` верхнего уровня одного файла в другом — «`X` is not defined». Имя добавлять в `globals` (readonly) осознанно и только после проверки, что переменная действительно объявлена или присвоена в скрипте страницы; `no-redeclare` держать с `builtinGlobals: false` — иначе flat-config глобалы считаются «встроенными» и объявление имени в своём же файле (`let acuityToSizePx = …`) даёт ложную ошибку «already defined as a built-in global variable». `npm run lint` в CI должен оставаться 0 errors; архив (`archive/`, `_archive/`, `_backup_*/`) исключён из линта и prettier.

16. **`frame-ancestors` в консоли — не баг, а свойство `<meta>`-CSP.** Браузер пишет `The Content Security Policy directive 'frame-ancestors' is ignored when delivered via a <meta> element`: директиву можно отдать только HTTP-заголовком, а GitHub Pages своих заголовков не отдаёт. Директиву из HTML **не удалять** — `frame-ancestors 'none'` во всех 4 страницах это осознанное решение (P1, коммит `303a093`, §12.2.1 в PROJECT-MAP). При проверке страниц эту строку в консоли игнорировать. Реально защититься от встраивания во фрейм можно только переездом на хостинг с кастомными заголовками (или прокси/CDN перед Pages).

17. **Два цикла face-api на CPU = мёртвая страница.** Детекция лица (`tinyFaceDetector`, `inputSize 320`) на CPU-бэкенде в этом контуре идёт ~1.7 с, а `player-camera.js` запускает её каждые 200 мс (плюс `withFaceLandmarks()` в ветке «лица нет»): главный поток занят целиком (отклик страницы 3–4 с, `page.evaluate`/клик в Playwright висят десятками секунд). Поэтому **любой второй потребитель камеры на странице плеера обязан сначала глушить цикл плеера** (`PlayerCamera.disableCamera()`), а после — возвращать (`enableCamera()`): так сделано в `#btn-calibrate` (`player-runtime.js`). В `vissort-onboarding.js` детекция — последовательный `setTimeout`-цикл, а не `setInterval` (иначе запросы накладываются и очередь растёт). При отладке камеры всегда смотреть `window.camStats` (`avgDetectMs`, `fps`) и `window.camReport()`.

18. **Флак `tests/reading.spec.js` «старт открывает viewport чтения».** Падает не всегда: `killOnboarding()` (`reading.spec.js:94`) ждёт 1.5 с и делает `page.evaluate`, а страница в этот момент перезагружается (регистрация SW / редирект онбординга) → `Execution context destroyed, most likely because of a navigation`. В одиночном прогоне `npx playwright test tests/reading.spec.js` проходит 5/5. Не «лечить» правкой теста в рамках других задач: если упал только он — перезапустить (`--last-failed`), а в отчёт писать результат перезапуска.


---

## 🎯 Бэклог (по приоритету, проверено по коду 23.11)

### П1. ✅ СДЕЛАН — Контраст = соотношение яркостей стимула и фона
- Ползунок «Контраст стимул/фон (%)» −100…+100 + «Базовая яркость (%)» в секции «🎨 Цвет, яркость и динамика».
- Ползунок пересчитывает `Яркость стимула` / `Яркость фона` живьём (без «Применить»), ручная правка яркостей возвращает ползунок и базовую назад — двусторонняя связь.
- Нормировка сохраняет соотношение: `+50%` при base 100 → стимул 100% / фон 33% (а не 100/50 с потерей контраста).
- `−100%` даёт валидный чёрный стимул (`stimBrightness = 0`), `0%` подписывается «изолюминантно».
- Тесты: `npx playwright test tests/contrast.spec.js` → 5 passed.
- Осталось (необязательно): в `vissort-core` появился дубль расчёта — при желании вынести в `VissortCore.computeStimBrightness()`, если контраст понадобится в `gabor-test.html`.

### П2. ЖС: калибровка и изолюминантность — НЕ ПЕРЕНЕСЕНО
- [ ] Кнопки «🎯 Калибр. (Стимул)» / «🎯 Калибр. (Фон)» есть только в старом блоке `app-stimulus-editor.js:329-366` — считают минимальный L среди шагов D (по `colorTable`) и пишут `frames[0].stim.weakCalibL` / `bg.weakCalibL`. В новой секции инспектора их нет.
- [ ] Изолюминантность: выравнивание средней яркости (Rec. 709) стимула и фона — в статике и при анимации.

### П3. Плеер редактора — периферия и кольца
- [x] Цифровой дефокус, сетка положения и случайное положение стимула — теперь в хосте `app-player.js` (`renderVisual` → `AppUtils.buildDefocusFrame` / `pickSingleGridCell` + `applySingleGridPosition` / `applyRandomStimulusPosition`), работают с «Динамикой» и без (29.12.2026, §12). Сетка и «Случайность» теперь работают вместе: клетку выбирает сетка, `randomCellOffset` разбрасывает стимул внутри клетки (там же).
- [ ] Периферийные точки: `buildPeripheralDots` реализован в `player-animation.js`/`app-utils.js`, но в плеере редактора вызова нет (там только `dfPeriBlur`, теперь в хосте `app-player.js`); превью-плеер, который их звал, удалён. Добавлять в хост/движок.
- [x] Кольца (`node.singleCircleEnabled`): `viewFromNode` теперь переносит поля круга (`singleCircleEnabled` + `circle*`) в вид, `getCircleStimulusSVG` читает их из вида — кольца рисуются и в плеере пациента, и в плеере редактора (23.12.2026, §8).
- [x] `COMPARE` в плеере редактора играет (27.12.2026, §12): `programNodes` → `special: true`, раунды ведёт хост (`app-player.js`, блок `CMP`), движок ждёт `specialDone()`.
- [ ] `READING` в плеере редактора не проигрывается (движок знает только стимул, `player-reading-mode.js` в `admin.html` не подключён). Если понадобится — поднимать из `git show 6ca55c9:app-player-preview.js` (там был `playReadingNode`) или подключать режим чтения в хост.

### П4. Габор в основном редакторе — НЕ СДЕЛАН
- [ ] Тип `GABOR` в `<select id="inp-type">` (`app-inspector.js:146-148` — сейчас только `LETTER_E`, `LANDOLT`).
- [ ] Отрисовка в `vissort-core.getStimulusSVG` / плеере. Эталон — `gabor-test.html`.

### П5. Идеи
- Игра-стрелялка (новый тип узла), dichoptic (анаглиф), стерео (SBS / WebXR).

### П6. Релиз — сделано 25.12.2026
- [x] `sw.js`: поднять `CACHE_VERSION` — **делает бот** (`.github/workflows/bump-sw.yml` на push в `main` с `*.js`/`*.html`, кроме `sw.js`): после мержа версия стала `vissort-20261225-c71184c`. Вручную править не нужно, достаточно запушить в `main`.
- [x] precache дозаполнен (`cc4efd0`): добавлены `player-core.js`, `app-stimulus-editor.js`, `vissort-logger.js`, `vissort-dialog.js`, `tracker.js` — их грузят страницы, но в кэш они не попадали (админка/плеер ломались офлайн). Итого 71 позиция.
- [x] `Neyroikonika.pdf` (10 МБ) убран из индекса и внесён в `.gitignore` (`cc4efd0`): на прод не уехал (404), локальная копия на диске осталась. В истории ветки `feature/branching-wip` блоб остался — если репозиторий публичный и это важно, потребуется переписать историю ветки.
- [x] Ветка `feature/branching-wip` влита в `main` (`c71184c`, `--no-ff`), Pages задеплоил, прод проверен (см. блок в шапке).
- [x] Шаг 3 (сделан 23.12.2026, см. §8): `player-graph.js` переведён на `player-engine.js` — плеер пациента `player.html`/`user.html` теперь хост над движком; Node-тесты `tests/node/graph.test.mjs` (12).

---

## 📁 Ключевые файлы

| Файл | Роль |
|---|---|
| `admin.html` | SPA админки: разметка, модалки, inline-fallback |
| `app.js` | `init()`, зум, новый сценарий, обёртки на `window.App*` |
| `app-editor.js` | граф: узлы, связи, ветвление, автоимена |
| `app-inspector.js` | инспекторы: стимул (цвета/яркость/ЖС), сравнение, чтение |
| `app-player.js` | плеер редактора (▶): хост над `player-engine.js` (оверлей, стрелки, клавиатура, мерцание/дефокус, ⏸/⏹ на оверлее, выход) |
| `player-engine.js` | универсальный движок воспроизведения (программа, серия, исход, ветвление, pause/resume/stop) |
| `vissort-stimulus.js` | свойства стимула: D → RGB, яркость/заливка, масштаб, кадр ЖС в момент t, сид, контраст |
| ~~`app-player-preview.js`~~ | удалён 23.12.2026 (мёртвый код); в истории — `git show 6ca55c9:app-player-preview.js` |
| `player-animation.js` | анимации: `buildPeripheralDots`, круги, мигание |
| `vissort-core.js` | формулы, SVG стимулов, `playDynamicStimulus`, `PHYSIO_SCALE`/`colorTable` (шкала D ↔ λ, LCA) |
| `app-stimulus-editor.js` | **deprecated**: старый блок ЖС (калибровка `weakCalibL`), не монтируется — поля не читаются ядром |
| `gabor-test.html` | стенд Габора (эталон) |
| `docs/ARCHITECTURE.md` | карта архитектуры |
| `docs/CONTEXT.md`, `docs/PROJECT-MAP.md`, `docs/NOTES.md` | контекст для нового чата |

---

## ✅ Регламент проверки после правок

1. `node --check app.js`, `node --check app-inspector.js`, `node --check app-player.js`, `node --check player-engine.js`, `node --check vissort-stimulus.js`, `node --check vissort-core.js`.
2. Автотесты: `npx playwright test` (сервер поднимается сам на :5500) — **122 passed / 2 skipped** (124 теста, 16 файлов) на 29.12.2026; в одном прогоне возможен флак `reading.spec.js` «старт открывает viewport чтения» — тогда перезапуск `npx playwright test --last-failed` даёт 7/7 (грабли №18); с заданными `TEST_EMAIL`/`TEST_PASSWORD` пропускается меньше тестов (полный прогон идёт в любом окружении: `supabase.min.js`, `jszip.min.js`, `face-api.min.js`, `models/*` и шрифт Сивцева — локальные, см. §12); `npm run test:node` — 59 passed; `npm run lint` — 0 errors (224 warnings `no-unused-vars`). В CI (`test.yml`) эти три команды идут подряд: `npm run lint` → `npm run test:node` → `npx playwright test`. Плеер пациента — `tests/user.spec.js` (9 тестов, мок Supabase; два последних — мастер калибровки камеры).
3. Живой браузер (Live Server) → `admin.html` → консоль: `[zoom] installed`, `[new] installed`, без `[fix]` и без `[app] init() failed`.
4. Стимул → «🎨 Цвет, яркость и динамика» → ползунок контраста −60…+60 → поля яркостей меняются на глазах; «💾 Применить» → плеер: соотношение стимул/фон видно. В списке «цвет / D» первые два пункта — ⚪ Белый и ⚫ Чёрный (вне шкалы, без диоптрий).
5. «⚡ Динамика» снять → масштаб/яркость конца скрыты, старт/тайминги/шаг/режим активны, списки цветов старт/конец активны (в каждом первыми идут ⚪ Белый и ⚫ Чёрный); ▶: «Задержка 1» — пустой экран, «Показ» — стимул на экране, «Ожидание ответа» — стимул скрыт (ответ ещё принимается), «Задержка 2» — пусто.
6. Плеер: буква E / Ландольт смотрят в сторону правильного ответа; стрелки на экране и клавиатура совпадают.
7. Кнопки плеера (права́я часть оверлея): «⏸ Пауза» → стимул пропал, шаг стоит; «▶ Продолжить» → тот же стимул вернулся; «⏹ Стоп» и «✕ Выйти в редактор» → оверлей закрыт, редактор снова активен (▶ доступна).
8. Кракозябры: поиск по `РІ|СЂ|вЂ|Рћ` в изменённых файлах должен давать 0 совпадений.
9. CI после `git push origin main`: `pwsh scripts/ci-status.ps1 -Watch` — публичный REST API, `gh` CLI не нужен; печатает прогоны текущего HEAD и упавшие шаги. Полный прогон ~6–8 мин, бот `bump-sw` коммитит `CACHE_VERSION` следом, поэтому перед следующим push может понадобиться `git pull --rebase`.

---

## 📌 Правила работы (проверено на практике)

- Один коммит = одна задача, сообщения на русском с префиксом (`fix:`, `feat:`, `docs:`).
- Откат — только через git, а не «скриптом с регулярками».
- После каждой правки — синтаксическая проверка и визуальная проверка в браузере.
- Новый чат начинать с `docs/CONTEXT.md` + `docs/ARCHITECTURE.md` (+ этот файл).

