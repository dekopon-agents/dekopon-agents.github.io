// What the host may turn on for everybody. The server passes it on unread in the setup's `more`, as JSON of at most 256 bytes.
const USUAL = { night: false, botanical: false, items: true, glassy: false, big: false };

/** Every option, whatever was sent: what is missing or makes no sense is as usual, and what this page doesn't know is left out. */
export function readOptions(more) {
    let told = null;
    try { told = JSON.parse(more); } catch { /* as usual, then */ }
    return Object.fromEntries(Object.entries(USUAL).map(([key, usual]) => [key, Object.hasOwn(told ?? {}, key) && typeof told[key] === "boolean" ? told[key] : usual]));
}

/** Only what is not as usual, always in the same order: to the server any other text is something new to load. */
export function writeOptions(options) {
    const changed = Object.entries(USUAL).filter(([key, usual]) => typeof options[key] === "boolean" && options[key] !== usual).map(([key]) => [key, options[key]]);
    return changed.length ? JSON.stringify(Object.fromEntries(changed)) : "";
}
