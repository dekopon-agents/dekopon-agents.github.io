import { test, expect } from "@playwright/test";
import { build } from "esbuild";
import { oneThree } from "../../../scripts/one-three.mjs";
import { RULES } from "../net/wire.js";

/** Asked once by whoever is with friends. */
const STATUS = "https://zest-coast.xavierlange.com/status";

// Shaders compile on the CPU in CI, slowly.
test.setTimeout(300000);
test.use({ actionTimeout: 30000 });

test.beforeEach(async ({ page, baseURL }) => {
    page.errors = [];
    page.on("pageerror", error => page.errors.push(String(error)));
    page.on("console", message => { if (message.type() === "error") page.errors.push(message.text()); });
    page.on("request", request => {
        if (/^https?:/.test(request.url()) && !request.url().startsWith(baseURL + "/") && !(page.friends && request.url() === STATUS)) page.errors.push(request.url());
    });
    page.on("response", response => { if (response.status() >= 400) page.errors.push(response.url()); });
    // Riding alone talks to nobody.
    page.on("websocket", socket => page.errors.push(socket.url()));
});
test.afterEach(async ({ page }) => expect(page.errors).toEqual([]));

// CI has no GPU: take the light path and step time by hand.
async function open(page, { before, hash = "" } = {}) {
    await page.route("**/play/zest-coast/", async route => {
        const response = await route.fetch();
        const body = (await response.text()).replace("await start({ canvas, progress });", 'window.game = await start({ canvas, progress, webgl: true, quality: "low", manual: true });');
        await route.fulfill({ response, body });
    });
    if (before) await page.addInitScript(before);
    await page.goto("/play/zest-coast/" + hash);
}
const ready = page => page.waitForFunction(() => window.game?.app?.screen, null, { timeout: 200000 });
const step = (page, seconds) => page.evaluate(seconds => { for (let t = 0; t < seconds; t += 1 / 60) window.game.update(1 / 60); }, seconds);
const screen = page => page.evaluate(() => window.game.app.screen);

