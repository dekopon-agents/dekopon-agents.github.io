import { ORDINAL, PLACE, clock, colorOf, h, points, svg, tenths } from "./dom.js";
import { LABELS } from "../sim/tricks.js";
import { LINES } from "../sim/casts.js";
import { bearing, headingOf, onMap, sandNotice, strip, wayBack } from "../sim/guide.js";
import { coming, reached } from "../sim/hoops.js";
import { SLIDE } from "../thumbs.js";


/** A slice of citrus with five segments: Engine Level inside, Zest Boost round the rind. */
function gauge() {
    const wedge = i => {
        const a = Math.PI * (1 - i / 5) - 0.05, b = Math.PI * (1 - (i + 1) / 5) + 0.05, at = (angle, r) => (100 + Math.cos(angle) * r).toFixed(1) + " " + (100 - Math.sin(angle) * r).toFixed(1);
        return '<path class="wedge" d="M' + at((a + b) / 2, 13) + " L" + at(a, 60) + " Q" + at((a + b) / 2, 70) + " " + at(b, 60) + ' Z"/>';
    };
    return svg('<svg viewBox="0 0 200 116" aria-hidden="true"><path class="rind" d="M6 100 A94 94 0 0 1 194 100 Q194 110 184 110 L16 110 Q6 110 6 100Z"/><path class="track" d="M17 100 A83 83 0 0 1 183 100"/><path class="meter" pathLength="100" d="M17 100 A83 83 0 0 1 183 100"/><path class="flesh" d="M28 100 A72 72 0 0 1 172 100 Z"/>' + [0, 1, 2, 3, 4].map(wedge).join("") + "</svg>");
}

/** Where the last lap's surprise is on the map: hollow until it opens. */
function star(finale) {
    if (!finale) return "";
    const { x, z } = finale.site.spot, points = Array.from({ length: 10 }, (_, i) => { const a = i * Math.PI / 5, r = i % 2 ? 6 : 14; return (x + Math.sin(a) * r).toFixed(1) + " " + (z - Math.cos(a) * r).toFixed(1); });
    return '<path class="map-star' + (finale.open ? " on" : "") + '" d="M' + points.join("L") + 'Z"/>';
}

export class Hud {
    constructor(app) {
        this.app = app;
        app.input.letGo = () => { this.freePad(); this.freeSlide(); };
        this.place = h("b");
        this.placeSmall = h("small");
        this.placeBox = h("div.hud-place", this.place, this.placeSmall);
        this.lap = h("div.hud-lap");
        this.time = h("div.hud-time");
        this.score = h("div.hud-score");
        this.chain = h("div.hud-chain");
        this.gauge = gauge();
        this.meter = this.gauge.querySelector(".meter");
        this.wedges = [...this.gauge.querySelectorAll(".wedge")];
        this.speed = h("div.hud-speed");
        this.holding = h("div.hud-holding");
        this.pops = h("div.hud-pops");
        this.big = h("div.hud-big");
        this.tip = h("div.hud-tip");
        this.lesson = h("div.hud-teach");
        this.marks = strip(0).map(({ name }) => h(name.length > 1 ? "i" : "b", name.length > 1 ? "" : name));
        this.compass = h("div.hud-compass", { "aria-hidden": "true" }, this.marks);
        this.way = h("span");
        this.lost = h("div.hud-lost", svg('<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M24 4 44 30H31v14H17V30H4Z"/></svg>'), this.way);
        this.sand = h("div.hud-sand");
        // Whatever is said while he rides, in one column at the side.
        this.feed = h("div.hud-feed", this.sand, this.lesson, this.tip, this.pops);
        this.map = h("div.hud-map");
        this.say = h("p.unseen", { role: "status" });
        this.root = h("div.hud", { hidden: true }, h("div.hud-left", this.placeBox, this.lap), h("div.hud-middle", this.compass, this.lost, this.time), h("div.hud-right", h("div.hud-points", this.chain, this.score), this.holding, this.feed),
            this.map, h("div.hud-gauge", this.gauge, this.speed), this.big, this.touch(), this.say);
        this.last = {};
    }

