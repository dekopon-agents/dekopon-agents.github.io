import * as THREE from "three/webgpu";
import { attribute, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, exp, length, mix, positionGeometry, pow, saturate, smoothstep, texture, varying, vec2, vec3, vec4 } from "three/tsl";
import { shares } from "./emit.js";
import { mark } from "./props.js";

/** Pieces up the sheet, the most lengths of it drawn at once, and how many of them moving hulls leave for landings. */
const ROWS = 7, MOST = 384, LANDINGS = 96;
/** Half the width of the froth lying on the water along a sheet's foot. */
const APRON = 0.55;
/** Seconds between the lines of water a hull throws off, and metres of sheet to one repeat of the picture. */
const BEAT = 1 / 30, TILE = 1.8;
/** Seconds after it is thrown that the picture lies on it undistorted. */
const SPREAD = 0.28;
/** How soon the air stops it, per second. The shader falls by the same gravity as the drops. */
const DRAG = 1.3, GRAVITY = 9.81;

/**
 * Water thrown off an edge. It is a row of lines, each thrown from the waterline at its own moment: the foot of a line
 * hardly leaves the water, its tip flies. Joined up they make a sheet that grows out of the hull, bends over and falls.
 */
export class Edge {
    /** whose: the rider, or anything with a rank, 0 nearest the eye. */
    constructor(sheets, whose = NEAREST) {
        this.sheets = sheets;
        this.whose = whose;
        this.lines = [];
        this.last = null;
        this.wait = 0;
        this.beat = 1;
        this.at = Math.random() * 9;
    }

    /** The line leaving the hull now. foot and tip are velocities, thick how whole the sheet is. */
    put(dt, x, z, foot, tip, thick) {
        const { lines, last } = this;
        // As much of the picture as there will be water between this line's tip and the last one's in a moment.
        if (last) this.at += Math.hypot(x + tip[0] * SPREAD - last.x - last.tip[0] * (SPREAD + dt), z + tip[2] * SPREAD - last.z - last.tip[2] * (SPREAD + dt)) / TILE;
        this.wait -= dt;
        const now = line(x, z, foot, tip, lines.length ? thick : 0, this.at, -dt);
        this.last = now;
        // The newest line stays on the hull until the next one is due.
        if (this.wait > 1e-6 && lines.length > 1) lines[lines.length - 1] = now;
        else { lines.push(now); this.wait = Math.max(0, this.wait + BEAT * this.beat); }
        this.sheets.keep(this);
    }

    /** The hull has left the water: what is in the air flies on. */
    cut() {
        if (!this.lines.length) return;
        this.lines[this.lines.length - 1].thick = 0;
        this.sheets.free(this.lines, this.whose);
        this.sheets.edges.delete(this);
        this.lines = [];
        this.last = null;
        this.wait = 0;
    }
}

/** A sheet lasts until its tip is back in the water. */
const line = (x, z, foot, tip, thick, u, age = 0) => ({ x, z, foot, tip, thick, u, age, life: Math.max(0.12, tip[1] * 2 / GRAVITY * 1.02) });

const NEAREST = { rank: 0 };

