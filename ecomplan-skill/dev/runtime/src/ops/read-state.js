const OP = 'readState';
const pre = await preflight(OP, 'workbench');
if (pre) return pre;

let d = window.__ecomplan.data || {};
// ecomplanDebug 在 workbench 的 DOMContentLoaded 就会先 publish 一次空列表（ready=true），
// 之后应用异步加载 IndexedDB 才把组列表填进来。这里等首屏组列表落定，避免读到假空。
const settleStarted = Date.now();
while ((!Array.isArray(d.groups) || d.groups.length === 0) && Date.now() - settleStarted < 2500) {
  await sleep(100);
  d = window.__ecomplan.data || {};
}
const warnings = [];
let workspaceId = null;
let workspaces = [];

try {
  const dbs = await indexedDB.databases();
  const system = dbs.find((x) => x.name === 'profitSimulation_systemDB');
  if (system) {
    const db = await idbOpen(system.name);
    workspaces = await idbGetAll(db, 'workspaces');
    db.close();
  }
  const enabled = workspaces.find((w) => w.enabled === true);
  if (enabled) workspaceId = enabled.id;
  if (!workspaceId) {
    const userDbs = dbs.filter((x) => x.name && x.name !== 'profitSimulation_systemDB');
    if (userDbs.length) workspaceId = userDbs[userDbs.length - 1].name;
  }
  if (!workspaceId) warnings.push('找不到当前数据空间 id（IndexedDB 里没有 enabled 的数据空间）');
} catch (e) {
  warnings.push('读取 IndexedDB workspaces 失败：' + (e && e.message ? e.message : e));
}

const workspace = workspaces.find((w) => w.id === workspaceId) || null;
if (workspace && d.workspaceLabel && workspace.name !== d.workspaceLabel) {
  warnings.push('当前数据空间名称与 IDB 不一致：界面显示「' + d.workspaceLabel + '」，IDB 为「' + workspace.name + '」');
}

return pass(OP, {
  page: 'workbench',
  url: location.href,
  title: document.title,
  interfaceVersion: window.__ecomplan.version || null,
  workspaceId,
  workspaceName: workspace ? workspace.name : d.workspaceLabel || null,
  workspaceLabel: d.workspaceLabel || null,
  workspaces: workspaces.map((w) => ({
    id: w.id,
    name: w.name,
    description: w.description || '',
    enabled: w.enabled === true,
    updatedAt: w.updatedAt || null,
  })),
  groups: (d.groups || []).map((g) => ({ id: g.id, name: g.name, planCount: g.planCount })),
  activeGroupId: d.activeGroupId || null,
  activeGroupName: d.activeGroupName || null,
  plans: (d.plans || []).map((p) => ({ id: p.id, name: p.name })),
  urlTemplates: d.urlTemplate || {
    planParams: '/page/planParams/planParams.html?workspaceId={w}&groupId={g}&planId={p}',
    planReport: '/page/planReport/planReport.html?workspaceId={w}&groupId={g}&planId={p}',
  },
  warnings,
  hint: d.activeGroupId
    ? '可用 workspaceId + activeGroupId + plans[].id 拼参数页/报告页 URL'
    : '当前没有激活的方案组：先点一个组，或用 createGroup / selectGroup',
});
