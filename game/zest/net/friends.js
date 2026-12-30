// Riding with friends: what the room says becomes a race on this screen, and what happens here is told to the room.
import { Room, switched } from "./room.js";
import { readOptions } from "./options.js";
import { SILENT, post } from "./guests.js";
import { Missed } from "./missed.js";
import { RULES, TICKS, pack } from "./wire.js";
import { STEP } from "../sim/craft.js";
import { Race } from "../sim/race.js";
import { cleanOutfit, option } from "../sim/wardrobe.js";
import { reward } from "../sim/progress.js";
import { Overtaken } from "../latest.js";
import { PLACE } from "../ui/dom.js";
import { Voice, placed } from "../voice.js";
import { whyNot } from "../ui/voice.js";
import { Crew } from "../ui/crew.js";

export { naming, outOf } from "../ui/crew.js";
export { speaking } from "../ui/voice.js";

const STILL = { throttle: 0, brake: 0, steer: 0, hop: false, boost: false };
/** Ticks away after which nobody plays out what they missed. */
const AWAY = 600;
/** Ticks for which a jump is told, so that a lost packet doesn't lose it. */
const TELL = 10;
const DUCK = 4;
/** Milliseconds before he is told that the line is down. Most come back sooner, and he is riding. */
const QUIET = 4000;
const ADDRESS = "wss://zest-coast.xavierlange.com/play", SEAT = "zest.room", TALLY = "zest.tally", RELOADED = "zest.rules";

/** Somewhere else to look for the server, for a page that runs on this machine. */
export function address({ hostname, search }) {
    const other = new URLSearchParams(search).get("server");
    return other && ["localhost", "127.0.0.1"].includes(hostname) && /^[a-z0-9.-]+(:\d+)?$/i.test(other) ? "ws://" + other + "/play" : ADDRESS;
}

export const codeIn = hash => /^#([A-Z2-9]{6})$/i.exec(hash)?.[1].toUpperCase() ?? null;

const kept = (key, value) => {
    try {
        if (value === undefined) return JSON.parse(sessionStorage.getItem(key));
        if (value === null) sessionStorage.removeItem(key); else sessionStorage.setItem(key, JSON.stringify(value));
    } catch { /* storage blocked: a refresh joins as somebody new */ }
    return null;
};

/** Anybody's clothes, whatever they sent. */
function dressed(kit) {
    try { return cleanOutfit(JSON.parse(kit)); } catch { return cleanOutfit({}); }
}

/** Whether a race is on. */
const under = ({ phase, race }) => phase === "race" && Boolean(race) && !race.over;

export class Friends {
    constructor(app, { url = address(location), open } = {}) {
        this.app = app;
        this.game = app.game;
        this.room = new Room({ url, open, tell: (what, ...rest) => this["on_" + what](...rest) });
        this.crew = new Crew(this);
        this.missed = new Missed();
        // ?voice=relay sends every word through the relay, for whoever wants to keep his address to himself, or to test it.
        this.voice = new Voice({ url, audio: app.audio, changed: why => this.spoken(why), relay: new URLSearchParams(location.search).get("voice") === "relay" });
        this.world = null;
        this.riding = false;
        /**
         * What is done with whatever a friend throws: (racer, body, tick). The body may be any string, and it may come in
         * the countdown or from a rider who is home. Whoever is off the line misses it, so nothing that lasts may hang on it.
         */
        this.caught = null;
        this.tally = kept(TALLY);
        this.settled = null;
        this.movedAt = this.hopAt = this.boostAt = this.sent = -Infinity;
        this.seen = () => { this.room.wake(!document.hidden); this.voice?.wake(!document.hidden); };
    }

    get save() { return this.app.save; }
    get state() { return this.room.state; }
    get race() { return this.game.race; }
    /** What the host has turned on: for the race that is on, or else for the next. */
    get options() { return readOptions((this.riding && this.key ? this.state?.race : this.state?.setup)?.more); }
    /** In a race that counts, and not home yet. */
    get racing() { return this.riding && this.race.mode === "tour"; }

    /** Resolves once he is on the water, or with why not. */
    join(code) {
        const { data } = this.save, seat = kept(SEAT);
        document.addEventListener("visibilitychange", this.seen);
        return new Promise(done => {
            this.done = done;
            this.room.join({ code, token: code && seat?.code === code && typeof seat.token === "string" ? seat.token : null, name: data.name, kit: JSON.stringify(data.outfit), setup: { course: this.app.course ?? "sunny-side-up", laps: 2, catch_up: true } });
        });
    }

