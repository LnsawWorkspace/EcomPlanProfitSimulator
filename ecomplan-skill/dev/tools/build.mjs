#!/usr/bin/env node
// Build one shared runtime kit: runtime/ecomplan.js  ->  window.__ec.{probe,state,params,report,graph,summary,compare,scan,act}
// The shared helpers exist once; each source-op body is wrapped as a private async function.
import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync, rmSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SRC = join(ROOT, 'runtime', 'src');
const OUT = join(ROOT, 'runtime');
const OUT_FILE = join(OUT, 'ecomplan.js');
const OLD_OPS = join(OUT, 'ops');

const API = [
  ['probe.js', 'probe'],
  ['read-state.js', 'state'],
  ['read-params.js', 'params'],
  ['read-report.js', 'report'],
  ['read-graph.js', 'graph'],
  ['read-summary.js', 'summary'],
  ['read-compare.js', 'compare'],
  ['scan-graph.js', 'scan'],
  ['act.js', 'act'],
];

const srcDir = join(SRC, 'ops');
const actualFiles = readdirSync(srcDir).filter((f) => f.endsWith('.js')).sort();
const expectedFiles = API.map(([f]) => f).sort();
if (JSON.stringify(actualFiles) !== JSON.stringify(expectedFiles)) {
  throw new Error('runtime/src/ops files do not match build API list: ' + actualFiles.join(', '));
}

const core = readFileSync(join(SRC, 'core.js'), 'utf8').trimEnd();
const analysis = readFileSync(join(SRC, 'analysis.js'), 'utf8').trimEnd();

const chunks = [];
chunks.push('// ecomplan runtime kit — 在站点页 eval 后得到 window.__ec。');
chunks.push('(function () {');
chunks.push("  'use strict';");
chunks.push(indent(core));
chunks.push(indent(analysis));

const apiRefs = [];
for (const [file, method] of API) {
  const body = readFileSync(join(srcDir, file), 'utf8').trimEnd();
  const m = body.match(/^const OP = '([^']+)';/m);
  const opName = m ? m[1] : method;
  const fnName = '__op_' + method;
  apiRefs.push(`${method}: ${fnName}`);
  chunks.push('');
  chunks.push(`  async function ${fnName}(options) {`);
  chunks.push('    try {');
  chunks.push(indent(indent(body)));
  chunks.push('    } catch (e) {');
  chunks.push(
    `      return { ok: false, op: ${JSON.stringify(opName)}, at: new Date().toISOString(), error: { code: 'E_UNEXPECTED', message: String((e && e.message) || e), detail: null } };`
  );
  chunks.push('    }');
  chunks.push('  }');
}

chunks.push('');
chunks.push('  window.__ec = {');
for (const ref of apiRefs) chunks.push('    ' + ref + ',');
chunks.push('  };');
chunks.push('  return window.__ec;');
chunks.push('})();');
chunks.push('');

const out = chunks.join('\n');
new Function(out); // syntax check only
writeFileSync(OUT_FILE, out, 'utf8');

if (existsSync(OLD_OPS)) rmSync(OLD_OPS, { recursive: true, force: true });

const manifest = {
  generatedBy: 'tools/build.mjs',
  file: 'ecomplan.js',
  bytes: Buffer.byteLength(out, 'utf8'),
  sha256: createHash('sha256').update(out).digest('hex'),
  api: API.map(([, m]) => m),
};
mkdirSync(OUT, { recursive: true });
writeFileSync(join(OUT, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf8');

console.log(`built runtime/ecomplan.js (${manifest.bytes} bytes, sha256 ${manifest.sha256.slice(0, 12)}…)`);
console.log('api: ' + manifest.api.join(', '));

function indent(text) {
  return text.split(/\r?\n/).map((line) => (line.length ? '  ' + line : '')).join('\n');
}
