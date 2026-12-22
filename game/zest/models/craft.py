"""Watercraft. Every hull shares one footprint, seat, grips and footwells, so handling and Deke's pose never change."""
import math

import numpy as np

from kit import *

# Shared fit, in Blender space. The game reads the grips and footwells from empties in each file.
GRIP = (0.355, -0.170, 1.075)
FOOT = (0.265, 0.100, 0.470)
SEAT = (0, 0.260, 0.720)
RAIL = 0.47


def lerp(x, xs, ys):
    return np.interp(x, xs, ys).astype(np.float32)


def smooth(x, a, b):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def section(p, half, up, down, middle, power=2.3):
    """Signed-ish distance to a cross-section that varies along y; half/up/down/middle are arrays."""
    z = p[..., 2] - middle
    tall = np.where(z > 0, up, down)
    r = (np.abs(p[..., 0] / np.maximum(half, 1e-3)) ** power + np.abs(z / np.maximum(tall, 1e-3)) ** power) ** (1 / power)
    return np.where(half < 0.012, 0.05, (r - 1) * np.minimum(np.maximum(half, 0.012), tall))


FRONT, BACK = -0.98, 0.92


def reach(y):
    """How far along the hull y sits, with the blunter exponent aft."""
    return np.where(y < 0.10, (0.10 - y) / (0.10 - FRONT), (y - 0.10) / (BACK - 0.10)), np.where(y < 0.10, 2.2, 3.6)


def outline(y):
    """Half-width of the hull at the rail: a blunt egg nose and a rounder square stern."""
    t, q = reach(y)
    return 0.555 * np.clip(1 - np.clip(t, 0, 1) ** q, 0, 1) ** (1 / q) * (1 - 0.13 * np.clip(y - 0.10, 0, 1))


def rail(y):
    """The rail dips amidships and lifts toward both ends."""
    return RAIL + 0.050 * smooth(-y, 0.1, 0.95) + 0.045 * smooth(y, 0.15, 0.9)


def hull_field(p):
    """Everything below the rail: one egg, with soft chines running down to the keel."""
    y = p[..., 1]
    t, q = reach(y)
    x = np.abs(p[..., 0]) / (0.555 * (1 - 0.13 * np.clip(y - 0.10, 0, 1)))
    z = np.clip(rail(y) - p[..., 2], 0, 2) / 0.475
    cross = (x ** 2.1 + z ** 2.1) ** (1 / 2.1)
    egg = (cross ** q + t ** q) ** (1 / q) - 1
    chine = 0.018 * np.cos(np.clip(x, 0, 1) * math.pi * 3.2) * np.clip(z * 2, 0, 1) * np.clip((1 - t) * 3, 0, 1)
    return np.maximum(egg * 0.45 - chine, p[..., 2] - rail(y))


def cowl_top(y):
    return lerp(y, [-0.98, -0.93, -0.84, -0.70, -0.52, -0.34, -0.20, -0.08, 0.04, 0.16, 0.40, 0.70, 0.92], [0.05, 0.14, 0.235, 0.330, 0.410, 0.440, 0.425, 0.350, 0.215, 0.12, 0.09, 0.09, 0.05])


def deck_field(p):
    """The cream cowl: a tall bulge ahead of the rider falling away to the footwells and stern."""
    y = p[..., 1]
    half = outline(y) * lerp(y, [-0.98, -0.5, -0.1, 0.2, 0.92], [0.975, 0.965, 0.955, 0.97, 0.97])
    shape = section(p, half, np.maximum(cowl_top(y), 0.01), 0.10 + 0 * y, rail(y), 2.35)
    return np.maximum(shape, rail(y) - p[..., 2])


def tail_field():
    """The solid flank and stern deck the seat grows out of."""
    solid = lambda p: section(p, outline(p[..., 1]) * 0.968, lerp(p[..., 1], [-0.3, -0.12, 0.05, 0.20, 0.40, 0.65, 0.92], [0.12, 0.32, 0.355, 0.32, 0.215, 0.180, 0.13]), 0.1 + 0 * p[..., 1], rail(p[..., 1]), 5.0)
    return both(solid, plane((0, -0.16, 0), (0, -1, 0)), k=0.12)