test("by keyboard alone: opening, race, pause, results, and a reload that remembers", async ({ page }) => {
    const loaded = [];
    page.on("request", request => { if (request.url().includes("/assets/zest/")) loaded.push(request.url()); });
    await open(page);
    await expect(page.locator("#start")).toBeVisible();
    expect(loaded.filter(url => /\.(js|glb)$/.test(url))).toEqual([]);
    await page.locator("#start").focus();
    await page.keyboard.press("Enter");
    await ready(page);
    const drawn = await page.evaluate(() => {
        const { game } = window;
        for (let i = 0; i < 3; i++) game.update(1 / 60);
        game.render();
        const { renderer } = game.stage;
        return { webgl: renderer.backend.isWebGLBackend, triangles: renderer.info.render.triangles };
    });
    expect(drawn.webgl).toBe(true);
    expect(drawn.triangles).toBeGreaterThan(10000);
    // Enter turns every page of the story; Escape leaves it from any of them.
    for (let presses = 0; presses < 20 && await screen(page) === "opening"; presses++) await page.keyboard.press("Enter");
    await expect.poll(() => screen(page)).toBe("title");
    await page.evaluate(() => window.game.app.go("opening"));
    await expect(page.locator(".story-frame")).toContainText("Of paper?");
    await page.keyboard.press("Escape");
    await expect.poll(() => screen(page)).toBe("title");
    // Pickups wait for the first race.
    expect(loaded.filter(url => /\/pickups\.glb$|\/life\//.test(url))).toEqual([]);
    await page.getByRole("button", { name: "Quick Race" }).press("Enter");
    // Night is a tick beside the courses, and what he chose is kept.
    const night = page.getByRole("checkbox", { name: "After dark" }), dark = () => page.evaluate(() => window.game.app.save.data.settings.dark);
    await night.press("Space");
    expect(await dark()).toBe(true);
    await night.press("Space");
    expect(await dark()).toBe(false);
    // So is who races. The vegetables are only fetched for a race with them in it.
    const patch = page.getByRole("checkbox", { name: "Botanical" });
    await patch.press("Space");
    expect(await page.evaluate(() => window.game.app.save.data.settings.botanical)).toBe(true);
    await patch.press("Space");
    await page.getByRole("button", { name: /^Sunny Side Up/ }).press("Enter");
    await expect.poll(() => screen(page), { timeout: 60000 }).toBe("race");
    await expect(page.locator("#sea")).toBeFocused();
    const horizon = () => page.evaluate(() => window.game.view.sky.look.horizon), morning = await horizon();
    await page.keyboard.down("KeyW");
    await step(page, 5);
    expect(await page.evaluate(() => window.game.race.player.travelled)).toBeGreaterThan(5);
    await page.keyboard.up("KeyW");
    await page.keyboard.press("Escape");
    await step(page, 0.05);
    expect(await screen(page)).toBe("pause");
    const held = await page.evaluate(() => window.game.race.time);
    await step(page, 1);
    expect(await page.evaluate(() => window.game.race.time)).toBe(held);
    await expect(page.locator(".hud")).toBeHidden();
    await page.keyboard.press("KeyP");
    expect(await screen(page)).toBe("race");
    // Skip to the line instead of simulating ninety seconds on a software renderer.
    await page.evaluate(() => {
        const { race } = window.game, { player } = race, { route } = race.world;
        const at = route.at(route.length - 12);
        Object.assign(player.craft, { x: at.x, z: at.z, yaw: at.yaw, vx: Math.sin(at.yaw) * 15, vz: Math.cos(at.yaw) * 15 });
        Object.assign(player, { s: route.length - 12, travelled: race.laps * route.length - 12, lap: race.laps - 1, gate: 3, lapTimes: [40] });
    });
    await page.keyboard.down("KeyW");
    await step(page, 2);
    await page.keyboard.up("KeyW");
    // Leaving the moment he is home costs him nothing.
    await page.keyboard.press("Escape");
    await step(page, 0.05);
    expect(await screen(page)).toBe("results");
    await expect(page.getByRole("button", { name: "Next course" })).toBeFocused();
    // The party's sunset doesn't follow him back out on the same course.
    expect(await horizon()).not.toBe(morning);
    await page.evaluate(() => window.game.app.race("sunny-side-up", "tour"));
    await expect.poll(() => screen(page), { timeout: 60000 }).toBe("race");
    expect(await horizon()).toBe(morning);
    await page.unroute("**/play/zest-coast/");
    // He has seen the story, so nothing asks him to press Play.
    await open(page);
    await ready(page);
    await expect.poll(() => screen(page)).toBe("title");
    expect(await page.evaluate(() => Object.keys(window.game.app.save.data.medals))).toEqual(["sunny-side-up"]);
});

test("each of his eyes follows the mouse, so one at his nose crosses them", async ({ page }) => {
    await open(page);
    await page.click("#start");
    await ready(page);
    await page.evaluate(() => window.game.app.go("title"));
    const glance = (where, deep = 0.311) => page.evaluate(([where, deep]) => {
        const { game } = window, { view, glance } = game, nose = view.own.deke.bones.head;
        for (let i = 0; i < 40; i++) {
            game.update(1 / 60);
            const at = nose.localToWorld(nose.position.clone().set(0, 0.309, deep)).project(view.camera);
            game.cursor = where === null ? null : { x: at.x + where, y: at.y };
        }
        return glance.map(eye => Math.sign(Math.round(eye.x * 5)) || 0);
    }, [where, deep]);
    // Between his eyes, and in the middle of his head: he sits at an angle, so they are apart.
    expect(await glance(0)).toEqual([1, -1]);
    expect(await glance(0, 0)).toEqual([1, -1]);
    expect(await glance(0.5)).toEqual([1, 1]);
    expect(await glance(-0.5)).toEqual([-1, -1]);
    expect(await glance(null)).toEqual([0, 0]);
});

test("the picture rests behind the course menu and the settings, and moves again after them", async ({ page }) => {
    await open(page);
    await page.click("#start");
    await ready(page);
    const rests = () => page.evaluate(() => window.game.still !== null), go = (name, options) => page.evaluate(([name, options]) => window.game.app.go(name, options), [name, options]);
    await go("title");
    expect(await rests()).toBe(false);
    for (const [name, options] of [["courses", { mode: "tour" }], ["settings", { from: "title" }]]) {
        await go(name, options);
        expect(await screen(page)).toBe(name);
        expect(await rests(), name).toBe(true);
        // Another size of window needs another picture.
        const before = await page.evaluate(() => window.game.still), { width, height } = page.viewportSize();
        await page.setViewportSize({ width: width - 100, height });
        await expect.poll(() => page.evaluate(() => window.game.still)).not.toBe(before);
        await page.setViewportSize({ width, height });
        await page.keyboard.press("Escape");
        await expect.poll(() => screen(page)).toBe("title");
        expect(await rests()).toBe(false);
    }
    await go("wardrobe");
    expect(await rests()).toBe(false);
});

test("the wardrobe dresses him and remembers, with storage blocked too", async ({ page }) => {
    await open(page, { before: () => { Storage.prototype.setItem = () => { throw new Error("full"); }; } });
    await page.click("#start");
    await ready(page);
    await page.evaluate(() => window.game.app.go("wardrobe"));
    await expect(page.getByRole("tab")).toHaveCount(13);
    await page.getByRole("tab", { name: "Eyewear" }).click();
    await page.getByRole("button", { name: /Sunglasses/ }).first().click();
    await expect.poll(() => page.evaluate(() => window.game.app.closet.draft.eyewear)).toBe("sunglasses");
    await page.getByRole("button", { name: "Wear it" }).click();
    await expect.poll(() => screen(page)).toBe("title");
    expect(await page.evaluate(() => [window.game.app.save.data.outfit.eyewear, window.game.outfit.eyewear])).toEqual(["sunglasses", "sunglasses"]);
});

test("nothing is bought until the button that names the price", async ({ page }) => {
    // A gamepad the test works by hand, counting how often the menus have looked at it.
    await open(page, {
        before: () => {
            window.pad = { connected: true, axes: [0, 0], down: -1, looks: 0 };
            navigator.getGamepads = () => { window.pad.looks++; return [{ ...window.pad, buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: i === window.pad.down })) }]; };
        }
    });
    await page.click("#start");
    await ready(page);
    const enter = () => page.evaluate(async () => {
        const { app } = window.game;
        app.save.data.points = 420;
        app.save.data.seen.opening = true;
        app.save.commit();
        await app.go("wardrobe");
    });
    const stored = () => page.evaluate(() => { const { points, bought, outfit } = window.game.app.save.data; return [points, bought, outfit.head, outfit.feet]; });
    const untouched = [420, [], "none", "water-shoes"];
    const hat = page.getByRole("button", { name: /Cowboy Hat/ });
    const buy = page.getByRole("button", { name: "Buy for 250" });
    const card = page.locator(".tryon");
    const onHim = () => page.evaluate(() => window.game.model.deke.worn.has("head"));

    await enter();
    await hat.click();
    await expect(card).toContainText("Just trying it on");
    await expect(card).toContainText("Cowboy Hat costs 250. You have 420.");
    await expect(buy).toBeVisible();
    await expect.poll(onHim).toBe(true);
    expect(await stored()).toEqual(untouched);
    // A second tap, or the button for it, takes it off again.
    await hat.click();
    await expect(card).toBeEmpty();
    await expect.poll(onHim).toBe(false);
    await hat.click();
    await page.getByRole("button", { name: "Put it back" }).click();
    await expect(card).toBeEmpty();
    // A colour picked for it goes back with it.
    await hat.click();
    await page.getByRole("button", { name: "Colour #06b6c6" }).click();
    await page.getByRole("button", { name: "Put it back" }).click();
    expect(await page.evaluate(() => window.game.app.closet.draft.tints.head)).toBeUndefined();

    // One at a time, and no button for what he can't pay.
    await hat.click();
    await page.getByRole("tab", { name: "Feet" }).click();
    await page.getByRole("button", { name: /Robot Boxes/ }).click();
    await expect(card).toContainText("180 short");
    await expect(page.getByRole("button", { name: /^Buy/ })).toHaveCount(0);
    expect(await page.evaluate(() => window.game.app.closet.trial.id)).toBe("robot-boxes");
    await page.getByRole("button", { name: "Cancel" }).click();
    await expect.poll(() => screen(page)).toBe("title");
    expect(await stored()).toEqual(untouched);

    // Wearing, dice and presets all leave it behind. Only an upright phone has presets to press during a try-on.
    const wide = page.viewportSize();
    for (const [name, then, size = wide] of [["Wear it", "title"], ["Shuffle an outfit", "wardrobe"], ["Beach Legend", "wardrobe", { width: 390, height: 844 }]]) {
        await page.setViewportSize(size);
        await enter();
        await hat.click();
        await page.getByRole("button", { name }).click();
        await expect(card).toBeEmpty();
        await expect.poll(() => screen(page), { timeout: 60000 }).toBe(then);
        expect(await page.evaluate(() => window.game.app.closet.draft.head)).not.toBe("cowboy-hat");
    }
    expect((await stored()).slice(0, 3)).toEqual(untouched.slice(0, 3));
    await page.setViewportSize(wide);

    // A reload in the middle of trying forgets it.
    await enter();
    await page.getByRole("button", { name: "Classic Deke" }).click();
    await hat.click();
    await page.reload();
    await ready(page);
    expect((await stored()).slice(0, 3)).toEqual(untouched.slice(0, 3));

    // By gamepad: south tries it on, and the d-pad finds its way to the price.
    await enter();
    // The menus ignore a press that lands before they have seen the screen, so one look with nothing held comes first.
    const press = async button => {
        for (const down of [-1, button, -1]) {
            const looks = await page.evaluate(down => { window.pad.down = down; return window.pad.looks; }, down);
            await page.waitForFunction(looks => window.pad.looks > looks + 1, looks);
        }
    };
    await hat.focus();
    await press(0);
    await expect(buy).toBeVisible();
    await expect(hat).toBeFocused();
    // South again is a change of mind, never a purchase.
    await press(0);
    await expect(card).toBeEmpty();
    await press(0);
    const focused = selector => page.evaluate(selector => Boolean(document.activeElement.closest(selector)), selector);
    for (let i = 0; i < 20 && !await focused(".tryon, .keep"); i++) await press(13);
    for (let i = 0; i < 4 && !await focused(".buy"); i++) await press(14);
    await expect(buy).toBeFocused();
    await press(0);
    await expect(card).toBeEmpty();
    await expect(hat).toBeFocused();
    expect((await stored()).slice(0, 2)).toEqual([170, ["head:cowboy-hat"]]);
});