    on_in({ code, seat, token, away, progress }) {
        // Gone so long that he comes back as somebody else.
        if (this.riding && this.race.player.seat !== seat) this.riding = false;
        kept(SEAT, { code, token });
        this.app.code = code;
        history.replaceState(null, "", "#" + code);
        this.back = progress && { ...progress, away };
        this.retell = true;
        this.lostAt = null;
        this.crew.lost = false;
        this.voice?.follow({ code, token });
        void this.voice?.probe();
        void this.awake();
    }

    on_lost() {
        const since = this.lostAt ??= performance.now();
        // Nobody knows where anybody is.
        this.voice?.hush();
        if (!this.racing) return this.crew.lost = true;
        setTimeout(() => { if (this.lostAt === since && !this.gone) this.crew.lost = true; }, QUIET);
    }

    on_out(why) {
        if (why === "no_room" || why === "elsewhere") kept(SEAT, null);
        this.stop();
        if (this.done) { this.done(why); this.done = null; } else this.app.out(why);
    }

    on_room(state, before) {
        // After a drop the race he knew may have been over long ago. Only when there is none at all was it called off.
        const change = switched(before ?? (state.race ? null : this.was), state), best = Math.max(...state.players.map(p => p.rules));
        this.was = state;
        this.voice?.here(state.players.map(p => p.seat));
        // At once, because no more frames may be drawn until another course is there.
        if (state.world !== this.world) this.voice?.hush();
        // Somebody has a newer game. Once is enough to get it, and a made-up number can't do it again.
        if (best > RULES && state.phase === "lobby" && kept(RELOADED) !== RULES) {
            kept(RELOADED, RULES);
            try { sessionStorage.setItem("zest.retry", "1"); } catch { return; }
            return location.reload();
        }
        if (change) {
            this.hush();
            this.crew.tell(change, state.setup.course);
        }
        // Nobody wants the course that is loading any more, so however slow it is, it holds nobody up.
        if (this.loading && this.loading !== this.course(state)) this.game.trips.begin();
        void this.follow();
    }

    /** Off to another course: nothing more of what was on is ridden, seen or heard. */
    hush() {
        this.riding = this.home = false;
        this.game.clear();
        this.voice?.hush();
        this.app.hud.end();
        // Until the next race, so that nothing still ringing outlasts it.
        this.app.audio.pause(true);
    }

    on_kit({ seat, kit }) {
        const racer = this.riding && this.race.racers.find(r => r.seat === seat);
        if (!racer?.guest) return;
        racer.outfit = dressed(kit);
        void this.dress(racer);
    }

    on_emote({ seat, id }) {
        const racer = this.riding && this.race.racers.find(r => r.seat === seat);
        if (racer?.guest && option("emote", id)) this.game.view.rider(racer)?.play(id, 1.8);
    }

    on_duck({ from, to }) {
        if (!this.racing || to !== this.room.seat) return;
        const { race, app } = this, { route } = race.world, at = route.at(race.player.s + 24);
        this.game.view.decoy({ x: at.x, z: at.z, yaw: at.yaw, until: race.clock + DUCK });
        app.audio.cue("duck");
        app.hud.pop("Quack!", "From " + (this.state.players.find(p => p.seat === from)?.name ?? "a friend"), "bad");
    }

    on_item({ seat, body, now }) {
        const racer = this.riding && this.world === this.state.world && this.race.racers.find(r => r.seat === seat);
        if (racer?.guest) this.caught?.(racer, body, now);
    }

    /** Send the others something that was thrown, or hit. They get it as `caught`; the server drops all past ten at once or four a second. */
    throw(body) { return this.riding && this.world === this.state?.world && this.room.item(body); }

    on_crafts(crafts) {
        if (!this.riding || this.world !== this.state.world) return;
        for (const craft of crafts) {
            const racer = this.race.racers.find(r => r.seat === craft.seat);
            if (racer?.guest) post(racer, craft);
        }
    }

    /** The course the room is on. */
    course(state) { return (under(state) ? state.race : state.setup).course; }

    /** Bring this screen to what the room last said. While something loads only the latest matters. */
    async follow() {
        if (this.following) return;
        this.following = true;
        try {
            while (this.room.in && this.state && this.at !== this.state) {
                const state = this.state;
                if (!await this.turn(state)) return;
                this.at = state;
            }
        } catch (error) {
            console.warn(error);
            this.on_out("lost");
        } finally { this.following = false; }
    }

