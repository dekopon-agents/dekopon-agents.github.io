// The tunes, who plays them on each course, and what else can be heard there. No sound is made here: audio.js has the instruments.

/** One sixteenth of a bar as each band plays it. n: step in the bar, bar, chord, the tune's note or undefined, how long a step is, when it falls and where it goes. */
const BANDS = {
    /** Surf guitar over a bouncing bass. */
    surf(a, { step, chord, note, length, delay, to }) {
        if (step % 4 === 0) a.tone(chord[0] - 24 + (step % 8 ? 7 : 0), length * 3.2, { type: "triangle", gain: 0.75, delay, to });
        if (step % 8 === 6) a.tone(chord[0] - 12, length * 1.5, { type: "triangle", gain: 0.45, delay, to });
        if (step % 4 === 2) for (const n of chord) a.tone(n, length * 1.3, { type: "sawtooth", gain: 0.055, delay, to });
        if (note !== undefined) {
            a.tone(note, length * 2.6, { type: "square", gain: 0.10, delay, to });
            a.tone(note + 0.08, length * 3.4, { type: "triangle", gain: 0.20, delay: delay + length * 0.02, to });
            a.tone(note, length * 2, { type: "triangle", gain: 0.05, delay: delay + length * 3, to });
        }
        drums(a, step, delay, to);
    },
    /** A fairground organ on the end of the pier: pipes in octaves, oom-pah underneath and a glockenspiel on top. */
    organ(a, { step, bar, chord, note, length, delay, to }) {
        const pipe = (n, long, gain) => { for (const [up, much] of [[0, 1], [12, 0.6], [19, 0.28], [24, 0.22]]) a.tone(n + up + (up ? 0 : 0.05), long, { type: up ? "sine" : "triangle", gain: gain * much, delay, to, held: true }); };
        if (step % 8 === 0) { a.tone(chord[step ? 2 : 0] - 24, length * 2.6, { type: "square", gain: 0.13, delay, to }); a.tone(chord[step ? 2 : 0] - 24, length * 3, { type: "triangle", gain: 0.6, delay, to }); }
        if (step % 4 === 2) for (const n of chord) pipe(n, length * 1.2, 0.055);
        if (note !== undefined) { pipe(note, length * 1.9, 0.20); if (bar % 2) a.tone(note + 24, length * 5, { type: "sine", gain: 0.09, delay, to }); }
        if (step % 8 === 0) a.tone(36, 0.14, { type: "sine", gain: 0.8, slide: -10, delay, to });
        if (step % 8 === 4) for (const at of [0, length * 0.5, length]) a.hiss(0.06, { from: 2600, to: 1900, gain: 0.20, delay: delay + at, out: to });
        if (step === 12 && bar % 4 === 3) a.hiss(0.7, { from: 6400, to: 5200, gain: 0.22, delay, q: 1.2, out: to });
    },
    /** A music box in the snow, with sleigh bells and one low string. */
    box(a, { step, bar, chord, note, length, delay, to }) {
        const chime = (n, gain) => { a.tone(n + 12, length * 9, { type: "sine", gain, delay, to }); a.tone(n + 31, length * 3, { type: "sine", gain: gain * 0.22, delay, to }); };
        if (step === 0) for (const n of [chord[0] - 24, chord[2] - 24]) a.tone(n, length * 15, { type: "triangle", gain: 0.24, delay, to, held: true });
        if (step % 4 === 2) chime(chord[(step >> 2) % 3], 0.10);
        if (note !== undefined) chime(note, 0.26);
        if (step % 4 === 0) for (const at of [0, 0.03]) a.hiss(0.08, { from: 8200, to: 7600, gain: step % 8 ? 0.10 : 0.17, delay: delay + at, q: 3, out: to });
        if (step === 8 && bar % 2) a.tone(41, 0.2, { type: "sine", gain: 0.4, slide: -5, delay, to });
    },
    /** Toys: a xylophone, a squeezebox and somebody hitting a bucket. */
    toys(a, { step, bar, chord, note, length, delay, to }) {
        const wood = (n, gain) => { a.tone(n, length * 1.3, { type: "sine", gain, delay, to }); a.tone(n + 24.2, length * 0.5, { type: "triangle", gain: gain * 0.5, delay, to }); };
        if (step % 8 === 0) a.tone(chord[step ? 2 : 0] - 24, length * 2, { type: "triangle", gain: 0.7, delay, to });
        if (step % 4 === 2) for (const n of chord) a.tone(n + 12, length * 0.9, { type: "square", gain: 0.022, delay, to });
        if (step % 8 === 3 || step % 8 === 6) wood(chord[(step + bar) % 3] + 12, 0.13);
        if (note !== undefined) { wood(note, 0.40); wood(note + 12, 0.12); }
        if (step % 8 === 0) a.tone(43, 0.10, { type: "sine", gain: 0.7, slide: -9, delay, to });
        if (step % 8 === 4 || step === 15) a.tone(76, 0.05, { type: "square", gain: 0.10, slide: -8, delay, to });
        if (step % 4 === 2) a.hiss(0.05, { from: 5200, to: 6400, gain: 0.12, delay, q: 1.2, out: to });
    },
    /** The last light: a pumping synthesiser, wide chords and drums the size of the swell. */
    neon(a, { step, bar, chord, note, length, delay, to }) {
        a.tone(chord[0] - 24 + (step % 4 === 3 ? 12 : 0), length * 0.9, { type: "sawtooth", gain: step % 4 ? 0.20 : 0.10, delay, to });
        if (step === 0) for (const n of chord) for (const off of [-0.07, 0.07]) a.tone(n + off, length * 15.5, { type: "sawtooth", gain: 0.030, delay, to, held: true });
        if (step % 2 === 0) a.tone(chord[[0, 2, 1, 2][step / 2 % 4]] + 12, length * 1.4, { type: "square", gain: 0.030, delay, to });
        if (note !== undefined) {
            a.tone(note, length * 3, { type: "sawtooth", gain: 0.085, delay, to });
            a.tone(note + 0.1, length * 3.6, { type: "square", gain: 0.055, delay, to });
            a.tone(note + 12, length * 2.4, { type: "triangle", gain: 0.07, delay: delay + length * 3, to });
        }
        if (step % 4 === 0) a.tone(35, 0.16, { type: "sine", gain: 1.0, slide: -14, delay, to });
        if (step % 8 === 4) { a.hiss(0.22, { from: 1900, to: 1200, gain: 0.50, delay, q: 0.6, out: to }); a.tone(50, 0.12, { type: "triangle", gain: 0.3, slide: -9, delay, to }); }
        if (step % 4 === 2) a.hiss(0.05, { from: 7600, to: 6600, gain: 0.18, delay, q: 1.5, out: to });
        if (bar % 4 === 3 && step > 11) a.tone(57 - (step - 12) * 4, 0.24, { type: "sine", gain: 0.7, slide: -8, delay, to });
    },
    /** Plucked strings that ring off the cliffs, a low flute and one deep drum. */
    strings(a, { step, bar, chord, note, length, delay, to }) {
        const pluck = (n, gain, at = 0) => { a.tone(n, length * 5, { type: "triangle", gain, delay: delay + at, to }); a.tone(n + 12.04, length * 1.6, { type: "sawtooth", gain: gain * 0.14, delay: delay + at, to }); };
        if (step === 0) for (const n of [chord[0] - 24, chord[0] - 12]) a.tone(n, length * 15, { type: "triangle", gain: 0.22, delay, to, held: true });
        if (step % 2 === 0) pluck(chord[[0, 1, 2, 1][step / 2 % 4]] - (step % 8 ? 0 : 12), step % 8 ? 0.09 : 0.16);
        if (note !== undefined) {
            pluck(note, 0.30);
            // The far wall answers.
            pluck(note, 0.07, length * 3);
            if (bar % 4 > 1) a.tone(note, length * 3.4, { type: "sine", gain: 0.12, delay, to, held: true });
        }
        if (step % 8 === 0) a.tone(step ? 40 : 33, 0.22, { type: "sine", gain: step ? 0.45 : 0.95, slide: -9, delay, to });
        if (step === 6 || step === 14) a.tone(45, 0.10, { type: "sine", gain: 0.30, slide: -6, delay, to });
        if (step % 4 === 2) a.hiss(0.04, { from: 4200, to: 3600, gain: 0.11, delay, q: 2, out: to });
    }
};

