"""Modelling kit for Zest Coast: distance-field shapes, bakeable materials, skin weights and GLB export.

Blender space is Z-up with models facing -Y. The exporter turns that into glTF's Y-up, facing +Z.
One unit is one metre; Deke stands 1.5 of them to the top of his crown.
"""
import math
import subprocess
from pathlib import Path

import bpy
import numpy as np
from skimage.measure import marching_cubes

ASSETS = Path(__file__).resolve().parent.parent / "assets"


# --- distance fields -------------------------------------------------------------------------

def vec(*values):
    return np.array(values, dtype=np.float32)


def length(p):
    return np.sqrt(np.einsum("...i,...i->...", p, p))


def ellipsoid(center, radii):
    center, radii = vec(*center), vec(*radii)

    def field(p):
        q = p - center
        a = length(q / radii)
        b = length(q / (radii * radii))
        return a * (a - 1) / np.maximum(b, 1e-6)
    return field


def sphere(center, radius):
    center = vec(*center)
    return lambda p: length(p - center) - radius


def cone(a, b, ra, rb):
    """A capsule whose radius runs from ra at a to rb at b."""
    a, b = vec(*a), vec(*b)
    axis = b - a
    size = float(axis @ axis) or 1e-9

    def field(p):
        t = np.clip(((p - a) @ axis) / size, 0, 1)
        return length(p - a - t[..., None] * axis) - (ra + (rb - ra) * t)
    return field


def tube(points, radii, k=0.01):
    if np.isscalar(radii):
        radii = [radii] * len(points)
    return union(*[cone(points[i], points[i + 1], radii[i], radii[i + 1]) for i in range(len(points) - 1)], k=k)


def box(center, half, r=0.0, rot=None):
    center, half = vec(*center), vec(*half)
    turn = None if rot is None else rotation(*rot)

    def field(p):
        q = p - center
        if turn is not None:
            q = q @ turn
        q = np.abs(q) - (half - r)
        return length(np.maximum(q, 0)) + np.minimum(q.max(-1), 0) - r
    return field


def cylinder(center, radius, half, r=0.0, rot=None):
    center = vec(*center)
    turn = None if rot is None else rotation(*rot)

    def field(p):
        q = p - center
        if turn is not None:
            q = q @ turn
        d = np.stack([np.hypot(q[..., 0], q[..., 1]) - (radius - r), np.abs(q[..., 2]) - (half - r)], -1)
        return length(np.maximum(d, 0)) + np.minimum(d.max(-1), 0) - r
    return field


def torus(center, major, minor, rot=None, squash=(1, 1)):
    center = vec(*center)
    turn = None if rot is None else rotation(*rot)

    def field(p):
        q = p - center
        if turn is not None:
            q = q @ turn
        ring = np.hypot(q[..., 0] / squash[0], q[..., 1] / squash[1]) - major
        return np.hypot(ring, q[..., 2]) - minor
    return field


def plane(point, normal):
    """Negative on the side the normal points away from."""
    point, normal = vec(*point), vec(*normal)
    normal = normal / np.linalg.norm(normal)
    return lambda p: (p - point) @ normal


def smin(a, b, k):
    if k <= 0:
        return np.minimum(a, b)
    h = np.maximum(k - np.abs(a - b), 0) / k
    return np.minimum(a, b) - h * h * k * 0.25


def union(*fields, k=0.0):
    def field(p):
        d = fields[0](p)
        for f in fields[1:]:
            d = smin(d, f(p), k)
        return d
    return field


def cut(field, *tools, k=0.0):
    def result(p):
        d = field(p)
        for tool in tools:
            d = -smin(-d, tool(p), k)
        return d
    return result


def both(*fields, k=0.0):
    def field(p):
        d = -fields[0](p)
        for f in fields[1:]:
            d = smin(d, -f(p), k)
        return -d
    return field


def shell(field, thickness):
    return lambda p: np.abs(field(p)) - thickness


def grow(field, amount):
    return lambda p: field(p) - amount


def warp(field, amount, scale, seed=0):
    """Push a surface in and out with smooth noise."""
    return lambda p: field(p) - amount * noise(p * scale + seed)


def mirror(field):
    """Copy the +X half to -X."""
    def result(p):
        q = p.copy()
        q[..., 0] = np.abs(q[..., 0])
        return field(q)
    return result


