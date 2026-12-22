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


def head_field():
    body = ellipsoid(HEAD, (0.385, 0.342, 0.300))
    shoulders = ellipsoid((0, 0, 1.235), (0.195, 0.18, 0.170))
    knobs = [ellipsoid((math.cos(a) * 0.090, math.sin(a) * 0.086, 1.438 + 0.014 * math.sin(a * 3 + 1)), (0.059, 0.057, 0.058 + 0.008 * math.cos(a * 2)))
             for a in np.linspace(0, 2 * math.pi, 9)[:-1] + 0.25]
    lower = [sphere((math.cos(a) * 0.128, math.sin(a) * 0.122, 1.385), 0.030) for a in np.linspace(0, 2 * math.pi, 14)[:-1]]
    crown = union(*knobs, ellipsoid((0, 0, 1.435), (0.07, 0.07, 0.040)), k=0.010)
    return warp(union(union(body, shoulders, k=0.16), union(*lower, k=0.012), crown, k=0.016), 0.0045, 7)


def peel(tint="#ffae08", part="", **skin):
    """part names a second peel, with its own grain, that takes the same tint."""
    return material("peel:peel" + part, tint, peel_color, rough=0.34, bump=pebbles(**skin), coat=0.35)


def build_head():
    head = sculpt("head", head_field(), ((-0.42, -0.38, 0.77), (0.42, 0.38, 1.54)), 0.0045, peel())
    return head


def leaf_parts():
    """A cupped blade with a raised midrib, folded side veins and a curled tip."""
    spine = curve([(0.030, 0.0, 1.555), (0.080, 0.035, 1.598), (0.155, 0.085, 1.620), (0.240, 0.140, 1.602), (0.320, 0.185, 1.548), (0.390, 0.215, 1.462)], 41)
    width = np.array([0.084 * math.sin(math.pi * min(1, t) ** 0.82) ** 0.86 if 0 < t < 1 else 0.001 for t in np.linspace(0, 1, 41)])
    across = np.linspace(-1, 1, 23)
    verts, faces = [], []
    ahead = np.gradient(spine, axis=0)
    ahead /= np.linalg.norm(ahead, axis=1, keepdims=True)
    for layer in (1, -1):
        for i, point in enumerate(spine):
            tilt = np.array([-0.30, 0.50, 0.82])
            side = tilt - ahead[i] * (tilt @ ahead[i])
            side /= np.linalg.norm(side)
            up = np.cross(ahead[i], side)
            up *= np.sign(up[2]) or 1
            for v in across:
                vein = 0.0024 * math.cos((i / 41 * 7.5 - abs(v) * 1.1) * 2 * math.pi) * min(1, abs(v) * 4) * (1 - abs(v)) * 2
                fold = 0.30 * abs(v) ** 1.5 * width[i]
                edge = 0.0035 * (1 - abs(v) ** 6)
                verts.append(point + side * v * width[i] + up * (fold + vein + layer * edge))
    n, m = len(spine), len(across)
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
        where = coords(node)
        value = node("ShaderNodeTexNoise", {"Vector": where, "Scale": 9.0, "Detail": 3.0}).outputs[0]
        return node.ramp(value, (0.3, (0.62, 0.80, 0.45)), (0.7, (1.0, 1.0, 1.0)))
    blade = add("leaf", verts, faces, material("leaf:leaf", "#76a90c", green, rough=0.42, coat=0.2))
    modify(blade, "WELD", merge_threshold=0.0006)
    modify(blade, "SUBSURF", levels=1, render_levels=1)
    rib = sweep("rib", spine + np.array([0, 0, 0.002]), np.linspace(0.0065, 0.0012, 41), material("leaf:rib", "#a9d14b", rough=0.45), sides=8)
    stem = sculpt("stem", tube([(0.0, 0, 1.43), (0.010, 0, 1.50), (0.022, 0, 1.555), (0.030, 0.0, 1.592)], [0.020, 0.016, 0.015, 0.019]),
                  ((-0.04, -0.04, 1.40), (0.07, 0.04, 1.63)), 0.003, material("leaf:stem", "#6f9a22", mottled(0.7, 14), rough=0.6))
    return [blade, rib, stem]


