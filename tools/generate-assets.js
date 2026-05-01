#!/usr/bin/env node
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { spawnSync } = require('child_process');
const { generateCatalogAssets } = require('./catalog-assets');

const root = path.resolve(__dirname, '..');
const assetDir = path.join(root, 'src', 'assets');
const bg = '#06172f';
const headerTop = [8, 39, 74];
const headerBottom = [7, 31, 61];
const headerRule = [18, 63, 102];
const body = [6, 23, 47];
const headerHeight = 72;
const shadowHeight = 10;
const logo = require(path.join(root, 'src', 'logo-layout.js'));

function crc32(buf) {
    let crc = 0xffffffff;
    for (const byte of buf) {
        crc ^= byte;
        for (let i = 0; i < 8; i++) {
            crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
        }
    }
    return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
    const name = Buffer.from(type);
    const out = Buffer.alloc(12 + data.length);
    out.writeUInt32BE(data.length, 0);
    name.copy(out, 4);
    data.copy(out, 8);
    out.writeUInt32BE(crc32(Buffer.concat([name, data])), 8 + data.length);
    return out;
}

function png(width, height, pixels) {
    const header = Buffer.alloc(13);
    header.writeUInt32BE(width, 0);
    header.writeUInt32BE(height, 4);
    header[8] = 8;
    header[9] = 6;

    const raw = Buffer.alloc((width * 4 + 1) * height);
    for (let y = 0; y < height; y++) {
        const rowStart = y * (width * 4 + 1);
        raw[rowStart] = 0;
        pixels.copy(raw, rowStart + 1, y * width * 4, (y + 1) * width * 4);
    }

    return Buffer.concat([
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
        chunk('IHDR', header),
        chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
        chunk('IEND', Buffer.alloc(0)),
    ]);
}

function mix(a, b, t) {
    return a + (b - a) * t;
}

function smooth(t) {
    return t * t * (3 - 2 * t);
}

function paletteAt(t) {
    const stops = [
        [255, 80, 124],
        [255, 143, 74],
        [255, 220, 92],
        [89, 226, 177],
        [69, 207, 255],
        [116, 124, 255],
        [220, 95, 244],
        [255, 80, 124],
    ];
    const wrapped = ((t % 1) + 1) % 1;
    const scaled = wrapped * (stops.length - 1);
    const index = Math.floor(scaled);
    const local = smooth(scaled - index);
    const a = stops[index];
    const b = stops[index + 1] ?? stops[0];

    return a.map((value, channel) => Math.round(mix(value, b[channel], local)));
}

function makeRainbow() {
    const flowPeriod = 360;
    const width = flowPeriod * 4;
    const height = 360;
    const pixels = Buffer.alloc(width * height * 4);

    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            const u = x / flowPeriod;
            const v = y / height;
            const cloth = 0.13 * Math.sin(Math.PI * 2 * (u + v * 1.22));
            const ripple = 0.064 * Math.sin(Math.PI * 2 * (u * -2 + v * 3.4));
            const liquid = 0.036 * Math.sin(Math.PI * 2 * (u * 3 + v * 6.2));
            const foldA = Math.sin(Math.PI * 2 * (u * 3 + v * 1.35));
            const foldB = Math.sin(Math.PI * 2 * (u * -2 + v * 4.15));
            const thread = Math.sin(Math.PI * 2 * (u * 18 + v * 2.4));
            const shade = 0.9 + foldA * 0.16 + foldB * 0.085 + thread * 0.022;
            const highlight = Math.max(0, foldA) * 28;
            const [r, g, b] = paletteAt(u + cloth + ripple + liquid);
            const i = (y * width + x) * 4;

            pixels[i] = Math.max(0, Math.min(255, Math.round(r * shade + highlight)));
            pixels[i + 1] = Math.max(0, Math.min(255, Math.round(g * shade + highlight)));
            pixels[i + 2] = Math.max(0, Math.min(255, Math.round(b * shade + highlight)));
            pixels[i + 3] = 255;
        }
    }

    fs.writeFileSync(path.join(assetDir, 'rainbow.png'), png(width, height, pixels));
}

