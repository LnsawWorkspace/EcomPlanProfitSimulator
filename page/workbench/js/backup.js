/*
 * backup.js —— 数据导出（只读：只读 IndexedDB + 触发下载，不修改任何数据）
 *
 * 用法：工作台页顶部「导出数据」按钮；或在控制台调用
 *   await window.ecomplanBackup.dump()      // 返回备份对象
 *   window.ecomplanBackup.download(obj)     // 触发下载并返回文件名
 *
 * 导出的文件包含全部 IndexedDB 库（含系统目录库 profitSimulation_systemDB），
 * 是纯 JSON，便于自行保存/迁移/对账。
 * 注意：导入功能尚未实现（写入 IndexedDB 需要严格的 ID 重映射，留待后续版本）。
 */
(function () {
    if (window.ecomplanBackup) { return; }

    function requestResult(request) {
        return new Promise(function (resolve, reject) {
            request.onsuccess = function () { resolve(request.result); };
            request.onerror = function () { reject(request.error); };
        });
    }

    function openDatabase(name) {
        return requestResult(indexedDB.open(name));
    }

    async function dump() {
        var databases = [];
        var listed = await indexedDB.databases();
        for (var i = 0; i < listed.length; i++) {
            var entry = listed[i];
            if (!entry || !entry.name) { continue; }
            var db;
            try {
                db = await openDatabase(entry.name);
            } catch (error) {
                databases.push({ name: entry.name, error: String(error && error.message ? error.message : error) });
                continue;
            }
            var stores = {};
            var names = Array.from(db.objectStoreNames);
            for (var s = 0; s < names.length; s++) {
                try {
                    stores[names[s]] = await requestResult(db.transaction(names[s], 'readonly').objectStore(names[s]).getAll());
                } catch (error) {
                    stores[names[s]] = { error: String(error && error.message ? error.message : error) };
                }
            }
            databases.push({ name: entry.name, version: db.version, stores: stores });
            db.close();
        }
        return {
            format: 'ecomplan-backup',
            formatVersion: 1,
            siteVersion: (window.__ecomplan && window.__ecomplan.version) || null,
            exportedAt: new Date().toISOString(),
            databases: databases
        };
    }

    function download(object) {
        var stamp = new Date().toISOString().replace(/[:.]/g, '-');
        var fileName = 'ecomplan-backup-' + stamp + '.json';
        var blob = new Blob([JSON.stringify(object, null, 2)], { type: 'application/json' });
        var url = URL.createObjectURL(blob);
        var link = document.createElement('a');
        link.href = url;
        link.download = fileName;
        document.body.appendChild(link);
        link.click();
        setTimeout(function () { URL.revokeObjectURL(url); link.remove(); }, 1500);
        return fileName;
    }

    window.ecomplanBackup = { dump: dump, download: download };

    window.addEventListener('DOMContentLoaded', function () {
        var button = document.getElementById('export-data-btn');
        if (!button) { return; }
        button.addEventListener('click', async function () {
            button.disabled = true;
            try {
                var object = await dump();
                var fileName = download(object);
                var total = object.databases.length;
                if (window.ecomplanDebug && window.__ecomplan) {
                    window.__ecomplan.lastExport = { fileName: fileName, databases: total };
                }
                if (typeof LnsawTool !== 'undefined' && LnsawTool.showToast) {
                    LnsawTool.showToast('已导出 ' + total + ' 个数据库：' + fileName, 'success', 4000);
                }
            } catch (error) {
                if (typeof LnsawTool !== 'undefined' && LnsawTool.showToast) {
                    LnsawTool.showToast('导出失败：' + (error && error.message ? error.message : error), 'danger', 5000);
                }
            } finally {
                button.disabled = false;
            }
        });
    });
})();
