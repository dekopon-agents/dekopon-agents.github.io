// Every sound is made here from oscillators and noise; nothing is downloaded.
const hz = midi => 440 * 2 ** ((midi - 69) / 12);
/** A finished sound leaves the graph, so it can be collected. */
const drop = (...nodes) => { for (const node of nodes) node.disconnect(); };

export class Audio {
    constructor() {
        this.level = { sound: 0.8, music: 0.6 };
        this.muted = false;
        this.context = null;
        this.beat = 0;
        this.next = 0;
        this.tune = null;
        /** How badly the motor is choking on a landing, and when it last caught again. */
        this.choked = 0;
        this.caught = -9;
    }

    /** Browsers only allow sound after a tap or key press. */
    wake() {
        if (!this.context) {
            const Context = window.AudioContext ?? window.webkitAudioContext;
            if (!Context) return;
            const context = this.context = new Context();
            this.master = context.createDynamicsCompressor();
            this.master.connect(context.destination);
            this.fx = context.createGain();
            this.band = context.createGain();
            this.fx.connect(this.master);
            this.band.connect(this.master);
            const noise = this.noise = context.createBuffer(1, context.sampleRate * 2, context.sampleRate);
            const data = noise.getChannelData(0);
            let brown = 0;
            for (let i = 0; i < data.length; i++) { brown = brown * 0.86 + (Math.random() * 2 - 1) * 0.32; data[i] = brown; }
            this.apply();
        }
        if (this.context.state !== "running") this.context.resume?.().catch(() => {});
    }

    set({ sound = this.level.sound, music = this.level.music, muted = this.muted }) {
        this.level = { sound, music };
        this.muted = muted;
        this.apply();
    }

    apply() {
        if (!this.context) return;
        const now = this.context.currentTime, on = this.muted || this.paused ? 0 : 1;
        this.fx.gain.setTargetAtTime(on * this.level.sound * 0.9, now, 0.04);
        this.band.gain.setTargetAtTime((this.muted ? 0 : this.paused ? 0.35 : 1) * this.level.music * 0.5, now, 0.08);
        if (!this.heard) this.halt();
    }

    /** Whether the motor and effects can be heard at all. */
    get heard() { return !this.muted && !this.paused && this.level.sound > 0; }

    pause(on) {
        this.paused = on;
        this.apply();
    }

    /** Hidden tab: stop completely. */
    sleep(on) {
        if (on) this.context?.suspend?.().catch(() => {}); else this.context?.resume?.().catch(() => {});
    }

    motor() {
        const { context } = this;
        const out = context.createGain(), low = context.createBiquadFilter();
        out.gain.value = 0;
        low.type = "lowpass";
        low.frequency.value = 500;
        low.connect(out).connect(this.fx);
        const voices = [["sawtooth", 1, 0.30], ["square", 0.5, 0.26], ["triangle", 2.01, 0.12]].map(([type, ratio, gain]) => {
            const osc = context.createOscillator(), amp = context.createGain();
            osc.type = type;
            amp.gain.value = gain;
            osc.connect(amp).connect(low);
            osc.start();
            return { osc, amp, ratio };
        });
        const wash = context.createBufferSource(), band = context.createBiquadFilter(), amount = context.createGain();
        wash.buffer = this.noise;
        wash.loop = true;
        band.type = "bandpass";
        band.frequency.value = 900;
        band.Q.value = 0.5;
        amount.gain.value = 0;
        wash.connect(band).connect(amount).connect(this.fx);
        wash.start();
        this.engine = { out, low, voices, wash, band, amount };
    }

    /** Fade the motor out, stop it and let its nodes go. */
    halt() {
        // The next race has a clock of its own.
        this.choked = 0;
        this.caught = -9;
        if (!this.engine) return;
        const { out, low, voices, wash, band, amount } = this.engine, now = this.context.currentTime;
        this.engine = null;
        for (const gain of [out.gain, amount.gain]) gain.setTargetAtTime(0, now, 0.03);
        for (const { osc, amp } of voices) {
            osc.onended = () => drop(osc, amp);
            osc.stop(now + 0.15);
        }
        wash.onended = () => drop(wash, band, amount, low, out);
        wash.stop(now + 0.15);
    }

