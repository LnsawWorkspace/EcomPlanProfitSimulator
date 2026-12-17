/*
 * ecomplanDebug.js —— 只读观测接口（供自动化/AI/调试读取，不修改任何业务数据）
 *
 * 暴露 window.__ecomplan：
 *   { version, page, ids:{workspaceId,groupId,planId}, domReady, ready, error, data?, graph? }
 *
 * 关于 version：下面这个 VERSION 只是 window.__ecomplan 这套“调试接口”的编号，
 * 用来判断读到的接口形状是不是这份代码提供的。
 * 它和 ecomplan-skill 的“技能版本”是两码事（当前都写 2.1.0 只是数字对齐）：
 * 改技能版本不用改这里；只有 __ecomplan 的接口字段/行为变了才改这里。
 *
 * 约定：
 *   domReady = 页面 DOM 已可用（DOMContentLoaded）
 *   ready    = 页面已完成自身计算/加载，可以读数
 *   error    = 初始化失败的原因；同时写入 document.body.dataset.ecomplanError
 * 页面可在初始化完成后调用：
 *   window.ecomplanDebug?.publish({ data: someDTO.toSerializable() })
 *   window.ecomplanDebug?.fail('原因')
 * 敏感性分析图与工作台无需页面改动：本文件自动发布 __ecomplan.graph / __ecomplan.data。
 */