test.describe("on a phone that prefers less motion", () => {
    test.use({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true, reducedMotion: "reduce" });
    /** Real fingers: { id: [x, y] } is every one on the glass, and after is how many milliseconds have gone by. */
    async function hands(page) {
        const session = await page.context().newCDPSession(page);
        let timestamp = 1000;
        return (type, fingers = {}, after = 20) => session.send("Input.dispatchTouchEvent", { type, timestamp: timestamp += after / 1000, touchPoints: Object.entries(fingers).map(([id, [x, y]]) => ({ id: Number(id), x, y })) });
    }
    const middle = async (page, selector) => { const { x, y, width, height } = await page.locator(selector).boundingBox(); return [x + width / 2, y + height / 2]; };

    test("two thumbs: one steers and hops, the other goes, boosts and brakes", async ({ page }) => {
        await open(page);
        await page.locator("#start").tap();
        await ready(page);
        expect(await page.evaluate(() => window.game.view.calm)).toBe(true);
        await page.evaluate(() => { const { app } = window.game; app.save.data.seen.drive = true; return app.race("sunny-side-up", "free"); });
        // Whoever learnt the old buttons is told, once.
        await expect(page.locator(".hud-tip")).toContainText("New:");
        expect(await page.evaluate(() => window.game.app.save.data.seen.thumbs)).toBe(true);
        await step(page, 3.2);
        const touch = await hands(page), left = await middle(page, ".touch-pad"), right = await middle(page, ".slide b"), at = (dx, dy) => ({ 1: [left[0] + dx, left[1]], 2: [right[0], right[1] - dy] });
        const now = () => page.evaluate(() => { const { game } = window, { input } = game.app, c = game.race.player.craft, { throttle, brake, boost, steer } = input.out; return { at: input.slide.state, throttle, brake, boost, steer, boosting: c.boosting, yaw: c.yaw, speed: Math.hypot(c.vx, c.vz) }; });
        const { yaw } = await now();
        await touch("touchStart", { 1: left });
        await touch("touchStart", at(0, 0));
        await touch("touchMove", at(50, 60));
        await step(page, 1.5);
        const riding = await now();
        expect(riding).toMatchObject({ at: "give", throttle: 1, boost: false });
        expect(riding.speed).toBeGreaterThan(5);
        expect(Math.abs(riding.yaw - yaw)).toBeGreaterThan(0.2);
        await page.evaluate(() => { window.game.race.player.craft.meter = 1; });
        await touch("touchMove", at(0, 84));
        await step(page, 0.05);
        expect(await now()).toMatchObject({ at: "boost", boosting: true });
        await touch("touchMove", at(0, -40));
        await step(page, 0.05);
        expect(await now()).toMatchObject({ at: "brake", throttle: 0, brake: 1, boosting: false });
        // Taken by a call in the middle of a boost.
        await touch("touchMove", at(50, 90));
        // The browser may answer before the page has heard of it.
        await page.evaluate(() => { window.cancelled = new Promise(done => addEventListener("touchcancel", done, { once: true })).then(() => true); });
        await touch("touchCancel");
        await page.evaluate(() => window.cancelled);
        await step(page, 0.05);
        expect(await now()).toMatchObject({ at: "rest", throttle: 0, brake: 0, boost: false, steer: 0 });
        await step(page, 1);
        const hops = () => page.evaluate(() => { const { hud } = window.game.app; if (hud.counted === undefined) { const real = hud.event.bind(hud); hud.counted = 0; hud.event = (e, race) => { if (e.type === "hop") hud.counted++; real(e, race); }; } return hud.counted; });
        await hops();
        for (const dx of [30, -30, 25, -40]) { await touch("touchStart", { 1: left }, 60); await touch("touchMove", { 1: [left[0] + dx, left[1]] }, 40); await touch("touchEnd", {}, 40); }
        await step(page, 0.3);
        expect(await hops()).toBe(0);
        await touch("touchStart", { 1: left }, 900);
        await touch("touchEnd", {}, 70);
        await touch("touchStart", { 1: left }, 110);
        await touch("touchMove", { 1: [left[0] + 60, left[1]] }, 40);
        await step(page, 0.3);
        expect(await hops()).toBe(1);
        expect((await now()).steer).toBe(1);
        // He turns the phone over with both thumbs on it. Where they landed means nothing any more, until they land again.
        await touch("touchEnd");
        await touch("touchStart", { 1: left }, 900);
        await touch("touchStart", at(0, 0));
        await touch("touchMove", at(50, 60));
        await step(page, 0.05);
        expect(await now()).toMatchObject({ throttle: 1 });
        await page.setViewportSize({ width: 390, height: 844 });
        await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
        await touch("touchMove", { 1: [60, 700], 2: [330, 500] });
        await step(page, 0.05);
        expect(await now()).toMatchObject({ at: "rest", throttle: 0, brake: 0, boost: false, steer: 0 });
        await touch("touchEnd");
    });

    test("whatever is said keeps to the side, clear of the thumbs, in every size and with the thumbs swapped", async ({ page }) => {
        await open(page);
        await page.locator("#start").tap();
        await ready(page);
        await page.evaluate(() => window.game.app.race("sunny-side-up", "tour"));
        await step(page, 3.5);
        // With less motion every change of place still takes a hundredth of a millisecond, and shows a frame later.
        await page.addStyleTag({ content: "* { transition: none !important; }" });
        for (const [width, height] of [[667, 375], [844, 390], [375, 667], [402, 874]]) for (const swapped of [false, true]) {
            await page.setViewportSize({ width, height });
            // Said and measured in one go, or what was said may be over.
            const { boxes, lines } = await page.evaluate(swapped => {
                const { app, race } = window.game, { hud } = app;
                app.save.data.settings.swapped = swapped;
                hud.swap();
                Object.assign(race.player, { wrong: 9, shield: true, chainLeft: 5, chain: ["a", "b", "c"], score: 12340 });
                hud.shown = 12340;
                hud.hint("Limey: “I brought a towel, a snack and a plan”");
                hud.pop("Peel Flip + Leaf Spin", "+1,200", "trick");
                hud.pop("Keep right of red", null, "bad.wrong");
                hud.shout("Final lap", "lap", 60000);
                hud.update(race, 0.016);
                const boxes = Object.fromEntries([".hud-left", ".hud-map", ".hud-middle", ".hud-points", ".hud-holding", ".hud-feed", ".hud-gauge", ".hud-big div", ".touch-pad", ".slide b", ".touch-top"].map(selector => { const { left, right, top, bottom } = document.querySelector(selector).getBoundingClientRect(); return [selector, { left, right, top, bottom }]; }));
                // These rows are wider than what is in them.
                for (const [row, inside] of [[".hud-middle", ".hud-lost > *"], [".hud-points", ".hud-points > *"]]) {
                    const all = [...document.querySelectorAll(inside)].map(e => e.getBoundingClientRect()).filter(r => r.width);
                    Object.assign(boxes[row], { left: Math.min(...all.map(r => r.left)), right: Math.max(...all.map(r => r.right)) });
                }
                return { boxes, lines: [...document.querySelectorAll(".hud-feed :is(.pop, .hud-tip > div)")].filter(e => e.offsetParent).length };
            }, swapped);
            Object.assign(boxes[".hud-big div"], { left: width / 2 - 60, right: width / 2 + 60 });
            const where = width + "x" + height + (swapped ? " swapped" : "");
            for (const [name, a] of Object.entries(boxes)) {
                expect(a.left >= 0 && a.top >= 0 && a.right <= width && a.bottom <= height, name + " is on the screen, " + where).toBe(true);
                for (const [other, b] of Object.entries(boxes)) if (name < other) expect(a.right > b.left + 1 && b.right > a.left + 1 && a.bottom > b.top + 1 && b.bottom > a.top + 1, [name, "on", other, where, JSON.stringify([a, b])].join(" ")).toBe(false);
            }
            // He is in the middle of the screen, from a third of the way down.
            expect(boxes[".hud-feed"].bottom, where).toBeLessThan(height * 0.42);
            expect(boxes[".hud-feed"].left, where).toBeGreaterThan(width < height ? width * 0.3 : width * 0.55);
            expect(lines).toBe(width > height ? 1 : 2);
        }
    });
});

