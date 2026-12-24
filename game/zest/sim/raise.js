import { mesh, meshing } from "./ground.js";
import { planting } from "./garden.js";
import { run, survey } from "./terrain.js";
import { World } from "./world.js";

const bits = new DataView(new ArrayBuffer(4));
/** A height as the 16-bit number a GPU can blend between. */
function half(v) {
    bits.setFloat32(0, v);
    const all = bits.getUint32(0), power = (all >>> 23 & 255) - 112;
    return power <= 0 ? 0 : all >>> 16 & 0x8000 | power << 10 | all >>> 13 & 1023;
}

/** The ground as it is drawn: triangles on every step-th point of the grid, and the height map the sea's shader reads. */
export const shape = (terrain, step) => ({ ground: mesh(terrain, step), bed: bed(terrain) });
const bed = terrain => Uint16Array.from(terrain.grid, half);

/** Everything about a course that takes long to work out and is only numbers, so that a worker can do it and hand it over. */
export const raise = (course, step) => run(raising(course, step));

/** The same in many short steps, for a page that has to do it itself. */
export function* raising(course, step) {
    const land = yield* survey(course.land), world = new World(course, { land, garden: [] }), { terrain } = world;
    yield;
    const garden = yield* planting(world), ground = yield* meshing(terrain, step);
    return { land, garden, shape: { ground, bed: bed(terrain) } };
}

/** What can be handed over instead of copied. */
export const parts = ({ land, shape: { ground, bed } }) => [land.grid.buffer, bed.buffer, ground.positions.buffer, ground.normals.buffer, ground.index.buffer];
