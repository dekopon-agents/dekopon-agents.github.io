import { card, h, points, svg } from "./dom.js";
import { lockText, unsaved } from "./menus.js";
import { PRESETS, SLOTS, SWATCHES, TINTS, buy, cleanOutfit, lock, option, shown, shuffle, tryOn, wearPreset } from "../sim/wardrobe.js";

const face = extra => svg('<svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="25" fill="#ff9d2e"/><path d="M20 38q12 14 24 0" fill="none" stroke="#4a2a14" stroke-width="4" stroke-linecap="round"/><ellipse cx="24" cy="26" rx="3.4" ry="5" fill="#4a2a14"/><ellipse cx="40" cy="26" rx="3.4" ry="5" fill="#4a2a14"/>' + (extra ?? "") + "</svg>");
const RAIL = {
    head: () => h("img", { src: "/assets/deke.svg", alt: "" }), face: () => face(), eyewear: "sunglasses", torso: "rash-guard", neck: "flower-lei", arms: "foil-gloves", waist: "board-shorts", feet: "water-shoes", back: "surfboard", hand: "red-shovel", craft: "zest-runner",
    body: () => svg('<svg viewBox="0 0 64 64" aria-hidden="true"><path d="M32 8C16 8 5 19 5 33s11 23 24 23c6 0 6-4 4-8s1-8 6-8h9c7 0 11-4 11-10C59 17 47 8 32 8Z" fill="#f7dcb0" stroke="#c98d4e" stroke-width="3"/><circle cx="19" cy="27" r="5" fill="#ff7a2e"/><circle cx="31" cy="19" r="5" fill="#ffc928"/><circle cx="44" cy="25" r="5" fill="#2ab5bd"/><circle cx="17" cy="40" r="5" fill="#7fb82e"/></svg>'),
    emote: () => face('<path d="M54 8l-5 7M61 18l-8 4M59 31l-6-1" stroke="#ff7a2e" stroke-width="4" stroke-linecap="round"/>')
};
const TINT_NAME = { primary: "Main", secondary: "Trim", decal: "Slice", peel: "Peel", leaf: "Leaf" };

/** Safari clears a site's save after a week without a visit, unless it is on the Home Screen. */
const forgetful = () => /^((?!chrome|android|crios|fxios).)*safari/i.test(navigator.userAgent) && !navigator.standalone && !matchMedia("(display-mode: standalone)").matches;

/** Redraw a list without dropping the focus a keyboard or pad had in it. */
function redraw(box, ...children) {
    const at = [...box.querySelectorAll("button")].indexOf(document.activeElement);
    box.replaceChildren(...children);
    if (at >= 0) box.querySelectorAll("button")[at]?.focus();
}

/**
 * Cream rail, big teal grid, dice, swatches, presets and the hanger. Changes show at once; Wear keeps them.
 * What costs points only goes on to be seen, until he presses the button that names the price.
 */
