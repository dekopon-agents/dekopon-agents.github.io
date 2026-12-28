// Knowing where he is and getting him back to the water: the sand clock and the direction maths.
// North is -Z and east is +X, the same way up as the minimap. No three.js.

/** Ground this high above sea level is dry sand. Wet sand below it can still be ridden through. */
export const DRY = 0.35;
/** Seconds on dry sand for tricks before the warning, and the length of the count after it. */
export const GRACE = 3;
export const WARN = 3;
/** Metres from the racing line beyond which he is off the course. */
export const OFF = 30;

/** Time on dry sand so far. A hop over the sand holds the clock; anywhere else clears it. */
export function sandClock(time, { dry, flying }, dt) {
    if (!dry) return 0;
    return flying ? time : time + dt;
}

/** What to tell him about it: a count before he is moved, or in Free Ride just the way out. */
export function sandNotice(time, mode) {
    if (time <= GRACE) return null;
    if (mode === "free") return { prompt: true };
    return { count: Math.max(1, Math.ceil(GRACE + WARN - time)) };
}

/** Compass bearing in degrees of a step across the sea. */
export const bearing = (dx, dz) => (Math.atan2(dx, -dz) * 180 / Math.PI + 360) % 360;
/** The bearing a camera with this rotation looks along. */
export const headingOf = ({ x, y, z, w }) => bearing(-2 * (x * z + w * y), 2 * (x * x + y * y) - 1);

const POINTS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
export const cardinal = degrees => POINTS[Math.round(degrees / 45) & 7];

/** Where the compass points sit on a strip that shows 90 degrees either side: at runs -1 to 1. */
export function strip(degrees) {
    return POINTS.map((name, i) => ({ name, at: (((i * 45 - degrees) % 360 + 540) % 360 - 180) / 90 }));
}

/** Where to draw him on a map covering box: himself, or an arrow on the edge pointing out to him. */
export function onMap(x, z, { minX, minZ, maxX, maxZ }, pad = 0) {
    if (x >= minX && x <= maxX && z >= minZ && z <= maxZ) return { x, z, away: false, turn: 0 };
    const midX = (minX + maxX) / 2, midZ = (minZ + maxZ) / 2;
    const dx = x - midX, dz = z - midZ;
    const k = Math.min(1, ((maxX - minX) / 2 - pad) / Math.abs(dx), ((maxZ - minZ) / 2 - pad) / Math.abs(dz));
    const edge = { x: midX + dx * k, z: midZ + dz * k };
    return { ...edge, away: true, turn: Math.atan2(z - edge.z, x - edge.x) * 180 / Math.PI };
}

/** Seconds of riding against the course before he is told. */
export const AGAINST = 1;

/** Time spent riding against the course so far. Looking back, or a spin, doesn't count: only where he is going. */
export function wrongClock(time, { vx, vz }, yaw, dt) {
    const speed = Math.hypot(vx, vz), along = vx * Math.sin(yaw) + vz * Math.cos(yaw);
    if (speed < 3) return time;
    return along < -0.4 * speed ? time + dt : 0;
}

/** The way back to the racing line from beyond the edge, or round the right way on it. Null while he is fine.
 *  It leads a little further on than the nearest point, so following it turns him the right way too. */
export function wayBack(route, x, z, s, wrong = 0) {
    const near = route.nearest(x, z, s), lost = near.distance > OFF;
    if (!lost && wrong < AGAINST) return null;
    const to = route.at(near.s + 25);
    return { x: to.x, z: to.z, lost, distance: near.distance, point: cardinal(bearing(to.x - x, to.z - z)) };
}
