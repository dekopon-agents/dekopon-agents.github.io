import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import test from "node:test";
import { WATERS, SKIES, lookOf } from "../../game/zest/render/look.js";
import { raise } from "../../game/zest/sim/raise.js";
import { posts } from "../../game/zest/sim/garden.js";
import { World } from "../../game/zest/sim/world.js";
import { SONGS, placeOf } from "../../game/zest/music.js";

const folder = "game/zest/courses/";
const COURSES = readdirSync(folder).filter(name => name.endsWith(".json")).map(name => JSON.parse(readFileSync(folder + name, "utf8")));

test("a course that says nothing about its looks gets a plain day", () => {
    const { sky, water, ground, backdrop, weather, lights } = lookOf({});
    for (const [key, value] of Object.entries(SKIES.DAY)) assert.deepEqual(sky[key], value, key);
    for (const [key, value] of Object.entries(WATERS.bright)) assert.deepEqual(water[key], value, key);
    assert.equal(ground.snow, 0);
    assert.equal(water.mirror, 0);
    assert.equal(backdrop, null);
    assert.equal(weather.kind, null);
    assert.equal(lights, null);
});

test("a look can start from a named one and change part of it", () => {
    const { sky, water } = lookOf({ sky: { like: "DUSK", up: 12 }, water: { like: "gold", clear: 0.1 } });
    assert.equal(sky.up, 12);
    assert.equal(sky.zenith, SKIES.DUSK.zenith);
    assert.equal(water.clear, 0.1);
    assert.equal(water.deep, WATERS.gold.deep);
    assert.throws(() => lookOf({ sky: "NOON" }), /NOON/);
});

const light = color => [0.2126, 0.7152, 0.0722].reduce((sum, share, i) => sum + share * parseInt(color.slice(1 + i * 2, 3 + i * 2), 16) / 255, 0);

test("every course can be raced after dark, in a night of its own", () => {
    const seen = new Set();
    for (const course of COURSES) {
        const day = lookOf(course), night = lookOf(course, true);
        assert.ok(light(night.sky.zenith) < light(day.sky.zenith), course.id);
        // Deep blue, never black: the horizon has to show where the sea ends.
        assert.ok(light(night.sky.horizon) > 0.3 && light(night.sky.zenith) > 0.05, course.id);
        assert.ok(light(night.sky.horizon) - light(night.water.deep) > 0.15, course.id);
        assert.ok(night.sky.stars > 0 && night.lights.kind, course.id);
        assert.deepEqual([night.water.clear, night.water.chop], [day.water.clear, day.water.chop], course.id);
        seen.add(night.sky.middle + night.water.body);
    }
    assert.equal(seen.size, new Set(COURSES.map(course => lookOf(course).sky.middle + lookOf(course).water.body)).size);
});

test("a course's own pictures are in the game", () => {
    for (const course of COURSES) for (const dark of [false, true]) {
        const { sky, ground, backdrop } = lookOf(course, dark);
        for (const name of ["clouds-" + sky.clouds, ground.shore, ground.floor, ...backdrop ? ["far/" + backdrop.picture] : []]) assert.ok(existsSync("game/zest/assets/tex/" + name + ".webp"), course.id + ": " + name);
        // An odd number of cards would not meet where the ring closes.
        for (const { round, within = 180 } of backdrop?.cards ?? []) assert.ok(round % 2 === 0 || within * 2 < 360 / round, course.id);
    }
});

test("every course sounds like itself", () => {
    const bands = new Set(COURSES.map(({ id }) => SONGS[id].band));
    assert.equal(bands.size, COURSES.length);
    for (const { id } of COURSES) {
        assert.ok(placeOf(id), id);
        assert.equal(SONGS[id].lead.length, 64, id);
    }
});

test("what is moored or built beside the line stops him", () => {
    for (const course of COURSES) {
        const world = new World(course);
        const built = [...world.boats, ...(course.props ?? []).map(p => ({ ...p, yaw: (p.yaw ?? 0) * Math.PI / 180 }))].flatMap(posts);
        for (const { x, z, r } of built) assert.ok(world.rocks.some(rock => rock.x === x && rock.z === z && rock.r === r), course.id);
        // Nothing of it stands in the lane.
        for (const { x, z, r } of built) assert.ok(world.route.nearest(x, z).distance > r + 5, course.id + " at " + x + " " + z);
    }
});

test("a world put together from a worker's parts is the same world", () => {
    for (const course of COURSES) {
        const made = structuredClone(raise(course, 2)), built = new World(course, made), plain = new World(course);
        assert.deepEqual(built.garden, plain.garden, course.id);
        assert.deepEqual(built.solids, plain.solids, course.id);
        assert.deepEqual(built.terrain, plain.terrain, course.id);
        for (let s = 0; s < plain.route.length; s += 7) {
            const { x, z } = plain.route.at(s, s % 23 - 11);
            assert.equal(built.surface(x, z, s), plain.surface(x, z, s));
            assert.equal(built.room(x, z, s), plain.room(x, z, s));
        }
        const { positions, normals, index } = made.shape.ground;
        assert.equal(positions.length, normals.length);
        assert.ok(index.every(i => i < positions.length / 3), course.id);
    }
});
