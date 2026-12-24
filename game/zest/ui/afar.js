// Marks at the edge of the picture for friends he can't see: which way they are, and how far.
import * as THREE from "three/webgpu";
import { wrap } from "../sim/route.js";
import { colorOf, h, svg } from "./dom.js";

/** The most at once, nearest first; how close is close enough to know; and the share of the picture's width and height that counts as in sight. */
const MOST = 3, CLOSE = 9, SIGHT = 0.94;
/** Seconds out of sight before a mark comes up. */
const WAIT = 0.35;
const at = new THREE.Vector3(), ahead = new THREE.Vector3();

export class Afar {
    constructor() {
        this.root = h("div.afar", { "aria-hidden": "true" });
        this.marks = new Map();
    }

    mark(racer) {
        const arrow = svg('<svg viewBox="0 0 24 24"><path d="M12 2 21 20 12 15.5 3 20Z"/></svg>'), far = h("b"), root = h("span.afar-mark", { style: { "--seat": colorOf(racer) } }, arrow, far), mark = { arrow, far, root, gone: 0, side: 0 };
        this.root.append(root);
        this.marks.set(racer.seat, mark);
        return mark;
    }

    update(race, view) {
        const { camera } = view, me = race.player, now = race.time, dt = Math.max(0, Math.min(0.1, now - (this.last ?? now)));
        this.last = now;
        for (const [seat, { root }] of this.marks) if (!race.racers.some(r => r.seat === seat)) { root.remove(); this.marks.delete(seat); }
        camera.getWorldDirection(ahead);
        const facing = Math.atan2(ahead.x, ahead.z), up = [];
        for (const racer of race.racers) {
            if (racer === me) continue;
            const mark = this.marks.get(racer.seat) ?? this.mark(racer), { x, y, z } = racer.shown ?? racer.craft, away = Math.hypot(x - me.craft.x, z - me.craft.z);
            const to = wrap(Math.atan2(x - camera.position.x, z - camera.position.z) - facing);
            at.set(x, y + 1, z).project(camera);
            const seen = Math.abs(to) < Math.PI / 2 && Math.abs(at.x) < SIGHT && Math.abs(at.y) < 1.1 && !view.auras.blocked(racer);
            mark.gone = seen || away < CLOSE || racer.silent || racer.loose !== me.loose || now < 0 ? 0 : mark.gone + dt;
            if (mark.gone < WAIT) continue;
            // Straight behind he stays on the side he was.
            if (!mark.side || Math.abs(Math.sin(to)) > 0.12) mark.side = to > 0 ? -1 : 1;
            up.push({ mark, away, to });
        }
        up.sort((a, b) => a.away - b.away).length = Math.min(up.length, MOST);
        const taken = { "-1": [], 1: [] };
        for (const one of up) {
            const { mark, away, to } = one, { side } = mark, turned = Math.abs(to) / Math.PI;
            let top = 34 + 22 * turned;
            for (const other of taken[side]) if (Math.abs(other - top) < 9) top = other + 9;
            taken[side].push(top);
            mark.root.style.transform = "translateY(" + (top / 100 * innerHeight).toFixed(1) + "px)";
            mark.arrow.style.transform = "rotate(" + Math.round(-to * 180 / Math.PI) + "deg)";
            const far = (away < 100 ? Math.round(away / 5) * 5 : Math.round(away / 10) * 10) + " m";
            if (mark.said !== far) mark.far.textContent = mark.said = far;
            if (mark.on !== side) { mark.on = side; mark.root.classList.toggle("left", side < 0); }
        }
        for (const mark of this.marks.values()) { const shown = up.some(one => one.mark === mark); if (mark.shown !== shown) { mark.shown = shown; mark.root.hidden = !shown; } }
    }
}
