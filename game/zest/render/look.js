// How a course looks: its own file's words, filled in from a named look, by day or after dark. Fields are explained in courses/LOOKS.md.
// No three.js here, so that a test can read it.

const DAY = {
    zenith: "#2b86f2", middle: "#63b4fb", horizon: "#cdebfc", glow: "#fff1c9", sun: "#fff1d2", sunPower: 3.5,
    toward: 38, up: 40, disc: 0.2, warmth: 0.25, clouds: "day", cloudTint: "#ffffff", ambient: 0.84, ground: "#7fc0b8"
};
const GOLDEN = {
    zenith: "#2f88f0", middle: "#5cadf6", horizon: "#d6dde2", glow: "#ffce7a", sun: "#fff0cf", sunPower: 3.9,
    toward: 158, up: 4.2, light: { toward: -38, up: 44 }, disc: 1.0, warmth: 1.0, clouds: "dusk", cloudTint: "#fff4e4", ambient: 0.84, ground: "#86bfae"
};
const DUSK = {
    zenith: "#6a69bd", middle: "#d08fb0", horizon: "#ffb56b", glow: "#ff9a3d", sun: "#ffbe7c", sunPower: 3.9,
    toward: 14, up: 8, light: { toward: -62, up: 24 }, disc: 0.80, big: 0.0010, core: "#ffd23a", drifts: 22, warmth: 1.0, clouds: "dusk", cloudTint: "#ffffff", ambient: 0.62, ground: "#8f7f92", haze: 0.0048, mist: "#6d5f86", far: "#ffc4a0"
};
/** Even, warm light for the wardrobe screen and the turnaround boards. */
const STUDIO = {
    zenith: "#fffaf4", middle: "#fbf4ec", horizon: "#f3e9df", glow: "#ffffff", sun: "#fff8ee", sunPower: 2.1,
    toward: -32, up: 42, disc: 0, warmth: 0, clouds: "day", cloudTint: "#ffffff", ambient: 0.50, ground: "#dccdbf"
};
export const SKIES = { DAY, GOLDEN, DUSK, STUDIO };

export const WATERS = {
    bright: { deep: "#05708c", body: "#149cc0", crest: "#50cfd4", shallow: "#86eee2", off: "#1a7fc4", foam: "#fbfdfc", clear: 0.32, dab: "#4aa9e4", chop: 0.85 },
    gold: { deep: "#045f7a", body: "#0f8fae", crest: "#3fc6c0", shallow: "#7be6d8", off: "#187ab4", foam: "#fffaf2", clear: 0.42, dab: "#46abe0", chop: 1 },
    lagoon: { deep: "#067f97", body: "#14b2c6", crest: "#5fe2d6", shallow: "#4fdccb", off: "#1c8fcb", foam: "#fbfdfc", clear: 0.15, dab: "#58bff0", chop: 0.4 },
    dusk: { deep: "#0a3a66", body: "#126a8e", crest: "#38b4ac", shallow: "#72d6c8", off: "#3d5f9c", foam: "#fff1e4", clear: 0.95, dab: "#8a74a6", chop: 0.6 }
};

/** What a look has when it says nothing about it. */
const SKY = { core: "#fff7e0", big: 0.0002, light: null, banks: 26, drifts: 0, wisps: 0, cover: 0.97, haze: 0.0016, mist: null, far: "#ffffff", stars: 0, shade: 0.5 };
const WATER = { haze: 0.0011, melt: 0.82, spray: "#bfe6f6", white: "#ffffff", road: "#ffce6f", light: 0.95, mirror: 0, still: 0, glow: 0, glowColor: "#35c8ff" };
const GROUND = { green: "#ffffff", rock: "#ffe3cd", sand: "#ffffff", bed: "#fffdf6", shore: "sand", floor: "seabed", tile: 7, leaf: null, stone: null, snow: 0, snowColor: "#eef5fb", instead: {} };

