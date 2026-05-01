// palette and asset paths live up here
const BG = 0x06172fff;
const WHITE = 0xffffffff;
const TEXT_SOFT = 0xb8c7ddff;
const CARD_TEXT = 0xf8fbffff;
const PANEL = 0x07162eff;
const PANEL_SOFT = 0x102541ff;
const BORDER = 0x5f86b966;
const ACTIVE = 0xffffffff;

const assets = {
  rainbow: "assets/rainbow.png",
  cheese: "assets/tv-plus-cheese.png",
  burger: "assets/ui/burger.png",
  burgerActive: "assets/ui/burger-active.png",
  menuItem: "assets/ui/menu-item.png",
  menuItemActive: "assets/ui/menu-item-active.png",
  cardShadow: "assets/ui/card-shadow.png",
};

// tiny app state. no framework state machine, just enough focus info for tv controls
const state = {
  startedAt: Date.now(),
  focus: "menuButton",
  row: 0,
  col: 0,
  menuIndex: 0,
  menuOpen: false,
  scrollY: 0,
  targetScrollY: 0,
  loadedCatalogAssets: false,
  lastInputAt: 0,
};

// menu entries, show wont do nothing for now though
const menuItems = [
  { label: "Home", action: "home" },
  { label: "Shows", action: "shows" },
  { label: "Engine", action: "https://github.com/gly-engine/gly-engine" },
];

// i keep the current font around myself here
const fontState = {
  size: 16,
  family: "Noto Sans",
};

const textMeasure = {
  context: null,
};

// thin wrappers over gly calls. mostly here so backend quirks do not leak everywhere
function color(std, value) {
  std.draw.color(value);
}

function rect(std, mode, x, y, w, h) {
  std.draw.rect(mode, x, y, w, h);
}

function roundRect(std, mode, x, y, w, h, r) {
  // gly has rect2 on the targets i checked, but keeping the fallback feels safer
  if (std.draw?.rect2) std.draw.rect2(mode, x, y, w, h, r);
  else rect(std, mode, x, y, w, h);
}

function setFont(std, size, family = "Noto Sans") {
  fontState.size = size;
  fontState.family = family;
  if (std.text?.font_name) std.text.font_name(family);
  if (std.text?.font_size) std.text.font_size(size);
  if (std.draw?.font) std.draw.font(family, size);
}

function print(std, x, y, text) {
  if (std.text?.print) return std.text.print(x, y, text);
  if (std.draw?.text) return std.draw.text(x, y, text);
  return undefined;
}

