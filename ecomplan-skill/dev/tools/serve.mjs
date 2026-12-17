#!/usr/bin/env node
// Dev-only static server for live ops tests: lets browser_evaluate fetch the op source via localhost.
import { createServer } from 'node:http';
import { readFile, writeFile } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const PORT = Number(process.env.EC_DEV_PORT || 8765);
const TYPES = { '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.md': 'text/plain; charset=utf-8' };

createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://127.0.0.1:${PORT}`);
    if (req.method === 'POST' && url.pathname === '/__result') {
      let body = '';
      for await (const chunk of req) body += chunk;
      const file = url.searchParams.get('file') === 'write' ? 'live-write-last.json' : 'live-last.json';
      await writeFile(join(ROOT, 'tests', file), body, 'utf8');
      res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' }).end('saved');
      return;
    }
    const rel = decodeURIComponent(url.pathname).replace(/^\/+/, '');
    const target = normalize(join(ROOT, rel));
    if (target !== ROOT && !target.startsWith(ROOT + sep)) {
      res.writeHead(403).end('forbidden');
      return;
    }
    const body = await readFile(target);
    res.writeHead(200, {
      'content-type': TYPES[extname(target)] || 'application/octet-stream',
      'cache-control': 'no-store',
      'access-control-allow-origin': '*',
    });
    res.end(body);
  } catch (e) {
    res.writeHead(404).end(String(e && e.message ? e.message : e));
  }
}).listen(PORT, '127.0.0.1', () => console.log(`ecomplan dev server: http://127.0.0.1:${PORT}/`));
