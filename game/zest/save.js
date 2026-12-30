import data from "./data/customizer.json";
import { COURSES } from "./courses/index.js";
import { cleanOutfit, known } from "./sim/wardrobe.js";
import { cleanName } from "./name.js";

export const KEY = data.saveKey;
const VERSION = 1;
export const MEDALS = ["gold", "silver", "bronze"];
export const FEATS = {
    "sandbar-wipeout": "Wipe out on a sandbar",
    "three-trick-combo": "Land a three-trick combo",
    "duck-decoy": "Distract a rival with the rubber duck",
    "stunt-10000": "Score 10,000 in Stunt Session"
};

const settings = () => ({ sound: 0.8, music: 0.6, voice: 0.8, push: null, quality: "auto", calm: null, keys: {}, units: "km/h", dark: false, botanical: false, swapped: false });
export const fresh = () => ({ version: VERSION, name: "", outfit: cleanOutfit({}), bought: [], feats: [], points: 0, medals: {}, best: {}, laps: {}, attack: {}, stunt: {}, golden: {}, ghosts: {}, lines: { ...LINES }, seen: {}, paid: [], settings: settings() });

/** Which layout of each course the saved times were set on. A new layout starts them again. */
const LINES = Object.fromEntries(COURSES.map(c => [c.id, c.revision ?? 1]));

const number = (v, low, high) => Number.isFinite(v) ? Math.min(high, Math.max(low, v)) : null;
const current = (raw, list) => Object.fromEntries(Object.entries(list).filter(([id]) => (raw.lines?.[id] ?? 1) === LINES[id]));
const record = (value, check) => Object.fromEntries(Object.entries(value && typeof value === "object" ? value : {}).filter(([id]) => COURSES.some(c => c.id === id)).map(([id, v]) => [id, check(v)]).filter(([, v]) => v !== null));

/** Whatever was stored, return something the game can run on. */
export function tidy(raw) {
    const out = fresh();
    if (!raw || typeof raw !== "object" || Array.isArray(raw) || !(raw.version >= 1 && raw.version <= VERSION)) return out;
    if (typeof raw.name === "string") out.name = cleanName(raw.name);
    // The races with friends already paid for.
    if (Array.isArray(raw.paid)) out.paid = raw.paid.filter(key => typeof key === "string" && key.length < 24).slice(-20);
    out.points = Math.floor(number(raw.points, 0, 1e9) ?? 0);
    out.bought = [...new Set(Array.isArray(raw.bought) ? raw.bought.filter(id => typeof id === "string" && known(id)) : [])];
    out.feats = Object.keys(FEATS).filter(id => Array.isArray(raw.feats) && raw.feats.includes(id));
    out.medals = record(raw.medals, v => v === "finish" || MEDALS.includes(v) ? v : null);
    for (const key of ["best", "laps", "attack"]) out[key] = current(raw, record(raw[key], v => number(v, 5, 3600)));
    out.stunt = record(raw.stunt, v => number(v, 0, 1e9));
    out.golden = record(raw.golden, v => Array.isArray(v) ? [...new Set(v.filter(n => Number.isInteger(n) && n >= 0 && n < 500))] : null);
    out.ghosts = current(raw, record(raw.ghosts, v => typeof v === "string" && v.length < 60000 ? v : null));
    out.seen = Object.fromEntries(Object.entries(raw.seen ?? {}).filter(([, v]) => v === true));
    const s = raw.settings ?? {};
    out.settings.sound = number(s.sound, 0, 1) ?? out.settings.sound;
    out.settings.music = number(s.music, 0, 1) ?? out.settings.music;
    out.settings.voice = number(s.voice, 0, 1) ?? out.settings.voice;
    if (typeof s.push === "boolean") out.settings.push = s.push;
    if (["auto", "high", "medium", "low"].includes(s.quality)) out.settings.quality = s.quality;
    if (["medium", "low"].includes(s.tier)) out.settings.tier = s.tier;
    if (s.slow === true) out.settings.slow = true;
    if (typeof s.calm === "boolean") out.settings.calm = s.calm;
    if (s.dark === true) out.settings.dark = true;
    if (s.botanical === true) out.settings.botanical = true;
    if (s.swapped === true) out.settings.swapped = true;
    if (s.keys && typeof s.keys === "object") out.settings.keys = Object.fromEntries(Object.entries(s.keys).filter(([, list]) => Array.isArray(list) && list.every(code => typeof code === "string")).map(([k, list]) => [k, list.slice(0, 3)]));
    out.outfit = cleanOutfit(raw.outfit, out);
    return out;
}

/** Local progress. When storage is blocked or full, the game carries on from memory. */
export class Save {
    constructor(storage = safely(() => window.localStorage)) {
        this.storage = storage;
        this.kept = true;
        this.read();
    }

    /** Take up what is stored: at the start, and when another tab has written. A newer game's save is never written over. */
    read() {
        let raw = null;
        try { raw = JSON.parse(this.storage.getItem(KEY)); } catch { /* unreadable: start fresh */ }
        this.newer = raw?.version > VERSION;
        if (!this.newer || !this.data) this.data = tidy(raw);
    }

    commit() {
        if (this.newer) return this.kept = false;
        try {
            this.storage.setItem(KEY, JSON.stringify(this.data));
            this.kept = true;
        } catch { this.kept = false; }
        return this.kept;
    }

    get muted() { return safely(() => this.storage.getItem("deke.mute")) === "true"; }
    set muted(on) { safely(() => this.storage.setItem("deke.mute", String(on))); }

    export() { return JSON.stringify(this.data, null, 1); }

    import(text) {
        let raw;
        try { raw = JSON.parse(text); } catch { return false; }
        if (!(raw?.version >= 1 && raw.version <= VERSION)) return false;
        this.data = tidy(raw);
        this.commit();
        return true;
    }

    erase() {
        this.data = fresh();
        this.newer = false;
        this.commit();
    }
}

function safely(read) {
    try { return read(); } catch { return null; }
}