function estimatedTextWidth(text) {
  const familyFactor = fontState.family === "GlyDisplay" ? 0.55 : 0.53;
  const wideChars = String(text).match(/[MW@#%&ÁÀÂÃÉÊÓÔÕÚÇ]/g)?.length || 0;
  const narrowChars = String(text).match(/[ilI.,:;!| ]/g)?.length || 0;
  const base = String(text).length * fontState.size * familyFactor;
  return (
    base +
    wideChars * fontState.size * 0.16 -
    narrowChars * fontState.size * 0.18
  );
}

function browserTextWidth(text) {
  if (typeof document === "undefined") return null;
  textMeasure.context ||= document.createElement("canvas").getContext("2d");
  if (!textMeasure.context) return null;

  textMeasure.context.font = `${fontState.size}px "${fontState.family}"`;
  const width = textMeasure.context.measureText(String(text)).width;
  return Number.isFinite(width) && width > 0 ? width : null;
}

function textWidth(std, text) {
  const estimated = estimatedTextWidth(text);

  // the browser canvas is the closest thing to truth on html5, so use it when we can
  const browserWidth = browserTextWidth(text);
  if (browserWidth) return browserWidth;

  if (!std.text?.mensure) return estimated;

  const measured = std.text.mensure(text);
  const width = Array.isArray(measured) ? measured[0] : measured;

  // some html5 builds return bogus widths here, so only trust sane values
  if (!Number.isFinite(width) || width < estimated * 0.45) return estimated;
  return width;
}

function printCentered(std, x, y, text) {
  const width = textWidth(std, text);
  return print(std, x - width / 2, y, text);
}

function image(std, src, x, y) {
  if (std.image?.draw) return std.image.draw(src, x, y);
  if (std.draw?.image) return std.draw.image(src, x, y);
  return undefined;
}

// timing and math helpers. keeping these boring makes animation code less annoying
function seconds(std, game) {
  const milis = std?.milis ?? game?.milis ?? game?.millis;
  return (milis ?? Date.now() - state.startedAt) / 1000;
}

function now(std) {
  return std?.milis ?? Date.now() - state.startedAt;
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function catalog() {
  return window.MovieCatalog?.sections || [];
}

function cardSize() {
  const source = window.MovieCatalog?.card || { width: 220, height: 310 };
  return { w: source.width, h: source.height, gap: 18 };
}

// layout helpers. these are the bits that decide if the tv grid feels centered or cursed
function rowLayout(width, items) {
  const size = cardSize();
  const total =
    items.length * size.w + Math.max(0, items.length - 1) * size.gap;

  // center the whole row and not the title. i believe the eye catches this immediately on tv
  const startX = Math.max(48, (width - total) / 2);
  return { ...size, startX, total };
}

// logo rendering, gly draws gly live, tv+ is the animated png mask trick
function drawRainbowHole(std, game, yOffset = 0) {
  // old-school mask trick: the rainbow moves behind the cheese png, tv+ is the hole
  const t = seconds(std, game);
  const flowPeriod = 360;
  const drift = (t * 62) % flowPeriod;
  const swirlX = Math.sin(t * 0.62) * 24 + Math.sin(t * 0.23) * 14;
  const swirlY = Math.sin(t * 0.78) * 18 + Math.cos(t * 0.35) * 8;
  const x = -250 - drift + swirlX;
  const y = -42 + swirlY + yOffset;

  image(std, assets.rainbow, x, y);
  image(std, assets.cheese, 0, yOffset);
}

function drawLogo(std, game, yOffset = 0) {
  drawRainbowHole(std, game, yOffset);

  const logo = window.LogoLayout;
  setFont(std, logo.gly.fontSize * logo.scale, "GlyDisplay");
  color(std, WHITE);
  print(std, logo.x, logo.y + yOffset, logo.gly.text);
}

// assets that are generated from markdown and svg need to be warm before focus moves around
function loadCatalogImages(std) {
  if (state.loadedCatalogAssets) return;
  const sections = catalog();
  if (!sections.length) return;

  // preloading both layers avoids that first-focus blink when gly asks for the active png
  sections
    .flatMap((section) => section.items || [])
    .forEach((item) => {
      std.image?.load?.(item.asset);
      std.image?.load?.(item.activeAsset);
    });

  state.loadedCatalogAssets = true;
}

// home screen drawing. the page is basically one vertical surface sliding behind the header
function drawHero(std, width, yOffset = 0) {
  setFont(std, clamp(width * 0.031, 32, 41), "GlyDisplay");
  color(std, WHITE);
  printCentered(
    std,
    width / 2,
    104 + yOffset,
    "Filmes e séries, dos clássicos aos lançamentos",
  );

  setFont(std, clamp(width * 0.014, 15, 18));
  color(std, TEXT_SOFT);
  printCentered(
    std,
    width / 2,
    152 + yOffset,
    "Aproveite uma experiência rápida, elegante e feita pra brilhar na sua TV com a Gly TV+.",
  );
}

function drawCarousel(std, game, section, rowIndex, y) {
  const width = game?.width ?? std.app?.width ?? 1280;
  const items = section.items || [];
  const selected = state.row === rowIndex && state.focus === "content";
  const layout = rowLayout(width, items);

  setFont(std, clamp(width * 0.032, 31, 42), "GlyDisplay");
  color(std, WHITE);
  printCentered(std, width / 2, y, section.title);

  items.forEach((item, index) => {
    const active = selected && state.col === index;
    const x = layout.startX + index * (layout.w + layout.gap);
    const cardY = y + 70;
    const drawY = cardY - (active ? 5 : 0);

    if (active) {
      // shadow is a png now so the blur respects the rounded card shape
      image(std, assets.cardShadow, x - 8, drawY + 6);
    }

    // draw the base card first, then the focus ring as a separate transparent layer
    image(std, item.asset, x, drawY);
    if (active) image(std, item.activeAsset, x, drawY);
  });
}

function drawHome(std, game) {
  const width = game?.width ?? std.app?.width ?? 1280;
  const sections = catalog();
  const pageOffset = -state.scrollY;

  // everything scrolls together. its a page sliding under the viewport
  drawHero(std, width, pageOffset);

  if (!sections.length) {
    setFont(std, 22);
    color(std, TEXT_SOFT);
    printCentered(std, width / 2, 260, "Carregando catálogo...");
    return;
  }

  const firstY = 220 - state.scrollY;
  const stride = 430;
  sections.forEach((section, index) =>
    drawCarousel(std, game, section, index, firstY + index * stride),
  );
}

// navigation chrome
function drawBurger(std, width) {
  const x = width - 56;
  const y = 18;
  const active = state.focus === "menuButton" && !state.menuOpen;

  // png chrome should keeps the rounded corners consistent even when a backend gets rect2 weird
  image(std, active ? assets.burgerActive : assets.burger, x, y);
}

function drawSideMenu(std, game) {
  if (!state.menuOpen) return;

  const width = game?.width ?? std.app?.width ?? 1280;
  const height = game?.height ?? std.app?.height ?? 720;
  const panelW = 360;
  const x = width - panelW;

  color(std, PANEL);
  rect(std, 0, x, 0, panelW, height);
  color(std, BORDER);
  rect(std, 0, x, 0, 1, height);

  setFont(std, 30, "GlyDisplay");
  color(std, WHITE);
  print(std, x + 24, 24, "Menu");

  setFont(std, 18);
  menuItems.forEach((item, index) => {
    const y = 88 + index * 62;
    const active = state.focus === "menu" && state.menuIndex === index;

    // same idea as the burger, so static chrome as png, text still live in gly
    image(std, active ? assets.menuItemActive : assets.menuItem, x + 24, y);
    color(std, CARD_TEXT);
    print(std, x + 42, y + 15, item.label);
  });
}

// actions and focus movement. this is the simple remote-control brain of the page
function activateMenuItem() {
  const item = menuItems[state.menuIndex];
  if (!item) return;

  if (item.action?.startsWith?.("http")) {
    window.location.href = item.action;
  } else {
    state.menuOpen = false;
    state.focus = "menuButton";
  }
}

function revealFocusedRow() {
  state.targetScrollY = state.row <= 0 ? 0 : 315;
}

function moveContent(dx, dy) {
  const sections = catalog();
  if (!sections.length) return;

  if (dx) {
    const items = sections[state.row]?.items || [];
    state.col = clamp(state.col + dx, 0, Math.max(0, items.length - 1));
  }

  if (dy) {
    state.row = clamp(state.row + dy, 0, Math.max(0, sections.length - 1));
    const items = sections[state.row]?.items || [];
    state.col = clamp(state.col, 0, Math.max(0, items.length - 1));
    revealFocusedRow();
  }
}

function shouldHandleInput(std) {
  const t = now(std);
  if (t - state.lastInputAt < 145) return false;
  state.lastInputAt = t;
  return true;
}

function loop(std) {
  const key = std.key?.press;
  if (!key) return;
  if (
    !(key.left || key.right || key.up || key.down || key.a || key.b || key.menu)
  )
    return;
  if (!shouldHandleInput(std)) return;

  if (state.menuOpen) {
    if (key.b || key.left || key.menu) {
      state.menuOpen = false;
      state.focus = "menuButton";
    } else if (key.down) {
      state.focus = "menu";
      state.menuIndex = clamp(state.menuIndex + 1, 0, menuItems.length - 1);
    } else if (key.up) {
      state.focus = "menu";
      state.menuIndex = clamp(state.menuIndex - 1, 0, menuItems.length - 1);
    } else if (key.a || key.right) {
      activateMenuItem();
    }
    return;
  }

  if (state.focus === "menuButton") {
    if (key.a || key.menu || key.right) {
      state.menuOpen = true;
      state.focus = "menu";
      state.menuIndex = 0;
    } else if (key.down) {
      state.focus = "content";
      revealFocusedRow();
    }
    return;
  }

  if (state.focus === "content") {
    if (key.left) moveContent(-1, 0);
    else if (key.right) moveContent(1, 0);
    else if (key.down) moveContent(0, 1);
    else if (key.up) {
      if (state.row === 0) state.focus = "menuButton";
      else moveContent(0, -1);
    } else if (key.menu || key.b) {
      state.focus = "menuButton";
    }
  }
}

// gly callbacks, i tried to keep them small so the weird stuff stays in helpers above
function init(std) {
  Object.values(assets).forEach((src) => std.image?.load?.(src));
  loadCatalogImages(std);
}

function draw(std, game) {
  const width = game?.width ?? std.app?.width ?? 1280;

  loadCatalogImages(std);
  state.scrollY += (state.targetScrollY - state.scrollY) * 0.18;
  const pageOffset = -state.scrollY;
  std.draw.clear(BG);
  drawLogo(std, game, pageOffset);
  drawHome(std, game);
  drawBurger(std, width);
  drawSideMenu(std, game);
}

function exit() {}

window.Game = {
  meta: {
    title: "Gly TV+",
    author: "guily",
    description: "portfolio prototype with a moving rainbow text mask",
    version: "0.1.0",
  },
  assets: [
    "assets/rainbow.png:assets/rainbow.png",
    "assets/tv-plus-cheese.png:assets/tv-plus-cheese.png",
  ],
  callbacks: { init, loop, draw, exit },
};
