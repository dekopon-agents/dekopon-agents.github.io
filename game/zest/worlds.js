import source from "worker:./raise-worker.js";
import { raise } from "./sim/raise.js";
import { World } from "./sim/world.js";

/** Worlds kept: the one out there and the one before it, which is often the title's or the next. */
const KEPT = 2;

/** Builds courses beside the game, so that the picture never waits for one. */
export class Worlds {
    /** step: every how many points of the grid the ground is drawn with. */
    constructor(step) {
        this.step = step;
        this.asked = new Map();
        this.waiting = new Map();
        this.count = 0;
    }

    /** The world of a course, as a promise. Asking early gives it a head start. */
    get(course) {
        const { asked } = this, made = asked.get(course.id) ?? this.make(course);
        // The one asked for last is the last to go.
        asked.delete(course.id);
        asked.set(course.id, made);
        for (const id of asked.keys()) if (asked.size > KEPT) asked.delete(id);
        return made;
    }

    async make(course) {
        const made = await this.raised(course), world = new World(course, made);
        world.shape = made.shape;
        return world;
    }

    raised(course) {
        const { waiting, step } = this;
        if (this.worker === undefined) this.hire();
        if (!this.worker) return Promise.resolve(raise(course, step));
        return new Promise(done => {
            const id = ++this.count;
            waiting.set(id, { course, done });
            this.worker.postMessage({ id, course, step });
        });
    }

    hire() {
        // Without a worker it is done here, which only takes longer.
        const alone = () => {
            this.worker?.terminate();
            this.worker = null;
            for (const { course, done } of this.waiting.values()) done(raise(course, this.step));
            this.waiting.clear();
        };
        try {
            const url = URL.createObjectURL(new Blob([source], { type: "text/javascript" }));
            this.worker = new Worker(url);
            URL.revokeObjectURL(url);
            this.worker.onerror = alone;
            this.worker.onmessage = ({ data: { id, made, error } }) => {
                if (error) return alone();
                this.waiting.get(id)?.done(made);
                this.waiting.delete(id);
            };
        } catch { alone(); }
    }
}
