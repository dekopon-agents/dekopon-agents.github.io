import { build } from "esbuild";
import path from "node:path";

// import source from "worker:./x.js" gives that file and all it needs as text, so that a worker is always the same version as the game that starts it.
export const inlineWorker = {
    name: "inline-worker",
    setup({ onResolve, onLoad }) {
        onResolve({ filter: /^worker:/ }, ({ path: name, resolveDir }) => ({ path: path.join(resolveDir, name.slice(7)), namespace: "worker" }));
        onLoad({ filter: /.*/, namespace: "worker" }, async ({ path: file }) => {
            const { outputFiles: [{ text }], metafile } = await build({ entryPoints: [file], bundle: true, minify: true, write: false, metafile: true, format: "iife", target: "es2022" });
            return { contents: text, loader: "text", watchFiles: Object.keys(metafile.inputs).map(name => path.resolve(name)) };
        });
    }
};
