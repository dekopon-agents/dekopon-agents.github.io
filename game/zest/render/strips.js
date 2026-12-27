import * as THREE from "three/webgpu";
import { attribute, cameraProjectionMatrix, cameraViewMatrix, fract, mix, positionGeometry, saturate, smoothstep, texture, varying, uniform, vec2, vec3, vec4 } from "three/tsl";

/** Pieces across a strip and along it, metres from one arrow to the next, and how fast they run. */
const ACROSS = 6, ALONG = 28, APART = 3.6, PACE = 7;
/** The arrows and the light round them: warm, where everything else on the water is cool. */
const ARROW = new THREE.Color("#ff9a1f"), GLOW = new THREE.Color("#ffe07a");

/** Fast water: arrows of foam running along the surface the way it carries him. */
export class Strips {
    constructor({ maps, nodes, wake, colors }, list) {
        const geometry = new THREE.InstancedBufferGeometry(), positions = [], index = [];
        for (let i = 0; i <= ALONG; i++) for (let k = 0; k <= ACROSS; k++) positions.push(k / ACROSS - 0.5, i / ALONG - 0.5, 0);
        for (let i = 0; i < ALONG; i++) for (let k = 0; k < ACROSS; k++) {
            const a = i * (ACROSS + 1) + k, b = a + ACROSS + 1;
            index.push(a, a + 1, b, b, a + 1, b + 1);
        }
        geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
        geometry.setIndex(index);
        geometry.instanceCount = list.length;
        geometry.setAttribute("place", new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap(o => [o.x, o.z, o.sin, o.cos])), 4));
        geometry.setAttribute("span", new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap(o => [o.wide, o.long])), 2));
        const place = attribute("place", "vec4"), span = attribute("span", "vec2"), local = positionGeometry.xy.mul(span).toVar();
        const flat = vec2(place.x.add(local.y.mul(place.z)).sub(local.x.mul(place.w)), place.y.add(local.y.mul(place.w)).add(local.x.mul(place.z))).toVar();
        const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide });
        material.forceSinglePass = true;
        // Drawn a little nearer than it is, as the froth is, or far off the sea would cover it.
        const seen = cameraViewMatrix.mul(vec4(vec3(flat.x, nodes.surface(flat).x.add(wake.lift(flat)).add(0.02), flat.y), 1)).toVar(), drawn = cameraProjectionMatrix.mul(seen).toVar(), nearer = cameraProjectionMatrix.mul(vec4(seen.xy, seen.z.mul(0.985), 1));
        material.vertexNode = vec4(drawn.xy, nearer.z.div(nearer.w).mul(drawn.w), drawn.w);
        const at = varying(local), size = varying(span), side = at.x.abs().div(size.x.mul(0.5)), end = at.y.abs().div(size.y.mul(0.5));
        const lace = texture(maps.foam, at.mul(vec2(0.5, 0.3)).sub(vec2(0, nodes.time.mul(PACE * 0.3)))).r;
        // Each arrow is a band bent back at the sides.
        const run = fract(at.y.add(at.x.abs().mul(0.8)).sub(nodes.time.mul(PACE)).div(APART)), arrow = smoothstep(0.52, 0.60, run).mul(smoothstep(0.98, 0.93, run));
        const within = smoothstep(1.0, 0.82, side).mul(smoothstep(1.0, 0.8, end));
        // The foam eats into them, or they would look painted on.
        const mask = saturate(arrow.mul(smoothstep(0.15, 0.5, lace.oneMinus()).mul(0.45).add(0.50)).add(smoothstep(0.35, 0.8, lace).mul(0.45)).add(0.16)).mul(within);
        material.colorNode = mix(mix(uniform(GLOW), colors.foam, smoothstep(0.4, 0.8, lace)), uniform(ARROW), arrow);
        material.opacityNode = mask.mul(0.95);
        this.mesh = new THREE.Mesh(geometry, material);
        this.mesh.frustumCulled = false;
        this.mesh.renderOrder = 2;
    }

    dispose() {
        this.mesh.removeFromParent();
        this.mesh.geometry.dispose();
        this.mesh.material.dispose();
    }
}
