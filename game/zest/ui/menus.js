import { card, clock, h, icon, points } from "./dom.js";
import { COURSES } from "../courses/index.js";
import { FEATS } from "../save.js";
import { courseOpen } from "../sim/progress.js";
import { SLOTS } from "../sim/wardrobe.js";
import { LABELS } from "../sim/tricks.js";
import { ACTIONS } from "../input.js";
import { NAME, cleanName } from "../name.js";

const MEDAL = { gold: "Gold", silver: "Silver", bronze: "Bronze", finish: "Finished" };
export const MODES = {
    tour: { label: "Quick Race", line: "Three rivals, one trophy." },
    attack: { label: "Time Attack", line: "Beat the clock, then your ghost." },
    stunt: { label: "Stunt Session", line: "Ninety seconds of showing off." },
    free: { label: "Free Ride", line: "No clock. No rules. Bring the camera." }
};
/** The water, from calm to silly. Best times against the clock are only set on the usual. */
export const WATER = [["glassy", "Glassy water"], ["splash", "Splash"], ["super", "Super splash"]];
const url = name => "/assets/zest/art/" + name + ".webp";
const back = (app, to, label = "Back") => h("button.back", { type: "button", onclick: () => { app.audio.cue("back"); to(); } }, label);

export const unsaved = save => save.newer ? "Your save is from a newer game. Reload: nothing is saved here." : "This browser isn’t letting the game save. Progress lasts until you close the tab.";

export function title(app) {
    const go = (label, picture, action, kind = "") => h("button.wide" + kind, { type: "button", onclick: () => { app.audio.cue("press"); action(); } }, icon(picture), h("span", label));
    const race = mode => go(MODES[mode].label, mode === "tour" ? "race" : mode, () => app.go("courses", { mode }), mode === "tour" ? ".hot" : "");
    return h("section.title", { "aria-label": "Title" },
        h("img.logo", { src: url("logo"), alt: "Zest Coast", width: 1000, height: 640 }),
        h("p.tagline", "Least privilege. Maximum wake."),
        h("nav.stack",
            race("tour"),
            h("div.pair", go("Race Friends", "friends", () => app.go("friends")), race("free")),
            h("div.pair", race("attack"), race("stunt")),
            h("div.besides", go("Wardrobe", "wardrobe", () => app.go("wardrobe"), ".dress"), go("Settings", "settings", () => app.go("settings", { from: "title" }), ".quiet"))));
}

export function courses(app, { mode }) {
    const { data } = app.save;
    // Enter starts the first course still waiting for a medal.
    const next = Math.max(0, COURSES.findIndex((course, i) => courseOpen(i, data) && !data.medals[course.id]));
    const cell = (course, i) => {
        const open = courseOpen(i, data), id = course.id, medal = data.medals[id];
        const best = mode === "stunt" ? data.stunt[id] && points(data.stunt[id]) : mode === "attack" ? data.attack[id] && clock(data.attack[id]) : mode === "tour" ? data.best[id] && clock(data.best[id]) : null;
        const golden = (data.golden[id] ?? []).length, all = (course.pickups ?? []).filter(p => p.kind === "golden-dekopon").length;
        return h("button.course" + (open ? "" : ".shut") + (i === next ? ".hot" : ""), { type: "button", disabled: !open, onclick: () => { app.audio.cue("press"); app.race(id, mode); } },
            h("img", { src: url("course-" + id), alt: "", width: 640, height: 360 }),
            medal && h("span.medal." + medal, { title: MEDAL[medal] }, h("span.unseen", MEDAL[medal])),
            h("span.course-text", h("b", course.name), h("span", open ? course.line : "Finish " + COURSES[i - 1].name + " first"),
                open && h("span.facts", best && h("i", "Best " + best), all > 0 && h("i", golden + "/" + all + " golden"))));
    };
    const tick = (key, label, title) => h("label." + key, title && { title }, h("input", { type: "checkbox", checked: data.settings[key], onchange: e => { data.settings[key] = e.target.checked; app.save.commit(); app.audio.cue("press"); } }), label);
    const waters = h("select", { "aria-label": "Water", title: "How big the wakes and splashes are", onchange: e => { data.settings.water = e.target.value; app.save.commit(); app.audio.cue("press"); } },
        WATER.map(([value, label]) => h("option", { value, selected: data.settings.water === value }, label)));
    return h("section.panel.pick", { "aria-label": "Choose a course" }, back(app, () => app.go("title")), h("h2", MODES[mode].label), h("div.pick-line", h("p", MODES[mode].line), h("div.pick-ticks", mode !== "attack" && waters, tick("botanical", "Botanical", "Tomatoes are fruit too"), tick("dark", "After dark"))), h("div.courses", COURSES.map(cell)));
}

