"""Deke's body, face and starting clothes."""
import math

import numpy as np

from kit import *

BONES = {
    "hips": ((0, 0, 0.42), (0, 0, 0.55), None),
    "chest": ((0, 0, 0.55), (0, 0, 0.80), "hips"),
    "head": ((0, 0, 0.80), (0, 0, 1.42), "chest"),
    "coatL": ((0.15, -0.08, 0.68), (0.25, -0.15, 0.46), "chest"),
    "coatR": ((-0.15, -0.08, 0.68), (-0.25, -0.15, 0.46), "chest"),
    "coatB": ((0, 0.17, 0.68), (0, 0.30, 0.46), "chest"),
    "tacheL": ((0.012, -0.375, 1.030), (0.165, -0.335, 1.040), "head"),
    "tacheR": ((-0.012, -0.375, 1.030), (-0.165, -0.335, 1.040), "head"),
    "top": ((0, 0, 1.46), (0, 0, 1.62), "head"),
    "leaf1": ((0.035, 0, 1.56), (0.15, 0, 1.63), "head"),
    "leaf2": ((0.15, 0, 1.63), (0.28, 0, 1.58), "leaf1"),
    "leaf3": ((0.28, 0, 1.58), (0.41, 0, 1.40), "leaf2"),
}
for side, sign in (("L", 1), ("R", -1)):
    BONES |= {
        f"arm{side}": ((sign * 0.19, 0, 0.745), (sign * 0.335, 0, 0.60), "chest"),
        f"fore{side}": ((sign * 0.335, 0, 0.60), (sign * 0.415, -0.01, 0.495), f"arm{side}"),
        f"hand{side}": ((sign * 0.415, -0.01, 0.495), (sign * 0.445, -0.02, 0.40), f"fore{side}"),
        f"thigh{side}": ((sign * 0.12, 0, 0.42), (sign * 0.15, -0.01, 0.25), "hips"),
        f"shin{side}": ((sign * 0.15, -0.01, 0.25), (sign * 0.165, 0, 0.10), f"thigh{side}"),
        f"foot{side}": ((sign * 0.165, 0, 0.10), (sign * 0.205, -0.17, 0.05), f"shin{side}"),
    }

HEAD = (0, 0, 1.095)


def smooth(x, a, b):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def settled(p):
    """The slope his arms and sleeves are modelled under, so they stay together. drape() in
    render/materials.js applies half the drop when it loads them, which is what the game shows."""
    q = np.array(p, dtype=np.float32)
    x, z = np.abs(q[..., 0]), q[..., 2].copy()
    near = 1 - smooth(np.abs(q[..., 1]), 0.23, 0.30)
    q[..., 2] = z - near * 0.048 * smooth(x, 0.11, 0.25) * smooth(z, 0.50, 0.70) * (1 - smooth(x, 0.37, 0.45))
    q[..., 0] -= near * np.sign(q[..., 0]) * 0.026 * smooth(x, 0.05, 0.21) * smooth(z, 0.42, 0.56) * (1 - smooth(x, 0.36, 0.44))
    return q


def unsettled(p):
    """The point that settles at p, so a garment can be modelled as it will be seen."""
    p = np.asarray(p, dtype=np.float32)
    q = p.copy()
    for _ in range(60):
        q += (p - settled(q)) * 0.6
    return q


def unsettle(obj):
    p = np.empty(len(obj.data.vertices) * 3, dtype=np.float32)
    obj.data.vertices.foreach_get("co", p)
    obj.data.vertices.foreach_set("co", unsettled(p.reshape(-1, 3)).ravel())
    obj.data.update()


# Knobs round the crown: angle in degrees (270 faces forward) and size.
KNOBS = ((270, 1.0), (322, 0.90), (12, 0.96), (62, 0.87), (114, 0.97), (166, 0.88), (218, 0.93))


def head_field():
    body = ellipsoid(HEAD, (0.385, 0.342, 0.300))
    shoulders = ellipsoid((0, 0, 1.235), (0.195, 0.18, 0.170))
    knobs = []
    for angle, size in KNOBS:
        a = math.radians(angle)
        knobs.append(ellipsoid((math.cos(a) * 0.089, math.sin(a) * 0.086, 1.434 + 0.10 * (size - 0.93)), (0.0635 * size, 0.0625 * size, 0.0605 * size)))
    lower = [sphere((math.cos(a) * 0.126, math.sin(a) * 0.120, 1.384 + 0.004 * math.sin(a * 5)), 0.030) for a in np.linspace(0, 2 * math.pi, 14)[:-1] + 0.1]
    crown = union(*knobs, ellipsoid((0, 0, 1.435), (0.07, 0.07, 0.040)), k=0.004)
    return warp(union(union(body, shoulders, k=0.16), union(*lower, k=0.012), crown, k=0.011), 0.0030, 7)


EYE = (0.121, 1.110)
EYE_SIZE = (0.066, 0.0765)
SOCKET = 0.010


def face_field():
    """The head with a hollow for each eye."""
    head = head_field()

    def field(p):
        out = np.hypot((np.abs(p[..., 0]) - EYE[0]) / EYE_SIZE[0], (p[..., 2] - EYE[1]) / EYE_SIZE[1])
        front = p[..., 1] < 0
        return head(p) + front * (SOCKET * (1 - smooth(out, 0.96, 1.16)) - 0.0022 * np.exp(-((out - 1.24) / 0.10) ** 2))
    return field