def well_field(p):
    """Room for boots on both sides of the seat."""
    side = np.abs(p[..., 0]) - 0.295
    d = np.stack([np.abs(side) - 0.090, np.abs(p[..., 1] - 0.13) - 0.20, 0.470 - p[..., 2]], -1)
    return length(np.maximum(d, 0)) + np.minimum(d.max(-1), 0) - 0.03


def deck():
    return cut(union(deck_field, tail_field(), k=0.05), well_field, k=0.05)


def seat_field(p):
    y = p[..., 1]
    ribs = 0.007 * np.abs(np.sin((y + 0.05) * 17)) ** 0.5
    top = lerp(y, [-0.22, -0.05, 0.15, 0.45, 0.62, 0.80], [0.800, 0.765, 0.730, 0.715, 0.735, 0.78])
    pad = section(p, lerp(y, [-0.2, 0.0, 0.3, 0.6, 0.8], [0.115, 0.150, 0.190, 0.215, 0.20]) + ribs, 0.10 + ribs, 0.30 + 0 * y, top - 0.10, 3.0)
    return np.maximum(pad, np.maximum(-0.20 - y, y - 0.70))


def lean(p):
    return (p - vec(0, 0.655, 0.765)) @ rotation(x=-30)


def dome(q, wide, tall, power):
    return ((np.abs(q[..., 0] / wide) ** power + np.abs(q[..., 2] / tall) ** power) ** (1 / power) - 1) * np.minimum(wide, tall)


def backrest_field(p):
    q = lean(p) + vec(0, 0, 0.055)
    ribs = 0.006 * np.abs(np.sin(q[..., 2] * 19)) ** 0.5
    return np.maximum(dome(q, 0.205 + ribs, 0.190, 2.7), np.abs(q[..., 1]) - (0.045 + ribs)) - 0.014


def lining_field(p):
    q = lean(p)
    return np.maximum(dome(q, 0.236, 0.236, 2.7), np.abs(q[..., 1] - 0.020) - 0.030) - 0.010


def frame_field(p):
    q = lean(p)
    ring = np.maximum(np.maximum(dome(q, 0.272, 0.272, 2.7), -dome(q, 0.238, 0.238, 2.7)), np.abs(q[..., 1] - 0.015) - 0.060) - 0.013
    back = np.maximum(dome(q, 0.268, 0.268, 2.7), np.abs(q[..., 1] - 0.070) - 0.014) - 0.010
    return smin(ring, back, 0.03)


def column_field():
    """Steering column rising out of the cowl, with a round instrument pod on top."""
    neck = tube([(0, -0.30, 0.78), (0, -0.23, 0.93), (0, -0.175, 1.045)], [0.150, 0.108, 0.088], k=0.06)
    arms = mirror(tube([(0.0, -0.180, 1.045), (0.13, -0.165, 1.062), (0.225, -0.168, 1.072)], [0.082, 0.058, 0.038], k=0.05))
    return union(neck, arms, k=0.06)


POD, POD_TILT = (0, -0.225, 1.085), 40


def pod_field():
    return turned(ellipsoid(POD, (0.142, 0.118, 0.066)), POD, (POD_TILT, 0, 0))


# --- citrus slices ---------------------------------------------------------------------------

def contour(field, count):
    """Trace a 2D distance field into an evenly spaced outline."""
    from skimage.measure import find_contours
    axis = np.linspace(-1.2, 1.2, 481, dtype=np.float32)
    grid = np.stack(np.meshgrid(axis, axis, indexing="ij"), -1)
    line = max(find_contours(field(grid), 0), key=len)[:-1] * (axis[1] - axis[0]) - 1.2
    ends = np.concatenate([line, line[:1]])
    along = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(ends, axis=0), axis=1))])
    want = np.linspace(0, along[-1], count, endpoint=False)
    line = np.stack([np.interp(want, along, ends[:, k]) for k in (0, 1)], 1)
    area = np.sum(line[:, 0] * np.roll(line[:, 1], -1) - np.roll(line[:, 0], -1) * line[:, 1])
    return line if area > 0 else line[::-1]