export function failed(app, again) {
    const go = (label, action, kind = "") => h("button.wide" + kind, { type: "button", onclick: () => { app.audio.cue("press"); action(); } }, label);
    return h("section.panel.narrow", { "aria-label": "Couldn’t load" }, h("h2", "Couldn’t load"), h("p", "Check your connection."),
        go("Retry", again, ".hot"), go("Back to the beach", () => app.go("title")));
}

const steering = app => app.input.device === "pad" ? "Left stick" : app.input.device === "touch" ? app.gestures.steer : app.key("left", 1) + " " + app.key("right", 1);

const controls = app => h("dl.controls", ["throttle", "brake", "steer", "hop", "boost", "wave", "recover"].map(a => [h("dt", ACTIONS[a]?.label ?? "Steer"), h("dd", a === "steer" ? steering(app) : app.key(a))]));

export function pause(app) {
    const go = (label, action, kind = "") => h("button.wide" + kind, { type: "button", onclick: () => { app.audio.cue("press"); action(); } }, label);
    return h("section.panel.narrow", { "aria-label": "Paused" }, h("h2", "Paused"),
        go("Keep riding", () => app.resume(), ".hot"),
        app.game.race.mode === "free" && go("Photo mode", () => app.photo()),
        go("Start over", () => app.race(app.course, app.mode)),
        go("Settings", () => app.go("settings", { from: "pause" })),
        go("Back to the beach", () => app.go("title")),
        controls(app));
}

/** The menu among friends, who ride on meanwhile. */
export function room(app) {
    const go = (label, action, kind = "") => h("button.wide" + kind, { type: "button", onclick: () => { app.audio.cue("press"); action(); } }, label), { friends } = app, { me, state } = friends.room;
    return h("section.panel.narrow", { "aria-label": "Menu" }, h("h2", "Menu"),
        go("Keep riding", () => app.resume(), ".hot"),
        (state.phase === "lobby" || friends.home) && go(me?.ready ? "Not ready" : "Ready", () => { friends.ready(); app.resume(); }),
        go("Share link", () => friends.share()),
        go("Settings", () => app.go("settings", { from: "pause" })),
        go("Leave friends", () => app.go("title")));
}

export function calling(app) {
    return h("section.panel.narrow", { "aria-label": "Race Friends" }, h("h2", "Race Friends"), h("p", { role: "status" }, "Paddling out…"), back(app, () => app.go("title")));
}

