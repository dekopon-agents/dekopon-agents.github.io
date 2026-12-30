import { Vector3 } from "three/webgpu";
import { resultsOf } from "./render/look.js";
import { RIDING, VEILED } from "./render/ready.js";
import { View, tall } from "./render/view.js";
import { RacerView } from "./render/racer.js";
import { EYES } from "./render/deke.js";
import { COURSES, course } from "./courses/index.js";
import { STEP } from "./sim/craft.js";
import { settled } from "./sim/plunge.js";
import { Race } from "./sim/race.js";
import { cleanOutfit } from "./sim/wardrobe.js";
import { Save } from "./save.js";
import { Worlds } from "./worlds.js";
import { Latest } from "./latest.js";
import { Beat, Judge } from "./pace.js";
import { Flight, machine } from "./flight.js";
import { PARTED } from "./render/camera.js";
import { App } from "./ui/app.js";

/** The poster outfit. */
const HERO = { torso: "peel-jacket", eyewear: "sunglasses" };

const TAU = Math.PI * 2;
const seen = [new Vector3(), new Vector3()];
const smooth = (now, want, dt, rate) => now + (want - now) * Math.min(1, dt * rate);

/** The live scene and its clock. ui/app.js decides which of these scenes is showing. */
export class Game {
    constructor(canvas, options = {}) {
        this.cursor = null;
        this.glance = [{ x: 0, y: 0 }, { x: 0, y: 0 }];
        this.canvas = canvas;
        this.view = new View(canvas, options);
        this.manual = Boolean(options.manual);
        this.chosen = Boolean(options.chosen);
        this.worlds = new Worlds(this.view.quality.land);
        /** Where he has been sent. He ends up where he was sent last, whatever became of the way to anywhere else. */
        this.trips = new Latest();
        this.spare = 0;
        this.state = null;
        /** After dark, from the next course entered on. */
        this.dark = false;
        /** The vegetables instead of the fruit, from then on too. */
        this.botanical = false;
        /** How lively the water is, from then on too: a name out of sim/wash.js. */
        this.water = "splash";
        this.outfit = cleanOutfit(options.outfit ?? HERO);
        this.wanted = 0;
    }

    get stage() { return this.view.stage; }

    async load() {
        await this.view.load();
        return this;
    }

    /** Off to somewhere else, and nowhere until he is there. Returns what to wait with on the way. */
    setOff() {
        this.state = "loading";
        return this.trips.begin();
    }

    /** Onto a course. Whatever has to come from outside is waited for before anything on screen is touched. */
    async enter(id, how = {}, step = this.setOff()) {
        const there = course(id), { dark, botanical } = this;
        const [world, fans] = await step(Promise.all([this.worlds.get(there), this.view.prepare(there, dark, how.stocked !== false, botanical)]));
        await this.change(step, () => this.build(world, { ...how, fans }, dark, botanical));
        return world;
    }

    /** Change what is on screen. One at a time, or two would build into one scene, and not at all for a trip that is off by the time its turn comes. */
    change(step, work) {
        const turn = async () => {
            await step();
            // What is only half built is neither moved nor drawn.
            this.building = true;
            try { return await work(); } catch (error) { this.view.world = null; throw error; } finally { this.building = false; }
        };
        return step(this.changing = Promise.resolve(this.changing).catch(() => {}).then(turn));
    }

    async build(world, how, dark, botanical) {
        const moved = this.view.world !== world, bare = how.stocked !== false && !this.view.stocked;
        this.view.indoors(false);
        this.view.dark = dark;
        this.view.botanical = botanical;
        if (moved) await this.view.enter(world, how);
        // The results had a sunset of their own.
        else if (this.view.party) this.view.relight();
        await Promise.all([this.view.nightfall(), this.view.turnout()]);
        // The title goes without, and a race there may come next.
        if (how.stocked !== false) await this.view.stock();
        // The first course has everything else to wait for as well.
        if ((moved || bare) && !this.manual) await this.view.unveil();
    }