export class Wardrobe {
    constructor(app) {
        this.app = app;
        this.draft = structuredClone(app.save.data.outfit);
        this.trial = null;
        this.slot = "head";
        this.role = null;
        this.rail = h("div.rail", { role: "tablist", "aria-label": "Categories", "aria-orientation": "vertical" }, [...SLOTS, { id: "body", label: "Colours" }].map(slot => {
            const icon = RAIL[slot.id];
            return h("button", { type: "button", role: "tab", "data-slot": slot.id, title: slot.label, "aria-label": slot.label, onclick: () => { app.audio.cue("press"); this.open(slot.id); } }, typeof icon === "string" ? h("img", { src: card(icon), alt: "" }) : icon());
        }));
        this.rail.addEventListener("keydown", e => {
            const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
            if (!step) return;
            e.preventDefault();
            const all = [...this.rail.children], next = all[(all.indexOf(document.activeElement) + step + all.length) % all.length];
            next.focus();
            next.click();
        });
        this.grid = h("div.grid");
        this.heading = h("h2");
        this.jar = h("span.jar");
        this.swatches = h("div.swatches");
        this.presets = h("div.presets", { role: "group", "aria-label": "Presets" }, PRESETS.map(p => h("button", { type: "button", title: p.label, "aria-label": p.label, onclick: () => { app.audio.cue("wear"); this.wearAll(wearPreset(p, app.save.data, this.draft.craft)); } }, h("img", { src: card("preset-" + p.id), alt: "" }))));
        this.note = h("p.unseen", { role: "status" });
        this.offer = h("div.tryon", { role: "group", "aria-label": "Trying on" });
        const dice = chaos => () => { app.audio.cue("wear"); this.wearAll(shuffle(app.save.data, { chaos })); };
        const pips = svg('<svg viewBox="0 0 64 64" aria-hidden="true"><path d="M32 6 56 18v28L32 58 8 46V18Z" fill="#fff8ec" stroke="#d9c7ab" stroke-width="2" stroke-linejoin="round"/><path d="M8 18 32 30 56 18M32 30v28" fill="none" stroke="#d9c7ab" stroke-width="2"/><g fill="#0f7680"><ellipse cx="32" cy="18" rx="5" ry="3"/><circle cx="16" cy="29" r="3"/><circle cx="24" cy="46" r="3"/><circle cx="40" cy="36" r="3"/><circle cx="49" cy="33" r="3"/><circle cx="41" cy="48" r="3"/><circle cx="50" cy="43" r="3"/></g></svg>');
        const hanger = svg('<svg viewBox="0 0 64 48" aria-hidden="true"><path d="M27 12a6 6 0 1 1 8 6c-2 1-3 2-3 4v2M32 24 8 38c-3 2-2 5 1 5h30M32 24l10 6" fill="none" stroke="#fff8ec" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"/><circle cx="50" cy="35" r="11" fill="#fff8ec"/><path d="m45 35 4 4 7-8" fill="none" stroke="#e9583f" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></svg>');
        this.root = h("section.wardrobe", { "aria-label": "Wardrobe" }, this.rail,
            h("div.closet", h("header", this.heading, this.jar), this.grid),
            h("button.turn", { type: "button", "aria-label": "Face front", title: "Face front", onclick: () => app.spinTo(0) }, svg('<svg viewBox="0 0 64 64" aria-hidden="true"><path d="M58 6C30 4 8 16 6 40c0 8 4 16 8 18 24 2 42-12 44-52Z" fill="#6fb12c" stroke="#fff8ec" stroke-width="4"/><path d="M22 34a11 11 0 0 1 19-6M43 32a11 11 0 0 1-19 7" fill="none" stroke="#fff8ec" stroke-width="4.5" stroke-linecap="round"/><path d="m44 20 0 10-10-1ZM20 48l1-10 9 3Z" fill="#fff8ec"/></svg>')),
            this.bench = h("div.bench", this.offer, h("button.dice", { type: "button", title: "Shuffle", "aria-label": "Shuffle an outfit", onclick: dice(false) }, pips), h("button.dice.chaos", { type: "button", title: "Chaos dice", "aria-label": "Chaos dice: everything at once", onclick: dice(true) }, pips.cloneNode(true)), this.swatches, this.presets),
            h("div.keep", h("button.cancel", { type: "button", onclick: () => { app.audio.cue("back"); app.go("title"); } }, "Cancel"), h("button.wear", { type: "button", "aria-label": "Wear it", onclick: () => this.keep() }, hanger)),
            this.note);
        this.open("head");
        this.show();
        if (forgetful()) app.toast("Safari forgets this after a week away. Add the game to your Home Screen.");
    }

    open(slot) {
        this.slot = slot;
        for (const tab of this.rail.children) tab.setAttribute("aria-selected", String(tab.dataset.slot === slot));
        for (const tab of this.rail.children) tab.tabIndex = tab.dataset.slot === slot ? 0 : -1;
        this.role = TINTS[slot]?.[0] ?? null;
        this.draw();
        this.app.frame?.(slot);
    }

    draw() {
        const { app, slot, draft } = this, { data } = app.save;
        // Another tab may have bought it since.
        if (this.trial && !lock(option(this.trial.slot, this.trial.id), data)) this.trial = null;
        const look = shown(draft, this.trial);
        const spec = SLOTS.find(s => s.id === slot);
        this.heading.textContent = spec?.label ?? "Colours";
        this.jar.textContent = points(data.points) + " Peel Points";
        this.grid.classList.toggle("palette", !spec);
        if (spec) redraw(this.grid, ...spec.options.map(raw => {
            const o = { ...raw, slot }, shut = lock(o, data), on = look[slot] === o.id, trying = on && this.trial?.slot === slot;
            const needs = o.requiresAny && !o.requiresAny.some(n => { const [s, id] = n.split(":"); return draft[s] === id; });
            const picture = o.id === "none" ? h("span.nothing") : slot === "emote" ? h("span.emote-word", o.label) : h("img", { src: card(o.id), alt: "", loading: "lazy" });
            return h("button.option" + (shut ? ".shut" : "") + (needs ? ".needs" : "") + (trying ? ".trial" : ""), { type: "button", "data-id": o.id, "aria-pressed": String(on), title: o.label, onclick: () => this.pick(o, shut, needs) }, picture, h("span.name", o.label),
                shut && h("span.lock" + (shut.kind === "points" ? ".price" : ""), lockText(shut)), !shut && needs && h("span.lock", "Needs " + o.requiresAny.map(n => option(...n.split(":")).label).join(" or ")));
        }));
        else redraw(this.grid, ...["body", "torso", "waist", "head", "feet", "craft"].map(id => h("div.tints", h("b", { body: "Deke" }[id] ?? SLOTS.find(s => s.id === id).label), TINTS[id].map(role => h("button", { type: "button", "aria-pressed": String(this.target?.[0] === id && this.role === role), onclick: () => { this.target = [id, role]; this.role = role; this.draw(); } }, h("i", { style: { background: look.tints[id]?.[role] ?? "conic-gradient(#ff9229,#ffd23f,#7fb82e,#06b6c6,#ff9229)" } }), TINT_NAME[role])))));
        this.paints();
        this.price();
    }

