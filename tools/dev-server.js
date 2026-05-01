#!/usr/bin/env node
const fs = require('fs');
const http = require('http');
const path = require('path');
const { spawn } = require('child_process');

const root = path.resolve(__dirname, '..');
const srcDir = path.join(root, 'src');
const toolsDir = path.join(root, 'tools');
const port = Number(process.argv[2] || process.env.PORT || 8080);
const clients = new Set();
let assetVersion = Date.now();
const watched = new Set();
const types = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.png': 'image/png',
    '.svg': 'image/svg+xml; charset=utf-8',
    '.ttf': 'font/ttf',
    '.txt': 'text/plain; charset=utf-8',
    '.md': 'text/markdown; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
};

function log(message) {
    console.log(`[dev] ${message}`);
}

function send(res, status, body, type = 'text/plain; charset=utf-8') {
    res.writeHead(status, {
        'content-type': type,
        'cache-control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
        pragma: 'no-cache',
        expires: '0',
    });
    res.end(body);
}

function safePath(urlPath) {
    const decoded = decodeURIComponent(urlPath.split('?')[0]);
    const clean = decoded === '/' ? '/index.html' : decoded;
    const full = path.resolve(srcDir, `.${clean}`);
    return full.startsWith(srcDir) ? full : null;
}

function liveReloadSnippet() {
    return `<script>(() => {
        let alive = true;
        const connect = () => {
            if (!alive) return;
            const events = new EventSource('/__reload');
            events.onmessage = event => {
                if (event.data === 'reload') location.replace(location.href.split('#')[0]);
            };
            events.onerror = () => {
                events.close();
                setTimeout(connect, 500);
            };
        };
        window.addEventListener('beforeunload', () => { alive = false; });
        connect();
    })();</script>`;
}

function serve(req, res) {
    if (req.url === '/__reload') {
        res.writeHead(200, {
            'content-type': 'text/event-stream',
            'cache-control': 'no-store',
            connection: 'keep-alive',
            'x-accel-buffering': 'no',
        });
        res.write('retry: 500\n');
        res.write(': connected\n\n');
        clients.add(res);
        req.on('close', () => clients.delete(res));
        return;
    }

    const file = safePath(req.url || '/');
    if (!file) return send(res, 403, 'forbidden');

    fs.readFile(file, (err, data) => {
        if (err) return send(res, 404, 'not found');

        const ext = path.extname(file);
        if (ext === '.html') {
            const boot = `<script>window.GlyAssetVersion = ${JSON.stringify(String(assetVersion))};</script>`;
            const html = data.toString('utf8')
                .replace('<script src="logo-layout.js"></script>', `${boot}
    <script src="logo-layout.js?v=${assetVersion}"></script>`)
                .replace('<script src="game.js"></script>', `<script src="game.js?v=${assetVersion}"></script>`)
                .replace('</body>', `${liveReloadSnippet()}</body>`);
            return send(res, 200, html, types[ext]);
        }

        send(res, 200, data, types[ext] || 'application/octet-stream');
    });
}

function broadcast(reason) {
    log(`reload: ${reason || 'file changed'} (${clients.size} browser${clients.size === 1 ? '' : 's'})`);
    for (const client of [...clients]) {
        try {
            client.write('data: reload\n\n');
        } catch {
            clients.delete(client);
        }
    }
}

function heartbeat() {
    for (const client of [...clients]) {
        try {
            client.write(': ping\n\n');
        } catch {
            clients.delete(client);
        }
    }
}

function runAssets() {
    return new Promise(resolve => {
        const child = spawn(process.execPath, [path.join(toolsDir, 'generate-assets.js')], {
            cwd: root,
            stdio: 'inherit',
        });
        child.on('close', code => resolve(code));
    });
}

let timer;
let busy = false;
let pending = false;
let pendingFile = null;
let generatedQuietUntil = 0;

