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
