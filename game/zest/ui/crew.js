// Everybody in the room: who is here, what is being raced, how it went, and a name over every head.
import * as THREE from "three/webgpu";
import { Afar } from "./afar.js";
import { ORDINAL, SEATS, clock, h, points } from "./dom.js";
import { COURSES } from "../courses/index.js";
import { NAME } from "../name.js";
import { WATER } from "./menus.js";
import { RULES, TICKS } from "../net/wire.js";
import { readOptions, writeOptions } from "../net/options.js";
import { STEP } from "../sim/craft.js";

const LAPS = [1, 2, 3, 5];
const picture = id => h("img", { src: "/assets/zest/art/course-" + id + ".webp", alt: "", width: 640, height: 360 });
const at = new THREE.Vector3(), eye = new THREE.Vector3();
/** Metres at which a name starts to go, and is gone. */
const NEAR = 24, FAR = 75;
/** How far over his seat it hangs. */
const HIGH = 2.35;

/** Milliseconds that the news of another course stays up once the countdown has begun. */
const NEWS = 2600;

/** Names over heads, as text on top of the picture. */
class Names {
    constructor() {
        this.root = h("div.names", { "aria-hidden": "true" });
        this.tags = new Map();
    }

    tag(racer) {
        const word = h("b"), tag = { word, root: h("span.name-tag", { style: { "--seat": SEATS[racer.seat] } }, word) };
        this.root.append(tag.root);
        this.tags.set(racer.seat, tag);
        return tag;
    }

    update(race, view, own) {
        const { camera } = view, wide = innerWidth, high = innerHeight, placed = [];
        camera.getWorldDirection(eye);
        for (const [seat, tag] of this.tags) if (!race.racers.some(r => r.seat === seat)) { tag.root.remove(); this.tags.delete(seat); }
        const list = race.racers.map(racer => ({ racer, rider: view.rider(racer) })).filter(({ racer, rider }) => rider?.root.visible && rider.root.parent && (racer.guest || own));
        for (const one of list) {
            at.copy(one.rider.root.position).y += HIGH;
            one.away = at.distanceTo(camera.position);
            one.behind = at.clone().sub(camera.position).dot(eye) < 1;
            at.project(camera);
            one.x = (at.x + 1) / 2 * wide;
            one.y = (1 - at.y) / 2 * high;
        }
        const shown = new Set();
        for (const { racer, rider, away, behind, x, y } of list.sort((a, b) => a.away - b.away)) {
            const clear = Math.min(1, (FAR - away) / (FAR - NEAR)) * (rider.faint ? 0.4 : 1);
            if (behind || clear <= 0.05 || x < -60 || x > wide + 60 || y < -40 || y > high) continue;
            const tag = this.tags.get(racer.seat) ?? this.tag(racer), size = Math.max(0.62, Math.min(1, 13 / away));
            if (tag.name !== racer.name) { tag.word.textContent = tag.name = racer.name; tag.wide = tag.root.offsetWidth; tag.high = tag.root.offsetHeight; }
            // Two names in one place: the nearer keeps it, the other goes above.
            const w = tag.wide * size, t = tag.high * size;
            let top = y;
            for (let tries = 0; tries < 8; tries++) {
                const hit = placed.find(p => Math.abs(p.x - x) < (p.w + w) / 2 && Math.abs(p.top - top) < (p.t + t) / 2);
                if (!hit) break;
                top = hit.top - (hit.t + t) / 2 - 1;
            }
            placed.push({ x, top, w, t });
            shown.add(racer.seat);
            tag.root.style.transform = "translate(-50%, -100%) translate(" + x.toFixed(1) + "px, " + top.toFixed(1) + "px) scale(" + size.toFixed(3) + ")";
            tag.root.style.opacity = clear.toFixed(2);
            tag.root.style.zIndex = String(1000 - Math.round(away));
        }
        for (const [seat, tag] of this.tags) tag.root.hidden = !shown.has(seat);
    }
}

