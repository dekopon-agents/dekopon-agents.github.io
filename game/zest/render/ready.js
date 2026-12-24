// The first time anything is drawn its shaders are worked out and handed to the graphics card, its shape and pictures
// go there, and a phone stands still for all of that. While somebody rides it happens a little at a time: what isn't ready is left out of
// the picture for a moment.

/** Milliseconds a frame may spend on it, and how much longer than what was spent until there is more. */
const SPEND = 5, REST = 2;
/** Programs the card may be working on at once, and how long one of them counts: a card that never answers must not hold up the rest. */
const COOKING = 1, FORGET = 2000;
/** The most it waits after one of those for as long as that took. In Safari the card draws nothing meanwhile, so the picture has to catch up. */
const BREATHER = 300;

/** Decides when there is time for one more. */
export class Slices {
    constructor(now = () => performance.now()) {
        this.now = now;
        this.cooking = [];
        this.spent = 0;
        this.until = -Infinity;
        /** Everything it did, for the ride report. */
        this.made = 0;
    }

    /** A new frame. */
    turn() {
        const now = this.now();
        if (this.spent) this.until = now + this.spent * REST;
        this.spent = 0;
        this.cooking = this.cooking.filter(one => now - one.since < FORGET);
    }

    get free() { return this.spent < SPEND && this.cooking.length < COOKING && this.now() >= this.until; }

    /** Do one thing. work gets a list to put the promises in that it leaves behind. */
    take(work) {
        const from = this.now(), left = [];
        try { work(left); } finally { this.spent += this.now() - from; this.made++; }
        for (const promise of left) {
            const one = { since: from };
            this.cooking.push(one);
            void promise.finally(() => {
                this.cooking = this.cooking.filter(other => other !== one);
                const now = this.now();
                this.until = Math.max(this.until, now + Math.min(BREATHER, now - from));
            });
        }
    }
}

/** Make a renderer do so for one scene, while gentle is on. Pictures laid over the whole screen are always drawn, or it would go blank. */
export function readied(renderer, scene) {
    const slices = new Slices(), draw = renderer._renderObjectDirect;
    let left = null;
    slices.gentle = false;
    renderer._renderObjectDirect = function (object, material, from, camera, lights, group, clipping, pass) {
        const all = () => draw.call(this, object, material, from, camera, lights, group, clipping, pass);
        if (!slices.gentle || from !== scene) return all();
        const { _pipelines: pipelines } = this, thing = this._objects.get(object, material, from, camera, lights, this._currentRenderContext, clipping, pass);
        if (pipelines.get(thing).pipeline) return all();
        if (!slices.free) return;
        slices.take(promises => {
            left = promises;
            try { all(); } finally { left = null; }
        });
    };
    const { _pipelines: pipelines } = renderer, find = pipelines.getForRender;
    pipelines.getForRender = function (thing, promises = null) { return find.call(this, thing, promises ?? left); };
    // Things share what they are drawn with, and it is counted who uses it. One that goes away before it was ever drawn was never counted,
    // and must not be taken off: the others would lose it, and from then on no frame would come to its end.
    const { _bindings: bindings } = renderer, drop = bindings.deleteForRender;
    bindings.deleteForRender = function (thing) { if (this.get(thing).initialized) drop.call(this, thing); else this.delete(thing); };
    return slices;
}