def mark(obj, field, reach=(0.010, 0.022)):
    """Remember how boxed in every vertex is: the peel darkens in creases."""
    count = len(obj.data.vertices)
    p, n = np.empty(count * 3, dtype=np.float32), np.empty(count * 3, dtype=np.float32)
    obj.data.vertices.foreach_get("co", p)
    obj.data.vertices.foreach_get("normal", n)
    p, n = p.reshape(-1, 3), n.reshape(-1, 3)
    shut = sum(np.clip(1 - field(p + n * d) / d, 0, 1) for d in reach) / len(reach)
    obj.data.attributes.new("crease", "FLOAT", "POINT").data.foreach_set("value", smooth(shut, 0.03, 0.34).astype(np.float32))
    return obj


def cells(n, scale):
    """Distance from the middle of the nearest pebble, 0 to about 0.8."""
    where = coords(n)
    wobble = n("ShaderNodeTexNoise", {"Vector": where, "Scale": 18.0, "Detail": 2.0})
    moved = n("ShaderNodeVectorMath", {0: where, 1: n("ShaderNodeVectorMath", {0: wobble.outputs["Color"], 1: (0.008,) * 3}, operation="MULTIPLY").outputs[0]}, operation="ADD").outputs[0]
    return n("ShaderNodeTexVoronoi", {"Vector": moved, "Scale": scale, "Smoothness": 0.35}, feature="SMOOTH_F1").outputs["Distance"], moved


def rind(scale=54, depth=0.0058):
    """Fine, even pebbles with a wet unevenness that breaks up the highlights."""
    def build(n):
        distance, moved = cells(n, scale)
        fine = n("ShaderNodeTexVoronoi", {"Vector": moved, "Scale": scale * 2.6}, feature="F1").outputs["Distance"]
        height = n.math("SUBTRACT", 1.0, n.math("MULTIPLY", n.math("POWER", distance, 1.8), 1.5))
        return n.math("ADD", height, n.math("MULTIPLY", fine, -0.22)), depth
    return build


def rind_color(scale=54):
    """Golden on the pebbles, deep orange between them and in every crease."""
    def detail(n):
        distance, _ = cells(n, scale)
        patch = n("ShaderNodeTexNoise", {"Vector": coords(n), "Scale": 6.0, "Detail": 3.0}).outputs[0]
        crease = n("ShaderNodeAttribute", attribute_name="crease").outputs["Fac"]
        value = n.math("ADD", n.math("ADD", n.math("MULTIPLY", distance, 0.95), n.math("MULTIPLY", patch, 0.30)), n.math("MULTIPLY", crease, 0.75))
        return n.ramp(value, (0.30, (1.0, 1.0, 1.0)), (0.62, (0.97, 0.72, 0.50)), (0.95, (0.86, 0.42, 0.20)))
    return detail


def peel(tint="#a67000", part="", scale=54, depth=0.0058):
    """part names a second peel, with its own grain, that takes the same tint."""
    return material("peel:peel" + part, tint, rind_color(scale), rough=0.30, bump=rind(scale, depth), coat=0.35)


def build_head():
    field = face_field()
    return mark(sculpt("head", field, ((-0.42, -0.38, 0.77), (0.42, 0.38, 1.54)), 0.0040, peel()), field)


def leaf_parts():
    """A broad cupped blade with a pale midrib and side veins, on its own stalk beside the cut stem."""
    rows, across = 121, np.linspace(-1, 1, 49)
    spine = curve([(0.102, 0.016, 1.560), (0.170, 0.040, 1.578), (0.250, 0.068, 1.567), (0.332, 0.094, 1.526), (0.408, 0.116, 1.458)], rows)
    along = np.linspace(0, 1, rows)
    width = np.sin(math.pi * np.clip(along, 0, 1) ** 0.80) ** 0.80 * (1 - 0.25 * along ** 3) + 0.004
    ahead = np.gradient(spine, axis=0)
    ahead /= np.linalg.norm(ahead, axis=1, keepdims=True)
    verts, faces, veins = [], [], []
    for layer in (1, -1):
        for i, point in enumerate(spine):
            tilt = np.array([-0.15, 0.42, 0.89])
            side = tilt - ahead[i] * (tilt @ ahead[i])
            side /= np.linalg.norm(side)
            up = np.cross(ahead[i], side)
            up *= np.sign(up[2]) or 1
            for v in across:
                far = abs(v)
                half = width[i] * (0.108 if v > 0 else 0.095)
                # Seven veins a side, sweeping forward as they near the edge.
                phase = (along[i] - 0.17 * far ** 1.2) * 8.5
                line = math.exp(-((phase - round(phase)) / 0.085) ** 2) * min(1, far * 5) * (1 - far ** 4) * (0.5 < phase < 7.6)
                swell = 0.0014 * math.cos(phase * 2 * math.pi) * min(1, far * 3) * (1 - far) * 2
                veins.append(line)
                verts.append(point + side * v * half + up * (0.20 * far ** 1.6 * half - swell + layer * (0.0012 + 0.0026 * (1 - far ** 6))))
    n, m = rows, len(across)
    for layer in range(2):
        base = layer * n * m
        for i in range(n - 1):
            for j in range(m - 1):
                quad = (base + i * m + j, base + i * m + j + 1, base + (i + 1) * m + j + 1, base + (i + 1) * m + j)
                faces.append(quad if layer else quad[::-1])
    for i in range(n - 1):
        for j in (0, m - 1):
            a, b = i * m + j, (i + 1) * m + j
            faces.append((a, b, b + n * m, a + n * m) if j else (b, a, a + n * m, b + n * m))

    def green(node):
        value = node("ShaderNodeTexNoise", {"Vector": coords(node), "Scale": 9.0, "Detail": 3.0}).outputs[0]
        blade = node.ramp(value, (0.3, (0.50, 0.62, 0.36)), (0.7, (0.66, 0.76, 0.50)))
        vein = node("ShaderNodeAttribute", attribute_name="vein").outputs["Fac"]
        return node("ShaderNodeMix", {0: node.math("MULTIPLY", vein, 0.75), 6: blade, 7: (1.0, 0.98, 1.0, 1)}, data_type="RGBA").outputs[2]
    blade = add("leaf", verts, faces, material("leaf:leaf", "#849f1c", green, rough=0.42, coat=0.2))
    blade.data.attributes.new("vein", "FLOAT", "POINT").data.foreach_set("value", np.array(veins, dtype=np.float32))
    modify(blade, "WELD", merge_threshold=0.0004)
    stalk = curve([(0.034, 0.002, 1.492), (0.054, 0.005, 1.532), (0.102, 0.016, 1.560)], 14)
    line = np.concatenate([stalk[:-1], spine[:-4:3]])
    rib = sweep("rib", line + np.array([0, -0.0012, 0.0022]), np.interp(np.arange(len(line)), [0, 9, 16, len(line) - 1], [0.0100, 0.0085, 0.0058, 0.0016]), material("leaf:rib", "#a4c23e", rough=0.45), sides=8)
    bark = material("leaf:stem", "#7d8f22", mottled(0.72, 14), rough=0.6)
    stem = sculpt("stem", both(tube([(0.0, 0, 1.43), (0.010, 0, 1.50), (0.030, 0, 1.60)], [0.021, 0.0175, 0.0185]), plane((0.0262, 0, 1.583), (0.2, 0, 1)), k=0.005),
                  ((-0.04, -0.04, 1.40), (0.07, 0.04, 1.63)), 0.003, bark)
    return [blade, rib, stem]