/** A room with one friend in it, who never moves, played by the test. */
async function friend(page, name, { voice = false } = {}) {
    page.friends = true;
    await page.route(STATUS, route => route.fulfill({ json: { voice }, headers: { "access-control-allow-origin": "*" } }));
    const began = Date.now(), now = () => Math.floor((Date.now() - began) * 60 / 1000), room = { sockets: [], said: [] };
    const state = {
        t: "room", world: 1, phase: "lobby", host: 0, anyone: false, closing: false, setup: { course: "sunny-side-up", laps: 1, catch_up: true }, load: 1, again: null, race: null,
        players: [{ seat: 0, name, rules: RULES, ready: true, loaded: true, away: false, points: 0 }, { seat: 1, name: "", rules: RULES, ready: false, loaded: false, away: false, points: 0 }]
    };
    room.state = state;
    room.tell = more => room.sockets.at(-1).send(JSON.stringify({ ...Object.assign(state, more), now: now() }));
    room.start = (course = "sunny-side-up", world = 2) => {
        const riders = state.players.map(({ seat, name }) => ({ seat, name, finish: null, place: null, points: 0 }));
        room.tell({ world, phase: "race", race: { race: world, course, laps: 1, catch_up: true, start: now() + 60, last_lap: null, ends: null, over: false, riders } });
    };
    await page.routeWebSocket("wss://zest-coast.xavierlange.com/play", socket => {
        room.sockets.push(socket);
        socket.onMessage(message => {
            if (typeof message !== "string") {
                if (message[0] !== 1) return;
                const answer = Buffer.alloc(13);
                message.copy(answer, 0, 0, 9);
                answer.writeUInt32LE(Date.now() - began, 9);
                return socket.send(answer);
            }
            const said = JSON.parse(message);
            room.said.push(said);
            if (said.t !== "hello") return;
            state.players[1].name = said.name;
            socket.send(JSON.stringify({ t: "welcome", v: 1, code: "K7M2QX", seat: 1, token: "0".repeat(32), now: now(), away: 0, progress: null }));
            socket.send(JSON.stringify({ t: "kit", seat: 0, kit: "{\"head\":\"<img src=x>\"}" }));
            room.tell();
        });
    });
    return room;
}

