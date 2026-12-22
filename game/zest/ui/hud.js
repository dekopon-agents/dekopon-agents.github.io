import { ORDINAL, clock, h, points, svg } from "./dom.js";
import { LABELS } from "../sim/tricks.js";

const PLACE_WORD = ["", "First", "Second", "Third", "Fourth"];
const COLORS = { deke: "#ff9229", pip: "#ffc928", berry: "#e8335a", limey: "#7fbf2a" };

/** A slice of citrus with five segments: Engine Level inside, Zest Boost round the rind. */
function gauge() {
    const wedge = i => {
        const a = Math.PI * (1 - i / 5) - 0.05, b = Math.PI * (1 - (i + 1) / 5) + 0.05, at = (angle, r) => (100 + Math.cos(angle) * r).toFixed(1) + " " + (100 - Math.sin(angle) * r).toFixed(1);
        return '<path class="wedge" d="M' + at((a + b) / 2, 13) + " L" + at(a, 60) + " Q" + at((a + b) / 2, 70) + " " + at(b, 60) + ' Z"/>';
    };
    return svg('<svg viewBox="0 0 200 116" aria-hidden="true"><path class="rind" d="M6 100 A94 94 0 0 1 194 100 Q194 110 184 110 L16 110 Q6 110 6 100Z"/><path class="track" d="M17 100 A83 83 0 0 1 183 100"/><path class="meter" pathLength="100" d="M17 100 A83 83 0 0 1 183 100"/><path class="flesh" d="M28 100 A72 72 0 0 1 172 100 Z"/>' + [0, 1, 2, 3, 4].map(wedge).join("") + "</svg>");
}

export class Hud {
    constructor(app) {
        this.app = app;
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
        this.lost = h("div.hud-lost", svg('<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M24 4 44 30H31v14H17V30H4Z"/></svg>'), h("span", "This way"));
        this.map = h("div.hud-map");
        this.say = h("p.unseen", { role: "status" });
        this.root = h("div.hud", { hidden: true }, h("div.hud-left", this.placeBox, this.lap), h("div.hud-middle", this.time, this.chain), h("div.hud-right", this.score, this.holding),
            this.map, h("div.hud-gauge", this.gauge, this.speed), this.pops, this.big, this.tip, this.lost, this.touch(), this.say);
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
        const knob = h("i");
        const pad = h("div.touch-pad", { "aria-hidden": "true" }, knob);
        let from = null;
        const move = e => {
            const x = Math.max(-1, Math.min(1, (e.clientX - from) / 56));
            app.input.touch.steer = x;
            app.input.device = "touch";
            knob.style.transform = "translateX(" + x * 46 + "px)";
        };
        pad.addEventListener("pointerdown", e => { e.preventDefault(); pad.setPointerCapture(e.pointerId); from = e.clientX; move(e); });
        pad.addEventListener("pointermove", e => { if (from !== null) move(e); });
        for (const type of ["pointerup", "pointercancel"]) pad.addEventListener(type, () => { from = null; app.input.touch.steer = 0; knob.style.transform = ""; });
        const icon = path => svg('<svg viewBox="0 0 48 48" aria-hidden="true">' + path + "</svg>");
        return h("div.touch", pad, h("div.touch-side",
            button("wave", "Wave", icon('<path d="M14 26V14a3 3 0 0 1 6 0v8-12a3 3 0 0 1 6 0v12-10a3 3 0 0 1 6 0v14c0 8-4 14-11 14-6 0-9-4-12-10l-3-6c-1-3 3-5 5-2Z"/>')),
            button("hop", "Hop and tricks", icon('<path d="M24 6 40 24H30v8H18v-8H8ZM12 36h24v5H12Z"/>')),
            button("boost", "Zest boost", icon('<path d="M27 4 10 27h11l-3 17 18-25H25Z"/>')),
            button("brake", "Brake", icon('<path d="M12 12h24v24H12Z"/>')),
            button("throttle", "Throttle", icon('<path d="M24 8 42 38H6Z"/>'))),
            h("div.touch-top", button("rear", "Look back", icon('<path d="M20 10v8c12 0 20 7 20 20-5-8-11-10-20-10v8L6 23Z"/>')), button("recover", "Recover", icon('<path d="M24 10a14 14 0 1 0 13 19l-5-2a9 9 0 1 1-2-9l-5 5h14V9l-5 5a14 14 0 0 0-10-4Z"/>')), button("pause", "Pause", icon('<path d="M13 9h8v30h-8ZM27 9h8v30h-8Z"/>'))));
    }