def on_face(points, lift=0.0, field=None):
    """Drop front-view (x, z) points onto the head."""
    field = field or head_field()
    origins = np.array([(x, -0.6, z) for x, z in points])
    hits, normals = surface(field, origins, (0, 1, 0))
    return hits + normals * lift, normals


def eye_image(size=256):
    """Both eyes side by side as the viewer sees them, his right one first: irises turned in and lit from the same side."""
    if "eye" in bpy.data.images:
        return bpy.data.images["eye"]
    y, x = np.mgrid[0:size, 0:size] / (size - 1) * 2 - 1
    soft = lambda d, w=0.03: np.clip(0.5 - d / w, 0, 1)[..., None]
    halves = []
    for inward in (1, -1):
        color = np.ones((size, size, 3)) * (1.0, 0.978, 0.962)
        color = color * (1 - 0.22 * np.clip((y - 0.62 + 0.25 * x * x) / 0.38, 0, 1)[..., None])
        u, v = x - 0.34 * inward, y + 0.05
        iris = np.hypot(u / 0.63, v / 0.73)
        brown = np.array([0.300, 0.105, 0.034]) * (0.55 + 1.25 * np.clip(-v * 1.1 + 0.05, 0, 1))[..., None] * (1 - 0.65 * np.clip((iris - 0.84) / 0.16, 0, 1))[..., None]
        color = color * (1 - soft(iris - 1)) + brown * soft(iris - 1)
        pupil = soft(np.hypot(u / 0.41, (v - 0.06) / 0.48) - 1, 0.16)
        color = color * (1 - pupil) + np.array([0.016, 0.009, 0.008]) * pupil
        for cx, cy, r, a in ((0.22, 0.38, 0.145, 1.0), (-0.20, -0.36, 0.07, 0.28)):
            dot = soft(np.hypot(u - cx, (v - cy) * 0.86) - r, 0.05) * a
            color = color * (1 - dot) + dot
        halves.append(color)
    color = np.concatenate(halves, 1)
    image = bpy.data.images.new("eye", size * 2, size, alpha=False)
    image.pixels.foreach_set(np.concatenate([color, np.ones((size, size * 2, 1))], -1).astype(np.float32).ravel())
    image.update()
    image.pack()
    return image


def face_parts(sunk=0.0):
    """Eyes and brows. sunk is how far in the eyes sit: SOCKET on face_field(), nothing on a plain head."""
    parts = {}
    white = material("eye:white", "#ffffff", lambda n: n("ShaderNodeTexImage", {"Vector": n("ShaderNodeUVMap").outputs[0]}, image=eye_image()).outputs[0], rough=0.16, coat=0.6)
    ink = material("ink:ink", "#4c2310", rough=0.4)
    for side, sign in (("L", 1), ("R", -1)):
        center, normal = on_face([(sign * EYE[0], EYE[1])])
        center, normal = center[0], normal[0]
        # The eye is a shallow dish of a dome turned to follow the head; its edge ends under the peel.
        right = np.cross(np.array([0, 0, 1.0]), normal)
        right /= np.linalg.norm(right)
        up = np.cross(normal, right)
        basis = np.stack([right, up, normal], 1)
        rise = lambda r: 0.0095 - sunk - 0.0135 * r * r
        verts, faces, uvs = [], [], []
        rings, spokes = 9, 44
        for r in range(rings + 1):
            t = 1.07 * r / rings
            for s in range(spokes):
                a = 2 * math.pi * s / spokes
                x, y = t * math.cos(a), t * math.sin(a)
                verts.append(center + basis @ np.array([x * EYE_SIZE[0], y * EYE_SIZE[1], rise(t)]))
                uvs.append(((min(max(x, -0.99), 0.99) * 0.5 + 0.5 + (sign > 0)) * 0.5, y * 0.46 + 0.5))
        for r in range(rings):
            for s in range(spokes):
                a, b = r * spokes + s, r * spokes + (s + 1) % spokes
                faces.append((a, a + spokes, b + spokes, b))
        eye = add(f"eye{side}", verts, faces, white)
        layer = eye.data.uv_layers.new(name="uv")
        for loop in eye.data.loops:
            layer.data[loop.index].uv = uvs[loop.vertex_index]
        parts[f"eye{side}"] = eye
        # A lash line, heavy over the top and thinning to nothing below.
        turn = np.linspace(0, 2 * math.pi, 48, endpoint=False)
        ring = [center + basis @ np.array([math.cos(a) * EYE_SIZE[0] * 1.005, math.sin(a) * EYE_SIZE[1] * 1.005, rise(1.0) + 0.0022]) for a in turn]
        heavy = smooth(np.sin(turn + sign * -0.25), -0.55, 0.85)
        parts[f"rim{side}"] = sweep(f"rim{side}", np.array(ring), 0.0014 + 0.0042 * heavy, ink, closed=True, sides=8)
        brow = curve([(sign * 0.074, 1.262), (sign * 0.100, 1.271), (sign * 0.136, 1.262), (sign * 0.168, 1.236)], 20)
        path, normals = on_face(brow, 0.005)
        ends = np.sin(np.linspace(0.30, math.pi - 0.18, 20)) ** 0.45
        parts[f"brow{side}"] = sweep(f"brow{side}", path, np.linspace(0.0108, 0.0072, 20) * ends, ink, sides=10, flat=0.6, normals=normals)
    return parts