export function results(app, { results: r, news }) {
    const won = r.place === 1;
    const headline = r.mode === "tour" ? ["", "Maximum wake!", "So close. So zesty.", "On the podium!", "Lovely day for it."][r.place] : r.mode === "stunt" ? points(r.score) + " points" : r.finished ? clock(r.time) : "Out of time";
    const fact = (label, value) => h("div", h("dt", label), h("dd", value));
    const unlocks = [
        news.opened && ["New course", COURSES.find(c => c.id === news.opened).name],
        ...news.feats.map(id => ["Feat", FEATS[id]]),
        news.golden && ["Golden Dekopon", "×" + news.golden]
    ].filter(Boolean);
    return h("section.panel.results", { "aria-label": "Results" },
        h("h2" + (won ? ".won" : ""), headline),
        news.medal && news.medal !== "finish" && h("p.medal-line", h("span.medal." + news.medal), MEDAL[news.medal] + " medal"),
        r.mode === "tour" && h("ol.order", r.order.map((o, i) => h("li" + (o.who === "deke" ? ".me" : ""), h("b", i + 1), h("span", o.name), h("time", clock(o.time))))),
        h("dl.facts",
            r.mode !== "stunt" && r.laps.length > 0 && fact("Best lap", clock(Math.min(...r.laps))),
            r.mode !== "stunt" && fact("Style", points(r.score)),
            fact("Best combo", r.best ? [points(r.best), r.bestChain.length > 0 && h("span.chain", " (" + [...new Set(r.bestChain)].map(t => LABELS[t]).join(", ") + ")")] : "–"),
            r.finale && fact(r.finale.name, r.finale.paid ? "+" + points(r.finale.paid) : "–"),
            r.mode !== "free" && fact("Buoys", r.buoys.clean + "/" + (r.buoys.clean + r.buoys.missed)),
            fact("Longest air", r.longest.toFixed(1) + " s"),
            fact("Splashes", r.wipeouts)),
        news.records.length > 0 && h("p.record", "New best " + news.records.map(x => ({ race: "race", attack: "time", stunt: "score", lap: "lap" })[x]).join(" and ") + "!"),
        unlocks.length > 0 && h("ul.unlocks", unlocks.map(([a, b]) => h("li", h("small", a), b))),
        h("p.earned", "+" + points(news.points) + " Peel Points", h("small", points(app.save.data.points) + " in the jar")),
        h("nav.pair",
            h("button.wide.hot", { type: "button", onclick: () => { app.audio.cue("press"); news.opened ? app.race(news.opened, "tour") : app.race(r.course, r.mode); } }, news.opened ? "Next course" : "Again"),
            h("button.wide", { type: "button", onclick: () => { app.audio.cue("press"); app.go("wardrobe"); } }, "Wardrobe"),
            h("button.wide", { type: "button", onclick: () => { app.audio.cue("back"); app.go("title"); } }, "Beach")));
}

