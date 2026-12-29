import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { Line, heard } from "../../game/zest/net/voice.js";
import { REACH, Voice, placed } from "../../game/zest/voice.js";
import { Board } from "./zest/fake-board.mjs";

const { voice: examples } = JSON.parse(readFileSync("scripts/tests/zest/examples.json", "utf8"));
const settle = async () => { for (let i = 0; i < 40; i++) await new Promise(done => setImmediate(done)); };
const track = () => ({ enabled: true, stopped: false, stop() { this.stopped = true; } });
const microphone = (one = track()) => ({ one, getTracks: () => [one], getAudioTracks: () => [one] });

/** Enough of a connection to get two of them talking, which refuses what a real one would refuse. */
class Peer {
    constructor(config) { Object.assign(this, { config, signalingState: "stable", iceConnectionState: "new", localDescription: null, remoteDescription: null, ways: [], restarts: 0, made: 0 }); }
    addTrack(track) { this.sent = [...this.sent ?? [], track]; this.need(); return { getParameters: () => ({ encodings: [{}] }), setParameters: how => { this.rate = how.encodings[0].maxBitrate; } }; }
    getTransceivers() { return [{}]; }
    setConfiguration(config) { this.config = config; }
    need() { setImmediate(() => this.onnegotiationneeded?.()); }
    restartIce() { this.restarts++; this.need(); }
    async setLocalDescription() {
        await null;
        const type = this.signalingState === "have-remote-offer" ? "answer" : "offer";
        this.localDescription = { type, sdp: type + ++this.made };
        this.signalingState = type === "offer" ? "have-local-offer" : "stable";
        setImmediate(() => this.onicecandidate?.({ candidate: { candidate: "way to " + this.localDescription.sdp } }));
    }
    async setRemoteDescription({ type, sdp }) {
        await null;
        if (type === "answer" && this.signalingState !== "have-local-offer") throw new Error("an answer to nothing");
        this.signalingState = type === "offer" ? "have-remote-offer" : "stable";
        const first = !this.remoteDescription;
        this.remoteDescription = { type, sdp };
        if (first) this.ontrack?.({ track: {}, streams: [{ from: sdp }] });
    }
    async addIceCandidate(way) { if (!this.remoteDescription) throw new Error("too early"); this.ways.push(way.candidate); }
    close() { this.closed = true; }
}

/** One browser's line to a board, with a clock that is moved by hand. */
function line(board, seat, { relay = false, open } = {}) {
    const told = [], peers = [], timers = [], sockets = [], at = { told, peers, sockets, now: 0 };
    at.line = new Line({
        url: "ws://x/voice", relay, now: () => at.now, tell: (...what) => told.push(what), connect: config => { const peer = new Peer(config); peers.push(peer); return peer; },
        later: (work, ms) => timers.push({ work, due: at.now + ms }),
        open: open ?? (() => {
            const socket = { close() { this.end.gone(); }, send(text) { this.end.hear(text); } };
            socket.end = board.open(data => setImmediate(() => socket.onmessage({ data })));
            sockets.push(socket);
            setImmediate(() => socket.onopen());
            return socket;
        })
    });
    at.pass = async ms => {
        const until = at.now + ms;
        for (let next; next = timers.filter(t => t.due <= until).sort((a, b) => a.due - b.due)[0];) { timers.splice(timers.indexOf(next), 1); at.now = next.due; next.work(); await settle(); }
        at.now = until;
    };
    at.stream = microphone();
    at.line.join({ code: "K7M2QX", token: String(seat), stream: at.stream });
    return at;
}
const names = told => told.map(([what]) => what);

test("everything the server says about voice is understood, and nothing else is", () => {
    for (const { name, text } of examples.from_server) assert.deepEqual(heard(JSON.stringify(text)), text, name);
    for (const bad of ["{", "null", "[]", '{"t":"toString"}', '{"t":"voices","voices":[{"id":"a","seat":8}]}', '{"t":"signal","from":"a","seat":0}', '{"t":"welcome","v":1,"id":"a","seat":0,"ice":[{}]}', JSON.stringify({ t: "signal", from: "a", seat: 0, body: "x".repeat(8193) })]) assert.equal(heard(bad), null, bad.slice(0, 60));
});

