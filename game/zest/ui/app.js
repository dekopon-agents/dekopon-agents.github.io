import { h } from "./dom.js";
import * as menus from "./menus.js";
import { first, opening } from "./story.js";
import { Hud } from "./hud.js";
import { Wardrobe } from "./wardrobe.js";
import { Audio } from "../audio.js";
import { ACTIONS, Input, thumbs } from "../input.js";
import { padMenus } from "./pad.js";
import { COURSES } from "../courses/index.js";
import { KEY } from "../save.js";
import { Overtaken } from "../latest.js";
import { cleanName } from "../name.js";
import { settle } from "../sim/progress.js";
import { Ghost, Recorder } from "../ghost.js";
import { PARTED } from "../render/camera.js";

const KEY_NAMES = { ArrowUp: "↑", ArrowDown: "↓", ArrowLeft: "←", ArrowRight: "→", ShiftLeft: "Shift", ShiftRight: "Right Shift", Escape: "Esc", Space: "Space", ControlLeft: "Ctrl", Enter: "Enter" };
const PAD_NAMES = { 0: "South", 1: "East", 2: "West", 3: "North", 5: "Right bumper", 6: "Left trigger", 7: "Right trigger", 9: "Menu", 11: "Right stick" };
/** Milliseconds with nothing arriving before the player is offered a Retry. */
const STALL = 20000;
const still = matchMedia("(prefers-reduced-motion: reduce)");
/** A friend's link ends in the code of their room. */
const linked = () => /^#([A-Z2-9]{6})$/i.exec(location.hash)?.[1].toUpperCase();

/** Screens and the flow between them: title, courses, wardrobe, race, pause, results. */
export class App {
    constructor(game, save, host) {
        this.game = game;
        this.save = save;
        this.view = game.view;
        this.audio = new Audio();
        this.input = new Input(save.data.settings.keys);
        this.hud = new Hud(this);
        this.panel = h("div.screen");
        this.toasts = h("div.toasts", { role: "status" });
        this.veil = h("div.veil");
        this.root = h("div.ui", this.hud.root, this.panel, this.toasts, this.veil);
        host.append(this.root);
        this.screen = null;
        this.feats = new Set();
        /** How many things are loading behind the veil. */
        this.behindIt = 0;
        const wake = () => this.audio.wake();
        for (const type of ["pointerdown", "keydown"]) addEventListener(type, wake, { capture: true });
        const touching = () => document.body.classList.add("touching");
        if (matchMedia("(pointer: coarse)").matches) touching(); else addEventListener("touchstart", touching, { once: true, passive: true });
        document.addEventListener("visibilitychange", () => {
            this.audio.sleep(document.hidden);
            if (document.hidden && this.screen === "race" && !this.friends) this.pause();
        });
        still.addEventListener("change", () => this.applySettings());
        // Another tab saved: take its medals before writing anything, or they are lost.
        addEventListener("storage", e => { if (e.key === KEY) this.reread(); });
        addEventListener("keydown", e => { if (!e.repeat && this.screen !== "race" && (e.code === "Escape" || this.screen === "pause" && this.input.keys.get(e.code) === "pause")) this.escape(e); });
        // A link opened in a tab that has the game already.
        addEventListener("hashchange", () => {
            const code = linked();
            if (!code || code === this.friends?.room.code) return;
            this.friends?.leave();
            void this.go("friends", { code });
        });
        this.applySettings();
        padMenus(this);
    }

    key(action, most = 2) {
        const { input } = this;
        if (input.device === "pad") return PAD_NAMES[ACTIONS[action].pad] ?? "";
        if (input.device === "touch") {
            const icon = this.hud.icons[action]?.cloneNode(true);
            icon?.classList.add("glyph");
            return this.gestures[action] ?? icon ?? "–";
        }
        return [...input.keys].filter(([, a]) => a === action).slice(0, most).map(([code]) => KEY_NAMES[code] ?? code.replace(/^(Key|Digit)/, "")).join(" / ") || "–";
    }

    /** What each thumb does, in words. */
    get gestures() { return thumbs(this.save.data.settings.swapped); }

    applySettings() {
        const { settings } = this.save.data;
        this.audio.set({ sound: settings.sound, music: settings.music, muted: this.save.muted });
        // Riding on glass takes both thumbs, so there the microphone is open unless he says otherwise.
        this.friends?.voice.set({ level: this.save.muted ? 0 : settings.voice, push: settings.push ?? !matchMedia("(pointer: coarse)").matches });
        const calm = settings.calm ?? still.matches;
        this.view.calm = calm;
        this.view.chase.steady = calm;
        document.body.classList.toggle("calm", calm);
    }

