import data from "../data/customizer.json";

export const SLOTS = data.slots;
export const PRESETS = data.presets;
export const SWATCHES = data.swatches;
/** What each slot lets the player recolour. */
export const TINTS = { torso: ["primary", "secondary"], waist: ["primary", "secondary"], feet: ["primary"], head: ["primary", "secondary"], neck: ["primary"], arms: ["primary"], back: ["primary", "secondary"], eyewear: ["primary"], craft: ["primary", "secondary", "decal"], body: ["peel", "leaf"] };
const byId = new Map(SLOTS.flatMap(slot => slot.options.map(option => [slot.id + ":" + option.id, { ...option, slot: slot.id }])));
export const option = (slot, id) => byId.get(slot + ":" + id);
export const known = key => byId.has(key);
const BASE = { ...data.base, craft: "zest-runner", emote: "wave" };

/**
 * Is an option open, and if not, what opens it?
 * unlock is "default", "finish:<course>", "points:<price>" or "feat:<id>".
 */
export function lock(option, save) {
    const [kind, value] = option.unlock.split(":");
    if (kind === "default") return null;
    if (kind === "finish") return save.medals[value] ? null : { kind, value };
    if (kind === "feat") return save.feats.includes(value) ? null : { kind, value };
    return save.bought.includes(option.slot + ":" + option.id) ? null : { kind, price: Number(value) };
}

/** Something he has on to see and has not paid for: one at a time, with colours of its own. Never part of a save. */
export const tryOn = (item, outfit) => ({ slot: item.slot, id: item.id, tints: { ...outfit.tints[item.slot] } });
/** How he looks: what he wears, and whatever he is only trying. */
export const shown = (outfit, trial) => trial ? { ...outfit, [trial.slot]: trial.id, tints: { ...outfit.tints, [trial.slot]: trial.tints } } : outfit;

/** The one way points leave the jar. Returns what he wears now, or null if he can't pay. */
export function buy(trial, outfit, save) {
    const shut = lock(option(trial.slot, trial.id), save);
    if (shut) {
        if (shut.kind !== "points" || save.points < shut.price) return null;
        save.points -= shut.price;
        save.bought.push(trial.slot + ":" + trial.id);
    }
    return cleanOutfit(shown(outfit, trial), save);
}

const allowed = (option, outfit) => !option.requiresAny || option.requiresAny.some(need => {
    const [slot, id] = need.split(":");
    return outfit[slot] === id;
});

/** Drop anything unknown, locked or impossible together. */
export function cleanOutfit(raw, save) {
    const outfit = { ...BASE }, wanted = raw && typeof raw === "object" ? raw : {};
    for (const slot of SLOTS) {
        const pick = option(slot.id, wanted[slot.id]);
        if (pick && (!save || !lock(pick, save))) outfit[slot.id] = pick.id;
    }
    if (!allowed(option("emote", outfit.emote), outfit)) outfit.emote = BASE.emote;
    outfit.tints = {};
    for (const [slot, roles] of Object.entries(TINTS)) for (const role of roles) {
        const color = wanted.tints?.[slot]?.[role];
        if (typeof color === "string" && /^#[0-9a-f]{6}$/i.test(color)) (outfit.tints[slot] ??= {})[role] = color;
    }
    return outfit;
}

/** The models to put on him: under-layers first, minus whatever another piece hides. */
export function layers(outfit) {
    const worn = SLOTS.filter(slot => !["craft", "emote"].includes(slot.id)).map(slot => option(slot.id, outfit[slot.id])).filter(o => o && o.id !== "none");
    const hidden = new Set(worn.flatMap(o => (o.hides ?? []).filter(slot => slot !== o.slot)));
    const out = [];
    for (const o of worn) {
        if (hidden.has(o.slot)) continue;
        if (o.over) out.push({ slot: o.slot + "-under", id: o.over, tint: null });
        out.push({ slot: o.slot, id: o.id, tint: o.slot });
    }
    const leaf = option("head", outfit.head)?.leafMode ?? "through";
    return { pieces: out, leaf: leaf !== "over", hides: [...hidden] };
}

/** A random open outfit. Chaos ignores taste and piles everything on. */
export function shuffle(save, { chaos = false, random = Math.random } = {}) {
    const pick = list => list[Math.floor(random() * list.length)];
    const outfit = {};
    for (const slot of SLOTS) {
        const open = slot.options.filter(o => !lock({ ...o, slot: slot.id }, save) && allowed(o, outfit));
        const extra = open.filter(o => o.id !== "none");
        const plain = ["head", "neck", "arms", "back", "hand"].includes(slot.id);
        outfit[slot.id] = (chaos && extra.length ? pick(extra) : plain && random() < 0.55 ? open[0] : pick(open)).id;
    }
    outfit.tints = {};
    for (const slot of ["torso", "waist", "craft"]) if (random() < (chaos ? 1 : 0.5)) outfit.tints[slot] = { primary: pick(SWATCHES), secondary: pick(SWATCHES) };
    if (chaos && random() < 0.5) outfit.tints.body = { peel: pick(SWATCHES), leaf: pick(SWATCHES) };
    return cleanOutfit(outfit, save);
}

/** Preset pieces he has not opened yet fall back to the classic outfit. */
export const wearPreset = (preset, save, craft) => cleanOutfit({ ...BASE, craft, ...preset.outfit }, save);
