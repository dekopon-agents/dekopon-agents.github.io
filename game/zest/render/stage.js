import * as THREE from "three/webgpu";
import { steps } from "../pace.js";
import { readied } from "./ready.js";
import { shrink } from "./shrink.js";
import { detail } from "./materials.js";
import { Fn, builtinAOContext, cameraPosition, context, dot, exp, float, fog, length, max, mix, mrt, normalView, normalize, output, packNormalToRGB, pass, positionWorld, renderOutput, sample, saturate, screenUV, uniform, unpackRGBToNormal, vec3, vec4 } from "three/tsl";
import { bloom } from "three/addons/tsl/display/BloomNode.js";
import { ssao } from "three/addons/tsl/display/SSAONode.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";

/** Layer for things too distant to need contact shade. */
export const FAR = 1;

export const QUALITY = {
    high: { ratio: 2, samples: 4, refraction: true, occlusion: true, bloom: true, shadow: 2048, rings: [0.35, 2600, 190, 300], wake: 768, span: 84, lead: 0, spray: 1, land: 1, density: 1, reach: 50 },
    medium: { ratio: 1.5, samples: 4, refraction: true, occlusion: false, bloom: true, shadow: 2048, rings: [0.4, 2600, 150, 220], wake: 512, span: 56, lead: 0.6, spray: 0.7, land: 2, density: 0.8, reach: 35 },
    low: { ratio: 1, samples: 0, refraction: false, occlusion: false, bloom: false, shadow: 0, rings: [0.5, 2600, 100, 140], wake: 384, span: 54, lead: 0.6, spray: 0.4, land: 2, density: 0.5, reach: 18, slim: true }
};

/** How much deeper the shade runs than the lights alone would leave it. Studio shots turn it off. */
export const depth = uniform(0.5);

/** Hue-true tone curve: shade deepens except on warm colours, which would turn to mud; full strength up to 0.8, then ease toward white. */
const grade = Fn(([input]) => {
    const c = input.max(0).toVar();
    const grey = dot(c, vec3(0.2126, 0.7152, 0.0722)), warm = saturate(c.r.sub(c.b).div(max(c.r, c.g).max(0.0001)));
    c.assign(mix(vec3(grey), c, 1.15).max(0).mul(grey.max(0.0001).div(0.5).min(1).pow(depth.mul(warm.mul(-0.75).add(1)))));
    const peak = max(max(c.r, c.g), max(c.b, 0.0001)).toVar();
    const eased = peak.lessThan(0.8).select(peak, float(1).sub(float(0.04).div(peak.sub(0.6).max(0.2))));
    c.mulAssign(eased.div(peak));
    return mix(c, vec3(eased), float(1).sub(float(1).div(peak.sub(eased).mul(0.10).add(1))));
});

export class Stage {
    constructor(canvas, quality = "high", { webgl = false } = {}) {
        this.quality = { ...QUALITY[quality] };
        this.level = quality;
        detail.full = quality !== "low";
        this.renderer = new THREE.WebGPURenderer({ canvas, forceWebGL: webgl, powerPreference: "high-performance" });
        this.renderer.toneMapping = THREE.NoToneMapping;
        this.renderer.shadowMap.enabled = this.quality.shadow > 0;
        this.renderer.shadowMap.type = THREE.PCFShadowMap;
        this.scene = new THREE.Scene();
        this.camera = new THREE.PerspectiveCamera(50, 16 / 9, 0.12, 4000);
        this.camera.layers.enable(FAR);
        this.loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
        this.textures = new THREE.TextureLoader();
        this.cache = new Map();
        if (this.quality.refraction || this.quality.occlusion) {
            // What stands in and under the water, drawn small before anything else: the sea is looked through into this
            // and contact shade is worked out from it. Reading it back from the main pass would stop that pass three times over.
            const beneath = this.beneath = pass(this.scene, this.camera, { samples: 0 });
            beneath.transparent = false;
            beneath.setResolutionScale(0.5);
            if (this.quality.refraction) this.quality.refraction = { color: beneath.getTextureNode(), depth: beneath.getTextureNode("depth") };
        }
        this.murk = uniform(0.0016);
        // At sunset far hills go purple against the glow instead of glowing with it.
        this.mist = uniform(new THREE.Color());
        this.misty = uniform(0);
        this.scale = 1;
        /** Drawing at twice the size keeps a laptop's GPU busy, so that is left for people who ask for it. */
        this.sharpest = Infinity;
        this.steps = steps(this.quality);
    }

