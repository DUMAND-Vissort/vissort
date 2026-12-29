/* app-export.js — выгрузка облачных списков в Excel (.xlsx)
 * Экспорт: window.AppExport
 * Зависимости: window.Data (fetchCloudUsers/fetchCloudScenarios/fetchCloudResults),
 *              window.VissortCore (xlsxFiles/xlsxObjectsToRows), JSZip, VissortDialog, VLog
 * Кнопки в шапке: #btn-export-users, #btn-export-scenarios, #btn-export-results,
 * #btn-export-user-results (результаты одного пользователя — имя спрашивается в VissortDialog.prompt).
 */
(function () {
    'use strict';

    const VLog = window.VLog;
    const Core = () => window.VissortCore;

    // Подписи столбцов: известные поля — по-русски, остальные — как в базе.
    const USER_HEADERS = {
        email: 'Email',
        full_name: 'ФИО',
        role: 'Роль',
        id: 'ID',
        created_at: 'Создан',
        updated_at: 'Обновлён'
    };
    const SCENARIO_HEADERS = {
        name: 'Название',
        training_type: 'Тип',
        created_at: 'Создан',
        updated_at: 'Обновлён',
        created_by: 'Автор (ID)',
        id: 'ID',
        params: 'Параметры (JSON)'
    };
    const RESULT_HEADERS = {
        created_at: 'Дата и время',
        email: 'Email',
        full_name: 'ФИО',
        session_id: 'Сессия',
        node_id: 'Узел',
        response_time_ms: 'Время реакции (мс)',
        is_correct: 'Верно',
        distance_m: 'Дистанция (м)',
        id: 'ID',
        user_id: 'ID пользователя'
    };
    const USER_KEYS = ['email', 'full_name', 'role', 'created_at', 'updated_at', 'id'];
    const SCENARIO_KEYS = ['name', 'training_type', 'created_at', 'updated_at', 'created_by', 'id', 'params'];
    const RESULT_KEYS = [
        'created_at',
        'email',
        'full_name',
        'session_id',
        'node_id',
        'response_time_ms',
        'is_correct',
        'distance_m',
        'id',
        'user_id'
    ];

    // Объединённая таблица результатов: к каждой записи добавляются Email и ФИО владельца.
    function mergeResults(results, users) {
        const byId = new Map();
        (users || []).forEach((u) => {
            if (u && u.id) byId.set(String(u.id), u);
        });
        return (results || []).map((r) => {
            const u = byId.get(String(r && r.user_id)) || {};
            const out = {
                created_at: r.created_at,
                email: u.email != null ? u.email : r.email != null ? r.email : '',
                full_name: u.full_name != null ? u.full_name : r.full_name != null ? r.full_name : ''
            };
            Object.keys(r).forEach((k) => {
                if (!Object.prototype.hasOwnProperty.call(out, k)) out[k] = r[k];
            });
            return out;
        });
    }

    // Состав столбцов: сначала известные поля в своём порядке, затем незнакомые из данных.
    function columnsFor(rows, preferred, headers) {
        const seen = new Set();
        const keys = [];
        const labels = [];
        const add = (k) => {
            if (!k || seen.has(k)) return;
            seen.add(k);
            keys.push(k);
            labels.push(headers[k] || k);
        };
        preferred.forEach((k) => {
            if (rows.some((r) => r && Object.prototype.hasOwnProperty.call(r, k))) add(k);
        });
        const extra = new Set();
        rows.forEach((r) => {
            if (r && typeof r === 'object') Object.keys(r).forEach((k) => extra.add(k));
        });
        Array.from(extra)
            .sort()
            .forEach(add);
        return { keys, labels };
    }

    function today() {
        const d = new Date();
        const p = (n) => String(n).padStart(2, '0');
        return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
    }

    // Книга .xlsx одним листом: XML-части даёт ядро, zip — JSZip.
    async function toXlsxBlob(sheetName, labels, keys, rows) {
        if (typeof JSZip === 'undefined') throw new Error('JSZip не загружен');
        const files = Core().xlsxFiles(sheetName, labels, Core().xlsxObjectsToRows(rows, keys));
        const zip = new JSZip();
        Object.keys(files).forEach((path) => zip.file(path, files[path]));
        return zip.generateAsync({
            type: 'blob',
            mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            compression: 'DEFLATE'
        });
    }

    function downloadBlob(blob, fileName) {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = fileName;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    }

    function notify(msg) {
        if (window.VissortDialog && window.VissortDialog.alert) window.VissortDialog.alert(msg);
        else alert(msg);
    }

    // Значение опции: константа или функция от строк (имя файла/листа может зависеть от данных).
    function val(v, rows) {
        return typeof v === 'function' ? v(rows) : v;
    }

    // Общий сценарий: спросить облако → собрать книгу → скачать.
    async function exportList(opts) {
        const btn = document.getElementById(opts.buttonId);
        const label = btn ? btn.innerHTML : '';
        if (btn) {
            btn.disabled = true;
            btn.textContent = '⏳';
        }
        try {
            const fetchFn = opts.rows || (window.Data && window.Data[opts.fetchName]);
            if (typeof fetchFn !== 'function') {
                throw new Error('Слой данных не загружен');
            }
            const rows = await fetchFn();
            if (!rows.length) {
                notify(val(opts.emptyText, rows));
                return 0;
            }
            const { keys, labels } = columnsFor(rows, opts.preferred, opts.headers);
            const blob = await toXlsxBlob(val(opts.sheetName, rows), labels, keys, rows);
            const prefix = val(opts.filePrefix, rows);
            downloadBlob(blob, prefix + '_' + today() + '.xlsx');
            VLog.log('[AppExport]', prefix, '→', rows.length, 'строк');
            return rows.length;
        } catch (e) {
            VLog.warn('[AppExport] ошибка выгрузки:', e.message);
            notify('❌ Не удалось скачать список: ' + e.message);
            return 0;
        } finally {
            if (btn) {
                btn.disabled = false;
                btn.innerHTML = label;
            }
        }
    }

    function exportUsers() {
        return exportList({
            buttonId: 'btn-export-users',
            fetchName: 'fetchCloudUsers',
            preferred: USER_KEYS,
            headers: USER_HEADERS,
            sheetName: 'Пользователи',
            filePrefix: 'Пользователи',
            emptyText: 'В облаке нет пользователей'
        });
    }

    function exportScenarios() {
        return exportList({
            buttonId: 'btn-export-scenarios',
            fetchName: 'fetchCloudScenarios',
            preferred: SCENARIO_KEYS,
            headers: SCENARIO_HEADERS,
            sheetName: 'Сценарии',
            filePrefix: 'Сценарии',
            emptyText: 'В облаке нет сценариев'
        });
    }

    // Результаты тренировок всех пользователей одной таблицей (+ Email и ФИО из профилей).
    function exportResults() {
        return exportList({
            buttonId: 'btn-export-results',
            rows: async () => {
                const [results, users] = await Promise.all([
                    window.Data.fetchCloudResults(),
                    window.Data.fetchCloudUsers()
                ]);
                return mergeResults(results, users);
            },
            preferred: RESULT_KEYS,
            headers: RESULT_HEADERS,
            sheetName: 'Результаты',
            filePrefix: 'Результаты',
            emptyText: 'В облаке нет результатов тренировок'
        });
    }

    // Поиск пользователя по тому, что ввели: email, ФИО или ID (точное совпадение, затем вхождение).
    function findUser(users, query) {
        const q = String(query == null ? '' : query).trim().toLowerCase();
        if (!q) return null;
        const norm = (s) => String(s == null ? '' : s).trim().toLowerCase();
        return (
            (users || []).find((u) => norm(u.email) === q) ||
            (users || []).find((u) => norm(u.full_name) === q || norm(u.id) === q) ||
            (users || []).find((u) => norm(u.email).includes(q) || norm(u.full_name).includes(q)) ||
            null
        );
    }

    // Имя для файла: без запрещённых в Windows символов, не длиннее 60 знаков.
    function fileSafe(s) {
        const t = String(s == null ? '' : s)
            .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '_')
            .replace(/\s+/g, ' ')
            .trim()
            .slice(0, 60);
        return t || 'пользователь';
    }

    function askUserName() {
        const msg = 'Результаты какого пользователя выгрузить? Введите email или ФИО:';
        if (window.VissortDialog && window.VissortDialog.prompt) {
            return window.VissortDialog.prompt(msg, '');
        }
        return Promise.resolve(window.prompt(msg, ''));
    }

    // Результаты одного пользователя: имя спрашиваем при нажатии кнопки.
    async function exportUserResults() {
        const query = await askUserName();
        if (query == null) return 0;
        const q = String(query).trim();
        if (!q) {
            notify('Не указано имя пользователя');
            return 0;
        }
        let reason = '';
        let who = null;
        return exportList({
            buttonId: 'btn-export-user-results',
            rows: async () => {
                const [results, users] = await Promise.all([
                    window.Data.fetchCloudResults(),
                    window.Data.fetchCloudUsers()
                ]);
                who = findUser(users, q);
                if (!who) {
                    reason = 'Пользователь не найден: «' + q + '»';
                    return [];
                }
                const own = results.filter((r) => String(r && r.user_id) === String(who.id));
                if (!own.length) {
                    reason = 'У пользователя «' + (who.full_name || who.email || q) + '» нет результатов тренировок';
                    return [];
                }
                return mergeResults(own, users);
            },
            preferred: RESULT_KEYS,
            headers: RESULT_HEADERS,
            sheetName: () => 'Результаты ' + (who.full_name || who.email || q),
            filePrefix: () => 'Результаты_' + fileSafe((who && (who.full_name || who.email)) || q),
            emptyText: () => reason || 'В облаке нет результатов тренировок'
        });
    }

    function init() {
        const bu = document.getElementById('btn-export-users');
        if (bu) bu.addEventListener('click', exportUsers);
        const bs = document.getElementById('btn-export-scenarios');
        if (bs) bs.addEventListener('click', exportScenarios);
        const br = document.getElementById('btn-export-results');
        if (br) br.addEventListener('click', exportResults);
        const bur = document.getElementById('btn-export-user-results');
        if (bur) bur.addEventListener('click', exportUserResults);
    }

    window.AppExport = {
        exportUsers: exportUsers,
        exportScenarios: exportScenarios,
        exportResults: exportResults,
        exportUserResults: exportUserResults,
        mergeResults: mergeResults,
        findUser: findUser,
        toXlsxBlob: toXlsxBlob,
        columnsFor: columnsFor,
        downloadBlob: downloadBlob
    };

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
})();
