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

export const ORDINAL = ["", "1st", "2nd", "3rd", "4th"];
export const points = n => Math.round(n).toLocaleString("en-US");
export const card = id => "/assets/zest/cards/" + id + ".webp";