    /** Called every frame with the player's craft, or null for silence. */
    ride(c, t, tow = 0) {
        if (!c) return this.halt();
        if (!this.context || !this.heard) return;
        if (!this.engine) this.motor();
        const { out, low, voices, band, amount } = this.engine, now = this.context.currentTime;
        const speed = Math.hypot(c.vx, c.vz);
        // Under water it chokes, muffled and missing beats; coming up it catches with a roar.
        const choke = c.down > 0 ? 0 : Math.min(1, Math.max(0, (c.deep ?? 0) - 0.06) * 2.4), clear = (from, to) => from + (to - from) * choke;
        if (choke > this.choked) this.choked = choke;
        else if (this.choked && choke < this.choked * 0.4) {
            if (this.choked > 0.35) { this.caught = t; this.cue("surface", { deep: this.choked }); }
            this.choked = 0;
        }
        // A cough misses slower beats, and ends in the same roar without the water.
        const cough = c.cough > 0 && c.down <= 0;
        if (this.coughing && !cough) this.caught = t;
        this.coughing = cough;
        const roar = Math.max(0, 1 - Math.abs(t - this.caught) / 0.45) * c.throttle, missing = choke > 0.2 && Math.sin(t * 66) > 0.1 ? 0.25 : cough && Math.sin(t * 38) > 0 ? 0.12 : 1;
        const revs = (46 + speed * 3.1 + c.throttle * 16 + c.level * 3.5 + (c.boosting ? 26 : 0) + (c.flying ? 24 : 0) + Math.sin(t * 31) * 1.5) * (1 - choke * 0.38) * (cough ? 0.72 : 1) + roar * 22;
        for (const { osc, ratio } of voices) osc.frequency.setTargetAtTime(revs * ratio, now, 0.05);
        low.frequency.setTargetAtTime(clear(260 + speed * 22 + c.level * 60 + (c.boosting ? 700 : 0) + roar * 700, 170), now, choke ? 0.03 : 0.06);
        out.gain.setTargetAtTime(c.down <= 0 ? (0.10 + c.throttle * 0.10 + roar * 0.05) * missing : 0, now, choke || cough ? 0.012 : 0.08);
        const wet = !c.flying && c.down <= 0 ? Math.min(1, speed / 22) * (0.12 + Math.abs(c.lean) * 0.30) + choke * 0.22 : 0, pull = c.down > 0 ? 0 : tow * tow;
        // In somebody's wake the air rushes past, higher the better he sits in it.
        amount.gain.setTargetAtTime(wet + pull * 0.34, now, 0.06);
        band.frequency.setTargetAtTime(clear(600 + speed * 45, 240) + pull * 1500, now, choke ? 0.04 : 0.1);
    }

    tone(midi, length, { type = "triangle", gain = 0.3, delay = 0, slide = 0, to = this.fx } = {}) {
        const { context } = this;
        if (!context) return;
        const osc = context.createOscillator(), amp = context.createGain(), t = context.currentTime + delay;
        osc.type = type;
        osc.frequency.setValueAtTime(hz(midi), t);
        if (slide) osc.frequency.exponentialRampToValueAtTime(hz(midi + slide), t + length);
        amp.gain.setValueAtTime(0, t);
        amp.gain.linearRampToValueAtTime(Math.max(0.001, gain * (this.near ?? 1)), t + 0.006);
        amp.gain.exponentialRampToValueAtTime(0.0008, t + length);
        osc.connect(amp).connect(to);
        osc.onended = () => drop(osc, amp);
        osc.start(t);
        osc.stop(t + length + 0.02);
    }