def on_face(points, lift=0.0, field=None):
    """Drop front-view (x, z) points onto the head."""
    field = field or head_field()
    origins = np.array([(x, -0.6, z) for x, z in points])
    hits, normals = surface(field, origins, (0, 1, 0))
    return hits + normals * lift, normals


EYE = (0.122, 1.112)


def eye_image(size=256):
    """Sclera, iris, pupil and catchlights; the game slides this texture to aim the eyes."""
    if "eye" in bpy.data.images:
        return bpy.data.images["eye"]
    y, x = np.mgrid[0:size, 0:size] / (size - 1) * 2 - 1
    soft = lambda d, w=0.022: np.clip(0.5 - d / w, 0, 1)[..., None]
    color = np.ones((size, size, 3)) * (1.0, 0.982, 0.945)
    color = color * (1 - 0.16 * np.clip(np.hypot(x, y * 1.05) - 0.62, 0, 1)[..., None] * 2)
    iris = np.hypot(x / 0.60, y / 0.70)
    brown = np.array([0.20, 0.075, 0.03]) * (0.55 + 0.9 * np.clip(-y * 0.8 + 0.25, 0, 1))[..., None]
    color = color * (1 - soft(iris - 1)) + brown * soft(iris - 1)
    pupil = soft(np.hypot(x / 0.42, y / 0.52) - 1, 0.12)
    color = color * (1 - pupil) + np.array([0.018, 0.010, 0.010]) * pupil
    for cx, cy, r, a in ((-0.20, 0.32, 0.15, 1.0), (0.20, -0.34, 0.07, 0.5)):
        dot = soft(np.hypot(x - cx, (y - cy) * 0.9) - r, 0.05) * a
        color = color * (1 - dot) + dot
    image = bpy.data.images.new("eye", size, size, alpha=False)
    image.pixels.foreach_set(np.concatenate([color, np.ones((size, size, 1))], -1).astype(np.float32).ravel())
    image.update()
    image.pack()
    return image


def face_parts():
    parts = {}
    white = material("eye:white", "#ffffff", lambda n: n("ShaderNodeTexImage", {"Vector": n("ShaderNodeUVMap").outputs[0]}, image=eye_image()).outputs[0], rough=0.16, coat=0.6)
    ink = material("ink:ink", "#4c2310", rough=0.4)
    for side, sign in (("L", 1), ("R", -1)):
        center, normal = on_face([(sign * EYE[0], EYE[1])])
        center, normal = center[0], normal[0]
        # The eye is a shallow dome turned to follow the head.
        right = np.cross(np.array([0, 0, 1.0]), normal)
        right /= np.linalg.norm(right)
        up = np.cross(normal, right)
        basis = np.stack([right, up, normal], 1)
        verts, faces, uvs = [], [], []
        rings, spokes = 18, 48
        for r in range(rings + 1):
            t = r / rings
            for s in range(spokes):
                a = 2 * math.pi * s / spokes
                x, y = math.sin(t * math.pi / 2) * math.cos(a), math.sin(t * math.pi / 2) * math.sin(a)
                verts.append(center + basis @ np.array([x * 0.069, y * 0.079, math.cos(t * math.pi / 2) * 0.020 - 0.008]))
                uvs.append((x * 0.5 + 0.5, y * 0.5 + 0.5))
        for r in range(rings):
            for s in range(spokes):
                a, b = r * spokes + s, r * spokes + (s + 1) % spokes
                faces.append((a, a + spokes, b + spokes, b))
        eye = add(f"eye{side}", verts, faces, white)
        layer = eye.data.uv_layers.new(name="uv")
        for loop in eye.data.loops:
            layer.data[loop.index].uv = uvs[loop.vertex_index]
        parts[f"eye{side}"] = eye
        ring = [center + basis @ np.array([math.cos(a) * 0.0693, math.sin(a) * 0.0793, -0.008]) for a in np.linspace(0, 2 * math.pi, 48, endpoint=False)]
        parts[f"rim{side}"] = sweep(f"rim{side}", snap(head_field(), ring) + normal * 0.0002, 0.0022, ink, closed=True, sides=8)
        brow = curve([(sign * 0.085, 1.243), (sign * 0.115, 1.262), (sign * 0.150, 1.262), (sign * 0.180, 1.240)], 20)
        path, normals = on_face(brow, 0.006)
        parts[f"brow{side}"] = sweep(f"brow{side}", path, 0.0105 * np.sin(np.linspace(0.35, math.pi - 0.35, 20)) ** 0.6, ink, sides=10, flat=0.6, normals=normals)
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
    s = 1 if side == "L" else -1
    b = BONES
    arm = tube([(s * 0.17, 0, 0.755), b[f"fore{side}"][0], b[f"hand{side}"][0]], [0.080, 0.079, 0.072], k=0.03)
    palm = ellipsoid((s * 0.432, -0.012, 0.462), (0.064, 0.076, 0.072))
    fingers = [cone((s * 0.446, -0.012 + y, 0.436), (s * 0.450, -0.014 + y * 1.08, 0.392 + abs(y) * 0.30), 0.033, 0.031) for y in (-0.050, 0.0, 0.050)]
    thumb = cone((s * 0.395, -0.050, 0.475), (s * 0.356, -0.072, 0.420), 0.032, 0.030)
    return warp(union(union(arm, palm, k=0.04), union(*fingers, k=0.007), thumb, k=0.016), 0.0012, 9)