test("two who begin at once, and a third who comes later, all end up connected", async () => {
    const board = new Board(), all = [line(board, 0), line(board, 1)];
    await settle();
    all.push(line(board, 2));
    await settle();
    for (const { peers, told, stream } of all) {
        assert.equal(peers.length, 2);
        for (const peer of peers) {
            assert.equal(peer.signalingState, "stable");
            assert.ok(peer.remoteDescription && peer.ways.length);
            assert.deepEqual(peer.sent, [stream.one], "the microphone and nothing else");
            assert.equal(peer.rate, 24000);
        }
        assert.equal(names(told).filter(what => what === "heard").length, 2);
    }
    const hello = board.said.find(m => m.t === "hello"), note = board.said.find(m => m.t === "signal");
    assert.deepEqual(Object.keys(hello), Object.keys(examples.from_browser[0].text));
    assert.deepEqual(Object.keys(note), Object.keys(examples.from_browser[1].text));
});

test("whoever goes is hung up on, and whoever comes back starts afresh", async () => {
    const board = new Board(), a = line(board, 0), b = line(board, 1);
    await settle();
    const [socket] = b.sockets, [old] = a.peers;
    // His socket drops: he goes on hearing until he is back under another name.
    socket.end.gone();
    socket.onclose();
    await settle();
    assert.ok(old.closed);
    assert.deepEqual([a.told.at(-2), a.told.at(-1)], [["silent", 1], ["voices", [0]]]);
    assert.equal(b.told.at(-1)[0], "lost");
    assert.ok(!b.peers[0].closed);
    await b.pass(1000);
    await settle();
    assert.ok(b.peers[0].closed);
    assert.equal(b.peers.length, 2);
    for (const { peers } of [a, b]) assert.equal(peers[1].signalingState, "stable");
    // A note from the one he was, still on its way.
    a.sockets[0].onmessage({ data: JSON.stringify({ t: "signal", from: "bbbbbbbb", seat: 1, body: '{"type":"offer","sdp":"late"}' }) });
    await settle();
    assert.notEqual(a.peers[1].remoteDescription.sdp, "late");
    b.line.leave();
    assert.ok(b.peers[1].closed);
    assert.equal(b.line.stage, "out");
});

test("a line on which nothing comes is dead, whatever the socket says", async () => {
    const board = new Board(), a = line(board, 0);
    await settle();
    await a.pass(14000);
    assert.equal(a.sockets.length, 1);
    await a.pass(3000);
    assert.equal(a.sockets.length, 2);
    assert.deepEqual(names(a.told), ["in", "voices", "lost", "in", "voices"]);
});

test("a way that fails is looked for again, less and less often, and a new password goes to every connection", async () => {
    const board = new Board(), a = line(board, 0, { relay: true }), b = line(board, 1);
    await settle();
    const [peer] = a.peers, fail = () => { peer.iceConnectionState = "failed"; peer.oniceconnectionstatechange(); };
    assert.equal(peer.config.iceTransportPolicy, "relay");
    assert.equal(b.peers[0].config.iceTransportPolicy, "all");
    fail();
    await a.pass(0);
    fail();
    await a.pass(1000);
    assert.equal(peer.restarts, 1);
    await a.pass(1000);
    assert.equal(peer.restarts, 2);
    assert.equal(b.peers[0].signalingState, "stable");
    const { text } = examples.from_server.find(e => e.name === "a new password");
    a.sockets[0].onmessage({ data: JSON.stringify(text) });
    assert.deepEqual(peer.config, { iceServers: text.ice, iceTransportPolicy: "relay" });
});

test("no voice on the server is found out after three tries, and a refusal at once", async () => {
    let tries = 0;
    const none = line(null, 0, { open: () => { tries++; const socket = { close() {}, send() {} }; setImmediate(() => socket.onclose()); return socket; } });
    await settle();
    await none.pass(10000);
    assert.equal(tries, 3);
    assert.deepEqual(none.told.at(-1), ["out", "unreachable"]);
    const refused = line(new Board(), "nobody");
    await settle();
    await refused.pass(60000);
    assert.deepEqual(refused.told, [["out", "no_seat"]]);
    assert.equal(refused.sockets.length, 1);
});

test("whatever a friend sends, the line goes on", async context => {
    context.mock.method(console, "warn", () => {});
    const board = new Board(), a = line(board, 0), b = line(board, 1);
    await settle();
    for (const body of ["", "{", "null", "7", "{}", '{"sdp":"x"}', '{"type":"answer","sdp":"x"}', '{"candidate":7}', '{"type":"pranswer","sdp":""}']) b.line.say("signal", { to: "aaaaaaaa", body });
    await settle();
    assert.equal(a.line.stage, "in");
    b.line.leave();
    await settle();
    line(board, 2);
    await settle();
    assert.equal(a.peers.at(-1).signalingState, "stable");
});