    /** Give up the next thing on the list while playing, without rebuilding a material. Says what it was, or false when there is nothing left. half is for whoever keeps the beat. */
    ease() {
        const step = this.steps.shift();
        if (!step) return false;
        if (step.sharp) { this.scale = step.sharp; this.resize(...this.size); }
        // One last pass at no strength leaves the shade blank; render() then stops drawing it.
        if (step.occlusion === false) this.occlusion.intensity.value = 0;
        if (step.bloom === false) this.finish(this.plain);
        return step;
    }

    finish(color) {
        this.pipeline.outputNode = renderOutput(vec4(grade(color.rgb), 1));
        this.pipeline.needsUpdate = true;
    }

    async init() {
        await this.renderer.init();
        this.ready = readied(this.renderer, this.scene);
        const { scene, camera, quality, beneath } = this;
        // Nothing reads the separate samples afterwards, so they never have to leave the GPU's own tile memory.
        const main = pass(scene, camera, { samples: quality.samples, storeMultisampledColorBuffer: false, storeMultisampledDepthBuffer: false });
        let color = this.plain = main.getTextureNode();
        if (quality.occlusion) {
            beneath.setMRT(mrt({ output, normal: packNormalToRGB(normalView) }));
            const facing = beneath.getTextureNode("normal");
            beneath.getTexture("normal").type = THREE.UnsignedByteType;
            const shade = this.occlusion = ssao(beneath.getTextureNode("depth"), sample(at => unpackRGBToNormal(facing.sample(at))), camera);
            shade.radius.value = 0.32;
            // Every material that asks for the shade would have it made all over again.
            const setup = shade.setup;
            let made = null;
            shade.setup = builder => made ??= setup.call(shade, builder);
            main.contextNode = builtinAOContext(shade.getTextureNode().sample(screenUV).r);
        } else if (beneath) main.contextNode = context({ beneath: beneath.getTextureNode() });
        if (quality.bloom) {
            const glow = this.bloom = bloom(color, 0.16, 0.55, 0.92);
            // A quarter of the size instead of half: each blur then reaches twice as far, so its weight goes to the next one down.
            glow.setResolutionScale(0.25);
            glow.bloomTintColors = [2.04, 1.03, 1.03, 1.03, 0].map(share => new THREE.Vector3(share, share, share));
            color = color.add(glow);
        }
        this.pipeline = new THREE.RenderPipeline(this.renderer);
        this.pipeline.outputColorTransform = false;
        this.finish(color);
        return this;
    }

    /** Distant land melts into the sky behind it, as the water does. */
    haze(sky, { haze, mist, shade }) {
        this.murk.value = haze;
        depth.value = shade;
        this.mist.value.set(mist ?? "#000000");
        this.misty.value = mist ? 0.7 : 0;
        if (this.scene.fogNode) return;
        const away = positionWorld.sub(cameraPosition), far = length(away);
        const low = sky.color(normalize(vec3(away.x, far.mul(0.012), away.z)));
        this.scene.fogNode = fog(mix(low, this.mist, this.misty), exp(far.mul(this.murk.negate())).oneMinus().mul(0.85));
    }

    resize(width, height, ratio = devicePixelRatio) {
        this.size = [width, height, ratio];
        const sharp = Math.min(ratio, this.quality.ratio, this.sharpest);
        this.renderer.setPixelRatio(sharp * this.scale);
        // On a plain screen the small picture's steps would show in the foam.
        this.beneath?.setResolutionScale(sharp < 1.25 ? 1 : 0.5);
        this.renderer.setSize(width, height, false);
        this.camera.aspect = width / height;
        this.camera.updateProjectionMatrix();
    }

    model(path) {
        if (!this.cache.has(path)) this.cache.set(path, this.loader.loadAsync("/assets/zest/" + path + ".glb").then(
            async gltf => {
                if (this.quality.slim) await shrink(gltf);
                this.loaded?.();
                return gltf;
            },
            // A failed download is asked for again next time.
            error => { this.cache.delete(path); throw error; }));
        return this.cache.get(path);
    }

    async texture(name, { color = false, repeat = true } = {}) {
        const map = await this.textures.loadAsync("/assets/zest/tex/" + name + ".webp");
        map.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        if (repeat) map.wrapS = map.wrapT = THREE.RepeatWrapping;
        map.anisotropy = 8;
        this.loaded?.();
        return map;
    }

    render() {
        this.ready.turn();
        this.pipeline.render();
        if (this.occlusion?.intensity.value === 0) this.occlusion.updateBeforeType = "none";
    }
}