def smile():
    line = curve([(-0.098, 1.010), (-0.062, 0.984), (0, 0.973), (0.062, 0.984), (0.098, 1.010)], 36)
    path, normals = on_face(line, 0.002)
    ink = material("ink:ink", "#4c2310", rough=0.4)
    return sweep("smile", path, 0.0068 * np.sin(np.linspace(0.45, math.pi - 0.45, 36)) ** 0.5, ink, sides=10, normals=normals)


def patch(name, outline, lift, mat, rings=9, puff=0.0):
    """Fill a closed front-view outline and lay it on the head."""
    outline = np.asarray(outline, dtype=float)
    middle = outline.mean(0)
    points, lifts = [middle], [lift + puff]
    for r in range(1, rings + 1):
        t = r / rings
        points += list(middle + (outline - middle) * t)
        lifts += [lift + puff * (1 - t ** 2)] * len(outline)
    hits, normals = on_face(points)
    verts = hits + normals * np.array(lifts)[:, None]
    n = len(outline)
    faces = [(0, 1 + s, 1 + (s + 1) % n) for s in range(n)]
    for r in range(rings - 1):
        for s in range(n):
            a, b = 1 + r * n + s, 1 + r * n + (s + 1) % n
            faces.append((a, a + n, b + n, b))
    obj = add(name, verts, faces, mat)
    normal = np.array(obj.data.polygons[0].normal)
    if normal[1] > 0:
        obj.data.flip_normals()
    return obj


def laugh(width=0.098, top=1.022, bottom=0.900, name="laugh"):
    dark = material("mouth:inside", "#5a1410", rough=0.7)
    pink = material("mouth:tongue", "#ee6a72", rough=0.35, coat=0.3)
    outline = curve([(-width, top), (-width * 0.5, top - 0.012), (0, top - 0.015), (width * 0.5, top - 0.012), (width, top), (width * 0.93, (top + bottom) / 2 + 0.008),
                     (width * 0.55, bottom + 0.012), (0, bottom), (-width * 0.55, bottom + 0.012), (-width * 0.93, (top + bottom) / 2 + 0.008)], 60, closed=True)
    hole = patch(name + "-hole", outline, 0.0022, dark)
    tongue = curve([(-width * 0.55, bottom + 0.030), (-width * 0.25, bottom + 0.050), (0, bottom + 0.043), (width * 0.25, bottom + 0.050), (width * 0.55, bottom + 0.030), (width * 0.42, bottom + 0.014), (0, bottom + 0.005), (-width * 0.42, bottom + 0.014)], 40, closed=True)
    tongue = patch(name + "-tongue", tongue, 0.003, pink, puff=0.008)
    path, normals = on_face(outline, 0.002)
    lip = sweep(name + "-lip", path, 0.0058, material("ink:ink", "#4c2310", rough=0.4), closed=True, sides=8, normals=normals)
    return [hole, tongue, lip]


def limb_field(side):
    """Arm and mitten. Sleeves and gloves are fitted over this: it may shrink, never grow."""
    s = 1 if side == "L" else -1
    b = BONES
    arm = tube([(s * 0.17, 0, 0.755), b[f"fore{side}"][0], b[f"hand{side}"][0]], [0.079, 0.075, 0.068], k=0.03)
    # The slope the game gives his shoulders would leave a lump past the elbow.
    straight = tube([(s * 0.140, 0, 0.735), (s * 0.300, 0, 0.592), (s * 0.420, -0.010, 0.480)], [0.080, 0.072, 0.069], k=0.03)
    arm = both(arm, lambda p: straight(settled(p)), k=0.008)
    palm = ellipsoid((s * 0.434, -0.012, 0.458), (0.060, 0.075, 0.070))
    fingers = [cone((s * 0.446, y, 0.436), (s * 0.450, y * 1.08 - 0.001, 0.395 + abs(y + 0.012) * 0.30), 0.0315, 0.0295) for y in (-0.061, -0.012, 0.037)]
    thumb = cone((s * 0.396, -0.050, 0.480), (s * 0.362, -0.067, 0.429), 0.029, 0.0265)
    return warp(union(union(union(arm, palm, k=0.05), union(*fingers, k=0.004), k=0.022), thumb, k=0.010), 0.0008, 9)


