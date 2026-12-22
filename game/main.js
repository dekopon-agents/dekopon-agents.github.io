import Phaser from "phaser";
import { makeDeke, render } from "./draw.js";
import { soundtrack } from "./sound.js";
import { course, names, platforms, cards, evaluate, pipe, validPipe, sandbox, run, canMerge, bestTime, score } from "./rules.js";

const byId = id => document.getElementById(id);
const field = byId("field");
const panel = byId("panel");
const pause = byId("pause");
const pad = byId("pad");
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
const touch = matchMedia("(pointer: coarse), (max-width: 720px)");
const keys = { ArrowLeft: "Left", KeyA: "Left", ArrowRight: "Right", KeyD: "Right",
    Space: "Jump", ShiftLeft: "Dash", ShiftRight: "Dash", Enter: "Use" };

const scenes = [
    ["left top", "8% 9%", "One PR. Two approvals. Surf into the pipeline.", "Shell Surf"],
    ["right top", "65% 17%", "“Can you review this?”\n“Sure. One more round.”", "Next"],
    ["left bottom", "92% 27%", "The whole office entered the tournament. Find Jo and Kit.", "Review Rooftop"],
    ["right bottom", "91% 13%", "Kit finishes the final. Your request is on screen.", "Show review"]
];
const instructions = [
    "Move right. Jump the gaps. Collect all three stdout fragments.",
    "Jump over the red stderr spikes. Flags save your place.",
    "Wide gap? Jump at the edge, then dash in midair.",
    "Beat the rising 124 deadline. Credentials stay in the Broker vault.",
    "Use the smallest grant that gets the job done.",
    "Wider grants add alarms to the next stretch.",
    "Clear the final check before the lava rises.",
    "Jump over flying controllers and popcorn. Deliver Jo’s request.",
    "Jo is at the last desk. Catch them between rounds.",
    "Tournament finals! Deliver the request to Kit’s inbox.",
    "One more LGTM. Reach Kit before the next round."
];

function bindInput(scene) {
    const down = scene.down = new Set();
    function press(key) {
        if (scene.mode !== "play") return;
        down.add(key);
        if (key === "Jump") scene.jumpBuffer = .14;
        if (key === "Dash") scene.tryDash();
        if (key === "Use") scene.interact();
    }
    document.addEventListener("keydown", event => {
        if (event.altKey || event.ctrlKey || event.metaKey) return;
        if (event.code === "Escape" && !pause.hidden) {
            if (!event.repeat) pause.click();
            return;
        }
        if (event.target !== field || !keys[event.code]) return;
        event.preventDefault();
        if (!event.repeat) press(keys[event.code]);
    });
    document.addEventListener("keyup", event => down.delete(keys[event.code]));
    for (const button of pad.children) {
        const key = button.dataset.key;
        button.onpointerdown = event => {
            event.preventDefault();
            button.setPointerCapture(event.pointerId);
            button.classList.add("held");
            press(key);
        };
        button.onlostpointercapture = () => {
            button.classList.remove("held");
            down.delete(key);
        };
        button.onclick = event => {
            if (event.detail === 0) {
                press(key);
                down.delete(key);
            }
        };
    }
    byId("mute").addEventListener("click", () => {
        if (scene.mode === "play") field.focus({ preventScroll: true });
    });
    field.addEventListener("blur", () => down.clear());
    field.onclick = () => field.focus({ preventScroll: true });
    pause.onclick = () => {
        if (scene.mode === "play") scene.menu();
        else if (scene.mode === "pause") scene.resume();
    };
    const hide = () => {
        down.clear();
        if (scene.mode === "play") scene.menu();
        scene.music.pause(document.hidden || scene.mode === "pause");
    };
    window.addEventListener("blur", hide);
    document.addEventListener("visibilitychange", hide);
    touch.onchange = () => { pad.hidden = scene.mode !== "play" || !touch.matches; };
}

class Pipeline extends Phaser.Scene {
    preload() {
        for (const asset of ["levels", "tournament"]) this.load.image(asset, "/assets/game/" + asset + ".webp");
    }