    hiss(length, { from = 900, to = 300, gain = 0.4, delay = 0, q = 0.7, out = this.fx } = {}) {
        const { context } = this;
        if (!context) return;
        const source = context.createBufferSource(), filter = context.createBiquadFilter(), amp = context.createGain(), t = context.currentTime + delay;
        source.buffer = this.noise;
        source.loop = true;
        filter.type = "bandpass";
        filter.Q.value = q;
        filter.frequency.setValueAtTime(from, t);
        filter.frequency.exponentialRampToValueAtTime(to, t + length);
        amp.gain.setValueAtTime(0, t);
        amp.gain.linearRampToValueAtTime(Math.max(0.001, gain * (this.near ?? 1)), t + 0.012);
        amp.gain.exponentialRampToValueAtTime(0.0008, t + length);
        source.connect(filter).connect(amp).connect(out);
        source.onended = () => drop(source, filter, amp);
        source.start(t, Math.random());
        source.stop(t + length + 0.02);
    }

    notes(list, gap, options) { list.forEach((midi, i) => this.tone(midi, 0.22, { ...options, delay: (options?.delay ?? 0) + i * gap })); }

    /** One-off cues by name. Those from further off are quieter, and past 60 m there are none. */
    cue(name, data = {}) {
        if (!this.context || !this.heard || data.far > 60) return;
        this.near = 1 / (1 + ((data.far ?? 0) / 12) ** 2);
        const play = {
            count: () => this.tone(67, 0.22, { type: "square", gain: 0.16 }),
            go: () => { this.tone(79, 0.55, { type: "square", gain: 0.18 }); this.tone(83, 0.55, { type: "triangle", gain: 0.2 }); },
            buoy: () => this.notes([72, 76, 79].map(n => n + Math.min(12, (data.streak - 1) * 2)), 0.05, { type: "triangle", gain: 0.30 }),
            "buoy-miss": () => {
                this.notes([57, 52], 0.11, { type: "square", gain: 0.12 });
                for (const delay of [0.05, 0.42, 0.95]) { this.hiss(0.09, { from: 900, to: 180, gain: 0.5, delay, q: 0.6 }); this.tone(38, 0.12, { type: "square", gain: 0.2, slide: -10, delay }); }
            },
            "buoy-hit": () => { this.tone(50, 0.5, { type: "square", gain: 0.2, slide: -14 }); this.tone(88, 0.6, { type: "sine", gain: 0.2 }); },
            hop: () => this.tone(55, 0.16, { type: "triangle", gain: 0.24, slide: 9 }),
            launch: () => { this.hiss(0.5, { from: 500, to: 2400, gain: 0.30 }); this.tone(52, 0.4, { type: "triangle", gain: 0.2, slide: 16 }); },
            land: () => {
                // Flat it slaps, clean it thumps, and the further in he goes the lower and longer it is.
                const f = Math.min(1, Math.max(0, data.hit / 10)), deep = data.plunge ?? 0, flat = 1 - (data.grade ?? 1);
                this.hiss(0.35 + f * 0.4, { from: 1200 + flat * 1500, to: 240, gain: 0.22 + f * 0.36 + flat * f * 0.15 });
                this.tone(40 - deep * f * 7, 0.22 + deep * 0.28, { type: "sine", gain: 0.3 + f * 0.25 + deep * 0.2, slide: -8 - deep * 5 });
                if (flat > 0.25) this.hiss(0.10, { from: 4200, to: 1500, gain: 0.55 * flat * f, q: 0.5 });
                if (deep > 0.3) this.hiss(0.3 + deep * 0.45, { from: 460, to: 110, gain: 0.55 * deep, delay: 0.04, q: 1.1 });
                // What went up comes down again.
                if (f > 0.4) this.hiss(0.5, { from: 3000, to: 2100, gain: 0.07 * f, delay: 0.42 });
            },
            lurch: () => {
                // The hull slams and everything on it rattles.
                const { force } = data;
                this.hiss(0.16 + force * 0.12, { from: 3400, to: 380, gain: 0.25 + force * 0.5, q: 0.5 });
                this.tone(45, 0.24, { type: "sine", gain: 0.3 + force * 0.45, slide: -17 });
                this.tone(57, 0.09, { type: "square", gain: 0.10 * force, slide: -5, delay: 0.03 });
                this.hiss(0.4, { from: 700, to: 160, gain: 0.35 * force, delay: 0.09, q: 0.9 });
            },
            surface: () => {
                // The hole closes: a gulp, and bubbles after it.
                const { deep } = data;
                this.tone(52, 0.15, { type: "sine", gain: 0.42 * deep, slide: -13 });
                this.tone(41, 0.20, { type: "sine", gain: 0.46 * deep, slide: 15, delay: 0.12 });
                for (let i = 0; i < 5; i++) this.tone(64 + Math.random() * 15, 0.05, { type: "sine", gain: 0.10 * deep, slide: 5, delay: 0.16 + Math.random() * 0.34 });
                this.hiss(0.32, { from: 420, to: 2000, gain: 0.2 * deep, delay: 0.05 });
            },
            "trick-start": () => this.hiss(0.25, { from: 700, to: 2600, gain: 0.16, q: 2 }),
            trick: () => this.notes([76, 81, 85], 0.045, { type: "square", gain: 0.10 }),
            combo: () => this.notes([72, 76, 79, 84, 88].slice(0, 2 + data.times).map(n => n + data.times), 0.055, { type: "triangle", gain: 0.28 }),
            pickup: () => data.kind === "golden-dekopon" ? this.notes([79, 83, 86, 91, 95], 0.07, { type: "triangle", gain: 0.3 }) : data.kind === "zest-segment" ? this.tone(86 + (data.step ?? 0) % 8, 0.12, { type: "triangle", gain: 0.2, slide: 5 }) : this.notes([74, 81], 0.07, { type: "square", gain: 0.14 }),
            duck: () => this.squeak(),
            shield: () => this.notes([84, 79, 91], 0.05, { type: "sine", gain: 0.3 }),
            crate: () => { this.hiss(0.12, { from: 1500, to: 500, gain: 0.4, q: 1.2 }); this.tone(50, 0.09, { type: "square", gain: 0.14, slide: -5 }); if (data.item) this.notes([72, 79, 84, 91], 0.055, { type: "triangle", gain: 0.24, delay: 0.05 }); },
            use: () => data.item === "seeds" ? this.munch() : this.hiss(0.2, { from: 500, to: 1500, gain: 0.14, q: 2 }),
            throw: () => ({
                // Pt-pt-pt.
                seeds: () => { for (let i = 0; i < 4; i++) { this.hiss(0.05, { from: 3400, to: 1500, gain: 0.4, delay: i * 0.028, q: 1.4 }); this.tone(76 - i * 3, 0.05, { type: "square", gain: 0.08, slide: -9, delay: i * 0.028 }); } },
                fruit: () => this.tone(60, 0.75, { type: "sine", gain: 0.22, slide: 17 }),
                banana: () => { this.tone(79, 0.16, { type: "triangle", gain: 0.2, slide: -9 }); this.tone(72, 0.2, { type: "triangle", gain: 0.2, slide: -9, delay: 0.14 }); },
                net: () => this.hiss(0.55, { from: 500, to: 1700, gain: 0.34, q: 2.4 }),
                mine: () => { this.tone(55, 0.14, { type: "sine", gain: 0.3, slide: -12 }); this.notes([88, 88, 93], 0.11, { type: "square", gain: 0.07, delay: 0.15 }); },
                reamer: () => { for (let i = 0; i < 3; i++) this.tone(50 + i * 5, 0.5, { type: "sawtooth", gain: 0.08, slide: 12, delay: i * 0.12 }); }
            })[data.item]?.(),
            "hit-seeds": () => this.notes([84, 80, 86, 79, 83], 0.035, { type: "square", gain: 0.12 }),
            "hit-fruit": () => this.splat(),
            "hit-banana": () => { this.tone(70, 0.5, { type: "sawtooth", gain: 0.12, slide: 24 }); this.tone(94, 0.7, { type: "triangle", gain: 0.2, slide: -26, delay: 0.3 }); this.tone(41, 0.2, { type: "square", gain: 0.2, slide: -7, delay: 0.95 }); },
            "hit-net": () => { this.hiss(0.3, { from: 1800, to: 400, gain: 0.4, q: 1.6 }); this.notes([64, 60, 55, 52], 0.08, { type: "triangle", gain: 0.24, delay: 0.05 }); },
            "hit-mine": () => { this.splat(); this.tone(36, 0.5, { type: "sine", gain: 0.6, slide: -12 }); this.notes([91, 95, 98], 0.06, { type: "square", gain: 0.08, delay: 0.1 }); },
            "hit-reamer": () => { for (let i = 0; i < 6; i++) this.tone(62 + i % 2 * 7 + i * 2, 0.13, { type: "sawtooth", gain: 0.11, slide: 7, delay: i * 0.09 }); this.splat(0.5); },
            "hit-juicer": () => { this.tone(38, 0.3, { type: "square", gain: 0.3, slide: -8 }); this.splat(0.06); this.tone(86, 0.35, { type: "square", gain: 0.12, slide: -14, delay: 0.1 }); this.tone(48, 0.4, { type: "triangle", gain: 0.3, slide: 26, delay: 0.42 }); },
            blocked: () => { this.notes([84, 79, 91], 0.05, { type: "sine", gain: 0.3 }); this.tone(57, 0.3, { type: "triangle", gain: 0.3, slide: 14 }); },
            plop: () => { this.tone(58, 0.14, { type: "sine", gain: 0.3, slide: -14 }); this.hiss(0.25, { from: 900, to: 300, gain: 0.24 }); },
            dodge: () => { this.hiss(0.3, { from: 700, to: 3200, gain: 0.3, q: 1.6 }); this.notes([79, 86, 91], 0.06, { type: "triangle", gain: 0.24, delay: 0.1 }); },
            lever: () => { for (let i = 0; i < 7; i++) this.hiss(0.04, { from: 2600 + i * 200, to: 1800, gain: 0.35, delay: i * 0.07, q: 3 }); this.tone(43, 0.6, { type: "sawtooth", gain: 0.10, slide: 12 }); },
            alarm: () => this.notes([88, 84], 0.09, { type: "square", gain: 0.09 }),
            bump: () => { this.tone(43, 0.16, { type: "square", gain: 0.2, slide: -7 }); this.hiss(0.2, { from: 800, to: 300, gain: 0.3 }); },
            "float-hit": () => this.tone(data.kind === "beach-ball" ? 64 : 45, 0.2, { type: "sine", gain: 0.4, slide: 12 }),
            wipeout: () => { this.tone(74, 0.7, { type: "square", gain: 0.13, slide: -28 }); this.hiss(0.9, { from: 1600, to: 200, gain: 0.7, delay: 0.42 }); },
            recover: () => { this.choked = 0; this.notes([60, 67, 72], 0.06, { type: "triangle", gain: 0.24 }); },
            gate: () => this.notes([79, 84], 0.09, { type: "triangle", gain: 0.24 }),
            extend: () => this.notes([79, 84, 88], 0.09, { type: "square", gain: 0.12 }),
            lap: () => this.notes([72, 79, 84, 88], 0.09, { type: "square", gain: 0.13 }),
            pass: () => this.notes([76, 83], 0.07, { type: "triangle", gain: 0.24 }),
            passed: () => this.notes([64, 60], 0.09, { type: "triangle", gain: 0.2 }),
            finale: () => ({
                soon: () => this.notes([67, 74, 79], 0.12, { type: "sine", gain: 0.26 }),
                open: () => { this.hiss(1.8, { from: 180, to: 900, gain: 0.34, q: 2, delay: 0.4 }); this.notes([60, 67, 72, 76, 79, 84], 0.13, { type: "triangle", gain: 0.26 }); },
                near: () => this.notes([79, 84, 79, 84], 0.09, { type: "triangle", gain: 0.24 }),
                paid: () => { this.notes([72, 76, 79, 84, 88, 91, 96], 0.07, { type: "square", gain: 0.15 }); this.notes([48, 55, 60], 0.14, { type: "triangle", gain: 0.4 }); this.cue("cheer"); }
            })[data.stage]?.(),
            pinch: () => {
                // Snap, and what he says about it.
                for (const delay of [0, 0.05]) this.hiss(0.035, { from: 5200, to: 2600, gain: 0.55, delay, q: 1.2 });
                this.tone(69, 0.13, { type: "sawtooth", gain: 0.10, slide: 13, delay: 0.07 });
                this.tone(82, 0.30, { type: "sawtooth", gain: 0.11, slide: -11, delay: 0.19 });
                this.tone(82, 0.32, { type: "triangle", gain: 0.24, slide: -11, delay: 0.19 });
            },
            show: () => {
                for (let i = 0; i < 26; i++) this.hiss(0.03 + Math.random() * 0.04, { from: 5200 + Math.random() * 3000, to: 3600, gain: 0.05 + Math.random() * 0.10, delay: Math.random() ** 0.8 * 1.6, q: 2 });
                if (data.grand) for (let i = 0; i < 5; i++) {
                    const up = 0.15 + i * 0.32, bang = up + 1.35;
                    this.tone(74 + i * 2, 1.1, { type: "sine", gain: 0.045, slide: 22, delay: up });
                    this.hiss(0.9, { from: 420, to: 90, gain: 0.55, delay: bang, q: 0.6 });
                    this.tone(36, 0.4, { type: "sine", gain: 0.34, slide: -12, delay: bang });
                    this.hiss(0.8, { from: 5200, to: 3000, gain: 0.07, delay: bang + 0.25, q: 2 });
                }
            },
            leap: () => {
                // Up through the surface, a word from whoever it is, and down again.
                this.hiss(0.6, { from: 380, to: 2600, gain: 0.38 });
                this.hiss(0.7, { from: 1900, to: 220, gain: 0.46, delay: data.air * 0.93 });
                this.tone(44, 0.28, { type: "sine", gain: 0.34, slide: -11, delay: data.air * 0.93 });
                this.say(data.voice, 0.42);
            },
            secret: () => { this.notes([64, 71, 76, 83, 88], 0.16, { type: "sine", gain: 0.26 }); this.squeak(); },
            finish: () => this.notes([72, 76, 79, 84, 79, 84, 88], 0.11, { type: "square", gain: 0.15 }),
            cheer: () => { for (let i = 0; i < 5; i++) this.hiss(1.3, { from: 700 + i * 260, to: 900 + i * 200, gain: 0.10, delay: i * 0.06, q: 3 }); },
            emote: () => data.name === "duck-squeak" ? this.squeak() : this.notes([76, 79, 76, 83], 0.07, { type: "triangle", gain: 0.2 }),
            press: () => this.tone(79, 0.07, { type: "triangle", gain: 0.22 }),
            back: () => this.tone(67, 0.08, { type: "triangle", gain: 0.2 }),
            wear: () => { this.hiss(0.12, { from: 2400, to: 900, gain: 0.25 }); this.tone(83, 0.1, { type: "triangle", gain: 0.18 }); },
            unlock: () => this.notes([72, 76, 79, 84, 88, 91], 0.06, { type: "triangle", gain: 0.26 }),
            no: () => this.notes([55, 54], 0.08, { type: "square", gain: 0.09 })
        }[name];
        play?.();
        this.near = 1;
    }

