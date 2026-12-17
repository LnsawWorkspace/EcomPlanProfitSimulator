#!/usr/bin/env node
// Build self-contained browser_evaluate function files from runtime/src.
// Contract: runtime/ops/<op>.js is a complete expression: pass its text to browser_evaluate's `function`.
import { readdirSync, readFileSync, writeFileSync, mkdirSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SRC = join(ROOT, 'runtime', 'src');
const OUT = join(ROOT, 'runtime', 'ops');

const core = readFileSync(join(SRC, 'core.js'), 'utf8').trimEnd();
const analysis = readFileSync(join(SRC, 'analysis.js'), 'utf8').trimEnd();
const srcDir = join(SRC, 'ops');
const files = readdirSync(srcDir).filter((f) => f.endsWith('.js')).sort();

mkdirSync(OUT, { recursive: true });
const hashes = {};
for (const file of files) {
  const name = file.slice(0, -3);
  let body = readFileSync(join(srcDir, file), 'utf8').trimEnd();
  const m = body.match(/^const OP = '([^']+)';/m);
  if (!m) throw new Error(`missing top-level const OP in ${file}`);
  body = body.replace(/^const OP = '[^']+';\r?\n?/m, '').trimStart();
  const out =
    `// op: ${m[1]} · pass the whole file to browser_evaluate.function\n` +
    `async () => {\n` +
    `  const OP = '${m[1]}';\n` +
    `  try {\n` +
    indent(core) + '\n' +
    indent(analysis) + '\n' +
    indent(body) + '\n' +
    `  } catch (e) {\n` +
    `    return { ok: false, op: OP, at: new Date().toISOString(), error: { code: 'E_UNEXPECTED', message: String((e && e.message) || e), detail: null } };\n` +
    `  }\n` +
    `}\n`;
  // parse check (does not execute)
  new Function('return (' + out + ');');
  writeFileSync(join(OUT, file), out, 'utf8');
  hashes[name] = createHash('sha256').update(out).digest('hex');
  console.log(`built runtime/ops/${file} (${out.length} chars)`);
}

writeFileSync(
  join(OUT, 'manifest.json'),
  JSON.stringify({ kitVersion: '2.1.0', generatedBy: 'tools/build.mjs', ops: hashes }, null, 2) + '\n',
  'utf8'
);

function indent(text) {
  return text.split(/\r?\n/).map((line) => (line.length ? '    ' + line : '')).join('\n');
}
