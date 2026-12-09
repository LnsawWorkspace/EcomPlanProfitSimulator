/**
 * 图页公共外壳：面包屑 / 忙碌态 / 计算进度 / 点位提示 / 模式切换
 *
 * 6 个分析图页共用的部分集中在这里，页面只传 id 和回调，避免每个 manager 各复制一遍。
 */

/**
 * 同步页面外壳：面包屑、方案名、标签页标题、顶栏「报告」链接、数据空间名
 * @param {Object} ctx { workspace, planGroup, planMeta, kindLabel }
 */
export function syncShell(ctx) {
    const { workspace, planGroup, planMeta, kindLabel } = ctx;
    if (!workspace || !planGroup || !planMeta) return;

    const crumbs = document.querySelector('.main-title');
    if (crumbs) crumbs.textContent = `${workspace.name} / ${planGroup.name} / ${planMeta.name}`;

    const nameEl = document.getElementById('graph-plan-name');
    if (nameEl) nameEl.textContent = planMeta.name;

    document.title = `${planMeta.name} - ${kindLabel}`;

    const reportLink = document.getElementById('appbar-report-link');
    if (reportLink) {
        reportLink.setAttribute('href', `/page/planReport/planReport.html?workspaceId=${workspace.id}&groupId=${planGroup.id}&planId=${planMeta.id}`);
    }

    const wsName = document.getElementById('current-workspace-name');
    if (wsName) wsName.textContent = workspace.name;
}

/**
 * 忙碌态控制：图表遮罩 + 生成按钮 + 进度条
 * @param {Object} ids { loadingId, buttonId }
 * @returns {{set:Function, progress:Function}}
 */
export function createBusy(ids) {
    const loadingEl = () => document.getElementById(ids.loadingId);
    const RENDER_MIN_MS = 150;
    let renderStartedAt = 0;

    const setText = (text) => {
        const loading = loadingEl();
        if (!loading) return;
        const label = loading.querySelector('.gb-loading-text');
        if (label) label.textContent = text;
    };

    const setProgress = (ratio) => {
        const loading = loadingEl();
        if (!loading) return;
        const bar = loading.querySelector('.gb-loading-bar > i');
        const percent = Math.max(0, Math.min(100, Math.round((Number.isFinite(ratio) ? ratio : 0) * 100)));
        if (bar) bar.style.width = percent + '%';
        setText(percent > 0 ? '计算中… ' + percent + '%' : '计算中…');
    };

    // 计算已结束、进入绘制阶段：进度条走到满并显示绘制提示
    const render = () => {
        renderStartedAt = performance.now();
        const loading = loadingEl();
        if (!loading) return;
        loading.classList.add('is-rendering');
        const bar = loading.querySelector('.gb-loading-bar > i');
        if (bar) bar.style.width = '100%';
        setText('正在绘制中…');
    };

    const hide = () => {
        const loading = loadingEl();
        if (loading) {
            loading.hidden = true;
            loading.classList.remove('is-rendering');
        }
        const btn = document.getElementById(ids.buttonId);
        if (!btn) return;
        btn.classList.toggle('is-busy', false);
        const label = btn.querySelector('.gb-go-text');
        if (label) label.textContent = '重新生成分析图';
    };

    const set = (busy) => {
        const loading = loadingEl();
        if (busy) {
            if (loading) loading.hidden = false;
            loading?.classList.remove('is-rendering');
            renderStartedAt = 0;
            setProgress(0);

            const btn = document.getElementById(ids.buttonId);
            if (btn) {
                btn.classList.add('is-busy');
                const label = btn.querySelector('.gb-go-text');
                if (label) label.textContent = '计算中…';
            }
            return;
        }

        // 收起时保证「正在绘制中」至少显示 RENDER_MIN_MS，避免一闪而过
        const elapsed = renderStartedAt ? performance.now() - renderStartedAt : RENDER_MIN_MS;
        const wait = Math.max(0, RENDER_MIN_MS - elapsed);
        if (wait > 0) setTimeout(hide, wait);
        else hide();
    };

    return { set, progress: setProgress, render };
}

/**
 * 参数条上的点位数提示
 * @param {Object} cfg {
 *   hintId,           提示元素 id
 *   axes: [           一维=[s,step,e]，二维=[[s,step,e],[s,step,e]]
 *     [startId, stepId, endId], ...
 *   ],
 *   limit,            上限（曲线 1000 / 热力 10000）
 *   unit              单位文案（如 '个点' / '格'）
 * }
 */
