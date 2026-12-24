// The sea as a height field. Physics, rivals and launches read it here; render/water.js mirrors it on
// the GPU from the same packed numbers, and tests/zest.spec.js checks that the two agree.

export const SWELLS = 4;
const GRAVITY = 9.81;
/** What a breaker is if its course says no more. */
const ROLLER = {
    every: 26, width: 60, run: 182, crest: 5, speed: 7, height: 3.5, curl: 1,
    // How sharply its front falls away and how sharply its back does, and the share of half its width that stands at full height.
    face: 9, back: 0.22, full: 0.6,
    // Where on the face its lip leaves it, in crest lengths, and how far it is thrown.
    lip: 0.3, throw: 1,
    // Metres over which it rises and dies at the ends of its run, how far along its crest it breaks for every metre it comes on, and seconds it runs behind the clock.
    rise: 24, peel: 0, late: 0,
    // Its crest line snakes: metres to each side, metres from bend to bend along the crest, and how fast the bends run along it.
    snake: 0, bend: 80, slither: 6,
    // Small where one end of the course meets it: { from, to, least }, in metres along the crest, and the share of its height it starts with.
    grows: null,
    // How unevenly it breaks along its crest, 0 to 1. For the eye only.
    ragged: 0,
    // What it does for whoever stays on it, or null.
    surf: null
};
/** Riding a wave: the speed it carries him at and how much of his own on top of that; how far in front of the crest is best, how
 *  far either side of that is as good, where the good of it ends and how much of it there is on the rest of the face; and how
 *  firmly it pushes him on ahead of it, holds him back and drives him along. */
const SURF = { pace: 24, more: 0.5, best: 3.4, room: 1.5, foot: 9.5, plain: 0.55, hold: 6, slip: 1, loose: 0.5, reach: 2.5, trim: 1.2, calm: 0.5, push: 10 };

/** Average of 2*((1+sin)/2)^s over a cycle, so sharpened crests still sit around sea level. */
function centre(sharp) {
    let sum = 0;
    for (let i = 0; i < 256; i++) sum += 2 * ((1 + Math.sin(i / 128 * Math.PI)) / 2) ** sharp;
    return sum / 256;
}

/**
 * Course wave settings to flat numbers.
 * swell: { from: compass degrees it travels toward, length, height, sharp }
 * roller: { x, z, toward, height, width, run, crest, every, speed, curl } is a train of big breakers
 * crossing a patch of sea width wide and run long, one passing any point every so many seconds.
 * How to make one that can be surfed is in courses/WAVES.md.
 * shoal: depth in metres where waves reach full height, so water near a beach stays calm.
 */
export function pack({ swells = [], roller, shoal = 3.2 } = {}) {
    const packed = { swells: [], roller: null, shoal };
    for (let i = 0; i < SWELLS; i++) {
        const { toward = 0, length = 20, height = 0, sharp = 1.6, phase = i * 1.7, pace = 1 } = swells[i] ?? {};
        const k = 2 * Math.PI / length;
        const angle = toward * Math.PI / 180;
        packed.swells.push({
            kx: Math.sin(angle) * k, kz: Math.cos(angle) * k,
            omega: Math.sqrt(GRAVITY * k) * pace, phase,
            amp: height / 2, sharp, mean: centre(sharp)
        });
    }
    if (roller) {
        const angle = roller.toward * Math.PI / 180;
        const r = packed.roller = { ...ROLLER, ...roller, dx: Math.sin(angle), dz: Math.cos(angle) };
        r.apart = r.every * r.speed;
        r.turn = 2 * Math.PI / r.bend;
        r.surf = r.surf && { ...SURF, ...r.surf };
        r.grows ??= { from: -2e6, to: -1e6, least: 1 };
    }
    return packed;
}

const smooth = (a, b, x) => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
};

/** Slow drift that groups waves into sets. */
export const grouping = (x, z, t) => 0.76 + 0.24 * Math.sin(x * 0.021 + z * 0.017 + t * 0.11);

export class Sea {
    /** depthAt(x, z) is how much water stands over the bed; waves die in the shallows. */
    constructor(waves, depthAt = () => 30) {
        this.waves = pack(waves);
        /** How far the tide has moved the whole sea, in metres. */
        this.level = 0;
        this.depthAt = depthAt;
    }

