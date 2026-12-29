import { test, expect } from "@playwright/test";
import { build } from "esbuild";
import { Board } from "../../../scripts/tests/zest/fake-board.mjs";

// Sound without a tap, and addresses that need no lookup on a network that may have none.
test.use({ launchOptions: { args: ["--autoplay-policy=no-user-gesture-required", "--disable-features=WebRtcHideLocalIpsWithMdns"] } });

test("friends hear each other from browser to browser, only while they are near, and again after a dropped line", async ({ context }) => {
    const { outputFiles: [bundle] } = await build({
        stdin: { resolveDir: import.meta.dirname, contents: `
            import { Voice } from "../voice.js";
            window.talk = async seat => {
                // A steady tone for a microphone: Chrome's own pretended one stops the whole page on some Macs.
                const context = new AudioContext(), tone = context.createOscillator(), microphone = context.createMediaStreamDestination();
                tone.connect(microphone);
                tone.start();
                navigator.mediaDevices.getUserMedia = async () => microphone.stream;
                const voice = window.voice = new Voice({ url: "ws://voice.test/play", audio: { context }, changed() {} });
                voice.follow({ code: "K7M2QX", token: String(seat) });
                voice.set({ push: false });
                await voice.start();
            };
            // The loudest that comes out of all the speakers together over half a second.
            window.loudest = async () => {
                const { voice } = window, meter = voice.audio.context.createAnalyser(), data = new Float32Array(meter.fftSize);
                voice.out[0].connect(meter);
                let most = 0;
                for (const until = performance.now() + 500; performance.now() < until;) { meter.getFloatTimeDomainData(data); for (const v of data) most = Math.max(most, Math.abs(v)); await new Promise(done => setTimeout(done, 15)); }
                meter.disconnect();
                return most;
            };
            window.ways = () => [...window.voice.net.friends.values()].map(friend => friend.pc.iceConnectionState);` },
        bundle: true, write: false, format: "iife", target: "es2022"
    });
    const board = new Board(), sockets = [];
    await context.routeWebSocket("ws://voice.test/voice", socket => {
        const end = board.open(text => socket.send(text));
        sockets.push(socket);
        socket.onMessage(text => end.hear(text));
        socket.onClose(() => end.gone());
    });
    const pages = [];
    for (const seat of [0, 1, 2]) {
        const page = await context.newPage();
        await page.goto("/play/");
        await page.addScriptTag({ content: bundle.text });
        await page.evaluate(seat => window.talk(seat), seat);
        pages.push(page);
    }
    const together = async () => { for (const page of pages) await expect.poll(() => page.evaluate(() => window.ways().map(way => way === "completed" ? "connected" : way)), { timeout: 30000 }).toEqual(["connected", "connected"]); };
    const place = (page, spots) => page.evaluate(spots => window.voice.place(new Map(spots)), spots), loudest = page => page.evaluate(() => window.loudest());
    await together();
    const [me, friend] = pages;
    expect(await loudest(me)).toBe(0);
    await place(me, [[1, { gain: 1, pan: 0 }]]);
    await expect.poll(() => loudest(me), { timeout: 20000 }).toBeGreaterThan(0.01);
    // Only the microphone goes out: one sound each way, and the friend's is not among what is sent back.
    expect(await me.evaluate(() => [...window.voice.net.friends.values()].map(({ pc }) => pc.getSenders().map(s => s.track === window.voice.stream.getAudioTracks()[0])))).toEqual([[true], [true]]);
    expect(await me.evaluate(() => [...window.voice.net.friends.values()].every(({ pc }) => /opus/.test(pc.remoteDescription.sdp) && !/stereo=1/.test(pc.remoteDescription.sdp)))).toBe(true);
    await place(me, []);
    await me.waitForTimeout(300);
    expect(await loudest(me)).toBeLessThan(0.001);
    // Muted where he speaks.
    await place(me, [[1, { gain: 1, pan: 0 }]]);
    await friend.evaluate(() => window.voice.mute(true));
    await me.waitForTimeout(500);
    expect(await loudest(me)).toBeLessThan(0.001);
    await friend.evaluate(() => window.voice.mute(false));
    // The way breaks and is found again, begun from both ends at once.
    await Promise.all([me, friend].map(page => page.evaluate(() => { for (const { pc } of window.voice.net.friends.values()) pc.restartIce(); })));
    await together();
    // His socket drops, and he comes back as a new voice.
    await sockets[1].close();
    await expect.poll(() => sockets.length, { timeout: 10000 }).toBe(4);
    await together();
    await place(me, [[1, { gain: 1, pan: 0 }]]);
    await expect.poll(() => loudest(me), { timeout: 20000 }).toBeGreaterThan(0.01);
    await friend.evaluate(() => window.voice.stop());
    await expect.poll(() => me.evaluate(() => window.ways().length)).toBe(1);
});