export class Crew {
    constructor(friends) {
        this.friends = friends;
        this.app = friends.app;
        this.names = new Names();
        this.afar = new Afar();
        this.names.root.append(this.afar.root);
        this.count = h("p.crew-count", { role: "status" });
        this.body = h("div.crew-body");
        this.fold = h("button.crew-fold", { type: "button", onclick: () => { this.folded = !this.folded; this.draw(true); } });
        this.root = h("aside.crew", { "aria-label": "Friends", hidden: true }, this.fold, this.body);
        this.news = h("div.news", { role: "status" });
        this.folded = false;
        this.root.addEventListener("click", e => { if (e.target.closest("button") && !e.target.closest(".crew-share, .crew-change")) this.app.game.canvas.focus({ preventScroll: true }); });
    }

    get lost() { return this.down; }
    set lost(on) { this.down = on; this.draw(); }

    /** What the panel is about just now, or null for nothing. */
    page({ phase, race }) {
        const { friends } = this, on = race && !race.over;
        if (phase === "race" && on) return friends.race?.mode === "free" ? "late" : friends.home ? "results" : null;
        if (phase === "loading") return "loading";
        return race?.over ? "results" : "lobby";
    }

    draw(force = false) {
        const { app, friends } = this, { state } = friends;
        if (!state || friends.gone) return;
        // Somebody else is host now, or the race is over: a menu that is open says so.
        const may = this.changing;
        if (may !== this.may && ["pause", "switch"].includes(app.screen)) app.go("pause");
        this.may = may;
        const page = this.page(state), key = JSON.stringify([page, this.folded, this.down, state.host, state.anyone, state.closing, state.setup, state.players, state.race, friends.earned]);
        if (!force && key === this.key) return;
        this.key = key;
        const at = document.activeElement?.dataset?.id;
        this.root.hidden = !page && !this.down;
        this.root.dataset.page = page ?? "lost";
        this.fold.textContent = this.folded ? "Friends " + state.players.length : "–";
        this.fold.setAttribute("aria-label", this.folded ? "Show friends" : "Hide friends");
        this.root.classList.toggle("folded", this.folded);
        const lines = [this.down && h("p.crew-lost", "Lost the server. Trying again…"), state.closing && h("p.crew-lost", "The server is closing soon.")];
        const parts = !page ? [] : page === "late" ? [h("h2", "Race on"), h("p", "You’re in the next one."), this.share(), this.changer(), this.riders(state.race), this.count]
            : page === "loading" ? [h("h2", "Get ready!"), this.players(state)]
            : page === "results" ? [this.headline(state), this.earned(state), this.riders(state.race), state.race.over && this.setup(state), this.changer(), this.foot(state, "Again")]
            : [h("h2", "Race Friends"), this.share(), this.players(state), this.setup(state), this.foot(state, "Ready")];
        this.body.replaceChildren(...[...lines, ...parts].flat().filter(Boolean));
        if (at) this.body.querySelector('[data-id="' + at + '"]')?.focus({ preventScroll: true });
        this.tick();
    }

    button(id, label, action, kind = "") {
        const { app } = this;
        return h("button.wide" + kind, { type: "button", "data-id": id, onclick: () => { app.audio.cue("press"); action(); } }, label);
    }

    /** Whether I may stop what is on for another course. Between races the panel has the choice. */
    get changing() { return this.friends.room.switching && this.friends.state.phase !== "lobby"; }

    changer() { return this.changing && this.button("change", "Change course", () => this.app.go("switch"), ".crew-change"); }

    /** Every course as a picture. Coming to one starts it loading here, and a tap is all it takes. */
    picker() {
        const { app, friends } = this, { room } = friends, now = friends.course(friends.state), racing = friends.state.phase === "race", at = COURSES.findIndex(c => c.id === now);
        const cell = (course, i) => {
            const { id } = course, soon = () => { app.game.prepare(id).catch(() => {}); };
            return h("button.course" + (i === (at + 1) % COURSES.length ? ".hot" : ""), { type: "button", disabled: id === now, onfocus: soon, onpointerenter: soon,
                // The key that opened this may still be down.
                onkeydown: e => { if (e.repeat) e.preventDefault(); },
                onclick: e => {
                    // The second half of a double tap on Change course.
                    if (e.detail > 1) return;
                    app.audio.cue("press");
                    room.switch({ course: id });
                    app.resume();
                } },
                picture(id),
                h("span.course-text", h("b", course.name), h("span", id !== now ? course.line : racing ? "Racing here now" : "Up next")));
        };
        return h("section.panel.pick", { "aria-label": "Change course" }, h("button.back", { type: "button", onclick: () => { app.audio.cue("back"); app.go("pause"); } }, "Back"),
            h("h2", "Change course"), h("p", racing ? "Stops this race for everybody. No points." : "Everybody goes there now."), h("div.courses", COURSES.map(cell)));
    }

