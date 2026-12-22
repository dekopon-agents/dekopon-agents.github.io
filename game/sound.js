// Short plucked notes over a walking bass, with an offbeat slap echo.
export function soundtrack(context, mute) {
    if (!context) {
        mute.disabled = true;
        mute.textContent = "No audio";
        return { play() {}, tick() {}, pause() {} };
    }
    const bus = context.createGain();
    bus.connect(context.destination);
    let paused = false;
    function volume() {
        bus.gain.value = muted() || paused ? 0 : 0.16;
    }
    const muted = () => mute.getAttribute("aria-pressed") === "true";
    volume();
    mute.addEventListener("click", () => {
        volume();
        context.resume().catch(() => {});
    });
    function note(midi, duration, type, gain, delay = 0) {
        if (muted() || paused) return;
        const osc = context.createOscillator();
        const amp = context.createGain();
        const t = context.currentTime + delay;
        osc.type = type;
        osc.frequency.value = 440 * 2 ** ((midi - 69) / 12);
        amp.gain.setValueAtTime(0, t);
        amp.gain.linearRampToValueAtTime(gain, t + .004);
        amp.gain.exponentialRampToValueAtTime(.001, t + duration);
        osc.connect(amp).connect(bus);
        osc.start(t);
        osc.stop(t + duration);
    }
    let beat = 0;
    let next = 0;
    const riff = [0, 7, 12, 7, 15, 14, 12, 7, 0, 7, 12, 7, 10, 7, 5, 3];
    return {
        pause(value) {
            paused = value;
            volume();
            if (!value) context.resume().catch(() => {});
        },
        play(...notes) {
            notes.forEach((pitch, i) => note(pitch, .14, "square", .4, i * .075));
        },
        tick(stage) {
            if (context.currentTime < next) return;
            const root = [40, 45, 40, 47][Math.floor(beat / 16) % 4];
            const pitch = root + 24 + riff[beat % 16] + stage * 2;
            if (!(beat % 2)) note(root + (beat % 4 ? 7 : 0), .26, "triangle", .85);
            if (beat % 8 !== 7) {
                note(pitch, .12, "square", .14);
                note(pitch, .15, "triangle", .12, .18);
            }
            if (beat % 4 === 2) note(92, .035, "sawtooth", .12);
            next = context.currentTime + [.145, .13, .112][stage];
            beat++;
        }
    };
}