    async start(id = COURSES[0].id, { ghost = null, ...options } = {}) {
        const { view } = this, step = this.setOff(), world = await this.enter(id, {}, step);
        // Against the clock every try is the same, so times and ghosts compare.
        const chance = this.manual || options.mode === "attack" ? undefined : Math.floor(Math.random() * 1e6);
        this.race = new Race(world, { botanical: this.botanical, water: this.water, chance, ...options });
        await step(view.seatRacers(this.race, racer => racer.wear(this.outfit)));
        await view.haunt(ghost, this.outfit);
        // Them too.
        if (!this.manual) await this.change(step, () => view.unveil());
        // The party afterwards may be under another sky.
        void view.painted(resultsOf(world.course).sky.clouds).catch(() => {});
        view.party = false;
        view.life?.clear();
        await step();
        view.chase.reset(this.race.player.craft);
        view.place3d(this.race.player.craft);
        this.state = "race";
        this.spare = 0;
        this.advance(0, null);
    }

    /** Fetch what a course is made of and have its ground and water worked out ahead of time, so that entering it is quick. */
    async prepare(id) { await Promise.all([this.view.prepare(course(id), this.dark, true, this.botanical), this.worlds.get(course(id))]); }

    /** What a race that was called off had in the air. */
    clear() {
        const { view, race } = this;
        race.finale?.rest();
        race.drain();
        view.spray.clear();
        view.sparks.pool.clear();
        view.life?.clear();
        view.crater?.removeFromParent();
        view.dug = view.roar = 0;
    }

    known(id) { return COURSES.some(c => c.id === id); }

    /** Friends on the water. Whoever is dressed is there at once, the others as their clothes arrive. */
    muster(race, fresh) {
        const { view } = this;
        this.state = "race";
        view.party = false;
        view.life?.clear();
        void view.haunt(null);
        // The host may have changed the cast or the hour without leaving the course.
        Object.assign(view, { botanical: race.botanical, dark: this.dark });
        void view.turnout();
        void view.nightfall();
        const all = view.muster(race);
        if (!fresh) return all;
        view.chase.reset(race.player.craft);
        view.place3d(race.player.craft);
        return all;
    }

    /** Title screen: Deke idling off the beach with the fans behind him. */
    async beach() {
        this.dark = this.botanical = false;
        const { view } = this, step = this.setOff(), world = await this.enter(COURSES[0].id, { stocked: false }, step);
        this.race = new Race(world, { mode: "free" });
        this.race.finale?.rest();
        await step(view.seatRacers(this.race, racer => racer.wear(this.outfit)));
        await step(view.haunt(null));
        if (!this.manual) await this.change(step, () => view.unveil());
        const c = this.race.player.craft, spot = world.course.title ?? { x: c.x, z: c.z, yaw: 180 };
        Object.assign(c, { x: spot.x, z: spot.z, yaw: spot.yaw * Math.PI / 180, y: 0 });
        view.own.jump(c);
        view.party = false;
        view.life?.clear();
        view.place3d(c);
        this.home = { x: spot.x, z: spot.z, yaw: c.yaw };
        this.state = "title";
        this.spare = 0;
        this.idle = 0;
    }

    /** Wardrobe: Deke on the turntable. */
    async garage(outfit) {
        const { view } = this, step = this.setOff();
        this.wanted++;
        await step(view.furnish());
        await this.change(step, () => view.indoors(true));
        this.model ??= new RacerView(view, "deke");
        this.model.apply(outfit, await step(this.model.fetch(outfit)));
        view.show(this.model);
        if (!this.manual) await this.change(step, () => view.unveil(false));
        this.turn = { yaw: 0, speed: 0, to: null, zoom: 0.8, high: 0.74, want: 1, wantHigh: 0.74, craft: 0 };
        this.state = "garage";
    }

    /** Try something on. Only the latest request wins. */
    async dressUp(outfit, craft) {
        const ask = ++this.wanted;
        const pieces = await this.model.fetch(outfit);
        if (ask === this.wanted) this.model.apply(outfit, pieces);
        this.turn.craft = craft ? 1 : 0;
    }

    async redress(outfit) {
        this.outfit = outfit;
        await (this.state === "garage" ? this.model : this.view.own)?.wear(outfit);
    }

    emote(name) { (this.state === "garage" ? this.model : this.view.own)?.play(name, 2); }
    spinTo(yaw) { this.turn.to = yaw; }

