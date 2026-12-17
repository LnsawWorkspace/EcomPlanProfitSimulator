#!/usr/bin/env node
// Static + unit verification. No browser, no network. Live checks: tests/README.md.
import { readFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(join(ROOT, rel), 'utf8');
let passed = 0;
const failures = [];
function check(name, cond, detail = '') {
  if (cond) { passed++; return; }
  failures.push(name + (detail ? ' :: ' + detail : ''));
  console.log('  FAIL ' + name + (detail ? ' :: ' + detail : ''));
}

console.log('== static ==');
const pkg = JSON.parse(read('package.json'));
const contract = JSON.parse(read('contract/site.json'));
const manifest = JSON.parse(read('runtime/manifest.json'));
const skill = read('SKILL.md');
check('version: package 2.1.0', pkg.version === '2.1.0');
const fmVersion = (skill.match(/^version:\s*"([^"]+)"/m) || [])[1];
check('version: SKILL frontmatter 2.1.0', fmVersion === '2.1.0', fmVersion || 'missing');
check('SKILL has name ecomplan-skill', /^name:\s*ecomplan-skill/m.test(skill));
check('contract interface version 2.1.0', contract.interfaceVersion === '2.1.0');
check('contract page count is 11', Object.keys(contract.pages).length === 11, String(Object.keys(contract.pages).length));
check('contract has 17 report metrics', contract.reportMetrics.length === 17, String(contract.reportMetrics.length));
check('contract has 8 tax metrics', contract.reportTaxMetrics.length === 8);

const core = read('runtime/src/core.js');
for (const m of contract.reportMetrics) check('core has metric ' + m.id, core.includes("'" + m.id + "'"));
check('core has all tax ids', contract.reportTaxMetrics.every((m) => core.includes("'" + m.id + "'")));
check('core has all derived ids', contract.reportDerived.every((m) => core.includes("'" + m.id + "'")));
check('core has all table ids', contract.reportTables.every((m) => core.includes("'" + m.tableId + "'") && core.includes("'" + m.tbodyId + "'")));

const api = ['probe', 'state', 'params', 'report', 'graph', 'summary', 'compare', 'scan', 'act'];
const sourceOps = ['probe.js', 'read-state.js', 'read-params.js', 'read-report.js', 'read-graph.js', 'read-summary.js', 'read-compare.js', 'scan-graph.js', 'act.js'];
check('built kit exists runtime/ecomplan.js', existsSync(join(ROOT, 'runtime/ecomplan.js')));
check('old runtime/ops removed', !existsSync(join(ROOT, 'runtime/ops')));
const bundle = read('runtime/ecomplan.js');
let bundleParsed = true;
try { new Function(bundle); } catch (e) { bundleParsed = false; failures.push('parse bundle: ' + e.message); }
check('runtime kit parses', bundleParsed);
check('manifest sha256', manifest.sha256 === createHash('sha256').update(bundle).digest('hex'));
check('manifest bytes', manifest.bytes === Buffer.byteLength(bundle, 'utf8'));
check('manifest api list', JSON.stringify(manifest.api) === JSON.stringify(api));
{
  const fakeWindow = {};
  new Function('window', bundle)(fakeWindow);
  check('window.__ec exposes 9 functions', !!fakeWindow.__ec && api.every((k) => typeof fakeWindow.__ec[k] === 'function'), Object.keys(fakeWindow.__ec || {}).join(','));
}
check('shared __analyzeLine exists once', (bundle.match(/function __analyzeLine\(/g) || []).length === 1, String((bundle.match(/function __analyzeLine\(/g) || []).length));
check('shared __analyzeHeatmap exists once', (bundle.match(/function __analyzeHeatmap\(/g) || []).length === 1);
check('9 op wrappers in bundle', (bundle.match(/^  async function __op_/gm) || []).length === 9, String((bundle.match(/^  async function __op_/gm) || []).length));
for (const name of sourceOps) {
  check('source op exists ' + name, existsSync(join(ROOT, 'runtime/src/ops', name)));
  if (name !== 'probe.js') {
    const s = read('runtime/src/ops/' + name);
    check('no version constant in source ' + name, !/INTERFACE_VERSION|KIT_VERSION|2\.1\.0/.test(s));
  }
}
check('only probe source carries interface number', read('runtime/src/ops/probe.js').includes("const INTERFACE_VERSION = '2.1.0'"));
check('runtime bundle has no build/test docs', !/tools\/build\.mjs|Node tests|AUTO-GENERATED|skill version/i.test(bundle));
check('runtime bundle top line has no version', !bundle.split(/\r?\n/)[0].includes('2.1.0'));
check('SKILL mentions 17 指标 (not 18)', /17 个主指标/.test(skill) && !/18 个指标/.test(skill));
check('CHANGELOG has 2.1.0', existsSync(join(ROOT, 'CHANGELOG.md')) && read('CHANGELOG.md').includes('## 2.1.0'));
for (const rel of ['tests/live-last.json', 'tests/live-write-last.json']) {
  if (!existsSync(join(ROOT, rel))) continue;
  try {
    const r = JSON.parse(read(rel));
    check('live result has zero failures: ' + rel, r.failed === 0 && r.passed > 0, `passed=${r.passed} failed=${r.failed}`);
  } catch (e) { check('live result parses: ' + rel, false, e.message); }
}

for (const rel of ['workflows/build-plan.md', 'workflows/read-report.md', 'workflows/graphs-tune.md', 'workflows/summary-compare.md', 'references/model.md', 'references/fields.md', 'references/expense-semantics.md', 'references/api.md', 'contract/site.json']) {
  check('doc exists ' + rel, existsSync(join(ROOT, rel)));
}
for (const m of skill.matchAll(/`((?:workflows|references)\/[^`]+\.md)`/g)) {
  check('SKILL link exists ' + m[1], existsSync(join(ROOT, m[1])));
}
check('SKILL references runtime kit', skill.includes('runtime/ecomplan.js'));
check('no accidental todo markers in ops', !/TODO|FIXME/.test(sourceOps.map((n) => read('runtime/src/ops/' + n)).join('\n')));

console.log('== unit: pure analysis ==');
const analysis = new Function(read('runtime/src/analysis.js') + '\nreturn { __analyzeLine, __analyzeHeatmap };')();
{
  const g = { type: 'line', x: [1, 2, 3, 4, 5], series: [
    { name: '利润', data: [-10, 0, 10, 5, -5] },
    { name: '成本利润率', data: [-0.5, 0, 0.5, 0.25, -0.25] },
    { name: '推广回报率', data: [-0.2, 0, 0.2, 0.1, -0.1] },
    { name: '利润率', data: [-0.4, 0, 0.4, 0.2, -0.2] },
    { name: '利润增长率', data: [0, 0, 0.9, 0.1, 0.2] },
  ] };
  const a = analysis.__analyzeLine(g);
  check('line: zeroCross [2,4.5]', JSON.stringify(a.zeroCross) === JSON.stringify([2, 4.5]), JSON.stringify(a.zeroCross));
  check('line: profitMax at 3', a.profitMax.at === 3 && a.profitMax.profit === 10);
  check('line: profitMin at 1', a.profitMin.at === 1 && a.profitMin.profit === -10);
  check('line: profitableRanges', JSON.stringify(a.profitableRanges) === JSON.stringify([[2, 4.5]]));
  check('line: growthMax at 3', a.growthMax.at === 3 && a.growthMax.growthRate === 0.9);
  check('line: atBreakEven present', a.atBreakEven && a.atBreakEven['成本利润率'] === 0);
}
{
  const a = analysis.__analyzeLine({ type: 'line', x: [1, 2], series: [{ name: '利润', data: [1, 2] }] });
  check('line: all positive ranges', JSON.stringify(a.profitableRanges) === JSON.stringify([[1, 2]]) && a.zeroCross.length === 0);
  const b = analysis.__analyzeLine({ type: 'line', x: [1, 2], series: [{ name: '利润', data: [-1, -2] }] });
  check('line: all negative ranges empty', b.profitableRanges.length === 0 && b.zeroCross.length === 0);
  const c = analysis.__analyzeLine({ type: 'line', x: [0, 10], series: [{ name: '利润', data: [-1, 1] }] });
  check('line: interpolated break-even 5', c.zeroCross[0] === 5);
  check('line: missing profit reports error', !!analysis.__analyzeLine({ type: 'line', x: [1], series: [] }).error);
}
{
  const h = { type: 'heatmap', x: [1, 2], y: [10, 20], cells: [[1, 10, -2], [2, 10, 3], [1, 20, 4], [2, 20, 7]] };
  const a = analysis.__analyzeHeatmap(h);
  check('heatmap: counts', a.total === 4 && a.positiveCount === 3);
  check('heatmap: max', a.profitMax.x === 2 && a.profitMax.y === 20 && a.profitMax.profit === 7);
  check('heatmap: positiveRange', JSON.stringify(a.positiveRange) === JSON.stringify({ x: [1, 2], y: [10, 20] }));
  check('heatmap: byY len 2', a.byY.length === 2 && a.byY[0].bestX === 2);
}

console.log('== unit: DTO/value helpers ==');
const coreMod = new Function(core + '\nreturn { toNumber, dtoUnwrap, clean };')();
{
  check('toNumber currency', coreMod.toNumber('-¥43,273.41') === -43273.41);
  check('toNumber percent', coreMod.toNumber('-54.42%') === -54.42);
  check('toNumber dash null', coreMod.toNumber('--') === null);
  const u = coreMod.dtoUnwrap({ a: { value: '899', options: {} }, b: [{ value: '0.03', options: {} }], c: 'x', d: false });
  check('dtoUnwrap scalar', u.a === 899);
  check('dtoUnwrap array', u.b[0] === 0.03);
  check('dtoUnwrap string', u.c === 'x' && u.d === false);
}

console.log(`\n${passed} checks passed, ${failures.length} failed`);
if (failures.length) { for (const f of failures) console.log(' - ' + f); process.exit(1); }
