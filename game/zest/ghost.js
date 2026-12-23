// A best run as positions ten times a second, packed small enough for local storage.
const FIELDS = ["x", "y", "z", "yaw", "pitch", "roll", "lean", "flip", "twist", "barrel"];
const SCALE = [40, 80, 40, 5000, 5000, 5000, 5000, 5000, 5000, 5000];
const EVERY = 6;
const LONGEST = 2000;
/** Raised whenever the rules change: a run recorded under older ones would mislead. */
const RULES = "4:";

export class Recorder {
    constructor() {
        this.rows = [];
        this.tick = 0;
    }

    add(race) {
        if (race.time < 0 || race.done || this.rows.length >= LONGEST) return;
        const due = Math.floor(race.time * 60 / EVERY);
        while (this.rows.length <= due) this.rows.push(FIELDS.map((key, i) => Math.max(-32767, Math.min(32767, Math.round(race.player.craft[key] * SCALE[i])))));
    }

    write() {
        const words = new Int16Array(this.rows.flat()), bytes = new Uint8Array(words.buffer);
        let text = "";
        for (let i = 0; i < bytes.length; i += 4096) text += String.fromCharCode(...bytes.subarray(i, i + 4096));
        return RULES + btoa(text);
    }
}

export class Ghost {
    constructor(words) {
        this.words = words;
        this.count = Math.floor(words.length / FIELDS.length);
        this.length = this.count * EVERY / 60;
    }

    /** Null when there is nothing usable. */
    static read(text) {
        if (!text?.startsWith(RULES)) return null;
        try {
            const raw = atob(text.slice(RULES.length)), bytes = Uint8Array.from(raw, c => c.charCodeAt(0));
            if (bytes.length < 40 || bytes.length % 2) return null;
            return new Ghost(new Int16Array(bytes.buffer));
        } catch { return null; }
    }

    at(time, out = {}) {
        const f = Math.max(0, Math.min(this.count - 1.001, time * 60 / EVERY)), i = Math.floor(f), t = f - i;
        FIELDS.forEach((key, k) => {
            const a = this.words[i * FIELDS.length + k] / SCALE[k], b = this.words[(i + 1) * FIELDS.length + k] / SCALE[k];
            out[key] = k < 3 || k > 3 && k < 7 ? a + (b - a) * t : a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * t;
        });
        return out;
    }
}