    create() {
        if (!this.textures.exists("levels") || !this.textures.exists("tournament")) {
            this.message("Couldn’t load the artwork. Reload to retry.");
            byId("start").disabled = false;
            byId("start").textContent = "Reload";
            byId("start").onclick = () => location.reload();
            return;
        }
        this.music = soundtrack(this.game.registry.get("audio"), byId("mute"));
        this.clock = 0;
        this.backdrop = this.textures.createCanvas("ocean", 480, 270);
        this.add.image(0, 0, "ocean").setOrigin(0).setScrollFactor(0);
        makeDeke(this);
        this.hero = this.physics.add.sprite(0, 0, "deke0");
        this.hero.body.setSize(22, 38).setOffset(9, 4);
        this.hero.setCollideWorldBounds(true);
        this.physics.world.setBoundsCollision(true, true, false, false);
        this.floor = this.physics.add.staticGroup();
        this.physics.add.collider(this.hero, this.floor);
        bindInput(this);
        byId("title").hidden = true;
        field.hidden = false;
        this.begin();
    }

    get reduced() { return reduced.matches; }

    begin() {
        this.state = run();
        this.story(0, () => this.loadLevel());
    }

    message(text, seconds = 0) {
        byId("hint").textContent = text;
        this.messageTime = seconds;
    }

    show(mode, title, description, choices) {
        this.mode = mode;
        this.physics.pause();
        this.down.clear();
        this.jumpBuffer = 0;
        pad.hidden = true;
        pause.hidden = mode !== "pause";
        pause.textContent = "Resume";
        byId("hud").hidden = true;
        field.tabIndex = -1;
        panel.className = mode;
        panel.replaceChildren();
        if (title) {
            const heading = document.createElement("h2");
            heading.textContent = title;
            panel.append(heading);
        }
        const detail = document.createElement("p");
        detail.textContent = description;
        const buttons = document.createElement("div");
        buttons.className = "choices";
        for (const [label, act] of choices) {
            const button = document.createElement("button");
            button.type = "button";
            button.textContent = label;
            button.onclick = () => act(button, detail);
            if (choices.length === 1) button.className = "primary";
            buttons.append(button);
        }
        panel.append(detail, buttons);
        panel.hidden = false;
        buttons.firstChild.focus({ preventScroll: true });
        this.message("");
    }

    story(frame, next) {
        const [position, light, caption, action] = scenes[frame];
        panel.style.setProperty("--frame", position);
        panel.style.setProperty("--light", light);
        this.music.play(60, 64, 67);
        this.show("story", "", caption, [[action, next]]);
        if (frame === 0 && !this.reduced) {
            panel.animate([{backgroundSize: "100% 100%, 200% 200%"}, {backgroundSize: "100% 100%, 216% 216%"}],
                { duration: 3200, easing: "ease-out", fill: "forwards" });
            panel.querySelector("button").addEventListener("click", () => {
                for (const effect of panel.getAnimations()) effect.cancel();
            }, { once: true });
        }
    }

    menu() {
        this.music.pause(true);
        this.show("pause", "Paused", this.level.task, [
            ["Resume", () => this.resume()],
            ["Restart run", () => { this.music.pause(false); this.begin(); }]
        ]);
    }

    resume() {
        this.mode = "play";
        pause.hidden = false;
        pause.textContent = "Pause";
        panel.hidden = true;
        pad.hidden = !touch.matches;
        byId("hud").hidden = false;
        field.tabIndex = 0;
        field.focus({ preventScroll: true });
        this.music.pause(false);
        this.physics.resume();
        this.message(instructions[this.state.index]);
        this.near = false;
    }

    loadLevel() {
        const i = this.state.index;
        this.level = course[i];
        this.ledges = platforms(i);
        this.mid = Math.floor(this.ledges.length / 2);
        this.saved = false;
        this.items = this.level.pipe ? [1, 3, 5].map((n, id) => ({
            x: this.ledges[n].x+100, y: this.ledges[n].y-23, id
        })) : [];
        const end = this.ledges.at(-1).end;
        this.goal = end - 94;
        this.physics.world.setBounds(0, 0, end, 400);
        this.cameras.main.setBounds(0, 0, end, 270);
        this.floor.clear(true, true);
        this.hazards = [];
        this.ledges.forEach(({ x, y, width, spike }, n) => {
            const platform = this.add.zone(x + width/2, y+14, width, 28);
            this.floor.add(platform);
            platform.body.checkCollision.left = platform.body.checkCollision.right = platform.body.checkCollision.down = false;
            if (!n || spike || n === this.ledges.length-1) return;
            const office = this.level.stage === 2;
            const count = this.state.broad + (office ? (i >= 9 ? 4 : 2) : 0);
            if (this.hazards.length < count && (n%2 || count > 2)) {
                this.hazards.push({ base: x+width/2, floor: y, kind: office ? 1 + this.hazards.length%2 : 0 });
            }
        });
        this.spawn();
        this.resume();
        this.banner = i ? course[i-1].check ? "✓ " + course[i-1].check + " passed" :
            course[i-1].reviewer ? "✓ Jo approved" : i === 1 ? "✓ Pipe ready" : "✓ Access granted" : "";
        this.bannerTime = 1.8;
        byId("stage").textContent = names[this.level.stage];
        byId("progress").textContent = this.level.stage === 2 ? this.state.approvals.size + "/2 LGTM" :
            "Gate " + (i+1) + "/7";
        byId("radius").textContent = "Blast Radius " + this.state.broad;
    }