    /** Who has just changed the course, and to what: over the veil while it loads, and then small until the race is on. */
    tell({ who, again }, id) {
        const { seat } = this.friends.room, course = COURSES.find(c => c.id === id);
        this.until = null;
        this.news.replaceChildren(h("div.news-card", course && picture(id),
            h("p", h("b", !who ? "A friend" : who.seat === seat ? "You" : who.name), again ? " started over" : " switched to"), h("h2", course?.name ?? "A new course")));
    }

    share() { return this.button("share", "Share link", () => this.friends.share(), ".crew-share"); }

    dot(seat) { return h("i.seat", { style: { "--seat": SEATS[seat] } }); }

    players({ players, host }) {
        const { seat: me } = this.friends.room;
        return h("ul.crew-list", players.map(p => h("li" + (p.seat === me ? ".me" : "") + (p.away ? ".away" : ""), this.dot(p.seat), h("span", p.name),
            h("small", p.away ? "Away" : p.rules < RULES ? "Old game" : p.ready ? "Ready" : p.seat === host ? "Host" : ""), p.points > 0 && h("b", p.points))));
    }

    riders({ riders, start }) {
        const { seat: me } = this.friends.room, still = r => r.place ?? (r.finish === null ? 99 : 50 + r.finish / 1e9);
        return h("ol.order.crew-order", [...riders].sort((a, b) => still(a) - still(b)).map(r => h("li" + (r.seat === me ? ".me" : ""), h("b", r.place ? ORDINAL[r.place] : "–"), this.dot(r.seat), h("span", r.name),
            h("time", r.finish !== null ? clock((r.finish - start) * STEP) : r.place ? "No finish" : "Riding"))));
    }

    headline({ race }) {
        const mine = race.riders.find(r => r.seat === this.friends.room.seat);
        if (!mine?.place) return h("h2", mine ? "Finished!" : "Results");
        const tie = race.riders.filter(r => r.place === mine.place).length > 1;
        return h("h2" + (mine.place === 1 ? ".won" : ""), tie ? "Tied for " + ORDINAL[mine.place] + "!" : mine.place === 1 ? "You won!" : ORDINAL[mine.place] + " place!");
    }

    earned({ race }) {
        const { earned } = this.friends;
        return race.over && earned?.race === race.race && h("p.earned", "+" + points(earned.points) + " Peel Points");
    }

    /** What is raced next: the host picks, the others see. */
    setup({ setup: now }) {
        const { room } = this.friends, course = COURSES.find(c => c.id === now.course), options = readOptions(now.more);
        if (!room.hosting) return h("p.crew-setup", (course?.name ?? "A new course") + ", " + (course?.open ? "one way" : now.laps + (now.laps === 1 ? " lap" : " laps")) + (options.glassy ? ", glassy water" : options.big ? ", super splash" : "") + (options.night ? ", after dark" : "") + (options.botanical ? ", botanical" : ""));
        const say = more => room.say("setup", { ...now, ...more });
        const choose = (key, label, title) => h("label", title && { title }, h("input", { type: "checkbox", "data-id": key, checked: options[key], onchange: e => say({ more: writeOptions({ ...options, [key]: e.target.checked }) }) }), label);
        const pick = (id, label, options, value, change) => h("select", { "data-id": id, "aria-label": label, onchange: e => { change(e.target.value); this.app.game.canvas.focus({ preventScroll: true }); } }, options.map(([v, text]) => h("option", { value: String(v), selected: v === value }, text)));
        return h("div.crew-setup", pick("course", "Course", COURSES.map(c => [c.id, c.name]), now.course, id => say({ course: id })),
            !course?.open && pick("laps", "Laps", [...new Set([...LAPS, now.laps])].map(n => [n, n + (n === 1 ? " lap" : " laps")]), now.laps, n => say({ laps: Number(n) })),
            h("label", { title: "Whoever is behind rides a little faster" }, h("input", { type: "checkbox", "data-id": "catch-up", checked: now.catch_up, onchange: e => say({ catch_up: e.target.checked }) }), "Help whoever is last"),
            room.newer && pick("water", "Water", WATER, options.glassy ? "glassy" : options.big ? "super" : "splash", v => say({ more: writeOptions({ ...options, glassy: v === "glassy", big: v === "super" }) })), room.newer && choose("night", "After dark"), room.newer && choose("botanical", "Botanical", "Tomatoes are fruit too"));
    }

