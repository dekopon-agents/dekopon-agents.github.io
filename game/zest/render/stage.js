import * as THREE from "three/webgpu";
import { Fn, builtinAOContext, dot, float, max, mix, mrt, normalView, packNormalToRGB, pass, renderOutput, sample, saturate, screenUV, smoothstep, unpackRGBToNormal, vec3, vec4 } from "three/tsl";
import { bloom } from "three/addons/tsl/display/BloomNode.js";
import { ssao } from "three/addons/tsl/display/SSAONode.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";

export const QUALITY = {
    high: { ratio: 2, samples: 4, refraction: true, occlusion: true, bloom: true, shadow: 2048, rings: [0.35, 2600, 190, 300], wake: 768, spray: 1 },
    medium: { ratio: 1.5, samples: 4, refraction: true, occlusion: false, bloom: true, shadow: 2048, rings: [0.4, 2600, 150, 220], wake: 512, spray: 0.7 },
    low: { ratio: 1, samples: 0, refraction: false, occlusion: false, bloom: false, shadow: 1024, rings: [0.5, 2600, 100, 140], wake: 256, spray: 0.4 }
};

/** Hue-true tone curve: colours keep full strength up to 0.8, then ease toward white. */
const grade = Fn(([input]) => {
    const c = input.max(0).toVar();
    const grey = dot(c, vec3(0.2126, 0.7152, 0.0722));
    c.assign(mix(vec3(grey), c, 1.10).max(0));
    const peak = max(max(c.r, c.g), max(c.b, 0.0001)).toVar();
    const eased = peak.lessThan(0.8).select(peak, float(1).sub(float(0.04).div(peak.sub(0.6).max(0.2))));
    c.mulAssign(eased.div(peak));
    return mix(c, vec3(eased), float(1).sub(float(1).div(peak.sub(eased).mul(0.10).add(1))));
});

export class Stage {
    constructor(canvas, quality = "high", { webgl = false } = {}) {
        this.quality = QUALITY[quality];
        this.level = quality;
        this.renderer = new THREE.WebGPURenderer({ canvas, forceWebGL: webgl, antialias: this.quality.samples > 0, powerPreference: "high-performance" });
        this.renderer.toneMapping = THREE.NoToneMapping;
        this.renderer.shadowMap.enabled = true;
        this.renderer.shadowMap.type = THREE.PCFShadowMap;
        this.scene = new THREE.Scene();
        this.camera = new THREE.PerspectiveCamera(50, 16 / 9, 0.12, 4000);
        this.loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
        this.textures = new THREE.TextureLoader();
        this.cache = new Map();
    }

    async init() {
        await this.renderer.init();
        const { scene, camera, quality } = this;
        const main = pass(scene, camera, { samples: quality.samples });
        let color = main.getTextureNode();
        if (quality.occlusion) {
            const before = pass(scene, camera, { type: THREE.UnsignedByteType });
            before.transparent = false;
            before.setMRT(mrt({ output: packNormalToRGB(normalView) }));
            const normals = sample(at => unpackRGBToNormal(before.getTextureNode().sample(at)));
            const shade = this.occlusion = ssao(before.getTextureNode("depth"), normals, camera);
            shade.radius.value = 0.32;
            main.contextNode = builtinAOContext(shade.getTextureNode().sample(screenUV).r);
        }
        if (quality.bloom) color = color.add(bloom(color, 0.16, 0.55, 0.92));
        this.pipeline = new THREE.RenderPipeline(this.renderer);
        this.pipeline.outputColorTransform = false;
        this.pipeline.outputNode = renderOutput(vec4(grade(color.rgb), 1));
        return this;
    }

    resize(width, height, ratio = devicePixelRatio) {
        this.renderer.setPixelRatio(Math.min(ratio, this.quality.ratio));
        this.renderer.setSize(width, height, false);
        this.camera.aspect = width / height;
        this.camera.updateProjectionMatrix();
    }

    model(path) {
        if (!this.cache.has(path)) this.cache.set(path, this.loader.loadAsync("/assets/zest/" + path + ".glb"));
        return this.cache.get(path);
    }

    async texture(name, { color = false, repeat = true } = {}) {
        const map = await this.textures.loadAsync("/assets/zest/tex/" + name + ".webp");
        map.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        if (repeat) map.wrapS = map.wrapT = THREE.RepeatWrapping;
        map.anisotropy = 8;
        return map;
    }

    render() { this.pipeline.render(); }
}
