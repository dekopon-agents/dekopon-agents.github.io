import * as THREE from "three/webgpu";
import { Crowd } from "./crowd.js";

/** Where the crowd stands in a boat: along it, across it, and how high the deck is. */
const DECK = [[-1.7, 0.12], [-0.35, -0.2], [1.15, 0.12]], HIGH = 0.42;
/** Over how much of its length a boat feels the slope of the sea. */
const LONG = 2.4, WIDE = 1;
const slant = new THREE.Euler(0, 0, 0, "YXZ");

/** Boats on their moorings, each with some of the crowd in it. */
export class Boats {
    constructor(view, boats) {
        this.view = view;
        this.group = new THREE.Group();
        this.list = boats.filter(({ name }) => view.props.has(name)).map((boat, i) => {
            const group = new THREE.Group().add(view.props.single(boat.name));
            this.group.add(group);
            return { ...boat, group, i };
        });
        // The bow is along the model's +x.
        this.spots = this.list.flatMap(({ x, z, yaw }) => DECK.map(([a]) => ({ x: x + a * Math.cos(yaw), z: z - a * Math.sin(yaw) })));
    }

    /** Put these fans aboard, instead of whoever is there. */
    board(fans) {
        this.empty();
        for (const boat of this.list) {
            const { side = 1 } = boat, places = DECK.map(([a, b], k) => ({ x: a, z: b, y: HIGH, yaw: (side > 0 ? 0 : Math.PI) + Math.sin(boat.i * 5 + k * 2) * 0.35, size: 1.15 + 0.25 * Math.abs(Math.sin(boat.i * 3 + k * 1.7)) }));
            boat.crowd = new Crowd(fans, places, 11 + boat.i * 97);
            boat.group.add(boat.crowd.group);
        }
        return this.list[0]?.crowd;
    }

    /** Settle them on the water. */
    float(sea, time) {
        for (const { x, z, yaw, group } of this.list) {
            const sin = Math.sin(yaw), cos = Math.cos(yaw), at = (a, b) => sea.height(x + a * cos + b * sin, z - a * sin + b * cos, time);
            const bow = at(LONG, 0), stern = at(-LONG, 0), left = at(0, WIDE), right = at(0, -WIDE);
            group.position.set(x, (bow + stern) / 2 - 0.08, z);
            slant.set((left - right) / (2 * WIDE) * -0.5, yaw, (bow - stern) / (2 * LONG) * 0.85);
            group.quaternion.setFromEuler(slant);
        }
    }

    empty() { for (const boat of this.list) { boat.crowd?.dispose(); boat.crowd = null; } }

    dispose() {
        this.empty();
        this.group.traverse(o => { if (o.isMesh) o.dispose?.(); });
        this.group.removeFromParent();
    }
}
