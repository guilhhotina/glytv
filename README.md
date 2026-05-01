# Gly TV+

javascript/html5 prototype for gly engine using the swiss-cheese text trick.

## files

- `tools/generate-assets.js` generates the bitmap assets
- `src/assets/rainbow.png` is the animated rainbow strip
- `src/assets/tv-plus-cheese.png` is the dark overlay with the `TV+` hole
- `src/assets/fonts/fugaz-one.ttf` is the local open-source Fugaz One font used by `Gly` and the generated `TV+` mask
- `src/assets/fonts/fugaz-one-ofl.txt` is the font license
- `src/game.js` draws the page with gly engine from javascript
- `src/index.html` runs it in the browser

## regenerate assets

```sh
node tools/generate-assets.js
```

## run locally with hot reload

```sh
node tools/dev-server.js
```

then open `http://127.0.0.1:8080`.

when files under `src/` change, the browser reloads. when `tools/generate-assets.js` changes, the server regenerates the pngs and reloads too.

## simple static server

```sh
cd src
python3 -m http.server 8080
```


## logo layout

edit `src/logo-layout.js` to move or resize the logo without breaking the internal `Gly`/`TV+` alignment.

- `x` / `y`: moves the whole logo block
- `scale`: resizes the whole logo block
- `gly.fontSize`: glyph size for `Gly`
- `tv.x` / `tv.y`: absolute tuned baseline point for `TV+` at `scale: 1`
- `tv.fontSize`: glyph size for generated `TV+`

when `src/logo-layout.js` changes, `tools/dev-server.js` regenerates `src/assets/tv-plus-cheese.png` and reloads the browser.