def segment(kind, inset=0.0):
    """A slice in the unit circle: 'round', or a fan whose flat side faces -y."""
    disc = lambda p: np.hypot(p[..., 0], p[..., 1]) - (1 - inset)
    if kind == "round":
        return disc
    base = {"half": -0.16, "fan": -0.10}[kind]
    flat = lambda p: (base + inset) - p[..., 1] - 0.10 * p[..., 0] ** 2
    return both(disc, flat, k=0.30 * (1 - inset))


def slice_outline(kind, inset=0.0, count=130):
    return contour(segment(kind, inset), count)


def wedges(kind, count):
    """Rounded juice segments inside a slice."""
    span = 2 * math.pi if kind == "round" else math.pi * 1.04
    start = 0.2 if kind == "round" else math.pi / 2 - span / 2
    out = []
    for i in range(count):
        a0, a1 = start + span * i / count, start + span * (i + 1) / count
        left = lambda p, a=a0: p[..., 0] * math.sin(a) - p[..., 1] * math.cos(a) + 0.028
        right = lambda p, a=a1: -p[..., 0] * math.sin(a) + p[..., 1] * math.cos(a) + 0.028
        core = lambda p: 0.10 - np.hypot(p[..., 0], p[..., 1])
        out.append(contour(both(segment(kind, 0.17), left, right, core, k=0.07), 56))
    return out


def pulp(n):
    """Juice sacs radiating from the core, light at the rim."""
    value = n("ShaderNodeTexNoise", {"Vector": coords(n), "Scale": 26.0, "Detail": 3.0, "Distortion": 0.8}).outputs[0]
    return n.ramp(value, (0.25, (1.0, 0.72, 0.40)), (0.55, (1.0, 0.90, 0.72)), (0.8, (1.0, 1.0, 1.0)))


def lay(name, outline2d, place, field, mat, lift, puff, rings=7):
    """Map a 2D outline through place(points) -> (origins, direction) and drape it over a field."""
    middle = outline2d.mean(0)
    points, lifts = [middle], [lift + puff]
    for r in range(1, rings + 1):
        t = r / rings
        points += list(middle + (outline2d - middle) * t)
        lifts += [lift + puff * math.sqrt(max(0, 1 - t ** 3))] * len(outline2d)
    count = len(outline2d)
    points += list(outline2d)
    lifts += [-0.006] * count
    origins, direction = place(np.array(points))
    hits, normals = surface(field, origins, direction)
    verts = hits + normals * np.array(lifts)[:, None]
    faces = [(0, 1 + s, 1 + (s + 1) % count) for s in range(count)]
    for r in range(rings):
        for s in range(count):
            a, b = 1 + r * count + s, 1 + r * count + (s + 1) % count
            faces.append((a, a + count, b + count, b))
    obj = add(name, verts, faces, mat)
    outward = normals[0]
    if np.array(obj.data.polygons[0].normal) @ outward < 0:
        obj.data.flip_normals()
    return obj


def citrus(name, kind, place, field, count, size=1.0):
    rind = material("gloss:rind", "#ffa114", rough=0.3, coat=0.5)
    pith = material("gloss:pith", "#fff1cf", mottled(0.95, 12), rough=0.42)
    juice = material("gloss:decal", "#ffa012", pulp, rough=0.22, coat=0.6, bump=lambda n: (n("ShaderNodeTexNoise", {"Vector": coords(n), "Scale": 40.0, "Detail": 2.0}).outputs[0], 0.004))
    ring = slice_outline(kind)
    return [lay(name + "-rind", ring, place, field, rind, 0.006, 0.0),
            lay(name + "-pith", slice_outline(kind, 0.07), place, field, pith, 0.0075, 0.0005)] + \
           [lay(f"{name}-{i}", w, place, field, juice, 0.0085, 0.0045, 5) for i, w in enumerate(wedges(kind, count))]


