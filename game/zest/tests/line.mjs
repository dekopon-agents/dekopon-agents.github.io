// A bad mobile line, and friends at the far end of it. For local tools only.
import net from "node:net";
import { readFileSync } from "node:fs";
import { Driver } from "../sim/ai.js";
import { STEP } from "../sim/craft.js";
import { Race } from "../sim/race.js";
import { World } from "../sim/world.js";
import { hear, settle } from "../net/guests.js";
import { Room } from "../net/room.js";
import { RULES, pack } from "../net/wire.js";

/**
 * Stands between a page and the server. Everything takes half of rtt each way, a little more now and then. hold("up") or hold("down")
 * stops one direction as a phone's line does: what is said meanwhile comes all at once at let(). cut() drops the connection.
 */
export async function line({ to, rtt = 100, jitter = 20 }) {
    const held = { up: false, down: false }, pairs = new Set();
    const pass = (from, into, way) => {
        const waiting = [];
        let last = 0, timer = null;
        const flush = () => {
            timer = null;
            while (!held[way] && waiting.length && waiting[0].due <= performance.now()) into.write(waiting.shift().data);
            if (waiting.length && !held[way]) timer = setTimeout(flush, Math.max(1, waiting[0].due - performance.now()));
        };
        from.on("data", data => {
            last = Math.max(last, performance.now() + rtt / 2 - Math.log(1 - Math.random()) * jitter / 2);
            waiting.push({ due: last, data });
            if (!timer) flush();
        });
        from.on("close", () => into.destroy());
        from.on("error", () => into.destroy());
        return () => { if (!timer) flush(); };
    };
    const server = net.createServer(near => {
        const far = net.connect(to);
        near.setNoDelay(); far.setNoDelay();
        const pair = { near, far, up: pass(near, far, "up"), down: pass(far, near, "down") };
        pairs.add(pair);
        near.on("close", () => pairs.delete(pair));
    });
    await new Promise(done => server.listen(0, "127.0.0.1", done));
    return {
        port: server.address().port,
        hold(way) { held[way] = true; },
        let(way) { held[way] = false; for (const pair of pairs) pair[way](); },
        cut() { for (const { near, far } of pairs) { near.destroy(); far.destroy(); } },
        close() { this.cut(); server.close(); }
    };
}

const REST = { throttle: 0, brake: 0, steer: 0, hop: false, boost: false };

/** A friend without a screen, who rides as the rivals do. */
export class Rider {
    constructor({ url, origin, name, code = null, setup, swift = 1 }) {
        this.swift = swift;
        this.room = new Room({ url, open: to => new WebSocket(to, { headers: { origin } }), tell: (what, ...rest) => this["on_" + what]?.(...rest) });
        this.inside = new Promise((done, no) => { this.on_in = ({ code }) => done(code); this.on_out = no; });
        this.room.join({ code, name, kit: "{}", setup });
        this.timer = setInterval(() => this.beat(), 1000 / 60);
    }

    on_room(state) {
        const { room } = this;
        if (state.players.find(p => p.seat === room.seat)?.loaded === false) room.say("loaded", { load: state.load });
        const racing = state.phase === "race" && state.race && !state.race.over;
        if (racing) this.race && (this.race.lastLap = state.race.last_lap);
        if (this.world === state.world) return;
        this.world = state.world;
        if (!racing) { this.race = null; return; }
        const { race: on } = state, world = new World(JSON.parse(readFileSync("game/zest/courses/" + on.course + ".json", "utf8")));
        const driver = new Driver({ drift: 0.5 * room.seat, wide: room.seat - 1, boost: 0.3, hops: 0.2, tricks: [], swift: this.swift }, room.seat + 3);
        this.race = new Race(world, { riders: on.riders.map(r => ({ seat: r.seat, name: r.name, mine: r.seat === room.seat })), player: driver, tick: Math.floor(room.tick), start: on.start, laps: on.laps, lastLap: on.last_lap, catchUp: on.catch_up });
        this.race.swift = racer => racer === this.race.player ? this.swift : 1;
        this.moved = -99;
        this.told = false;
    }

    on_crafts(crafts) {
        for (const craft of crafts) {
            const racer = this.race?.racers.find(r => r.seat === craft.seat);
            if (racer?.guest) { hear(this.race, racer, craft); this.heard?.(racer, craft); }
        }
    }

    beat() {
        const { room, race } = this;
        if (!room.in) return;
        room.clock.ease(1000 / 60, Boolean(race));
        if (!race) return;
        const due = Math.floor(room.tick);
        while (race.tick < due) {
            race.step(REST);
            settle(race);
            for (const e of race.drain()) if (e.racer === race.player && e.type === "recover") this.moved = race.tick;
        }
        const { player: p } = race;
        if (p.finish !== null && !this.told) { this.told = true; room.say("finish", { tick: race.start + Math.round(p.finish / STEP) }); }
        this.each?.(race);
        if (race.tick - (this.sent ?? 0) >= 2 || race.tick < this.sent) { this.sent = race.tick; room.send({ seat: p.seat, tick: race.tick, body: pack(p.craft, { act: p.act ?? REST, moved: race.tick - this.moved < 10, travelled: p.travelled }) }); }
    }

    close() { clearInterval(this.timer); this.room.leave(); }
}
export { RULES };