    touch() {
        const { app } = this;
        const icons = this.icons = {};
        const button = (action, label, icon) => {
            icons[action] = icon;
            const b = h("button.touch-" + action, { type: "button", "aria-label": label, tabindex: "-1" }, icon);
            const on = e => { e.preventDefault(); b.setPointerCapture(e.pointerId); b.classList.add("held"); app.input.press(action, true); };
            const off = () => { b.classList.remove("held"); app.input.press(action, false); };
            b.addEventListener("pointerdown", on);
            for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) b.addEventListener(type, off);
            b.addEventListener("contextmenu", e => e.preventDefault());
            return b;
        };
        const icon = path => svg('<svg viewBox="0 0 48 48" aria-hidden="true">' + path + "</svg>");
        return h("div.touch", this.steering(), this.slider(),
            h("div.touch-top", button("wave", "Wave", icon('<path d="M14 26V14a3 3 0 0 1 6 0v8-12a3 3 0 0 1 6 0v12-10a3 3 0 0 1 6 0v14c0 8-4 14-11 14-6 0-9-4-12-10l-3-6c-1-3 3-5 5-2Z"/>')), button("rear", "Look back", icon('<path d="M20 10v8c12 0 20 7 20 20-5-8-11-10-20-10v8L6 23Z"/>')), button("recover", "Recover", icon('<path d="M24 10a14 14 0 1 0 13 19l-5-2a9 9 0 1 1-2-9l-5 5h14V9l-5 5a14 14 0 0 0-10-4Z"/>')), button("pause", "Pause", icon('<path d="M13 9h8v30h-8ZM27 9h8v30h-8Z"/>'))));
    }

    /** One finger at a time on this part of the glass, until it lifts, is taken away or the game lets go of it. */
    finger(zone, { down, move, up }) {
        let id = null;
        const end = e => { if (e.pointerId === id) { id = null; up(e); } };
        // Holding the second tap of two would bring up Safari's magnifying glass.
        zone.addEventListener("touchstart", e => e.preventDefault(), { passive: false });
        zone.addEventListener("contextmenu", e => e.preventDefault());
        zone.addEventListener("pointerdown", e => {
            e.preventDefault();
            // The first finger on the glass: whichever was here has gone without saying so.
            if (id !== null && !e.isPrimary) return;
            if (id !== null) up(e);
            id = e.pointerId;
            zone.setPointerCapture(id);
            this.app.input.device = "touch";
            down(e);
        });
        zone.addEventListener("pointermove", e => { if (e.pointerId === id) move(e); });
        for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) zone.addEventListener(type, end);
        return () => { id = null; };
    }

    /** The left thumb: slide to steer, tap twice to hop. */
    steering() {
        const { app } = this, knob = h("i"), pad = h("div.touch-pad", { "aria-hidden": "true" }, knob);
        let from = 0;
        const steer = x => {
            app.input.touch.steer = Math.max(-1, Math.min(1, x / 56));
            knob.style.transform = x ? "translateX(" + app.input.touch.steer * 46 + "px)" : "";
        };
        const free = this.finger(pad, {
            down: e => {
                from = e.clientX;
                app.input.touch.held = true;
                app.input.tap(e.clientX, e.clientY, e.timeStamp);
                pad.classList.toggle("hop", app.input.hopping > 0);
                steer(0);
            },
            move: e => { app.input.taps.move(e.clientX, e.clientY); steer(e.clientX - from); },
            up: e => {
                if (e.type === "pointerup") app.input.taps.up(e.timeStamp); else if (e.type === "pointercancel") app.input.forgo(); else app.input.taps.forget();
                app.input.touch.held = false;
                pad.classList.remove("hop");
                steer(0);
            }
        });
        this.freePad = () => { free(); pad.classList.remove("hop"); steer(0); };
        return pad;
    }

    /** The right thumb: forward to go, on through the stop to boost, back to brake. It is wherever the thumb lands. */
    slider() {
        const { slide } = this.app.input, knob = h("b"), rail = h("div.slide", { style: { "--full": SLIDE.full + "px", "--through": SLIDE.through + "px", "--brake": SLIDE.brake + "px" } }, h("i.slide-boost", svg('<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M27 4 10 27h11l-3 17 18-25H25Z"/></svg>')), h("i.slide-give"), h("i.slide-brake"), knob);
        const zone = h("div.touch-side", { "aria-hidden": "true" }, rail);
        let box = null;
        const show = () => {
            const { state } = slide;
            if (rail.dataset.at !== state) {
                // A tick in the hand as it gives, on phones that have one.
                if (state === "boost" && navigator.userActivation?.hasBeenActive) navigator.vibrate?.(14);
                rail.dataset.at = state;
            }
            knob.style.transform = slide.held ? "translateY(" + -slide.knob.toFixed(1) + "px)" : "";
            if (slide.held) rail.style.top = (slide.from - box.top).toFixed(1) + "px";
        };
        const up = () => {
            slide.up();
            for (const side of ["left", "right", "top", "bottom"]) rail.style[side] = "";
            rail.style.setProperty("--brake", slide.stop + "px");
            show();
        };
        const free = this.finger(zone, {
            down: e => {
                box = zone.getBoundingClientRect();
                slide.down(e.clientY, innerHeight - e.clientY);
                Object.assign(rail.style, { left: (e.clientX - box.left).toFixed(1) + "px", right: "auto", bottom: "auto" });
                rail.style.setProperty("--brake", slide.stop + "px");
                show();
            },
            move: e => { slide.move(e.clientY); show(); },
            up
        });
        this.freeSlide = () => { free(); up(); };
        show();
        return zone;
    }

    begin(race) {
        const { app } = this;
        this.race = race;
        this.last = {};
        this.pops.replaceChildren();
        this.big.replaceChildren();
        this.tip.replaceChildren();
        this.lesson.replaceChildren();
        this.throttled = this.steered = 0;
        this.jumped = false;
        this.sand.replaceChildren();
        this.swap();
        this.lost.classList.remove("on");
        this.compass.classList.remove("off");
        this.lap.textContent = this.time.textContent = "";
        this.root.dataset.mode = race.mode;
        this.root.hidden = false;
        const { route } = race.world;
        let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity, path = "";
        for (let i = 0; i < route.count; i += 4) {
            const x = route.x[i], z = route.z[i];
            minX = Math.min(minX, x); maxX = Math.max(maxX, x); minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z);
            path += (i ? "L" : "M") + x.toFixed(1) + " " + z.toFixed(1);
        }
        this.box = { minX: minX - 14, minZ: minZ - 14, maxX: maxX + 14, maxZ: maxZ + 14 };
        const start = route.at(0), sx = Math.cos(start.yaw) * 9, sz = -Math.sin(start.yaw) * 9;
        this.map.replaceChildren(svg('<svg viewBox="' + [this.box.minX, this.box.minZ, this.box.maxX - this.box.minX, this.box.maxZ - this.box.minZ].join(" ") + '" aria-hidden="true"><path class="map-edge" d="' + path + 'Z"/><path class="map-line" d="' + path + 'Z"/>' + race.world.ways.map(way => '<path class="map-way" d="M' + way.points.filter((_, i) => i % 3 === 0 || i === way.count).map(({ x, z }) => x.toFixed(1) + " " + z.toFixed(1)).join("L") + '"/>').join("") + '<path class="map-start" d="M' + (start.x - sx) + " " + (start.z - sz) + "L" + (start.x + sx) + " " + (start.z + sz) + '"/>' + race.world.hoops.map((h, i) => h.banner ? "" : '<circle class="map-arch' + (h.gold ? " gold" : "") + '" data-arch="' + i + '" r="5" cx="' + h.x.toFixed(1) + '" cy="' + h.z.toFixed(1) + '"/>').join("") + '<circle class="map-next" r="11"/>' + star(race.finale) + '<path class="map-away" fill="' + colorOf(race.player) + '" d="M18 0 L-14 -15 L-6 0 L-14 15Z"/></svg>'));
        this.away = this.map.querySelector(".map-away");
        this.mark = this.map.querySelector(".map-star");
        this.ahead = this.map.querySelector(".map-next");
        this.dots = new Map();
        this.told = new Set();
        const first = race.racers.find(r => LINES[r.who]);
        if (app.input.device === "touch" && app.save.data.seen.drive && !app.save.data.seen.thumbs) this.moved();
        else if (first) this.hint(first.name + ": “" + LINES[first.who][0] + "”");
    }

    /** Which thumb steers, as he has it in the settings. */
    swap() { this.root.classList.toggle("swapped", this.app.save.data.settings.swapped); }

    /** Said once to whoever learnt to ride with the buttons. */
    moved() {
        const { throttle, hop } = this.app.gestures;
        for (const id of ["thumbs", "hop"]) this.learnt(id);
        this.hint(h("b.note", "New: "), throttle + " to go, further to boost, back to brake.", h("br"), hop + " to hop.");
        this.keep(9000);
    }

    /** Whoever he has just passed, or was passed by, has something to say about it, once. */
    remark(race, place, line) {
        const rival = race.racers.find(r => r.place === place), said = rival?.who + line;
        if (!LINES[rival?.who] || this.told.has(said)) return;
        this.told.add(said);
        this.pop("“" + LINES[rival.who][line] + "”", rival.name);
    }

    end() { this.root.hidden = true; }

    /** The whole slice lights up: what he took went in there. */
    glow() {
        const { parentNode: gauge } = this.gauge;
        gauge.classList.remove("fed");
        void gauge.offsetWidth;
        gauge.classList.add("fed");
    }

    /** say puts a value into words, and is only asked when it has changed. */
    text(key, element, value, say = String) {
        if (this.last[key] === value) return;
        this.last[key] = value;
        element.textContent = say(value);
    }

    /** Every frame; touches the page only where something changed. */
    update(race, dt) {
        const p = race.player, c = p.craft;
        if (race.finale?.site.gates && this.last.gates !== race.finale.open) this.mark.classList.toggle("on", this.last.gates = race.finale.open);
        if (race.mode === "tour") {
            this.text("place", this.place, p.place, n => ORDINAL[n].slice(0, 1));
            this.text("small", this.placeSmall, p.place, n => ORDINAL[n].slice(1));
        }
        if (race.mode === "tour" || race.mode === "attack") this.text("lap", this.lap, Math.min(race.laps, p.lap + 1), lap => "Lap " + lap + "/" + race.laps);
        if (race.mode !== "free") this.text("time", this.time, tenths(race.left === Infinity ? p.finish ?? race.time + p.owed : race.left), n => clock(n / 10));
        const hurry = race.left < 10;
        if (this.last.hurry !== hurry) { this.last.hurry = hurry; this.time.classList.toggle("hurry", hurry); }
        const home = p.finish !== null;
        if (this.last.home !== home) { this.last.home = home; this.root.classList.toggle("home", home); }
        this.shown = this.shown === undefined || p.score < this.shown ? p.score : this.shown + (p.score - this.shown) * Math.min(1, dt * 9);
        if (p.score - this.shown < 1) this.shown = p.score;
        this.text("score", this.score, Math.round(this.shown), points);
        this.text("speed", this.speed, Math.round(Math.hypot(c.vx, c.vz) * 3.6), speed => speed + " km/h");
        const meter = Math.round(c.meter * 100);
        if (this.last.meter !== meter) { this.last.meter = meter; this.meter.style.strokeDasharray = meter + " 100"; this.gauge.classList.toggle("full", meter >= 98); }
        if (this.last.boosting !== c.boosting) { this.last.boosting = c.boosting; this.gauge.classList.toggle("boosting", c.boosting); }
        if (this.last.cough !== c.cough > 0) this.gauge.classList.toggle("cough", this.last.cough = c.cough > 0);
        if (this.last.level !== c.level) {
            this.last.level = c.level;
            this.wedges.forEach((w, i) => w.classList.toggle("on", i < c.level));
            this.gauge.classList.toggle("max", c.level === 5);
        }
        const chain = p.chainLeft > 0 ? Math.min(5, new Set(p.chain).size) : 0;
        if (this.last.chain !== chain) { this.last.chain = chain; this.chain.textContent = chain > 1 ? "×" + chain : ""; }
        const holding = p.shield;
        if (this.last.holding !== holding) {
            this.last.holding = holding;
            this.holding.replaceChildren(...holding ? [h("img", { src: "/assets/zest/cards/leaf-shield.webp", alt: "Leaf shield" })] : []);
        }
        this.app.input.touch.flying = c.flying;
        const heading = headingOf(this.app.view.camera.quaternion);
        this.turnCompass(heading);
        this.guide(race, p, c, heading);
        this.teach(race, p, c, dt);
        this.plot(race);
    }

    turnCompass(heading) {
        const degrees = Math.round(heading);
        if (this.last.heading === degrees) return;
        this.last.heading = degrees;
        strip(degrees).forEach(({ at }, i) => {
            const mark = this.marks[i];
            mark.hidden = Math.abs(at) > 1;
            mark.style.left = (50 + at * 44).toFixed(1) + "%";
        });
    }

    /** The way back to the course, and what the sand is about to do. */
    guide(race, p, c, heading) {
        const playing = !race.done && p.finish === null;
        const back = playing && !p.cut && !p.way ? wayBack(race.world.route, c.x, c.z, p.s, p.wrong) : null;
        if (this.last.lost !== Boolean(back)) { this.last.lost = Boolean(back); this.lost.classList.toggle("on", Boolean(back)); this.compass.classList.toggle("off", Boolean(back)); if (back) this.tell(back.lost ? "Off the course" : "Wrong way"); }
        if (back) {
            this.text("way", this.way, !back.lost ? "Wrong way" : "Course " + Math.round(back.distance / 10) * 10 + " m " + back.point);
            const turn = Math.round(bearing(back.x - c.x, back.z - c.z) - heading);
            if (this.last.turn !== turn) { this.last.turn = turn; this.lost.firstChild.style.transform = "rotate(" + turn + "deg)"; }
        }
        const notice = playing && c.down <= 0 ? sandNotice(p.beached, race.mode) : null;
        const said = notice ? notice.count ?? this.app.input.device : "";
        if (this.last.sand === said) return;
        this.last.sand = said;
        if (!notice) return this.sand.replaceChildren();
        this.tip.replaceChildren();
        this.sand.replaceChildren(h("p", ...notice.prompt ? [this.app.input.device === "touch" ? "Tap " : "Press ", this.app.key("recover", 1), " to get back to the water"] : ["New sandbox in " + notice.count]));
        this.tell(notice.prompt ? "Recover gets you back to the water" : this.sand.textContent);
    }

    learnt(id) {
        const { save } = this.app;
        if (save.data.seen[id]) return;
        save.data.seen[id] = true;
        save.commit();
    }

    /** A new player's lessons, one at a time, each up until he has done it. A warning or a tip comes first. */
    teach(race, p, c, dt) {
        const { app } = this, { seen } = app.save.data, riding = !race.done && p.finish === null;
        const { throttle = 0, steer = 0 } = app.input.out ?? {};
        if (!seen.drive && riding && race.time > 0 && Math.hypot(c.vx, c.vz) > 3) {
            if (throttle > 0.5) this.throttled += dt;
            if (Math.abs(steer) > 0.3) this.steered += dt;
            if (this.throttled > 1 && this.steered > 0.4) { this.learnt("drive"); if (app.input.device === "touch") this.learnt("thumbs"); }
        }
        const busy = !riding || this.last.lost || this.last.sand || this.tip.childElementCount;
        const id = busy ? "" : !seen.drive ? "drive" : race.world.flow && !seen.flow && race.mode !== "free" ? "flow" : !race.world.flow && !seen.buoys && race.mode !== "free" ? "buoys" : !seen.hop && app.input.device === "touch" ? "hop" : !seen.tricks && this.jumped ? "tricks" : "";
        const said = id && id + app.input.device;
        if (this.last.teach === said) return;
        this.last.teach = said;
        this.root.classList.toggle("teaching", Boolean(id));
        if (!id) return this.lesson.replaceChildren();
        const words = h("p", ...this.words(id));
        this.lesson.replaceChildren(words);
        this.tell(words.textContent);
    }

    words(id) {
        const { app } = this, key = action => app.key(action, 1), touch = app.input.device === "touch";
        if (id === "hop") return [key("hop"), " to hop."];
        if (id === "buoys") return ["Pass ", h("b.red", "right of red ▲"), ", ", h("b.yellow", "left of yellow ◆"), "."];
        if (id === "flow") return ["Ride through the ", h("b.arch", "gates"), ", any line you like. Miss one and it costs a second. ", h("b.short", "Gold"), " is a shortcut."];
        if (id === "tricks") return [key("hop"), touch ? ", in the air to flip. Slide on the second for a spin." : " in the air to flip. Steer too for a spin."];
        if (app.input.device === "pad") return [key("throttle"), " to go. Left stick steers."];
        if (touch) return [key("throttle"), " to go. ", app.gestures.steer, " steers."];
        return [key("throttle"), " to go. ", key("left"), " and ", key("right"), " steer."];
    }

    /** A racer's dot on the map, the player's over all the others. */
    dot(r, mine) {
        const dot = document.createElementNS("http://www.w3.org/2000/svg", "circle");
        dot.setAttribute("r", mine ? 9 : 7);
        dot.setAttribute("fill", colorOf(r));
        if (mine) this.away.before(dot); else this.mark ? this.mark.after(dot) : this.map.querySelector(".map-start").after(dot);
        this.dots.set(r, { dot });
        return this.dots.get(r);
    }

    plot(race) {
        const [next] = coming(race.world, reached(race.world, race.player), 1);
        if (this.last.next !== next.s) { this.last.next = next.s; this.ahead.setAttribute("cx", next.x.toFixed(1)); this.ahead.setAttribute("cy", next.z.toFixed(1)); }
        for (const [r, { dot }] of this.dots) if (!race.racers.includes(r)) { dot.remove(); this.dots.delete(r); }
        for (const r of race.racers) {
            const at = onMap(r.craft.x, r.craft.z, this.box, 12), was = this.dots.get(r) ?? this.dot(r, r === race.player), { dot } = was;
            const x = Math.round(at.x * 10) / 10, z = Math.round(at.z * 10) / 10, turn = Math.round(at.turn);
            if (was.x === x && was.z === z && was.turn === turn && was.away === at.away) continue;
            Object.assign(was, { x, z, turn, away: at.away });
            dot.setAttribute("cx", x);
            dot.setAttribute("cy", z);
            if (r !== race.player) continue;
            dot.style.display = at.away ? "none" : "";
            this.away.style.display = at.away ? "inline" : "none";
            if (at.away) this.away.setAttribute("transform", "translate(" + x + " " + z + ") rotate(" + turn + ")");
        }
    }

    /** For the ear: all that is on the screen, and what was left off it. */
    tell(text) { this.say.textContent = text; }

    /** He is through a gate: a bang in the middle of the view, a tick on the map and how many he has in a row. */
    arch({ arch, streak }, race) {
        this.map.querySelector('[data-arch="' + race.world.hoops.indexOf(arch) + '"]')?.classList.add("on");
        if (this.big.querySelector(".count, .go, .lap, .finish")) return;
        const word = h("div.arch" + (arch.gold ? ".gold" : ""), arch.gold ? "Shortcut!" : streak > 1 ? streak + " in a row!" : "Nice!");
        this.tell(word.textContent);
        this.big.replaceChildren(word);
        setTimeout(() => word.remove(), 800);
    }

    /** He rode past one: what it cost, in red, over the clock's own jump. */
    miss({ arch, cost }, race) {
        this.map.querySelector('[data-arch="' + race.world.hoops.indexOf(arch) + '"]')?.classList.add("off");
        this.tell("Missed a gate" + (cost ? ", " + cost + " second added" : ""));
        if (cost) { this.time.classList.remove("fined"); void this.time.offsetWidth; this.time.classList.add("fined"); }
        if (this.big.querySelector(".count, .go, .lap, .finish")) return;
        const word = h("div.arch.bad", cost ? "+" + cost + " s" : "Slowed", h("small", "Missed a gate"));
        this.big.replaceChildren(word);
        setTimeout(() => word.remove(), 1100);
    }

    /** One or two things at a time, and only one beside a lesson or a tip. */
    pop(title, detail, kind = "") {
        this.tell(title + (detail ? ". " + detail : ""));
        const most = this.sand.firstChild || this.lesson.firstChild || this.tip.firstChild ? 1 : 2;
        // The line that says which side of a buoy outlasts whatever pops after it.
        while (this.pops.childElementCount >= most) (this.pops.querySelector(".pop:not(.wrong)") ?? this.pops.firstChild).remove();
        const pop = h("div.pop" + (kind ? "." + kind : ""), h("b", title), detail && h("span", detail));
        this.pops.append(pop);
        setTimeout(() => pop.remove(), 1700);
    }

    /** The count in the middle, while he waits. Anything else is small, under the clock. */
    shout(text, kind = "", keep = 900) {
        const word = h("div" + (kind ? "." + kind : ""), text);
        this.tell(word.textContent);
        this.big.replaceChildren(word);
        setTimeout(() => word.remove(), keep);
    }

    hint(...content) {
        // That is only said once, so nothing takes its place.
        if (this.tip.querySelector(".note")) return;
        const tip = h("div", ...content);
        this.tell(tip.textContent);
        while (this.pops.childElementCount > 1) this.pops.firstChild.remove();
        this.tip.replaceChildren(tip);
        this.keep(3600);
    }

    /** How much longer the tip stays. */
    keep(ms) {
        clearTimeout(this.tipTimer);
        this.tipTimer = setTimeout(() => this.tip.replaceChildren(), ms);
    }

    /** The last lap's surprise: told a lap ahead, as it opens, on the way in, and when it pays. */
    finale({ stage, name, paid, ...say }, race) {
        if (stage === "soon" || stage === "near") this.hint(say[stage]);
        if (stage === "open") {
            this.pop(...say.open, "gold");
            this.mark.classList.add("on");
        }
        if (stage === "paid") {
            this.pops.replaceChildren();
            this.pop(name + "!", paid ? "+" + points(paid) : "Pays in a race", "gold");
            if (race.mode !== "free" && !race.finale.site.gates) this.mark.classList.remove("on");
        }
    }

    event(e, race) {
        const mine = e.racer === race.player;
        if (e.type === "count") this.shout(e.left, "count");
        if (e.type === "go") this.shout("Go!", "go", 700);
        if (!mine) return;
        const { app } = this;
        // The gauge, the splash and the lap counter show these, so they are only said.
        if (e.type === "buoy") { if (e.level === 5 && this.last.level !== 5) this.pop("Max zest!", null, "good"); else this.tell("Clean, " + 100 * e.level); }
        if (e.type === "buoy-hit") this.pop("Whoa!", "Hit a buoy", "bad");
        if (e.type === "engine") {
            if (e.level === 5) this.pop("Max zest!", null, "good"); else this.tell("Engine " + e.level);
            if (e.level > 1) this.learnt("flow");
        }
        if (e.type === "pickup" && e.kind === "zest-segment") this.glow();
        if (e.type === "arch" && mine) this.arch(e, race);
        if (e.type === "arch-miss") this.miss(e, race);
        if (e.type === "lap" && mine) for (const dot of this.map.querySelectorAll(".map-arch")) dot.classList.remove("on", "off");
        if (e.type === "way") this.pop(e.name, null, "gold");
        if (e.type === "through") this.tell("Out of the shortcut");
        if (e.type === "shave") this.pop("Close!", "+" + e.paid, "good");
        if (e.type === "pickup" && e.of) this.pop(e.got === e.of ? "Every seed!" : "Seed " + e.got + " of " + e.of, e.got === e.of ? "+5,000" : null, "good");
        if (e.type === "wipeout") this.tell(e.sandy ? "Fresh sandbox" : "Splash!");
        if (e.type === "lap" && !e.last) this.tell("Lap " + e.lap);
        if (e.type === "buoy-miss") this.pop("Keep " + (e.buoy.color === "red" ? "right of red" : "left of yellow"), null, "bad.wrong");
        if (e.type === "combo") this.pop(e.tricks.length > 2 ? e.tricks.length + " tricks" : e.tricks.map(t => LABELS[t]).join(" + "), "+" + points(e.paid), "trick");
        if (e.type === "lap" && e.last) this.shout("Final lap", "lap", 1300);
        if (e.type === "extend") this.pop("+" + e.bonus + " seconds", null, "good");
        if (e.type === "gate" && race.mode === "attack" && !e.clean) this.pop("No bonus", "Missed a buoy", "bad");
        if (e.type === "finale") this.finale(e, race);
        if (e.type === "secret") this.pop(e.name, e.say, "gold");
        if (e.type === "finish") this.shout(race.mode === "tour" && !race.friends ? PLACE[e.place] + "!" : "Finished!", "finish", 2400);
        if (e.type === "zone") this.hint("No-wake zone");
        if (e.type === "duck") this.pop("Quack!", e.name + " looked", "good");
        if (e.type === "pinch") this.pop("Yow!", "Crabs pinch whoever parks", "bad");
        if (e.type === "shield") this.pop("Leaf shield", "Saved you", "good");
        if (e.type === "pickup" && e.kind === "golden-dekopon") {
            const { course } = race.world, pays = race.mode !== "free" && !race.friends, had = app.save.data.golden[course.id]?.includes(race.player.golden.at(-1));
            this.pop("Golden Dekopon!", !pays ? null : had ? "You have this one" : "+100 Peel Points", "gold");
        }
        // What he holds is beside the map. What it is for is said once.
        const good = e.type === "pickup" && { "leaf-shield": ["Leaf shield", "takes one knock"] }[e.kind];
        if (good) { if (app.save.data.seen[e.kind]) this.tell(good[0]); else { this.learnt(e.kind); this.pop(...good, "good"); } }
        if (e.type === "pass") this.remark(race, e.place + 1, 2);
        if (e.type === "passed") this.remark(race, e.place - 1, 1);
        if (e.type === "pass" || e.type === "finish") this.tell(PLACE[race.player.place]);
        // Lessons end when he does the thing: a buoy on the right side, a trick landed.
        if (e.type === "buoy") this.learnt("buoys");
        if (e.type === "trick") this.learnt("tricks");
        if (e.type === "hop" && app.input.device === "touch") this.learnt("hop");
        if (e.type === "launch" && e.power > 4) this.jumped = true;
        const { seen } = app.save.data;
        if ((e.type === "buoy" || e.type === "engine") && race.player.craft.meter > 0.5 && !seen.boost) { this.learnt("boost"); this.hint(app.key("boost", 1), " to boost."); }
        if (e.type === "launch" && e.power > 4 && seen.tricks && !seen.lean && !this.tip.firstChild) { this.learnt("lean"); this.hint(app.input.device === "touch" ? "" : "Hold ", app.key("brake", 1), " in the air to land clean."); }
    }
}
