import * as THREE from "three/webgpu";
import { vec4 } from "three/tsl";
import { Stage } from "./render/stage.js";
import { Sky, DAY, GOLDEN, DUSK, STUDIO } from "./render/sky.js";
import { SeaNodes, Water, WATERS } from "./render/water.js";
import { Breaker } from "./render/breaker.js";
import { Wake } from "./render/wake.js";
import { Spray } from "./render/spray.js";
import { CRAFT_SCALE, Deke } from "./render/deke.js";
import { dressAll } from "./render/materials.js";
import { Sea } from "./sim/waves.js";

export class Game {
    constructor(canvas, options = {}) {
        this.stage = new Stage(canvas, options.quality ?? "high", options);
        this.time = 0;
        this.manual = Boolean(options.manual);
    }

    async load() {
        const { stage } = this;
        await stage.init();
        const [water, foam, lip, caustics, sheet, day, dusk] = await Promise.all([
            stage.texture("water"), stage.texture("foam"), stage.texture("lip", { color: true }), stage.texture("caustics"), stage.texture("spray", { color: true, repeat: false }),
            stage.texture("clouds-day", { color: true, repeat: false }), stage.texture("clouds-dusk", { color: true, repeat: false })
        ]);
        this.sheets = { day, dusk };
        this.sky = new Sky(stage.scene);
        this.sky.light.shadow.mapSize.setScalar(stage.quality.shadow);
        this.seaNodes = new SeaNodes();
        this.wake = new Wake(stage.renderer, stage.quality.wake);
        this.water = new Water({ nodes: this.seaNodes, sky: this.sky, maps: { water, foam, caustics }, wake: this.wake, quality: stage.quality });
        this.breaker = new Breaker({ nodes: this.seaNodes, sky: this.sky, maps: { water, foam, lip }, colors: this.water.colors });
        stage.scene.add(this.water.mesh, this.breaker.mesh);
        this.spray = new Spray({ sheet, scale: stage.quality.spray });
        this.spray.add(stage.scene);

        const [body, craft, ...clothes] = await Promise.all(["deke", "craft/zest-runner", "wear/rash-guard", "wear/board-shorts", "wear/water-shoes", "wear/shades", "wear/peel-jacket"].map(name => stage.model(name)));
        this.deke = new Deke(body);
        this.deke.wear("torso", clothes[0]);
        this.deke.wear("waist", clothes[1]);
        this.deke.wear("feet", clothes[2]);
        this.deke.wear("eyewear", clothes[3]);
        this.deke.wear("jacket", clothes[4]);
        this.craft = dressAll(craft.scene);
        this.craft.scale.setScalar(CRAFT_SCALE);
        this.rider = new THREE.Group();
        this.rider.add(this.craft, this.deke.root);
        stage.scene.add(this.rider);
        this.setSea({ swells: [{ toward: 20, length: 26, height: 0.7, sharp: 1.8 }, { toward: -35, length: 13, height: 0.35, sharp: 1.6 }, { toward: 75, length: 7, height: 0.14, sharp: 1.5 }] });
        this.setLook(DAY, WATERS.bright);
        return this;
    }

    setSea(waves, depthAt) {
        this.sea = new Sea(waves, depthAt);
        this.seaNodes.load(this.sea.waves);
    }

    setLook(sky, water, tall = 1) {
        this.sky.apply(sky, this.sheets, this.stage.renderer);
        this.water.apply(water, tall);
    }

    update(dt) {
        this.time += dt;
        this.director?.(dt);
        const { stage: { camera }, sea } = this;
        this.seaNodes.update(sea, this.time);
        this.wake.update(dt, this.rider.position.x, this.rider.position.z);
        this.spray.update(dt, (x, z) => sea.height(x, z, this.time));
        this.sky.follow(this.rider.position, camera);
        this.water.update(camera, this.sky);
        this.breaker.update(sea.waves);
        this.breaker.shed(this.spray, sea, this.time, camera, dt * 60 * 3 * this.stage.quality.spray);
    }

    /** Deke alone on a plain backdrop, for the wardrobe and the turnaround boards. */
    poseStudio({ yaw = 0, craft = false, backdrop = "#fdf0e2" } = {}) {
        const { stage: { camera, scene }, rider, deke } = this;
        this.setLook(STUDIO, WATERS.bright);
        this.water.mesh.visible = this.breaker.mesh.visible = this.sky.clouds.visible = false;
        this.breaker.update = () => {};
        const flat = new THREE.Color(backdrop);
        scene.backgroundNode = vec4(flat.r, flat.g, flat.b, 1);
        rider.position.set(0, 0, 0);
        rider.rotation.set(0, yaw * Math.PI / 180, 0);
        this.craft.visible = craft;
        deke.relax();
        camera.fov = 20;
        camera.position.set(0, 0.95, 5.6);
        camera.lookAt(0, 0.793, 0);
        camera.updateProjectionMatrix();
        for (let i = 0; i < 2; i++) this.update(1 / 60);
    }

    /** The poster: Deke bursting off a wave at golden hour. */
    poseKeyArt() {
        const { stage: { camera }, rider, deke, spray, wake } = this;
        this.setLook(GOLDEN, WATERS.bright, 1.0);
        const every = 26, speed = 7;
        this.setSea({
            swells: [{ toward: 250, length: 17, height: 0.55, sharp: 1.9 }, { toward: 300, length: 8, height: 0.26, sharp: 1.7 }, { toward: 215, length: 4.3, height: 0.12, sharp: 1.5 }, { toward: 275, length: 30, height: 0.3, sharp: 1.6 }],
            roller: { x: 4.4, z: -8, toward: 270, height: 3.3, width: 60, crest: 3.4, every, speed }
        });
        this.time = every / 2 - 50 / 60;
        rider.position.set(0.34, 0.24, 0);
        rider.rotation.set(-0.26, -0.84, -0.16, "YXZ");
        deke.face("laugh");
        deke.ride({ crouch: 0.10, lean: 0.12, look: 0.42, nod: 0.10, time: 0 });
        deke.flutter(0.01, 30, 30, 0, 0.7);
        camera.fov = 33;
        camera.position.set(-0.06, 0.66, 3.75);
        camera.rotation.set(0.095, 0, 0);
        camera.updateProjectionMatrix();
        for (let i = 0; i < 50; i++) this.update(1 / 60);
    }

    render() { this.stage.render(); }

    run() {
        let last = performance.now();
        this.stage.renderer.setAnimationLoop(now => {
            if (this.manual) return;
            this.update(Math.min(0.05, (now - last) / 1000));
            last = now;
            this.render();
        });
    }
}

export const LOOKS = { DAY, GOLDEN, DUSK, WATERS };

export async function start({ canvas, ...options }) {
    const game = await new Game(canvas, options).load();
    const fit = () => game.stage.resize(canvas.clientWidth, canvas.clientHeight);
    addEventListener("resize", fit);
    fit();
    game.run();
    return game;
}
