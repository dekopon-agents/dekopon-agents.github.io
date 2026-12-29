import { h } from "./dom.js";

// x and y are where a bubble's tail ends, in percent of the picture; back is how much of the bubble lies left of its tail.
// Someone unseen speaks from past the left edge. A wide screen sees the picture's middle band and an upright phone its middle column, so each has its own places.
const PANELS = [
    {
        shape: 1.5, caption: "Friday, 5:59 p.m. He hustled with agents all week.",
        alt: "Deke, a dekopon with a leaf on top, closes his laptop beside a tall stack of binders.",
        lines: [
            { who: "Boss", say: "Deke! One more\nream before you go!", unseen: true, at: [0, 33, 0], tall: [0, 20, 0] },
            { who: "Deke", say: "…Of paper?", at: [60, 32, 15], tall: [58, 32, 35] }
        ]
    },
    {
        caption: "Saturday. Beach customs.",
        alt: "At a crate on the beach, a lemon inspects Deke. He has sunglasses, a floral shirt and a surfboard on his back.",
        lines: [
            { who: "Lemon", say: "Any fruit to declare?", at: [26, 43, 30], tall: [26, 40, 20] },
            { who: "Deke", say: "Just me.", at: [73, 45, 40], tall: [72, 44, 50] }
        ]
    },
    {
        alt: "Closer. The lemon looks at the bump on top of Deke’s head.",
        lines: [
            { who: "Lemon", say: "One orange, no seeds.", at: [10, 33, 20], tall: [21, 20, 10] },
            { who: "Deke", say: "One dekopon.", at: [68, 39, 25], tall: [66, 32, 45] },
            { who: "Lemon", say: "And the bump?", at: [12, 49, 20], tall: [21, 48, 10] },
            { who: "Deke", say: "Carry-on.", at: [73, 58, 12], tall: [72, 58, 55] }
        ]
    },
    {
        caption: "Time to cut loose with his fruit friends.",
        alt: "Pip the pineapple in sunglasses, Berry the scowling strawberry and Limey the lime in a life vest, knee-deep in the sea.",
        lines: [
            { who: "Pip", say: "I’m not a pine.\nOr an apple.", named: true, at: [25, 41, 50], tall: [25, 23, 30] },
            { who: "Berry", say: "Botanically,\nI’m not a berry.\nDrop it.", named: true, at: [49, 45.5, 50], tall: [48, 40.5, 50] },
            { who: "Limey", say: "Limes sink!", named: true, at: [73, 44.5, 50], tall: [73, 45, 60] }
        ]
    },
    {
        alt: "Deke and Berry sit on their watercraft in the shallows. Deke grins with both hands on the grips. Berry doesn’t.",
        lines: [
            { who: "Deke", say: "Nothing beats\na good squeeze.", at: [42, 33, 70], tall: [42, 26, 45] },
            { who: "Berry", say: "He means\nthe throttle.", at: [69, 38, 30], tall: [69, 38, 40] }
        ]
    },
    {
        alt: "All four race flat out toward you. Deke leads, laughing. Limey is in the air.",
        lines: [
            { who: "Pip", say: "Remember,\nwe’re all friends.", at: [20, 41, 60], tall: [22, 22, 12] },
            { who: "Deke", say: "Friends don’t\nlet friends win.", at: [59, 42, 30], tall: [60, 40, 45] }
        ]
    }
];
const FIRST = 0.35, BEAT = 1.1;
const url = i => "/assets/zest/art/story-" + (i + 1) + ".webp";

export function first() {
    const picture = new Image();
    picture.src = url(0);
    return picture.decode().catch(() => { /* the panel offers it again */ });
}

/** How Deke got here. Nothing moves on until the reader does. */
export function opening(app, done) {
    let at = -1, ready = 0, held = true;
    const place = (name, [x, y, back]) => ({ ["--" + name + "x"]: x + "%", ["--" + name + "y"]: y + "%", ["--" + name + "back"]: back + "%" });
    const stage = h("div.story-frame", { id: "story-frame", "aria-live": "polite" }), count = h("span.story-count", { "aria-hidden": "true" });
    const next = h("button.wide.hot", { type: "button", "aria-describedby": "story-frame", onclick: () => turn() });
    const root = h("section.opening", { "aria-label": "The story so far", onclick: e => { if (!e.target.closest("button")) turn(); } }, stage,
        h("div.story-bar", count, next, h("button.wide.quiet", { type: "button", onclick: () => leave() }, "Skip")));
    const skip = root.querySelector(".quiet");

    function show() {
        const { alt, caption, lines, shape = 1 } = PANELS[at], last = at === PANELS.length - 1;
        const bubbles = lines.map(({ who, say, named, unseen, at: wide, tall }, i) => h("p.bubble" + (unseen ? ".off" : ""), { style: { ...place("", wide), ...place("tall-", tall), "--wait": FIRST + i * BEAT + "s" } }, h(named ? "b" : "b.unseen", who + (named ? "" : ": ")), " ", say));
        stage.classList.remove("all");
        const src = url(at), picture = h("img", { src, alt, onerror: () => { picture.style.opacity = 0; stage.append(again); }, onload: () => { picture.style.opacity = ""; } });
        const again = h("button.wide.again", { type: "button", onclick: () => { again.remove(); picture.src = src; } }, "Retry picture");
        stage.replaceChildren(caption ? h("p.caption", caption) : "", h("div.sheet", { style: { "--shape": shape } }, picture, bubbles));
        count.textContent = at + 1 + "/" + PANELS.length;
        next.textContent = last ? "Let’s race" : "Next";
        skip.hidden = last;
        ready = app.view.calm ? 0 : performance.now() + (FIRST + (lines.length - 1) * BEAT) * 1000;
        if (!last) new Image().src = url(at + 1);
    }

    /** An early press brings in the rest of the conversation. The one after moves on. */
    function turn() {
        if (performance.now() < ready) { ready = 0; stage.classList.add("all"); return; }
        app.audio.cue("press");
        if (++at < PANELS.length) show(); else leave();
    }

    function hush() {
        removeEventListener("keydown", key);
        clearInterval(pads);
    }

    function leave() {
        hush();
        root.remove();
        done();
    }

    function key(e) {
        if (e.metaKey || e.ctrlKey || e.altKey || /^(Tab|Shift|F\d)/.test(e.key)) return;
        if (e.repeat) { e.preventDefault(); return; }
        if (e.key === "Escape") { e.preventDefault(); leave(); return; }
        // A focused button hears these by itself.
        if ((e.key === "Enter" || e.key === " ") && e.target.closest?.("button")) return;
        e.preventDefault();
        turn();
    }

    /** East and Menu skip, anything else turns the page. */
    const pads = setInterval(() => {
        if (!root.isConnected) { hush(); return; }
        const down = [...navigator.getGamepads?.() ?? []].flatMap(pad => pad?.connected ? pad.buttons.flatMap((b, i) => b.pressed ? [i] : []) : []);
        const fresh = down.length > 0 && !held;
        held = down.length > 0;
        if (fresh) { if (down.includes(1) || down.includes(9)) leave(); else turn(); }
    }, 50);

    addEventListener("keydown", key);
    at = 0;
    show();
    return root;
}