function isGeneratedAsset(file) {
    if (!file) return false;
    return [
        path.join(srcDir, 'assets', 'rainbow.png'),
        path.join(srcDir, 'assets', 'tv-plus-cheese.png'),
    ].includes(path.resolve(file))
        || path.resolve(file).startsWith(path.join(srcDir, 'assets', 'catalog'))
        || path.resolve(file).startsWith(path.join(srcDir, 'assets', 'ui'));
}

function schedule(file) {
    if (!file) return;
    const base = path.basename(file);
    if (base === 'tv-plus-mask.png') return;
    if (Date.now() < generatedQuietUntil && isGeneratedAsset(file)) return;

    pendingFile = file || pendingFile;
    clearTimeout(timer);
    timer = setTimeout(async () => {
        if (busy) {
            pending = true;
            return;
        }

        busy = true;
        const changedFile = pendingFile;
        pendingFile = null;
        const changedBase = changedFile && path.basename(changedFile);
        const shouldRegenerate = changedBase === 'generate-assets.js'
            || changedBase === 'catalog-assets.js'
            || changedBase === 'movies.md'
            || changedBase.startsWith('logo-layout.js');

        if (shouldRegenerate) {
            log(`${changedBase} changed, regenerating pngs`);
            const code = await runAssets();
            assetVersion = Date.now();
            generatedQuietUntil = Date.now() + 500;
            if (code !== 0) log(`asset generation failed with code ${code}`);
        }

        broadcast(changedFile ? path.relative(root, changedFile) : undefined);
        busy = false;

        if (pending) {
            pending = false;
            schedule(pendingFile);
        }
    }, 160);
}

function watchDir(dir) {
    const real = path.resolve(dir);
    if (watched.has(real)) return;
    watched.add(real);

    fs.watch(real, (event, name) => {
        const full = name ? path.join(real, name.toString()) : real;

        if (fs.existsSync(full) && fs.statSync(full).isDirectory()) {
            watchDir(full);
            return;
        }

        const base = path.basename(full);
        if (base.startsWith('logo-layout.js') && base !== 'logo-layout.js') {
            schedule(path.join(srcDir, 'logo-layout.js'));
            return;
        }

        schedule(full);
    });

    for (const entry of fs.readdirSync(real, { withFileTypes: true })) {
        if (entry.isDirectory()) watchDir(path.join(real, entry.name));
    }
}


const polledFiles = [
    path.join(toolsDir, 'generate-assets.js'),
    path.join(toolsDir, 'catalog-assets.js'),
    path.join(srcDir, 'logo-layout.js'),
    path.join(srcDir, 'content', 'movies.md'),
];
const polledMtimes = new Map(polledFiles.map(file => [file, fs.statSync(file).mtimeMs]));

function pollWatchedFiles() {
    for (const file of polledFiles) {
        fs.stat(file, (err, stat) => {
            if (err) return;
            if (stat.mtimeMs !== polledMtimes.get(file)) {
                polledMtimes.set(file, stat.mtimeMs);
                log(`${path.basename(file)} changed by polling`);
                schedule(file);
            }
        });
    }
}

function watchTools() {
    fs.watch(toolsDir, (event, name) => {
        if (!name || ['generate-assets.js', 'catalog-assets.js'].includes(name.toString())) {
            schedule(path.join(toolsDir, 'generate-assets.js'));
        }
    });
}

watchDir(srcDir);
watchTools();
setInterval(heartbeat, 15000).unref();
setInterval(pollWatchedFiles, 500).unref();

runAssets().then(code => {
    assetVersion = Date.now();
    if (code !== 0) log(`initial asset generation failed with code ${code}`);

    http.createServer(serve).listen(port, '127.0.0.1', () => {
        log(`server on http://127.0.0.1:${port}`);
        log('watching src/, src/content/movies.md, src/logo-layout.js, and tools/generate-assets.js');
    });
});