export function settings(app, { from, said }) {
    const { save } = app, s = save.data.settings;
    // Every control here is bound to the save it was drawn from, so a new save means drawing them again.
    const redraw = said => app.go("settings", { from, said });
    const change = (key, value) => { s[key] = value; save.commit(); app.applySettings(); };
    const slider = (label, key) => h("label.row", h("span", label), h("input", { type: "range", min: "0", max: "1", step: "0.05", value: String(s[key]), oninput: e => change(key, Number(e.target.value)), onchange: () => app.audio.cue("buoy", { streak: 1 }) }));
    const choice = (label, key, options, after) => h("label.row", h("span", label), h("select", { onchange: e => { change(key, JSON.parse(e.target.value)); after?.(); } }, options.map(([value, text]) => h("option", { value: JSON.stringify(value), selected: s[key] === value }, text))));
    const mute = h("input", { type: "checkbox", checked: save.muted, onchange: e => { save.muted = e.target.checked; app.applySettings(); } });
    const note = h("p.note", { role: "status" }, said ?? (save.kept && !save.newer ? "" : unsaved(save)));
    let disarm = () => {};
    const keyRow = action => {
        const button = h("button.key", { type: "button" }, app.key(action));
        button.onclick = () => {
            disarm();
            button.textContent = "Press a key…";
            const take = e => {
                // He left the settings instead.
                if (!button.isConnected) return disarm();
                e.preventDefault();
                e.stopPropagation();
                // Those belong to the browser.
                if (/^(Control|Alt|Meta)/.test(e.code)) return;
                disarm();
                if (e.code !== "Escape" || action === "pause") {
                    // A key does one thing: whatever had it keeps its others, or swaps.
                    const mine = s.keys[action] ?? ACTIONS[action].keys;
                    for (const other of Object.keys(ACTIONS)) {
                        const list = s.keys[other] ?? ACTIONS[other].keys;
                        if (other === action || !list.includes(e.code)) continue;
                        const rest = list.filter(code => code !== e.code);
                        s.keys[other] = rest.length ? rest : mine;
                    }
                    s.keys[action] = [e.code];
                    save.commit();
                    app.input.remap(s.keys);
                }
                keys.replaceChildren(...Object.keys(ACTIONS).map(keyRow));
                keys.children[Object.keys(ACTIONS).indexOf(action)].querySelector("button").focus();
            };
            disarm = () => { removeEventListener("keydown", take, true); button.textContent = app.key(action); disarm = () => {}; };
            addEventListener("keydown", take, true);
        };
        return h("div.row", h("span", ACTIONS[action].label), button);
    };
    const keys = h("div.keys", Object.keys(ACTIONS).map(keyRow));
    const file = h("input", { type: "file", accept: "application/json,.json", hidden: true, onchange: async e => {
        const [picked] = e.target.files;
        if (!picked) return;
        const loaded = save.import(await picked.text());
        app.applySettings();
        app.input.remap(save.data.settings.keys);
        redraw(!loaded ? "That file isn’t a Zest Coast save." : save.kept ? "Save loaded." : "Save loaded. " + unsaved(save));
        await app.redress();
    } });
    let sure = false;
    /** Fingers have no keys to choose, only which thumb does what. */
    const thumbs = () => {
        const list = h("div", controls(app));
        return h("details", h("summary", "Controls"), h("label.row", h("span", "Swap thumbs"), h("input", { type: "checkbox", checked: s.swapped, onchange: e => { change("swapped", e.target.checked); app.hud.swap(); list.replaceChildren(controls(app)); } })), list);
    };
    return h("section.panel.settings", { "aria-label": "Settings" }, back(app, () => app.go(from)), h("h2", "Settings"),
        // The room has had his name since he came in.
        h("label.row", h("span", "Name for friends"), h("input", { type: "text", maxlength: NAME, value: save.data.name, disabled: Boolean(app.friends), onchange: e => { e.target.value = save.data.name = cleanName(e.target.value); save.commit(); } })),
        slider("Sound", "sound"), slider("Music", "music"), h("label.row", h("span", "Mute"), mute),
        choice("Graphics", "quality", [["auto", "Auto"], ["high", "High"], ["medium", "Medium"], ["low", "Low"]], () => { delete s.tier; delete s.slow; save.commit(); note.textContent = "Graphics change next time you open the game."; }),
        choice("Motion", "calm", [[null, "Match my device"], [true, "Reduced"], [false, "Full"]]),
        app.input.device === "touch" ? thumbs() : h("details", h("summary", "Controls"), keys, h("button.quiet", { type: "button", onclick: () => { s.keys = {}; save.commit(); app.input.remap({}); keys.replaceChildren(...Object.keys(ACTIONS).map(keyRow)); } }, "Reset controls"), h("p", "Gamepad: triggers to go and stop, left stick to steer, south to hop, west to boost, east to wave.")),
        h("details", { open: Boolean(said) }, h("summary", "Your save"),
            h("div.pair", h("button", { type: "button", onclick: () => {
                const link = h("a", { href: URL.createObjectURL(new Blob([save.export()], { type: "application/json" })), download: "zest-coast-save.json" });
                link.click();
                setTimeout(() => URL.revokeObjectURL(link.href), 1000);
            } }, "Export"), h("button", { type: "button", onclick: () => file.click() }, "Import"), file,
            h("button.danger", { type: "button", onclick: async e => {
                if (!sure) { sure = true; e.target.textContent = "Really erase?"; return; }
                save.erase();
                app.applySettings();
                app.input.remap({});
                redraw(save.kept ? "Fresh sandbox." : "Fresh sandbox. " + unsaved(save));
                await app.redress();
            } }, "Erase"))),
        from === "title" && h("button.quiet", { type: "button", onclick: () => { app.audio.cue("press"); app.go("opening"); } }, "Watch the story again"),
        // Nothing is sent anywhere: whoever it is for gets it from him.
        h("button.quiet", { type: "button", onclick: async () => { try { await navigator.clipboard.writeText(app.game.report()); note.textContent = "Copied. Paste it to whoever is fixing the game."; } catch { note.textContent = "Couldn’t copy that."; } } }, "Copy ride report"),
        note,
        // Not in the middle of a race, which a link would end.
        from === "title" && h("p.made", "Built with ", h("a", { href: "/" }, "Dekopon"), ". Play other games ", h("a", { href: "/games/", "aria-label": "Play other games" }, "here"), "."));
}

export const lockText = ({ kind, value, price }) => kind === "points" ? points(price) : kind === "finish" ? "Finish " + COURSES.find(c => c.id === value)?.name : FEATS[value];
export { SLOTS, card };
