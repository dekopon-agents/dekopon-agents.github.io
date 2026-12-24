// Runs inside the page for switch.mjs: goes from course to course on the game's own loop and posts how long each took.
export { start } from "./stage.js";

const { courses, dark } = JSON.parse(decodeURIComponent(location.hash.slice(1)));
const wait = ms => new Promise(done => setTimeout(done, ms));
const say = body => fetch("/heard", { method: "POST", body: JSON.stringify(body) });
const tenth = x => Math.round(x * 10) / 10;

async function main() {
    while (!window.game && !window.failed) await wait(100);
    if (window.failed) throw new Error(window.failed);
    const { game } = window, { app, stage: { renderer } } = game;
    app.save.data.seen = { opening: true, buoys: true, tricks: true, boost: true };
    app.panel.replaceChildren();
    app.save.data.settings.dark = dark;
    let shown = null, last = null, tasks = [];
    const draw = game.render;
    game.render = function () { draw.call(game); if (shown === null && game.state === "race" && app.screen === "race") shown = performance.now(); };
    new PerformanceObserver(list => tasks.push(...list.getEntries())).observe({ type: "longtask" });
    const programs = () => renderer.info.memory.programs;
    const live = () => { const { geometries, textures, texturesSize, attributesSize, indexAttributesSize } = renderer.info.memory; return { geometries, textures, bufferMB: tenth((attributesSize + indexAttributesSize) / 1048576), textureMB: tenth(texturesSize / 1048576) }; };
    await app.race(courses[0], "tour");
    await wait(4000);
    for (const course of courses.slice(1)) {
        const from = performance.now(), had = programs(), gaps = [];
        let going = true;
        last = null; shown = null; tasks = [];
        const beat = now => { if (last !== null) gaps.push(now - last); last = now; if (going) requestAnimationFrame(beat); };
        requestAnimationFrame(beat);
        await app.race(course, "tour");
        const loaded = performance.now();
        await wait(3000);
        going = false;
        // Counted until three seconds after he could start, because a shader made late freezes the race itself.
        await say({ course, loaded: tenth(loaded - from), playable: tenth(shown - from), worstGap: tenth(Math.max(...gaps)), longest: tasks.map(t => tenth(t.duration)).sort((a, b) => b - a).slice(0, 5), over50: tasks.length, programs: [had, programs()], live: live() });
        await wait(1500);
    }
    await say({ done: true });
}

main().catch(error => say({ error: String(error?.stack ?? error) }));
