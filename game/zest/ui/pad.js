// A gamepad on the menus: the d-pad or left stick moves between controls, south presses, east goes back.

const STEPS = { 12: [0, -1], 13: [0, 1], 14: [-1, 0], 15: [1, 0] };

export function padMenus(app) {
    let held = new Set(), screen = null;
    const pressed = new Set();
    setInterval(() => {
        const pad = [...navigator.getGamepads?.() ?? []].find(p => p?.connected);
        const down = new Set(pad?.buttons.flatMap((b, i) => b.pressed ? [i] : []));
        const [x = 0, y = 0] = pad?.axes ?? [];
        if (x < -0.6) down.add(14);
        if (x > 0.6) down.add(15);
        if (y < -0.6) down.add(12);
        if (y > 0.6) down.add(13);
        // A press belongs to the screen it began on, so one never carries into the next.
        if (screen !== app.screen) pressed.clear();
        else if (!["race", "opening"].includes(screen)) for (const i of down) if (!held.has(i)) {
            app.input.device = "pad";
            pressed.add(i);
            if (STEPS[i]) move(app, ...STEPS[i]);
        }
        screen = app.screen;
        held = down;
        // Buttons act as they are let go, so the race that starts never sees one held.
        for (const i of pressed) if (!down.has(i)) {
            pressed.delete(i);
            act(app, i);
        }
    }, 50);
}

/** Keys can't be rebound from a gamepad, and a file can't be picked with one. */
const controls = app => [...app.root.querySelectorAll(".screen :is(button, a[href], input:not([type=file]), select, summary), .toasts button")]
    .filter(e => !e.disabled && !e.closest("[inert]") && !e.matches(".key") && e.checkVisibility());

const focus = element => element?.focus({ focusVisible: true });

function move(app, dx, dy) {
    const all = controls(app), at = document.activeElement;
    if (!all.includes(at)) return focus(all[0]);
    if (dx && (at.type === "range" || at.tagName === "SELECT")) {
        if (at.type === "range") at.stepUp(2 * dx);
        else at.selectedIndex = Math.max(0, Math.min(at.length - 1, at.selectedIndex + dx));
        for (const type of ["input", "change"]) at.dispatchEvent(new Event(type, { bubbles: true }));
        return;
    }
    const middle = element => { const r = element.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; };
    const [x, y] = middle(at);
    let best = null, least = Infinity;
    for (const other of all) {
        const [ox, oy] = middle(other), along = (ox - x) * dx + (oy - y) * dy, across = Math.abs((ox - x) * dy) + Math.abs((oy - y) * dx);
        if (along > 4 && along + across * 2 < least) { best = other; least = along + across * 2; }
    }
    focus(best);
}

function act(app, button) {
    if (button === 0) {
        const all = controls(app), at = document.activeElement;
        if (all.includes(at)) at.click(); else focus(all[0]);
    } else if (button === 1 || button === 9 && app.screen === "pause") app.escape({ preventDefault() {} });
}
