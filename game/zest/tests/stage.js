// What shots.mjs loads in place of main.js: the same game plus handles for posing it.
export { start } from "../main.js";
import * as poses from "../render/poses.js";
import * as story from "./story.js";
import { course } from "../courses/index.js";
import { Driver } from "../sim/ai.js";
import { PRESETS, cleanOutfit } from "../sim/wardrobe.js";

window.poses = { ...poses, story };
window.course = course;
window.plain = cleanOutfit({});
window.presets = PRESETS;
window.dressed = cleanOutfit;
window.pilot = (race, taste = {}, seed = 3) => race.player && new Driver({ ...taste, drift: 0, wide: 0, boost: 0.3, hops: 0.4, tricks: ["peel-flip", "leaf-spin", "cedar-roll"], swift: 1 }, seed);
