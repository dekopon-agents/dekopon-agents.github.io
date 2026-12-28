// Buoys down both edges of the course, red on his left and yellow on his right, so that its shape can be read from far off.
// None stands anywhere else. No three.js.

/** Metres from the line to the edge, and the least where a channel is narrow. */
export const OUT = 19, LEAST = 10;
/** Metres from one to the next on a straight, and round a sharp bend. */
const FAR = 26, NEAR = 15;

/** Every place for one: { s, color, offset }. */
export function edges(world) {
    const { route, terrain, course, ways, ramps, strips, finale } = world, list = [], rocks = [...(course.rocks ?? []), ...(course.props ?? []).filter(p => p.r)];
    const free = (p, out) => terrain.height(p.x, p.z) < -1.4 && route.nearest(p.x, p.z).distance > out - 1.5
        && !rocks.some(r => Math.hypot(r.x - p.x, r.z - p.z) < (r.r ?? 2) + 2.5) && !ramps.some(r => Math.hypot(r.x - p.x, r.z - p.z) < 11) && !strips.some(o => Math.hypot(o.x - p.x, o.z - p.z) < o.long / 2 + 2)
        && !ways.some(way => { const on = way.on(p.x, p.z); return on.off < way.wide + 3; }) && !(finale?.long && finale.path && finale.on(p).off < (finale.wide ?? 8) + 3);
    for (const [color, side] of [["red", -1], ["yellow", 1]]) for (let s = 14; s < route.length - 10;) {
        const bend = Math.abs(Math.atan2(Math.sin(route.at(s + 10).yaw - route.at(s - 10).yaw), Math.cos(route.at(s + 10).yaw - route.at(s - 10).yaw)));
        for (let out = OUT; out >= LEAST; out--) {
            const p = route.at(s, side * out);
            if (!free(p, out)) continue;
            // On the inside of a bend they would crowd together.
            if (!list.some(b => Math.hypot(b.x - p.x, b.z - p.z) < 11)) list.push({ s, color, offset: side * out, x: p.x, z: p.z });
            break;
        }
        s += FAR + (NEAR - FAR) * Math.min(1, bend / 0.6);
    }
    return list;
}