    frame(slot) {
        const [zoom, high] = { head: [1.12, 0.86], face: [1.6, 0.98], eyewear: [1.6, 1.02], neck: [1.35, 0.84], torso: [1.25, 0.74], arms: [1.2, 0.72], hand: [1.08, 0.74], waist: [1.3, 0.60], feet: [1.4, 0.44], craft: [0.92, 0.66] }[slot] ?? [1, 0.74];
        Object.assign(this.turn, { want: zoom, wantHigh: high });
        this.turn.to = slot === "back" ? Math.PI : this.turn.to ?? (Math.abs(Math.sin(this.turn.yaw / 2)) > 0.8 ? 0 : null);
    }

    /** Advance the rules in fixed steps and leave the remainder for easing. */
    advance(dt, input) {
        const { race, view, friends } = this, player = view.own, act = input?.read(dt) ?? STILL;
        // With friends the ticks come from the clock they share.
        const ease = friends ? friends.advance(act, this.autopilot) : this.ticks(dt, act);
        for (const event of race.drain()) this.happened(event);
        friends?.report();
        const c = race.player.craft;
        // The others may be a while yet, so then he is followed again.
        if (friends && view.chase.parted?.time > PARTED) view.chase.reset(c);
        // Among friends his own clothes may still be on their way.
        if (!player) return;
        view.update(dt, { race, ease, time: race.clock - STEP * (1 - ease) });
        if (player.sat && !view.calm) view.chase.orbit(player.sat, { yaw: player.sat.yaw, back: 4.3, up: 0.19, high: 0.52, fov: 46 });
        else view.chase.update(dt, player.at, c, race.world, view.time, { rear: act.rear, count: -race.time, churn: c.flying ? 0 : c.churn });
        if (input?.took("wave")) this.wave();
        if (input?.took("recover")) race.recover();
    }

    ticks(dt, act) {
        const { race, view } = this;
        let ticks = 0;
        this.spare += dt;
        while (this.spare >= STEP && ticks++ < 6) {
            this.spare -= STEP;
            race.step(this.autopilot ? this.autopilot.steer(race.player, race.world, race.clock, race.finale) : act);
            for (const racer of race.racers) view.rider(racer)?.snapshot(racer.craft);
        }
        if (this.spare > STEP) this.spare = 0;
        return this.spare / STEP;
    }

    /** Waving near the sand sets the fans off. */
    wave() {
        const { race, view } = this;
        view.own.play(this.outfit.emote, 1.8);
        this.app?.audio.cue("emote", { name: this.outfit.emote });
        this.friends?.emote(this.outfit.emote);
        if (view.fansClose > 48) return;
        view.roar = 3;
        this.app?.audio.cue("cheer");
        this.app?.hud.pop("The crowd goes bananas", race.payWave() ? "+1 slice" : null, "good");
    }

    happened(event) {
        const { view, race } = this, mine = event.racer === race.player, c = event.racer?.craft;
        if (event.type === "land") {
            view.rider(event.racer)?.hit(event, c);
            // Sinking softens the jolt.
            if (mine) { view.chase.kick(Math.min(1, event.hit * 0.09) * (1 - event.plunge * 0.5)); view.chase.thump(Math.min(16, event.hit) * event.plunge); }
        }
        if (event.type === "lurch") {
            view.rider(event.racer)?.lurch(event.force, c);
            if (mine) { view.chase.kick(0.25 + event.force * 0.45); view.chase.lurch(event.force); }
        }
        if (event.type === "buoy-hit") event.buoy.kick = 1;
        if (mine && ["bump", "wipeout", "pinch"].includes(event.type)) view.chase.kick(0.8);
        if (event.type === "combo") view.applaud(event);
        if (mine && event.type === "combo" && view.fansClose < 70) view.roar = 2;
        if (event.type === "recover") {
            const rider = view.rider(event.racer);
            rider?.jump(event.racer.shown ?? c);
            rider?.settle();
            if (mine && event.asked) view.chase.reset(c);
        }
        if (event.type === "pickup") view.sparkle(event);
        if (mine && event.type === "finish") { view.chase.part(c); view.own.play(this.outfit.emote, 1.8); }
        if (event.type === "show") view.life?.show(event.racer, event.grand);
        if (event.type === "pinch") view.life?.pinched(event);
        if (event.type === "finale" && event.stage === "paid") view.finale?.paid(event.racer);
        this.app?.event(event);
    }

