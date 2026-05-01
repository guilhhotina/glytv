const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const card = {
    width: 220,
    height: 310,
    radius: 18,
};

const ui = {
    burger: { width: 44, height: 36 },
    menuItem: { width: 312, height: 50 },
    cardShadow: { width: 236, height: 326 },
};

const fallbackPoster = 'linear-gradient(135deg, #4361ee, #240046)';

function parseMovieCatalog(markdown) {
    const sections = [];
    let current = null;

    markdown.split(/\r?\n/).forEach(rawLine => {
        const line = rawLine.trim();
        if (!line || line.startsWith('# ')) return;

        const sectionMatch = line.match(/^##\s+(.+)$/);
        if (sectionMatch) {
            current = { title: sectionMatch[1].trim(), items: [] };
            sections.push(current);
            return;
        }

        if (!current || !line.startsWith('- ')) return;

        const [title, meta, description, poster] = line
            .slice(2)
            .split('|')
            .map(part => part.trim());

        if (!title || !meta) return;
        current.items.push({
            title,
            meta,
            description: description || '',
            poster: poster || fallbackPoster,
        });
    });

    return sections.filter(section => section.items.length > 0);
}

function slugify(value) {
    return value
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || 'item';
}

function xml(value) {
    return String(value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

function colorsFromPoster(poster) {
    const colors = [...String(poster).matchAll(/#[0-9a-f]{3,6}/gi)].map(match => match[0]);
    return [colors[0] || '#4361ee', colors[1] || '#240046'];
}

function wrapTitle(title) {
    const words = title.split(/\s+/);
    const lines = [];
    let line = '';
    const max = title.length > 18 ? 15 : 19;

    for (const word of words) {
        const next = line ? `${line} ${word}` : word;
        if (next.length > max && line) {
            lines.push(line);
            line = word;
        } else {
            line = next;
        }
    }

    if (line) lines.push(line);
    return lines.slice(0, 2);
}

function textBlock(title, meta) {
    const lines = wrapTitle(title);
    const titleY = lines.length > 1 ? 250 : 262;
    const metaY = lines.length > 1 ? 287 : 286;
    const titleLines = lines.map((line, index) => (
        `<tspan x="16" dy="${index === 0 ? 0 : 22}">${xml(line)}</tspan>`
    )).join('');

    return `
        <text x="16" y="${titleY}" fill="#f8fbff" font-family="DejaVu Sans, Arial, sans-serif" font-size="18" font-weight="700">${titleLines}</text>
        <text x="16" y="${metaY}" fill="#d8deec" opacity="0.88" font-family="DejaVu Sans, Arial, sans-serif" font-size="13" font-weight="700">${xml(meta)}</text>
    `;
}

function cardSvg(item, active) {
    if (active) {
        // active cards are only the focus ring now. this keeps focus from flickering the poster
        return `
<svg xmlns="http://www.w3.org/2000/svg" width="${card.width}" height="${card.height}" viewBox="0 0 ${card.width} ${card.height}">
    <rect x="3" y="3" width="${card.width - 6}" height="${card.height - 6}" rx="${card.radius}" fill="none" stroke="#ffffff" stroke-opacity="0.96" stroke-width="3"/>
    <rect x="7" y="7" width="${card.width - 14}" height="${card.height - 14}" rx="${card.radius - 3}" fill="none" stroke="#ffffff" stroke-opacity="0.26" stroke-width="1"/>
</svg>
`.trim();
    }

    const [a, b] = colorsFromPoster(item.poster);
    const border = '#8ecaff';
    const borderOpacity = '0.38';
    const borderWidth = 1;
    const inset = 1;
    const sizeW = card.width - inset * 2;
    const sizeH = card.height - inset * 2;

    return `
<svg xmlns="http://www.w3.org/2000/svg" width="${card.width}" height="${card.height}" viewBox="0 0 ${card.width} ${card.height}">
    <defs>
        <linearGradient id="poster" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stop-color="${a}"/>
            <stop offset="1" stop-color="${b}"/>
        </linearGradient>
        <radialGradient id="shine" cx="28%" cy="14%" r="42%">
            <stop offset="0" stop-color="#ffffff" stop-opacity="0.28"/>
            <stop offset="1" stop-color="#ffffff" stop-opacity="0"/>
        </radialGradient>
        <linearGradient id="bottom" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stop-color="#000000" stop-opacity="0"/>
            <stop offset="0.58" stop-color="#000000" stop-opacity="0.18"/>
            <stop offset="1" stop-color="#000000" stop-opacity="0.72"/>
        </linearGradient>
        <clipPath id="clip"><rect x="${inset}" y="${inset}" width="${sizeW}" height="${sizeH}" rx="${card.radius}"/></clipPath>
    </defs>
    <g clip-path="url(#clip)">
        <rect x="${inset}" y="${inset}" width="${sizeW}" height="${sizeH}" fill="url(#poster)"/>
        <rect x="${inset}" y="${inset}" width="${sizeW}" height="${sizeH}" fill="url(#shine)"/>
        <rect x="${inset + 28}" y="${inset + 24}" width="92" height="88" fill="#ffffff" opacity="0.11"/>
        <rect x="${inset}" y="${inset}" width="${sizeW}" height="${sizeH}" fill="url(#bottom)"/>
    </g>
    <rect x="${inset}" y="${inset}" width="${sizeW}" height="${sizeH}" rx="${card.radius}" fill="none" stroke="${border}" stroke-opacity="${borderOpacity}" stroke-width="${borderWidth}"/>
    ${textBlock(item.title, item.meta)}
</svg>
`.trim();
}

function renderSvg(svg, outPath) {
    const tmp = `${outPath}.svg`;
    fs.writeFileSync(tmp, svg);

    // force png32 so rounded corners stay transparent instead of becoming sad white boxes
    const rendered = spawnSync('magick', ['-background', 'none', tmp, `png32:${outPath}`], {
        stdio: 'pipe',
        encoding: 'utf8',
    });

    fs.rmSync(tmp, { force: true });

    if (rendered.status !== 0) {
        const reason = rendered.stderr || rendered.error?.message || 'unknown render error';
        throw new Error(`failed to render ${path.basename(outPath)}: ${reason}`);
    }
}

function chromeSvg(kind, active = false) {
    if (kind === 'burger') {
        const { width, height } = ui.burger;
        const fill = active ? '#1a3f69' : '#05142a';
        const fillOpacity = active ? '1' : '0.55';
        const stroke = active ? '#ffffff' : '#a1caff';
        const strokeOpacity = active ? '1' : '0.42';

        // tiny ui bits as pngs are boring, but they make gly backends agree visually
        return `
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
    <rect x="0.75" y="0.75" width="${width - 1.5}" height="${height - 1.5}" rx="12" fill="${fill}" fill-opacity="${fillOpacity}" stroke="${stroke}" stroke-opacity="${strokeOpacity}" stroke-width="1.5"/>
    <rect x="13" y="10" width="18" height="2.2" rx="1.1" fill="#ecf6ff"/>
    <rect x="13" y="17" width="18" height="2.2" rx="1.1" fill="#ecf6ff"/>
    <rect x="13" y="24" width="18" height="2.2" rx="1.1" fill="#ecf6ff"/>
</svg>
`.trim();
    }

    if (kind === 'menu-item') {
        const { width, height } = ui.menuItem;
        const fill = active ? '#24486f' : '#102541';
        const stroke = active ? '#ffffff' : '#5f86b9';
        const strokeOpacity = active ? '0.86' : '0.42';

        // menu options use the same trick so the panel does not depend on rect2 being perfect
        return `
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
    <rect x="0.75" y="0.75" width="${width - 1.5}" height="${height - 1.5}" rx="14" fill="${fill}" fill-opacity="0.92" stroke="${stroke}" stroke-opacity="${strokeOpacity}" stroke-width="1.5"/>
</svg>
`.trim();
    }

    const { width, height } = ui.cardShadow;
    // gly can draw a rect shadow-ish, but a blurred rounded png just looks less cursed
    return `
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
    <defs>
        <filter id="blur" x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="7"/>
        </filter>
    </defs>
    <rect x="12" y="18" width="212" height="300" rx="22" fill="#000000" fill-opacity="0.38" filter="url(#blur)"/>
</svg>
`.trim();
}

function generateChromeAssets(root) {
    const outDir = path.join(root, 'src', 'assets', 'ui');
    fs.mkdirSync(outDir, { recursive: true });

    [
        ['burger.png', chromeSvg('burger', false)],
        ['burger-active.png', chromeSvg('burger', true)],
        ['menu-item.png', chromeSvg('menu-item', false)],
        ['menu-item-active.png', chromeSvg('menu-item', true)],
        ['card-shadow.png', chromeSvg('card-shadow')],
    ].forEach(([name, svg]) => renderSvg(svg, path.join(outDir, name)));

    fs.writeFileSync(path.join(outDir, 'manifest.json'), `${JSON.stringify({
        burger: {
            normal: 'assets/ui/burger.png',
            active: 'assets/ui/burger-active.png',
            ...ui.burger,
        },
        menuItem: {
            normal: 'assets/ui/menu-item.png',
            active: 'assets/ui/menu-item-active.png',
            ...ui.menuItem,
        },
        cardShadow: {
            asset: 'assets/ui/card-shadow.png',
            ...ui.cardShadow,
        },
    }, null, 2)}\n`);
}

function generateCatalogAssets(root) {
    const contentPath = path.join(root, 'src', 'content', 'movies.md');
    const outDir = path.join(root, 'src', 'assets', 'catalog');
    fs.mkdirSync(outDir, { recursive: true });

    const sections = parseMovieCatalog(fs.readFileSync(contentPath, 'utf8'));
    const manifest = {
        generatedAt: new Date().toISOString(),
        card,
        sections: sections.map(section => ({
            title: section.title,
            items: section.items.map((item, index) => {
                const base = `${slugify(section.title)}-${String(index + 1).padStart(2, '0')}-${slugify(item.title)}`;
                const asset = `assets/catalog/${base}.png`;
                const activeAsset = `assets/catalog/${base}-active.png`;
                const png = path.join(outDir, `${base}.png`);
                const activePng = path.join(outDir, `${base}-active.png`);

                renderSvg(cardSvg(item, false), png);
                renderSvg(cardSvg(item, true), activePng);

                return { ...item, asset, activeAsset };
            }),
        })),
    };

    fs.writeFileSync(path.join(outDir, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
    generateChromeAssets(root);
    return manifest;
}

module.exports = { generateCatalogAssets, parseMovieCatalog };

if (require.main === module) {
    const root = path.resolve(__dirname, '..');
    const manifest = generateCatalogAssets(root);
    console.log(`generated ${manifest.sections.reduce((sum, section) => sum + section.items.length, 0)} catalog cards`);
}
