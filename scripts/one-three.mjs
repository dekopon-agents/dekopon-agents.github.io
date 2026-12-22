// three's add-ons import "three", which would bundle the old WebGL renderer beside the WebGPU one.
export const oneThree = {
    name: "one-three",
    setup: ({ onResolve, resolve }) => onResolve({ filter: /^three$/ }, ({ resolveDir, kind }) => resolve("three/webgpu", { resolveDir, kind }))
};