def turned(field, center, rot):
    center, turn = vec(*center), rotation(*rot)
    return lambda p: field((p - center) @ turn + center)


def rotation(x=0, y=0, z=0):
    x, y, z = (math.radians(v) for v in (x, y, z))
    rx = np.array([[1, 0, 0], [0, math.cos(x), -math.sin(x)], [0, math.sin(x), math.cos(x)]])
    ry = np.array([[math.cos(y), 0, math.sin(y)], [0, 1, 0], [-math.sin(y), 0, math.cos(y)]])
    rz = np.array([[math.cos(z), -math.sin(z), 0], [math.sin(z), math.cos(z), 0], [0, 0, 1]])
    return (rz @ ry @ rx).astype(np.float32)


_table = np.random.default_rng(64).permutation(4096).astype(np.int64)
_values = np.random.default_rng(65).uniform(-1, 1, 4096).astype(np.float32)


def noise(p):
    """Smooth value noise in -1..1."""
    base = np.floor(p).astype(np.int64)
    f = (p - base).astype(np.float32)
    f = f * f * (3 - 2 * f)
    total = 0
    for corner in range(8):
        offset = np.array([corner & 1, corner >> 1 & 1, corner >> 2 & 1])
        q = base + offset
        key = _table[(_table[(_table[q[..., 0] & 4095] + q[..., 1]) & 4095] + q[..., 2]) & 4095]
        w = np.where(offset, f, 1 - f)
        total = total + _values[key] * w[..., 0] * w[..., 1] * w[..., 2]
    return total


# --- meshes ----------------------------------------------------------------------------------

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "METAL"
    prefs.get_devices()
    for device in prefs.devices:
        device.use = device.type == "METAL"
    scene.cycles.device = "GPU"
    scene.cycles.use_denoising = True
    return scene


def add(name, verts, faces, material=None, smooth=True):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata([tuple(map(float, v)) for v in verts], [], [tuple(map(int, f)) for f in faces])
    mesh.validate()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    if smooth:
        mesh.shade_smooth()
    if material:
        mesh.materials.append(material)
    return obj


def sculpt(name, field, bounds, cell, material=None):
    """Mesh a distance field with marching cubes."""
    low, high = (np.array(b, dtype=np.float32) for b in bounds)
    axes = [np.arange(low[i], high[i] + cell, cell, dtype=np.float32) for i in range(3)]
    volume = np.empty([len(a) for a in axes], dtype=np.float32)
    yz = np.stack(np.meshgrid(axes[1], axes[2], indexing="ij"), -1)
    for i, x in enumerate(axes[0]):
        points = np.concatenate([np.full(yz.shape[:2] + (1,), x, dtype=np.float32), yz], -1)
        volume[i] = field(points)
    verts, faces, _, _ = marching_cubes(volume, 0, spacing=(cell,) * 3)
    return add(name, verts + low, faces, material)


def modify(obj, kind, **settings):
    mod = obj.modifiers.new(kind, kind)
    for key, value in settings.items():
        setattr(mod, key, value)
    with bpy.context.temp_override(object=obj, active_object=obj, selected_objects=[obj], selected_editable_objects=[obj]):
        bpy.ops.object.modifier_apply(modifier=mod.name)
    return obj


def sweep(name, points, radius, material=None, sides=10, closed=False, flat=1.0, normals=None):
    """A round (or flattened) cord along a polyline."""
    points = np.asarray(points, dtype=float)
    count = len(points)
    ahead = np.roll(points, -1, 0) - np.roll(points, 1, 0)
    if not closed:
        ahead[0], ahead[-1] = points[1] - points[0], points[-1] - points[-2]
    ahead /= np.linalg.norm(ahead, axis=1, keepdims=True)
    up = np.array([0.0, 0.0, 1.0]) if abs(ahead[0][2]) < 0.9 else np.array([0.0, 1.0, 0.0])
    radii = np.broadcast_to(radius, (count,))
    verts, faces = [], []
    for i in range(count):
        if normals is not None:
            up = np.asarray(normals[i], dtype=float)
        up = up - ahead[i] * (up @ ahead[i])
        up /= np.linalg.norm(up) or 1
        side = np.cross(ahead[i], up)
        for s in range(sides):
            a = 2 * math.pi * s / sides
            verts.append(points[i] + radii[i] * (math.cos(a) * side + math.sin(a) * up * flat))
    for i in range(count if closed else count - 1):
        for s in range(sides):
            j, t = (i + 1) % count, (s + 1) % sides
            faces.append((i * sides + s, j * sides + s, j * sides + t, i * sides + t))
    if not closed:
        faces.append(tuple(range(sides)))
        faces.append(tuple((count - 1) * sides + s for s in range(sides))[::-1])
    return add(name, verts, faces, material)