    async turn(state) {
        const { game, app, room } = this, { race: on } = state, racing = under(state), course = this.course(state);
        this.pay(state);
        const { night, botanical } = readOptions((racing ? on : state.setup).more);
        Object.assign(game, { dark: night, botanical });
        if (this.world !== state.world || !this.riding) {
            const moved = !this.riding || this.race.world.course.id !== course || game.view.inside;
            if (!game.known(course)) return this.on_out("old_page"), false;
            if (moved && (this.built !== course || game.view.inside)) {
                this.riding = false;
                if (!await app.behind(this.build(course), () => app.go("friends"))) return this.leave(), false;
                // It may all have moved on meanwhile.
                if (!room.in) return false;
                if (this.state !== state) return true;
            }
            this.launch(state, racing, moved);
        }
        if (state.phase !== "loading") app.audio.pause(false);
        const { race } = this, playing = racing ? on.riders : [];
        if (racing) race.lastLap = on.last_lap;
        for (const racer of [...race.racers]) if (racer.guest && !state.players.some(p => p.seat === racer.seat)) { race.dismiss(racer); game.view.unboard(racer, true); }
        for (const p of state.players) {
            let racer = race.racers.find(r => r.seat === p.seat);
            if (!racer && p.rules === RULES) race.admit({ ...this.rider(p), loose: racing && !playing.some(r => r.seat === p.seat) });
            racer ??= race.racers.find(r => r.seat === p.seat);
            if (!racer) continue;
            racer.name = p.name;
            const rider = playing.find(r => r.seat === p.seat);
            if (racer.guest && rider) racer.finish = rider.finish === null ? null : (rider.finish - on.start) * STEP;
        }
        const mine = playing.find(r => r.seat === room.seat);
        if (mine?.place && this.placed !== on.race) {
            this.placed = on.race;
            app.hud.shout(PLACE[mine.place] + "!", "finish", 2400);
        }
        if (this.back && race.mode === "tour" && this.back.world === state.world) this.restore(this.back, mine);
        this.back = null;
        // Home while the line was down.
        if (this.retell && mine?.finish === null && race.mode === "tour" && race.player.finish !== null) room.say("finish", { tick: this.finished });
        this.retell = false;
        this.crew.draw();
        const { load } = state;
        void Promise.all(race.racers.map(racer => this.dress(racer))).then(() => {
            if (this.loaded === load && room.me?.loaded || this.state?.load !== load) return;
            this.loaded = load;
            room.say("loaded", { load });
        });
        this.done?.(null);
        this.done = null;
        return true;
    }

    /** What enters a course, begun before the screen has faded. If the host changes his mind it enters the later one, whatever became of the first. */
    build(course) {
        const { game } = this, wanted = () => this.state ? this.course(this.state) : course;
        game.prepare(course).catch(() => {});
        return async () => {
            try {
                while (!this.gone && game.known(course = wanted())) try {
                    this.loading = course;
                    await game.enter(course);
                    this.built = course;
                    return;
                } catch (error) { if (!(error instanceof Overtaken) && !this.gone && wanted() === course) throw error; }
            } finally { this.loading = null; }
        };
    }

    rider({ seat, name }) {
        const mine = seat === this.room.seat;
        return { seat, name, mine, outfit: mine ? this.save.data.outfit : dressed(this.room.kits.get(seat)) };
    }

    async dress(racer) {
        try { await this.game.view.board(this.race, racer); } catch (error) { console.warn(error); }
    }

    /** Another world: the water between races, or a race on the grid. */
    launch(state, racing, moved) {
        const { game, app, room } = this, { race: on } = state, before = this.riding ? this.race : null, tick = Math.floor(room.tick);
        const able = state.players.filter(p => p.rules === RULES || p.seat === room.seat), entered = racing ? on.riders.flatMap(r => able.find(p => p.seat === r.seat) ?? []) : able;
        const rest = able.filter(p => !entered.includes(p)), mine = entered.some(p => p.seat === room.seat);
        const riders = [...entered.map(p => this.rider(p)), ...rest.map(p => ({ ...this.rider(p), loose: true }))];
        const { botanical } = game, race = game.race = new Race(game.view.world, racing
            ? { botanical, mode: mine ? "tour" : "free", riders, tick, start: on.start, laps: on.laps, lastLap: on.last_lap, catchUp: on.catch_up }
            : { botanical, mode: "free", riders, tick, start: 0 });
        // Off the end of a race everybody rides on from where they are.
        const on2 = before && !moved && !racing;
        if (on2) for (const racer of race.racers) {
            const was = before.racers.find(r => r.seat === racer.seat);
            if (was) for (const key of ["craft", "s", "net", "shown", "act", "silent", "gone"]) if (was[key] !== undefined) racer[key] = was[key];
        }
        this.world = state.world;
        this.key = racing ? room.code + "#" + on.race : null;
        this.movedAt = race.tick;
        this.sent = this.gate = -Infinity;
        this.riding = true;
        this.home = false;
        void game.muster(race, !on2);
        app.afloat(race);
    }

