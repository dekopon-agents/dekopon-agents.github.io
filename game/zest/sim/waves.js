// The sea as a height field. Physics, rivals and launches read it here; render/water.js mirrors it on
// the GPU from the same packed numbers, and tests/zest.spec.js checks that the two agree.

export const SWELLS = 4;
const GRAVITY = 9.81;
/** How sharply the front of the breaker falls away; the back is a long gentle slope. */
export const ROLLER_FACE = 9;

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
        const r = packed.roller = { every: 26, width: 60, run: 182, crest: 5, speed: 7, height: 3.5, curl: 1, ...roller, dx: Math.sin(angle), dz: Math.cos(angle) };
        r.apart = r.every * r.speed;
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
        /** How high the swells run, against how the course has them. */
        this.swell = 1;
        this.depthAt = depthAt;
    }

    /** Distance ahead of the nearest breaker's crest line, and how tall breakers stand at a point (0 to 1). */
    rollerAt(x, z, t) {
        const r = this.waves.roller;
        if (!r) return null;
        const px = x - r.x, pz = z - r.z;
        const along = px * r.dx + pz * r.dz;
        const across = px * r.dz - pz * r.dx;
        const behind = along - t * r.speed + r.apart;
        const gap = behind - Math.floor(behind / r.apart) * r.apart - r.apart / 2;
        const strength = (1 - smooth(r.width * 0.30, r.width * 0.5, Math.abs(across))) * (1 - smooth(r.run / 2 - 24, r.run / 2, Math.abs(along - gap)));
        return { gap, across, strength, front: along - gap };
    }

    height(x, z, t) {
        let h = 0;
        for (const s of this.waves.swells) {
            if (!s.amp) continue;
            const crest = (1 + Math.sin(s.kx * x + s.kz * z - s.omega * t + s.phase)) / 2;
            h += s.amp * (2 * crest ** s.sharp - s.mean);
        }
        h *= grouping(x, z, t) * this.swell;
        const roller = this.rollerAt(x, z, t);
        if (roller?.strength) {
            const { height, crest } = this.waves.roller;
            const u = roller.gap / crest;
            h += height * roller.strength * (u < 0 ? Math.exp(-u * u * 0.22) : (1 + u * u * ROLLER_FACE) ** -1.3);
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
