# Driving the game from a script

Everything here has been used on this game. Build first: `npm run build`. The tools serve `_site` and swap in the game from your sources, so after a change to scripts no rebuild is needed, but after a change to **assets, CSS or a template** it is.

## The three things that matter

**1. Ask for the real graphics card.** A plain headless Chromium draws in software, which is slow and looks different.

```js
import { chromium } from "@playwright/test";
const browser = await chromium.launch({ channel: "chromium", args: ["--enable-unsafe-webgpu", "--use-angle=metal", "--ignore-gpu-blocklist"] });
```

`channel: "chromium"` is the new headless mode: the full browser without a window. Add `--mute-audio`, and for several pages at once `--disable-renderer-backgrounding --disable-background-timer-throttling --disable-backgrounding-occluded-windows`, or all but one of them stand still. For timing, `--disable-frame-rate-limit --disable-gpu-vsync`, and `--disable-dawn-features=timestamp_quantization` for exact GPU times.

**2. Stop the clock.** `serve()` in `tests/serve.mjs` serves the page with the game on `window.game`, in manual mode: time passes only when you say so.

```js
const { base, close, dress } = await serve({ quality: "high" });     // webgl: true for the other path
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
await dress(page);                                                    // only the scene; { app: true } brings menus, saves and the opening
await page.goto(base + "/play/zest-coast/");
await page.waitForFunction(() => window.game || window.failed);       // failed says why
await page.evaluate(async () => {
    const { game } = window;
    await game.start("sunny-side-up", { mode: "tour" });
    game.autopilot = window.pilot(game.race);                         // rides well by itself
    for (let i = 0; i < 60 * 20; i++) game.update(1 / 60);            // twenty seconds, at once
    game.render();
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    game.render();                                                    // again, or the shot can be blank
});
await page.screenshot({ path: "shot.png" });
```

Inside, `game.race` is the whole state (`race.player.craft`, `race.racers`, `race.world`, `race.clock`) and `game.view.chase` the camera. Put him anywhere by setting `x`, `z`, `yaw`, `vx`, `vz` and `y = world.surface(x, z, race.clock)`.

**3. Look at what you made.** A test that passes says nothing about a picture. Have the agent open the image, put it beside the painting, and only then decide.

## The tools that exist

By hand only, on a real graphics card; CI never runs them. Each has its options in its first lines. Paths are from the root of the repository.

| Question | Command |
| --- | --- |
| What does it look like? | `node game/zest/tests/shots.mjs cedar-cove-25,course-cedar-cove _site-tests/shots [webgl] [low|medium] [dark]`. Names are in `shot-list.mjs` |
| How does it move? | `node game/zest/tests/strip.mjs salmon,crabs _site-tests/strip`, a moment frame by frame. Add your own to `MOMENTS` |
| What does a frame cost? | `node game/zest/tests/soak.mjs sunny-side-up,sunset-zest --states race --repeat 3 [--quality low --size 844x390x2] [--dark]` |
| Which part costs it? | the same with `--sweep water,land,crowd,spray` |
| How fast can it go? | `node game/zest/tests/pace.mjs cedar-cove high 1512x860x2 [eight]` |
| Does switching maps freeze or leak? | `node game/zest/tests/switch.mjs --times 30` |
| How is it on a phone? | `node game/zest/tests/phone.mjs --alone --slow 6 --cold --quality low --course sunset-zest` |
| And on a bad line, with friends? | the same with `--server path/to/zest-coast-server --friends 3 --rtt 100 --stall down:12:5 --cut 40` instead of `--alone` |

In `game/zest/design/tools`:

| Question | Command |
| --- | --- |
| Can a rider get round, and how fast? | `lap.mjs <course> [v|s]`. `v` says all that happens to him, `s` where the route's points lie |
| When do the rivals finish? | `rivals.mjs` |
| What is drawn, by name? | `calls.mjs <course> [quality]` |
| How much is downloaded? | `weigh.mjs` |
| What is in a model file? | `glb.mjs assets/props/course.glb` |
| Does the live page work with friends? | `live-friends.mjs` |
| What does a live map look like? | `live-look.mjs "Sunset Zest" [dark]` |
| Food fight, on its branch | `food-friends.mjs`, `food-hud.mjs` |
| The long wave, on its branch | `wave.mjs`, `wave-thumb.mjs`, `wave-friends.mjs`, each with the course file as first argument |
| Six races in a row on every map | `phone-rounds.sh` |

A film, from a strip with many frames close together:

```sh
ffmpeg -framerate 30 -pattern_type glob -i '_site-tests/strip/surf-hang-film-*.png' -pix_fmt yuv420p film.mp4
```

## The live page

It has no `window.game`, so play it as a person does:

- `page.click("#start")`, then press `Escape` every few seconds until a button you know is visible: that skips the opening.
- Find things by what they say: `page.getByRole("button", { name: "Free Ride" })`, `page.getByLabel("Your name")`. Course buttons start with the course's name, so match `/^Sunset Zest/`.
- A new browser is a new player, for whom only the first course is open. Put a save with medals in `localStorage` first (`KEY` in `save.js`).
- Ride with `page.keyboard.down("w")`. Give a course nine seconds to load and count down.
- Always collect `console` errors, `pageerror` and responses of 400 and above, and print them at the end.
- `page.on("websocket", ws => ws.on("framereceived", …))` hears everything the race server says. That is the way to know what happened, rather than reading the screen.
- A new browser context for each friend, or they share one save.

## Phones

- `{ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true }` is a phone on its side. Also try 667 × 375, and 390 × 844 upright.
- `phone.mjs` slows the processor through the debugging protocol, which only Chromium can do. **It doesn't slow the graphics card, and it isn't an iPhone:** `--browser webkit` is nearer to Safari's behaviour, not to its speed. Only a real phone settles it.
- To test touch, dispatch pointer events with an id for each thumb. One thumb at a time finds nothing.

## Trying things by hand

`playwright-cli` keeps one browser open between commands, which suits exploring:

```sh
npm install -g @playwright/cli
playwright-cli -s=zest open http://localhost:8080/play/zest-coast/ --headed
playwright-cli -s=zest snapshot                 # what can be clicked, with a reference for each
playwright-cli -s=zest click e12
playwright-cli -s=zest eval '() => document.title'
playwright-cli -s=zest screenshot
playwright-cli -s=zest close                    # only ever your own session
```

Once you know the steps, write a script. A model that clicks and looks, clicks and looks, costs far more and proves less.

## Traps

- **Old files.** `_site` is served as it was built. After a CSS or asset change, build first.
- **Blank or half-drawn pictures** mean something was still being prepared. In a race the game leaves out what isn't ready and shows it a moment later. Step, wait for two animation frames, render again.
- **Failures on a busy machine.** `game/tests/play.spec.js`, the old Play Nice game, times out when starved. Run it again alone before looking for a bug.
- **Positions read during a transition** are the old ones, also with reduced motion. Switch transitions off and measure in the same step.
- **Stopping a tool halfway** can leave its browser running. Close only what you started, by process id: never kill every Chrome.
- **Headless isn't the user.** Before you call a control good, hold a phone.
- Measure old and new side by side, turn about, several times. Two numbers from different hours don't compare.