function makeBackgroundPlate() {
    const width = 1280;
    const height = 720;
    const pixels = Buffer.alloc(width * height * 4);

    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            const i = (y * width + x) * 4;
            let r = body[0];
            let g = body[1];
            let b = body[2];

            if (y < headerHeight) {
                const t = y / Math.max(1, headerHeight - 1);
                r = Math.round(mix(headerTop[0], headerBottom[0], t));
                g = Math.round(mix(headerTop[1], headerBottom[1], t));
                b = Math.round(mix(headerTop[2], headerBottom[2], t));

                if (y === headerHeight - 1) {
                    r = headerRule[0];
                    g = headerRule[1];
                    b = headerRule[2];
                }
            } else if (y < headerHeight + shadowHeight) {
                const t = (y - headerHeight) / shadowHeight;
                const shade = 0.72 + smooth(t) * 0.28;
                r = Math.round(body[0] * shade);
                g = Math.round(body[1] * shade);
                b = Math.round(body[2] * shade);
            }

            pixels[i] = Math.max(0, Math.min(255, r));
            pixels[i + 1] = Math.max(0, Math.min(255, g));
            pixels[i + 2] = Math.max(0, Math.min(255, b));
            pixels[i + 3] = 255;
        }
    }

    fs.writeFileSync(path.join(assetDir, 'background-plate.png'), png(width, height, pixels));
}

function makeCheeseMask() {
    const fontPath = path.join(assetDir, 'fonts', 'fugaz-one.ttf');
    const maskPath = path.join(assetDir, 'tv-plus-mask.png');
    const pngPath = path.join(assetDir, 'tv-plus-cheese.png');
    const platePath = path.join(assetDir, 'background-plate.png');
    const textX = logo.x + (logo.tv.x - logo.x) * logo.scale;
    const textY = logo.y + (logo.tv.y - logo.y) * logo.scale;
    const textDraw = `text ${textX},${textY} '${logo.tv.text}'`;
    const pointSize = `${logo.tv.fontSize * logo.scale}`;
    const kerning = `${logo.tv.kerning * logo.scale}`;
    const strokeWidth = `${logo.tv.strokeWidth * logo.scale}`;
    console.log(`logo: x=${logo.x} y=${logo.y} scale=${logo.scale}`);
    console.log(`tv mask: ${textDraw} size=${pointSize} kerning=${kerning}`);

    const mask = spawnSync('magick', [
        '-size', '1280x720', 'xc:white',
        '-font', fontPath,
        '-pointsize', pointSize,
        '-kerning', kerning,
        '-fill', 'black',
        '-draw', textDraw,
        maskPath,
    ], { stdio: 'pipe', encoding: 'utf8' });

    if (mask.status !== 0) {
        const reason = mask.stderr || mask.error?.message || 'unknown mask error';
        throw new Error(`failed to render tv-plus mask with magick: ${reason}`);
    }

    const overlay = spawnSync('magick', [
        platePath,
        maskPath,
        '-alpha', 'off',
        '-compose', 'CopyOpacity',
        '-composite',
        '-font', fontPath,
        '-pointsize', pointSize,
        '-kerning', kerning,
        '-fill', 'none',
        '-stroke', '#ffffff',
        '-strokewidth', strokeWidth,
        '-draw', textDraw,
        pngPath,
    ], { stdio: 'pipe', encoding: 'utf8' });

    if (overlay.status !== 0) {
        const reason = overlay.stderr || overlay.error?.message || 'unknown overlay error';
        throw new Error(`failed to render tv-plus-cheese.png with magick: ${reason}`);
    }

    fs.rmSync(maskPath, { force: true });
}

fs.mkdirSync(assetDir, { recursive: true });
makeRainbow();
makeBackgroundPlate();
makeCheeseMask();
generateCatalogAssets(root);
console.log(`generated assets in ${path.relative(process.cwd(), assetDir)}`);