    /** Back in a race after a refresh or a drop. */
    restore({ lap, at, away, keep }, mine) {
        const { race } = this, { player } = race;
        let more = {};
        try { more = JSON.parse(keep) ?? {}; } catch { /* only the lap, then */ }
        const whole = (v, high) => Number.isInteger(v) && v >= 0 && v <= high ? v : 0;
        if (mine?.finish) { player.finish = (mine.finish - race.start) * STEP; race.end(); return; }
        // Still here with everything he had: only the line was down, and he rode on.
        if (player.travelled >= at) return;
        if (lap >= race.laps) return;
        race.resume({ lap, gate: whole(more.gate, race.world.gates.length - 1), at: away >= AWAY ? 0 : at });
        player.score = Math.max(player.score, whole(more.score, 1e6));
        player.craft.meter = whole(more.meter, 100) / 100;
        player.craft.level = whole(more.level, 5);
        this.movedAt = race.tick;
    }

    /** Points for the race just over, once however often its results come round. */
    pay({ race: on }) {
        const mine = on?.over && on.riders.find(r => r.seat === this.room.seat);
        if (!mine) return;
        const key = this.room.code + "#" + on.race, { score, bonus } = this.tally?.key === key ? this.tally : { score: 0, bonus: false };
        // Another tab may have been paid a moment ago.
        if (this.save.kept) this.save.read();
        const { data } = this.save;
        if (data.paid.includes(key)) return;
        this.earned = { race: on.race, points: reward(data, { place: mine.place, score, bonus, finished: mine.finish !== null }) };
        data.paid = [...data.paid.slice(-19), key];
        this.save.commit();
        this.app.audio.cue("cheer");
    }

    /** As many ticks as the room's clock says are due. What a machine missed it makes up for over the next few frames. */
    advance(act, autopilot) {
        const { game: { view }, room, race } = this, now = performance.now();
        // Between a race that was called off and the next course there is nothing to ride.
        if (!this.riding) return 1;
        room.clock.ease(Math.min(1000, now - (this.then ?? now)), this.racing);
        this.then = now;
        const due = room.tick, whole = Math.floor(due);
        let behind = whole - race.tick;
        // Set back in the middle of a race, he waits for the clock: nothing may happen twice.
        if (behind > AWAY || behind < (this.racing ? -AWAY : -30)) {
            race.at(whole);
            if (behind > AWAY && race.mode === "tour" && race.player.finish === null && race.time > 0) race.resume({ lap: race.player.lap, gate: race.player.gate });
            behind = 0;
        }
        this.behind = Math.max(0, behind);
        this.missed.run(race, whole, () => autopilot ? autopilot.steer(race.player, race.world, race.clock, race.finale) : act, () => {
            const { pressed } = race.player;
            if (pressed.hop) this.hopAt = race.tick;
            if (pressed.boost) this.boostAt = race.tick;
            for (const racer of race.racers) view.rider(racer)?.snapshot(racer.shown ?? racer.craft);
        });
        for (const racer of race.racers) if (racer.guest) view.rider(racer)?.away(Boolean(racer.gone));
        return Math.max(0, Math.min(1, due - race.tick));
    }

    /** Every voice from where its rider is drawn. Whoever's place is only a guess can't be heard. */
    hear(act, tapped) {
        const { voice, race, room, game: { view } } = this;
        if (!voice?.on) return;
        voice.hands(Boolean(act.talk), tapped);
        const spots = new Map(), ear = view.own?.root.position;
        if (this.riding && room.in && this.world === this.state?.world && ear) {
            const { position: eye, quaternion: { x, y, z, w } } = view.camera;
            // The camera's own right.
            const right = { x: 1 - 2 * (y * y + z * z), y: 2 * (x * y + w * z), z: 2 * (x * z - w * y) };
            for (const racer of race.racers) {
                if (!racer.guest || !racer.net || race.tick - racer.net.tick > SILENT) continue;
                const rider = view.rider(racer);
                if (rider?.root.parent) spots.set(racer.seat, placed({ ear, eye, right }, rider.root.position));
            }
        }
        voice.place(spots);
    }