def leg_field(side):
    s = 1 if side == "L" else -1
    return warp(tube([(s * 0.13, 0, 0.36), (s * 0.152, 0, 0.24), (s * 0.168, 0, 0.09)], [0.092, 0.084, 0.076], k=0.03), 0.002, 9)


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


def rash_guard():
    """Fitted top: torso and sleeves blended, hollow, with thick hems and pale piping."""
    solid = union(torso_field(0.006), mirror(tube([(0.10, 0, 0.735), (0.235, 0, 0.700), (0.350, 0, 0.590)], [0.105, 0.102, 0.094], k=0.03)), k=0.055)
    folds = lambda p: solid(p) - 0.0035 * np.sin(p[..., 2] * 62 + noise(p * 5) * 3.2) * np.exp(-((np.abs(p[..., 0]) - 0.17) / 0.09) ** 2) - 0.004 * noise(p * 7 + 3)
    sleeve_end = lambda p: np.minimum(mirror(plane((0.312, 0, 0.627), (0.72, 0, -0.70)))(p), np.abs(p[..., 0]) - 0.250)
    top = both(shell(folds, 0.0085), plane((0, 0, 0.8165), (0, 0.05, 1)), plane((0, 0, 0.449), (0, 0, -1)), sleeve_end, k=0.008)
    cloth = material("cloth:primary", "#06b6c6", mottled(0.88, 5), rough=0.62, bump=weave())
    obj = sculpt("rash-guard", top, ((-0.45, -0.24, 0.43), (0.45, 0.24, 0.84)), 0.0042, cloth)
    piping = material("cloth:trim", "#e9f1ee", mottled(0.9, 30), rough=0.6)
    outer = grow(folds, 0.0085)
    cords = []
    for sign in (1, -1):
        for front in (-1, 1):
            seam = [(sign * 0.112, front * 0.12, 0.800), (sign * 0.172, front * 0.16, 0.735), (sign * 0.212, front * 0.16, 0.665), (sign * 0.212, front * 0.14, 0.560), (sign * 0.202, front * 0.13, 0.458)]
            path = snap(outer, curve(seam, 40))
            cords.append(sweep("seam", path, 0.0048, piping, sides=6, normals=gradient(outer, path)))
        ring = [(sign * (0.294 + 0.095 * 0.70 * math.cos(a)), 0.095 * math.sin(a), 0.645 + 0.095 * 0.72 * math.cos(a)) for a in np.linspace(0, 2 * math.pi, 44, endpoint=False)]
        path = snap(outer, ring)
        cords.append(sweep("cuff", path, 0.0036, piping, sides=6, closed=True, normals=gradient(outer, path)))
    hem = snap(outer, [(0.22 * math.cos(a), 0.19 * math.sin(a), 0.474) for a in np.linspace(0, 2 * math.pi, 90, endpoint=False)])
    hem[:, 2] = 0.474
    cords.append(sweep("hem", hem, 0.0028, piping, sides=6, closed=True))
    return obj, cords


