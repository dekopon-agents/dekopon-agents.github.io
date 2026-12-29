// Getting connected to the other voices in the room: a socket on which the server passes their notes to each other, and
// a connection straight to each of them for the sound. No page in here, so all of it runs in a test. What goes over the
// socket is in the server's PROTOCOL.md, under Voice.

export const VERSION = 1;
/** Milliseconds before each try at coming back, and tries at getting in at all before there is said to be no voice. */
const TRIES = [1000, 2000, 4000, 4000, 4000, ...Array(8).fill(8000)], FIRST = 3;
/** The server says who is here every five seconds. With nothing for this long the line is dead. */
const DEAD = 15000;
/** Bits a second for one voice to one friend. */
const RATE = 24000;
/** Ways to be reached that are kept until there is something to add them to. */
const EARLY = 64;

const text = (v, most) => typeof v === "string" && v.length <= most;
const seat = v => Number.isInteger(v) && v >= 0 && v < 8;
const like = checks => v => Boolean(v) && typeof v === "object" && Object.entries(checks).every(([key, check]) => check(v[key]));
const id = v => text(v, 64) && v.length > 0, ice = v => Array.isArray(v) && v.every(server => Array.isArray(server?.urls));
const TELLS = {
    welcome: like({ v: Number.isFinite, id, seat, ice }),
    voices: like({ voices: v => Array.isArray(v) && v.length <= 8 && v.every(like({ id, seat })) }),
    signal: like({ from: id, seat, body: v => text(v, 8192) }),
    ice: like({ ice }),
    bye: like({ why: v => text(v, 32) })
};

/** A message from the server, or null. */
export function heard(message) {
    let told;
    try { told = JSON.parse(message); } catch { return null; }
    return Object.hasOwn(TELLS, told?.t ?? "") && TELLS[told.t](told) ? told : null;
}

/** The connection to one friend. Either end may begin, and when both do at once the polite one gives way. */
class Friend {
    constructor(line, { id, seat }) {
        Object.assign(this, { line, id, seat, polite: line.id < id, making: false, ignoring: false, early: [], tries: 0, gone: false, work: Promise.resolve() });
        const pc = this.pc = line.connect(line.config);
        pc.onnegotiationneeded = () => this.offer();
        pc.onicecandidate = ({ candidate }) => { if (candidate?.candidate) this.say(candidate); };
        pc.ontrack = ({ track, streams }) => { if (!this.gone) line.tell("heard", seat, streams[0] ?? new MediaStream([track])); };
        pc.oniceconnectionstatechange = () => this.watch();
        // The microphone and nothing else: not the game, and never what another friend said.
        this.sender = pc.addTrack(line.track, line.stream);
        const opus = globalThis.RTCRtpReceiver?.getCapabilities?.("audio")?.codecs.filter(c => /^audio\/opus$/i.test(c.mimeType));
        // An older browser offers more than it needs to.
        try { if (opus?.length) pc.getTransceivers()[0].setCodecPreferences(opus); } catch { /* as it likes, then */ }
    }

    say(what) { if (!this.gone) this.line.say("signal", { to: this.id, body: JSON.stringify(what) }); }

    async offer() {
        this.making = true;
        try {
            await this.pc.setLocalDescription();
            this.say(this.pc.localDescription);
        } catch (error) { this.failed(error); } finally { this.making = false; }
    }

    /** One note at a time, in the order they came. */
    hear(body) {
        let told;
        try { told = JSON.parse(body); } catch { return; }
        if (!told || typeof told !== "object") return;
        this.work = this.work.then(() => this.gone ? null : typeof told.sdp === "string" ? this.answer(told) : this.reach(told)).catch(error => this.failed(error));
    }

    async answer({ type, sdp }) {
        const { pc } = this, offered = type === "offer";
        this.ignoring = !this.polite && offered && (this.making || pc.signalingState !== "stable");
        if (this.ignoring) return;
        await pc.setRemoteDescription({ type, sdp });
        for (const candidate of this.early.splice(0)) await this.reach(candidate);
        if (offered) {
            await pc.setLocalDescription();
            this.say(pc.localDescription);
        }
        await this.slim();
    }

    /** A way to reach him. One can come before there is anything to add it to, or belong to an offer that was passed over. */
    async reach(candidate) {
        if (this.ignoring) return;
        if (!this.pc.remoteDescription) { if (this.early.length < EARLY) this.early.push(candidate); return; }
        // One from before a restart fits nothing any more.
        try { await this.pc.addIceCandidate(candidate); } catch { /* the others may do */ }
    }

    async slim() {
        const how = this.sender.getParameters?.();
        if (!how?.encodings?.length || how.encodings[0].maxBitrate === RATE) return;
        how.encodings[0].maxBitrate = RATE;
        try { await this.sender.setParameters(how); } catch { /* it sends a little more */ }
    }

    /** A way that has failed is looked for again, at once and then less and less often. */
    watch() {
        const { pc } = this, state = pc.iceConnectionState;
        if (state === "connected" || state === "completed") this.tries = 0;
        if (state !== "failed") return;
        const wait = this.tries ? 1000 * 2 ** Math.min(5, this.tries) : 0;
        this.tries++;
        this.line.later(() => { if (!this.gone && pc.iceConnectionState === "failed") pc.restartIce(); }, wait);
    }

