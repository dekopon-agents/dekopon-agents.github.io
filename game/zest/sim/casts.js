// The two casts. Botanically tomatoes, eggplants, peppers and pumpkins are fruit too, so in botanical mode they turn up
// instead: other rivals, other fans, and nothing else about the race is different. No three.js.
import { RIVALS } from "./ai.js";

/** Which cast is on: "fruit" or "vegetables". */
export const castOf = race => race?.botanical ? "vegetables" : "fruit";

/** Everybody who can take a rival's place on the grid. swift isn't here: it belongs to the place, not to who fills it. */
const PATCH = {
    roma: { name: "Roma", drift: 1.3, wide: -1.4, boost: 0.30, hops: 0, tricks: [] },
    aubie: { name: "Aubie", drift: 0.4, wide: 1.8, boost: 0.60, hops: 0.35, tricks: ["leaf-spin"] },
    bell: { name: "Bell", drift: 2.0, wide: 2.6, boost: 0.25, hops: 1, tricks: ["cedar-roll", "peel-flip", "leaf-spin"] },
    gourdon: { name: "Gourdon", drift: 0.9, wide: 0.2, boost: 0.75, hops: 0.05, tricks: ["peel-flip"] }
};

/** Hull colours, by role. */
export const PAINT = {
    pip: { primary: "#f3ecff", secondary: "#7a52c7", accent: "#ffd23f", decal: "#ffc928" },
    berry: { primary: "#ffe9ee", secondary: "#d93a63", accent: "#ff8fa8", decal: "#ff5a72" },
    limey: { primary: "#f7ffe0", secondary: "#5d9e1f", accent: "#d8f06a", decal: "#a7d63a" },
    roma: { primary: "#fff3de", secondary: "#19a79c", accent: "#ff5a36", decal: "#ff6a3d" },
    aubie: { primary: "#f3e6ff", secondary: "#4a1a78", accent: "#3f8f3a", decal: "#8fd06a" },
    bell: { primary: "#fff0b8", secondary: "#ff4f93", accent: "#45b52c", decal: "#ffd23f" },
    gourdon: { primary: "#fff3de", secondary: "#2f7d46", accent: "#ff9420", decal: "#ff8a1c" }
};

/** What they have to say: on the grid, going past him, and when he goes past them. */
export const LINES = {
    roma: ["I’m a fruit. Look it up.", "Eat my ketchup!", "Oh, sauce."],
    aubie: ["Technically, I’m a berry.", "Do keep up.", "How very rude."],
    bell: ["I’ve got seeds! That’s fruit!", "Ding ding ding!", "Stuffed again!"],
    gourdon: ["Biggest berry here. That’s science.", "Wide load!", "Oh my gourd."]
};

/** The fans' file, and who comes down to the water for the results: across, toward the camera, size. */
export const CROWDS = {
    fruit: { file: "cast/fans", party: [["banana", -1.7, -1.3, 1.35], ["grape", -1.42, 0.35, 0.95], ["strawberry", -0.66, 2.0, 0.66], ["watermelon", 2.2, -0.3, 0.95], ["lime", 1.42, 2.3, 0.74], ["pineapple", 3.2, -1.6, 1.25]] },
    vegetables: { file: "cast/patch", party: [["eggplant", -1.7, -1.3, 1.25], ["pumpkin", -1.46, 0.35, 0.95], ["tomato", -0.66, 2.0, 0.68], ["yellow-pepper", 2.2, -0.3, 1.0], ["bell-pepper", 1.42, 2.3, 0.72], ["pumpkin", 3.2, -1.6, 1.25]] }
};

const FRUIT = ["pip", "berry", "limey"], VEGETABLES = Object.keys(PATCH);

/** Who races on a course: { who, taste } for each place on the grid. There are four vegetables, and one of them sits out. */
export function field(course, cast) {
    if (cast === "fruit") return FRUIT.map(who => ({ who, taste: RIVALS[who] }));
    const out = (course.id.charCodeAt(course.id.length - 1) + 2) % VEGETABLES.length;
    // A place on the grid is as fast as ever, so nobody's records mean anything else.
    return VEGETABLES.filter((_, i) => i !== out).map((who, i) => ({ who, taste: { ...PATCH[who], swift: RIVALS[FRUIT[i]].swift } }));
}
