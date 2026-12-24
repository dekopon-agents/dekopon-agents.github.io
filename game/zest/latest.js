/** What a wait ends with once something newer has been asked for. */
export class Overtaken extends Error {}

/** Of everything begun here only the newest goes on. An older one ends where it waits, however long the thing it waits for would still have taken. */
export class Latest {
    /** Returns what to wait with from here on. */
    begin() {
        this.stop?.(new Overtaken("Something newer was asked for"));
        const over = new Promise((_, stop) => { this.stop = stop; });
        over.catch(() => {});
        return wait => Promise.race([over, wait]);
    }
}