    spawn() {
        const p = this.ledges[this.saved ? this.mid : 0];
        this.sandbox = sandbox();
        this.hero.body.reset(p.x + 32, p.y - 24);
        this.hero.setVelocity(0).setFlipX(false);
        this.facing = 1;
        this.elapsed = 0;
        this.lava = 270;
        this.dash = this.jumpBuffer = this.coyote = this.stun = 0;
        this.ready = true;
        this.near = false;
    }

    fail(reason) {
        this.music.play(50, 43, 36);
        this.spawn();
        this.message(reason + " · Fresh Wasm sandbox", 2);
    }

    tryDash() {
        if (!this.ready || this.stun > 0) return;
        this.ready = false;
        const direction = Number(this.down.has("Right")) - Number(this.down.has("Left"));
        if (direction) this.facing = direction;
        this.dash = .19;
        this.music.play(69, 76);
    }

    move(dt) {
        const body = this.hero.body;
        const direction = Number(this.down.has("Right")) - Number(this.down.has("Left"));
        this.dash -= dt;
        this.stun -= dt;
        if (this.stun > 0) return;
        if (body.blocked.down || body.touching.down) {
            this.coyote = .09;
            if (this.dash <= 0 && Math.abs(body.velocity.x) <= 112) this.ready = true;
        } else this.coyote -= dt;
        if (this.jumpBuffer > 0 && this.coyote > 0) {
            body.setVelocityY(-310);
            this.coyote = this.jumpBuffer = 0;
            this.music.play(62, 71);
        }
        this.jumpBuffer -= dt;
        if (direction && this.dash <= 0) this.facing = direction;
        const speed = body.velocity.x;
        const step = dt * 1400;
        body.setVelocityX(this.dash > 0 ? this.facing * 370 :
            Phaser.Math.Clamp(direction * 112, speed - step, speed + step));
        this.hero.setFlipX(this.facing < 0);
        this.hero.setTexture(this.dash > 0 ? "deke2" : this.reduced ? "deke0" : "deke"+(Math.floor(this.clock*5)%2));
    }

    update(time, delta) {
        if (this.mode !== "play") return;
        const dt = Math.min(.05, delta/1000);
        this.clock += dt;
        this.bannerTime -= dt;
        this.elapsed += dt;
        this.state.seconds += dt;
        this.music.tick(this.level.stage);
        this.move(dt);
        const body = this.hero.body;
        const x = body.center.x;
        const feet = body.bottom;
        const mid = this.ledges[this.mid];
        if (this.messageTime > 0 && (this.messageTime -= dt) <= 0) this.message(this.level.task);
        if (!this.saved && !this.level.pipe && x >= mid.x+20 && x < mid.end && body.blocked.down) {
            this.saved = true;
            this.message("Checkpoint · " + this.level.task, 2);
            this.music.play(67, 74);
        }
        for (const item of this.items) {
            if (!this.sandbox.fragments.includes(item.id) && Math.abs(item.x-x) < 22 && Math.abs(item.y-body.center.y)<36) {
                this.sandbox.fragments.push(item.id);
                this.message("stdout · " + this.sandbox.fragments.length + "/3", 1);
                this.music.play(76, 83);
            }
        }
        for (const p of this.ledges) {
            if (p.spike && Math.abs(x-p.spike) < 22 && feet > p.y-21 && body.top < p.y) return this.fail("stderr");
        }
        for (const h of this.hazards) {
            h.x = h.base + Math.sin(this.elapsed*3 + h.base) * 9;
            h.y = h.floor - 12 - Math.abs(Math.sin(this.elapsed*4)) * 9;
            if (Math.abs(x-h.x)<18 && Math.abs(body.center.y-h.y)<24) return this.fail(h.kind ? "One more round!" : "Egress alarm");
        }
        if (this.level.stage === 1) {
            this.lava = 270 - Math.max(0, this.elapsed-5) * (3.2 + .25*this.state.broad);
            if (feet > this.lava) return this.fail("124 · Deadline");
        }
        if (feet > 282) return this.fail("127 · Missing provider");
        const near = x >= this.goal-40 && body.blocked.down && this.stun <= 0;
        if (near !== this.near) {
            this.near = near;
            this.message(near ? "Use the terminal · " + this.level.task : this.level.task);
        }
        this.cameras.main.scrollX = Phaser.Math.Clamp(Math.round(x-135), 0, this.ledges.at(-1).end-480);
        render(this);
    }