def bow_place(points):
    """Emblem on top of the nose, fan opening toward the rider."""
    x, y = points[:, 0] * 0.285, -0.60 + (points[:, 1] - 0.42) * 0.36
    return np.stack([x, y - 0.29, np.full(len(x), 1.5)], 1), (0, 0.50, -1)


def side_place(sign):
    def place(points):
        y, z = 0.00 + points[:, 0] * 0.235, 0.540 + points[:, 1] * 0.185
        return np.stack([np.full(len(y), sign * 1.0), y, z], 1), (-sign, 0, 0)
    return place


def pod_place(points):
    turn = rotation(x=POD_TILT)
    flat = np.stack([points[:, 0] * 0.090, points[:, 1] * 0.076, np.full(len(points), 0.4)], 1) @ turn.T
    return flat + np.array(POD), -turn[:, 2]


def eye_outline(count=70, scale=1.0):
    ring = curve([(-1.0, -0.20), (-0.55, 0.32), (0.15, 0.50), (0.85, 0.34), (1.0, 0.05), (0.55, -0.34), (-0.25, -0.46)], count, closed=True)
    return ring[::-1] * scale


def light_place(sign):
    def place(points):
        along = np.array([sign * 0.46, 0.86, 0.16])
        along /= np.linalg.norm(along)
        look = np.array([-sign * 0.80, 0.50, -0.30])
        look /= np.linalg.norm(look)
        up = np.cross(look, along) * -sign
        base = np.array([sign * 0.420, -0.610, 0.660])
        origins = base + points[:, :1] * along * 0.185 + points[:, 1:] * up * 0.130 - look * 0.5
        return origins, look
    return place


