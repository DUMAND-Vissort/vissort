/* app-export.js — выгрузка облачных списков в Excel (.xlsx)
 * Экспорт: window.AppExport
 * Зависимости: window.Data (fetchCloudUsers/fetchCloudScenarios), window.VissortCore
 *              (xlsxFiles/xlsxObjectsToRows), JSZip, VissortDialog, VLog
 * Кнопки в шапке: #btn-export-users, #btn-export-scenarios.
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
    const USER_KEYS = ['email', 'full_name', 'role', 'created_at', 'updated_at', 'id'];
    const SCENARIO_KEYS = ['name', 'training_type', 'created_at', 'updated_at', 'created_by', 'id', 'params'];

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

    // Общий сценарий: спросить облако → собрать книгу → скачать.
    async function exportList(opts) {
        const btn = document.getElementById(opts.buttonId);
        const label = btn ? btn.innerHTML : '';
        if (btn) {
            btn.disabled = true;
            btn.textContent = '⏳';
        }
        try {
            if (!window.Data || !window.Data[opts.fetchName]) {
                throw new Error('Слой данных не загружен');
            }
            const rows = await window.Data[opts.fetchName]();
            if (!rows.length) {
                notify(opts.emptyText);
                return 0;
            }
            const { keys, labels } = columnsFor(rows, opts.preferred, opts.headers);
            const blob = await toXlsxBlob(opts.sheetName, labels, keys, rows);
            downloadBlob(blob, opts.filePrefix + '_' + today() + '.xlsx');
            VLog.log('[AppExport]', opts.filePrefix, '→', rows.length, 'строк');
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

    function init() {
        const bu = document.getElementById('btn-export-users');
        if (bu) bu.addEventListener('click', exportUsers);
        const bs = document.getElementById('btn-export-scenarios');
        if (bs) bs.addEventListener('click', exportScenarios);
    }

    window.AppExport = {
        exportUsers: exportUsers,
        exportScenarios: exportScenarios,
        toXlsxBlob: toXlsxBlob,
        columnsFor: columnsFor,
        downloadBlob: downloadBlob
    };

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
})();