export function syncPointHint(cfg) {
    const hint = document.getElementById(cfg.hintId);
    if (!hint) return;

    const num = (id) => {
        const el = document.getElementById(id);
        return el ? parseFloat(el.value) : NaN;
    };

    const axes = cfg.axes.map(([s, st, e]) => {
        const start = num(s);
        const step = num(st);
        const end = num(e);
        const valid = Number.isFinite(start) && Number.isFinite(step) && Number.isFinite(end) && step > 0 && end > start;
        if (!valid) return null;
        return Math.floor((end - start) / step + 1e-9) + 1;
    });

    if (axes.some((n) => n === null)) {
        hint.textContent = '—';
        hint.classList.remove('is-over');
        return;
    }

    const total = axes.reduce((acc, n) => acc * n, 1);
    const unit = cfg.unit || '个点';
    const text = axes.length > 1
        ? axes.join(' × ') + ' = ' + total + ' ' + unit
        : '共 ' + total + ' ' + unit;
    hint.textContent = text + (total > cfg.limit ? `（超上限 ${cfg.limit}）` : '');
    hint.classList.toggle('is-over', total > cfg.limit);
}

/**
 * 绑定模式切换按钮（热力块 / 等高线）
 * @param {Object} cfg { containerId, current, onSelect }
 */
export function bindModeSegments(cfg) {
    const wrap = document.getElementById(cfg.containerId);
    if (!wrap) return;
    const apply = (mode) => {
        wrap.querySelectorAll('.gb-seg').forEach((btn) => {
            btn.classList.toggle('is-on', btn.dataset.mode === mode);
        });
    };
    wrap.querySelectorAll('.gb-seg').forEach((btn) => {
        btn.addEventListener('click', () => {
            const mode = btn.dataset.mode === 'contour' ? 'contour' : 'blocks';
            apply(mode);
            cfg.onSelect(mode);
        });
    });
    apply(cfg.current);
}

/**
 * 绑定输入框变更 → 刷新提示
 * @param {string[]} ids
 * @param {Function} onChange
 */
export function bindInputHints(ids, onChange) {
    ids.forEach((id) => {
        document.getElementById(id)?.addEventListener('input', onChange);
    });
}

/**
 * 按「目标利润 ± 容差」算出筛选区间
 * @returns {{min:number,max:number}|null} 参数无效时返回 null
 */
export function resolveTargetRange(targetId, toleranceId) {
    const targetEl = document.getElementById(targetId);
    const tolEl = document.getElementById(toleranceId);
    const target = targetEl ? parseFloat(targetEl.value) : NaN;
    const tol = tolEl ? parseFloat(tolEl.value) : NaN;
    if (!Number.isFinite(target) || !Number.isFinite(tol) || tol <= 0) return null;
    return { min: target - tol, max: target + tol };
}

/**
 * 让浏览器先把当前 DOM（绘制提示文案）画出来，再执行会阻塞主线程的重活
 */
export function nextPaint() {
    return new Promise((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
    });
}

/**
 * 方案原始参数一行：售价 / 目标单量 / ROI / 利润
 * 只渲染一次（用方案里存的值，不随筛选条里的临时调整变化）；没配广告时 ROI 显示 —。
 * @param {string} elId 容器 id
 * @param {Object} planParams 方案参数（必须在被输入框改写之前传入）
 * @param {number|null} profit 方案原利润（原售价 × 原单量）
 */
export function renderPlanFacts(elId, planParams, profit) {
    const el = document.getElementById(elId);
    if (!el) return;

    const sale = planParams?.modelPlanParamsSale;
    const roi = planParams?.modelPlanParamsAdvertising?.roi;
    const toNumber = (value) => {
        if (value === null || value === undefined) return NaN;
        const n = Number(typeof value === 'object' && value.toString ? value.toString() : value);
        return Number.isFinite(n) ? n : NaN;
    };
    const money = (value) => {
        const n = toNumber(value);
        return Number.isNaN(n)
            ? '—'
            : (n < 0 ? '-¥' : '¥') + Math.abs(n).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    };
    const plain = (value) => {
        const n = toNumber(value);
        return Number.isNaN(n) ? '—' : n.toLocaleString('zh-CN', { maximumFractionDigits: 4 });
    };
    // 单量是整数：四舍五入 + 千分位
    const qty = (value) => {
        const n = toNumber(value);
        return Number.isNaN(n) ? '—' : Math.round(n).toLocaleString('zh-CN');
    };

    el.innerHTML = '';
    const badge = document.createElement('span');
    badge.className = 'gb-facts-label';
    badge.textContent = '原始方案';
    el.appendChild(badge);

    const add = (label, value, options = {}) => {
        const item = document.createElement('span');
        item.className = 'gb-fact';
        if (options.title) item.title = options.title;
        const name = document.createElement('i');
        name.textContent = label;
        const val = document.createElement('b');
        val.textContent = value;
        if (options.negative) val.classList.add('is-negative');
        item.append(name, val);
        el.appendChild(item);
    };

    add('售价', money(sale?.salePrice));
    add('目标单量', qty(sale?.payOrderQuantity));
    if (roi === null || roi === undefined) {
        add('ROI', '—', { title: '方案未设置广告，ROI 为空' });
    } else {
        add('ROI', plain(roi));
    }
    const profitNumber = toNumber(profit);
    add('利润', money(profit), { negative: !Number.isNaN(profitNumber) && profitNumber < 0 });
}