def curve(points, count=48, closed=False):
    """Catmull-Rom through control points."""
    p = np.asarray(points, dtype=float)
    n = len(p)
    out = []
    spans = n if closed else n - 1
    for t in np.linspace(0, spans, count, endpoint=not closed):
        i = min(int(t), spans - 1)
        f = t - i
        if closed:
            a, b, c, d = (p[(i + k) % n] for k in (-1, 0, 1, 2))
        else:
            a, b, c, d = p[max(i - 1, 0)], p[i], p[i + 1], p[min(i + 2, n - 1)]
        out.append(0.5 * (2 * b + (c - a) * f + (2 * a - 5 * b + 4 * c - d) * f * f + (3 * b - a - 3 * c + d) * f ** 3))
    return np.array(out)


def surface(field, origins, direction, reach=1.6):
    """March points along a direction until they touch a field; returns hits and normals."""
    origins = np.asarray(origins, dtype=np.float32).reshape(-1, 3)
    direction = np.broadcast_to(np.asarray(direction, dtype=np.float32), origins.shape)
    direction = direction / np.linalg.norm(direction, axis=1, keepdims=True)
    t = np.zeros(len(origins), dtype=np.float32)
    for _ in range(90):
        t = np.minimum(t + field(origins + direction * t[:, None]) * 0.7, reach)
    hits = origins + direction * t[:, None]
    missed = np.abs(field(hits)) > 0.004
    if missed.any():
        hits[missed] = snap(field, hits[missed], 40)
    return hits, gradient(field, hits)


def snap(field, points, steps=12):
    """Pull points onto the nearest surface of a field."""
    p = np.asarray(points, dtype=np.float32).reshape(-1, 3).copy()
    for _ in range(steps):
        p -= gradient(field, p) * field(p)[:, None] * 0.9
    return p


def gradient(field, p, e=0.002):
    p = np.asarray(p, dtype=np.float32)
    g = np.stack([field(p + vec(*(e * (i == k) for i in range(3)))) - field(p - vec(*(e * (i == k) for i in range(3))))
                  for k in range(3)], -1)
    return g / np.maximum(length(g), 1e-9)[..., None]


# --- materials -------------------------------------------------------------------------------
# A material is a tint times baked detail. Detail stays at or below 1, so the exported texture can
# be shared by every colour the customizer offers. Names are "kind:role"; the game picks shading by
# kind and the customizer tints by role.

class Nodes:
    def __init__(self, material):
        material.use_nodes = True
        self.tree = material.node_tree
        self.tree.nodes.clear()

    def __call__(self, kind, inputs=None, **settings):
        node = self.tree.nodes.new(kind)
        for key, value in settings.items():
            setattr(node, key, value)
        for key, value in (inputs or {}).items():
            socket = node.inputs[key]
            if isinstance(value, bpy.types.NodeSocket):
                self.tree.links.new(value, socket)
            else:
                socket.default_value = value
        return node

    def math(self, operation, a, b=0.0):
        return self("ShaderNodeMath", {0: a, 1: b}, operation=operation).outputs[0]

    def ramp(self, value, *stops):
        node = self("ShaderNodeValToRGB", {"Fac": value})
        elements = node.color_ramp.elements
        while len(elements) < len(stops):
            elements.new(0.5)
        for element, (position, color) in zip(elements, stops):
            element.position = position
            element.color = (*color, 1) if len(color) == 3 else color
        return node.outputs["Color"]


