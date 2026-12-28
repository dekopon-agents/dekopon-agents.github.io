import { setPiece } from "./finale.js";
import { Solids, garden, posts } from "./garden.js";
import { edges } from "./edges.js";
import { hoops, leg } from "./hoops.js";
import { Route } from "./route.js";
import { Terrain } from "./terrain.js";
import { Sea } from "./waves.js";
import { Way } from "./ways.js";

/** Pickups that come in strings, and how far apart they sit. */
const SPACING = 5;
/** Cedar arches: half the opening, and how far the model is scaled up to span it. */
export const ARCH = { half: 5.4, scale: 5.4 / 4.2 };
export const RAMP = { long: 8, wide: 5, high: 1.9 };
/** Red is passed on its right, yellow on its left. */
export const SIDE = { red: 1, yellow: -1 };

/** Metres to the side at which a wall is close. */
const BESIDE = 5.5;

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/** Everything on a course that the rules can touch, built from its JSON. */
export class World {
    /** made: the slow parts of the same course from sim/raise.js, worked out off the main thread. */
    constructor(course, made = {}) {
        this.course = course;
        this.route = new Route(course.route);
        this.terrain = new Terrain(course.land, made.land);
        this.sea = new Sea(course.waves, (x, z) => this.depth(x, z));
        const { route } = this;
        /** The engine builds by riding fast here, and buoys are only in the way or to be picked up. */
        this.flow = Boolean(course.flow);
        /** Stretches of fast water, along the course unless turned. */
        this.strips = (course.strips ?? []).map(({ s, offset = 0, turn = 0, x, z, yaw = 0, long = 14, wide = 5 }) => {
            const at = x === undefined ? route.at(s, offset) : { x, z, yaw: yaw * Math.PI / 180 }, way = at.yaw + turn * Math.PI / 180;
            return { x: at.x, z: at.z, yaw: way, sin: Math.sin(way), cos: Math.cos(way), long, wide, s, offset };
        });
        /** Shortcuts, there on every lap. */
        this.ways = (course.ways ?? []).map(way => new Way(this, way));
        this.falls = this.ways.map(way => way.falls).filter(Boolean);
        this.gates = [0.25, 0.5, 0.75, 1].map(f => f * route.length);
        this.ramps = (course.ramps ?? []).map(({ s, offset = 0, turn = 0, x, z, yaw = 0 }) => {
            const at = x === undefined ? route.at(s, offset) : { x, z, yaw: yaw * Math.PI / 180 };
            return { ...at, yaw: at.yaw + turn * Math.PI / 180, s, offset, ramp: true };
        });
        this.finale = setPiece(this);
        // Where he is free to choose his way they line the edges, and say nothing about which side to pass.
        this.buoys = (this.flow ? edges(this) : course.buoys.map(({ s, color, gap = 4.5 }) => ({ s, color, offset: -SIDE[color] * gap })))
            .sort((a, b) => a.s - b.s).map((b, id) => ({ ...b, id, side: SIDE[b.color], ...route.at(b.s, b.offset) }));
        for (const ramp of this.ramps) for (const key in RAMP) ramp[key] ??= RAMP[key];
        // A pair of flags at each quarter of the lap, as far apart as the course is wide, pulled in where the channel is narrow.
        this.adrift = (course.adrift ?? []).map(({ name, s, offset }) => ({ name, ...route.at(s, offset) }));
        if (!this.flow) for (const s of this.gates.slice(0, -1)) for (const side of [-1, 1]) {
            let offset = course.wide ?? 11, at = route.at(s, side * offset);
            while (offset > 7 && this.terrain.height(at.x, at.z) > -0.8) at = route.at(s, side * --offset);
            this.adrift.push({ name: side < 0 ? "checkpoint-left" : "checkpoint-right", ...at });
        }
        this.rocks = (course.rocks ?? []).map(r => ({ r: 2, ...r }));
        this.arches = (course.arches ?? []).map(({ s, offset = 0 }) => ({ s, ...route.at(s, offset) }));
        const standing = (course.props ?? []).filter(p => p.name === "cedar-arch").map(p => ({ ...p, yaw: (p.yaw ?? 0) * Math.PI / 180 }));
        for (const arch of [...this.arches, ...standing]) for (const side of [-1, 1])
            this.rocks.push({ x: arch.x - Math.cos(arch.yaw) * side * ARCH.half, z: arch.z + Math.sin(arch.yaw) * side * ARCH.half, r: 0.9, post: true });
        for (const { x, z, r } of course.props ?? []) if (r) this.rocks.push({ x, z, r, post: true });
        for (const prop of course.props ?? []) this.rocks.push(...posts({ ...prop, yaw: (prop.yaw ?? 0) * Math.PI / 180 }));
        // Moored beside the line, for the crowd to watch from.
        this.boats = (course.boats ?? []).map(({ name, s, offset, turn = 0 }) => { const at = route.at(s, offset); return { name, ...at, yaw: at.yaw + turn * Math.PI / 180 }; });
        for (const boat of this.boats) this.rocks.push(...posts(boat));
        this.zones = course.zones ?? [];
        this.pickups = [];
        for (const { kind, s, offset = 0, count = 1, lift = 0, x, z, sway = 0 } of course.pickups ?? []) for (let i = 0; i < count; i++) {
            const at = x === undefined ? route.at(s + i * SPACING, offset + sway * Math.sin(i / Math.max(1, count - 1) * Math.PI)) : { x, z, yaw: 0 };
            this.pickups.push({ id: this.pickups.length, kind, x: at.x, z: at.z, lift });
        }
        /** Buoys to pick up. */
        this.loose = this.pickups.filter(p => p.kind === "dekopon-seed").length;
        this.floats = (course.floats ?? []).map(({ kind, s, offset }, id) => ({ id, kind, ...route.at(s, this.flow ? Math.sign(offset) * 14 : offset) }));
        this.fans = course.fans ?? [];
        /** The arches he rides through, one after another. */
        this.hoops = hoops(this);
        // The buoys along the edges make way for the feet of the arches.
        if (this.flow) {
            const feet = this.hoops.flatMap(h => [leg(h, -h.half), leg(h, h.half)]);
            this.buoys = this.buoys.filter(b => !feet.some(p => Math.hypot(p.x - b.x, p.z - b.z) < 4)).map((b, id) => ({ ...b, id }));
        }
        /** Those that cost time when he rides past them. */
        this.marks = this.hoops.filter(h => !h.gold && !h.banner);
        this.garden = made.garden ?? garden(this);
        this.solids = new Solids(this);
    }