test("a link leads to friends: a name, the water, a race, and home when the server goes", async ({ page }) => {
    const room = await friend(page, "<img src=x>", { voice: true });
    await open(page, { hash: "#K7M2QX" });
    await expect(page.locator("#start")).toHaveText("Join friends");
    await page.click("#start");
    await ready(page);
    await page.getByLabel("Your name").fill("Pip");
    await page.getByRole("button", { name: "Join" }).dblclick();
    await expect(page.locator(".crew-list li")).toHaveText([/^<img src=x>/, /^Pip/], { timeout: 100000 });
    expect(room.said[0]).toMatchObject({ t: "hello", name: "Pip", room: "K7M2QX", token: null });
    expect(room.sockets.length).toBe(1);
    await expect.poll(() => room.said.some(m => m.t === "loaded")).toBe(true);
    await step(page, 0.1);
    await expect(page.locator(".name-tag img, .crew img")).toHaveCount(0);
    // Voice is his to turn on, and a browser that keeps the microphone to itself stops nothing.
    await page.evaluate(() => { navigator.mediaDevices.getUserMedia = async () => { throw new DOMException("", "NotAllowedError"); }; });
    await page.getByRole("button", { name: "Voice chat" }).click();
    await page.getByRole("button", { name: "Turn on voice" }).click();
    await expect(page.getByText("Your browser blocked the microphone.")).toBeVisible();
    await page.keyboard.press("Escape");
    expect(await screen(page)).toBe("race");
    // Nothing a friend sends stops the ride.
    for (const bad of ["{", '{"t":"room"}', '{"t":"kit","seat":0,"kit":7}', '{"t":"emote","seat":0,"id":"nope","now":1}', Buffer.from([2, 1, 0, 0, 0, 40, 1, 1]), Buffer.from([2, 1, 0, 0, 0, 40, 1, 0, 0, 0, ...Array(40).fill(255)])]) room.sockets.at(-1).send(bad);
    await page.getByRole("button", { name: "Ready" }).click();
    await expect.poll(() => room.said.some(m => m.t === "ready" && m.on)).toBe(true);
    room.start();
    await expect.poll(() => page.evaluate(() => window.game.race.mode)).toBe("tour");
    await expect(page.locator(".crew")).toBeHidden();
    await step(page, 0.1);
    expect(await page.evaluate(() => window.game.race.racers.map(r => r.name))).toEqual(["<img src=x>", "Pip"]);
    room.sockets.at(-1).send(JSON.stringify({ t: "bye", why: "restart" }));
    await expect(page.getByRole("heading", { name: "The server is having a nap" })).toBeVisible();
    await page.getByRole("button", { name: "Back to the beach" }).click();
    await expect.poll(() => screen(page), { timeout: 60000 }).toBe("title");
    expect(new URL(page.url()).hash).toBe("");
});

