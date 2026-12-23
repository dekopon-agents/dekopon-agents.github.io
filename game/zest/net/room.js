// One browser's place in a room of friends: the socket, coming back when it drops, the clock, and the last thing the
// server said about everybody. No page and no game in here, so all of it runs in a test.
import { Clock } from "./clock.js";
import { RULES, TICKS, VERSION, askTime, heard, packet, report } from "./wire.js";

/** Milliseconds before each try at coming back. A seat is kept for a minute, so after that there is nothing to come back to. */
const TRIES = [1000, 2000, 4000, 4000, 4000, 8000, 8000, 8000, 8000, 8000];
/** The first dozen questions about the time come quickly, the rest every so often. */
const EAGER = 10, SOON = 120, OFTEN = 2000;
/** With nothing at all arriving for this long the line is dead, whatever the socket says. */
const DEAD = 8000;
/** How often to say that somebody is really playing. */
const PLAYING = 55000;
const HELLO = 15000;

/**
 * tell(what, detail) hears: "in" (welcome), "room" (now, before), "kit", "emote", "duck", "crafts" (a packet's craft),
 * "lost" (it dropped and is trying again) and "out" (why, for good).
 */
export class Room {
    constructor({ url, tell, open = to => new WebSocket(to), now = () => performance.now(), later = (work, ms) => setTimeout(work, ms) }) {
        Object.assign(this, { url, tell, open, now, later });
        this.clock = new Clock();
        this.state = null;
        this.kits = new Map();
        this.code = this.token = this.seat = null;
        this.stage = "new";
        this.tries = this.ack = this.turn = 0;
        this.awake = true;
    }

    get in() { return this.stage === "in"; }
    get me() { return this.state?.players.find(p => p.seat === this.seat) ?? null; }
    /** Whether I may do the host's jobs. */
    get hosting() { return Boolean(this.state) && (this.state.host === this.seat || this.state.anyone); }
    /** The room's tick now, with its fraction. */
    get tick() { return Math.max(0, this.clock.at(this.now()) * TICKS / 1000); }

    /** code: from a link, or null for a room of our own, which needs a setup. */
    join({ code = null, token = null, name, kit, setup }) {
        Object.assign(this, { code, token, name, kit, first: setup });
        this.connect();
    }

    connect() {
        this.stage = "joining";
        this.ack = 0;
        const turn = ++this.turn;
        let socket;
        try { socket = this.open(this.url); } catch { return this.dropped(turn); }
        this.socket = socket;
        socket.binaryType = "arraybuffer";
        socket.onopen = () => {
            if (turn !== this.turn) return;
            this.put(JSON.stringify({ t: "hello", v: VERSION, rules: RULES, name: this.name, kit: this.kit, room: this.code, token: this.token, ...(this.code ? {} : { setup: this.first }) }));
        };
        socket.onmessage = ({ data }) => { if (turn === this.turn) this.got(data); };
        socket.onclose = () => this.dropped(turn);
        socket.onerror = () => {};
        this.last = this.now();
        this.later(() => { if (turn === this.turn && this.stage === "joining") this.cut(turn); }, HELLO);
    }

    cut(turn) {
        const { socket } = this;
        this.dropped(turn);
        try { socket?.close(); } catch { /* it is gone already */ }
    }

    dropped(turn) {
        if (turn !== this.turn || this.stage === "out") return;
        this.turn++;
        // Never got in at all: there is no server, and nothing to come back to.
        if (!this.token) return this.over("unreachable");
        if (this.tries >= TRIES.length) return this.over("lost");
        const again = this.turn;
        this.stage = "lost";
        this.tell("lost");
        this.later(() => { if (again === this.turn && this.stage === "lost") this.connect(); }, TRIES[this.tries++]);
    }

    over(why) {
        this.stage = "out";
        this.turn++;
        this.tell("out", why);
    }

    got(data) {
        this.last = this.now();
        if (typeof data !== "string") {
            const p = data instanceof ArrayBuffer ? packet(new Uint8Array(data)) : null;
            if (p?.t0 !== undefined) this.clock.heard(p.t0, p.room, this.last);
            else if (p) {
                this.ack = p.number;
                if (this.state && p.world === (this.state.world & 255)) this.tell("crafts", p.crafts.filter(c => c.seat !== this.seat));
            }
            return;
        }
        const told = heard(data);
        if (!told) return;
        if (told.t === "bye") {
            const { socket } = this;
            this.over(told.why);
            try { socket.close(); } catch { /* it is gone already */ }
        } else if (told.t === "welcome") this.arrive(told);
        else if (this.stage !== "in") return;
        else if (told.t === "room") {
            const before = this.state;
            this.state = told;
            for (const seat of this.kits.keys()) if (!told.players.some(p => p.seat === seat)) this.kits.delete(seat);
            this.tell("room", told, before);
        } else {
            if (told.t === "kit") this.kits.set(told.seat, told.kit);
            this.tell(told.t, told);
        }
    }

    arrive(told) {
        const { code, seat, token, now } = told;
        if (this.code !== code) this.clock.reset();
        Object.assign(this, { code, seat, token, stage: "in", tries: 0, state: null });
        this.kits.clear();
        this.clock.guess(now * 1000 / TICKS, this.last);
        this.tell("in", told);
        this.say("awake", { on: this.awake });
        const { turn } = this;
        let asked = 0;
        const ask = () => {
            if (turn !== this.turn) return;
            if (this.now() - this.last > DEAD) return this.cut(turn);
            // Behind anything still waiting to go it would only measure the queue.
            if (!this.socket.bufferedAmount) this.put(askTime(this.now()));
            this.later(ask, ++asked < EAGER ? SOON : OFTEN);
        };
        ask();
        const playing = () => {
            if (turn !== this.turn) return;
            if (this.awake && this.busy) this.say("awake", { on: true });
            this.busy = false;
            this.later(playing, PLAYING);
        };
        this.later(playing, PLAYING);
    }

    put(data) { try { this.socket.send(data); } catch { /* closing: the drop is dealt with when it comes */ } }

    /** Say something to the server. Whatever belongs to one world says which. */
    say(t, more = {}) {
        if (!this.in) return;
        const world = ["ready", "start", "progress", "finish", "emote", "duck"].includes(t) && { world: this.state?.world ?? 0 };
        this.put(JSON.stringify({ t, ...world, ...more }));
    }

    /** My craft, or only that I am listening. Skipped while the last one is still waiting to go. */
    send(craft) {
        if (!this.in || !this.state || this.socket.bufferedAmount) return;
        this.put(report({ world: this.state.world, ack: this.ack, crafts: craft ? [craft] : [] }));
    }

    wear(kit) {
        this.kit = kit;
        this.say("kit", { kit });
    }

    /** Hidden or back. A machine that slept has a clock that did not. */
    wake(on) {
        this.awake = on;
        this.say("awake", { on });
        if (!on || !this.in) return;
        this.clock.answers.length = 0;
        for (let i = 0; i < 4; i++) this.later(() => { if (this.in) this.put(askTime(this.now())); }, i * 60);
    }

    leave() {
        this.say("leave");
        if (this.stage === "out") return;
        this.stage = "out";
        this.turn++;
        try { this.socket?.close(); } catch { /* it is gone already */ }
    }
}
