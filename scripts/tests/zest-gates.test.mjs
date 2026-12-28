import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";
import { HALF, gate } from "../../game/zest/render/gates.js";

const FROM = new URL("../../game/zest/courses/", import.meta.url), COURSES = readdirSync(FROM).filter(name => name.endsWith(".json")).map(name => JSON.parse(readFileSync(new URL(name, FROM))));

test("every course has a gate of its own that leaves the way through it clear", () => {
    const seen = new Set();
    for (const course of COURSES) {
        const { geometry, color } = gate(course), { position, bump, tone } = geometry.attributes, count = position.count;
        seen.add(count);
        assert.match(color, /^#[0-9a-f]{6}$/);
        assert.ok(geometry.index.count / 3 < 24000, course.id + " has " + geometry.index.count / 3 + " triangles");
        assert.ok(Object.keys(geometry.attributes).length <= 4, "with three for each copy, eight is all a graphics card need take");
        let own = 0;
        for (let i = 0; i < count; i++) {
            own += tone.getW(i) > 0;
            const x = position.getX(i) + bump.getX(i), y = position.getY(i) + bump.getY(i);
            if (Math.abs(x) < HALF - 3.5) assert.ok(y > 5.5, course.id + " has something in the way at " + x.toFixed(1) + ", " + y.toFixed(1));
        }
        assert.ok(own > 50, course.id + " has nothing to turn gold");
        geometry.dispose();
    }
    assert.equal(seen.size, COURSES.length);
});
