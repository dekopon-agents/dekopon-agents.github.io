// What is in a model file: its meshes, materials and vertices.
//   node game/zest/design/tools/glb.mjs game/zest/assets/props/course.glb
import { readFileSync } from "node:fs";
for (const f of process.argv.slice(2)) { const b = readFileSync(f), n = b.readUInt32LE(12), j = JSON.parse(b.subarray(20, 20 + n).toString());
 console.log("==", f.split("/").slice(-2).join("/"), "skins", j.skins?.length ?? 0, "tex", j.textures?.length ?? 0);
 for (const node of j.nodes) if (node.mesh !== undefined) { const m = j.meshes[node.mesh]; console.log("  ", node.name, "skin", node.skin, "scale", node.scale?.map(v=>+v.toFixed(3)), m.primitives.map(p => { const mat = j.materials[p.material]; const t = mat.pbrMetallicRoughness ?? {}; return mat.name + "[" + ["baseColorTexture","metallicRoughnessTexture"].filter(k=>t[k]).map(k=>k[0]).join("") + (mat.normalTexture?"n":"") + (mat.occlusionTexture?"o":"") + "] v" + j.accessors[p.attributes.POSITION].count + (p.targets ? " m" + p.targets.length : ""); }).join(", "), Object.keys(m.primitives[0].attributes).join("/")); } }