    foot({ players, race }, word) {
        const { friends } = this, { room } = friends, ready = room.me?.ready, over = !race || race.over;
        return h("div.crew-foot", h("nav.crew-go", this.button("ready", ready ? word + " ✓" : word, () => friends.ready(), ready ? ".on" : ".hot"),
            over && room.hosting && players.length > 1 && this.button("start", "Start now", () => room.say("start"))), this.count);
    }

    /** The line at the bottom, which counts. */
    tick() {
        const { state, room } = this.friends;
        if (!state) return;
        const left = tick => Math.max(0, Math.ceil((tick - room.tick) / TICKS)), waiting = state.players.filter(p => !p.away && !p.ready), { race } = state;
        const said = state.phase === "race" ? race?.ends ? "Race ends in " + left(race.ends) : ""
            : state.phase === "loading" ? "" : state.again !== null && !state.closing && state.players.some(p => p.ready) ? "Next race in " + left(state.again)
            : state.players.length === 1 ? "Send a friend the link!" : room.me?.ready && waiting.length ? "Waiting for " + (waiting.length === 1 ? waiting[0].name : waiting.length + " friends") : "";
        if (this.count.textContent !== said) this.count.textContent = said;
    }

    /** Every frame. */
    update() {
        const { friends, app } = this;
        if (!friends.riding) return;
        // Counted in frames that were drawn, so that whoever was away sees it on coming back.
        if (this.news.firstChild && friends.state?.phase !== "loading") {
            this.until ??= performance.now() + NEWS;
            if (performance.now() > this.until) this.news.replaceChildren();
        }
        this.names.update(friends.race, app.game.view, friends.state?.phase !== "race");
        this.afar.update(friends.race, app.game.view);
        this.names.root.hidden = app.screen !== "race";
        this.tick();
    }
}

/** Before the water: a name, if there isn't one yet. */
export function naming(app, { code, go }) {
    const field = h("input.name-field", { type: "text", maxlength: NAME, autocomplete: "nickname", autocapitalize: "words", spellcheck: false, enterkeyhint: "go", "aria-label": "Your name", value: app.save.data.name });
    return h("section.panel.narrow", { "aria-label": "Race Friends" }, h("h2", "Race Friends"), h("form.stack", { onsubmit: e => { e.preventDefault(); app.audio.cue("press"); go(field.value); } },
        h("label.stack", "Your name", field), h("button.wide.hot", { type: "submit" }, code ? "Join" : "Go")),
        h("button.wide", { type: "button", onclick: () => { app.audio.cue("back"); app.go("title"); } }, "Back"));
}

const WHY = {
    no_room: ["That room has gone", "Start a new one?"], full: ["The room is full", "Eight is the most."], busy: ["Too many races on", "Try again soon."],
    old_page: ["Your game is old", "Reload to race."], old_server: ["Not just yet", "Try again in a few minutes."], elsewhere: ["You’re in another tab", "Race there."],
    idle: ["The room went to sleep", "Start a new one?"], restart: ["The server is having a nap", "Try again in a minute."], unreachable: ["Can’t reach your friends", "Try again soon. You can still ride alone."]
};

/** Why there is no racing friends, and what can be done. */
export function outOf(app, why) {
    const [title, line] = WHY[why] ?? ["Lost your friends", "Try again?"], button = (label, action, kind = "") => h("button.wide" + kind, { type: "button", onclick: () => { app.audio.cue("press"); action(); } }, label);
    return h("section.panel.narrow", { "aria-label": title }, h("h2", title), h("p", line),
        why === "old_page" ? button("Reload", () => location.reload(), ".hot") : why !== "elsewhere" && button(["no_room", "full", "idle"].includes(why) ? "New room" : "Try again", () => app.go("friends", { code: ["no_room", "full", "idle"].includes(why) ? null : app.code }), ".hot"),
        button("Back to the beach", () => app.go("title")));
}
