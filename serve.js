/**
 * 全场景单品推演 · 本地 HTTPS 静态服务
 *
 * 用途：用 https://127.0.0.1:端口 打开项目（本地预览），避免 file:// 对 ES modules / fetch / IndexedDB 的限制。
 * 依赖：仅 Node.js。
 *
 * HTTPS：首次启动会自动生成本地自签名证书（certs/localhost.pfx，有效期 5 年），
 *        浏览器首次访问会提示"不安全"，点"高级 → 继续前往"即可；
 *        也可双击「信任本地证书.bat」把证书装进当前用户受信任根，之后不再提示。
 *
 * 用法：
 *   - 双击「启动本地服务.bat」
 *   - 或命令行：node serve.js [端口]
 *
 * 特性：自动避开被占用的端口、禁用缓存（刷新即最新）、只监听本机。
 */
const http = require('node:http');
const https = require('node:https');
const fs = require('node:fs');
const path = require('node:path');
const { exec, execFileSync } = require('node:child_process');

const ROOT = __dirname;
const START_PORT = Number(process.argv[2] || process.env.PORT || 8787);
const FALLBACK_MAX = 10;
const HOST = '127.0.0.1';
const CERT_DIR = path.join(ROOT, 'certs');
const PFX_FILE = path.join(CERT_DIR, 'localhost-v2.pfx');
const CER_FILE = path.join(CERT_DIR, 'localhost-v2.cer');
const PFX_PASSWORD = 'ecomplan-local';

const MIME = {
    '.html': 'text/html; charset=utf-8',
    '.htm': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.mjs': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.gif': 'image/gif',
    '.webp': 'image/webp',
    '.ico': 'image/x-icon',
    '.woff': 'font/woff',
    '.woff2': 'font/woff2',
    '.ttf': 'font/ttf',
    '.otf': 'font/otf',
    '.map': 'application/json; charset=utf-8',
    '.txt': 'text/plain; charset=utf-8',
    '.md': 'text/markdown; charset=utf-8',
    '.yaml': 'text/yaml; charset=utf-8',
    '.yml': 'text/yaml; charset=utf-8',
    '.cer': 'application/x-x509-ca-cert',
};

/* ---------------- 证书 ---------------- */
function ensureCertificate() {
    if (fs.existsSync(PFX_FILE)) return PFX_FILE;

    fs.mkdirSync(CERT_DIR, { recursive: true });
    console.log('  Generating local self-signed certificate (first run)...');

    const ps = [
        "$ErrorActionPreference='Stop'",
        "$cert = New-SelfSignedCertificate -Subject 'CN=localhost' -CertStoreLocation 'Cert:\\CurrentUser\\My' -NotAfter (Get-Date).AddYears(5) -FriendlyName 'EcomPlan Local Dev' -TextExtension @('2.5.29.17={text}DNS=localhost&IPAddress=127.0.0.1&IPAddress=::1')",
        "$pwd = ConvertTo-SecureString -String '" + PFX_PASSWORD + "' -Force -AsPlainText",
        "Export-PfxCertificate -Cert $cert -FilePath '" + PFX_FILE + "' -Password $pwd | Out-Null",
        "Export-Certificate -Cert $cert -FilePath '" + CER_FILE + "' | Out-Null",
        "Write-Output 'CERT_OK'",
    ].join('; ');

    try {
        const output = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { encoding: 'utf8' });
        if (!output.includes('CERT_OK') || !fs.existsSync(PFX_FILE)) throw new Error('证书导出失败');
        fs.writeFileSync(path.join(CERT_DIR, 'README.txt'),
            '本地 HTTPS 自签名证书（仅本机开发用）。\r\n' +
            '浏览器提示不安全属正常，点"高级→继续前往"即可；\r\n' +
            '双击项目根目录的「信任本地证书.bat」可安装到当前用户受信任根，之后不再提示。\r\n' +
            '本目录不要提交到 git。\r\n');
        console.log('  Certificate generated: certs/localhost.pfx');
        return PFX_FILE;
    } catch (error) {
        console.error('  Failed to generate certificate: ' + (error && error.message ? error.message : error));
        console.error('  You can also run "信任本地证书.bat" once, or use PowerShell to create certs/localhost-v2.pfx manually.');
        return null;
    }
}

/* ---------------- 静态服务 ---------------- */
function safePath(urlPath) {
    let pathname = decodeURIComponent((urlPath || '/').split('?')[0].split('#')[0]);
    if (pathname === '/') pathname = '/index.html';
    const file = path.normalize(path.join(ROOT, pathname));
    if (!file.startsWith(ROOT)) return null;
    return file;
}

function send(response, file, buffer) {
    response.writeHead(200, {
        'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream',
        'Cache-Control': 'no-store, no-cache, must-revalidate',
        'Pragma': 'no-cache',
    });
    response.end(buffer);
}

function notFound(response, url) {
    response.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
    response.end('<meta charset="utf-8"><h2>404 Not Found</h2><p>' + String(url || '') + '</p>');
}

function requestHandler(request, response) {
    const file = safePath(request.url);
    if (!file) {
        response.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
        response.end('403 forbidden');
        return;
    }
    fs.readFile(file, (error, buffer) => {
        if (error) {
            if (error.code === 'EISDIR') {
                fs.readFile(path.join(file, 'index.html'), (indexError, indexBuffer) => {
                    if (indexError) { notFound(response, request.url); return; }
                    send(response, path.join(file, 'index.html'), indexBuffer);
                });
                return;
            }
            notFound(response, request.url);
            return;
        }
        send(response, file, buffer);
    });
}

/* ---------------- 启动 ---------------- */
function openBrowser(url) {
    if (process.env.EC_NO_OPEN === '1') return;
    if (process.platform === 'win32') {
        exec('start "" "' + url + '"', (error) => {
            if (error) console.log('  (could not open browser automatically, open the URL manually)');
        });
    }
}

function listen(port, attempt) {
    const pfx = ensureCertificate();
    let server;
    let scheme = 'https';

    if (pfx && fs.existsSync(pfx)) {
        server = https.createServer({
            pfx: fs.readFileSync(pfx),
            passphrase: PFX_PASSWORD,
        }, requestHandler);
    } else {
        // 证书不可用时退回 HTTP（并明确提示）
        scheme = 'http';
        server = http.createServer(requestHandler);
    }

    server.once('error', (error) => {
        if (error.code === 'EADDRINUSE' && attempt < FALLBACK_MAX) {
            console.log('Port ' + port + ' is in use, trying ' + (port + 1) + ' ...');
            listen(port + 1, attempt + 1);
            return;
        }
        console.error('Failed to start:', error.message);
        process.exitCode = 1;
    });

    server.listen(port, HOST, () => {
        const url = scheme + '://' + HOST + ':' + port + '/index.html';
        console.log('');
        console.log('  EcomPlan local server is running (' + scheme.toUpperCase() + ')');
        console.log('  URL      : ' + url);
        console.log('  Workbench: ' + scheme + '://' + HOST + ':' + port + '/page/workbench/workbench.html');
        if (scheme === 'https') {
            console.log('  Note: self-signed certificate. If the browser warns, click "Advanced -> Proceed".');
            console.log('        Run "trust-local-cert.bat" once to install it into your user trusted roots.');
        }
        console.log('  Close this window to stop. Refresh browser after edits.');
        console.log('');
        openBrowser(url);
    });
}

listen(START_PORT, 0);
