import { LuaFactory, LuaMultiReturn } from 'https://cdn.jsdelivr.net/npm/wasmoon@1.16.0/+esm';

export async function bootGly() {
    await document.fonts.ready;

    core_native_html5()
        .set_el_root('main')
        .set_el_canvas('#gameCanvas')
        .set_library('wasmoon', LuaFactory, LuaMultiReturn)
        .set_library('keyboard')
        .set_library('gamepad')
        .set_library('runtime', { unfocus_pause: true, uptime: true })
        .set_engine('https://cdn.jsdelivr.net/npm/@gamely/gly-engine@0.0.7/dist/main.lua')
        .set_game(window.Game)
        .build();
}