    reread() {
        this.save.read();
        this.applySettings();
        this.input.remap(this.save.data.settings.keys);
        if (this.screen === "settings") this.go("settings", { from: this.from });
    }

    escape(e) {
        if (this.screen === "pause") { e.preventDefault(); this.resume(); }
        else if (this.screen === "photo") { e.preventDefault(); this.pause(); }
        else if (this.screen === "settings") { e.preventDefault(); this.go(this.from); }
        else if (this.screen === "voice") { e.preventDefault(); this.resume(); }
        else if (this.screen === "switch") { e.preventDefault(); this.go("pause"); }
        else if (["courses", "wardrobe", "failed", "friends"].includes(this.screen)) { e.preventDefault(); this.go("title"); }
    }

    show(name, element) {
        this.screen = name;
        document.body.dataset.screen = name;
        this.panel.replaceChildren(...(element ? [element] : []));
        this.input.active = name === "race";
        if (name !== "race") this.input.release();
        // Two queries: one list would take whichever comes first on the page, which is Back.
        const first = element?.querySelector("button.hot") ?? element?.querySelector("button:not([disabled]):not([tabindex='-1'])");
        first?.focus({ preventScroll: true, focusVisible: this.input.device !== "touch" });
    }

    toast(text) {
        const toast = h("p", text);
        this.toasts.replaceChildren(toast);
        setTimeout(() => toast.remove(), 2600);
    }

    /** Auto has nothing left to give up while playing: open one step lighter next time. */
    tooSlow() {
        const { settings } = this.save.data, { level } = this.game.stage;
        if (settings.quality !== "auto" || this.eased || level === "low") return;
        this.eased = true;
        // One slow evening may be another program's doing. Two in a row is the machine.
        if (settings.slow) settings.tier = level === "high" ? "medium" : "low";
        settings.slow = !settings.slow;
        this.save.commit();
    }

    /** Hide the seams while the scene is rebuilt. A download that fails ends in a Retry, and so does one that stops. */
    async behind(work, again) {
        this.behindIt++;
        this.veil.classList.add("on");
        // A second press on the same button would do it all twice.
        this.panel.inert = true;
        await new Promise(done => setTimeout(done, document.body.classList.contains("calm") ? 0 : 180));
        let timer;
        const reload = h("p", "Still loading… ", h("button", { type: "button", onclick: () => location.reload() }, "Retry"));
        const wait = () => {
            clearTimeout(timer);
            reload.remove();
            timer = setTimeout(() => { this.toasts.replaceChildren(reload); reload.lastChild.focus(); }, STALL);
        };
        this.game.stage.loaded = wait;
        wait();
        try {
            await work();
            return true;
        } catch (error) {
            // Whatever he was sent to instead sees to the screen.
            if (error instanceof Overtaken) return false;
            console.warn(error);
            this.panel.inert = false;
            this.hud.end();
            this.audio.ride(null, 0);
            this.show("failed", menus.failed(this, again));
            return false;
        } finally {
            clearTimeout(timer);
            reload.remove();
            // He may have left while his friends' course was loading, and the beach still is.
            if (!--this.behindIt) {
                this.panel.inert = false;
                this.game.stage.loaded = null;
                this.veil.classList.remove("on");
            }
        }
    }

    async open() {
        const { data } = this.save;
        await this.game.beach();
        if (this.save.newer) this.toast(menus.unsaved(this.save));
        const code = linked();
        if (code) return this.go("friends", { code });
        if (location.hash.length > 1) this.toast("That link is broken. Ask for it again.");
        if (data.seen.opening) return this.go("title");
        // The first picture comes in with the game, not onto an empty frame.
        await first();
        this.go("opening");
        this.audio.play("title");
    }

