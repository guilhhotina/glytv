export function installErrorOverlay() {
    function showBootError(error) {
        const box = document.createElement('pre');
        box.textContent = String(error?.reason || error?.error || error);
        box.style.cssText = 'position:fixed;left:16px;bottom:16px;max-width:70vw;color:#fff;background:#b00030;padding:12px;font:14px monospace;white-space:pre-wrap;z-index:99';
        document.body.appendChild(box);
    }

    window.addEventListener('error', showBootError);
    window.addEventListener('unhandledrejection', showBootError);
}
