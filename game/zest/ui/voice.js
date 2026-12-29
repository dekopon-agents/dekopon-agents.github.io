// Voice chat with friends, as the player sees it.
import { SEATS, h } from "./dom.js";

const WHY = {
    denied: "Your browser blocked the microphone. Allow it for this page, then try again.", no_mic: "There’s no microphone to use.", full: "Four friends are talking already, and that’s the most.",
    unreachable: "Voice isn’t working just now. You can still race.", elsewhere: "Voice is on in another tab."
};
export const whyNot = why => WHY[why] ?? "Voice dropped out. You can still race.";

export function speaking(app) {
    const { friends } = app, { voice, room } = friends, { settings } = app.save.data;
    const button = (id, label, action, kind = "") => h("button.wide" + kind, { type: "button", "data-id": id, onclick: () => { app.audio.cue("press"); action(); } }, label);
    const change = (key, value) => { settings[key] = value; app.save.commit(); app.applySettings(); };
    const frame = (...parts) => h("section.panel.narrow.voice", { "aria-label": "Voice chat" }, h("button.back", { type: "button", onclick: () => { app.audio.cue("back"); app.resume(); } }, "Back"), h("h2", "Voice chat"), parts);
    if (!voice.on) return frame(voice.why && h("p.crew-lost", { role: "status" }, whyNot(voice.why)),
        h("p", "Talk to friends in this room who turn it on too. The closer they ride, the louder they are."),
        h("p.note", "Your browsers connect to each other directly, so those friends could find out your internet address."),
        button("start", "Turn on voice", () => void voice.start(), ".hot"));
    const off = button("stop", "Turn off voice", () => voice.stop());
    if (voice.state === "asking" || voice.state === "joining") return frame(h("p", { role: "status" }, voice.state === "asking" ? "Your browser is asking for the microphone." : "Connecting…"), off);
    const others = room.state?.players.filter(p => p.seat !== room.seat && voice.seats.includes(p.seat)) ?? [];
    return frame(voice.state === "lost" && h("p.crew-lost", { role: "status" }, "Lost the server. Trying again…"),
        button("mute", voice.muted ? "Unmute me" : "Mute me", () => voice.mute(!voice.muted), voice.muted ? ".on" : ".hot"),
        h("label.row", h("span", "Push to talk", app.input.device !== "touch" && [" (", app.key("talk", 1), ")"]), h("input", { type: "checkbox", "data-id": "push", checked: voice.push, onchange: e => change("push", e.target.checked) })),
        h("label.row", h("span", "Voices"), h("input", { type: "range", "data-id": "level", min: "0", max: "1", step: "0.05", value: String(settings.voice), oninput: e => change("voice", Number(e.target.value)) })),
        others.length ? h("ul.voice-list", others.map(({ seat, name }) => { const quiet = voice.quiet.has(seat); return h("li", h("i.seat", { style: { "--seat": SEATS[seat] } }), h("span", name),
            h("button.quiet", { type: "button", "data-id": "seat" + seat, "aria-label": (quiet ? "Unmute " : "Mute ") + name, onclick: () => voice.silence(seat, !quiet) }, quiet ? "Unmute" : "Mute")); })) : h("p", "Nobody else has voice on yet."),
        off);
}
