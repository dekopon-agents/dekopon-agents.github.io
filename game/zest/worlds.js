import source from "worker:./raise-worker.js";
import { raising } from "./sim/raise.js";
import { World } from "./sim/world.js";

/** Worlds kept: the one out there and the one before it, which is often the title's or the next. */
const KEPT = 2;
/** Milliseconds that a worker has for its answer, and twice as many the second time. Slow phones take several thousand, and both together stay under the twenty seconds that friends are waited for. */
const PATIENCE = 6000;
/** Milliseconds at a time that the page builds for itself where there are no workers. */
const SLICE = 12;

/** Builds courses beside the game, so that the picture never waits for one. */
export class Worlds {
    /** step: every how many points of the grid the ground is drawn with. */
    constructor(step) {
        this.step = step;
        /** Every course asked for, the last one at the end. */
        this.asked = new Map();
        /** The one being built. */
        this.job = null;
    }

    /** The world of a course, as a promise. Asking early gives it a head start. */
    get(course) {
        const { asked } = this, job = asked.get(course.id) ?? this.order(course);
        asked.delete(course.id);
        asked.set(course.id, job);
        this.next();
        return job.world;
    }

    order(course) {
        const job = { course, slow: 0 };
        job.world = new Promise((done, fail) => Object.assign(job, { done, fail }));
        return job;
    }

    /** One at a time, the last one asked for first. It never waits for another: that one is stopped, and has its turn again afterwards. */
    next() {
        const job = [...this.asked.values()].filter(({ over }) => !over).pop();
        if (!job || job === this.job) return;
        if (this.job) this.dismiss();
        this.job = job;
        if (this.worker === undefined) this.hire();
        // Without a worker it is done here, which only takes longer.
        if (!this.worker) { this.toil(raising(job.course, this.step)); return; }
        this.timer = setTimeout(() => this.late(), PATIENCE * (job.slow + 1));
        this.worker.postMessage({ course: job.course, step: this.step });
    }

    /** A little now and the rest soon, or the picture would stand still. */
    toil(steps) {
        this.timer = setTimeout(() => {
            const from = performance.now();
            let step;
            try { do step = steps.next(); while (!step.done && performance.now() - from < SLICE); } catch (error) { this.finish(() => { throw error; }); return; }
            if (step.done) this.finish(() => step.value); else this.toil(steps);
        });
    }

    /** What became of the one being built. One that can't be is asked for again next time, and is no other's trouble. */
    finish(build) {
        const { job, asked } = this, { course } = job;
        clearTimeout(this.timer);
        this.job = null;
        job.over = true;
        try {
            const made = build(), world = new World(course, made);
            world.shape = made.shape;
            job.done(world);
        } catch (error) {
            asked.delete(course.id);
            job.fail(error);
        }
        for (const { course: { id } } of [...asked.values()].filter(({ over }) => over).slice(0, -KEPT)) asked.delete(id);
        this.next();
    }

    /** Not a word from the worker. A new one may do better, but only one. */
    late() {
        const { job } = this;
        this.dismiss();
        if (job.slow++) this.finish(() => { throw new Error("Nothing came of " + job.course.id); });
        else { this.job = null; this.next(); }
    }

    dismiss() {
        clearTimeout(this.timer);
        this.worker?.terminate();
        this.worker &&= undefined;
    }

    hire() {
        this.worker = null;
        try {
            const url = URL.createObjectURL(new Blob([source], { type: "text/javascript" })), worker = new Worker(url);
            URL.revokeObjectURL(url);
            worker.onmessage = ({ data: { made, error } }) => { if (worker === this.worker) this.finish(() => { if (error) throw new Error(error); return made; }); };
            // Workers don't run here at all.
            worker.onerror = () => {
                if (worker !== this.worker) return;
                this.dismiss();
                this.worker = this.job = null;
                this.next();
            };
            this.worker = worker;
        } catch { /* nor can one be made */ }
    }
}