test("leaving friends while their course is built ends at the beach, and a course that never arrives holds nobody up", async ({ page }) => {
    const room = await friend(page, "Pip"), where = () => page.evaluate(() => { const { game } = window, { race, view, app } = game; return [app.screen, game.state, view.world?.course.id, race.world.course.id]; });
    const follow = course => { Object.assign(room.state.setup, { course }); return page.evaluate(() => { location.hash = "#K7M2QX"; }); };
    let late = null;
    await page.route("**/far/sandbox-shoals.webp", route => { late = route; });
    await open(page);
    await page.click("#start");
    await ready(page);
    await page.evaluate(() => {
        const { app, view } = window.game, { enter } = view;
        app.save.data.name = "Deke";
        void app.go("title");
        // Out again the moment his friends' course starts to go up.
        view.enter = (...what) => { view.enter = enter; const work = enter.apply(view, what); document.body.dispatchEvent(new KeyboardEvent("keydown", { code: "Escape", bubbles: true })); return work; };
    });
    await follow("cedar-cove");
    await expect.poll(() => page.evaluate(() => { const { app, building, view } = window.game; return Boolean(view.world) && !app.friends && !app.behindIt && !building && app.screen; }), { timeout: 100000 }).toBe("title");
    await expect.poll(where, { timeout: 60000 }).toEqual(["title", "title", "sunny-side-up", "sunny-side-up"]);
    // A picture of the next one never comes, and the host goes somewhere else.
    await follow("sandbox-shoals");
    await expect.poll(() => late !== null, { timeout: 100000 }).toBe(true);
    room.tell({ world: 7, load: 7, setup: { ...room.state.setup, course: "sunset-zest" } });
    await expect.poll(where, { timeout: 100000 }).toEqual(["race", "race", "sunset-zest", "sunset-zest"]);
    await expect(page.locator(".veil.on")).toHaveCount(0);
    await late.continue();
});