def shorts():
    leg = mirror(tube([(0.095, 0, 0.44), (0.132, -0.002, 0.33), (0.146, -0.004, 0.24)], [0.112, 0.128, 0.136], k=0.03))
    waist = ellipsoid((0, 0, 0.445), (0.206, 0.168, 0.110))
    solid = union(leg, waist, k=0.05)
    folds = lambda p: solid(p) - 0.004 * noise(p * vec(9, 9, 5) + 9) - 0.0025 * np.sin(np.arctan2(p[..., 1], np.abs(p[..., 0]) - 0.14) * 7) * np.clip((0.40 - p[..., 2]) * 8, 0, 1)
    hem = lambda p: 0.262 + 0.030 * np.exp(-((np.abs(p[..., 0]) - 0.285) / 0.045) ** 2) - p[..., 2]
    top = plane((0, 0, 0.478), (0, 0, 1))
    body = cut(shell(folds, 0.008), lambda p: -np.maximum(hem(p), top(p)), k=0.006)
    cloth = material("cloth:secondary", "#fb6a45", mottled(0.88, 5), rough=0.7, bump=weave())
    obj = sculpt("board-shorts", body, ((-0.32, -0.22, 0.22), (0.32, 0.22, 0.50)), 0.0042, cloth)
    piping = material("cloth:trim", "#e9f1ee", mottled(0.9, 30), rough=0.6)
    outer = grow(folds, 0.0075)
    cords = []
    for sign in (1, -1):
        ring = np.array([(sign * (0.148 + 0.145 * math.cos(a)), 0.145 * math.sin(a), 0.27) for a in np.linspace(0, 2 * math.pi, 72, endpoint=False)], dtype=np.float32)
        for _ in range(8):
            ring[:, 2] += hem(ring)
            ring = snap(outer, ring, 3)
        ring[:, 2] += hem(ring)
        cords.append(sweep("hem", ring, 0.0085, piping, sides=8, closed=True, normals=gradient(outer, ring)))
        side = snap(outer, curve([(sign * 0.225, -0.01, 0.468), (sign * 0.255, -0.01, 0.40), (sign * 0.285, -0.01, 0.30)], 24))
        cords.append(sweep("stripe", side, 0.0070, piping, sides=6, normals=gradient(outer, side)))
    return obj, cords


def shoe(side):
    s = 1 if side == "L" else -1
    turn = (0, 0, s * 14)
    at = (s * 0.180, -0.045, 0)
    upper = union(ellipsoid((at[0], at[1] - 0.070, 0.072), (0.102, 0.128, 0.076)), ellipsoid((at[0], at[1] + 0.055, 0.092), (0.086, 0.100, 0.084)), k=0.06)
    opening = cut(upper, cone((at[0] - s * 0.012, 0.0, 0.13), (at[0] - s * 0.012, 0.0, 0.26), 0.070, 0.074), k=0.012)
    opening = both(turned(opening, (at[0], 0, 0), turn), plane((0, 0, 0.026), (0, 0, -1)), k=0.01)
    sole = turned(union(cylinder((at[0], at[1] - 0.080, 0.022), 0.104, 0.022, 0.012), cylinder((at[0], at[1] + 0.065, 0.022), 0.088, 0.022, 0.012), box((at[0], at[1], 0.022), (0.090, 0.075, 0.022), 0.012), k=0.05), (at[0], 0, 0), turn)
    grooves = lambda p: sole(p) + 0.0022 * np.exp(-((p[..., 2] - 0.024) / 0.0035) ** 2)
    canvas = material("cloth:shoe", "#f4f3f1", mottled(0.92, 9), rough=0.68, bump=weave(700, 0.0007))
    rubber = material("rubber:sole", "#efedea", mottled(0.93, 7), rough=0.55)
    bounds = ((at[0] - 0.16, -0.24, -0.01), (at[0] + 0.16, 0.15, 0.20))
    parts = [sculpt(f"upper{side}", opening, bounds, 0.0036, canvas), sculpt(f"sole{side}", grooves, bounds, 0.0036, rubber)]
    outer = lambda p: np.minimum(opening(p), sole(p))
    seam = snap(outer, [(at[0] + 0.115 * math.cos(a), at[1] - 0.075 - 0.02 * math.sin(a), 0.045 + 0.10 * math.sin(a)) for a in np.linspace(0.15, math.pi - 0.15, 40)])
    parts.append(sweep(f"toe{side}", seam, 0.0042, rubber, sides=6, normals=gradient(outer, seam)))
    return parts


