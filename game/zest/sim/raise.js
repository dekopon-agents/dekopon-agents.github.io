import { mesh } from "./ground.js";
import { World } from "./world.js";

const bits = new DataView(new ArrayBuffer(4));
/** A height as the 16-bit number a GPU can blend between. */
function half(v) {
    bits.setFloat32(0, v);
    const all = bits.getUint32(0), power = (all >>> 23 & 255) - 112;
    return power <= 0 ? 0 : all >>> 16 & 0x8000 | power << 10 | all >>> 13 & 1023;
}

/** The ground as it is drawn: triangles on every step-th point of the grid, and the height map the sea's shader reads. */
export const shape = (terrain, step) => ({ ground: mesh(terrain, step), bed: Uint16Array.from(terrain.grid, half) });

/** Everything about a course that takes long to work out and is only numbers, so that a worker can do it and hand it over. */
export function raise(course, step) {
    const { terrain, garden } = new World(course), { grid, top } = terrain;
    return { land: { grid, top }, garden, shape: shape(terrain, step) };
}

/** What can be handed over instead of copied. */
export const parts = ({ land, shape: { ground, bed } }) => [land.grid.buffer, bed.buffer, ground.positions.buffer, ground.normals.buffer, ground.index.buffer];