    /** Is he on fast water, and going its way? */
    rush({ x, z, vx, vz }) {
        for (const { x: sx, z: sz, sin, cos, long, wide } of this.strips) {
            const dx = x - sx, dz = z - sz;
            if (Math.abs(dx * sin + dz * cos) < long / 2 && Math.abs(dz * sin - dx * cos) < wide / 2 + 0.4 && vx * sin + vz * cos > 0.6 * Math.hypot(vx, vz)) return true;
        }
        return this.falls.some(f => f.height(x, z) > -Infinity && vx * f.sin + vz * f.cos > 0.6 * Math.hypot(vx, vz));
    }

    /** Is there rock within reach of either side of him? */
    beside(x, z, yaw) {
        for (const side of [-BESIDE, BESIDE]) {
            const px = x - Math.cos(yaw) * side, pz = z + Math.sin(yaw) * side;
            if (this.terrain.height(px, pz) > 1 || this.solids.top(px, pz) > 0.6) return true;
        }
        return false;
    }

    /** Is this under the blown-up rim of a pool? */
    covered(x, z) {
        const { path, r } = this.course.rim ?? { path: [] };
        return path.some(([ax, az], i) => {
            const [bx, bz] = path[(i + 1) % path.length], dx = bx - ax, dz = bz - az, k = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0, 1);
            return Math.hypot(ax + dx * k - x, az + dz * k - z) < r + 1;
        });
    }

    /** Water over the bed at the tide there is now. */
    depth(x, z) { return this.sea.level - this.terrain.height(x, z); }

    /** Sand the tide has just left is packed hard: 0 for sand that drags on a hull, 1 for sand that hardly does. */
    packed(x, z) { return this.sea.level > -0.05 ? 0 : clamp(-this.sea.level * 2.5, 0, 1) * clamp((0.3 - this.terrain.height(x, z)) / 0.3, 0, 1); }

    /** Height of whatever a hull would sit on: water, wet sand or a ramp. */
    surface(x, z, t) {
        let h = Math.max(this.sea.height(x, z, t), this.terrain.height(x, z) + 0.04);
        for (const ramp of this.ramps) h = Math.max(h, this.onRamp(ramp, x, z, t));
        for (const falls of this.falls) h = Math.max(h, falls.height(x, z));
        return this.finale?.floor ? Math.max(h, this.finale.floor(x, z)) : h;
    }

    /** Water between the surface and the first solid thing under it: a ramp, the vault's floor, a rock or the bed. */
    room(x, z, t) {
        let bed = Math.max(this.terrain.height(x, z), this.solids.top(x, z));
        for (const ramp of this.ramps) bed = Math.max(bed, this.onRamp(ramp, x, z, t));
        for (const falls of this.falls) bed = Math.max(bed, falls.height(x, z));
        if (this.finale?.floor) bed = Math.max(bed, this.finale.floor(x, z));
        return Math.max(0, this.sea.height(x, z, t) - bed);
    }

    /** Ramps are heavy: they ride the swell under their middle and stay level. */
    lift(ramp, t) { return this.sea.height(ramp.x, ramp.z, t) - (ramp.sunk ?? 0); }

    onRamp(ramp, x, z, t) {
        const dx = x - ramp.x, dz = z - ramp.z;
        if (Math.abs(dx) > ramp.long + 1 || Math.abs(dz) > ramp.long + 1) return -Infinity;
        const sin = Math.sin(ramp.yaw), cos = Math.cos(ramp.yaw);
        const along = dx * sin + dz * cos, across = -dx * cos + dz * sin;
        if (Math.abs(across) > ramp.wide / 2 || Math.abs(along) > ramp.long / 2) return -Infinity;
        return this.lift(ramp, t) + (along / ramp.long + 0.5) * (ramp.high + 0.25) - 0.25;
    }

    /** A clear spot on the line to put someone back, a little before s. */
    safe(s) {
        const at = this.route.at(s - 4);
        for (let back = 0; back < 40 && this.rocks.some(r => Math.hypot(r.x - at.x, r.z - at.z) < r.r + 4); back += 4) this.route.at(s - 4 - back, 0, at);
        return at;
    }
}
