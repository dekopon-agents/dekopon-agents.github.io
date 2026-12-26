// AI riders round a course, three times: how long, how fast, what happened. No browser.
//   node game/zest/design/tools/lap.mjs <course> [v|s]      v: everything that happens to him. s: where the points of the route lie, and how deep
import { readFileSync } from "node:fs";
const G = import.meta.dirname + "/../..";
const { World } = await import(G + "/sim/world.js");
const { Race } = await import(G + "/sim/race.js");
const { Driver, RIVALS } = await import(G + "/sim/ai.js");
const course = JSON.parse(readFileSync(G + "/courses/" + process.argv[2] + ".json"));
const world = new World(course);
console.log("length", world.route.length.toFixed(0), "buoys", world.buoys.length);
if (process.argv[3] === "s") { const { route } = world; for (const p of course.route) { const n = route.nearest(p[0], p[1]); console.log(p.join(","), "s", n.s.toFixed(0), "depth", world.terrain.depth(...p).toFixed(1)); } }
const PLAYER = { name: "test", drift: 0, wide: 0, boost: 0.3, hops: 0.5, tricks: ["peel-flip", "leaf-spin", "cedar-roll"], swift: 1 };
for (const seed of [1, 2, 3]) {
  const race = new Race(world, { seed, player: new Driver(PLAYER, seed) });
  const count = {}; let air = [], peaks = [], depthMin = 99; let speeds = 0, n = 0;
  while (!race.done && race.time < 200) {
    race.step(null);
    const c = race.player.craft;
    if (race.time > 0) { speeds += Math.hypot(c.vx, c.vz); n++; }
    depthMin = Math.min(depthMin, world.terrain.depth(c.x, c.z));
    for (const e of race.drain()) if (e.who === "deke" || !e.who) { count[e.type] = (count[e.type] ?? 0) + 1; if (e.type === "land") { air.push(e.air); peaks.push(e.peak); } if (process.argv[3] === "v" && !["hop","launch","land","buoy","pickup","combo","trick","trick-start"].includes(e.type)) console.log(race.time.toFixed(1), e.type, "s", race.player.s.toFixed(0), JSON.stringify({ why: e.why, place: e.place, force: e.force, what: e.what })); }
  }
  const r = race.results();
  console.log("time", r.time?.toFixed(1), "laps", r.laps.map(l => l.toFixed(1)).join("/"), "place", r.place, "mean", (speeds / n).toFixed(1), "score", r.score, "best", r.best, "depthMin", depthMin.toFixed(1), JSON.stringify(count));
  air.sort((a, b) => b - a); peaks.sort((a, b) => b - a);
  console.log("  jumps", air.length, "air", air.slice(0, 8).map(a => a.toFixed(2)).join(" "), "peak", peaks.slice(0, 6).map(a => a.toFixed(1)).join(" "));
  console.log("  rivals", r.order.map(o => o.who + " " + o.time?.toFixed(1)).join(", "), race.racers.slice(1).map(x => x.who + " wipe " + x.wipeouts + " miss " + x.buoysMissed).join("; "));
}