function drums(a, step, delay, to) {
    if (step % 8 === 0) a.tone(34, 0.12, { type: "sine", gain: 0.9, slide: -12, delay, to });
    if (step % 8 === 4) a.hiss(0.10, { from: 2200, to: 1300, gain: 0.34, delay, out: to });
    if (step % 2 === 0) a.hiss(0.03, { from: 7000, to: 6000, gain: step % 4 === 2 ? 0.16 : 0.08, delay, q: 1.5, out: to });
}

/** What a course sounds like between the notes: something every so many seconds. */
const PLACES = {
    "sunny-side-up": { every: [2.5, 7], make(a, r) {
        // Gulls, and now and then the crowd on the front.
        if (r() < 0.75) { const high = 86 + r() * 5; for (let i = 0, n = 2 + r() * 4; i < n; i++) a.tone(high - i * 0.6, 0.20, { type: "sawtooth", gain: 0.022, slide: -7, delay: i * 0.24 }); }
        else for (let i = 0; i < 3; i++) a.hiss(1.6, { from: 620 + i * 240, to: 760 + i * 180, gain: 0.05, delay: i * 0.1, q: 3 });
    } },
    "cedar-cove": { every: [5, 11], make(a, r) {
        // Wind in the trees, and an owl that has seen better summers.
        if (r() < 0.6) a.hiss(4.5, { from: 260 + r() * 160, to: 620, gain: 0.13, q: 5 });
        else for (const [at, long] of [[0, 0.22], [0.42, 0.16], [0.62, 0.55]]) a.tone(62, long, { type: "sine", gain: 0.11, slide: -2, delay: at });
    } },
    "sandbox-shoals": { every: [1.6, 4.2], make(a, r) {
        // The sprinkler goes round. Somewhere a sparrow has opinions.
        if (r() < 0.55) for (let i = 0; i < 7; i++) a.hiss(0.07, { from: 5600, to: 4200, gain: 0.07 * Math.sin((i + 1) / 8 * Math.PI), delay: i * 0.13, q: 1.4 });
        else for (let i = 0, n = 2 + r() * 4; i < n; i++) a.tone(98 + r() * 5, 0.06, { type: "sine", gain: 0.05, slide: r() * 8 - 3, delay: i * 0.10 });
    } },
    "sunset-zest": { every: [3.5, 6.5], make(a, r) {
        // Very large water, breathing.
        a.hiss(3.4, { from: 90, to: 260 + r() * 120, gain: 0.34, q: 0.8 });
        if (r() < 0.4) for (const at of [0, 0.5]) a.tone(43, 0.5, { type: "sine", gain: 0.10, slide: -3, delay: 1 + at });
    } },
    "yangzest": { every: [3.5, 8], make(a, r) {
        // Water dripping in the gorge, or a bird high on the wall and its echo.
        if (r() < 0.5) for (let i = 0, n = 2 + r() * 3; i < n; i++) a.tone(84 + r() * 7, 0.09, { type: "sine", gain: 0.06, slide: 5, delay: i * (0.2 + r() * 0.2) });
        else for (const [at, gain] of [[0, 0.05], [0.7, 0.02], [1.3, 0.008]]) for (let i = 0; i < 3; i++) a.tone(93 - i * 2, 0.15, { type: "sine", gain, slide: 3, delay: at + i * 0.17 });
    } }
};