def leg_field(side):
    s = 1 if side == "L" else -1
    return warp(tube([(s * 0.13, 0, 0.36), (s * 0.152, 0, 0.24), (s * 0.165, 0, 0.095)], [0.090, 0.082, 0.066], k=0.03), 0.0012, 9)


def sleeve_limit(bone, p):
    """Arms move sleeves, not the sides of the shirt."""
    if bone[:3] not in ("arm", "for"):
        return 1.0
    x, z = np.abs(p[:, 0]), p[:, 2]
    outside = np.clip((x - 0.185 - np.clip(0.70 - z, 0, 0.3) * 0.45) / 0.090, 0, 1)
    return outside ** 2 * (3 - 2 * outside) + 1e-4


def torso_field(extra=0.0):
    core = tube([(0, 0, 0.50), (0, 0, 0.62), (0, 0, 0.70)], [0.185, 0.185, 0.165], k=0.05)
    wide = ellipsoid((0, 0.0, 0.560), (0.232, 0.190, 0.255))
    return grow(union(core, wide, k=0.06), extra)


def ring(field, center, u, v, angles):
    """Where rays from center in the plane of u and v leave a shape."""
    center, u, v = (np.array(a, dtype=float) for a in (center, u, v))
    rays = np.cos(angles)[:, None] * u + np.sin(angles)[:, None] * v
    near, far = np.zeros(len(rays)), np.full(len(rays), np.nan)
    for t in np.arange(0.004, 0.42, 0.004):
        out = field((center + rays * t).astype(np.float32)) > 0
        far = np.where(np.isnan(far) & out, t, far)
    far = np.nan_to_num(far, nan=0.42)
    near = far - 0.004
    for _ in range(10):
        t = (near + far) / 2
        out = field((center + rays * t[:, None]).astype(np.float32)) > 0
        near, far = np.where(out, near, t), np.where(out, t, far)
    return center + rays * far[:, None]


LIGHT = {}  # ribbon name -> how to make the light mesh that carries its bake


def light(field, bounds, cell, faces, mat):
    """A light mesh made from a plainer shape than the one it carries the bake of."""
    source = sculpt("plain", field, bounds, cell, mat)
    low = reduce(source, faces)
    bpy.data.objects.remove(source)
    return low


def ribbon(name, path, field, wide, thick, mat, light, closed=False):
    """A flat strip of trim lying on a garment. light: points along the light mesh."""
    normals = gradient(field, path)
    path = np.asarray(path) + normals * thick * 0.25
    fine = sweep(name, path, wide, mat, sides=10, closed=closed, flat=thick / wide, normals=normals)
    pick = np.linspace(0, len(path), light, endpoint=False).astype(int) if closed else np.linspace(0, len(path) - 1, light).round().astype(int)
    LIGHT[fine.name] = lambda: sweep(name + ".low", path[pick], wide * 1.04, mat, sides=6, closed=closed, flat=thick / wide, normals=normals[pick])
    return fine


CUFF, CUFF_WAY = (0.297, 0, 0.594), (0.70, 0, -0.71)


def shirt_solid():
    """The rash guard as the game shows it, without folds: closed at the top, where his head sits."""
    trunk = union(tube([(0, 0, 0.47), (0, 0, 0.62), (0, 0, 0.712)], [0.186, 0.184, 0.168], k=0.05), ellipsoid((0, 0, 0.490), (0.219, 0.189, 0.330)), k=0.05)
    sleeve = mirror(tube([(0.080, 0, 0.722), (0.190, 0, 0.694), (0.360, 0, 0.532)], [0.084, 0.079, 0.0745], k=0.04))
    return union(trunk, sleeve, k=0.045)


