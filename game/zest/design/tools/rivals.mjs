// When everybody comes home in Weekend Tour, on every course. No browser.
import { readFileSync, readdirSync } from "node:fs";
const root = process.argv[2] ?? import.meta.dirname + "/../../../..";
const { World } = await import(root + "/game/zest/sim/world.js"), { Race } = await import(root + "/game/zest/sim/race.js"), { Driver } = await import(root + "/game/zest/sim/ai.js");
const REST = { throttle: 0, brake: 0, steer: 0, hop: false, boost: false };
for (const id of readdirSync(root + "/game/zest/courses").filter(f => f.endsWith(".json")).map(f => f.slice(0, -5))) {
  const world = new World(JSON.parse(readFileSync(root + "/game/zest/courses/" + id + ".json", "utf8")));
  const race = new Race(world, { mode: "tour" });
  const home = new Map(); let miss = 0;
  const driver = new Driver({ drift: 0, wide: 0, boost: 0.3, hops: 0, tricks: ["peel-flip"], swift: 1 }, 3);
  for (let i = 0; i < 60 * 200 && home.size < race.racers.length; i++) { race.step(driver.steer(race.player, world, race.clock)); for (const e of race.drain()) { if (e.type === "finish") home.set(e.racer.name ?? e.racer.driver?.name ?? home.size, race.time.toFixed(1)); if (e.type === "buoy-miss") miss++; } }
  console.log(id, "missed", miss, [...home].map(([n, t]) => n + " " + t).join(", "));
}