const _ = null;
export const SONGS = {
    title: { band: "surf", pace: 104, key: 72, chords: [[60, 64, 67], [57, 60, 64], [65, 69, 72], [55, 59, 62]],
        lead: [0, _, _, 4, _, _, 7, _, 9, _, 7, _, 4, _, _, _, 0, _, _, 4, _, _, 9, _, 7, _, _, _, _, _, _, _, 5, _, _, 9, _, _, 12, _, 11, _, 9, _, 7, _, _, _, 5, _, 4, _, 2, _, 4, _, 2, _, _, _, _, _, _, _] },
    "sunny-side-up": { band: "organ", pace: 138, key: 72, chords: [[60, 64, 67], [60, 64, 67], [65, 69, 72], [55, 59, 62]],
        lead: [7, _, 7, 9, _, 7, _, 4, _, _, 0, _, 4, _, 7, _, 12, _, _, 11, _, 9, _, 7, _, _, _, _, 4, _, 7, _, 9, _, 9, 12, _, 9, _, 5, _, _, 5, _, 9, _, 12, _, 11, _, _, 9, _, 7, _, 2, _, _, 5, _, 4, _, 2, _] },
    "cedar-cove": { band: "box", pace: 104, key: 74, chords: [[62, 66, 69], [59, 62, 66], [67, 71, 74], [57, 61, 64]],
        lead: [0, _, 4, _, 7, _, _, 9, _, 7, _, 4, _, _, _, _, -3, _, 0, _, 4, _, _, 7, _, 4, _, 0, _, _, _, _, 5, _, 9, _, 12, _, _, 9, _, 5, _, 9, _, _, _, _, 7, _, _, 6, _, _, 4, _, 2, _, _, _, -1, _, 2, _] },
    "sandbox-shoals": { band: "toys", pace: 126, key: 77, chords: [[65, 69, 72], [70, 74, 77], [65, 69, 72], [60, 64, 67]],
        lead: [0, _, _, 0, 4, _, 7, _, _, 4, _, _, 0, _, _, _, 5, _, _, 5, 9, _, 12, _, _, 9, _, _, 5, _, _, _, 7, _, 4, _, 0, _, 4, _, 7, _, 9, _, 7, _, _, _, 2, _, _, 4, _, _, 2, _, -1, _, _, _, _, _, _, _] },
    "sunset-zest": { band: "neon", pace: 128, key: 69, chords: [[57, 60, 64], [53, 57, 60], [60, 64, 67], [55, 59, 62]],
        lead: [0, _, 3, _, 7, _, 3, _, 10, _, 7, _, 3, _, 0, _, -4, _, 0, _, 3, _, 8, _, 7, _, _, 3, _, _, 0, _, 3, _, 7, _, 12, _, 10, _, 7, _, _, 10, _, _, 12, _, 10, _, _, 7, _, _, 2, _, 5, _, 3, _, 2, _, -2, _] },
    "yangzest": { band: "strings", pace: 116, key: 67, chords: [[55, 59, 62], [52, 55, 59], [60, 64, 67], [50, 57, 62]],
        lead: [0, _, _, 2, 4, _, 7, _, 9, _, _, 7, _, _, 4, _, 9, _, _, 7, 4, _, 2, _, 4, _, _, _, _, _, _, _, 5, _, _, 9, 12, _, 9, _, 14, _, 12, _, 9, _, 7, _, 9, _, 7, _, 4, _, 2, _, 0, _, _, 2, _, _, _, _] },
    party: { band: "surf", pace: 132, key: 72, chords: [[60, 64, 67], [65, 69, 72], [60, 64, 67], [67, 71, 74]],
        lead: [12, _, _, 7, _, _, 4, _, 7, _, _, _, 12, _, _, _, 14, _, _, 9, _, _, 5, _, 9, _, _, _, 14, _, _, _, 16, _, 14, _, 12, _, 7, _, 9, _, 7, _, 4, _, _, _, 7, _, 9, _, 11, _, 12, _, 14, _, _, _, 7, _, _, _] }
};

/** Plays one step of a tune. where: the course whose band is on, if it has one. */
export function strike(audio, song, where, step) {
    const { bar } = step, lead = song.lead[(bar % 4) * 16 + step.step];
    BANDS[(song === SONGS.party && SONGS[where] || song).band](audio, { ...step, chord: song.chords[bar % song.chords.length], note: lead === undefined || lead === null ? undefined : song.key + lead });
}

export const placeOf = name => PLACES[name];
