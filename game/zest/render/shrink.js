/** Pictures no wider than this stay as they are. */
const SMALL = 512;

/** Every picture a model is painted with at half the size: on a small screen nobody sees the rest, and a phone has to hold all of it at once. Where the browser can't, they stay as they are. */
export async function shrink({ scene }) {
    const sources = new Set();
    scene.traverse(o => { for (const m of [o.material].flat()) for (const value of Object.values(m ?? {})) if (value?.isTexture && value.source.data?.width > SMALL) sources.add(value.source); });
    await Promise.all([...sources].map(async source => {
        const { data } = source;
        try {
            source.data = await createImageBitmap(data, { resizeWidth: data.width / 2, resizeHeight: data.height / 2, resizeQuality: "high", premultiplyAlpha: "none", colorSpaceConversion: "none" });
        } catch { return; }
        source.needsUpdate = true;
        data.close?.();
    }));
}