    async go(name, options = {}) {
        if (name === "pause") { this.show("pause", this.friends ? this.menu() : menus.pause(this)); return; }
        if (name === "switch") { this.show("switch", this.friends.crew.picker()); return; }
        if (name === "voice") { this.show("voice", this.net.speaking(this)); return; }
        if (name === "settings") { this.from = options.from; this.show("settings", menus.settings(this, options)); return; }
        if (name === "opening") {
            // Seen once it is finished or skipped, so a closed tab brings it back.
            this.show("opening", opening(this, () => {
                this.save.data.seen.opening = true;
                this.save.commit();
                this.go("title");
            }));
            return;
        }
        if (name === "friends") return this.meet(options);
        if (name === "courses") { this.show("courses", menus.courses(this, options)); return; }
        if (name === "wardrobe") {
            if (!await this.behind(() => this.game.garage(this.save.data.outfit), () => this.go("wardrobe"))) return;
            this.audio.play("title");
            this.closet = new Wardrobe(this);
            this.show("wardrobe", this.closet.root);
            return;
        }
        if (name === "title") {
            this.friends?.leave();
            // Nor is he going anywhere else that he was still on his way to.
            this.game.trips.begin();
            this.hud.end();
            this.audio.pause(false);
            if ((this.game.state !== "title" || this.screen === "wardrobe") && !await this.behind(() => this.game.beach(), () => this.go("title"))) return;
            this.tune = null;
            this.audio.play("title");
            this.show("title", menus.title(this));
        }
    }

    async race(id, mode) {
        this.course = id;
        this.mode = mode;
        this.feats.clear();
        this.show("loading", null);
        this.game.dark = this.save.data.settings.dark;
        this.game.botanical = this.save.data.settings.botanical;
        this.game.prepare(id).catch(() => {});
        const loaded = await this.behind(async () => {
            const ghost = mode === "attack" ? Ghost.read(this.save.data.ghosts[id]) : null;
            await this.game.start(id, { mode, ghost });
        }, () => this.race(id, mode));
        if (!loaded) return;
        this.recorder = mode === "attack" ? new Recorder() : null;
        this.over = 0;
        this.settled = false;
        this.audio.pause(false);
        this.audio.play(id);
        this.hud.begin(this.game.race);
        this.show("race", null);
        this.game.canvas.focus();
        if (mode === "free" && this.save.data.seen.drive) this.hud.hint(this.key("wave", 1), " waves. ", this.key("pause", 1), " has the camera.");
    }

    /** Race Friends: a name the first time, then into their room, or a new one. Nothing of this is loaded or asked for before. */
    async meet({ code = null, named = false } = {}) {
        const { data } = this.save;
        this.code = code;
        let net;
        const step = this.game.trips.begin();
        if (!await this.behind(async () => { net = this.net = await step(import("../net/friends.js")); }, () => {
            // Only a fresh page can try a module again, and by now there may be a new version of it.
            try { sessionStorage.setItem("zest.retry", "1"); } catch { /* they press Play again */ }
            location.reload();
        })) return;
        if (!named && !data.name) return this.show("friends", net.naming(this, { code, go: name => {
            data.name = cleanName(name) || "Deke";
            this.keepSave();
            void this.meet({ code, named: true });
        } }));
        const friends = this.friends = new net.Friends(this);
        this.applySettings();
        this.show("friends", menus.calling(this));
        const why = await friends.join(code);
        if (why) this.out(why);
    }

    /** No more friends, and why. */
    out(why) {
        // They were on their way to a course. The beach comes back behind the news.
        if (this.game.state === "loading") void this.behind(() => this.game.beach(), () => this.go("title"));
        this.hud.end();
        this.audio.pause(false);
        this.audio.ride(null, 0);
        this.show("friends", this.net.outOf(this, why));
    }

    /** On the water with friends: between races, and again as each one starts. */
    afloat(race) {
        const { crew } = this.friends, id = race.world.course.id;
        Object.assign(this, { course: id, mode: race.mode, recorder: null, over: 0, settled: true });
        this.game.friends = this.friends;
        if (this.tune !== id) this.audio.play(this.tune = id);
        this.hud.begin(race);
        if (!crew.root.isConnected) { this.hud.root.before(crew.names.root); this.hud.root.after(crew.root); this.root.append(crew.news); }
        this.show("race", null);
        this.game.canvas.focus({ preventScroll: true });
    }

    /** Ask the browser not to clear the save away. */
    keepSave() {
        const kept = this.save.commit();
        if (!kept) this.toast(menus.unsaved(this.save));
        void navigator.storage?.persist?.().catch(() => {});
        return kept;
    }

    /** Do something in a while, if the same friends are still here. */
    later(work, ms) {
        const { friends } = this;
        setTimeout(() => { if (friends && this.friends === friends) work(); }, ms);
    }

