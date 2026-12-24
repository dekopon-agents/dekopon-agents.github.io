import * as THREE from "three/webgpu";
import { Fn, If, Loop, abs, cameraPosition, dot, exp, max, saturate, smoothstep, uniform, uniformArray, vec3 } from "three/tsl";

/** How many lamps can light their surroundings at once. The nearest ones do. */
export const LAMPS = 6;

/** 0 by day, 1 after dark. Everything that needs to know reads this one number, so dusk costs no new shaders. */
export const dark = uniform(0);
/** The beam ahead of the player's own craft. */
export const torch = { at: uniform(new THREE.Vector3()), toward: uniform(new THREE.Vector3(0, 0, 1)) };
export const lamps = {
    places: uniformArray(Array.from({ length: LAMPS }, () => new THREE.Vector4())),
    colors: uniformArray(Array.from({ length: LAMPS }, () => new THREE.Vector4()))
};

/** One more, by day as well, for gold that lights itself. */
export const hoard = { at: uniform(new THREE.Vector3()), power: uniform(0) };

/** Nothing further from the eye than this is lit: lamps go out before it, and the beam has faded. */
const DARKNESS = 116;
const close = p => { const d = p.sub(cameraPosition); return dot(d, d).lessThan(DARKNESS * DARKNESS); };
/** The beam ahead of the player. */
const beam = p => {
    const d = p.sub(torch.at), ahead = d.x.mul(torch.toward.x).add(d.z.mul(torch.toward.z)), aside = abs(d.x.mul(torch.toward.z).sub(d.z.mul(torch.toward.x)));
    const wide = ahead.mul(0.36).add(1.1);
    return vec3(1.0, 0.90, 0.70).mul(smoothstep(wide, wide.mul(0.25), aside).mul(smoothstep(0.2, 4, ahead)).mul(exp(ahead.mul(-0.045))));
};
/** What a lamp this far off, squared, still gives. */
const fall = square => { const near = saturate(square.mul(-0.033).add(1)); return near.mul(near).mul(near); };
const gold = p => {
    const off = p.sub(hoard.at), far = dot(off, off);
    return vec3(1.0, 0.53, 0.07).mul(hoard.power).mul(smoothstep(700, 60, far)).div(far.mul(0.25).add(1));
};

/** Light that lamps and the beam throw on whatever is at p. Real lights would cost every material more, day and night. */
export const thrown = Fn(([p]) => {
    const sum = vec3(0).toVar();
    If(dark.greaterThan(0).and(close(p)), () => {
        sum.assign(beam(p));
        Loop(LAMPS, ({ i }) => {
            const at = lamps.places.element(i), off = p.sub(at.xyz);
            sum.addAssign(lamps.colors.element(i).rgb.mul(at.w.mul(fall(dot(off, off)))));
        });
    });
    If(hoard.power.greaterThan(0), () => { sum.addAssign(gold(p)); });
    return sum;
});

/** The same on water of a colour, and the lamps themselves mirrored in it toward ray. One loop does both: water fills the frame. */
export const afloat = Fn(([p, ray, paint]) => {
    const sum = vec3(0).toVar();
    If(close(p), () => {
        sum.assign(beam(p).add(gold(p)).mul(paint));
        Loop(LAMPS, ({ i }) => {
            const at = lamps.places.element(i), to = at.xyz.sub(p).toVar(), square = dot(to, to).toVar(), along = max(dot(ray, to), 0);
            const lobe = saturate(along.mul(along).div(square).oneMinus().mul(-23).add(1));
            sum.addAssign(lamps.colors.element(i).rgb.mul(paint.mul(at.w.mul(fall(square))).add(at.w.min(1).mul(lobe).mul(lobe).mul(lobe).mul(1.1))));
        });
    });
    return sum;
});