    /** Results: a trophy, everybody waving, and the hour of day the course keeps for it. */
    party(results) {
        const { view, race } = this, c = race.player.craft;
        race.finale?.rest();
        view.place3d(c);
        const { party, title } = race.world.course, spot = this.home = view.podium(party ?? title ?? c, results.place);
        // After dark the night stays as it is.
        if (!view.dark) { const { sky, water } = resultsOf(race.world.course); view.setLook(sky, water, tall(race.world.course)); }
        Object.assign(c, { x: spot.x, z: spot.z, yaw: spot.yaw, vx: 0, vz: 0, vy: 0, y: 0, flying: false, down: 0, spinout: 0, whirl: 0, rush: 0, trick: null, flip: 0, twist: 0, barrel: 0, lean: 0, landing: 0, boosting: false, throttle: 0, steer: 0 });
        settled(c);
        view.own.jump(c);
        view.own.settle();
        for (const r of view.racers) if (r !== view.own) r.root.visible = false;
        view.watch.set(c.x, 0, c.z);
        view.party = true;
        Object.assign(race.player, { gaze: -0.75, gazing: null });
        this.idle = -0.001;
        this.state = "party";
    }

    photo({ yaw, up, back }) {
        const { view } = this;
        view.update(0, { race: this.race, ease: 1, time: view.time });
        view.chase.orbit(view.own.at, { yaw, up, back, fov: 46 });
        this.render();
    }

    /** Floating gently in place, for the title and results. */
    float(dt) {
        const { race, view, home } = this, c = race.player.craft, player = view.own;
        this.idle += dt;
        race.clock += dt;
        const t = race.clock, sea = race.world;
        const sin = Math.sin(home.yaw), cos = Math.cos(home.yaw);
        c.yaw = home.yaw + Math.sin(t * 0.4) * 0.06;
        const bow = sea.surface(c.x + sin * 0.8, c.z + cos * 0.8, t), stern = sea.surface(c.x - sin * 0.8, c.z - cos * 0.8, t), right = sea.surface(c.x - cos * 0.5, c.z + sin * 0.5, t), left = sea.surface(c.x + cos * 0.5, c.z - sin * 0.5, t);
        c.y = (bow + stern + left + right) / 4;
        c.pitch = Math.atan((bow - stern) / 1.6) * 0.8;
        c.roll = Math.atan(left - right) * 0.6;
        player.jump(c);
        const partying = this.state === "party";
        if (!player.emote && this.idle % (partying ? 4 : 7) < dt) player.play(partying && Math.random() < 0.4 ? this.outfit.emote : "wave", 2.6);
        race.player.cheer = partying ? 1 : 0;
        view.update(dt, { race, ease: 1, time: t });
        const { yaw = 24, back = 4.4, up = 0.10, high = 0.85, side = 0, fov = 40 } = home.camera ?? race.world.course.title?.camera ?? {};
        // On an upright phone the menu is below him.
        const tall = view.camera.aspect < 0.9 ? partying ? 1.5 : 0.75 : 0;
        view.chase.orbit({ x: c.x, y: c.y * 0.35, z: c.z }, { yaw: home.yaw + yaw * Math.PI / 180 + Math.sin(this.idle * 0.16) * (view.calm ? 0 : 0.10), back, up, high: high - tall, side: view.camera.aspect > 1.2 ? side : 0, fov });
    }

    showroom(dt) {
        const { view, turn, model } = this;
        if (turn.to !== null) {
            const gap = Math.atan2(Math.sin(turn.to - turn.yaw), Math.cos(turn.to - turn.yaw));
            turn.yaw += gap * Math.min(1, dt * 7);
            turn.speed = 0;
            if (Math.abs(gap) < 0.01) turn.to = null;
        } else {
            turn.yaw = (turn.yaw + turn.speed * dt) % TAU;
            if (!turn.held) turn.speed *= Math.exp(-dt * 3);
        }
        turn.zoom = smooth(turn.zoom, turn.want, dt, 6);
        turn.high = smooth(turn.high, turn.wantHigh, dt, 6);
        view.showroom(dt, model, turn);
    }

    update(dt) {
        const { state } = this;
        if (state === "race") {
            const { app } = this;
            if (app && !app.running) {
                if (app.screen === "photo") this.view.chase.orbit(this.view.own.at, { ...app.shot, fov: 46 });
                return;
            }
            this.advance(dt, app?.input);
            app?.after(dt);
        } else if (state === "title" || state === "party") this.float(dt);
        else if (state === "garage") this.showroom(dt);
        this.watch(dt);
    }

