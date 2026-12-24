// One browser's place in a room of friends: the socket, coming back when it drops, the clock, and the last thing the
// server said about everybody. No page and no game in here, so all of it runs in a test.
import { Clock } from "./clock.js";
import { RULES, TICKS, VERSION, askTime, heard, packet, report } from "./wire.js";

/** Milliseconds before each try at coming back. A seat is kept for a minute from when the server notices, which can be later than we do. */
const TRIES = [1000, 2000, 4000, 4000, 4000, ...Array(8).fill(8000)];
/** The first dozen questions about the time come quickly, the rest every so often. */
const EAGER = 10, SOON = 120, OFTEN = 2000;
/** With nothing at all arriving for this long the line is dead, whatever the socket says. */
const DEAD = 6000;
/** How often to say that somebody is really playing. */
const PLAYING = 55000;
const HELLO = 10000;
/** Tries at getting in at all before there is said to be no server: a phone's first word is often lost. */
const FIRST = 3;
/** Bytes in an item. One that is longer would end the connection too. */
const ITEM = 200;

/**
 * Null, or { who, again } when somebody has just picked a course to race at once. who is null if it might have been
 * anybody, and again says it is the same course. With nothing to load the next race may follow in the same breath, so a
 * race that was called off is known by its number.
 */
export function switched(before, now) {
    const off = Boolean(before?.race && !before.race.over && now.race?.race !== before.race.race);
    if (!off && !(before?.phase === "loading" && now.phase === "loading" && before.setup.course !== now.setup.course)) return null;
    // During a race only the host can.
    return { who: off || !now.anyone ? now.players.find(p => p.seat === now.host) ?? null : null, again: before.setup.course === now.setup.course };
}

/**
 * tell(what, detail) hears: "in" (welcome), "room" (now, before), "kit", "emote", "duck", "item", "crafts" (a packet's craft),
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
    /** Whether the server knows switch, item and more. One that doesn't hangs up on the first two. */
    get newer() { return typeof this.state?.setup.more === "string"; }
    /** Whether the server would let me switch to another course now. During a race that is only ever the host. */
    get switching() {
        const { state } = this;
        return this.in && this.newer && !state.closing && (state.phase === "race" ? state.host === this.seat : this.hosting);
    }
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
        if (!this.token && this.tries >= FIRST - 1) return this.over("unreachable");
        if (this.tries >= TRIES.length) return this.over("lost");
        const again = this.turn;
        this.stage = "lost";
        if (this.token) this.tell("lost");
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
            const before = this.state, { asked } = this;
            this.state = told;
            for (const seat of this.kits.keys()) if (!told.players.some(p => p.seat === seat)) this.kits.delete(seat);
            this.tell("room", told, before);
            // The tap crossed with the start of the race it was meant to replace, so the server never took it. Say it again.
            if (asked && asked.world !== told.world) {
                this.asked = null;
                if (told.phase === "race" && before?.phase === "loading" && asked.world === before.world && told.setup.course !== asked.change.course) this.switch(asked.change);
            }
        } else {
            // Only clothes come before the first word of the room.
            if (told.t !== "kit" && !this.state) return;
            if (told.t === "kit") this.kits.set(told.seat, told.kit);
            this.tell(told.t, told);
        }
    }

    arrive(told) {
        const { code, seat, token, now } = told;
        if (this.code !== code) this.clock.reset();
        Object.assign(this, { code, seat, token, stage: "in", tries: 0, state: null, asked: null });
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
        const world = ["ready", "start", "progress", "finish", "emote", "duck", "switch", "item"].includes(t) && { world: this.state?.world ?? 0 };
        this.put(JSON.stringify({ t, ...world, ...more }));
    }

    /** Another course for everybody at once, whatever is on. change: what is different about the setup. */
    switch(change) {
        if (!this.switching) return false;
        this.asked ??= { change, world: this.state.world };
        this.say("switch", { ...this.state.setup, ...change });
        return true;
    }

    /** Something for the other riders' pages, as text. False if it can't go: this isn't a race of mine, it is too long, or it has control characters, which would end the connection. */
    item(body) {
        const { state } = this, on = this.in && this.newer && state.phase === "race" && state.race;
        if (!on || on.over || !on.riders.some(r => r.seat === this.seat) || !body.isWellFormed() || /\p{Cc}/u.test(body) || new TextEncoder().encode(body).length > ITEM) return false;
        this.say("item", { body });
        return true;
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
        if (on && this.stage === "lost") return this.connect();
        if (!on || !this.in) return;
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