    /** Two good bites. */
    munch() { for (const delay of [0, 0.2, 0.36]) { this.hiss(0.11, { from: 2600, to: 900, gain: 0.42, delay, q: 0.9 }); this.tone(45, 0.08, { type: "square", gain: 0.12, slide: -6, delay }); } }

    splat(delay = 0) {
        this.hiss(0.10, { from: 3200, to: 700, gain: 0.55, delay, q: 0.6 });
        this.tone(50, 0.22, { type: "sine", gain: 0.45, slide: -17, delay });
        this.hiss(0.45, { from: 1100, to: 260, gain: 0.3, delay: delay + 0.06, q: 1.5 });
    }

    /** What the animals have to say. */
    say(voice, delay) {
        ({
            ribbit: () => { for (const at of [0, 0.26]) for (let i = 0; i < 6; i++) this.tone(50 + i * 1.4 + at * 12, 0.035, { type: "square", gain: 0.13, slide: 6, delay: delay + at + i * 0.028 }); },
            whale: () => { this.tone(57, 0.55, { type: "sine", gain: 0.30, slide: 9, delay }); this.tone(66, 0.65, { type: "sine", gain: 0.28, slide: -6, delay: delay + 0.45 }); this.tone(69, 0.45, { type: "triangle", gain: 0.05, slide: 9, delay }); },
            flutter: () => { for (let i = 0; i < 9; i++) this.hiss(0.05, { from: 1500 + i % 3 * 500, to: 900, gain: 0.15, delay: delay + i * 0.075, q: 1.6 }); this.notes([88, 91, 88, 93], 0.10, { type: "sine", gain: 0.11, delay }); },
            slap: () => { for (let i = 0; i < 4; i++) { this.hiss(0.05, { from: 1300, to: 420, gain: 0.32, delay: delay + i * 0.14 }); this.tone(62 + i * 3, 0.10, { type: "triangle", gain: 0.15, slide: 7, delay: delay + i * 0.14 }); } }
        })[voice]?.();
    }

