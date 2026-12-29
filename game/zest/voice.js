// Talking to friends on the water: his microphone, and their voices from wherever they are on the screen.
import { Line } from "./net/voice.js";

/** Metres at which a voice can't be heard any more. A first guess, to be tried out. */
export const REACH = 50;
/** Seconds to come within a twentieth of a new loudness, and the same when it has to stop at once. */
const EASE = 0.08 / 3, STOP = 0.005;
const MICROPHONE = { audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 }, video: false };

/** How loud somebody is and from which side: ear is his own craft, eye and right are the camera's. All in metres, as drawn. */
export function placed({ ear, eye, right }, spot) {
    const away = Math.hypot(spot.x - ear.x, spot.y - ear.y, spot.z - ear.z), x = spot.x - eye.x, y = spot.y - eye.y, z = spot.z - eye.z;
    const side = (x * right.x + y * right.y + z * right.z) / Math.max(1, Math.hypot(x, y, z));
    return { gain: Math.max(0, 1 - away / REACH) ** 2, pan: Math.max(-1, Math.min(1, side)) };
}

/** Whether this browser can do it at all. */
const able = () => typeof RTCPeerConnection === "function" && Boolean(navigator.mediaDevices?.getUserMedia);

export class Voice {
    /** url: of the room's own socket. changed: hears that there is something else to show, with a reason if it went off by itself. */
    constructor({ url, audio, changed, relay = false, line = how => new Line(how) }) {
        Object.assign(this, { url, audio, changed, relay, line });
        /** off, asking (for the microphone), joining, on, or lost: the server is away, and it is trying again. */
        this.state = "off";
        this.why = null;
        this.offered = this.muted = this.held = this.hidden = false;
        this.push = true;
        this.level = 0.8;
        this.seats = [];
        /** Seats he doesn't want to hear. */
        this.quiet = new Set();
        this.speakers = new Map();
        this.turn = 0;
    }

    /** Whether he has turned it on, however far that has got. */
    get on() { return this.state !== "off"; }
    /** Whether anybody could hear him now. */
    get live() { return this.on && !this.muted && !this.hidden && (!this.push || this.held); }

    /** Ask once whether this server has voice at all. One that is down, or older, has none, and nobody is told. */
    async probe() {
        if (this.asked || !able()) return;
        this.asked = true;
        try { this.offered = (await (await fetch(this.url.replace(/^ws/, "http").replace(/play$/, "status"))).json()).voice === true; } catch { return; }
        if (this.offered) this.changed();
    }

    /** Where he is in the room. Known before he turns voice on, and new after he came back as somebody else. */
    follow({ code, token }) {
        this.where = { code, token };
        this.net?.follow(this.where);
    }

    /** Only ever because he pressed the button: this is what brings up the browser's question. */
    async start() {
        if (this.on || !this.where) return;
        const turn = ++this.turn;
        this.become("asking");
        let stream;
        try { stream = await navigator.mediaDevices.getUserMedia(MICROPHONE); } catch (error) {
            if (turn === this.turn) this.stop(["NotAllowedError", "SecurityError"].includes(error?.name) ? "denied" : "no_mic");
            return;
        }
        // He thought better of it while the question was up.
        if (turn !== this.turn) { for (const track of stream.getTracks()) track.stop(); return; }
        this.stream = stream;
        const [track] = stream.getAudioTracks();
        track.onended = () => this.stop("no_mic");
        this.gate();
        this.net = this.line({ url: this.url.replace(/play$/, "voice"), relay: this.relay, tell: (what, ...rest) => { if (turn === this.turn) this["on_" + what](...rest); } });
        this.become("joining");
        this.net.join({ ...this.where, stream });
    }

    /** why: when it wasn't his doing. */
    stop(why = null) {
        if (!this.on) return;
        this.turn++;
        this.net?.leave();
        for (const seat of [...this.speakers.keys()]) this.on_silent(seat);
        for (const track of this.stream?.getTracks() ?? []) { track.onended = null; track.stop(); }
        for (const node of this.out ?? []) node.disconnect();
        this.net = this.stream = this.out = null;
        this.held = false;
        this.seats = [];
        this.become("off", why);
    }

    become(state, why = null) {
        this.state = state;
        this.why = why;
        this.changed(why);
    }

    on_in() { this.become("on"); }
    on_lost() { this.become(this.state === "joining" ? "joining" : "lost"); }
    on_out(why) { this.stop(why); }
    on_voices(seats) {
        if (String(seats) === String(this.seats)) return;
        this.seats = seats;
        this.changed();
    }

    on_heard(seat, stream) {
        const { context } = this.audio;
        this.on_silent(seat);
        if (!context) return;
        if (!this.out) {
            const volume = context.createGain(), limit = context.createDynamicsCompressor();
            Object.assign(volume.gain, { value: this.level });
            for (const [key, value] of Object.entries({ threshold: -10, knee: 0, ratio: 20, attack: 0.003, release: 0.25 })) limit[key].value = value;
            volume.connect(limit).connect(context.destination);
            this.out = [volume, limit];
        }
        // Chrome gives a stream from a friend no sound at all unless some element is playing it too.
        const tap = document.createElement("audio");
        tap.muted = true;
        tap.srcObject = stream;
        void tap.play().catch(() => {});
        const source = context.createMediaStreamSource(stream), gain = context.createGain(), pan = context.createStereoPanner();
        // Not a word until he has been placed.
        gain.gain.value = 0;
        source.connect(gain).connect(pan).connect(this.out[0]);
        this.speakers.set(seat, { source, gain, pan, tap });
    }

    on_silent(seat) {
        const speaker = this.speakers.get(seat);
        if (!speaker) return;
        this.speakers.delete(seat);
        for (const node of [speaker.source, speaker.gain, speaker.pan]) node.disconnect();
        speaker.tap.srcObject = null;
    }

    /** Every frame: { gain, pan } by seat. Whoever isn't in it is cut off, not faded. */
    place(spots) {
        const now = this.audio.context?.currentTime;
        for (const [seat, { gain, pan }] of this.speakers) {
            const spot = this.quiet.has(seat) ? null : spots.get(seat);
            gain.gain.setTargetAtTime(spot?.gain ?? 0, now, spot ? EASE : STOP);
            if (spot) pan.pan.setTargetAtTime(spot.pan, now, EASE);
        }
    }

    /** Nobody is anywhere just now, and he isn't holding anything down. */
    hush() {
        this.place(new Map());
        this.hands(false);
    }

    /** The talk button: held down to talk, or with an open microphone tapped to mute it. */
    hands(held, tapped = false) {
        if (tapped && !this.push && this.on) return this.mute(!this.muted);
        if (held === this.held) return;
        this.held = held;
        this.gate();
    }

    mute(on) {
        this.muted = on;
        this.gate();
        this.changed();
    }

    wake(on) {
        this.hidden = !on;
        if (!on) this.held = false;
        this.gate();
    }

    /** Muted at the source: what he says never leaves this machine. */
    gate() { for (const track of this.stream?.getAudioTracks() ?? []) track.enabled = this.live; }

    set({ level = this.level, push = this.push }) {
        Object.assign(this, { level, push });
        this.gate();
        this.out?.[0].gain.setTargetAtTime(level, this.audio.context.currentTime, EASE);
    }

    silence(seat, on) {
        if (on) this.quiet.add(seat); else this.quiet.delete(seat);
        this.changed();
    }

    /** Who has a seat. Whoever sits there next was never muted. */
    here(seats) { for (const seat of this.quiet) if (!seats.includes(seat)) this.quiet.delete(seat); }
}
