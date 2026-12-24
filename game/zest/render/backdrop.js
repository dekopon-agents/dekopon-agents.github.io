import * as THREE from "three/webgpu";
import { Fn, If, abs, atan, cameraPosition, clamp, dot, float, fract, length, max, mix, normalize, positionWorld, smoothstep, texture, uniform, vec2, vec3, vec4 } from "three/tsl";

/** The most cards a picture holds, one above the other with the furthest on top, and one that isn't there: too far up for anybody to look. */
export const CARDS = 3;
const NONE = { round: 2, high: 0.01, lift: -10 };
/** Where the cards hang, far enough out that nothing on a map reaches them, and how far under the horizon they go. */
const AWAY = 1300, UNDER = 24, RAD = Math.PI / 180;

/** Painted land behind the map: three cards, one behind the other, drawn as one. Water asks the same function what it mirrors. */
export class Backdrop {
    constructor(sky) {
        const blank = new THREE.DataTexture(new Uint8Array(4), 1, 1);
        blank.colorSpace = THREE.SRGBColorSpace;
        blank.needsUpdate = true;
        this.blank = blank;
        this.on = uniform(0);
        /** Nothing is painted in directions that rise more steeply than this. */
        this.top = uniform(0);
        this.tint = uniform(new THREE.Color());
        this.mist = uniform(0);
        /** How many the picture out there holds. */
        this.strips = uniform(CARDS);
        /** size: how often the card goes round, how high it stands, how much sky colour lies over it, how far off the water its foot is. turn: how far round the first copy starts, in turns of the picture. shift: how far off its middle the eye is. stand: the compass direction it stands in, and the cosines of how far round from there it has sunk and is whole. */
        this.cards = Array.from({ length: CARDS }, () => ({ size: uniform(new THREE.Vector4(2, 0.1, 0, 0)), turn: uniform(0), shift: uniform(new THREE.Vector2()), stand: uniform(new THREE.Vector4(0, 1, -3, -2)), radius: 1, still: 1 }));
        const sheet = this.sheet = texture(blank);
        /** What stands in a direction: colour already multiplied by how much of it there is. soft picks a smaller copy. */
        this.toward = (ray, soft) => {
            const flat = length(ray.xz).max(0.001), way = ray.xz.div(flat), rise = ray.y.div(flat), out = vec4(0).toVar(), air = sky.color(normalize(vec3(ray.x, ray.y.max(0.02), ray.z)));
            this.cards.forEach(({ size, turn, shift, stand }, i) => {
                const near = float(1).sub(shift.x.mul(way.x).add(shift.y.mul(way.y))), at = way.mul(near).add(shift), sunk = smoothstep(stand.w, stand.z, dot(way, stand.xy)), high = rise.mul(near).sub(size.w).div(size.y).add(sunk);
                // Every other copy is turned round, so their edges always meet.
                const along = abs(fract(atan(at.x, at.y).div(Math.PI * 4).mul(size.x).sub(turn)).mul(2).sub(1));
                const picture = sheet.sample(vec2(along.mul(0.998).add(0.001), clamp(high, 0.004, 0.996).sub(i + 1).add(this.strips).div(this.strips))).level(soft);
                const there = picture.a.mul(smoothstep(1.0, 0.985, high));
                const paint = mix(picture.rgb.mul(this.tint), air, max(size.z, this.mist.mul(smoothstep(0.7, -0.1, high)).mul(0.9 - i * 0.15)));
                out.assign(vec4(mix(out.rgb, paint, there), max(out.a, there)));
            });
            return out;
        };
        const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, side: THREE.BackSide });
        const seen = Fn(() => {
            const out = vec4(0).toVar();
            If(this.on.greaterThan(0), () => { out.assign(this.toward(normalize(positionWorld.sub(cameraPosition)), float(0))); });
            return out;
        })();
        material.colorNode = seen;
        this.mesh = new THREE.Mesh(new THREE.CylinderGeometry(AWAY, AWAY, 1, 48, 1, true), material);
        // After the clouds and before everything else.
        this.mesh.renderOrder = -4;
        this.mesh.frustumCulled = false;
        this.apply(null);
    }

    /** look: what the course says. picture: its cards, once they are here. */
    apply(look, picture = null, tint = "#ffffff") {
        this.look = look;
        const own = look?.cards ?? [], cards = Array.from({ length: CARDS }, (_, i) => own[i] ?? NONE);
        this.strips.value = own.length || CARDS;
        this.on.value = look && picture ? 1 : 0;
        this.tint.value.set(tint);
        this.mist.value = look?.mist ?? 0;
        let top = 0.01;
        this.cards.forEach((card, i) => {
            const { round = 4, high = 0.1, air = 0, lift = 0, away = 900, still = 0.7, toward = 0, within = 400, ease = 15, from = 0 } = cards[i] ?? {}, a = toward * RAD;
            card.size.value.set(round, high, air, lift);
            card.turn.value = from / 720 * round;
            card.stand.value.set(Math.sin(a), Math.cos(a), ...(within < 180 ? [Math.cos(Math.min(180, within + ease) * RAD), Math.cos(within * RAD)] : [-3, -2]));
            card.radius = away;
            card.still = still;
            top = Math.max(top, high + lift);
        });
        // With room for how much nearer the cards stand at the edge of a map.
        this.top.value = this.on.value ? top * 1.5 : 0;
        this.sheet.value = picture ?? this.blank;
        // Without a picture it is a ring of nothing: still there, so that its shader is ready.
        const tall = this.on.value ? top * AWAY * 1.15 : 0.001;
        this.mesh.scale.y = tall + (this.on.value ? UNDER : 0);
        this.mesh.position.y = this.on.value ? tall / 2 - UNDER / 2 : -4000;
    }

    follow({ position: { x, z } }) {
        this.mesh.position.x = x;
        this.mesh.position.z = z;
        for (const { shift, radius, still } of this.cards) shift.value.set(x * still / radius, z * still / radius);
    }
}
