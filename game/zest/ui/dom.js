/** h("button.big", { onclick }, "Go", child) builds an element. */
export function h(tag, ...rest) {
    const [name, ...classes] = tag.split(".");
    const element = document.createElement(name || "div");
    if (classes.length) element.className = classes.join(" ");
    for (const item of rest.flat(Infinity)) {
        if (item === null || item === undefined || item === false) continue;
        if (item instanceof Node) element.append(item);
        else if (typeof item === "object") for (const [key, value] of Object.entries(item)) {
            if (value === undefined || value === null) continue;
            if (key.startsWith("on")) element.addEventListener(key.slice(2), value);
            else if (key === "style" && typeof value === "object") for (const [k, v] of Object.entries(value)) element.style.setProperty(k, v);
            else if (key in element && typeof value !== "string") element[key] = value;
            else element.setAttribute(key, value);
        }
        else element.append(String(item));
    }
    return element;
}

export const svg = markup => {
    const holder = document.createElement("template");
    holder.innerHTML = markup.trim();
    return holder.content.firstChild;
};

const ICONS = {
    race: '<path d="M5 21V3m0 1h14l-3 4.5 3 4.5H5"/><path d="M9.5 4v9M14 4v9M5 8.5h11" stroke-width="1.5"/>',
    friends: '<circle cx="8.5" cy="8" r="3.5"/><path d="M2 20c0-4 3-6.5 6.5-6.5S15 16 15 20"/><path d="M15.5 4.8a3.5 3.5 0 0 1 0 6.4M18 14c2.5.8 4 3 4 6"/>',
    attack: '<circle cx="12" cy="14" r="7.5"/><path d="M12 14V9.5M9.5 2.5h5M12 2.5v4M18 6.5l1.5 1.5"/>',
    stunt: '<path d="M20 12a8 8 0 1 1-3-6.2"/><path d="M17.5 1.5v4.8h-4.8"/><path d="m12 8.5 1.100 2.300 2.5.3-1.8 1.700.4 2.5-2.2-1.2-2.2 1.2.4-2.5-1.8-1.700 2.5-.3Z" fill="currentColor" stroke-width="1"/>',
    free: '<path d="M2 9c2.5 0 2.5-2.5 5-2.5S9.5 9 12 9s2.5-2.5 5-2.5S19.5 9 22 9M2 17c2.5 0 2.5-2.5 5-2.5S9.5 17 12 17s2.5-2.5 5-2.5 2.5 2.5 5 2.5"/>',
    wardrobe: '<path d="M10 6.5a2 2 0 1 1 3 1.7c-.7.4-1 .8-1 1.6V11L3.5 16.5c-1.5 1-.9 3 .9 3h15.2c1.8 0 2.4-2 .9-3L12 11"/>',
    settings: '<path d="M4 7h9M18 7h2M4 17h2M11 17h9"/><circle cx="15.5" cy="7" r="2.5"/><circle cx="8.5" cy="17" r="2.5"/>'
};
/** A line drawing that takes the colour of the words beside it. */
export const icon = name => svg('<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">' + ICONS[name] + "</svg>");

export const tenths = seconds => Math.floor(Math.max(0, seconds) * 10 + 1e-6);
export const clock = seconds => {
    if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) return "–:––.–";
    const n = tenths(seconds);
    return Math.floor(n / 600) + ":" + String(Math.floor(n / 10) % 60).padStart(2, "0") + "." + n % 10;
};

export const ORDINAL = ["", "1st", "2nd", "3rd", "4th", "5th", "6th", "7th", "8th"];
export const PLACE = ["", "First", "Second", "Third", "Fourth", "Fifth", "Sixth", "Seventh", "Eighth"];
const COLORS = { deke: "#ff9229", pip: "#ffc928", berry: "#e8335a", limey: "#7fbf2a", roma: "#f0331d", aubie: "#a65ee0", bell: "#36c23a", gourdon: "#ff7a1c" };
/** One for each friend, by seat. */
export const SEATS = ["#ff9229", "#ffd62e", "#ff5470", "#9be04a", "#b69aff", "#5fd3ff", "#ff9be6", "#ffffff"];
export const colorOf = racer => SEATS[racer.seat] ?? COLORS[racer.who];
// Made once: a phone takes a tenth of a second over it, which would be the first frame on the water.
const grouped = new Intl.NumberFormat("en-US");
export const points = n => grouped.format(Math.round(n));
export const card = id => "/assets/zest/cards/" + id + ".webp";