def srgb(value):
    """#rrggbb to linear."""
    parts = [int(value.lstrip("#")[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in parts)


def material(name, tint, detail=None, rough=0.5, metal=0.0, bump=None, glow=0.0, coat=0.0):
    """detail(n) and bump(n) build node outputs; bump returns (height, distance)."""
    if name in bpy.data.materials:
        return bpy.data.materials[name]
    mat = bpy.data.materials.new(name)
    n = Nodes(mat)
    color = detail(n) if detail else None
    tint = srgb(tint) if isinstance(tint, str) else tint
    if color is None:
        color = n("ShaderNodeRGB").outputs[0]
        color.default_value = (1, 1, 1, 1)
    # A flat colour stays a plain number: the exporter reads those, and unbaked parts depend on it.
    tinted = n("ShaderNodeMix", {6: color, 7: (*tint, 1), 0: 1.0}, data_type="RGBA", blend_type="MULTIPLY").outputs[2] if detail else (*tint, 1)
    shader = n("ShaderNodeBsdfPrincipled", {"Base Color": tinted, "Metallic": metal, "Coat Weight": coat, "Coat Roughness": 0.18})
    rough = rough(n) if callable(rough) else rough
    if isinstance(rough, bpy.types.NodeSocket):
        n.tree.links.new(rough, shader.inputs["Roughness"])
    else:
        shader.inputs["Roughness"].default_value = rough
    if glow:
        if detail:
            n.tree.links.new(tinted, shader.inputs["Emission Color"])
        else:
            shader.inputs["Emission Color"].default_value = tinted
        shader.inputs["Emission Strength"].default_value = glow
    if bump:
        height, distance = bump(n)
        node = n("ShaderNodeBump", {"Height": height, "Distance": distance, "Strength": 1.0})
        n.tree.links.new(node.outputs[0], shader.inputs["Normal"])
    out = n("ShaderNodeOutputMaterial", {"Surface": shader.outputs[0]})
    out.name = "out"
    mat["tint"] = tint
    mat["metal"] = metal
    mat["glow"] = glow
    mat["n"] = 0
    shader.name = "shader"
    color.node.name = "detail"
    mat["detail_socket"] = [i for i, s in enumerate(color.node.outputs) if s == color][0]
    return mat


def coords(n, scale=1.0):
    return n("ShaderNodeVectorMath", {0: n("ShaderNodeTexCoord").outputs["Object"], 1: (scale,) * 3}, operation="MULTIPLY").outputs[0]


def pebbles(scale=27, depth=0.013, pores=0.0016):
    """Citrus skin: rounded cells with fine pores between them."""
    def build(n):
        where = coords(n)
        wobble = n("ShaderNodeTexNoise", {"Vector": where, "Scale": 14.0, "Detail": 2.0})
        moved = n("ShaderNodeVectorMath", {0: where, 1: n("ShaderNodeVectorMath", {0: wobble.outputs["Color"], 1: (0.010,) * 3}, operation="MULTIPLY").outputs[0]}, operation="ADD").outputs[0]
        cells = n("ShaderNodeTexVoronoi", {"Vector": moved, "Scale": scale, "Smoothness": 0.55}, feature="SMOOTH_F1")
        fine = n("ShaderNodeTexVoronoi", {"Vector": moved, "Scale": scale * 3.7}, feature="F1")
        height = n.math("SUBTRACT", 1.0, n.math("POWER", cells.outputs["Distance"], 1.6))
        height = n.math("ADD", height, n.math("MULTIPLY", fine.outputs["Distance"], -pores / depth))
        return height, depth
    return build


def peel_color(n):
    """Warmer in the pits, brighter on the bumps, deeper toward the bottom."""
    where = coords(n)
    patch = n("ShaderNodeTexNoise", {"Vector": where, "Scale": 5.0, "Detail": 3.0}).outputs[0]
    pits = n("ShaderNodeTexVoronoi", {"Vector": where, "Scale": 34.0, "Smoothness": 0.6}, feature="SMOOTH_F1").outputs["Distance"]
    value = n.math("ADD", n.math("MULTIPLY", patch, 0.65), n.math("MULTIPLY", pits, 0.5))
    return n.ramp(value, (0.2, (1.0, 1.0, 1.0)), (0.55, (0.98, 0.86, 0.75)), (0.85, (0.92, 0.66, 0.45)))


def weave(scale=420, depth=0.0006):
    def build(n):
        where = coords(n)
        a = n("ShaderNodeTexWave", {"Vector": where, "Scale": scale / 6, "Distortion": 0.4}, bands_direction="Z").outputs[1]
        b = n("ShaderNodeTexWave", {"Vector": where, "Scale": scale / 6, "Distortion": 0.4}, bands_direction="X").outputs[1]
        folds = n("ShaderNodeTexNoise", {"Vector": where, "Scale": 9.0, "Detail": 2.0}).outputs[0]
        return n.math("ADD", n.math("MULTIPLY", n.math("MULTIPLY", a, b), 0.12), n.math("MULTIPLY", folds, 6.0)), depth
    return build


def mottled(low=0.86, scale=6.0):
    def build(n):
        value = n("ShaderNodeTexNoise", {"Vector": coords(n), "Scale": scale, "Detail": 4.0}).outputs[0]
        return n.ramp(value, (0.3, (low,) * 3), (0.7, (1.0,) * 3))
    return build


# --- low-poly, bake, export --------------------------------------------------------------------

def only(obj, *others):
    bpy.ops.object.select_all(action="DESELECT")
    for other in others:
        other.select_set(True)
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj


def reduce(obj, faces):
    """A light copy for the game; the original stays as the bake source."""
    low = obj.copy()
    low.data = obj.data.copy()
    low.name = obj.name + ".low"
    bpy.context.collection.objects.link(low)
    count = sum(len(p.vertices) - 2 for p in low.data.polygons)
    if count > faces:
        modify(low, "TRIANGULATE")
        modify(low, "DECIMATE", ratio=faces / count)
        low.data.shade_smooth()
    return low


def bake(name, pairs, size=1024, samples=48, margin=6, spacing=0.004, weights=None):
    """Bake (high, low) pairs into one shared set of maps and return the joined low mesh.
    weights give some pairs more texture per metre than others."""
    scene = bpy.context.scene
    margin = min(margin, int(spacing * size))  # a bleed wider than the gap paints over the neighbours
    lows = [low for _, low in pairs]
    for low in lows:
        if "uv" not in low.data.uv_layers:
            low.data.uv_layers.new(name="uv")
    only(lows[0], *lows)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(62), island_margin=0.0, area_weight=0.4, correct_aspect=True, scale_to_bounds=False)
    bpy.ops.uv.average_islands_scale()
    if weights:
        bpy.ops.object.mode_set(mode="OBJECT")
        for low, weight in zip(lows, weights):
            layer = low.data.uv_layers.active.uv
            uv = np.empty(len(layer) * 2, dtype=np.float32)
            layer.foreach_get("vector", uv)
            layer.foreach_set("vector", uv * weight)
        bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.uv.pack_islands(margin=spacing, rotate=True)
    bpy.ops.object.mode_set(mode="OBJECT")

    maps = {}
    for key, colorspace in (("color", "sRGB"), ("normal", "Non-Color"), ("rough", "Non-Color"), ("ao", "Non-Color")):
        image = bpy.data.images.new(f"{name}-{key}", size, size, alpha=False, float_buffer=key == "normal")
        image.colorspace_settings.name = colorspace
        image.generated_color = {"normal": (0.5, 0.5, 1, 1), "ao": (1, 1, 1, 1), "color": (1, 0, 1, 1)}.get(key, (0.8, 0.8, 0.8, 1))
        maps[key] = image

    originals = [list(low.data.materials) for low in lows]
    target = bpy.data.materials.new(name + "-target")
    target.use_nodes = True
    slot = target.node_tree.nodes.new("ShaderNodeTexImage")
    target.node_tree.nodes.active = slot
    for low in lows:
        for i in range(max(1, len(low.data.materials))):
            if low.data.materials:
                low.data.materials[i] = target
            else:
                low.data.materials.append(target)

    scene.render.bake.use_selected_to_active = True
    scene.render.bake.margin = margin
    scene.render.bake.use_clear = False
    scene.cycles.use_denoising = False
    sources = {m for materials in originals for m in materials if m} | {m for high, _ in pairs for m in high.data.materials if m}

    def emit(pick):
        links = {}
        for mat in sources:
            tree = mat.node_tree
            shader = tree.nodes["shader"]
            socket = pick(mat, tree)
            node = tree.nodes.new("ShaderNodeEmission")
            if isinstance(socket, bpy.types.NodeSocket):
                tree.links.new(socket, node.inputs[0])
            else:
                node.inputs[0].default_value = (socket,) * 3 + (1,)
            tree.links.new(node.outputs[0], tree.nodes["out"].inputs[0])
            links[mat] = (node, shader)
        return links

    def restore(links):
        for mat, (node, shader) in links.items():
            mat.node_tree.nodes.remove(node)
            mat.node_tree.links.new(shader.outputs[0], mat.node_tree.nodes["out"].inputs[0])

    def run(kind, image, count, hide):
        slot.image = image
        scene.cycles.samples = count
        for high, low in pairs:
            for other_high, other_low in pairs:
                other_low.hide_render = True
                other_high.hide_render = hide and other_high is not high
            low.hide_render = False
            only(low, high)
            reach = low.get("reach", max(low.dimensions) * 0.02 + 0.004)
            bpy.ops.object.bake(type=kind, cage_extrusion=reach, max_ray_distance=reach * 2.5, use_selected_to_active=True, margin=margin, margin_type="EXTEND", use_clear=False)

    links = emit(lambda mat, tree: tree.nodes["detail"].outputs[mat["detail_socket"]])
    run("EMIT", maps["color"], 4, True)
    restore(links)

    def roughness(mat, tree):
        socket = tree.nodes["shader"].inputs["Roughness"]
        return socket.links[0].from_socket if socket.is_linked else socket.default_value
    links = emit(roughness)
    run("EMIT", maps["rough"], 4, True)
    restore(links)
    run("NORMAL", maps["normal"], 8, True)
    run("AO", maps["ao"], samples, False)

    flood(maps, size)

    # glTF packs occlusion, roughness and metal into one texture; metal stays a per-material number.
    rough = np.empty(size * size * 4, dtype=np.float32)
    ao = np.empty_like(rough)
    maps["rough"].pixels.foreach_get(rough)
    maps["ao"].pixels.foreach_get(ao)
    packed = bpy.data.images.new(name + "-orm", size, size, alpha=False)
    packed.colorspace_settings.name = "Non-Color"
    pixels = rough.copy()
    pixels[0::4] = ao[0::4]
    pixels[1::4] = rough[0::4]
    pixels[2::4] = 1
    pixels[3::4] = 1
    packed.pixels.foreach_set(pixels)
    packed.update()

    for (high, low), materials in zip(pairs, originals):
        for i, source in enumerate(materials):
            low.data.materials[i] = finished(source, maps["color"], maps["normal"], packed, name)
        high.hide_render = True
        high.hide_set(True)
        low.hide_render = False
    return lows


def flood(maps, size):
    """Give texels no ray reached the nearest baked value, or their backdrop frames every edge seen from afar."""
    from scipy.ndimage import distance_transform_edt
    pixels = {key: np.empty(size * size * 4, dtype=np.float32) for key in maps}
    for key, image in maps.items():
        image.pixels.foreach_get(pixels[key])
    r, g, b, _ = pixels["color"].reshape(-1, 4).T
    empty = ((r > 0.99) & (g < 0.01) & (b > 0.99)).reshape(size, size)
    if empty.all() or not empty.any():
        return
    row, column = distance_transform_edt(empty, return_distances=False, return_indices=True)
    for key, image in maps.items():
        image.pixels.foreach_set(pixels[key].reshape(size, size, 4)[row, column].ravel())
        image.update()


def finished(source, color, normal, orm, atlas):
    name = f"{source.name}@{atlas}"
    if name in bpy.data.materials:
        return bpy.data.materials[name]
    mat = bpy.data.materials.new(name)
    n = Nodes(mat)
    tint = tuple(source["tint"])
    base = n("ShaderNodeTexImage", image=color)
    tinted = n("ShaderNodeMix", {6: base.outputs[0], 7: (*tint, 1), 0: 1.0}, data_type="RGBA", blend_type="MULTIPLY").outputs[2]
    pack = n("ShaderNodeSeparateColor", {0: n("ShaderNodeTexImage", image=orm).outputs[0]})
    bumps = n("ShaderNodeNormalMap", {"Color": n("ShaderNodeTexImage", image=normal).outputs[0]})
    shader = n("ShaderNodeBsdfPrincipled", {"Base Color": tinted, "Roughness": pack.outputs[1], "Metallic": source["metal"], "Normal": bumps.outputs[0]})
    if source["glow"]:
        n.tree.links.new(tinted, shader.inputs["Emission Color"])
        shader.inputs["Emission Strength"].default_value = source["glow"]
    n("ShaderNodeOutputMaterial", {"Surface": shader.outputs[0]})
    group = bpy.data.node_groups.get("glTF Material Output")
    if not group:
        group = bpy.data.node_groups.new("glTF Material Output", "ShaderNodeTree")
        group.interface.new_socket("Occlusion", in_out="INPUT", socket_type="NodeSocketFloat")
    n("ShaderNodeGroup", {"Occlusion": pack.outputs[0]}, node_tree=group)
    return mat


def join(name, objects):
    only(objects[0], *objects)
    bpy.ops.object.join()
    joined = bpy.context.view_layer.objects.active
    joined.name = name
    joined.data.name = name
    return joined


def export(name, objects, animations=False, compress=True, quality=88):
    """Write assets/<name>.glb with WebP textures and meshopt-compressed geometry."""
    ASSETS.mkdir(parents=True, exist_ok=True)
    only(objects[0], *objects)
    raw = Path(bpy.app.tempdir) / f"{Path(name).name}.glb"
    bpy.ops.export_scene.gltf(filepath=str(raw), use_selection=True, export_format="GLB", export_image_format="WEBP",
                              export_image_quality=quality, export_yup=True, export_apply=False, export_animations=animations,
                              export_extras=True, export_tangents=False, export_morph_normal=True)
    out = ASSETS / f"{name}.glb"
    out.parent.mkdir(parents=True, exist_ok=True)
    if compress:
        subprocess.run(["npx", "--yes", "@gltf-transform/cli@4.5.1", "meshopt", str(raw), str(out), "--level", "high"],
                       check=True, capture_output=True, cwd=Path(bpy.app.tempdir))
    else:
        out.write_bytes(raw.read_bytes())
    print(f"{name}.glb {out.stat().st_size / 1024:.0f} KB")
    return out


# --- skinning ----------------------------------------------------------------------------------

def rig(name, bones):
    """bones: {name: (head, tail, parent)}"""
    data = bpy.data.armatures.new(name)
    obj = bpy.data.objects.new(name, data)
    bpy.context.collection.objects.link(obj)
    only(obj)
    bpy.ops.object.mode_set(mode="EDIT")
    for key, (head, tail, parent) in bones.items():
        bone = data.edit_bones.new(key)
        bone.head, bone.tail = head, tail
        if parent:
            bone.parent = data.edit_bones[parent]
    bpy.ops.object.mode_set(mode="OBJECT")
    return obj


def skin(obj, armature, bones, allowed, falloff=6.0, limit=None):
    """Weight every vertex by distance to the allowed bones, at most four each. limit(bone, points)
    scales a bone's say, so a hanging arm never drags the shirt beside it."""
    count = len(obj.data.vertices)
    p = np.empty(count * 3, dtype=np.float32)
    obj.data.vertices.foreach_get("co", p)
    p = p.reshape(-1, 3)
    if len(allowed) == 1:
        weights = np.ones((count, 1))
    else:
        distance = np.stack([np.maximum(cone(*bones[b][:2], 0, 0)(p), 1e-4) for b in allowed], 1)
        weights = distance ** -falloff
        if limit:
            weights *= np.stack([np.broadcast_to(limit(b, p), len(p)) for b in allowed], 1)
        weights[weights < np.sort(weights, 1)[:, [-min(4, len(allowed))]]] = 0
        weights /= weights.sum(1, keepdims=True)
    for i, bone in enumerate(allowed):
        group = obj.vertex_groups.new(name=bone)
        for v in np.nonzero(weights[:, i] > 0.004)[0]:
            group.add([int(v)], float(weights[v, i]), "REPLACE")
    obj.parent = armature
    mod = obj.modifiers.new("Armature", "ARMATURE")
    mod.object = armature
    return obj


# --- previews ----------------------------------------------------------------------------------

def stage(background="#fdf3e4", ground=True):
    """Soft studio light like the concept sheets."""
    scene = bpy.context.scene
    world = bpy.data.worlds.new("studio")
    scene.world = world
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (*srgb(background), 1)
    world.node_tree.nodes["Background"].inputs[1].default_value = 0.55
    for name, energy, size, location, color in (("key", 170, 1.5, (-1.6, -3.4, 4.4), (1, 0.97, 0.90)), ("rim", 60, 1.2, (2.8, 2.6, 3.0), (1, 0.95, 0.85)), ("fill", 22, 3.0, (3, -3, 1.4), (0.95, 0.98, 1))):
        light = bpy.data.lights.new(name, "AREA")
        light.energy, light.size, light.color = energy, size, color
        obj = bpy.data.objects.new(name, light)
        obj.location = location
        obj.rotation_euler = (__import__("mathutils").Vector((0, 0, 0.8)) - obj.location).to_track_quat("-Z", "Y").to_euler()
        bpy.context.collection.objects.link(obj)
    if ground:
        floor = add("floor", [(-9, -9, 0), (9, -9, 0), (9, 9, 0), (-9, 9, 0)], [(0, 1, 2, 3)], material("floor", background, rough=0.95))
        floor.is_shadow_catcher = True
    scene.render.film_transparent = True
    scene.view_settings.view_transform = "Khronos PBR Neutral"


def shoot(path, target=(0, 0, 0.78), distance=6.0, yaw=0.0, height=0.25, lens=85, size=(700, 900), samples=48, ortho=0.0):
    from mathutils import Vector
    scene = bpy.context.scene
    camera = scene.camera
    if not camera:
        camera = bpy.data.objects.new("camera", bpy.data.cameras.new("camera"))
        bpy.context.collection.objects.link(camera)
        scene.camera = camera
    camera.data.lens = lens
    camera.data.type = "ORTHO" if ortho else "PERSP"
    camera.data.ortho_scale = ortho or 1
    a = math.radians(yaw)
    target = Vector(target)
    camera.location = target + Vector((math.sin(a) * distance, -math.cos(a) * distance, height))
    camera.rotation_euler = (target - camera.location).to_track_quat("-Z", "Y").to_euler()
    scene.render.resolution_x, scene.render.resolution_y = size
    scene.cycles.samples = samples
    scene.cycles.use_denoising = True
    scene.render.filepath = str(path)
    bpy.ops.render.render(write_still=True)


def card(name, objects, yaw=24, pitch=14, size=256):
    """A picture of the real model for menus: assets/cards/<name>.webp, transparent, filling the frame."""
    from mathutils import Vector
    scene = bpy.context.scene
    others = [o for o in bpy.data.objects if o.type == "MESH" and o not in objects and not o.hide_render]
    for o in others:
        o.hide_render = True
    if not scene.world or scene.world.name != "studio":
        stage(ground=False)
    a, b = math.radians(yaw), math.radians(pitch)
    toward = Vector((math.sin(a) * math.cos(b), -math.cos(a) * math.cos(b), math.sin(b)))
    turn = toward.to_track_quat("Z", "Y").to_matrix()
    points = np.concatenate([np.array([v.co for v in o.data.vertices]) @ np.array(o.matrix_world)[:3, :3].T + np.array(o.matrix_world)[:3, 3] for o in objects])
    flat = points @ np.array(turn)
    middle = (flat.min(0) + flat.max(0)) / 2
    span = float(max(np.ptp(flat[:, 0]), np.ptp(flat[:, 1])))
    data = bpy.data.cameras.new("card")
    data.type, data.ortho_scale = "ORTHO", span * 1.08
    camera = bpy.data.objects.new("card", data)
    bpy.context.collection.objects.link(camera)
    camera.location = Vector(np.array(turn) @ middle) + toward * 8
    camera.rotation_euler = toward.to_track_quat("Z", "Y").to_euler()
    scene.camera = camera
    scene.render.resolution_x = scene.render.resolution_y = size
    scene.cycles.samples = 64
    scene.cycles.use_denoising = True
    scene.render.image_settings.file_format = "WEBP"
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.image_settings.quality = 88
    path = ASSETS / "cards" / f"{name}.webp"
    path.parent.mkdir(parents=True, exist_ok=True)
    scene.render.filepath = str(path)
    bpy.ops.render.render(write_still=True)
    scene.render.image_settings.file_format = "PNG"
    scene.camera = None
    bpy.data.objects.remove(camera)
    for o in others:
        o.hide_render = False
    print(f"cards/{name}.webp {path.stat().st_size / 1024:.0f} KB")
