// Keyboard, gamepad and touch as one set of controls.
import { Slide, Taps } from "./thumbs.js";

export const ACTIONS = {
    throttle: { label: "Throttle", keys: ["KeyW", "ArrowUp"], pad: 7 },
    brake: { label: "Brake / reverse", keys: ["KeyS", "ArrowDown"], pad: 6 },
    left: { label: "Steer left", keys: ["KeyA", "ArrowLeft"], pad: 14 },
    right: { label: "Steer right", keys: ["KeyD", "ArrowRight"], pad: 15 },
    hop: { label: "Hop / trick", keys: ["Space"], pad: 0 },
    boost: { label: "Zest boost", keys: ["ShiftLeft", "ShiftRight"], pad: 2 },
    wave: { label: "Wave to the fans", keys: ["KeyE"], pad: 1 },
    rear: { label: "Look back", keys: ["KeyC"], pad: 11 },
    recover: { label: "Recover", keys: ["KeyR"], pad: 3 },
    talk: { label: "Talk to friends", keys: ["KeyV"], pad: 5 },
    pause: { label: "Pause", keys: ["Escape", "KeyP"], pad: 9 }
};
const ONCE = ["wave", "recover", "pause", "talk"];
/** Seconds a double tap holds the hop down, so that a slow frame still sees it, and how long in the air it waits for the thumb to pick a side. */
const HOP = 0.06, AIM = 0.12;
/** What the thumbs do, in words. */
export const thumbs = swapped => {
    const [steer, go] = swapped ? ["Right", "Left"] : ["Left", "Right"];
    return { steer: steer + " thumb", throttle: go + " thumb forward", brake: go + " thumb back", hop: steer + " thumb, double tap", boost: go + " thumb past the stop" };
};

export class Input {
    constructor(remap = {}) {
        this.down = new Set();
        this.touch = { steer: 0, held: false, flying: false };
        this.slide = new Slide();
        this.taps = new Taps();
        this.hopping = this.aiming = 0;
        this.pressed = new Set();
        this.active = false;
        this.steer = 0;
        this.pads = {};
        this.device = matchMedia("(pointer: coarse)").matches ? "touch" : "keys";
        this.remap(remap);
        addEventListener("keydown", e => this.key(e, true));
        addEventListener("keyup", e => this.key(e, false));
        // A call, another app or a locked screen may never say that the thumbs have gone.
        for (const type of ["blur", "pagehide", "visibilitychange"]) addEventListener(type, () => this.release());
        for (const type of ["touchend", "touchcancel"]) addEventListener(type, e => {
            if (type === "touchcancel") this.forgo();
            if (!e.touches.length && (this.touch.held || this.slide.held)) this.lift();
        });
    }

    remap(keys) {
        this.keys = new Map();
        const own = action => keys[action]?.length > 0;
        for (const [action, { keys: standard }] of Object.entries(ACTIONS)) if (!own(action)) for (const code of standard) this.keys.set(code, action);
        // His own come last, so a key he chose is never taken back.
        for (const action of Object.keys(ACTIONS)) if (own(action)) for (const code of keys[action]) this.keys.set(code, action);
    }

    key(event, on) {
        // A Mac says nothing of keys let go while Command is down.
        if (event.key === "Meta" && !on) this.release();
        const action = this.keys.get(event.code);
        if (!action || on && (event.metaKey || event.ctrlKey || event.altKey)) return;
        if (event.target.closest?.("input, select, textarea")) return;
        if (!this.active) return;
        event.preventDefault();
        this.device = "keys";
        if (on && !this.down.has(action) && !event.repeat) this.pressed.add(action);
        if (on) this.down.add(action); else this.down.delete(action);
    }

    /** From the on-screen buttons. */
    press(action, on) {
        this.device = "touch";
        if (on) { this.pressed.add(action); this.down.add(action); } else this.down.delete(action);
    }

    /** The left thumb is down, or was, at so many milliseconds. Twice is a hop. */
    tap(x, y, time) {
        if (!this.taps.down(x, y, time)) return;
        this.hopping = HOP;
        this.aiming = this.touch.flying ? AIM : 0;
    }

    /** The touch wasn't meant for the game, so neither was a hop that it asked for. */
    forgo() {
        this.taps.forget();
        this.hopping = this.aiming = 0;
    }

    /** No thumb is on the glass. */
    lift() {
        this.slide.up();
        Object.assign(this.touch, { steer: 0, held: false });
        this.letGo?.();
    }

    release() {
        this.down.clear();
        this.pressed.clear();
        this.forgo();
        this.lift();
    }

    /** Did this happen since last asked? */
    took(action) { return this.pressed.delete(action); }

    /** Read everything once a frame. */
    read(dt) {
        const held = action => this.down.has(action) ? 1 : 0;
        const out = this.out ??= {};
        let steer = held("right") - held("left"), throttle = held("throttle"), brake = held("brake");
        let hop = held("hop"), boost = held("boost"), rear = held("rear"), talk = held("talk");
        const pad = [...navigator.getGamepads?.() ?? []].find(p => p?.connected && p.mapping === "standard");
        if (pad) {
            const at = i => pad.buttons[i]?.value ?? 0;
            const stick = Math.abs(pad.axes[0]) > 0.12 ? Math.sign(pad.axes[0]) * ((Math.abs(pad.axes[0]) - 0.12) / 0.88) ** 1.4 : 0;
            if (stick || pad.buttons.some(b => b.pressed)) this.device = "pad";
            steer += stick + at(15) - at(14);
            throttle = Math.max(throttle, at(7));
            brake = Math.max(brake, at(6));
            hop ||= at(0) > 0.5; boost ||= at(2) > 0.5;
            rear ||= at(11) > 0.5 || (pad.axes[3] ?? 0) > 0.7;
            talk ||= at(ACTIONS.talk.pad) > 0.5;
            for (const action of ONCE) {
                const on = at(ACTIONS[action].pad) > 0.5;
                if (on && !this.pads[action]) this.pressed.add(action);
                this.pads[action] = on;
            }
        }
        const { touch, slide } = this;
        steer += touch.steer;
        throttle = Math.max(throttle, slide.throttle);
        brake = Math.max(brake, slide.brake);
        boost ||= slide.boost;
        if (this.hopping > 0) {
            // In the air the side he steers to makes it a spin, and the thumb has only just landed.
            if (this.aiming > 0 && touch.held && Math.abs(touch.steer) < 0.45) this.aiming -= dt;
            else { this.aiming = 0; this.hopping -= dt; hop = 1; }
        }
        steer = Math.max(-1, Math.min(1, steer));
        // Keys are on or off; ease them so a tap is a nudge.
        const rate = steer === 0 || Math.sign(steer) !== Math.sign(this.steer) ? 9 : 5.5;
        this.steer += Math.max(-rate * dt, Math.min(rate * dt, steer - this.steer));
        return Object.assign(out, { steer: this.device === "keys" ? this.steer : steer, throttle, brake, hop: Boolean(hop), boost: Boolean(boost), rear: Boolean(rear), talk: Boolean(talk) });
    }
}
