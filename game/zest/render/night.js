import * as THREE from "three/webgpu";
import { Fn, If, Loop, abs, dot, exp, max, saturate, smoothstep, uniform, uniformArray, vec3 } from "three/tsl";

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

/** Light that lamps and the beam throw on whatever is at p. Real lights would cost every material more, day and night. */
export const thrown = Fn(([p]) => {
    const sum = vec3(0).toVar();
    If(dark.greaterThan(0), () => {
        const d = p.sub(torch.at), ahead = d.x.mul(torch.toward.x).add(d.z.mul(torch.toward.z)), aside = abs(d.x.mul(torch.toward.z).sub(d.z.mul(torch.toward.x)));
        const wide = ahead.mul(0.36).add(1.1);
        sum.assign(vec3(1.0, 0.90, 0.70).mul(smoothstep(wide, wide.mul(0.25), aside).mul(smoothstep(0.2, 4, ahead)).mul(exp(ahead.mul(-0.045)))));
        Loop(LAMPS, ({ i }) => {
            const at = lamps.places.element(i), off = p.sub(at.xyz);
            const near = saturate(dot(off, off).mul(-0.033).add(1));
            sum.addAssign(lamps.colors.element(i).rgb.mul(at.w.mul(near).mul(near).mul(near)));
        });
    });
    If(hoard.power.greaterThan(0), () => {
        const off = p.sub(hoard.at), far = dot(off, off);
        sum.addAssign(vec3(1.0, 0.53, 0.07).mul(hoard.power).mul(smoothstep(700, 60, far)).div(far.mul(0.25).add(1)));
    });
    return sum;
});

/** The lamps themselves, mirrored in water that reflects toward ray. */
export const mirrored = Fn(([p, ray]) => {
    const sum = vec3(0).toVar();
    If(dark.greaterThan(0), () => {
        Loop(LAMPS, ({ i }) => {
            // A tight highlight from squares alone: every dot of water asks this of every lamp.
            const at = lamps.places.element(i), to = at.xyz.sub(p), along = max(dot(ray, to), 0);
            const near = saturate(along.mul(along).div(dot(to, to)).oneMinus().mul(-23).add(1));
            sum.addAssign(lamps.colors.element(i).rgb.mul(at.w.min(1).mul(near).mul(near).mul(near)));
        });
    });
    return sum;
});