export class Sheets {
    constructor({ map, foam, nodes, wake, colors }) {
        this.edges = new Set();
        this.loose = [];
        const geometry = new THREE.InstancedBufferGeometry(), positions = [], index = [];
        for (let i = 0; i <= ROWS; i++) positions.push(0, i / ROWS, 0, 1, i / ROWS, 0);
        for (let i = 0; i < ROWS; i++) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
        // Below zero is a strip flat on the water, from one side of the foot to the other.
        const strip = positions.length / 3;
        for (const y of [-1, -2, -3]) positions.push(0, y, 0, 1, y, 0);
        for (let i = 0; i < 2; i++) index.push(...[0, 1, 2, 1, 3, 2].map(k => strip + i * 2 + k));
        geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
        geometry.setIndex(index);
        this.data = new THREE.InstancedInterleavedBuffer(new Float32Array(MOST * 24), 24).setUsage(THREE.DynamicDrawUsage);
        // Each piece carries the line at either end of it.
        const ends = ["a", "b"].map((end, k) => ["spot", "foot", "tip"].map((name, i) => {
            geometry.setAttribute(end + name, new THREE.InterleavedBufferAttribute(this.data, 4, (k * 3 + i) * 4));
            return attribute(end + name, "vec4");
        }));
        geometry.instanceCount = 0;

        const up = positionGeometry.y.max(0), lies = positionGeometry.y.lessThan(-0.5), across = positionGeometry.y.add(2);
        const [one, two] = ends.map(([spot, foot, tip]) => {
            // spot: x, z, age, place in the picture. The spare ends of foot and tip hold how much of its life is gone and how thick it is.
            const age = spot.z, speed = mix(foot.xyz, tip.xyz, up).toVar(), gone = exp(age.mul(-DRAG)).oneMinus().div(DRAG);
            return {
                at: vec4(spot.xy.add(speed.xz.mul(gone)), speed.y.mul(gone).sub(age.mul(age).mul(GRAVITY / 2)), spot.w).toVar(), wear: vec2(foot.w, tip.w),
                aside: tip.xz.sub(foot.xz).add(0.0001).normalize().mul(APRON).mul(smoothstep(0, 0.35, age).mul(0.8).add(0.2)), tall: tip.y.mul(gone).sub(age.mul(age).mul(GRAVITY / 2))
            };
        });
        const side = positionGeometry.x, at = mix(one.at, two.at, side).toVar(), flat = at.xy.add(lies.select(mix(one.aside, two.aside, side).mul(across), vec2(0))).toVar();
        // Carried by the sea it came out of, so its foot is always in the water.
        const sea = nodes.surface(flat).x.add(wake.lift(flat));
        const place = vec3(flat.x, sea.add(lies.select(0.03, at.z.max(-0.04))), flat.y).toVar();
        const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide });
        material.forceSinglePass = true;
        material.vertexNode = cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(place, 1)));
        const wear = varying(mix(one.wear, two.wear, side)), high = varying(at.z), away = varying(length(cameraPosition.sub(place)));
        // Its foot tears into tongues and strings before it reaches the water, higher up the taller it stands.
        const tear = varying(mix(one.tall, two.tall, side).mul(0.34).clamp(0.05, 0.55)), flatly = varying(lies.select(1, 0)), over = varying(across);
        const paint = texture(map, varying(vec2(at.w, up.mul(0.97).add(0.015))));
        // It opens into holes, strings and beads as it goes, and the tip goes first.
        const level = wear.y.mul(pow(wear.x.mul(1.18).min(1), 1.5).oneMinus()).oneMinus();
        // Seen close, the big holes have small ones in them.
        const fine = texture(map, varying(vec2(at.w.mul(3.1).add(0.7), up.mul(2.3)))).g.sub(0.6);
        const broad = texture(map, varying(vec2(at.w.mul(0.37).add(0.4), up.mul(0.6).add(0.2)))).g;
        const torn = smoothstep(1.0, 0.0, high.div(tear).add(broad.sub(0.55).mul(1.3)).add(fine.mul(1.1)));
        const left = paint.r.add(fine.mul(wear.x.mul(0.5).add(0.14))).sub(level).sub(torn.mul(0.95));
        // White where it is thick and churned, glassy where it is stretched thin.
        const lit = smoothstep(0.32, 0.74, paint.g.mul(0.48).add(broad.mul(0.42)).add(fine.mul(0.35)).add(0.04)).mul(smoothstep(0.02, 0.30, left).mul(0.6).add(0.4)).toVar();
        // What falls from it lies along the foot as lace, thickest in the middle, and goes when it does.
        const lace = texture(foam, varying(flat.mul(1 / 1.7))), much = over.abs().oneMinus().mul(wear.y.min(1)).mul(smoothstep(0.0, 0.14, wear.x)).mul(smoothstep(1.0, 0.55, wear.x)).toVar();
        const froth = smoothstep(much.oneMinus(), much.oneMinus().add(0.24), lace.r.mul(0.7).add(lace.b.mul(0.3))).mul(smoothstep(0.03, 0.25, much));
        material.colorNode = mix(mix(mix(mix(colors.crest, colors.off, 0.5), colors.foam, 0.42), colors.foam.mul(1.04), lit), colors.foam, flatly);
        // Close to the eye its edges are soft, further off they are crisp.
        material.opacityNode = mix(smoothstep(0.0, mix(0.34, 0.17, smoothstep(1.8, 5.5, away)), left).mul(lit.mul(0.4).add(0.6)).mul(smoothstep(-0.02, 0.05, high)).mul(smoothstep(0.9, 2.2, away)).mul(smoothstep(1.0, 0.85, wear.x)), froth.mul(0.92), flatly);
        this.mesh = new THREE.Mesh(geometry, material);
        this.mesh.frustumCulled = false;
        this.mesh.renderOrder = 3;
        this.mesh.visible = false;
    }

    keep(edge) { this.edges.add(edge); }

    free(lines, whose = NEAREST) { if (lines.length > 1) this.loose.push(Object.assign(lines, { whose })); }

    /** A whole sheet at once: rows of { x, z, foot, tip, thick }, side by side. */
    burst(rows, whose) {
        let u = Math.random() * 9;
        this.free(rows.map((row, i) => {
            if (i) u += Math.max(0.1, Math.hypot(row.x - rows[i - 1].x, row.z - rows[i - 1].z) * 1.6) / TILE;
            return line(row.x, row.z, row.foot, row.tip, row.thick, u);
        }), whose);
    }

    update(dt) {
        const { data } = this, { array } = data;
        let count = 0;
        const age = lines => {
            for (const l of lines) l.age += dt;
            // Oldest first, so only the front of the row is ever done.
            while (lines.length > 1 && lines[0].age >= lines[0].life && lines[1].age >= lines[1].life) lines.shift();
            return lines;
        };
        // What has to go is what left the hull longest ago.
        const draw = (lines, most) => {
            for (let i = Math.max(1, lines.length - most); i < lines.length; i++) {
                const a = lines[i - 1], b = lines[i];
                if (a.age >= a.life && b.age >= b.life) continue;
                pack(array, count * 24, a);
                pack(array, count * 24 + 12, b);
                count++;
            }
        };
        const near = (a, b) => a.whose.rank - b.whose.rank, long = lines => lines.length - 1;
        const edges = [...this.edges].sort(near), loose = this.loose.sort(near), riders = [...new Set(edges.map(e => e.whose))];
        for (const { lines } of edges) age(lines);
        this.loose = loose.filter(lines => age(lines).some(l => l.age < l.life));
        const kept = Math.min(LANDINGS, this.loose.reduce((sum, lines) => sum + long(lines), 0));
        const wants = riders.map(who => edges.filter(e => e.whose === who).map(e => long(e.lines))), got = shares(wants.map(w => w.reduce((a, b) => a + b, 0)), MOST - kept);
        riders.forEach((who, i) => {
            const each = shares(wants[i], got[i]);
            edges.filter(e => e.whose === who).forEach((e, k) => draw(e.lines, each[k]));
        });
        // The nearest landings first, in all that is left.
        for (const lines of this.loose) if (count < MOST) draw(lines, MOST - count);
        this.mesh.geometry.instanceCount = count;
        this.mesh.visible = count > 0;
        if (count) mark(data, 0, count * 24);
    }

    clear() {
        for (const edge of this.edges) { edge.lines = []; edge.last = null; }
        this.edges.clear();
        this.loose = [];
        this.mesh.visible = false;
    }
}

function pack(out, i, { x, z, foot, tip, thick, u, age, life }) {
    out[i] = x; out[i + 1] = z; out[i + 2] = age; out[i + 3] = u;
    out[i + 4] = foot[0]; out[i + 5] = foot[1]; out[i + 6] = foot[2]; out[i + 7] = Math.min(1, age / life);
    out[i + 8] = tip[0]; out[i + 9] = tip[1]; out[i + 10] = tip[2]; out[i + 11] = thick;
}
