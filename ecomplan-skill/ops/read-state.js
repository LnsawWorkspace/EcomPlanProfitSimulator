// 读取站点全貌：数据空间 / 方案组 / 方案（含 ID），只读。
// 用法：在工作台页（workbench.html）用 browser_evaluate 执行本文件全部内容。
// 兼容：新版站点（2026-12 改造后）有 window.__ecomplan；旧版没有，本脚本直接读 IndexedDB + DOM，两版都可用。
() => {
  const req = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error) });
  const clean = (s) => (s || '').replace(/\s+/g, ' ').trim();

  return (async () => {
    const dbs = await indexedDB.databases();
    const systemDb = dbs.find((d) => d.name === 'profitSimulation_systemDB');
    let workspaces = [];
    if (systemDb) {
      const db = await req(indexedDB.open(systemDb.name));
      if (db.objectStoreNames.contains('workspaces')) {
        const rows = await req(db.transaction('workspaces', 'readonly').objectStore('workspaces').getAll());
        workspaces = rows.map((w) => ({ id: w.id, name: w.name, description: w.description, enabled: w.enabled === true, updatedAt: w.updatedAt }));
      }
      db.close();
    }
    // 当前数据空间：取 enabled===true 的那一个（站点就是这么选的）；没有就退回最后一个用户库
    const enabled = workspaces.find((w) => w.enabled === true);
    const userDbs = dbs.filter((d) => d.name && d.name !== 'profitSimulation_systemDB');
    const activeWorkspaceId = (enabled && enabled.id) || (userDbs.length ? userDbs[userDbs.length - 1].name : null);

    let groups = [];
    let plans = [];
    let activeGroupId = null;
    let activeGroupName = null;
    if (activeWorkspaceId) {
      const db = await req(indexedDB.open(activeWorkspaceId));
      const gs = db.objectStoreNames.contains('planGroups')
        ? await req(db.transaction('planGroups', 'readonly').objectStore('planGroups').getAll())
        : [];
      groups = gs.map((g) => ({ id: g.id, name: g.name, description: g.description, updatedAt: g.updatedAt }));

      // 激活组的可靠来源：DOM 上的 .group-active；其次详情标题 #active-group-name 反查
      let activeNode = document.querySelector('#group-content .group-item.group-active[data-group-id]');
      if (!activeNode) {
        const headerName = clean(document.getElementById('active-group-name')?.innerText);
        if (headerName && headerName !== '方案组详情') {
          groups.forEach((g) => { if (g.name === headerName) activeGroupId = g.id; });
        }
      }
      if (activeNode) {
        activeGroupId = activeNode.dataset.groupId;
        activeGroupName = clean(activeNode.querySelector('h5')?.innerText);
      }
      if (!activeGroupId && groups.length === 1) activeGroupId = groups[0].id;

      const ms = db.objectStoreNames.contains('planMetas')
        ? await req(db.transaction('planMetas', 'readonly').objectStore('planMetas').getAll())
        : [];
      plans = ms
        .filter((m) => !activeGroupId || m.groupId === activeGroupId)
        .map((m) => ({ id: m.id, groupId: m.groupId, name: m.name, description: m.description, updatedAt: m.updatedAt }));
      db.close();
    }

    return {
      workspaces,
      activeWorkspaceId,
      groups,
      activeGroupId,
      activeGroupName: activeGroupName || (groups.find((g) => g.id === activeGroupId) || {}).name || null,
      plans,
      hint: activeGroupId ? '可取 plans[].id 直接拼参数页/报告页 URL' : '当前没有激活的方案组：先在工作台点一个组，或按名称用 groups[].id',
      urlTemplate: {
        params: '/page/planParams/planParams.html?workspaceId={w}&groupId={g}&planId={p}',
        report: '/page/planReport/planReport.html?workspaceId={w}&groupId={g}&planId={p}',
      },
    };
  })();
}