    squeak() {
        this.tone(84, 0.13, { type: "square", gain: 0.12, slide: 7 });
        this.tone(91, 0.12, { type: "square", gain: 0.10, slide: -9, delay: 0.14 });
    }

    /** Surf guitar over a bouncing bass. Tunes differ by key, pace and lead. */
    play(name) {
        if (this.tune === name) return;
        this.tune = name;
        this.beat = 0;
        this.next = 0;
    }

    /** Queue the next few notes; call every frame. */
    tick(heat = 0) {
        const { context } = this, song = SONGS[this.tune];
        if (!context || !song || context.state !== "running") return;
        // Silent music is not composed. It comes back in at the top of a bar.
        if (this.muted || this.level.music <= 0) {
            this.next = 0;
            this.beat -= this.beat % 16;
            return;
        }
        if (this.next < context.currentTime) this.next = context.currentTime + 0.05;
        while (this.next < context.currentTime + 0.12) {
            const step = this.beat % 16, bar = Math.floor(this.beat / 16), delay = this.next - context.currentTime;
            const chord = song.chords[bar % song.chords.length], to = this.band;
            const length = 60 / song.pace / 4;
            if (step % 4 === 0) this.tone(chord[0] - 24 + (step % 8 ? 7 : 0), length * 3.2, { type: "triangle", gain: 0.75, delay, to });
            if (step % 8 === 6) this.tone(chord[0] - 12, length * 1.5, { type: "triangle", gain: 0.45, delay, to });
            if (step % 4 === 2) for (const n of chord) this.tone(n, length * 1.3, { type: "sawtooth", gain: 0.055, delay, to });
            const lead = song.lead[(bar % 4) * 16 + step];
            if (lead !== undefined && lead !== null) {
                this.tone(song.key + lead, length * 2.6, { type: "square", gain: 0.10, delay, to });
                this.tone(song.key + lead + 0.08, length * 3.4, { type: "triangle", gain: 0.20, delay: delay + length * 0.02, to });
                this.tone(song.key + lead, length * 2, { type: "triangle", gain: 0.05, delay: delay + length * 3, to });
            }
            if (step % 8 === 0) this.tone(34, 0.12, { type: "sine", gain: 0.9, slide: -12, delay, to });
            if (step % 8 === 4) this.hiss(0.10, { from: 2200, to: 1300, gain: 0.34, delay, out: to });
            if (step % 2 === 0) this.hiss(0.03, { from: 7000, to: 6000, gain: step % 4 === 2 ? 0.16 : 0.08, delay, q: 1.5, out: to });
            this.beat++;
            this.next += length / (1 + heat * 0.06) * (step % 2 ? 0.92 : 1.08);
        }
    }
}

