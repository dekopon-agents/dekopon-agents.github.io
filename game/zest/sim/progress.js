import { COURSES } from "../courses/index.js";

const PRIZE = [0, 150, 100, 70, 40];
/** Peel Points for the last lap's surprise, on top of its score. */
const FINALE = 150;

/** Each course opens when the one before it has been finished. */
export const courseOpen = (index, save) => index === 0 || Boolean(save.medals[COURSES[index - 1].id]);

const better = (now, before, lower) => before === undefined || (lower ? now < before : now > before);
const RANK = { gold: 3, silver: 2, bronze: 1, finish: 0 };

/** Points for a race with friends: the place, the style and the surprise. It opens nothing, or two friends could take turns to win everything. */
export function reward(save, { place, finished, score, bonus }) {
    const points = (finished ? PRIZE[place] ?? 40 : 0) + Math.min(120, Math.floor(score / 400)) + (bonus ? FINALE : 0);
    save.points += points;
    return points;
}

/** Fold a finished session into the save. Returns what to celebrate. */
export function settle(save, results, feats = []) {
    const news = { points: 0, medal: null, records: [], feats: [], golden: 0, opened: null };
    const { course, mode } = results;
    const index = COURSES.findIndex(c => c.id === course);
    if (mode === "tour" && results.finished) {
        const wasOpen = courseOpen(index + 1, save);
        const medal = ["gold", "silver", "bronze"][results.place - 1] ?? "finish";
        if (!(save.medals[course] in RANK) || RANK[medal] > RANK[save.medals[course]]) { save.medals[course] = medal; news.medal = medal; }
        news.points += PRIZE[results.place] ?? 40;
        if (better(results.time, save.best[course], true)) { save.best[course] = results.time; news.records.push("race"); }
        if (!wasOpen && COURSES[index + 1]) news.opened = COURSES[index + 1].id;
    }
    if (mode === "attack" && results.finished) {
        news.points += 60;
        if (better(results.time, save.attack[course], true)) { save.attack[course] = results.time; news.records.push("attack"); }
    }
    if (mode === "stunt") {
        news.points += Math.min(200, Math.floor(results.score / 150));
        if (results.score > 0 && better(results.score, save.stunt[course])) { save.stunt[course] = results.score; news.records.push("stunt"); }
        // The surprise alone would earn it.
        if (results.score - (results.finale?.paid ?? 0) >= 10000) feats = [...feats, "stunt-10000"];
    }
    const lap = Math.min(...results.laps);
    if (Number.isFinite(lap) && mode !== "stunt" && better(lap, save.laps[course], true)) { save.laps[course] = lap; news.records.push("lap"); }
    if (mode !== "stunt") news.points += Math.min(120, Math.floor(results.score / 400));
    if (results.finale?.paid) news.points += FINALE;
    const found = new Set(save.golden[course] ?? []);
    for (const id of results.golden) if (!found.has(id)) { found.add(id); news.golden++; news.points += 100; }
    if (found.size) save.golden[course] = [...found];
    if (new Set(results.bestChain).size >= 3) feats = [...feats, "three-trick-combo"];
    for (const feat of new Set(feats)) if (!save.feats.includes(feat)) { save.feats.push(feat); news.feats.push(feat); }
    save.points += news.points;
    return news;
}
