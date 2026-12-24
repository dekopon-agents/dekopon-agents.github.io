// Eight machines and a server, joined by a bad link. Nothing here waits: time is a number, and chance is seeded.
import { readFileSync } from "node:fs";
import { Driver } from "../../../game/zest/sim/ai.js";
import { STEP } from "../../../game/zest/sim/craft.js";
import { write } from "../../../game/zest/sim/items.js";
import { Race } from "../../../game/zest/sim/race.js";
import { World } from "../../../game/zest/sim/world.js";
import { post, read, settle } from "../../../game/zest/net/guests.js";
import { pack, packet, report } from "../../../game/zest/net/wire.js";

export const MS = 1000 / 60;
export const chance = seed => { let n = seed * 104729 % 2147483647; return () => (n = n * 48271 % 2147483647) / 2147483647; };
export const world = id => new World(JSON.parse(readFileSync("game/zest/courses/" + id + ".json", "utf8")));
export const LINK = { rtt: 80, jitter: 20, loss: 0.01 };

/** When something sent at a time gets there. One stream: what is lost is sent again, and all behind it waits. */
export function link({ rtt, jitter, loss, datagrams = false }, rnd) {
    let last = 0;
    return at => {
        let due = at + rtt / 2 - Math.log(1 - rnd()) * jitter / 2;
        if (rnd() < loss) { if (datagrams) return null; due += 33 + 1.25 * rtt; }
        if (!datagrams) last = due = Math.max(due, last);
        return due;
    };
}

const TRICKS = ["peel-flip", "leaf-spin", "cedar-roll"];
/** Eight ways to ride, near enough in pace to stay in a pack. */
const TASTES = [
    [0, 0, 0.3, 0.5, TRICKS], [0.6, 1, 0.55, 0, []], [2.2, -2, 0.1, 0.1, ["leaf-spin"]], [1.5, 2.6, 0.35, 1, TRICKS], [1, -1.2, 0.45, 0.6, TRICKS], [0.4, 1.8, 0.25, 0.3, ["peel-flip"]], [1.8, 0.6, 0.15, 0.8, TRICKS], [0.8, -0.6, 0.6, 0.4, []]
].map(([drift, wide, boost, hops, tricks]) => ({ drift, wide, boost, hops, tricks, swift: 1 }));

/** A driver with thumbs: a key is down or up, looked at every 90 to 190 ms, and eased as input.js eases it. */
export class Thumbs extends Driver {
    constructor(seat, seed) { super(TASTES[seat], seed * 31 + seat * 7 + 1); this.rnd = chance(seed * 7919 + seat); this.key = this.eased = this.wait = this.stop = 0; this.gas = 1; }
    steer(...a) {
        const want = super.steer(...a);
        if (--this.wait <= 0) { this.wait = 5 + Math.floor(this.rnd() * 7); this.key = Math.abs(want.steer) < 0.22 ? 0 : Math.sign(want.steer); this.gas = want.throttle > 0.3 ? 1 : 0; this.stop = want.brake > 0.3 ? 1 : 0; }
        const rate = (this.key === 0 || Math.sign(this.key) !== Math.sign(this.eased) ? 9 : 5.5) * STEP;
        this.eased += Math.max(-rate, Math.min(rate, this.key - this.eased));
        const flying = a[0].craft.flying, trick = flying && (want.hop || Math.abs(want.steer) === 1), lift = want.hop && flying;
        return { steer: trick ? want.steer : this.eased, throttle: lift ? want.throttle : this.gas, brake: lift ? want.brake : this.stop, hop: want.hop, boost: want.boost, item: want.item };
    }
}

/** What a rider sends of his own craft. */
export function told(race, moved) {
    const { player: p, tick } = race;
    return { seat: p.seat, tick, body: pack(p.craft, { act: p.act, moved, shield: p.shield, travelled: p.travelled, food: race.items?.report(p) }) };
}