(function () {
    if (window.__ecomplan) { return; }

    var VERSION = '2.1.0';
    var pageMatch = location.pathname.match(/([^/]+)\.html$/);
    var page = pageMatch ? pageMatch[1] : 'index';
    var query = new URLSearchParams(location.search);

    var api = {
        version: VERSION,
        page: page,
        ids: {
            workspaceId: query.get('workspaceId'),
            groupId: query.get('groupId'),
            planId: query.get('planId')
        },
        domReady: false,
        ready: false,
        error: null
    };
    window.__ecomplan = api;

    function publish(patch) {
        if (patch) {
            for (var key in patch) {
                if (Object.prototype.hasOwnProperty.call(patch, key)) { api[key] = patch[key]; }
            }
        }
        api.ready = true;
        api.error = null;
        api.publishedAt = new Date().toISOString();
        document.body.dataset.ecomplanReady = '1';
        document.body.dataset.ecomplanVersion = VERSION;
        delete document.body.dataset.ecomplanError;
        try { window.dispatchEvent(new CustomEvent('ecomplan:ready', { detail: api })); } catch (e) { /* 忽略 */ }
    }

    function fail(message) {
        api.error = String(message);
        api.ready = false;
        document.body.dataset.ecomplanError = String(message);
    }

    window.ecomplanDebug = { publish: publish, fail: fail, version: VERSION };

    document.addEventListener('DOMContentLoaded', function () {
        api.domReady = true;
        document.body.dataset.ecomplanDomReady = '1';
    });

    // ---------- 敏感性分析图：自动发布数值数组 ----------
    var GRAPH_CONTAINERS = {
        planReportRoiGraph: 'roi-graph-container',
        planReportSaleGraph: 'sale-graph-container',
        planReportVolumeGraph: 'volume-graph-container',
        planReportSaleVolumeGraph: 'saleVolume-graph-container',
        planReportRoiSaleGraph: 'roiSale-graph-container',
        planReportRoiVolumeGraph: 'roiVolume-graph-container'
    };
    var SCAN_INPUTS = [
        'roi-graph-start', 'roi-graph-step', 'roi-graph-end',
        'sale-graph-start', 'sale-graph-step', 'sale-graph-end',
        'volume-graph-start', 'volume-graph-step', 'volume-graph-end',
        'min-profit', 'max-profit',
        'roi-graph-salePrice', 'roi-graph-orderQuantity',
        'sale-graph-roi', 'sale-graph-orderQuantity',
        'volume-graph-roi', 'volume-graph-salePrice'
    ];
    var containerId = GRAPH_CONTAINERS[page];
    if (containerId) {
        var isHeatmap = page === 'planReportSaleVolumeGraph'
            || page === 'planReportRoiSaleGraph'
            || page === 'planReportRoiVolumeGraph';
        var deadline = Date.now() + 180000;
        var publishedFingerprint = null;
        var timer = setInterval(function () {
            // D3 图页会自己 publish；一旦 ready 就停掉旧 ECharts 轮询，避免 180s 后误报失败。
            if (api.ready) { clearInterval(timer); return; }
            if (Date.now() > deadline) { clearInterval(timer); fail('图页在 180s 内未完成计算'); return; }
            var el = document.getElementById(containerId);
            var instance = (window.echarts && el) ? window.echarts.getInstanceByDom(el) : null;
            if (!instance) { return; }
            var option = instance.getOption();
            if (!option) { return; }
            if ((option.graphic || []).length > 0) { return; }   // loading 动画还在
            var xAxis = (option.xAxis && option.xAxis[0]) ? option.xAxis[0].data : null;
            var series = option.series || [];
            if (!xAxis || !xAxis.length || !series.length || !series[0] || !series[0].data || series[0].data.length < 2) { return; }
            if (isHeatmap && !(option.visualMap && option.visualMap[0] && option.visualMap[0].min !== undefined)) { return; }

            var graph;
            if (isHeatmap) {
                var cells = [];
                for (var i = 0; i < series[0].data.length; i++) {
                    var cell = series[0].data[i];
                    if (cell && cell.length >= 3) { cells.push([Number(cell[0]), Number(cell[1]), Number(cell[2])]); }
                }
                graph = {
                    type: 'heatmap',
                    x: xAxis.map(Number),
                    y: ((option.yAxis && option.yAxis[0] && option.yAxis[0].data) || []).map(Number),
                    cells: cells
                };
            } else {
                graph = { type: 'line', x: xAxis.map(Number), series: [] };
                for (var s = 0; s < series.length; s++) {
                    graph.series.push({ name: series[s].name, data: (series[s].data || []).map(Number) });
                }
            }
            graph.scanInputs = {};
            for (var k = 0; k < SCAN_INPUTS.length; k++) {
                var inputEl = document.getElementById(SCAN_INPUTS[k]);
                if (inputEl) { graph.scanInputs[SCAN_INPUTS[k]] = inputEl.value; }
            }

            // 指纹要能反映“数据是否变了”：只比 x 轴会漏掉「参数变了但区间没变」的情况
            var fingerprint;
            if (isHeatmap) {
                var fc = cells[0] || [0, 0, 0];
                var mc = cells[Math.floor(cells.length / 2)] || [0, 0, 0];
                var lc = cells[cells.length - 1] || [0, 0, 0];
                fingerprint = 'heatmap:' + cells.length + ':' + fc[2] + ':' + mc[2] + ':' + lc[2] + ':' + graph.y[0] + ':' + graph.y[graph.y.length - 1];
            } else {
                var s0 = (graph.series[0] && graph.series[0].data) || [0];
                var profitSeries = null;
                for (var si = 0; si < graph.series.length; si++) { if (graph.series[si].name === '利润') { profitSeries = graph.series[si]; break; } }
                var pd = (profitSeries || graph.series[0] || { data: [0] }).data || [0];
                fingerprint = 'line:' + graph.x.length + ':' + graph.x[0] + ':' + graph.x[graph.x.length - 1]
                    + ':' + s0[0] + ':' + s0[s0.length - 1] + ':' + pd[0] + ':' + pd[pd.length - 1];
            }
            if (fingerprint === publishedFingerprint && api.ready) { return; }
            publishedFingerprint = fingerprint;
            publish({ graph: graph, graphFingerprint: fingerprint });
        }, 250);
        return;
    }

    // ---------- 工作台：从 DOM（含 data-* 标识）汇总并自动跟随变化 ----------
    function readWorkbench() {
        var groups = [];
        var groupNodes = document.querySelectorAll('#group-content .group-item[data-group-id]');
        for (var g = 0; g < groupNodes.length; g++) {
            var groupNode = groupNodes[g];
            var countNode = groupNode.querySelector('.group-content-plan-count-num');
            groups.push({
                id: groupNode.dataset.groupId,
                name: ((groupNode.querySelector('h5') || {}).textContent || '').trim(),
                planCount: countNode ? Number(countNode.textContent.trim()) : null
            });
        }
        var plans = [];
        var planNodes = document.querySelectorAll('#plan-content .plan-item[data-plan-id]');
        for (var p = 0; p < planNodes.length; p++) {
            var nameNode = planNodes[p].querySelector('.plan-item-name');
            plans.push({
                id: planNodes[p].dataset.planId,
                name: ((nameNode || {}).textContent || '').trim()
            });
        }
        // 站点「选中」态有歧义：新建组会带 bg-gradient-to-r，但右侧详情仍停在上一个组。
        // 以详情区标题为准（#active-group-name），它才是方案列表真正所属的组。
        var activeGroupName = '';
        var activeGroupId = null;
        var groupDetailNode = document.getElementById('group-detail');
        var groupDetailVisible = !!groupDetailNode && window.getComputedStyle(groupDetailNode).display !== 'none';
        if (groupDetailVisible) {
            var activeGroupNameNode = document.getElementById('active-group-name');
            activeGroupName = activeGroupNameNode ? activeGroupNameNode.textContent.trim() : '';
            // 未选中任何组时详情区显示占位标题，此时视为没有激活组
            if (activeGroupName === '方案组详情') { activeGroupName = ''; }
            for (var ag = 0; ag < groups.length; ag++) {
                if (activeGroupName && groups[ag].name === activeGroupName) { activeGroupId = groups[ag].id; break; }
            }
        }
        var workspaceLabel = document.getElementById('current-workspace-name');
        return {
            groups: groups,
            plans: plans,
            activeGroupId: activeGroupId,
            activeGroupName: activeGroupName || null,
            workspaceLabel: workspaceLabel ? workspaceLabel.textContent.trim() : null,
            urlTemplate: {
                planParams: '/page/planParams/planParams.html?workspaceId={w}&groupId={g}&planId={p}',
                planReport: '/page/planReport/planReport.html?workspaceId={w}&groupId={g}&planId={p}'
            }
        };
    }
    if (page === 'workbench') {
        var startWorkbench = function () {
            var lastSignature = null;
            var sync = function () {
                var data = readWorkbench();
                var signature = JSON.stringify([data.groups.map(function (x) { return x.id + '|' + x.name + '|' + x.planCount; }),
                    data.plans.map(function (x) { return x.id + '|' + x.name; }), data.activeGroupId, data.activeGroupName]);
                if (signature === lastSignature && api.ready) { return; }
                lastSignature = signature;
                publish({ data: data });
            };
            sync();
            var pending = null;
            var schedule = function () {
                if (pending) { clearTimeout(pending); }
                pending = setTimeout(sync, 120);
            };
            var observer = new MutationObserver(schedule);
            ['#group-content', '#plan-content', '#workspace-table-body', '#current-workspace-name'].forEach(function (selector) {
                var target = document.querySelector(selector);
                if (target) { observer.observe(target, { childList: true, subtree: true, characterData: true }); }
            });
            document.addEventListener('click', schedule);
        };
        if (document.readyState === 'loading') { document.addEventListener('DOMContentLoaded', startWorkbench); }
        else { startWorkbench(); }
    }
})();