const _ = null;
const SONGS = {
    title: { pace: 104, key: 72, chords: [[60, 64, 67], [57, 60, 64], [65, 69, 72], [55, 59, 62]],
        lead: [0, _, _, 4, _, _, 7, _, 9, _, 7, _, 4, _, _, _, 0, _, _, 4, _, _, 9, _, 7, _, _, _, _, _, _, _, 5, _, _, 9, _, _, 12, _, 11, _, 9, _, 7, _, _, _, 5, _, 4, _, 2, _, 4, _, 2, _, _, _, _, _, _, _] },
    "sunny-side-up": { pace: 138, key: 72, chords: [[60, 64, 67], [60, 64, 67], [65, 69, 72], [55, 59, 62]],
        lead: [7, _, 7, 9, _, 7, _, 4, _, _, 0, _, 4, _, 7, _, 12, _, _, 11, _, 9, _, 7, _, _, _, _, 4, _, 7, _, 9, _, 9, 12, _, 9, _, 5, _, _, 5, _, 9, _, 12, _, 11, _, _, 9, _, 7, _, 2, _, _, 5, _, 4, _, 2, _] },
    "cedar-cove": { pace: 126, key: 74, chords: [[62, 66, 69], [59, 62, 66], [67, 71, 74], [57, 61, 64]],
        lead: [0, _, 4, _, 7, _, _, 9, _, 7, _, 4, _, _, _, _, -3, _, 0, _, 4, _, _, 7, _, 4, _, 0, _, _, _, _, 5, _, 9, _, 12, _, _, 9, _, 5, _, 9, _, _, _, _, 7, _, _, 6, _, _, 4, _, 2, _, _, _, -1, _, 2, _] },
    "sandbox-shoals": { pace: 120, key: 77, chords: [[65, 69, 72], [70, 74, 77], [65, 69, 72], [60, 64, 67]],
        lead: [0, _, _, 0, 4, _, 7, _, _, 4, _, _, 0, _, _, _, 5, _, _, 5, 9, _, 12, _, _, 9, _, _, 5, _, _, _, 7, _, 4, _, 0, _, 4, _, 7, _, 9, _, 7, _, _, _, 2, _, _, 4, _, _, 2, _, -1, _, _, _, _, _, _, _] },
    "sunset-zest": { pace: 144, key: 69, chords: [[57, 60, 64], [53, 57, 60], [60, 64, 67], [55, 59, 62]],
        lead: [0, _, 3, _, 7, _, 3, _, 10, _, 7, _, 3, _, 0, _, -4, _, 0, _, 3, _, 8, _, 7, _, _, 3, _, _, 0, _, 3, _, 7, _, 12, _, 10, _, 7, _, _, 10, _, _, 12, _, 10, _, _, 7, _, _, 2, _, 5, _, 3, _, 2, _, -2, _] },
    party: { pace: 132, key: 72, chords: [[60, 64, 67], [65, 69, 72], [60, 64, 67], [67, 71, 74]],
        lead: [12, _, _, 7, _, _, 4, _, 7, _, _, _, 12, _, _, _, 14, _, _, 9, _, _, 5, _, 9, _, _, _, 14, _, _, _, 16, _, 14, _, 12, _, 7, _, 9, _, 7, _, 4, _, _, _, 7, _, 9, _, 11, _, 12, _, 14, _, _, _, 7, _, _, _] }
};