def rash_guard():
    """Fitted top with snug sleeves, a rolled collar, raglan seams and flat stitching."""
    half = 0.0065
    solid = shirt_solid()
    folds = lambda p: solid(p) - 0.0018 * np.sin(p[..., 2] * 88 + noise(p * 5) * 2.6) * np.exp(-((np.abs(p[..., 0]) - 0.19) / 0.07) ** 2) * np.exp(-((p[..., 2] - 0.545) / 0.055) ** 2) - 0.0025 * noise(p * 7 + 3)
    outer = grow(folds, half)
    around = np.linspace(0, 2 * math.pi, 72, endpoint=False)
    cloth = material("cloth:primary", "#06b6c6", mottled(0.88, 5), rough=0.62, bump=weave())
    sleeve_end = lambda p: np.minimum(mirror(plane(CUFF, CUFF_WAY))(p), np.abs(p[..., 0]) - 0.215 - 0.022 * smooth(p[..., 2], 0.550, 0.505))
    top = both(shell(folds, half), plane((0, 0, 0.446), (0, 0, -1)), sleeve_end, k=0.007)
    collar, _ = surface(outer, np.stack([0.151 * np.cos(around), 0.146 * np.sin(around), np.full(72, 1.0)], 1), (0, 0, -1))
    band = tube([*collar, collar[0]], 0.0070, k=0.002)

    def whole(p):
        d = top(p)
        # A tube of many short pieces is slow to look up, so only do it nearby.
        near = np.abs(p[..., 2] - 0.805) < 0.045
        d[near] = smin(d[near], band(p[near]), 0.006)
        return d
    obj = sculpt("rash-guard", whole, ((-0.40, -0.23, 0.43), (0.40, 0.23, 0.86)), 0.0036, cloth)
    piping = material("cloth:trim", "#eef3f2", mottled(0.9, 30), rough=0.6)
    trims = []
    for s in (1, -1):
        # The raglan seam runs from the collar round under the arm and up the back in one piece.
        a, b = np.array([s * 0.110, 0, 0.800]), np.array([s * 0.2125, 0, 0.590])
        down = (b - a) / np.linalg.norm(b - a)
        middle = a + (b - a) * 0.42
        path = ring(outer, middle, down, (0, 1, 0), np.linspace(-math.pi * 0.86, math.pi * 0.86, 110))
        way = np.array([s * CUFF_WAY[0], 0, CUFF_WAY[2]])
        cuff = np.array([s * CUFF[0], 0, CUFF[2]])
        # Down each side it stops short of the cuff, out of sight in the armpit.
        path = path[(path[:, 2] < 0.800) & ((path - cuff) @ way < -0.026)]
        for half_way in (path[path[:, 1] < 0], path[path[:, 1] > 0]):
            trims.append(ribbon("raglan", half_way, outer, 0.0072, 0.0022, piping, 16))
        for front in (-1, 1):
            line = curve([(s * 0.177, 0.664), (s * 0.176, 0.630), (s * 0.168, 0.570), (s * 0.172, 0.500), (s * 0.180, 0.452)], 40)
            path, _ = surface(grow(solid, half + 0.0008), np.array([(x, front * 0.5, z) for x, z in line]), (0, -front, 0))
            trims.append(ribbon("side", path, outer, 0.0072, 0.0022, piping, 14))
        path = ring(outer, cuff - way * 0.019, (s * CUFF_WAY[2], 0, -CUFF_WAY[0]), (0, 1, 0), around)
        trims.append(ribbon("cuff", path[np.abs(path[:, 0]) > 0.222], outer, 0.0034, 0.0016, piping, 24))
    path = ring(outer, (0, 0, 0.472), (1, 0, 0), (0, 1, 0), np.linspace(0, 2 * math.pi, 96, endpoint=False))
    trims.append(ribbon("hem", path, outer, 0.0032, 0.0016, piping, 32, closed=True))
    return obj, trims


def shorts_hem(p):
    """Height of the hem: level, with a rounded notch at each side seam."""
    outside = smooth(np.abs(p[..., 0]), 0.17, 0.22)
    return 0.257 + 0.058 * np.clip(1 - np.abs(p[..., 1]) / 0.060, 0, 1) ** 2.0 * outside


def shorts_solid():
    outside = CubicLine([0.18, 0.27, 0.32, 0.37, 0.42, 0.45, 0.50], [0.259, 0.259, 0.257, 0.249, 0.231, 0.203, 0.190])
    inside = CubicLine([0.18, 0.27, 0.32, 0.36, 0.50], [0.036, 0.027, 0.012, -0.020, -0.060])

    def leg(p):
        x, y, z = np.abs(p[..., 0]), p[..., 1], p[..., 2]
        out, back = outside(z), inside(z)
        wide, deep = (out - back) / 2, 0.136 - 0.10 * np.clip(z - 0.30, 0, 0.2)
        d = ((np.abs(x - (out + back) / 2) / wide) ** 2.2 + (np.abs(y) / deep) ** 2.2) ** (1 / 2.2) - 1
        return d * np.minimum(wide, deep) * 0.9
    waist = ellipsoid((0, 0, 0.440), (0.194, 0.160, 0.110))
    return union(leg, waist, k=0.040)


def shorts():
    solid = shorts_solid()
    folds = lambda p: solid(p) - 0.0028 * noise(p * vec(9, 9, 5) + 9) - 0.0015 * np.sin(np.arctan2(p[..., 1], np.abs(p[..., 0]) - 0.14) * 6) * np.clip((0.38 - p[..., 2]) * 8, 0, 1)
    half = 0.0070
    body = cut(shell(folds, half), lambda p: -np.maximum(shorts_hem(p) - p[..., 2], p[..., 2] - 0.478), k=0.005)
    cloth = material("cloth:secondary", "#fb6a45", mottled(0.88, 5), rough=0.7, bump=weave())
    obj = sculpt("board-shorts", body, ((-0.32, -0.22, 0.22), (0.32, 0.22, 0.50)), 0.0038, cloth)
    piping = material("cloth:trim", "#f3f5f5", mottled(0.9, 30), rough=0.6)
    outer = grow(folds, half)
    trims = []
    for s in (1, -1):
        angles = np.linspace(0, 2 * math.pi, 121)[:-1]
        center = np.tile([s * 0.146, 0, 0.275], (120, 1))
        for _ in range(5):
            path = ring(outer, center, (s, 0, 0), (0, 1, 0), angles)
            center[:, 2] = shorts_hem(path) + 0.004
        trims.append(ribbon("binding", path, outer, 0.0092, 0.0050, piping, 60, closed=True))
        line = np.array([(s * 0.5, 0.0, z) for z in np.linspace(0.468, 0.318, 24)])
        side, _ = surface(outer, line, (-s, 0, 0))
        trims.append(ribbon("stripe", side, outer, 0.0070, 0.0030, piping, 8))
    return obj, trims


