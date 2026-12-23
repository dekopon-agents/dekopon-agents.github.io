/** The longest name that is shown. */
export const NAME = 16;

/** A name to show: no line breaks, nothing invisible or that turns the text round, and no longer than fits. */
export const cleanName = name => [...String(name ?? "").normalize("NFC").replace(/\s+/g, " ").replace(/[^\p{L}\p{M}\p{N}\p{P}\p{S} ]/gu, "").trim()].slice(0, NAME).join("").trim();