const mix = (a, b, t) => "#" + [1, 3, 5].map(i => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - t) + parseInt(b.slice(i, i + 2), 16) * t).toString(16).padStart(2, "0")).join("");

/** A name, or an object that may name what it starts from as `like`. */
function filled(asked, names, first, rest) {
    if (typeof asked === "string") { if (!names[asked]) throw new Error("There is no look called " + asked); return { ...rest, ...names[asked] }; }
    const { like = first, ...own } = asked ?? {};
    return { ...rest, ...names[like], ...own };
}
export const skyOf = asked => filled(asked, SKIES, "DAY", SKY);
export const waterOf = asked => filled(asked, WATERS, "bright", WATER);

/** The same sky with the sun gone: deep blue, never black, with some of the map's own colour left in it. */
export function nightSky(day, own = {}) {
    return {
        ...day, zenith: mix("#0b1640", day.zenith, 0.10), middle: mix("#1d3470", day.middle, 0.14), horizon: mix("#4a6fa5", day.horizon, 0.18), glow: "#dce8ff",
        sun: "#a9c4ff", sunPower: 1.9, core: "#f4f8ff", up: 16, light: { toward: (day.light ?? day).toward, up: 42 }, disc: 0.6, big: 0.0005, warmth: 0.22,
        cloudTint: mix("#4d66a4", day.cloudTint, 0.10), cover: Math.min(day.cover, 0.8), ambient: 0.95, ground: mix("#16294a", day.ground, 0.15), mist: day.mist && mix("#22366a", day.mist, 0.2), far: "#6f8fce", stars: 1, shade: 0.22, ...own
    };
}

/** And its water, which keeps how clear and how rough it is. */
export function nightWater(day, own = {}) {
    return {
        ...day, deep: mix("#0a2148", day.deep, 0.16), body: mix("#17457a", day.body, 0.16), crest: mix("#4b8cba", day.crest, 0.16), shallow: mix("#2f74a4", day.shallow, 0.22), off: mix("#1c3c78", day.off, 0.12),
        foam: "#a9c6f0", dab: mix("#34609f", day.dab, 0.12), spray: "#5f93d0", white: "#a3bfec", road: "#d6e4ff", light: 0.30, glow: 0.35, ...own
    };
}

/** The sky and water of the results by day: the course's own, or what its file says is different by then. */
export function resultsOf(course) {
    const { sky, water } = lookOf(course), { results = {} } = course;
    return { sky: { ...sky, ...results.sky }, water: { ...water, ...results.water } };
}

/** What falls or drifts: at most one kind of it, and how much. */
const FALLING = ["snow", "rain", "dust"];

/** Everything render/ needs to dress a course. dark: raced after dark. */
export function lookOf(course, dark = false) {
    const { night = {}, weather = {}, backdrop = null, rainbow = null } = course, mist = weather.mist ?? 0;
    let sky = skyOf(course.sky), water = waterOf(course.water);
    if (mist) { sky.haze += mist * 0.010; water.haze += mist * 0.008; water.melt = Math.min(0.97, water.melt + mist * 0.15); }
    if (dark) { sky = nightSky(sky, night.sky); water = nightWater(water, night.water); }
    const kind = FALLING.find(name => weather[name]) ?? null;
    return {
        dark, sky, water, ground: { ...GROUND, ...course.ground }, backdrop: backdrop && { mist, ...backdrop },
        // The moon makes one too, with hardly any colour in it.
        rainbow: rainbow && { ...rainbow, ...(dark && { much: 0.42, pale: 0.62, ...night.rainbow }) },
        weather: { kind, much: kind ? weather[kind] : 0, color: weather.color ?? { snow: "#ffffff", rain: "#cfe3f2", dust: "#fff0c2" }[kind] ?? "#ffffff", wind: weather.wind ?? [0.6, 0.2] },
        lights: dark ? { kind: "lanterns", color: "#ffb45a", ...night.lights } : null
    };
}