def shoe(side):
    """A slim slip-on: low toe, a line where the canvas meets the sole, and a tread. Built straight, then turned out."""
    s = 1 if side == "L" else -1
    at = (s * 0.172, 0, 0)

    wide = CubicLine([-0.24, -0.18, -0.11, -0.03, 0.05, 0.14], [0.082, 0.094, 0.096, 0.087, 0.081, 0.082])
    tall = CubicLine([-0.24, -0.20, -0.155, -0.10, -0.05, 0.14], [0.060, 0.086, 0.117, 0.150, 0.172, 0.176])
    line = CubicLine([-0.100, -0.082, -0.045, 0.005, 0.055, 0.100, 0.140], [0.152, 0.147, 0.126, 0.110, 0.115, 0.133, 0.138])

    def upper(p, shrink=0.0):
        x, y, z = np.abs(p[..., 0] - at[0]), p[..., 1], np.maximum(p[..., 2] - 0.035, 0)
        w, h, t = wide(y) - shrink, tall(y) - 0.035 - shrink, np.abs(y + 0.051) / (0.185 - shrink)
        return ((t ** 2.6 + (x / w) ** 2.0) ** 1.25 + (z / h) ** 2.5) ** (1 / 2.5) - 1
    upper = evened(upper)
    hole = lambda p: np.maximum(np.maximum(upper(p) + 0.0085, -0.092 - p[..., 1]), 0.032 - p[..., 2])
    canvas = both(cut(upper, hole, k=0.004), lambda p: (p[..., 2] - line(p[..., 1])) * 0.9, plane((0, 0, 0.026), (0, 0, -1)), k=0.004)
    spring = lambda y: 0.014 * np.clip((-0.13 - y) / 0.11, 0, 1) ** 2 + 0.005 * np.clip((y - 0.08) / 0.06, 0, 1) ** 2

    def flat(p, grow=0.0055):
        t = np.abs(p[..., 1] + 0.051) / (0.185 + grow)
        return (t ** 2.6 + (np.abs(p[..., 0] - at[0]) / (wide(p[..., 1]) + grow)) ** 2.0) ** 0.5 - 1
    flat = evened(flat)

    def slab(p):
        z = p[..., 2] - spring(p[..., 1])
        d = np.stack([flat(p) + 0.006, np.abs(z - 0.0185) - 0.0185 + 0.006], -1)
        return length(np.maximum(d, 0)) + np.minimum(d.max(-1), 0) - 0.006

    def sole(p):
        # A groove under the rim, and shallow slots cut up from the ground.
        z = p[..., 2] - spring(p[..., 1])
        around = np.arctan2((p[..., 0] - at[0]) / 0.090, (p[..., 1] + 0.051) / 0.185) / (2 * math.pi)
        slots = np.exp(-(((around * 32) % 1 - 0.5) / 0.14) ** 2) * smooth(z, 0.017, 0.011)
        return slab(p) + 0.0026 * np.exp(-((z - 0.0265) / 0.0030) ** 2) + 0.0036 * slots
    cloth = material("cloth:shoe", "#eef1fa", mottled(0.95, 9), rough=0.62, bump=mesh_bump)
    rubber = material("rubber:sole", "#eceff8", mottled(0.95, 7), rough=0.50)
    bounds = ((at[0] - 0.12, -0.26, -0.01), (at[0] + 0.12, 0.16, 0.18))
    # The opening's bound edge, down one side from the tongue, round the heel and back up the other.
    def open_to(y):
        level = np.clip((line(y) - 0.035) / (tall(y) - 0.035), 0, 1)
        return (1 - level ** 2.5) ** 0.8 - (np.abs(y + 0.051) / 0.185) ** 2.6
    ys = np.linspace(-0.0915, 0.134, 400)
    heel = ys[open_to(ys) > 0].max()
    ys = heel - (heel + 0.0915) * (1 - np.sin(np.linspace(0, math.pi / 2, 30)))
    half = np.maximum(wide(ys) * np.sqrt(np.clip(open_to(ys), 0, 1)) - 0.004, 0)
    edge = np.concatenate([np.stack([at[0] + half, ys, line(ys)], 1), np.stack([at[0] - half, ys, line(ys)], 1)[::-1]])
    binding = tube([*edge, edge[0]], 0.0050, k=0.002)

    def bound(p):
        d = canvas(p)
        near = p[..., 2] > 0.09
        d[near] = smin(d[near], binding(p[near]), 0.003)
        return d

    top = sculpt(f"upper{side}", bound, bounds, 0.0030, cloth)
    p = np.empty(len(top.data.vertices) * 3, dtype=np.float32)
    top.data.vertices.foreach_get("co", p)
    p = p.reshape(-1, 3)
    # Open knit over the instep, smooth at the toe and heel.
    toe = lambda x: -0.163 - 0.040 * ((x - at[0]) / 0.084) ** 2
    knit = smooth(p[:, 1] - toe(p[:, 0]), 0.000, 0.004) * smooth(-0.004 - p[:, 1] - 0.45 * (p[:, 2] - 0.03), 0.0, 0.004)
    top.data.attributes.new("knit", "FLOAT", "POINT").data.foreach_set("value", knit.astype(np.float32))
    x = np.linspace(-0.084, 0.084, 36)
    cap, _ = surface(upper, np.stack([at[0] + x, toe(at[0] + x), np.full(36, 0.4)], 1), (0, 0, -1))
    parts = [top, sculpt(f"sole{side}", sole, bounds, 0.0030, rubber)]
    parts.append(ribbon(f"cap{side}", cap[cap[:, 2] > 0.034], upper, 0.0034, 0.0030, rubber, 14))
    plain = LIGHT[parts[-1].name]
    LIGHT[parts[-1].name] = lambda: turn_out(plain(), at, s * 20)
    LIGHT[parts[1].name] = lambda: turn_out(light(slab, bounds, 0.0045, 900, rubber), at, s * 20)
    for obj in parts:
        turn_out(obj, at, s * 20)
    return parts