    interact() {
        if (!this.near) {
            this.message("Reach the terminal on the right · " + this.level.task, 2);
            return;
        }
        if (this.level.pipe) return this.compose();
        if (this.level.reviewer) return this.review();
        const [mode, target, duration] = this.level.grant;
        this.show("grant", this.level.task, mode + " · " + target + " · needs " + duration + "s\nChoose the smallest grant. Credentials stay in the Broker vault.",
            cards(this.state.index).map(card => [card.join("\n") + "s", () => {
                const result = evaluate(this.level.grant, card);
                if (result === "denied") {
                    this.resume();
                    this.hero.body.reset(this.goal - 8, this.ledges.at(-1).y - 21);
                    this.hero.setVelocity(-135, -105);
                    this.stun = .28;
                    this.music.play(58, 48);
                    this.message("126 · Broker denied. Try again.", 2);
                    return;
                }
                this.sandbox.grant = card;
                this.state[result]++;
                if (this.level.check) this.state.checks.add(this.level.check);
                this.advance();
                if (result === "broad" && this.mode === "play") this.message("Blast Radius up · Extra hazards ahead", 3);
            }]));
    }

    compose() {
        if (this.sandbox.fragments.length !== 3) {
            this.message("Missing stdout. Go back for the gold fragments.", 3);
            return;
        }
        const parts = this.sandbox.parts = [];
        this.show("pipe", "Compose a pipe", "Read stdin, keep green results, then emit checks.\ncat reads this stream. It can’t browse the host.",
            [pipe[1], pipe[2], pipe[0]].map(part => [part, (button, detail) => {
                parts.push(part);
                button.disabled = true;
                detail.textContent = parts.join(" | ");
                if (parts.length < pipe.length) return;
                if (validPipe(parts)) return this.advance();
                this.compose();
                this.message("Try again. Start with cat stdin.");
            }]));
    }

    review() {
        const reviewer = this.level.reviewer;
        const respond = () => this.show("review", reviewer + " reviewed the diff", "“LGTM.”",
            [["Collect " + reviewer + "’s LGTM", () => {
                this.state.approvals.add(reviewer);
                if (reviewer === "Jo") return this.advance();
                if (canMerge(this.state)) this.show("merge", "Ready to merge", "Build ✓   Test ✓   Jo ✓   Kit ✓", [["Merge PR #42", () => this.finish()]]);
            }]]);
        if (reviewer === "Kit") this.story(3, respond);
        else respond();
    }

    advance() {
        this.music.play(64, 67, 72);
        this.state.index++;
        if (this.level.check === "Test") this.story(1, () => this.story(2, () => this.loadLevel()));
        else this.loadLevel();
    }

    finish() {
        if (!canMerge(this.state)) return;
        const seconds = Math.ceil(this.state.seconds);
        this.best = Math.min(this.best ?? Infinity, bestTime(seconds));
        this.music.play(60, 64, 67, 72, 76, 79, 84);
        this.show("won", "PR #42 merged!", seconds + "s · Best " + this.best + "s · Score " + score(this.state) +
            "\n" + this.state.narrow + " narrow grants · " + this.state.broad + " broad · 2 checks\n“Finally. Who’s got the next game?”", [["Play again", () => this.begin()]]);
        if (!this.reduced) for (let i=0; i<50; i++) {
            const piece = document.createElement("i");
            piece.style.left = (2*i) + "%";
            piece.style.animationDelay = (-Math.random()*3) + "s";
            piece.style.setProperty("--color", ["#74e9bd", "#ffd66b", "#ff6a3d"][i%3]);
            panel.append(piece);
        }
    }
}

export function start(audio) {
    return new Phaser.Game({
        type: Phaser.CANVAS, width: 480, height: 270, parent: field,
        pixelArt: true, banner: false, autoFocus: false, input: false,
        audio: { noAudio: true }, callbacks: { preBoot: game => game.registry.set("audio", audio) },
        physics: { default: "arcade", arcade: { gravity: { y: 760 } } },
        scene: Pipeline
    });
}