/** The same line, with nothing getting through between two times: what was sent meanwhile comes all at once. */
const stalled = (through, stalls) => at => { const due = through(at), stall = stalls.find(s => due > s.from && due < s.to); return due === null ? null : stall?.to ?? due; };

/**
 * One race on several screens at once. clocks are how many ms each is wrong by; each(tick, screens) runs after every
 * tick. The server passes on the newest of everybody every other tick, as the real one does, and
 * whatever is thrown at once, but for the part of it that spills. stalls: { who, way: "up" or
 * "down", from, to } in ms. asleep: { who, from, to }, when a screen draws nothing.
 */
export function together({ screens, link: how = LINK, clocks = [], ticks, seed = 5, stalls = [], asleep = null, spill = 0, each }) {
    const rnd = chance(seed), line = way => screens.map((_, i) => stalled(link(how, rnd), stalls.filter(s => s.who === i && s.way === way))), up = line("up"), down = line("down"), wrong = screens.map((_, i) => clocks[i] ?? 0);
    const mail = [], begin = screens[0].tick, moved = screens.map(() => -99);
    let held = new Map();
    for (let n = 1; n <= ticks; n++) {
        const now = n * MS;
        for (const m of mail.filter(m => m.at <= now).sort((a, b) => a.at - b.at)) {
            if (m.text) { const race = screens[m.to], racer = race.racers.find(r => r.seat === m.seat); if (racer?.guest) race.items?.caught(racer, m.text, m.now); }
            else if (m.to === undefined) { for (const craft of packet(m.bytes).crafts) if (!(held.get(craft.seat)?.tick >= craft.tick)) held.set(craft.seat, craft); }
            else for (const craft of packet(m.bytes).crafts) { const race = screens[m.to], racer = race.racers.find(r => r.seat === craft.seat); if (racer?.guest) post(racer, craft); }
        }
        for (let i = mail.length - 1; i >= 0; i--) if (mail[i].at <= now) mail.splice(i, 1);
        screens.forEach((race, i) => {
            if (asleep?.who === i && now > asleep.from && now < asleep.to) return;
            const due = begin + Math.floor((now + wrong[i]) / MS + 1e-6);
            read(race, due);
            while (race.tick < due) {
                // As net/missed.js has it.
                race.absent = due - race.tick > 30;
                race.step(REST);
                settle(race);
                race.heard = race.drain();
                if (race.heard.some(e => e.type === "recover" && e.racer === race.player)) moved[i] = race.tick;
                for (const e of race.heard) if (e.type === "throw" && e.racer === race.player && !(rnd() < spill)) {
                    const at = up[i](now);
                    if (at !== null) screens.forEach((_, to) => { const then = to === i ? null : down[to](at); if (then !== null) mail.push({ at: then, to, text: write(e.thing), seat: race.player.seat, now: race.tick }); });
                }
                if (race.tick % 2) continue;
                const at = up[i](now);
                if (at !== null) mail.push({ at, bytes: report({ world: 1, ack: 0, crafts: [told(race, race.tick - moved[i] < 10)] }) });
            }
        });
        if (n % 2 === 0) {
            screens.forEach((race, i) => {
                const crafts = [...held.values()].filter(c => c.seat !== race.player.seat), at = crafts.length ? down[i](now) : null;
                if (at !== null) mail.push({ at, to: i, bytes: report({ world: 1, ack: 0, crafts }) });
            });
            held = new Map();
        }
        each?.(n, screens);
    }
}
export const REST = { throttle: 0, brake: 0, steer: 0, hop: false, boost: false };

/** The same race as each of the riders has it. */
export const screens = (id, { count = 8, seed = 5, ...more } = {}) => Array.from({ length: count }, (_, mine) => new Race(world(id), {
    riders: Array.from({ length: count }, (_, seat) => ({ seat, name: "R" + seat, mine: seat === mine })), player: new Thumbs(mine, seed), tick: 1000, start: 1060, lastLap: null, ...more
}));
export const share = (list, part) => [...list].sort((a, b) => a - b)[Math.min(list.length - 1, Math.floor(list.length * part))];
