import { loadMovieCatalog } from './catalog.js';
import { bootGly } from './gly-boot.js';
import { installErrorOverlay } from './errors.js';

installErrorOverlay();

document.addEventListener('DOMContentLoaded', async () => {
    await loadMovieCatalog();
    await bootGly();
});