    failed(error) { if (!this.gone) console.warn("voice", error); }

    close() {
        if (this.gone) return;
        this.gone = true;
        for (const key of ["onnegotiationneeded", "onicecandidate", "ontrack", "oniceconnectionstatechange"]) this.pc[key] = null;
        this.pc.close();
        this.line.tell("silent", this.seat);
    }
}

/**
 * tell(what, detail) hears: "in", "voices" (seats of everybody in voice chat), "heard" (seat, stream), "silent" (seat),
 * "lost" (the socket dropped and is trying again; whoever is connected can still be heard) and "out" (why, for good).
 * relay: only ever through the relay, so that no friend learns his address.
 */
export class Line {
    constructor({ url, tell, relay = false, open = to => new WebSocket(to), connect = how => new RTCPeerConnection(how), now = () => performance.now(), later = (work, ms) => setTimeout(work, ms) }) {
        Object.assign(this, { url, tell, relay, open, connect, now, later });
        this.friends = new Map();
        this.stage = "new";
        this.tries = this.turn = 0;
        this.id = null;
        this.ice = [];
    }

    get config() { return { iceServers: this.ice, iceTransportPolicy: this.relay ? "relay" : "all" }; }

    /** code and token: from the room he is in. stream: his microphone. */
    join({ code, token, stream }) {
        Object.assign(this, { code, token, stream, track: stream.getAudioTracks()[0] });
        this.dial();
    }

    /** He is somebody else in the room now, or in another room. */
    follow({ code, token }) {
        if (this.stage === "new" || this.stage === "out" || code === this.code && token === this.token) return;
        Object.assign(this, { code, token, tries: 0 });
        this.part();
        this.hang();
        this.dial();
    }

    dial() {
        this.stage = "joining";
        const turn = ++this.turn;
        let socket;
        try { socket = this.open(this.url); } catch { return this.dropped(turn); }
        this.socket = socket;
        socket.onopen = () => { if (turn === this.turn) this.put({ t: "hello", v: VERSION, room: this.code, token: this.token }); };
        socket.onmessage = ({ data }) => { if (turn === this.turn) this.got(data); };
        socket.onclose = () => this.dropped(turn);
        socket.onerror = () => {};
        this.last = this.now();
        const watch = () => {
            if (turn !== this.turn) return;
            if (this.now() - this.last < DEAD) return this.later(watch, DEAD / 3);
            this.dropped(turn);
            this.hang(socket);
        };
        this.later(watch, DEAD / 3);
    }

    dropped(turn) {
        if (turn !== this.turn || this.stage === "out") return;
        this.turn++;
        if (!this.id && this.tries >= FIRST - 1) return this.over("unreachable");
        if (this.tries >= TRIES.length) return this.over("lost");
        const again = this.turn;
        this.stage = "lost";
        this.tell("lost");
        this.later(() => { if (again === this.turn && this.stage === "lost") this.dial(); }, TRIES[this.tries++]);
    }

    got(data) {
        this.last = this.now();
        const told = typeof data === "string" ? heard(data) : null;
        if (!told) return;
        if (told.t === "bye") { this.over(told.why); this.hang(); }
        else if (told.t === "welcome") {
            // The others know him by another name now, so everything between them starts afresh.
            this.part();
            Object.assign(this, { id: told.id, ice: told.ice, stage: "in", tries: 0 });
            this.tell("in");
        } else if (this.stage !== "in") return;
        else if (told.t === "voices") this.meet(told.voices);
        else if (told.t === "signal") this.friends.get(told.from)?.hear(told.body);
        else {
            this.ice = told.ice;
            // For the next way that is looked for. What works now goes on.
            for (const { pc } of this.friends.values()) try { pc.setConfiguration(this.config); } catch { /* the old one, then */ }
        }
    }

    meet(voices) {
        for (const [id, friend] of this.friends) if (!voices.some(v => v.id === id)) { this.friends.delete(id); friend.close(); }
        for (const voice of voices) if (voice.id !== this.id && !this.friends.has(voice.id)) {
            try { this.friends.set(voice.id, new Friend(this, voice)); } catch (error) { console.warn("voice", error); }
        }
        this.tell("voices", voices.map(v => v.seat));
    }

    put(what) { try { this.socket.send(JSON.stringify(what)); } catch { /* closing: the drop is dealt with when it comes */ } }
    say(t, more) { if (this.stage === "in") this.put({ t, ...more }); }
    hang(socket = this.socket) { try { socket?.close(); } catch { /* it is gone already */ } }

    part() {
        const { friends } = this;
        this.friends = new Map();
        for (const friend of friends.values()) friend.close();
    }

    over(why) {
        this.stage = "out";
        this.turn++;
        this.part();
        this.tell("out", why);
    }

    leave() {
        if (this.stage === "out") return;
        this.stage = "out";
        this.turn++;
        this.part();
        this.hang();
    }
}