    /** Each of his eyes follows the cursor from where it is, so one held at his nose crosses them. Not while he rides. */
    watch(dt) {
        const { state, view: { own, camera }, cursor, glance } = this, deke = (state === "garage" ? this.model : own)?.deke;
        if (!deke?.bones?.head) return;
        const on = cursor && state !== "race";
        if (on) {
            // It has only just been moved, and three works its matrices out when it draws.
            camera.updateMatrixWorld();
            EYES.forEach((eye, i) => deke.bones.head.localToWorld(seen[i].copy(eye)).project(camera));
        }
        const apart = Math.hypot((seen[1].x - seen[0].x) * camera.aspect, seen[1].y - seen[0].y);
        glance.forEach((eye, i) => {
            const x = on ? (cursor.x - seen[i].x) * camera.aspect : 0, y = on ? cursor.y - seen[i].y : 0, far = Math.hypot(x, y) + apart * 0.2 || 1;
            eye.x = smooth(eye.x, x / far, dt, 12);
            eye.y = smooth(eye.y, y / far, dt, 12);
        });
        deke.look(...glance);
    }

    render() { this.view.render(); }

    /** What the picture depends on while nothing in it moves, or null when something does. */
    get still() {
        const { app, stage } = this;
        if (!app) return null;
        // The opening pictures cover the whole canvas.
        if (app.screen === "opening") return "covered";
        // Behind these the beach waits as it was.
        const menu = this.state === "title" && ["courses", "settings"].includes(app.screen);
        if (!menu && (this.state !== "race" || app.running)) return null;
        const { yaw, up, back } = app.screen === "photo" ? app.shot : {};
        return [yaw, up, back, ...stage.size].join();
    }

    /** Only while the player leaves the choice to us. */
    get auto() { return this.app?.save.data.settings.quality === "auto" && !this.chosen; }

    /** What the ride report says about this moment. */
    about() {
        const { race, stage, friends } = this, room = friends?.room;
        return {
            doing: race.world.course.id + (race.mode === "tour" || race.mode === "attack" ? " " + race.time.toFixed(0) + " s in" : " with no race on") + (friends ? ", " + race.racers.length + " together" + (room.in ? "" : ", line down") : ""),
            sharp: stage.level + " " + stage.scale, made: stage.ready.made,
            ...friends && { behind: friends.behind ?? 0, offset: room.clock.offset, silent: performance.now() - room.last, trip: room.clock.answers.at(-1)?.took }
        };
    }

    report() {
        const { stage, canvas } = this;
        return this.flight.text([machine(navigator.userAgent), stage.renderer.backend.isWebGPUBackend ? "WebGPU" : "WebGL2", stage.level + " " + stage.scale, canvas.width + "×" + canvas.height, (navigator.hardwareConcurrency ?? "?") + " cores"].join(", "));
    }

    run() {
        const beat = new Beat(), judge = new Judge(), { ready } = this.stage, ours = [0, 0];
        const flight = this.flight = new Flight({ store: seat() });
        let last = performance.now(), drawn = null, until = 0;
        document.addEventListener("visibilitychange", () => { drawn = null; flight.rest(); });
        addEventListener("pagehide", () => flight.rest());
        this.stage.renderer.setAnimationLoop(now => {
            const due = beat.due(now);
            if (this.manual || this.building || this.state === "loading" || !this.state) { last = now; drawn = null; judge.rest(); flight.last = null; return; }
            if (!due) return;
            const gap = now - last, { still } = this;
            last = now;
            if (still === null) drawn = null;
            else {
                judge.rest();
                // A little longer than one frame, for anything still arriving.
                if (still !== drawn) { drawn = still; until = now + 250; }
                if (now > until && !ready.missing) { this.app.tick(); return; }
            }
            // Before drawing, because a new size clears the picture.
            if (still === null && this.auto && judge.add(gap, beat.frame)) {
                const { half } = this.stage.ease() || { half: true };
                if (half) { beat.half = true; this.app.tooSlow(); }
            }
            const riding = this.state === "race" && still === null;
            if (riding) flight.frame({ gap, frame: beat.frame, ours, ...this.about() }); else if (flight.doing) flight.rest();
            Object.assign(ready, { gentle: true, pace: this.state === "race" || this.state === "party" ? RIDING : VEILED });
            const from = performance.now();
            this.update(Math.min(0.05, gap / 1000));
            const between = performance.now();
            this.render();
            ours[0] = between - from;
            ours[1] = performance.now() - between;
            this.app?.tick();
        });
    }
}

