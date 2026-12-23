import { test, expect } from "@playwright/test";
import { course } from "../rules.js";

test.beforeEach(async ({page, baseURL}) => {
    const errors = [];
    page.on("pageerror", error => errors.push(String(error)));
    page.on("console", message => {
        if (message.type() === "error") errors.push(message.text());
    });
    page.on("request", request => {
        if (/^https?:/.test(request.url()) && !request.url().startsWith(baseURL + "/")) errors.push(request.url());
    });
    page.on("response", response => {
        if (response.status() >= 400) errors.push(response.url());
    });
    page.errors = errors;
});
test.afterEach(async ({page}) => expect(page.errors).toEqual([]));

async function start(page) {
    // Observe the scene from the test document. The production bundle has no test API.
    await page.route("**/play/", async route => {
        const response = await route.fetch();
        await route.fulfill({ response, body: (await response.text()).replace("start(audio);", "window.game = start(audio);") });
    });
    await page.goto("/play/");
    await page.click("#start");
    await page.locator(".story button").waitFor();
    await page.locator(".story button").click();
    await expect(page.locator("#field")).toBeFocused();
}

test("footer discovery, deferred startup, pause, reset, mute and respawn", async ({page}) => {
    const gameRequests = [];
    page.on("request", req => { if (req.url().includes("/assets/game/")) gameRequests.push(req.url()); });
    await page.goto("/");
    const link = page.locator(".play-link");
    await link.hover();
    expect(gameRequests).toEqual([]);
    await expect(link).toHaveAttribute("href", "/play/zest-coast/");
    await page.goto("/play/");
    await expect(page.locator("#start")).toBeVisible();
    expect(gameRequests.some(url => url.endsWith("play.js"))).toBe(false);
    await page.click("#mute");
    await start(page);
    await expect(page.locator("#mute")).toHaveText("Unmute");
    await page.keyboard.down("ArrowRight");
    await expect(page.locator("#hint")).toContainText("127");
    await page.keyboard.up("ArrowRight");
    await page.keyboard.press("Escape");
    await expect(page.locator("#panel h2")).toHaveText("Paused");
    await page.keyboard.press("Escape");
    await expect(page.locator("#field")).toBeFocused();
    await page.evaluate(() => {
        Object.defineProperty(document, "hidden", { configurable: true, value: true });
        document.dispatchEvent(new Event("visibilitychange"));
    });
    await page.getByText("Restart run").click();
    await expect(page.locator(".story")).toBeVisible();
});

async function traverse(page) {
    await page.evaluate(() => {
        const scene = window.game.scene.scenes[0];
        const target = document.getElementById("field");
        const send = (code, type = "keydown") => target.dispatchEvent(new KeyboardEvent(type, { code, bubbles: true }));
        const tap = code => { send(code); send(code, "keyup"); };
        send("ArrowRight");
        const drive = () => {
            if (scene.mode !== "play") return;
            const body = scene.hero.body;
            const x = body.center.x;
            if (scene.near) {
                send("ArrowRight", "keyup");
                tap("Enter");
                scene.events.off("preupdate", drive);
                return;
            }
            if (!body.blocked.down) return;
            const p = scene.ledges.find(p => x >= p.x && x <= p.end);
            if (!p) return;
            const hazard = scene.hazards.find(h => h.base > p.x && h.base < p.end);
            const obstacle = p.spike || hazard?.base;
            if (obstacle && obstacle-x > 0 && obstacle-x <= 45) tap("Space");
            if (p.end-x < 12 && p !== scene.ledges.at(-1)) {
                tap("Space");
                if (p.gap > 90) tap("ShiftLeft");
            }
        };
        scene.events.on("preupdate", drive);
    });
    for (let i=0; i<35; i++) {
        await page.clock.runFor(1000);
        const status = await page.evaluate(() => {
            const s = window.game.scene.scenes[0];
            return [s.mode, s.state.index, s.hero.x, s.hero.y, s.hero.body.blocked.down, document.querySelector("#hint").textContent];
        });
        if (status[0] !== "play") return;
        if (i === 34) throw Error("Did not reach the terminal: " + JSON.stringify(status));
    }
}

test("surf through all three levels, request both reviews and merge", async ({page}) => {
    await page.clock.install({ time: new Date("2026-01-01") });
    await start(page);
    await page.clock.pauseAt(new Date("2026-01-01T00:00:10Z"));
    const choose = text => page.getByRole("button", {name: text, exact:true}).click();
    for (const [index, sector] of course.entries()) {
        await traverse(page);
        if (sector.pipe) {
            await choose("cat stdin");
            await choose("filter green");
            await choose("emit checks");
        } else if (sector.grant) {
            if (index === 1) {
                await choose("Read PR #42/diff 5s");
                await expect(page.locator("#hint")).toContainText("126");
                await page.clock.runFor(600);
                await traverse(page);
                await choose("Read + write All endpoints 3600s");
                await expect(page.locator("#radius")).toContainText("1");
            } else {
                await choose(sector.grant.join(" ")+"s");
            }
            if (sector.check === "Test") {
                await choose("Next");
                await choose("Review Rooftop");
            }
        } else {
            if (sector.reviewer === "Kit") await choose("Show review");
            await choose("Collect "+sector.reviewer+"’s LGTM");
        }
    }
    await choose("Merge PR #42");
    await expect(page.locator(".won h2")).toHaveText("PR #42 merged!");
    expect(await page.evaluate(() => Number(localStorage.getItem("deke.best")))).toBeGreaterThan(0);
    await choose("Play again");
    await expect(page.locator(".story")).toBeVisible();
});

test.describe("touch controls", () => {
    test.use({ viewport: {width: 375, height: 740}, hasTouch: true, isMobile: true, reducedMotion: "reduce" });
    test("run and jump together with storage blocked", async ({page}) => {
        await page.addInitScript(() => {
            Object.defineProperty(window, "localStorage", {get() { throw Error("Storage disabled"); }});
        });
        await start(page);
        const cdp = await page.context().newCDPSession(page);
        const point = async (key, id) => {
            const {x,y,width,height} = await page.locator('[data-key="'+key+'"]').boundingBox();
            return { x: x+width/2, y: y+height/2, id };
        };
        const right = await point("Right", 1);
        const jump = await point("Jump", 2);
        const touch = touchPoints => cdp.send("Input.dispatchTouchEvent", {
            type: touchPoints.length ? "touchStart" : "touchEnd", touchPoints
        });
        await touch([right]);
        await page.waitForFunction(() => window.game.scene.scenes[0].hero.x > 60);
        await touch([right, jump]);
        await page.waitForFunction(() => {
            const scene = window.game.scene.scenes[0];
            return scene.reduced && scene.hero.y < 165 && scene.hero.body.velocity.x > 0;
        }, null, {timeout: 2500});
        await touch([]);
        await page.locator("#mute").tap();
        await expect(page.locator("#mute")).toHaveText("Unmute");
        await page.locator("#pause").tap();
        await expect(page.locator(".pause")).toBeVisible();
        expect(await page.evaluate(() => document.body.scrollWidth <= innerWidth)).toBe(true);
    });
});