def body_parts():
    parts = {"head": build_head()}
    for side in "LR":
        s = 1 if side == "L" else -1
        low, high = sorted((s * 0.10, s * 0.53))
        parts[f"arm{side}"] = sculpt(f"arm{side}", limb_field(side), ((low, -0.13, 0.33), (high, 0.10, 0.86)), 0.0036, peel(part=".limb", scale=44, depth=0.0045, pores=0.0008))
        low, high = sorted((s * 0.02, s * 0.27))
        parts[f"leg{side}"] = sculpt(f"leg{side}", leg_field(side), ((low, -0.12, 0.05), (high, 0.12, 0.46)), 0.0045, peel(part=".limb", scale=44, depth=0.0045, pores=0.0008))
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
        pairs.append((high, reduce(high, 1300 if high.name.startswith("leaf") else 300)))
        bones.append(["head"] if high.name.startswith("stem") else GROUPS["leaf"])
    lows = bake("body", pairs, 2048)
    armature = rig("deke", BONES)
    for low, allowed in zip(lows, bones):
        skin(low, armature, BONES, allowed)
    skin_mesh = join("body", lows)
    face = face_parts()
    pieces = [skin_mesh]
    for side in "LR":
        pieces += [face[f"eye{side}"], join(f"brow{side}", [face[f"brow{side}"]])]
    pieces.append(join("rims", [face["rimL"], face["rimR"]]))
    pieces.append(smile())
    pieces.append(join("laugh", laugh()))
    pieces.append(join("oh", laugh(0.042, 1.015, 0.915, "oh")))
    for piece in pieces[1:]:
        skin(piece, armature, BONES, ["head"])
    export("deke", [armature, *pieces])


def dress(name, pieces, size=512, limit=None, view=(24, 14)):
    """Publish something Deke wears: assets/wear/<name>.glb on his rig, plus its picture for the
    wardrobe. pieces: (mesh, triangle budget or a light mesh in a tuple, bones it may follow)."""
    card(name, [high for high, _, _ in pieces], *view)
    lows = bake(name, [(high, budget[0] if isinstance(budget, tuple) else reduce(high, budget)) for high, budget, _ in pieces], size)
    armature = rig("deke", BONES)
    for low, (_, _, bones) in zip(lows, pieces):
        skin(low, armature, BONES, bones, limit=limit)
    export(f"wear/{name}", [armature, join(name, lows)])


def cloth(solid, cords, faces, bones):
    return [(solid, faces, bones)] + [(c, 100000, bones) for c in cords]


def shoes():
    return [(part, faces, [f"foot{side}"]) for side in "LR" for part, faces in zip(shoe(side), (1800, 2200, 400))]


TARGETS = {
    "deke": body,
    "rash-guard": lambda: dress("rash-guard", cloth(*rash_guard(), 4200, GROUPS["torso"]), 1024, sleeve_limit),
    "board-shorts": lambda: dress("board-shorts", cloth(*shorts(), 3000, GROUPS["shorts"])),
    "water-shoes": lambda: dress("water-shoes", shoes(), view=(38, 22)),
}