test("the host moves a race to another course at once, on a server that can, and nothing of the old race is left", async ({ page }) => {
    const room = await friend(page, "<img src=x>"), change = page.getByRole("button", { name: "Change course" }), news = page.locator(".news");
    const menu = async () => { await page.locator("#sea").focus(); await page.keyboard.press("Escape"); await step(page, 0.05); await expect(page.getByRole("heading", { name: "Menu" })).toBeVisible(); };
    await open(page, { hash: "#K7M2QX" });
    await page.click("#start");
    await ready(page);
    await page.getByLabel("Your name").fill("Pip");
    await page.getByRole("button", { name: "Join" }).click();
    await expect(page.locator(".crew-list li")).toHaveCount(2, { timeout: 100000 });
    // Who races and who watches is the host's to say, on a server that passes it on.
    const patch = page.getByRole("checkbox", { name: "Botanical" }), plain = { course: "sunny-side-up", laps: 1, catch_up: true }, green = '{"botanical":true}';
    room.tell({ host: 1 });
    await expect(page.getByLabel("Course")).toBeVisible();
    await expect(patch).toHaveCount(0);
    room.tell({ setup: { ...plain, more: "" } });
    await patch.click();
    await expect.poll(() => room.said.find(m => m.t === "setup")?.more).toBe(green);
    room.tell({ world: 9, setup: { ...plain, more: green } });
    await expect(patch).toBeChecked();
    await expect.poll(() => page.evaluate(() => { const { race, view } = window.game; return [race.botanical, view.crowded]; }), { timeout: 60000 }).toEqual([true, true]);
    // And whether it is night, for everybody at once, day and night on the same water.
    const night = page.getByRole("checkbox", { name: "After dark" }), dark = () => page.evaluate(() => window.game.view.look.dark);
    await night.click();
    await expect.poll(() => room.said.findLast(m => m.t === "setup")?.more).toBe('{"night":true,"botanical":true}');
    room.tell({ world: 10, setup: { ...plain, more: '{"night":true}' } });
    await expect(night).toBeChecked();
    await expect.poll(dark, { timeout: 60000 }).toBe(true);
    room.tell({ world: 11, setup: { ...plain, more: "" } });
    await expect.poll(dark, { timeout: 60000 }).toBe(false);
    room.tell({ setup: plain });
    room.start();
    await expect.poll(() => page.evaluate(() => window.game.race.mode)).toBe("tour");
    // This server is from before, and would hang up.
    await menu();
    await expect(change).toHaveCount(0);
    const setup = { course: "sunny-side-up", laps: 1, catch_up: true, more: '{"night":true}' };
    room.tell({ setup });
    await expect(change).toBeVisible();
    // Somebody else's race to stop.
    room.tell({ host: 0 });
    await expect(change).toHaveCount(0);
    room.tell({ host: 1 });
    await page.evaluate(() => {
        const { game } = window, { friends, app, race } = game;
        friends.on_duck({ from: 0, to: 1 });
        app.hud.shout("Final lap!", "lap", 60000);
        race.player.craft.cough = 1;
        race.player.score = 500;
    });
    await change.click();
    await expect(page.getByRole("button", { name: /^Sunny Side Up/ })).toBeDisabled();
    await page.keyboard.press("Escape");
    await change.click();
    expect(room.said.some(m => m.t === "switch")).toBe(false);
    await page.getByRole("button", { name: /^Cedar Cove/ }).click();
    await expect.poll(() => room.said.find(m => m.t === "switch")).toEqual({ t: "switch", world: 2, ...setup, course: "cedar-cove" });
    const points = await page.evaluate(() => window.game.app.save.data.points);
    room.tell({ world: 3, load: 2, phase: "loading", race: null, setup: { ...setup, course: "cedar-cove" } });
    await expect(news).toContainText("You switched to");
    await expect(news).toContainText("Cedar Cove");
    await expect(page.locator(".hud")).toBeHidden();
    await expect.poll(() => room.said.some(m => m.t === "loaded" && m.load === 2), { timeout: 100000 }).toBe(true);
    await step(page, 0.1);
    expect(await page.evaluate(() => { const { race, view, app } = window.game, { player: p } = race; return [race.world.course.id, p.craft.cough > 0, p.score, Boolean(view.duck?.parent), app.hud.big.childElementCount, app.hud.pops.childElementCount]; })).toEqual(["cedar-cove", false, 0, false, 0, 0]);
    room.start("cedar-cove", 4);
    await expect.poll(() => page.evaluate(() => window.game.race.mode)).toBe("tour");
    expect(await page.evaluate(() => window.game.app.save.data.points)).toBe(points);
    // The friend does it this time, and his name is only ever a name.
    room.tell({ world: 5, load: 3, host: 0, phase: "loading", race: null, setup });
    await expect(news).toContainText("<img src=x> switched to");
    await expect(news.locator("img")).toHaveCount(1);
    await expect.poll(() => page.evaluate(() => window.game.race.world.course.id), { timeout: 100000 }).toBe("sunny-side-up");
});

