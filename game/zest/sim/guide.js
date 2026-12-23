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

/** Distance and direction back to where he left the racing line at s, or null while he is on the course. */
export function wayBack(route, x, z, s) {
    const near = route.nearest(x, z, s);
    if (near.distance <= OFF) return null;
    const to = route.at(near.s);
    return { x: to.x, z: to.z, distance: near.distance, point: cardinal(bearing(to.x - x, to.z - z)) };
}