test("a voice is as loud as it is near, and on the side where it is drawn", () => {
    const ear = { x: 0, y: 0, z: 0 }, eye = { x: 0, y: 2, z: 6 }, right = { x: 1, y: 0, z: 0 }, at = (x, z, y = 0) => placed({ ear, eye, right }, { x, y, z });
    assert.equal(at(0, 0).gain, 1);
    assert.equal(at(REACH / 2, 0).gain, 0.25);
    assert.equal(at(REACH, 0).gain, 0);
    assert.equal(at(500, 0).gain, 0);
    assert.equal(at(0, -20).pan, 0);
    assert.ok(at(20, 6, 2).pan === 1 && at(-20, 6, 2).pan === -1);
    // Within a metre of the camera it doesn't leap from one ear to the other.
    assert.ok(Math.abs(at(0.1, 6, 2).pan - 0.1) < 1e-9);
    assert.ok(at(3, -3).pan > 0 && at(3, -3).pan < 0.5);
});

/** His voice with nobody else's, on a page that is only pretended. */
function page(context, ask) {
    const asked = [], changes = [], joined = [];
    const real = Object.getOwnPropertyDescriptor(globalThis, "navigator");
    Object.defineProperty(globalThis, "navigator", { configurable: true, value: { mediaDevices: { getUserMedia: how => { asked.push(how); return ask(); } } } });
    context.after(() => Object.defineProperty(globalThis, "navigator", real));
    const audio = {}, voice = new Voice({ url: "ws://x/play", audio, changed: why => changes.push([voice?.state, why]), line: how => ({ how, join: what => joined.push(what), follow() {}, leave() { this.left = true; } }) });
    voice.follow({ code: "K7M2QX", token: "0" });
    return { voice, asked, changes, joined };
}

test("the microphone is asked for when he says so and not before, and let go when he is done", async context => {
    const stream = microphone(), { voice, asked, joined } = page(context, async () => stream);
    assert.equal(asked.length, 0);
    await voice.start();
    assert.deepEqual(asked, [{ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 }, video: false }]);
    assert.equal(voice.net.how.url, "ws://x/voice");
    assert.deepEqual(joined, [{ code: "K7M2QX", token: "0", stream }]);
    const { net } = voice;
    voice.stop();
    assert.ok(stream.one.stopped && net.left && !voice.on);
});

test("a microphone he refuses, or grants too late, leaves nothing on", async context => {
    const refused = page(context, async () => { throw Object.assign(new Error(), { name: "NotAllowedError" }); });
    await refused.voice.start();
    assert.deepEqual(refused.changes.at(-1), ["off", "denied"]);
    assert.equal(refused.joined.length, 0);
    let grant;
    const stream = microphone(), late = page(context, () => new Promise(done => { grant = done; })), started = late.voice.start();
    late.voice.stop();
    grant(stream);
    await started;
    assert.ok(stream.one.stopped);
    assert.equal(late.joined.length, 0);
});

test("nothing leaves the microphone unless he means it to", async context => {
    const stream = microphone(), { one } = stream, { voice } = page(context, async () => stream);
    await voice.start();
    // Push to talk: only while it is held, and a tap mutes nothing.
    assert.equal(one.enabled, false);
    voice.hands(true, true);
    assert.equal(one.enabled, true);
    voice.hands(false);
    assert.equal(one.enabled, false);
    // Open: always, until he taps, hides the page or is muted.
    voice.set({ push: false });
    assert.equal(one.enabled, true);
    voice.hands(true, true);
    assert.equal(one.enabled, false);
    voice.hands(false);
    voice.hands(true, true);
    assert.equal(one.enabled, true);
    voice.wake(false);
    assert.equal(one.enabled, false);
    voice.wake(true);
    assert.equal(one.enabled, true);
    // Held as the course changes: he has to press again.
    voice.set({ push: true });
    voice.hands(true);
    voice.hush();
    assert.equal(one.enabled, false);
});

test("a friend he has muted stays so, and whoever sits there next is heard", () => {
    const voice = new Voice({ url: "ws://x/play", audio: { context: { currentTime: 0 } }, changed() {} }), said = [], param = name => ({ setTargetAtTime: (value, at, ease) => said.push([name, value, ease]) });
    voice.speakers.set(1, { gain: { gain: param("gain") }, pan: { pan: param("pan") } });
    const near = new Map([[1, { gain: 0.5, pan: -1 }]]), gain = spots => { said.length = 0; voice.place(spots); return said.find(([name]) => name === "gain").slice(1); };
    const [, slow] = gain(near), [, quick] = gain(new Map());
    assert.ok(quick < slow, "cut off, not faded");
    voice.silence(1, true);
    voice.here([0, 1]);
    assert.equal(gain(near)[0], 0);
    voice.here([0]);
    assert.equal(gain(near)[0], 0.5);
});
