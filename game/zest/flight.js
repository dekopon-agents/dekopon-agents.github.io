// What this phone went through lately, for somebody who wasn't there. It stays on this machine: nobody gets it unless the player copies it and hands it over.
// No names and no room codes go in.

/** Milliseconds without a picture that are worth writing down, and how many of those are kept. */
const PAUSE = 250, KEPT = 12;
/** Minutes looked back on. */
const MINUTES = 20;
const KEY = "zest.flight";
const whole = Math.round;
const clock = ms => new Date(ms).toISOString().slice(11, 19);

/** The kind of machine and its system, never the rest of what a browser says about itself. */
export function machine(agent) {
    const { 1: system, 2: version } = /(iPhone OS|CPU OS|Android|Mac OS X|Windows NT|CrOS|Linux)[ _]?([\d_.]*)/.exec(agent.replace("Linux; ", "")) ?? [], browser = /(CriOS|FxiOS|EdgiOS|Edg|Firefox|Chrome|Version)\/(\d+)/.exec(agent);
    return [({ "iPhone OS": "iPhone", "CPU OS": "iPad", "Mac OS X": "Mac", "Windows NT": "Windows" }[system] ?? system ?? "unknown") + (version ? " " + version.replaceAll("_", ".") : ""), browser && (browser[1] === "Version" ? "Safari" : browser[1]) + " " + browser[2]].filter(Boolean).join(", ");
}

export class Flight {
    constructor({ store = null, date = () => Date.now() } = {}) {
        Object.assign(this, { store, date });
        this.pauses = [];
        this.minutes = [];
        this.minute = null;
        this.doing = null;
        let was = null;
        try { was = JSON.parse(store?.getItem(KEY) ?? "null"); } catch { /* nothing from before */ }
        if (Array.isArray(was?.pauses)) this.pauses = was.pauses.slice(0, KEPT);
        if (Array.isArray(was?.minutes)) this.minutes = was.minutes.slice(-MINUTES);
        // The page never got to say goodbye: the phone took it away in the middle of a ride.
        if (was?.riding) this.note({ took: null, doing: was.riding });
    }

    note(pause) {
        this.pauses.unshift({ at: this.date(), ...pause });
        this.pauses.length = Math.min(this.pauses.length, KEPT);
        this.keep();
    }

    keep() {
        try { this.store?.setItem(KEY, JSON.stringify({ pauses: this.pauses, minutes: this.minutes, riding: this.doing })); } catch { /* it is only for this page then */ }
    }

    /** Hidden or closed the ordinary way. */
    rest() {
        this.doing = null;
        this.last = null;
        this.keep();
    }

    /**
     * Call for every picture while he rides. gap: since the last one; frame: what it should be. ours: milliseconds of it spent in the rules and in drawing.
     * doing, sharp, made, behind (ticks), offset (of the room's clock), silent (ms), trip (ms): what goes with it.
     */
    frame({ gap, frame, ours, doing, sharp, made = 0, behind = 0, offset = null, silent = 0, trip = null }) {
        const { last } = this, moved = offset === null || last?.offset == null ? 0 : offset - last.offset, now = this.date();
        const first = doing !== this.doing;
        this.doing = doing;
        this.last = { offset, made };
        if (first) this.keep();
        let m = this.minute;
        if (!m || now - m.at >= 60000) { this.minute = m = { at: now, frames: 0, time: 0, late: 0, longest: 0, silent: 0, trip: 0, jumps: 0, made: 0 }; this.minutes.push(m); this.minutes = this.minutes.slice(-MINUTES); if (!first) this.keep(); }
        if (!last) return;
        const fresh = Math.max(0, made - last.made);
        m.frames++; m.time += gap; m.made += fresh; m.sharp = sharp;
        if (gap > frame * 1.5) m.late++;
        if (Math.abs(moved) > 60) m.jumps++;
        m.longest = Math.max(m.longest, whole(gap)); m.silent = Math.max(m.silent, whole(silent)); m.trip = Math.max(m.trip, whole(trip ?? 0));
        if (gap > PAUSE) this.note({ took: whole(gap), ours: ours.map(whole), doing, sharp, made: fresh, behind, moved: whole(moved), silent: whole(silent) });
    }

    /** about: a line on the machine and how it draws. */
    text(about) {
        const pause = p => clock(p.at) + "  " + (p.took === null ? "the page was closed by the phone, " + p.doing : p.took + " ms, " + p.doing + "; rules " + p.ours[0] + ", drawing " + p.ours[1] + ", new things " + p.made + ", " + p.sharp + "; " + p.behind + " ticks behind, clock moved " + p.moved + ", line silent " + p.silent);
        const minute = m => clock(m.at) + "  " + (m.time ? whole(m.frames / m.time * 1000) : 0) + " a second, " + whole(m.late / (m.frames || 1) * 100) + "% late, longest " + m.longest + " ms, " + (m.sharp ?? "") + ", new things " + m.made + "; trips to " + m.trip + ", silent to " + m.silent + ", clock jumps " + m.jumps;
        return ["Zest Coast ride report, " + clock(this.date()) + " UTC", about, "", "Pauses", ...this.pauses.length ? this.pauses.map(pause) : ["none"], "", "Minutes", ...this.minutes.length ? [...this.minutes].reverse().map(minute) : ["none"]].join("\n");
    }
}