/** Where the ride report outlives a page that the phone closes. */
const seat = () => { try { return sessionStorage; } catch { return null; } };

const STILL = { throttle: 0, brake: 0, steer: 0, hop: false, boost: false, rear: false };

/** Drag to turn, scroll or pinch to zoom, in the wardrobe and photo mode. */
function handle(game, app, canvas) {
    addEventListener("pointermove", e => { game.cursor = e.pointerType === "mouse" ? { x: e.clientX / innerWidth * 2 - 1, y: 1 - e.clientY / innerHeight * 2 } : null; });
    document.documentElement.addEventListener("pointerleave", () => { game.cursor = null; });
    const touches = new Map();
    let gap = 0;
    canvas.addEventListener("pointerdown", e => {
        if (!["wardrobe", "photo"].includes(app.screen)) return;
        canvas.setPointerCapture(e.pointerId);
        touches.set(e.pointerId, e);
        if (app.screen === "wardrobe") Object.assign(game.turn, { held: true, to: null });
    });
    canvas.addEventListener("pointermove", e => {
        const before = touches.get(e.pointerId);
        if (!before) return;
        touches.set(e.pointerId, e);
        if (touches.size === 2) {
            const [a, b] = [...touches.values()], now = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
            if (gap) zoom(now / gap);
            gap = now;
            return;
        }
        const dx = e.clientX - before.clientX, dy = e.clientY - before.clientY;
        if (app.screen === "wardrobe") { game.turn.yaw += dx * 0.011; game.turn.speed = dx * 0.4; } else if (app.shot) {
            app.shot.yaw -= dx * 0.008;
            app.shot.up = Math.max(-0.05, Math.min(1.3, app.shot.up + dy * 0.006));
        }
    });
    const end = e => {
        touches.delete(e.pointerId);
        gap = 0;
        if (game.turn) game.turn.held = false;
    };
    canvas.addEventListener("pointerup", end);
    canvas.addEventListener("pointercancel", end);
    const zoom = k => {
        if (app.screen === "wardrobe") game.turn.want = Math.max(0.7, Math.min(2.4, game.turn.want * k));
        else if (app.screen === "photo") app.shot.back = Math.max(2, Math.min(14, app.shot.back / k));
    };
    canvas.addEventListener("wheel", e => {
        if (!["wardrobe", "photo"].includes(app.screen)) return;
        e.preventDefault();
        zoom(Math.exp(-e.deltaY * 0.0012));
    }, { passive: false });
}

/** Start modest on phones, and at whatever this machine last proved it could manage. */
function pickQuality({ quality, tier }) {
    if (quality !== "auto") return quality;
    if (tier) return tier;
    const small = matchMedia("(pointer: coarse)").matches;
    return small ? "low" : (navigator.hardwareConcurrency ?? 4) >= 8 ? "high" : "medium";
}

export async function start({ canvas, progress, bare = false, ...options }) {
    const save = new Save();
    const game = new Game(canvas, { ...options, chosen: Boolean(options.quality), quality: options.quality ?? pickQuality(save.data.settings), outfit: bare ? HERO : save.data.outfit });
    let part = 0;
    // How many downloads there will be isn't known, so each one takes a tenth of what is left.
    game.stage.loaded = () => progress?.(part += (1 - part) / 10);
    await game.load();
    if (!bare && !options.quality && save.data.settings.quality === "auto") game.stage.sharpest = 1.5;
    let upright = null;
    const fit = () => {
        const { clientWidth: width, clientHeight: height } = canvas, before = upright;
        upright = height > width;
        // Turned over, the glass is another one: where his thumbs landed means nothing on it.
        if (before !== null && upright !== before) game.app?.input.release();
        game.stage.resize(width, height);
    };
    addEventListener("resize", fit);
    fit();
    if (!bare) {
        const app = game.app = new App(game, save, canvas.parentElement);
        handle(game, app, canvas);
        game.stage.renderer.onDeviceLost = () => {
            game.stage.renderer.setAnimationLoop(null);
            app.lost();
        };
        await app.open();
    }
    game.stage.loaded = null;
    progress?.(1);
    game.run();
    return game;
}