def ribbon(name, path, widths, field, direction, mat, lift=0.006):
    """A flat stripe draped over the body along a path of (point) with per-point half widths."""
    path = np.asarray(path, dtype=float)
    ahead = np.gradient(path, axis=0)
    ahead /= np.linalg.norm(ahead, axis=1, keepdims=True)
    direction = np.asarray(direction, dtype=float)
    across = np.cross(ahead, direction)
    across /= np.linalg.norm(across, axis=1, keepdims=True)
    columns = np.linspace(-1, 1, 7)
    grid = np.stack([path + across * (np.asarray(widths) * c)[:, None] for c in columns], 1).reshape(-1, 3)
    hits, normals = surface(field, grid - direction * 0.35, direction)
    bulge = np.tile([-0.004, lift, lift, lift, lift, lift, -0.004], len(path))
    verts = hits + normals * bulge[:, None]
    faces = [(i * 7 + j, i * 7 + j + 1, (i + 1) * 7 + j + 1, (i + 1) * 7 + j) for i in range(len(path) - 1) for j in range(6)]
    obj = add(name, verts, faces, mat)
    if np.array(obj.data.polygons[len(faces) // 2].normal) @ direction > 0:
        obj.data.flip_normals()
    return obj


def grips(mat_grip, mat_collar):
    parts = []
    for sign in (1, -1):
        a, b = np.array([sign * 0.225, -0.168, 1.072]), np.array([sign * 0.470, -0.172, 1.080])
        ridges = np.linspace(0, 1, 60)
        radius = 0.043 + 0.0010 * np.sin(ridges * 60) + 0.008 * smooth(ridges, 0.80, 0.86) - 0.016 * smooth(ridges, 0.96, 1.0) + 0.006 * (ridges < 0.05)
        parts.append(sweep("grip", a + (b - a) * ridges[:, None], radius, mat_grip, sides=20))
        parts.append(sweep("collar", [a - (b - a) * 0.14, a], 0.036, mat_collar, sides=16))
    return parts


def zest_runner():
    teal = material("gloss:primary", "#0aa3a8", mottled(0.93, 4), rough=0.30, coat=0.6)
    cream = material("gloss:secondary", "#fff0d2", mottled(0.96, 4), rough=0.32, coat=0.5)
    vinyl = material("cloth:primary", "#0b9ba3", mottled(0.90, 6), rough=0.48, coat=0.15)
    lime = material("cloth:accent", "#a4d321", mottled(0.9, 6), rough=0.5)
    dark = material("metal:dark", "#33404a", rough=0.35, metal=0.7)
    glow = material("glow:lamp", "#f2fbff", lambda n: n.ramp(n("ShaderNodeTexNoise", {"Vector": coords(n), "Scale": 3.0}).outputs[0], (0.3, (0.80, 0.93, 1.0)), (0.6, (1, 1, 1))), rough=0.12, glow=1.6, coat=1.0)
    orange = material("gloss:decal", "#ffa012", pulp, rough=0.22, coat=0.6)
    body = deck()
    whole = lambda p: np.minimum(body(p), hull_field(p))
    bounds = ((-0.60, -1.04, -0.06), (0.60, 0.98, 1.0))
    parts = [
        (sculpt("hull", hull_field, bounds, 0.0075, teal), 5000),
        (sculpt("deck", body, bounds, 0.0070, cream), 8000),
        (sculpt("seat", seat_field, ((-0.27, -0.24, 0.38), (0.27, 0.74, 0.88)), 0.006, vinyl), 2600),
        (sculpt("back", backrest_field, ((-0.27, 0.40, 0.48), (0.27, 0.95, 1.06)), 0.005, vinyl), 1500),
        (sculpt("lining", lining_field, ((-0.29, 0.40, 0.48), (0.29, 0.98, 1.10)), 0.006, lime), 700),
        (sculpt("frame", frame_field, ((-0.33, 0.38, 0.42), (0.33, 1.02, 1.14)), 0.006, cream), 2400),
        (sculpt("column", column_field(), ((-0.30, -0.48, 0.62), (0.30, -0.04, 1.16)), 0.005, teal), 1800),
        (sculpt("pod", pod_field(), ((-0.18, -0.42, 0.95), (0.18, -0.06, 1.22)), 0.004, cream), 900),
    ]
    ys = np.concatenate([np.linspace(FRONT + 0.004, BACK - 0.01, 90)])
    side = np.stack([outline(ys) + 0.004, ys, rail(ys)], 1)
    ring = np.concatenate([side, (side * [-1, 1, 1])[::-1]])
    parts.append((sweep("rail", curve(ring, 260, closed=True), 0.040, teal, sides=14, closed=True, flat=1.0), 100000))
    for item in citrus("bow", "half", bow_place, body, 5) + citrus("dial", "round", pod_place, pod_field(), 8):
        parts.append((item, 100000))
    for sign in (1, -1):
        for item in citrus("flank", "fan", side_place(sign), whole, 5):
            parts.append((item, 100000))
        parts.append((lay("brow", eye_outline(scale=1.42), light_place(sign), body, teal, 0.004, 0.002), 100000))
        parts.append((lay("lamp", eye_outline(), light_place(sign), body, glow, 0.012, 0.016), 100000))
        path = curve([(sign * 0.6, -0.41, 0.53), (sign * 0.6, -0.30, 0.66), (sign * 0.6, -0.08, 0.752), (sign * 0.6, 0.14, 0.725), (sign * 0.6, 0.33, 0.640), (sign * 0.6, 0.58, 0.635), (sign * 0.5, 0.84, 0.66)], 60)
        parts.append((ribbon("swoosh", path, 0.036 * np.sin(np.linspace(0.30, math.pi - 0.3, 60)) ** 0.6, whole, (-sign, 0, 0), teal), 100000))
        path = curve([(sign * 0.6, 0.27, 0.565), (sign * 0.6, 0.52, 0.565), (sign * 0.5, 0.84, 0.592)], 40)
        parts.append((ribbon("stripe", path, 0.017 * np.ones(40), whole, (-sign, 0, 0), orange), 100000))
    for item in grips(teal, dark):
        parts.append((item, 100000))
    return parts


CRAFT = {"zest-runner": zest_runner}