def evened(field):
    """Rescale a shape given by powers and ratios until it reads as a distance near its surface."""
    def result(p):
        d = field(p)
        e = 0.0015
        slope = sum(((field(p + vec(*(e * (i == k) for i in range(3)))) - d) / e) ** 2 for k in range(3))
        return d / np.maximum(np.sqrt(slope), 1.0)
    return result


def turn_out(obj, center, degrees):
    count = len(obj.data.vertices)
    p = np.empty(count * 3, dtype=np.float32)
    obj.data.vertices.foreach_get("co", p)
    p = (p.reshape(-1, 3) - vec(*center)) @ rotation(z=degrees).T + vec(*center)
    obj.data.vertices.foreach_set("co", p.ravel())
    obj.data.update()
    return obj


class CubicLine:
    """A smooth curve through points, level past its ends."""

    def __init__(self, x, y):
        self.x = np.linspace(x[0], x[-1], 200)
        path = curve(np.stack([x, y], 1), 400)
        self.y = np.interp(self.x, path[:, 0], path[:, 1])

    def __call__(self, x):
        return np.interp(x, self.x, self.y)


def mesh_bump(n):
    where = coords(n)
    knit = n("ShaderNodeTexVoronoi", {"Vector": where, "Scale": 190.0}, feature="F1").outputs["Distance"]
    mask = n("ShaderNodeAttribute", attribute_name="knit").outputs["Fac"]
    return n.math("MULTIPLY", n.math("MULTIPLY", knit, mask), -1.0), 0.0021


def body_parts():
    parts = {"head": build_head()}
    for side in "LR":
        s = 1 if side == "L" else -1
        low, high = sorted((s * 0.10, s * 0.53))
        parts[f"arm{side}"] = sculpt(f"arm{side}", limb_field(side), ((low, -0.13, 0.33), (high, 0.10, 0.86)), 0.0036, peel(part=".limb", scale=78, depth=0.0032))
        low, high = sorted((s * 0.02, s * 0.27))
        parts[f"leg{side}"] = sculpt(f"leg{side}", leg_field(side), ((low, -0.12, 0.05), (high, 0.12, 0.46)), 0.0045, peel(part=".limb", scale=78, depth=0.0032))
    return parts


# --- export ------------------------------------------------------------------------------------

GROUPS = {
    "leaf": ["leaf1", "leaf2", "leaf3"],
    "torso": ["hips", "chest", "armL", "armR", "foreL", "foreR"],
    "shorts": ["hips", "thighL", "thighR"],
}


def body():
    """Bare Deke: peel, leaf and every face he can pull."""
    parts = body_parts()
    budget = {"head": 7000, "armL": 2600, "armR": 2600, "legL": 700, "legR": 700}
    pairs, bones = [], []
    for name, high in parts.items():
        pairs.append((high, reduce(high, budget[name])))
        side = name[-1]
        bones.append(["head"] if name == "head" else [f"arm{side}", f"fore{side}", f"hand{side}"] if name.startswith("arm") else [f"thigh{side}", f"shin{side}"])
    for high in leaf_parts():
        pairs.append((high, reduce(high, 1900 if high.name.startswith("leaf") else 300)))
        bones.append(["head"] if high.name.startswith("stem") else GROUPS["leaf"])
    lows = bake("body", pairs, 2048)
    armature = rig("deke", BONES)
    for low, allowed in zip(lows, bones):
        skin(low, armature, BONES, allowed)
    skin_mesh = join("body", lows)
    face = face_parts(SOCKET)
    pieces = [skin_mesh]
    for side in "LR":
        pieces += [face[f"eye{side}"], join(f"brow{side}", [face[f"brow{side}"]])]
    pieces.append(join("rims", [face["rimL"], face["rimR"]]))
    pieces.append(smile())
    pieces.append(join("laugh", laugh()))
    pieces.append(join("oh", laugh(0.042, 1.015, 0.915, "oh")))
    for piece in pieces[1:]:
        skin(piece, armature, BONES, ["head"])
    export("deke", [armature, *pieces], quality=80)


def dress(name, pieces, size=512, limit=None, view=(24, 14), as_seen=False):
    """Publish something Deke wears: assets/wear/<name>.glb on his rig, plus its picture for the
    wardrobe. pieces: (mesh, triangle budget or a light mesh in a tuple, bones it may follow).
    as_seen: the pieces are modelled the way the game will show them, after it slopes his shoulders."""
    card(name, [high for high, _, _ in pieces], *view)
    lows = bake(name, [(high, budget[0] if isinstance(budget, tuple) else reduce(high, budget)) for high, budget, _ in pieces], size)
    armature = rig("deke", BONES)
    for low, (_, _, bones) in zip(lows, pieces):
        if as_seen:
            unsettle(low)
        skin(low, armature, BONES, bones, limit=limit)
    export(f"wear/{name}", [armature, join(name, lows)])


def cloth(solid, cords, faces, bones):
    return [(solid, faces, bones)] + [(c, (LIGHT[c.name](),), bones) for c in cords]


def shoes():
    pieces = []
    for side in "LR":
        top, sole, cap = shoe(side)
        pieces += [(top, 2200, [f"foot{side}"]), (sole, (LIGHT[sole.name](),), [f"foot{side}"]), (cap, (LIGHT[cap.name](),), [f"foot{side}"])]
    return pieces


TARGETS = {
    "deke": body,
    "rash-guard": lambda: dress("rash-guard", cloth(*rash_guard(), 4600, GROUPS["torso"]), 1024, sleeve_limit, as_seen=True),
    "board-shorts": lambda: dress("board-shorts", cloth(*shorts(), 3000, GROUPS["shorts"])),
    "water-shoes": lambda: dress("water-shoes", shoes(), view=(38, 22)),
}