    begin(race) {
        this.race = race;
        this.last = {};
        this.pops.replaceChildren();
        this.big.replaceChildren();
        this.tip.replaceChildren();
        this.root.dataset.mode = race.mode;
        this.root.hidden = false;
        const { route } = race.world;
        let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity, path = "";
        for (let i = 0; i < route.count; i += 4) {
            const x = route.x[i], z = route.z[i];
            minX = Math.min(minX, x); maxX = Math.max(maxX, x); minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z);
            path += (i ? "L" : "M") + x.toFixed(1) + " " + z.toFixed(1);
        }
        const start = route.at(0), sx = Math.cos(start.yaw) * 9, sz = -Math.sin(start.yaw) * 9;
        this.map.replaceChildren(svg('<svg viewBox="' + [minX - 14, minZ - 14, maxX - minX + 28, maxZ - minZ + 28].join(" ") + '" aria-hidden="true"><path class="map-edge" d="' + path + 'Z"/><path class="map-line" d="' + path + 'Z"/><path class="map-start" d="M' + (start.x - sx) + " " + (start.z - sz) + "L" + (start.x + sx) + " " + (start.z + sz) + '"/>' + race.racers.map(r => '<circle r="' + (r.who === "deke" ? 9 : 7) + '" fill="' + COLORS[r.who] + '"/>').reverse().join("") + "</svg>"));
        this.dots = [...this.map.querySelectorAll("circle")].reverse();
    }

    end() { this.root.hidden = true; }

    text(key, element, value) {
        if (this.last[key] === value) return;
        this.last[key] = value;
        element.textContent = value;
    }

    /** Every frame; touches the page only where something changed. */
    update(race, dt) {
        const p = race.player, c = p.craft;
        if (race.mode === "tour") {
            this.text("place", this.place, ORDINAL[p.place].slice(0, 1));
            this.text("small", this.placeSmall, ORDINAL[p.place].slice(1));
        }
        if (race.mode === "tour" || race.mode === "attack") this.text("lap", this.lap, "Lap " + Math.min(race.laps, p.lap + 1) + "/" + race.laps);
        const tenths = race.left === Infinity ? clock(Math.max(0, p.finish ?? race.time)) : clock(race.left);
        if (race.mode !== "free") this.text("time", this.time, tenths);
        const hurry = race.left < 10;
        if (this.last.hurry !== hurry) { this.last.hurry = hurry; this.time.classList.toggle("hurry", hurry); }
        this.shown = this.shown === undefined || p.score < this.shown ? p.score : this.shown + (p.score - this.shown) * Math.min(1, dt * 9);
        if (p.score - this.shown < 1) this.shown = p.score;
        this.text("score", this.score, points(this.shown));
        this.text("speed", this.speed, Math.round(Math.hypot(c.vx, c.vz) * 3.6) + " km/h");
        const meter = Math.round(c.meter * 100);
        if (this.last.meter !== meter) { this.last.meter = meter; this.meter.style.strokeDasharray = meter + " 100"; this.gauge.classList.toggle("full", meter >= 98); }
        if (this.last.boosting !== c.boosting) { this.last.boosting = c.boosting; this.gauge.classList.toggle("boosting", c.boosting); }
        if (this.last.level !== c.level) {
            this.last.level = c.level;
            this.wedges.forEach((w, i) => w.classList.toggle("on", i < c.level));
            this.gauge.classList.toggle("max", c.level === 5);
        }
        const chain = p.chainLeft > 0 ? Math.min(5, new Set(p.chain).size) : 0;
        if (this.last.chain !== chain) { this.last.chain = chain; this.chain.textContent = chain > 1 ? "Combo ×" + chain : ""; }
        const holding = (p.shield ? "shield " : "") + (p.bucket ? "bucket" : "");
        if (this.last.holding !== holding) {
            this.last.holding = holding;
            this.holding.replaceChildren(...[p.shield && ["leaf-shield", "Leaf shield"], p.bucket && ["bucket-spade", "Bucket"]].filter(Boolean).map(([id, alt]) => h("img", { src: "/assets/zest/cards/" + id + ".webp", alt })));
        }
        const lost = p.lost > 0.4;
        if (this.last.lost !== lost) { this.last.lost = lost; this.lost.classList.toggle("on", lost); }
        if (lost) {
            const at = race.world.route.at(p.s + 6), yaw = Math.atan2(at.x - c.x, at.z - c.z) - this.app.view.chase.yaw;
            this.lost.firstChild.style.transform = "rotate(" + -yaw + "rad)";
        }
        race.racers.forEach((r, i) => { this.dots[i].setAttribute("cx", r.craft.x.toFixed(1)); this.dots[i].setAttribute("cy", r.craft.z.toFixed(1)); });
    }

    pop(title, detail, kind = "") {
        while (this.pops.childElementCount >= 2) this.pops.firstChild.remove();
        const pop = h("div.pop" + (kind ? "." + kind : ""), h("b", title), detail && h("span", detail));
        this.pops.append(pop);
        setTimeout(() => pop.remove(), 1700);
    }

    shout(text, kind = "", keep = 900) {
        const word = h("div" + (kind ? "." + kind : ""), text);
        this.big.replaceChildren(word);
        setTimeout(() => word.remove(), keep);
    }

    hint(...content) {
        const tip = h("div", ...content);
        this.tip.replaceChildren(tip);
        clearTimeout(this.tipTimer);
        this.tipTimer = setTimeout(() => tip.remove(), 4200);
    }

    event(e, race) {
        const mine = e.racer === race.player;
        if (e.type === "count") this.shout(e.left, "count");
        if (e.type === "go") this.shout("Go!", "go");
        if (!mine) return;
        const { app } = this;
        if (e.type === "buoy") {
            this.pop(e.level === 5 ? "Max zest!" : "Clean!", "+" + 100 * e.level, "good");
        }
        if (e.type === "buoy-miss") this.pop("Wrong side", e.buoy.color === "red" ? "Keep right of red" : "Keep left of yellow", "bad");
        if (e.type === "buoy-hit") this.pop("Boing!", "Engine back to zero", "bad");
        if (e.type === "combo") this.pop(e.tricks.map(t => LABELS[t]).join(" + "), (e.times > 1 ? "×" + e.times + "  " : "") + "+" + points(e.paid), "trick");
        if (e.type === "lap") this.shout(e.last ? "Final lap!" : "Lap " + e.lap, "lap", 1300);
        if (e.type === "extend") this.pop("+" + e.bonus + " seconds", null, "good");
        if (e.type === "gate" && race.mode === "attack" && !e.clean) this.pop("No bonus", "Missed a buoy", "bad");
        if (e.type === "wipeout") this.shout(e.sandy ? "Fresh sandbox" : "Splash!", "splash", 1200);
        if (e.type === "finish") this.shout(race.mode === "tour" ? PLACE_WORD[e.place] + "!" : "Finished!", "finish", 2400);
        if (e.type === "zone") this.hint("No-wake zone. Policy is policy.");
        if (e.type === "duck") this.pop("Quack!", e.rival[0].toUpperCase() + e.rival.slice(1) + " looked", "good");
        if (e.type === "shield") this.pop("Leaf shield", "Saved you", "good");
        if (e.type === "pickup" && e.kind === "golden-dekopon") this.pop("Golden Dekopon!", "+100 Peel Points", "gold");
        if (e.type === "pickup" && e.kind === "bucket-spade") this.pop("Bucket & spade", "Keeps your engine through a spill", "good");
        if (e.type === "pickup" && e.kind === "leaf-shield") this.pop("Leaf shield", "Takes one knock", "good");
        if (e.type === "pass" || e.type === "lap" || e.type === "finish") this.say.textContent = e.type === "lap" ? "Lap " + e.lap : PLACE_WORD[race.player.place];
        // First race: teach each thing once, when it matters.
        const seen = app.save.data.seen;
        const teach = (id, ...content) => { if (!seen[id]) { seen[id] = true; app.save.commit(); this.hint(...content); } };
        if (e.type === "launch" && e.power > 4) teach("tricks", app.key("hop", 1), " in the air to flip. Steer too for a spin.");
        if (e.type === "buoy" && race.player.craft.meter > 0.5) teach("boost", app.key("boost", 1), " for Zest Boost.");
    }
}