    /** Something about voice has changed. why: it went off by itself. */
    spoken(why) {
        const { app } = this;
        if (this.gone) return;
        this.crew.draw(true);
        if (app.screen === "voice") app.go("voice"); else if (why) app.toast(whyNot(why));
    }

    /** Once everything that happened has been told, where that left him. */
    report() {
        const { race, room } = this, { player: p, tick } = race;
        this.room.busy ||= Math.abs(p.act?.throttle ?? 0) > 0.5;
        if (this.world !== this.state?.world || tick - this.sent < 2) return;
        this.sent = tick;
        room.send({ seat: p.seat, tick, body: pack(p.craft, {
            act: p.act ?? STILL, moved: tick - this.movedAt < TELL, shield: p.shield, hop: tick - this.hopAt, boost: tick - this.boostAt, travelled: p.travelled
        }) });
        if (this.racing && p.finish === null && race.time > 0 && (tick - (this.kept ?? 0) >= TICKS || p.gate !== this.gate)) this.keep();
    }

    /** The tick he came home on. */
    get finished() { return this.race.start + Math.round(this.race.player.finish / STEP); }

    /** What he has to be paid for, kept through a refresh. */
    count() {
        const { score, bonus } = this.race.player;
        kept(TALLY, this.tally = { key: this.key, score: Math.min(1e6, score), bonus: Boolean(bonus) });
    }

    keep() {
        const { player: p, tick } = this.race;
        this.count();
        this.kept = tick;
        this.gate = p.gate;
        this.room.say("progress", { lap: p.lap, at: Math.max(0, Math.round(p.travelled)), keep: JSON.stringify({ gate: p.gate, score: p.score, meter: Math.round(p.craft.meter * 100), level: p.craft.level }) });
    }

    /** What happened on this screen that others have to know. */
    event(e) {
        const { race, room } = this;
        if (e.racer !== race.player) return;
        if (e.type === "recover") this.movedAt = race.tick;
        if (e.type === "duck") room.say("duck", { to: e.to });
        if (e.type === "finish") {
            this.count();
            room.say("finish", { tick: this.finished });
        }
        if (e.type === "end") this.app.later(() => { if (this.riding && this.race === race) { this.home = true; this.crew.draw(); } }, 2400);
    }

    emote(id) { this.room.say("emote", { id }); }

    ready(on = !this.room.me?.ready) { this.room.say("ready", { on }); }

    wear() {
        const { outfit } = this.save.data;
        this.room.wear(JSON.stringify(outfit));
        const me = this.riding && this.race.player;
        if (me) { me.outfit = outfit; void this.dress(me); }
    }

    get link() { return location.origin + location.pathname + "#" + this.room.code; }

    /** The phone's own way of sharing where there is one, or else the clipboard. */
    async share() {
        const { link: url } = this;
        try {
            if (navigator.share && matchMedia("(pointer: coarse)").matches) await navigator.share({ title: "Zest Coast", text: "Race me!", url });
            else {
                await navigator.clipboard.writeText(url);
                this.app.toast("Link copied.");
            }
        } catch (error) { if (error?.name !== "AbortError") this.app.toast(url); }
    }

    /** Phones dim in the middle of a race otherwise. */
    async awake() {
        const hold = async () => { try { if (!document.hidden && !this.gone) this.lock = await navigator.wakeLock?.request("screen"); } catch { /* it may dim */ } };
        if (!this.holding) document.addEventListener("visibilitychange", this.holding = hold);
        await hold();
    }

    leave() {
        this.room.leave();
        kept(SEAT, null);
        this.stop();
    }

    stop() {
        if (this.gone) return;
        this.gone = true;
        this.riding = false;
        this.voice?.stop();
        document.removeEventListener("visibilitychange", this.seen);
        document.removeEventListener("visibilitychange", this.holding);
        void this.lock?.release?.().catch(() => {});
        history.replaceState(null, "", location.pathname + location.search);
        this.crew.root.remove();
        this.crew.names.root.remove();
        this.crew.news.remove();
        const { view } = this.game;
        for (const racer of this.race?.racers ?? []) if (racer.guest) view.unboard(racer, true);
        this.app.friends = this.game.friends = null;
    }
}