    /** The browser took the graphics away. Only a fresh page gets them back. */
    lost() {
        this.pause();
        this.toasts.replaceChildren(h("p", "The graphics stopped. ", h("button", { type: "button", onclick: () => location.reload() }, "Reload")));
    }

    pause() {
        if (this.screen !== "race" && this.screen !== "photo") return;
        this.hud.root.classList.remove("away");
        // Friends don't stop for one of them.
        if (this.friends) return this.show("pause", this.menu());
        // Over the line already: what he won is his.
        if (this.over && !this.settled) return this.finish();
        this.audio.pause(true);
        this.audio.ride(null, 0);
        this.show("pause", menus.pause(this));
    }

    /** The menu among friends, with what only the host may do. */
    menu() {
        const panel = menus.room(this), change = this.friends.crew.changer();
        if (change) panel.querySelector("button").after(change);
        return panel;
    }

    resume() {
        this.audio.pause(false);
        this.show("race", null);
        this.game.canvas.focus();
    }

    /** Freeze the world and fly the camera. */
    photo() {
        this.hud.root.classList.add("away");
        this.shot = { yaw: this.view.chase.yaw + 2.6, up: 0.15, back: 4.5 };
        const snap = () => {
            this.game.photo(this.shot);
            this.game.canvas.toBlob(blob => {
                const link = h("a", { href: URL.createObjectURL(blob), download: "zest-coast.png" });
                link.click();
                setTimeout(() => URL.revokeObjectURL(link.href), 1000);
            }, "image/png");
        };
        this.show("photo", h("div.photo", h("p", "Drag to orbit, scroll to zoom."), h("button.wide.hot", { type: "button", onclick: snap }, "Save photo"), h("button.wide", { type: "button", onclick: () => this.pause() }, "Done")));
    }

    dressUp(outfit, craft) { return this.game.dressUp(outfit, craft).catch(() => this.missed()); }
    redress() {
        this.friends?.wear();
        return this.game.redress(this.save.data.outfit).catch(() => this.missed());
    }
    missed() { this.toast("Couldn’t download that. Try it again."); }
    emote(name) { this.game.emote(name); this.audio.cue("emote", { name }); }
    spinTo(yaw) { this.game.spinTo(yaw); }
    frame(slot) { this.game.frame(slot); }

    get running() { return this.screen === "race" || this.screen === "results" || Boolean(this.friends?.riding); }

    event(e) {
        const { race } = this.game;
        this.hud.event(e, race);
        this.friends?.event(e);
        const mine = e.racer === race.player;
        if (e.type === "count" || e.type === "go") this.audio.cue(e.type);
        if (!mine) return;
        if (e.type === "pickup") e.step = race.player.segments;
        this.audio.cue(e.type, e);
        if (e.type === "wipeout" && e.sandy) this.feats.add("sandbar-wipeout");
        if (e.type === "duck") this.feats.add("duck-decoy");
        if (e.type === "end" && !this.friends) this.over = 0.0001;
    }

    /** After the race has moved on a frame. */
    after(dt) {
        const { race } = this.game;
        this.hud.update(race, dt);
        this.recorder?.add(race);
        this.audio.ride(race.player.craft, race.clock, race.player.tow, this.view.chase.away);
        this.friends?.crew.update();
        if (this.screen === "race" && this.input.took("pause")) return this.pause();
        if (this.over) {
            this.over += dt;
            if (this.over > (race.player.finish !== null ? PARTED : 1.2) && !this.settled) this.finish();
        }
    }

    finish() {
        this.settled = true;
        const { race } = this.game, { data } = this.save;
        const results = race.results(), before = data.attack[results.course] ?? Infinity;
        const news = settle(data, results, [...this.feats]);
        // Ghosts from older rules are gone, so any finish replaces a missing one.
        if (results.mode === "attack" && results.time && (results.time < before || !Ghost.read(data.ghosts[results.course]))) data.ghosts[results.course] = this.recorder.write();
        if (!this.save.commit()) this.toast(menus.unsaved(this.save));
        this.hud.end();
        this.audio.play("party");
        this.audio.cue("cheer");
        this.audio.ride(null, 0);
        this.game.party(results);
        this.show("results", menus.results(this, { results, news }));
        if (news.medal || news.feats.length || news.opened) this.audio.cue("unlock");
    }

    tick() {
        const race = this.game.race;
        this.audio.tick(this.screen === "race" ? race?.player.craft.level ?? 0 : 0);
    }
}

export { COURSES };