test("the sea the craft rides is the sea on screen", async ({ page }) => {
    const { outputFiles } = await build({
        stdin: {
            resolveDir: import.meta.dirname, contents: `
                import * as THREE from "three/webgpu";
                import { uv, vec2, vec4 } from "three/tsl";
                import { SeaNodes } from "../render/water.js";
                import { Sea } from "../sim/waves.js";
                window.compare = async () => {
                    const renderer = new THREE.WebGPURenderer({ forceWebGL: true });
                    await renderer.init();
                    const waves = {
                        swells: [{ toward: 20, length: 26, height: 1.4, sharp: 1.8 }, { toward: -35, length: 13, height: 0.6, sharp: 1.6 }, { toward: 75, length: 7, height: 0.2 }],
                        roller: { x: 5, z: -3, toward: 200, height: 3, width: 50, crest: 4, every: 6, speed: 6, run: 160 }
                    };
                    const sea = new Sea(waves), nodes = new SeaNodes();
                    nodes.load(sea.waves);
                    // The last lap moves both while the race is on.
                    sea.level = -0.5;
                    Object.assign(sea.waves.roller, { height: 4, crest: 6 });
                    const t = 9.3, span = 60, size = 24;
                    nodes.update(sea, t, { x: 0, z: 0 });
                    const material = new THREE.MeshBasicNodeMaterial();
                    material.fragmentNode = vec4(nodes.surface(uv().sub(0.5).mul(span)).xyz, 1);
                    const target = new THREE.RenderTarget(size, size, { type: THREE.FloatType, depthBuffer: false });
                    renderer.setRenderTarget(target);
                    new THREE.QuadMesh(material).render(renderer);
                    const pixels = await renderer.readRenderTargetPixelsAsync(target, 0, 0, size, size);
                    let worst = 0, tallest = 0;
                    for (let row = 0; row < size; row++) for (let col = 0; col < size; col++) {
                        const x = ((col + 0.5) / size - 0.5) * span, z = (0.5 - (row + 0.5) / size) * span;
                        const h = sea.height(x, z, t);
                        const i = (row * size + col) * 4;
                        tallest = Math.max(tallest, h);
                        worst = Math.max(worst, Math.min(Math.abs(h - pixels[i]), 99));
                    }
                    return { worst, tallest };
                };`
        },
        bundle: true, write: false, format: "iife", plugins: [oneThree]
    });
    await page.goto("/play/zest-coast/");
    await page.addScriptTag({ content: outputFiles[0].text });
    const { worst, tallest } = await page.evaluate(() => window.compare());
    expect(tallest).toBeGreaterThan(2);
    expect(worst).toBeLessThan(0.02);
});