    /** While he is only trying something: what it is, what it costs and what he has. */
    price() {
        const { trial } = this, { data } = this.app.save;
        this.root?.classList.toggle("on-trial", Boolean(trial));
        if (!trial) return this.offer.replaceChildren();
        const item = option(trial.slot, trial.id), { price } = lock(item, data), short = price - data.points;
        redraw(this.offer,
            h("p", h("b", "Just trying it on"), h("span", item.label + " costs " + points(price) + ". You have " + points(data.points) + ".")),
            short > 0 ? h("strong", points(short) + " short") : h("button.buy", { type: "button", onclick: () => this.buy() }, "Buy for " + points(price)),
            h("button.put-back", { type: "button", onclick: () => this.putBack() }, "Put it back"));
    }

    /** Swatches colour whatever the open tab is showing. */
    paints() {
        const { app, draft } = this;
        const [slot, role] = this.slot === "body" ? this.target ?? (this.target = ["body", "peel"]) : [this.slot, this.role];
        const roles = TINTS[slot] ?? [];
        const now = shown(draft, this.trial).tints[slot]?.[role];
        redraw(this.swatches,
            this.slot !== "body" && roles.length > 1 && h("div.roles", roles.map(r => h("button", { type: "button", "aria-pressed": String(r === role), onclick: () => { this.role = r; this.paints(); } }, TINT_NAME[r]))) || "",
            ...[null, ...SWATCHES].map(color => h("button.swatch" + (color ? "" : ".plain"), { type: "button", disabled: !role, "aria-label": color ? "Colour " + color : "Original colour", "aria-pressed": String((now ?? null) === color), style: { "--c": color ?? "#fff" }, onclick: () => {
                app.audio.cue("press");
                // Colours tried on something unpaid go back with it.
                const tints = this.trial?.slot === slot ? this.trial.tints : (draft.tints[slot] ??= {});
                if (color) tints[role] = color; else delete tints[role];
                this.show();
            } })));
    }

    pick(o, shut, needs) {
        const { app, draft, trial } = this, { data } = app.save;
        if (shut?.kind === "points") {
            if (trial?.slot === o.slot && trial.id === o.id) return this.putBack();
            app.audio.cue("wear");
            if (trial && trial.slot !== o.slot) app.toast(option(trial.slot, trial.id).label + " goes back on the rack.");
            this.trial = tryOn(o, draft);
            this.note.textContent = "Just trying on " + o.label + ". It costs " + points(shut.price) + ". You have " + points(data.points) + ".";
            this.show();
            // The price comes first on the bench, however far along it he had scrolled.
            this.bench.scrollLeft = 0;
            return;
        }
        if (shut || needs) { app.audio.cue("no"); this.say(shut ? lockText(shut) : "Something is missing for that one."); return; }
        app.audio.cue(o.slot === "emote" ? "emote" : "wear", { name: o.id });
        // Tapping what he had on before a try-on puts it back; only a second tap takes it off.
        const back = trial?.slot === o.slot;
        if (back) this.trial = null;
        this.draft = cleanOutfit({ ...draft, [o.slot]: !back && draft[o.slot] === o.id && option(o.slot, "none") ? "none" : o.id }, data);
        this.show();
        if (o.slot === "emote") app.emote(o.id);
    }

    buy() {
        const { app, trial } = this;
        const outfit = buy(trial, this.draft, app.save.data);
        if (!outfit) return;
        this.draft = outfit;
        this.trial = null;
        const kept = app.save.commit();
        app.audio.cue("unlock");
        this.say(option(trial.slot, trial.id).label + " is yours." + (kept ? "" : " " + unsaved(app.save)));
        this.show();
        this.focus(trial);
    }

    putBack() {
        const { app, trial } = this;
        this.trial = null;
        app.audio.cue("back");
        this.note.textContent = option(trial.slot, trial.id).label + " is back on the rack.";
        this.show();
        this.focus(trial);
    }

    /** The buttons under the try-on are gone: back to the shelf it came from, if that is the one open. */
    focus({ slot, id }) {
        const tile = slot === this.slot && this.grid.querySelector("[data-id='" + id + "']");
        (tile || this.rail.querySelector("[aria-selected='true']")).focus();
    }

    /** A whole outfit at once: presets and dice only hold what is his. */
    wearAll(outfit) {
        this.draft = outfit;
        this.trial = null;
        this.show();
    }

    say(text) {
        this.note.textContent = text;
        this.app.toast(text);
    }

    show() {
        this.draw();
        this.app.dressUp(shown(this.draft, this.trial), this.slot === "craft");
    }

    keep() {
        const { app, trial } = this;
        // What he has not paid for comes off first, so it is neither kept nor on show.
        if (trial) this.wearAll(this.draft);
        app.save.data.outfit = this.draft;
        const kept = app.keepSave();
        void app.redress();
        app.audio.cue("unlock");
        app.emote(this.draft.emote);
        if (kept) app.toast("Looking zesty." + (trial ? " " + option(trial.slot, trial.id).label + " stays in the shop." : ""));
        setTimeout(() => { if (app.screen === "wardrobe") app.go("title"); }, 900);
    }
}