    /** Distance ahead of the nearest breaker's crest line, how tall breakers stand at a point (0 to 1), and how far that one has come, its bends aside. */
    rollerAt(x, z, t) {
        const r = this.waves.roller;
        if (!r) return null;
        const px = x - r.x, pz = z - r.z;
        const along = px * r.dx + pz * r.dz;
        const across = px * r.dz - pz * r.dx;
        const aside = r.snake * Math.sin((across - t * r.slither) * r.turn), behind = along - aside - (t - r.late) * r.speed + r.apart;
        const gap = behind - Math.floor(behind / r.apart) * r.apart - r.apart / 2;
        const front = along - aside - gap, up = 1 - smooth(r.run / 2 - r.rise, r.run / 2, Math.abs(front));
        const { from, to, least } = r.grows, grown = least + (1 - least) * smooth(from, to, across);
        return { gap, across, front, up, strength: up * grown * (1 - smooth(r.width * r.full / 2, r.width * 0.5, Math.abs(across - r.peel * front))) };
    }

    /** How good a place on a wave this is to surf: 1 on its best line, some of that on the rest of its face, 0 behind it, at its foot and off its ends. */
    lift({ gap, strength }) {
        const { surf } = this.waves.roller;
        if (!surf) return 0;
        const { best, room, foot, plain } = surf, near = 1 - smooth(room, room * 2.2, Math.abs(gap - best));
        return strength * smooth(-1.2, 0.4, gap) * (1 - smooth(best + 1.5, foot, gap)) * (plain + (1 - plain) * near);
    }

    /** How well a wave holds on to him here: over all of its face, and a little behind the crest, so that whoever nearly has it gets it. */
    grip({ gap, strength }) {
        const { surf } = this.waves.roller;
        return strength * smooth(-surf.reach - 1, -surf.reach, gap) * (1 - smooth(surf.best + 1.5, surf.foot, gap));
    }

    /** The heading that keeps him where he is best on the face at his pace, along the crest the way he is going. */
    trim({ gap }, yaw, pace) {
        const { surf, speed, dx, dz } = this.waves.roller, on = Math.asin(Math.max(-0.9, Math.min(0.9, (speed + (surf.best - gap) * 0.7) / pace)));
        const crest = Math.atan2(dx, dz) + Math.PI / 2 * (Math.sin(yaw) * dz - Math.cos(yaw) * dx > 0 ? 1 : -1);
        return crest + on * (Math.sin(crest) * dz - Math.cos(crest) * dx > 0 ? -1 : 1);
    }

    /** Whether a wave to surf goes by here without him: 1 behind it, on the flat before it or past its ends, 0 on its face or where there is none. */
    beside(x, z, t) {
        if (!this.waves.roller?.surf) return 0;
        const at = this.rollerAt(x, z, t);
        return at.up * (1 - Math.min(1, this.lift(at) * 2));
    }

    /** How far to the right of a line to be for the best of the wave at a time, as near as can be to where he is now, or null where there is none. at: { x, z, yaw } on the line. */
    ridden(at, t, now = 0, more = 0) {
        const r = this.waves.roller, { gap, up, across, front } = this.rollerAt(at.x, at.z, t);
        if (up < 0.5 || Math.abs(across - r.peel * front) > r.width) return null;
        const toward = r.dz * Math.sin(at.yaw) - r.dx * Math.cos(at.yaw), offset = (r.surf.best + more - gap) / toward, apart = Math.abs(r.apart / toward);
        return offset + Math.round((now - offset) / apart) * apart;
    }

    height(x, z, t) {
        let h = 0;
        for (const s of this.waves.swells) {
            if (!s.amp) continue;
            const crest = (1 + Math.sin(s.kx * x + s.kz * z - s.omega * t + s.phase)) / 2;
            h += s.amp * (2 * crest ** s.sharp - s.mean);
        }
        h *= grouping(x, z, t);
        const roller = this.rollerAt(x, z, t);
        if (roller?.strength) {
            const { height, crest, face, back } = this.waves.roller;
            const u = roller.gap / crest;
            h += height * roller.strength * (u < 0 ? Math.exp(-u * u * back) : (1 + u * u * face) ** -1.3);
        }
        return h * smooth(0.15, this.waves.shoal, this.depthAt(x, z)) + this.level;
    }

    /** Height, slope along x and z, and how fast the surface is rising. */
    sample(x, z, t, out = {}) {
        const e = 0.25;
        out.height = this.height(x, z, t);
        out.slopeX = (this.height(x + e, z, t) - this.height(x - e, z, t)) / (2 * e);
        out.slopeZ = (this.height(x, z + e, t) - this.height(x, z - e, t)) / (2 * e);
        out.rise = (this.height(x, z, t + 0.03) - this.height(x, z, t - 0.03)) / 0.06;
        return out;
    }
}
