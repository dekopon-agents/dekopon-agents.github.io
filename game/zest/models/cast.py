"""The other fruit: three rivals on Deke's rig and the fans on the sand.

Fans share one atlas and one white material, so their whole colour is baked. Each stands with its feet at the
origin and carries two shape keys: "cheer" (both arms up, a hop) and "wave" (its left arm up, leaning away).
"""
import math
from contextlib import contextmanager

import bmesh

from kit import *
import deke
from craft import citrus

INK = "#3b1b12"


# --- paint -------------------------------------------------------------------------------------

def smooth(x, a, b):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def mix(a, b, t):
    a, b = (np.array(srgb(c)) if isinstance(c, str) else np.asarray(c) for c in (a, b))
    return a + (b - a) * np.asarray(t)[..., None]


def points_of(obj):
    p = np.empty(len(obj.data.vertices) * 3, dtype=np.float32)
    obj.data.vertices.foreach_get("co", p)
    return p.reshape(-1, 3)


def paint(obj, color, rough=0.42, name="fan", bump=None, kind="fruit"):
    """Give every vertex its own colour. color: one hex, an array, or a function of the points."""
    p = points_of(obj)
    color = color(p) if callable(color) else color
    rgb = np.broadcast_to(srgb(color) if isinstance(color, str) else color, (len(p), 3))
    layer = obj.data.color_attributes.new(name="paint", type="FLOAT_COLOR", domain="POINT")
    layer.data.foreach_set("color", np.concatenate([np.clip(rgb, 0, 1), np.ones((len(p), 1))], 1).astype(np.float32).ravel())
    obj.data.materials.clear()
    obj.data.materials.append(material(f"{kind}:{name}-{round(rough * 100)}", "#ffffff", lambda n: n("ShaderNodeAttribute", attribute_name="paint").outputs["Color"], rough=rough, bump=bump, coat=0 if kind == "cloth" else 0.25))
    return obj


def outward(obj):
    """Face a closed mesh outward."""
    p = points_of(obj)
    mesh = obj.data
    mesh.calc_loop_triangles()
    t = np.array([tri.vertices for tri in mesh.loop_triangles])
    if np.einsum("ij,ij->i", p[t[:, 0]], np.cross(p[t[:, 1]], p[t[:, 2]])).sum() < 0:
        mesh.flip_normals()
    return obj


# --- faces -------------------------------------------------------------------------------------

class Face:
    """Draws on the front of a field. One unit is the distance between the eyes, and (0, 0) lies between them."""

    def __init__(self, field, at, size, turn=0.0, lift=0.0, kind="fruit"):
        self.field, self.at, self.size, self.turn, self.lift, self.kind = field, at, size, math.radians(turn), lift, kind

    def lay(self, points, lift=0.0):
        points = np.asarray(points, dtype=float) * self.size
        c, s = math.cos(self.turn), math.sin(self.turn)
        x = self.at[0] + points[:, 0] * c - points[:, 1] * s
        z = self.at[1] + points[:, 0] * s + points[:, 1] * c
        hits, normals = surface(self.field, np.stack([x, np.full(len(x), -1.0), z], 1), (0, 1, 0))
        return hits + normals * (np.broadcast_to(lift, len(hits))[:, None] + self.lift), normals

    def stroke(self, line, thick, color=INK):
        path, normals = self.lay(curve(line, 26), 0.001)
        taper = np.sin(np.linspace(0.42, math.pi - 0.42, 26)) ** 0.7
        return paint(sweep("stroke", path, thick * self.size * taper, sides=10, flat=0.55, normals=normals), color, 0.45, kind=self.kind)

    def fill(self, outline, lift, color, rough=0.4, puff=0.0, rings=9):
        outline = np.asarray(outline, dtype=float)
        middle = outline.mean(0)
        flat, lifts = [middle], [lift + puff]
        for r in range(1, rings + 1):
            flat += list(middle + (outline - middle) * r / rings)
            lifts += [lift + puff * (1 - (r / rings) ** 2)] * len(outline)
        verts, _ = self.lay(flat, np.array(lifts))
        n = len(outline)
        faces = [(0, 1 + s, 1 + (s + 1) % n) for s in range(n)]
        for r in range(rings - 1):
            for s in range(n):
                a, b = 1 + r * n + s, 1 + r * n + (s + 1) % n
                faces.append((a, a + n, b + n, b))
        obj = add("fill", verts, faces)
        if obj.data.polygons[0].normal[1] > 0:
            obj.data.flip_normals()
        v = np.array(flat)[:, 1]
        return paint(obj, color(v) if callable(color) else color, rough, kind=self.kind)

    def band(self, upper, lower, lift, color, rough):
        """A strip between two lines of equal length, both running left to right."""
        rows = [np.array(upper) + (np.array(lower) - upper) * t for t in np.linspace(0, 1, 7)]
        n = len(upper)
        verts, _ = self.lay(np.concatenate(rows), lift)
        faces = [(r * n + i, (r + 1) * n + i, (r + 1) * n + i + 1, r * n + i + 1) for r in range(6) for i in range(n - 1)]
        return paint(add("band", verts, faces), color, rough, kind=self.kind)

    def jaw(self, wide, top, tall, count=90):
        """The outline of an open, smiling mouth."""
        w, low = wide / 2, top - tall
        upper = [(u, top - 0.07 * (1 - (u / w) ** 2)) for u in np.linspace(-w, w, 9)]
        return curve(upper + [(w * 0.97, top - tall * 0.34), (w * 0.72, top - tall * 0.74), (w * 0.30, low + 0.02), (0, low), (-w * 0.30, low + 0.02), (-w * 0.72, top - tall * 0.74), (-w * 0.97, top - tall * 0.34)], count, closed=True)

    def mouth(self, wide=0.95, top=-0.42, tall=0.72, rim="#6b2015", teeth=0.24, lips=0.034):
        w, low = wide / 2, top - tall
        lip = lambda u: top - 0.07 * (1 - (u / w) ** 2)
        outline = self.jaw(wide, top, tall)
        parts = [self.fill(outline, 0.0022, lambda v: mix("#8c241b", "#4d0f0d", smooth(v, low, top)), 0.55)]
        tongue = curve([(-w * 0.62, low + tall * 0.20), (-w * 0.30, low + tall * 0.40), (0, low + tall * 0.35), (w * 0.30, low + tall * 0.40), (w * 0.62, low + tall * 0.20), (w * 0.32, low + 0.055), (0, low + 0.035), (-w * 0.32, low + 0.055)], 50, closed=True)
        parts.append(self.fill(tongue, 0.0032, lambda v: mix("#d8474a", "#f3837b", smooth(v, low, low + tall * 0.45)), 0.35, puff=0.006))
        if teeth:
            deep = tall * teeth
            edge = [(u, lip(u) - 0.012) for u in np.linspace(-w * 0.90, w * 0.90, 24)]
            under = [(u, lip(u) - 0.012 - deep * (1 - (u / (w * 0.93)) ** 4)) for u in np.linspace(w * 0.88, -w * 0.88, 24)]
            parts.append(self.band(edge, under[::-1], 0.0040, "#fff6e8", 0.25))
        path, normals = self.lay(outline, 0.001)
        parts.append(paint(sweep("lip", path, lips * self.size, sides=8, closed=True, flat=0.7, normals=normals), rim, 0.45, kind=self.kind))
        return parts

    def gasp(self, middle, half, rim="#6b2015"):
        """A round, startled mouth."""
        ring = lambda k, dy=0.0, squash=1.0, n=60: np.array([(middle[0] + half[0] * k * math.cos(a), middle[1] + dy + half[1] * k * squash * math.sin(a)) for a in np.linspace(0, 2 * math.pi, n, endpoint=False)])
        parts = [self.fill(ring(1.0), 0.0022, lambda v: mix("#8c241b", "#4d0f0d", smooth(v, middle[1] - half[1], middle[1] + half[1])), 0.55),
                 self.fill(ring(0.66, -half[1] * 0.50, 0.55), 0.0032, "#e5605c", 0.35, puff=0.006)]
        path, normals = self.lay(ring(1.0), 0.001)
        parts.append(paint(sweep("lip", path, 0.030 * self.size, sides=8, closed=True, flat=0.7, normals=normals), rim, 0.45, kind=self.kind))
        return parts, ring(1.05, n=24)

    def cover(self, outline):
        """The light patch a mouth is baked onto."""
        return self.fill(outline, 0.006, INK, rings=2)

    def happy(self, thick=0.066, brows=0.52, **mouth):
        """Eyes squeezed shut with joy, brows up, mouth wide open."""
        parts = self.mouth(**mouth)
        for s in (-1, 1):
            parts.append(self.stroke([(s * 0.5 + x, y) for x, y in ((-0.33, -0.10), (-0.21, 0.09), (0, 0.17), (0.21, 0.09), (0.33, -0.10))], thick))
            if brows:
                parts.append(self.stroke([(s * 0.54 + x, brows + y - 0.04 * s * x / 0.25) for x, y in ((-0.25, -0.05), (0, 0.06), (0.25, -0.05))], thick * 0.72))
        return parts


# --- limbs -------------------------------------------------------------------------------------

def frame(along, front=(0, -1, 0)):
    z = np.asarray(along, dtype=float)
    z = z / np.linalg.norm(z)
    y = np.asarray(front, dtype=float)
    y = y - z * (y @ z)
    y /= np.linalg.norm(y)
    return np.stack([np.cross(y, z), y, z], 1)


def arm(joints, thick, sign):
    """Upper arm, forearm and a fist with curled fingers and a thumb across them."""
    shoulder, elbow, hand = (np.array(j, dtype=float) for j in joints)
    turn = frame(hand - elbow).astype(np.float32)
    k = thick / 0.05
    limb = tube([shoulder, elbow, hand], [thick * 1.06, thick * 0.98, thick * 0.90], k=0.02)
    palm = ellipsoid((0, -0.004 * k, 0.044 * k), (0.068 * k, 0.060 * k, 0.066 * k))
    fingers = [cone((x * k, 0.030 * k, (0.088 - 5 * x * x) * k), (x * 0.94 * k, 0.050 * k, 0.042 * k), 0.0225 * k, 0.0215 * k) for x in (-0.042, -0.014, 0.014, 0.042)]
    thumb = cone((-sign * 0.056 * k, 0.022 * k, 0.012 * k), (-sign * 0.008 * k, 0.068 * k, 0.026 * k), 0.023 * k, 0.021 * k)
    fist = union(union(palm, *fingers, k=0.018 * k), thumb, k=0.012 * k)
    field = lambda p: smin(limb(p), fist((p - hand.astype(np.float32)) @ turn), 0.022 * k)
    corners = np.array([shoulder, elbow, hand, hand + turn[:, 2] * 0.10 * k])
    return sculpt("arm", field, (corners.min(0) - 0.105 * k, corners.max(0) + 0.105 * k), 0.0045)


def legs(hip, spread, thick, foot=(0.074, 0.108, 0.062)):
    """Two short legs ending in round shoes."""
    def field(p):
        q = p.copy()
        q[..., 0] = np.abs(q[..., 0])
        leg = cone((spread * 0.86, 0, hip), (spread, 0.0, 0.07), thick, thick * 0.92)
        toe = turned(ellipsoid((spread, -0.040, 0.050), foot), (spread, 0, 0), (0, 0, 12))
        return np.maximum(smin(leg(q), toe(q), 0.022), -q[..., 2])
    reach = spread + foot[0] + 0.05
    return sculpt("legs", field, ((-reach, -0.18, -0.012), (reach, 0.12, hip + thick + 0.01)), 0.005)


def reach(p, rest, pose):
    """Swing an arm's points from one set of joints to another, bending softly at the elbow."""
    (s0, e0, h0), (s1, e1, h1) = (np.array(j, dtype=float) for j in (rest, pose))

    def carry(a0, b0, a1, b1):
        was, now = np.linalg.norm(b0 - a0), np.linalg.norm(b1 - a1)
        q = (p - a0) @ frame(b0 - a0)
        q[:, 2] = np.where(q[:, 2] < was, q[:, 2] * now / was, q[:, 2] - was + now)
        return a1 + q @ frame(b1 - a1).T
    upper, fore = carry(s0, e0, s1, e1), carry(e0, h0, e1, h1)
    bisector = (e0 - s0) / np.linalg.norm(e0 - s0) + (h0 - e0) / np.linalg.norm(h0 - e0)
    w = smooth((p - e0) @ (bisector / np.linalg.norm(bisector)), -0.045, 0.045)[:, None]
    return upper * (1 - w) + fore * w


# --- leaves ------------------------------------------------------------------------------------

def blade(spine, width, side, colors=("#2f7a1c", "#5fa62c", "#b5d957"), thick=0.10, cup=0.35, base=0.55, long=26, around=20, kind="fruit"):
    """A thick cupped leaf along a spine, closed at the tip. side: its horizontal axis."""
    path = curve(spine, long + 1)
    t = np.linspace(0, 1, long + 1)
    wide = width * np.where(t < 0.45, base + (1 - base) * np.sin(np.clip(t / 0.45, 0, 1) * math.pi / 2), np.cos(np.clip((t - 0.45) / 0.55, 0, 1) * math.pi / 2) ** 0.75)
    ahead = np.gradient(path, axis=0)
    ahead /= np.linalg.norm(ahead, axis=1, keepdims=True)
    side = np.asarray(side, dtype=float)
    verts, colour = [], []
    for i in range(long):
        up = np.cross(ahead[i], side)
        up /= np.linalg.norm(up)
        for a in np.linspace(0, 2 * math.pi, around, endpoint=False):
            u, s = math.cos(a), math.sin(a)
            verts.append(path[i] + side * wide[i] * u + up * wide[i] * (thick * 2 * s + cup * u * u))
            edge = smooth(abs(u), 0.72, 1.0) * 0.55 + 0.35 * math.exp(-(u / 0.13) ** 2) * (s > 0) + 0.25 * smooth(t[i], 0.6, 1)
            colour.append(mix(mix(colors[0], colors[1], np.array(smooth(t[i], 0.0, 0.55))), colors[2], np.array(min(edge, 1))))
    verts.append(path[-1])
    colour.append(np.array(srgb(colors[2])))
    faces = [(i * around + s, i * around + (s + 1) % around, (i + 1) * around + (s + 1) % around, (i + 1) * around + s) for i in range(long - 1) for s in range(around)]
    faces += [((long - 1) * around + s, (long - 1) * around + (s + 1) % around, long * around) for s in range(around)]
    faces.append(tuple(range(around))[::-1])
    return outward(paint(add("blade", verts, faces), np.array(colour), 0.4, kind=kind))


def leaves(specs, light=4, **look):
    """specs: (spine, width, side). Returns one bake source and its light twin."""
    high = [blade(spine, width, side, **look) for spine, width, side in specs]
    low = [blade(spine, width, side, **{**look, "long": light, "around": 4}) for spine, width, side in specs]
    return join("leaves", high), join("leaves.low", low)


def ring(angle, width, *profile, at=(0, 0, 0), bend=0.0):
    """A leaf leaving the crown at an angle, from (radius, height) pairs, ready for leaves()."""
    a = math.radians(angle)
    out, side = np.array([math.sin(a), -math.cos(a), 0]), np.array([math.cos(a), math.sin(a), 0])
    return [np.array(at) + out * r + side * bend * r * r + np.array([0, 0, z]) for r, z in profile], width, side


# --- fans --------------------------------------------------------------------------------------
# Each maker returns its pieces as (bake source, light mesh or triangle budget, what it follows) and where
# the arms join: half-width and height of the shoulders.

def body_piece(shape, bounds, color, features=(), budget=420, cell=0.006, rough=0.40, extra=(), plain=None, bump=()):
    """plain: a smoother field for the light mesh, when the relief belongs in the bake alone."""
    high = paint(sculpt("body", shape, bounds, cell), color, rough, *bump)
    source = sculpt("plain", plain, bounds, cell) if plain else high
    low = reduce(source, budget)
    if plain:
        bpy.data.objects.remove(source)
    return (join("body", [high, *features, *extra]) if features or extra else high), low, "body"


def shaded(color, low, high, under=0.30, over=0.12):
    """Deeper toward the feet, a little lighter toward the sky."""
    def field(p):
        base = color(p) if callable(color) else np.broadcast_to(srgb(color), p.shape)
        z = p[:, 2]
        dark = base * np.array([0.72, 0.52, 0.50])
        base = base + (dark - base) * (under * 2 * (1 - smooth(z, low, low + (high - low) * 0.55)))[:, None]
        return base + (1 - base) * (over * smooth(z, low + (high - low) * 0.55, high))[:, None]
    return field


def limbs(pieces, wide, height, hip, skin, shoe, thick=0.050, spread=0.10, leg=0.056, foot=(0.078, 0.112, 0.062), sink=0.0):
    """Add arms and legs. sink lowers the body onto shorter legs."""
    for high, low, _ in pieces:
        for obj in (high, low):
            obj.data.vertices.foreach_set("co", (points_of(obj) - vec(0, 0, sink)).ravel())
    height -= sink
    rest, _, _ = arm_poses(wide, height)
    for sign, who in ((1, "armL"), (-1, "armR")):
        joints = [np.array(j) * (sign, 1, 1) for j in rest]
        part = arm(joints, thick, sign)
        pieces.append((paint(part, shaded(skin, height - 0.12, height + 0.12, 0.12, 0.10), 0.42), 176, who))
    part = legs(hip, spread, leg, foot)
    pieces.append((paint(part, lambda p: mix(shoe, skin, smooth(p[:, 2], 0.085, 0.125)), 0.45), 230, "legs"))
    return pieces, wide, height


def arm_poses(wide, height):
    """Joints of the left arm at rest, cheering and waving."""
    w, h = wide, height
    return (((w - 0.05, 0, h), (w + 0.085, -0.015, h - 0.075), (w + 0.130, -0.075, h + 0.055)),
            ((w - 0.05, 0, h), (w + 0.105, 0.000, h + 0.045), (w + 0.135, -0.030, h + 0.225)),
            ((w - 0.05, 0, h), (w + 0.100, 0.000, h + 0.085), (w + 0.165, -0.020, h + 0.265)))


def shades(field, at, half=(0.076, 0.056), apart=0.092, bow=1.25, gap=0.020, slant=0.0, temple=None, budget=180, kind="fruit", corner=0.036):
    """Chunky black sunglasses resting on the front of a body. slant lifts the outer corners."""
    front = surface(field, [(0, -1, at)], (0, 1, 0))[0][0][1] - gap
    curved = lambda p: front + bow * p[..., 0] ** 2

    def lens(p, extra):
        w = p[..., 2] - at - slant * (np.abs(p[..., 0]) - apart)
        u = (np.abs(p[..., 0]) - apart) * (1 - (1.1 + slant * 8) * w)
        a, b = np.abs(u) - half[0] + corner, np.abs(w + 0.004) - half[1] + corner
        return np.hypot(np.maximum(a, 0), np.maximum(b, 0)) + np.minimum(np.maximum(a, b), 0) - corner - extra

    def rims(p):
        bridge = np.maximum(np.abs(p[..., 2] - at - 0.020) - 0.013, np.abs(p[..., 0]) - 0.05)
        solid = smin(lens(p, 0.017), bridge, 0.02)
        solid = -smin(-solid, lens(p, -0.002), 0.006)
        return -smin(-solid, -(np.abs(p[..., 1] - curved(p)) - 0.015), 0.010)
    side = apart + half[0] + 0.008
    rise = at + 0.026 + slant * half[0]
    hinge = (side, front + bow * side ** 2, rise)
    ends = temple or [(side + 0.040, hinge[1] + 0.085, rise), (side + 0.046, hinge[1] + 0.19, rise - 0.014)]
    temples = mirror(tube([hinge, *ends], [0.014] + [0.0125] * len(ends)))
    bounds = ((-ends[-1][0] - 0.04, front - 0.04, at - 0.11), (ends[-1][0] + 0.04, ends[-1][1] + 0.03, at + 0.13))
    high = paint(sculpt("rims", lambda p: smin(rims(p), temples(p), 0.008), bounds, 0.0038), "#17161a", 0.22, kind=kind)
    glass = lambda p: np.maximum(lens(p, 0.002), np.abs(p[..., 1] - curved(p) - 0.004) - 0.005)

    def dusk(p):
        w = (p[:, 2] - at) / half[1]
        u = (np.abs(p[:, 0]) - apart) / half[0] * np.sign(p[:, 0])
        base = mix("#1b1f27", "#66707c", smooth(-w, -0.4, 1.1))
        glare = smooth(0.17 - np.abs(u + 0.52 + w * 0.35), 0, 0.10) * smooth(w, -0.15, 0.25) * smooth(0.92 - w, 0, 0.2)
        return base + (1 - base) * (glare * 0.75)[:, None]
    lenses = paint(sculpt("lenses", glass, bounds, 0.0038), dusk, 0.08, kind=kind)
    solid = lambda p: smin(np.maximum(lens(p, 0.017), np.abs(p[..., 1] - curved(p)) - 0.014), temples(p), 0.01)
    bridge = lambda p: np.maximum(np.maximum(np.abs(p[..., 2] - at - 0.020) - 0.013, np.abs(p[..., 0]) - 0.05), np.abs(p[..., 1] - curved(p)) - 0.013)
    rough = sculpt("shades.low", union(solid, bridge), bounds, 0.0055)
    low = reduce(rough, budget)
    bpy.data.objects.remove(rough)
    return join("shades", [high, lenses]), low, "body"


def diamonds(p, count, tall):
    """Pineapple skin: 0 in the grooves between the diamonds, 0.5 in the middle of each."""
    a = np.arctan2(p[..., 0], -p[..., 1]) * count / (2 * math.pi)
    a, b = a + p[..., 2] / tall, a - p[..., 2] / tall
    return np.minimum(np.abs(a - np.round(a)), np.abs(b - np.round(b)))


def pineapple():
    base = union(ellipsoid((0, 0, 0.445), (0.262, 0.236, 0.290)), ellipsoid((0, 0, 0.640), (0.222, 0.205, 0.245)), k=0.22)

    lattice = lambda p: diamonds(p, 12, 0.140)

    def cheek(p):
        near = np.exp(-(((p[..., 0] / 0.185) ** 2 + ((p[..., 2] - 0.585) / 0.155) ** 2) ** 2))
        return 1 - 0.88 * near * (p[..., 1] < 0)

    def shape(p):
        g = lattice(p)
        return base(p) + cheek(p) * (0.014 * (1 - smooth(g, 0.0, 0.15)) - 0.012 * smooth(g, 0.05, 0.5))

    def color(p):
        g, m = lattice(p), cheek(p)
        skin = mix("#f7ae1c", "#ffd548", smooth(g, 0.12, 0.48) * m + (1 - m) * 0.55)
        return mix(skin, "#c87d14", (1 - smooth(g, 0.02, 0.13)) * m * 0.85)
    face = Face(base, (0, 0.665), 0.185, lift=0.004)
    features = face.mouth(wide=0.98, top=-0.56, tall=0.62)
    features += [face.stroke([(s * 0.50 + x, 0.60 + y) for x, y in ((-0.24, -0.05 + 0.03 * s), (0, 0.07), (0.24, -0.05 - 0.03 * s))], 0.050) for s in (-1, 1)]
    pieces = [body_piece(shape, ((-0.31, -0.30, 0.12), (0.31, 0.30, 0.92)), shaded(color, 0.15, 0.88, 0.12, 0.05), features, 560, plain=base)]
    specs = [ring(20 + i * 60, 0.060, (0.05, -0.030), (0.14, 0.060), (0.225, 0.090), (0.315, 0.030), at=(0, 0, 0.862)) for i in range(6)]
    specs += [ring(-10 + i * 72, 0.062, (0.045, -0.02), (0.090, 0.115), (0.155, 0.200), (0.262, 0.235), at=(0, 0, 0.866)) for i in range(5)]
    specs += [ring(35 + i * 90, 0.060, (0.012, 0.0), (0.040, 0.150), (0.052, 0.270), (0.110, 0.385 - 0.03 * (i % 2)), at=(0, 0, 0.870)) for i in range(4)]
    pieces.append((*leaves(specs, colors=("#2c7420", "#4f9b2b", "#a4cf4c")), "leaf"))
    pieces.append(shades(base, 0.672))
    return limbs(pieces, 0.235, 0.530, 0.24, "#f5b021", "#e2920f", spread=0.115, sink=0.05)


def seeded(base, centre, count, clear, grain, color="#ffc64a", kind="fruit"):
    """Strawberry skin: seeds in dimples on a spiral, none where clear(points) says so."""
    i = np.arange(count) + 0.5
    lift, turn = (0.10 + 0.86 * i / count) * 2 - 1, i * 2.399963
    flat = np.sqrt(np.clip(1 - lift ** 2, 0, 1))
    aim = np.stack([np.cos(turn) * flat, np.sin(turn) * flat, lift], 1)
    seeds, normals = surface(base, np.array(centre) + aim * 0.9, -aim, 0.9)
    shown = ~clear(seeds)
    seeds, normals = seeds[shown].astype(np.float32), normals[shown]

    def shape(p):
        d = base(p)
        near = np.full(d.shape, 9.0, dtype=np.float32)
        band = np.abs(d) < 0.03
        q = p[band]
        best = np.full(len(q), 9.0, dtype=np.float32)
        for seed in seeds:
            best = np.minimum(best, length(q - seed))
        near[band] = best
        return d + 0.010 * (1 - smooth(near, 0.004, 0.030))
    marks = []
    for point, normal in zip(seeds, normals):
        down = np.array([0, 0, -1.0]) + normal * normal[2]
        down /= np.linalg.norm(down)
        turnto = np.stack([np.cross(down, normal), down, normal], 1).astype(np.float32)
        at = (point - normal * 0.006).astype(np.float32)
        marks.append(sculpt("seed", lambda p, at=at, turnto=turnto: ellipsoid((0, 0, 0), grain)((p - at) @ turnto), (at - 0.018, at + 0.018), 0.004))
    return shape, [paint(join("seeds", marks), color, 0.35, kind=kind)]


def strawberry():
    base = union(union(ellipsoid((0, 0, 0.620), (0.370, 0.318, 0.245)), ellipsoid((0, 0, 0.480), (0.320, 0.275, 0.290)), k=0.16), ellipsoid((0, 0, 0.340), (0.215, 0.190, 0.215)), k=0.22)
    face = Face(base, (0, 0.600), 0.200)
    clear = lambda q: ((q[:, 0] / 0.185) ** 2 + ((q[:, 2] - 0.520) / 0.175) ** 2 < 1) & (q[:, 1] < 0)
    shape, marks = seeded(base, (0, 0, 0.52), 96, clear, (0.0085, 0.0145, 0.0075))

    def color(p):
        z = p[:, 2]
        return mix(mix("#bd1117", "#de2320", smooth(z, 0.12, 0.55)), "#f0594b", 0.45 * smooth(z, 0.70, 0.87))
    pieces = [body_piece(shape, ((-0.41, -0.36, 0.09), (0.41, 0.36, 0.90)), color, face.happy(thick=0.060, brows=0.46, wide=0.86, top=-0.34, tall=0.66), 820, extra=marks, rough=0.30, plain=base)]
    specs = [ring(12 + k * 51.4, 0.078, (0.02, 0.0), (0.12, 0.030), (0.235, -0.018 + 0.012 * (k % 2)), (0.345 + 0.02 * (k % 3), -0.105 + 0.075 * (k % 2)), at=(0, 0, 0.872)) for k in range(7)]
    specs += [ring(a, 0.050, (0.0, 0.0), (0.030, 0.050), (0.060, 0.085), (0.125, 0.105), at=(0, 0, 0.880)) for a in (75, 215, 330)]
    high, low = leaves(specs, colors=("#3f8f22", "#66b02f", "#b9dd62"), thick=0.11)
    stem = curve([(0, 0, 0.86), (0.004, 0, 0.93), (-0.012, 0, 0.985), (-0.042, -0.01, 1.020)], 16)
    high = join("leaves", [high, paint(sweep("stem", stem, np.linspace(0.021, 0.027, 16), sides=14), "#5d9c2a")])
    low = join("leaves.low", [low, sweep("stem.low", stem[::5], np.linspace(0.021, 0.027, 4), sides=5)])
    pieces.append((high, low, "leaf"))
    return limbs(pieces, 0.335, 0.500, 0.20, "#d62622", "#c23424", thick=0.050, spread=0.115, sink=0.06)


def spine_field(path, radii, squash=1.0, ridges=0.0, offset=0.0):
    """A tube along a front-view curve. Returns (distance, how far along, angle round it) for points."""
    path, radii = np.asarray(path, dtype=np.float32), np.asarray(radii, dtype=np.float32)
    count = len(path) - 1

    def field(p):
        best, along, turned_ = np.full(p.shape[:-1], 9.0, dtype=np.float32), np.zeros(p.shape[:-1], dtype=np.float32), np.zeros(p.shape[:-1], dtype=np.float32)
        for i in range(count):
            a, axis = path[i], path[i + 1] - path[i]
            t = np.clip(((p - a) @ axis) / (axis @ axis), 0, 1)
            q = p - a - t[..., None] * axis
            q[..., 1] /= squash
            across = np.array([axis[2], 0, -axis[0]]) / np.linalg.norm(axis)
            angle = np.arctan2(q @ across.astype(np.float32), -q[..., 1])
            r = radii[i] + (radii[i + 1] - radii[i]) * t
            d = length(q) - r * (1 + ridges * np.cos(5 * (angle + offset)))
            near = d < best
            best, along, turned_ = np.where(near, d, best), np.where(near, (i + t) / count, along), np.where(near, angle, turned_)
        return best, along, turned_
    return field


def banana():
    path = curve([(0.068, 0, 1.260), (0.040, 0, 1.150), (-0.010, 0, 0.985), (-0.050, 0, 0.780), (-0.034, 0, 0.560), (0.055, 0, 0.390), (0.190, 0, 0.280), (0.318, 0, 0.232)], 64)
    knots = np.linspace(0, 1, len(path))
    radii = np.interp(knots, [0, 0.04, 0.10, 0.17, 0.25, 0.35, 0.46, 0.60, 0.74, 0.86, 0.95, 1.0], [0.041, 0.036, 0.050, 0.098, 0.142, 0.174, 0.188, 0.180, 0.148, 0.098, 0.056, 0.040])
    for _ in range(6):
        radii[1:-1] = (radii[:-2] + 2 * radii[1:-1] + radii[2:]) / 4
    whole = spine_field(path, radii, 0.92, 0.028, math.pi / 5 * 0.35)
    plain = spine_field(path, radii, 0.92)
    shape = lambda p: whole(p)[0]

    def color(p):
        _, t, angle = whole(p)
        skin = mix("#fcc414", "#ffe04a", smooth(np.cos(5 * (angle + math.pi / 5 * 0.35)), -0.8, 0.9) * 0.6 + 0.4 * smooth(-p[:, 1], -0.1, 0.12))
        skin = mix(skin, "#c9c23a", 0.55 * (smooth(-t, -0.16, -0.06) + smooth(t, 0.90, 0.97)))
        return mix(skin, "#6a4423", smooth(-t, -0.050, -0.034) + smooth(t, 0.978, 0.992))
    face = Face(lambda p: plain(p)[0], (-0.040, 0.800), 0.140, turn=-2, lift=0.004)
    pieces = [body_piece(shape, ((-0.28, -0.24, 0.13), (0.40, 0.24, 1.33)), shaded(color, 0.15, 1.15, 0.14, 0.05), face.happy(thick=0.074, brows=0.50, wide=1.04, top=-0.40, tall=0.76), 1080)]
    pieces, wide, height = limbs(pieces, 0.155, 0.600, 0.30, "#fcc822", "#e0a81c", spread=0.095, sink=0.07)
    return pieces, wide, height


def grape():
    spots = [(0, 0.02, 0.265, 0.092)]
    for z, r, count, size, start in ((0.350, 0.105, 4, 0.098, 45), (0.460, 0.185, 7, 0.102, 0), (0.580, 0.232, 8, 0.106, 22), (0.705, 0.235, 8, 0.106, 0), (0.815, 0.170, 6, 0.102, 30), (0.880, 0.055, 3, 0.092, 10)):
        spots += [(r * math.sin(math.radians(start + i * 360 / count)), -r * 0.88 * math.cos(math.radians(start + i * 360 / count)), z, size) for i in range(count)]
    spots = np.array(spots, dtype=np.float32)
    middle = ellipsoid((0, -0.100, 0.665), (0.225, 0.255, 0.185))
    core = ellipsoid((0, 0, 0.60), (0.20, 0.18, 0.28))

    def nearest(p):
        best, which = np.full(p.shape[:-1], 9.0, dtype=np.float32), np.zeros(p.shape[:-1], dtype=int)
        second = best.copy()
        for i, (x, y, z, r) in enumerate(spots):
            d = length(p - vec(x, y, z)) - r
            closer = d < best
            second = np.where(closer, best, np.minimum(second, d))
            best, which = np.where(closer, d, best), np.where(closer, i, which)
        return best, second, which

    def shape(p):
        best, second, _ = nearest(p)
        return smin(smin(smin(best, second, 0.012), core(p), 0.01), middle(p), 0.020)
    tone = np.random.default_rng(5).uniform(0, 1, len(spots) + 1)

    def color(p):
        best, second, which = nearest(p)
        front = middle(p)
        which = np.where(front < best, len(spots), which)
        gap = np.minimum(np.where(front < best, best, second), np.where(front < best, 9, front)) - np.minimum(front, best)
        skin = mix("#7a3fb4", "#a066d4", tone[which] * 0.7)
        skin = np.where((which == len(spots))[:, None], mix("#a06bd0", "#a06bd0", 0 * best), skin)
        skin = mix(skin, "#c79aec", 0.40 * smooth(p[:, 2] - np.append(spots[:, 2], 0.70)[which], 0.02, 0.11))
        return mix("#4f2288", skin, smooth(gap, 0.0, 0.034))
    face = Face(shape, (0, 0.725), 0.180)
    pieces = [body_piece(shape, ((-0.38, -0.40, 0.15), (0.38, 0.38, 1.02)), shaded(color, 0.15, 0.95, 0.10, 0.04), face.happy(thick=0.066, brows=0.44, wide=0.92, top=-0.36, tall=0.66), 1000, rough=0.34)]
    specs = [ring(a, 0.052, (0.0, 0.0), (0.045, 0.040), (0.110, 0.050), (0.175, 0.012 + lift), at=(0, 0, 0.955)) for a, lift in ((70, 0.02), (150, 0.0), (215, 0.02), (290, 0.03), (0, 0.0))]
    high, low = leaves(specs, colors=("#3f8f22", "#5fae2c", "#b3da5c"), thick=0.12)
    stem = curve([(0, 0, 0.93), (0.004, 0, 1.00), (0.016, 0, 1.050), (0.040, 0, 1.085)], 14)
    high = join("leaves", [high, paint(sweep("stem", stem, np.linspace(0.020, 0.025, 14), sides=14), "#56962a")])
    low = join("leaves.low", [low, sweep("stem.low", stem[[0, 5, 9, 13]], np.linspace(0.020, 0.025, 4), sides=5)])
    pieces.append((high, low, "leaf"))
    return limbs(pieces, 0.285, 0.560, 0.28, "#8a4dbf", "#66359a", thick=0.050, spread=0.095, sink=0.07)


def watermelon():
    top, half = 0.905, 0.128
    middle, radii = np.array([0, 0.885], dtype=np.float32), np.array([0.440, 0.620], dtype=np.float32)

    def rind(p):
        """Distance to the curved edge seen from the front, negative inside."""
        q = np.stack([p[..., 0], p[..., 2]], -1) - middle
        a, b = length(q / radii), length(q / (radii * radii))
        return a * (a - 1) / np.maximum(b, 1e-6)

    def shape(p):
        slab = np.abs(p[..., 1]) - half * (0.86 + 0.14 * smooth(-rind(p), 0, 0.10))
        d = -smin(-rind(p), -slab, 0.045)
        return -smin(-d, -(p[..., 2] - top), 0.030)
    drops = [(-0.260, 0.780), (0.255, 0.800), (-0.215, 0.590), (0.225, 0.575), (-0.115, 0.460), (0.110, 0.450), (0.0, 0.400), (-0.305, 0.680), (0.310, 0.690)]

    def color(p):
        s = -rind(p)
        bands = np.sin(np.arctan2(p[:, 0], 0.9 - p[:, 2]) * 13 + 1.2 * noise(p * 9)) * 0.5 + 0.5
        green = mix("#1f6a2a", "#58a53a", smooth(bands, 0.45, 0.75))
        flat = smooth(np.maximum(np.abs(p[:, 1]) - half + 0.040, 0), 0.0, 0.03)
        skin = mix(green, "#2f8238", flat * 0.75)
        skin = mix(skin, "#d6eba0", smooth(s, 0.028, 0.040))
        skin = mix(skin, "#fff0d0", smooth(s, 0.044, 0.056))
        skin = mix(skin, "#f4685c", smooth(s, 0.060, 0.074))
        return mix(skin, mix("#e93a3d", "#f4524c", 0.5 + 0.5 * noise(p * 14)), smooth(s, 0.074, 0.120))
    marks = []
    for x, z in drops:
        for back in (False, True):
            hit, normal = surface(shape, [(x, 1 if back else -1, z)], (0, -1 if back else 1, 0))
            at = (hit[0] - normal[0] * 0.003).astype(np.float32)
            drop = turned(union(ellipsoid(at, (0.0125, 0.008, 0.0165)), ellipsoid(at + vec(0, 0, 0.014), (0.006, 0.006, 0.012)), k=0.012), at, (0, math.degrees(math.atan2(-x, 0.95 - z)) * -1, 0))
            marks.append(sculpt("pip", drop, (at - 0.034, at + 0.034), 0.004))
    marks = [paint(join("pips", marks), "#2a1512", 0.25)]
    face = Face(shape, (0, 0.725), 0.225)
    pieces = [body_piece(shape, ((-0.46, -0.17, 0.16), (0.46, 0.17, 0.93)), color, face.happy(thick=0.056, brows=0.0, wide=0.80, top=-0.24, tall=0.58), 1050, extra=marks, rough=0.34)]
    return limbs(pieces, 0.375, 0.600, 0.24, "#5f9e3c", "#3c7c34", thick=0.046, spread=0.110, sink=0.09)


def citrus_fan(base, bounds, color, leaf_specs, stem, face, skin, shoe, wide, height, **limb):
    """A pebbled citrus with leaves on a short stem."""
    pieces = [body_piece(base, bounds, color, face, 1000, rough=0.36, bump=("zest", pebbles(24, 0.010)))]
    high, low = leaves(leaf_specs, colors=("#357d1f", "#5fa62c", "#b5d957"), thick=0.11)
    high = join("leaves", [high, paint(sweep("stem", curve(stem, 14), np.linspace(0.019, 0.024, 14), sides=14), "#6b8f2c")])
    low = join("leaves.low", [low, sweep("stem.low", curve(stem, 4), np.linspace(0.019, 0.024, 4), sides=5)])
    pieces.append((high, low, "leaf"))
    return limbs(pieces, wide, height, 0.26, skin, shoe, **limb)


def lemon():
    base = union(ellipsoid((0, 0, 0.600), (0.300, 0.272, 0.315)), cone((0, 0, 0.870), (0.006, 0, 0.955), 0.088, 0.044), cone((0, 0, 0.330), (0, 0, 0.270), 0.090, 0.050), k=0.11)
    face = Face(base, (0, 0.665), 0.175).happy(thick=0.066, brows=0.46, wide=0.94, top=-0.36, tall=0.68)
    color = shaded("#ffe02c", 0.20, 0.95, 0.10, 0.10)
    specs = [ring(62, 0.066, (0.0, 0.0), (0.065, 0.055), (0.150, 0.070), (0.240, 0.010), at=(0, 0, 0.985)), ring(250, 0.046, (0.0, 0.0), (0.045, 0.045), (0.095, 0.050), (0.150, 0.015), at=(0, 0, 0.985))]
    stem = [(0, 0, 0.94), (0.002, 0, 0.985), (-0.008, 0, 1.030)]
    return citrus_fan(base, ((-0.35, -0.32, 0.16), (0.35, 0.32, 1.02)), color, specs, stem, face, "#fbd62a", "#e8b41e", 0.275, 0.560, sink=0.07, spread=0.105)


def lime():
    base = union(ellipsoid((0, 0, 0.560), (0.345, 0.312, 0.292)), cone((0, 0, 0.815), (0, 0, 0.868), 0.058, 0.040), k=0.06)
    face = Face(base, (0, 0.625), 0.190).happy(thick=0.064, brows=0.44, wide=0.92, top=-0.34, tall=0.66)

    def rind(p):
        streak = noise(np.stack([np.arctan2(p[:, 0], p[:, 1]) * 5, p[:, 2] * 3, p[:, 2] * 0], 1)) * 0.5 + 0.5
        return mix("#6fb81f", "#a2d93a", 0.65 * streak + 0.35 * smooth(p[:, 2], 0.4, 0.8))
    specs = [ring(a, 0.054, (0.0, 0.0), (0.055, 0.045), (0.125, 0.055), (0.200, 0.005 + up), at=(0, 0, 0.872)) for a, up in ((40, 0.0), (165, 0.02), (285, 0.02))]
    return citrus_fan(base, ((-0.40, -0.36, 0.22), (0.40, 0.36, 0.95)), shaded(rind, 0.25, 0.85, 0.10, 0.06), specs, [(0, 0, 0.84), (0, 0, 0.880), (0.010, 0, 0.925)], face, "#7cc425", "#5a9a1e", 0.318, 0.520, sink=0.07, spread=0.110)


def orange():
    base = cut(ellipsoid((0, 0, 0.590), (0.345, 0.318, 0.325)), sphere((0, 0, 0.990), 0.080), k=0.06)
    face = Face(base, (0, 0.650), 0.190).happy(thick=0.064, brows=0.46, wide=0.94, top=-0.36, tall=0.68)
    specs = [ring(75, 0.076, (0.0, 0.0), (0.070, 0.060), (0.165, 0.085), (0.270, 0.030), at=(0, 0, 0.920))]
    specs += [ring(a, 0.030, (0.0, 0.010), (0.030, 0.014), (0.055, 0.008), (0.082, -0.004), at=(0, 0, 0.905)) for a in (0, 72, 144, 216, 288)]
    return citrus_fan(base, ((-0.40, -0.37, 0.22), (0.40, 0.37, 0.97)), shaded("#ff9d1c", 0.25, 0.90, 0.14, 0.05), specs, [(0, 0, 0.88), (0.004, 0, 0.935), (-0.008, 0, 0.980)], face, "#ff9a1c", "#e87a12", 0.320, 0.545, sink=0.08, spread=0.110)


def coconut():
    """Topped and ready to drink, with a straw and a paper umbrella."""
    husk = ellipsoid((0, 0, 0.560), (0.345, 0.322, 0.322))
    top = 0.790
    bowl = ellipsoid((0, 0, top), (0.200, 0.186, 0.075))
    shape = cut(husk, plane((0, 0, top), (0, 0, -1)), bowl, k=0.018)
    fibres = lambda p: noise(np.stack([np.arctan2(p[..., 0], p[..., 1]) * 16, p[..., 2] * 7, p[..., 2] * 0 + 3], -1))
    hairy = lambda p: shape(p) - 0.006 * fibres(p) * smooth(-husk(p), 0.03, 0.0) * smooth(p[..., 2], top, top - 0.05)

    def color(p):
        around = np.hypot(p[:, 0] / 0.345, p[:, 1] / 0.322)
        skin = mix("#6b3f20", "#a9713d", 0.5 + 0.5 * fibres(p) + 0.25 * noise(p * 30))
        face = np.exp(-(((p[:, 0] / 0.215) ** 2 + ((p[:, 2] - 0.560) / 0.165) ** 2) ** 2)) * (p[:, 1] < 0)
        skin = mix(skin, "#c98f55", 0.80 * face)
        lid = smooth(p[:, 2], top - 0.022, top - 0.010) + smooth(-bowl(p), -0.012, 0.0)
        return mix(skin, mix("#fffdf4", "#e6efe2", smooth(top - p[:, 2], 0.03, 0.07)), np.clip(lid * smooth(-husk(p), 0.012, 0.022) + (around < 0.55) * (p[:, 2] > 0.6), 0, 1))
    face = Face(husk, (0, 0.625), 0.190, lift=0.004).happy(thick=0.066, brows=0.44, wide=0.92, top=-0.34, tall=0.66)
    pieces = [body_piece(hairy, ((-0.40, -0.37, 0.20), (0.40, 0.37, 0.84)), shaded(color, 0.24, 0.80, 0.10, 0.0), face, 1000, rough=0.62, plain=shape)]
    straw = curve([(-0.045, 0.03, 0.730), (-0.105, 0.04, 0.940), (-0.140, 0.045, 1.050), (-0.215, 0.050, 1.095)], 40)
    stripes = paint(sweep("straw", straw, 0.0165, sides=16), np.repeat(np.array([srgb("#ff6b57") if i // 4 % 2 else srgb("#fff7ea") for i in range(40)]), 16, 0), 0.30)
    foot, tip = np.array([0.085, 0.0, 0.720]), np.array([0.180, -0.02, 1.075])
    lean = frame(tip - foot)
    rim, high_verts, tones = 16, [], []
    spread = lambda r, drop, a: tip + lean @ np.array([math.cos(a) * r, math.sin(a) * r, -drop])
    for r, drop in ((0.0, 0.0), (0.07, 0.020), (0.150, 0.062)):
        for s in range(rim * 2):
            a = math.pi * s / rim
            high_verts.append(spread(r * (1 - 0.03 * (s % 4 == 0)), drop, a))
            tones.append(srgb("#17b3b0" if s // 4 % 2 else "#fff1d6"))
    count = rim * 2
    caps = [(r * count + s, (r + 1) * count + s, (r + 1) * count + (s + 1) % count, r * count + (s + 1) % count) for r in range(2) for s in range(count)]
    under = len(high_verts)
    high_verts += [np.array(v) - lean[:, 2] * 0.010 for v in high_verts]
    caps += [tuple(i + under for i in c[::-1]) for c in caps]
    caps += [(2 * count + s, 2 * count + s + under, 2 * count + (s + 1) % count + under, 2 * count + (s + 1) % count) for s in range(count)]
    canopy = outward(paint(add("canopy", high_verts, caps), np.array(tones * 2), 0.5))
    pole = paint(sweep("pole", [foot, tip + lean[:, 2] * 0.030], 0.0085, sides=10), "#e6c08a")
    light = [spread(r, drop, 2 * math.pi * s / 8) for r, drop in ((0.0, 0.0), (0.150, 0.062)) for s in range(8 if r else 1)]
    light += [light[0] - lean[:, 2] * 0.012]
    cone_faces = [(0, 1 + s, 1 + (s + 1) % 8) for s in range(8)] + [(9, 1 + (s + 1) % 8, 1 + s) for s in range(8)]
    twin = [outward(add("canopy.low", light, cone_faces)), sweep("pole.low", [foot, tip + lean[:, 2] * 0.030], 0.0085, sides=4), sweep("straw.low", straw[[0, 14, 26, 39]], 0.0165, sides=5)]
    pieces.append((join("drink", [stripes, canopy, pole]), join("drink.low", twin), "leaf"))
    return limbs(pieces, 0.318, 0.520, 0.24, "#9a6436", "#7a4a26", sink=0.07, spread=0.110)


FANS = {"pineapple": pineapple, "strawberry": strawberry, "banana": banana, "grape": grape, "watermelon": watermelon,
        "lemon": lemon, "lime": lime, "orange": orange, "coconut": coconut}


def motion(key, p, who, wide, height):
    """Where a fan's points go for one shape key."""
    p = p.astype(float)
    rest, cheer, wave = arm_poses(wide, height)
    if who in ("armL", "armR"):
        flip = np.array([1 if who == "armL" else -1, 1, 1])
        to = {"rest": rest, "cheer": cheer, "wave": wave if who == "armL" else rest}[key]
        if key != "rest":
            p = reach(p * flip, rest, to) * flip
    if key == "cheer":
        hop, hip = 0.10, 0.20
        if who == "legs":
            sole = 1 - smooth(p[:, 2], 0.05, 0.22)
            p = p + np.stack([np.sign(p[:, 0]) * 0.030 * sole, 0.035 * sole, hop - 0.040 * sole], 1)
        else:
            tall = 1.045
            p = np.stack([p[:, 0] * (0.98 if who == "body" else 1), p[:, 1] * (0.98 if who == "body" else 1), hip + (p[:, 2] - hip) * tall + hop], 1)
    if key == "wave" and who != "legs":
        base = 0.16
        z = np.full(len(p), height) if who.startswith("arm") else p[:, 2]
        a = math.radians(12) * smooth(z, base, base + 0.55)
        x, up = p[:, 0], p[:, 2] - base
        p = np.stack([x * np.cos(a) - up * np.sin(a), p[:, 1], base + x * np.sin(a) + up * np.cos(a)], 1)
    return p


def pose(obj, key, who, wide, height):
    obj.data.vertices.foreach_set("co", motion(key, points_of(obj), who, wide, height).astype(np.float32).ravel())
    obj.data.update()


def triangles(obj):
    obj.data.calc_loop_triangles()
    return len(obj.data.loop_triangles)


def shrink(image, size):
    while image.size[0] > size:
        image.scale(image.size[0] // 2, image.size[1] // 2)


def split(everyone, name, index):
    """One character out of the joined mesh. Points come back from the rest pose kept with them."""
    one = everyone.copy()
    one.data = everyone.data.copy()
    one.name = one.data.name = name
    bpy.context.collection.objects.link(one)
    mesh = bmesh.new()
    mesh.from_mesh(one.data)
    tag = mesh.faces.layers.int["part"]
    bmesh.ops.delete(mesh, geom=[f for f in mesh.faces if f[tag] != index], context="FACES")
    mesh.to_mesh(one.data)
    mesh.free()
    one.location = (0, 0, 0)
    spots = np.empty(len(one.data.vertices) * 3, dtype=np.float32)
    one.data.attributes["rest"].data.foreach_get("vector", spots)
    one.data.vertices.foreach_set("co", spots)
    one.data.update()
    return one


def keep(obj, name, points):
    """Carry a set of positions through joins and bakes."""
    obj.data.attributes.new(name, "FLOAT_VECTOR", "POINT").data.foreach_set("vector", points.astype(np.float32).ravel())


def bake_apart(name, entries, size, normal=2):
    """Bake many pieces into one atlas in few passes. entries: (high, low, layer, aside, part). Pieces of one
    layer bake together, so they must not touch; aside moves a piece away while baking. The bake is oversized
    and then shrunk, which smooths the edges of painted faces. Returns the finished mesh, tagged by part."""
    layers = {}
    for high, low, layer, aside, part in entries:
        low.data.materials.clear()
        for mat in high.data.materials:
            low.data.materials.append(mat)
        keep(low, "rest", points_of(low))
        low.data.attributes.new("part", "INT", "FACE").data.foreach_set("value", np.full(len(low.data.polygons), part, dtype=np.int32))
        high.location = low.location = aside
        layers.setdefault(layer, []).append((high, low))
    pairs = [(merge(f"{key}-high", [high for high, _ in group]), merge(f"{key}-low", [low for _, low in group])) for key, group in layers.items()]
    for (_, low), key in zip(pairs, layers):
        low["reach"] = {"skin": 0.024, "vest": 0.024, "close": 0.018}.get(key, 0.012)
    bpy.context.view_layer.update()
    lows = bake(name, pairs, size * 2, samples=24)
    for part, share in (("color", 1), ("normal", normal), ("orm", normal * 2)):
        image = bpy.data.images[f"{name}-{part}"]
        while image.size[0] > size // share:
            image.scale(image.size[0] // 2, image.size[1] // 2)
    return join(name, lows)


def merge(name, objects):
    if len(objects) > 1:
        return join(name, objects)
    objects[0].name = objects[0].data.name = name
    return objects[0]


def reshape(obj, key, points):
    """Add a shape key; the game blends it by hand."""
    if not obj.data.shape_keys:
        obj.shape_key_add(name="Basis")
    block = obj.shape_key_add(name=key)
    block.points.foreach_set("co", points.astype(np.float32).ravel())
    block.value = 0


def tidy(obj):
    for extra in ("rest", "cheer", "wave", "paint", "part"):
        if extra in obj.data.attributes:
            obj.data.attributes.remove(obj.data.attributes[extra])


def fans(names=None, size=2048):
    """Bake every fan side by side into one atlas, then stand them all on the origin."""
    entries = []
    for i, name in enumerate(names or FANS):
        pieces, wide, height = FANS[name]()
        for high, low, who in pieces:
            low = low if isinstance(low, bpy.types.Object) else reduce(high, low)
            for key in ("cheer", "wave"):
                keep(low, key, motion(key, points_of(low), who, wide, height))
            layer = "close" if who == "leaf" or high.name.startswith("shades") else "skin" if who == "body" else "limbs"
            entries.append((high, low, layer, (i * 2.0, 0, 0), i))
    everyone = bake_apart("fans", entries, size)
    skin = everyone.data.materials[0]
    skin.name = "fruit:fan@fans"
    whole = []
    for i, name in enumerate(names or FANS):
        fan = split(everyone, name, i)
        fan.data.polygons.foreach_set("material_index", np.zeros(len(fan.data.polygons), dtype=np.int32))
        fan.data.materials.clear()
        fan.data.materials.append(skin)
        for key in ("cheer", "wave"):
            spots = np.empty(len(fan.data.vertices) * 3, dtype=np.float32)
            fan.data.attributes[key].data.foreach_get("vector", spots)
            reshape(fan, key, spots)
        tidy(fan)
        print(name, triangles(fan), "triangles")
        whole.append(fan)
    bpy.data.objects.remove(everyone)
    return whole


def publish_fans():
    export("cast/fans", fans())


def preview_fans(out, names=tuple(FANS), key="cheer"):
    for i, name in enumerate(names):
        pieces, wide, height = FANS[name]()
        for high, _, who in pieces:
            pose(high, key, who, wide, height)
            high.location.x = (i - (len(names) - 1) / 2) * 1.02
        for obj in bpy.data.objects:
            if ".low" in obj.name:
                obj.hide_render = True
    for view, yaw in (("front", 8), ("back", 200)):
        shoot(out / f"fans-{key}-{view}.png", target=(0, 0, 0.66), yaw=yaw, height=0.7, distance=9, size=(1700, 560), samples=32, lens=62)


# --- rivals ------------------------------------------------------------------------------------
# Built on Deke's bones, grips and seat, so the game poses all four riders the same way. Each file has the
# nodes body, eyeL, eyeR, browL, browR, rims, smile, laugh and oh. Shape keys play surprise: "raise" on the
# brows, and "up" on Pip's glasses, which are a node called shades.

@contextmanager
def lend(field):
    """Deke's face makers draw on his head; let them draw on this one."""
    own, deke.head_field = deke.head_field, lambda: field
    try:
        yield
    finally:
        deke.head_field = own


TORSO, SHORTS = deke.GROUPS["torso"], deke.GROUPS["shorts"]
UP = [(0.072, 1.252), (0.125, 1.282), (0.186, 1.256)]
UNDER = [(x, z - 0.034) for x, z in UP]
MOUTHS = {"smile": (1.5, 0, 0), "laugh": (-1.5, 0, 0), "oh": (3.0, 0, 0)}


def follow(bones, limit=None):
    return lambda obj, armature: skin(obj, armature, deke.BONES, bones, limit=limit)


def sway(root):
    """Leaves swing with the first leaf bone and stay put where they grow."""
    def hold(obj, armature):
        away = smooth(length(points_of(obj) - vec(*root)), 0.05, 0.17)
        for bone, weight in (("head", 1 - away), ("leaf1", away)):
            group = obj.vertex_groups.new(name=bone)
            for v in np.nonzero(weight > 0.004)[0]:
                group.add([int(v)], float(weight[v]), "REPLACE")
        obj.parent = armature
        obj.modifiers.new("Armature", "ARMATURE").object = armature
    return hold


def head_piece(shape, bounds, color, plain, extra=(), rough=0.36, bump=None):
    high = paint(sculpt("head", shape, bounds, 0.0045), color, rough, "skin", bump, "peel")
    source = sculpt("plain", plain, bounds, 0.0055)
    low = reduce(source, 2600)
    bpy.data.objects.remove(source)
    return ("body", join("head", [high, *extra]) if extra else high, low, "skin", (0, 0, 0), follow(["head"]))


def skin_pieces(color, sleeves=True):
    """Deke's arms, mitts and legs in another colour, cut off where clothes hide them."""
    pieces = []
    for side, s in (("L", 1), ("R", -1)):
        bones = {"arm": [f"arm{side}", f"fore{side}", f"hand{side}"], "leg": [f"thigh{side}", f"shin{side}"]}
        field = deke.limb_field(side)
        if sleeves:
            # Thinner under the cloth, so a raised arm stays inside its sleeve.
            hidden = plane((s * 0.300, 0, 0.638), (-0.72 * s, 0, 0.70))
            bare = field
            field = both(lambda p, bare=bare, hidden=hidden: bare(p) + 0.030 * smooth(hidden(p), 0.0, 0.055), plane((s * 0.235, 0, 0.700), (-0.72 * s, 0, 0.70)))
        low, high = sorted((s * 0.10, s * 0.53))
        part = paint(sculpt("arm", field, ((low, -0.13, 0.33), (high, 0.10, 0.86)), 0.0045), color, 0.42, "skin", pebbles(30, 0.0032), "peel")
        pieces.append(("body", part, 1350, "limbs", (0, 0, 0), follow(bones["arm"])))
        low, high = sorted((s * 0.02, s * 0.27))
        field = both(deke.leg_field(side), plane((0, 0, 0.335), (0, 0, 1)))
        part = paint(sculpt("leg", field, ((low, -0.12, 0.05), (high, 0.12, 0.46)), 0.0045), color, 0.42, "skin", pebbles(30, 0.0032), "peel")
        pieces.append(("body", part, 260, "under", (0, 0, 0), follow(bones["leg"])))
    return pieces


def garment(cloth, cords, solid, bounds, budget, color, trim, bones, layer, limit=None):
    """A garment baked onto a closed light mesh; the plug gives its open ends something dark to show."""
    inside = color(np.zeros((1, 3)))[0] if callable(color) else np.array(srgb(color))
    paint(cloth, color, 0.62, "cloth", weave(), "cloth")
    for cord in cords:
        paint(cord, trim, 0.6, "cloth", weave(), "cloth")
    plug = paint(sculpt("plug", grow(solid, -0.012), bounds, 0.008), inside * 0.35, 0.62, "cloth", weave(), "cloth")
    source = sculpt("solid", solid, bounds, 0.006)
    low = reduce(source, budget)
    bpy.data.objects.remove(source)
    return ("body", join("garment", [cloth, *cords, plug]), low, layer, (0, 0, 0), follow(bones, limit))


def jersey(color, trim):
    sleeve = mirror(tube([(0.10, 0, 0.735), (0.235, 0, 0.700), (0.350, 0, 0.590)], [0.1135, 0.1105, 0.1025], k=0.03))
    ends = lambda p: np.minimum(mirror(plane((0.312, 0, 0.627), (0.72, 0, -0.70)))(p), np.abs(p[..., 0]) - 0.250)
    solid = both(union(deke.torso_field(0.0145), sleeve, k=0.055), plane((0, 0, 0.8165), (0, 0.05, 1)), plane((0, 0, 0.449), (0, 0, -1)), ends)
    return garment(*deke.rash_guard(), solid, ((-0.45, -0.24, 0.43), (0.45, 0.24, 0.84)), 1900, color, trim, TORSO, "close", deke.sleeve_limit)


def shorts(color, trim):
    leg = mirror(tube([(0.095, 0, 0.44), (0.132, -0.002, 0.33), (0.146, -0.004, 0.24)], [0.120, 0.136, 0.144], k=0.03))
    solid = union(leg, ellipsoid((0, 0, 0.445), (0.214, 0.176, 0.118)), k=0.05)
    hem = lambda p: 0.262 + 0.030 * np.exp(-((np.abs(p[..., 0]) - 0.285) / 0.045) ** 2) - p[..., 2]
    solid = both(solid, grow(hem, 0.007), plane((0, 0, 0.478), (0, 0, 1)))
    return garment(*deke.shorts(), solid, ((-0.32, -0.22, 0.22), (0.32, 0.22, 0.50)), 1300, color, trim, SHORTS, "limbs")


def plain_shoe(s):
    """Deke's shoe without its opening and treads."""
    x, y = s * 0.180, -0.045
    upper = union(ellipsoid((x, y - 0.070, 0.072), (0.102, 0.128, 0.076)), ellipsoid((x, y + 0.055, 0.092), (0.086, 0.100, 0.084)), k=0.06)
    upper = both(upper, plane((0, 0, 0.128), (0, 0.35, 1)), k=0.02)
    sole = union(cylinder((x, y - 0.080, 0.022), 0.104, 0.022, 0.012), cylinder((x, y + 0.065, 0.022), 0.088, 0.022, 0.012), box((x, y, 0.022), (0.090, 0.075, 0.022), 0.012), k=0.05)
    source = sculpt("shoe.source", turned(union(upper, sole), (x, 0, 0), (0, 0, s * 14)), ((x - 0.16, -0.24, -0.01), (x + 0.16, 0.15, 0.20)), 0.005)
    low = reduce(source, 820)
    bpy.data.objects.remove(source)
    return low


def shoes(color, sole):
    pieces = []
    for side in "LR":
        upper, rubber, toe = deke.shoe(side)
        low = plain_shoe(1 if side == "L" else -1)
        high = join("shoe", [paint(upper, color, 0.60, "cloth", weave(700, 0.0007), "cloth"), paint(rubber, sole, 0.55, "cloth", None, "cloth"), paint(toe, sole, 0.55, "cloth", None, "cloth")])
        pieces.append(("body", high, low, "close", (0, 0, 0), follow([f"foot{side}"])))
    return pieces


def mouths(field, smile, laugh=None, oh=((0, -0.66), (0.17, 0.22))):
    """smile(face) returns (bake source, light mesh)."""
    face = Face(field, (0, 1.118), 0.248, lift=0.002, kind="mouth")
    laugh = laugh or dict(wide=0.82, top=-0.38, tall=0.52)
    gasp, turned_ = face.gasp(*oh)
    made = {"smile": smile(face), "laugh": (join("laugh", face.mouth(lips=0.026, **laugh)), face.cover(face.jaw(**laugh, count=30) * [1.05, 1.0])), "oh": (join("oh", gasp), face.cover(turned_))}
    return [(name, high, low, "under", MOUTHS[name], follow(["head"])) for name, (high, low) in made.items()]


def brow(name, line, thick=0.0125):
    path, normals = deke.on_face(curve(line, 14), 0.007)
    return sweep(name, path, thick * np.sin(np.linspace(0.40, math.pi - 0.40, 14)) ** 0.55, material("ink:ink", "#3b1b12", rough=0.4), sides=6, flat=0.6, normals=normals)


def sprout(root, specs, stem=None, kind="leaf", light=7, **look):
    high, low = leaves(specs, light=light, kind=kind, **look)
    if stem:
        line = curve(stem, 16)
        high = join("leaves", [high, paint(sweep("stem", line, np.linspace(0.019, 0.025, 16), sides=14), "#5d9c2a", 0.4, kind=kind)])
        low = join("leaves.low", [low, sweep("stem.low", line[::5], np.linspace(0.019, 0.025, 4), sides=7)])
    return ("body", high, low, "close", (0, 0, 0), sway(root))


def pip():
    """The pineapple who takes tidy lines, and dresses for them."""
    base = union(ellipsoid((0, 0, 1.085), (0.338, 0.320, 0.288)), ellipsoid((0, 0, 1.230), (0.272, 0.258, 0.205)), k=0.20)
    lattice = lambda p: diamonds(p, 12, 0.172)

    def cheek(p):
        near = np.exp(-(((p[..., 0] / 0.235) ** 2 + ((p[..., 2] - 1.070) / 0.175) ** 2) ** 2))
        return 1 - 0.85 * near * (p[..., 1] < 0)

    def shape(p):
        g = lattice(p)
        return base(p) + cheek(p) * (0.010 * (1 - smooth(g, 0.0, 0.10)) - 0.007 * smooth(g, 0.03, 0.4))

    def color(p):
        g, m = lattice(p), cheek(p)
        tone = mix("#fbbd1c", "#ffd84a", smooth(g, 0.08, 0.45) * m + (1 - m) * 0.55)
        return mix(tone, "#d18a15", (1 - smooth(g, 0.015, 0.085)) * m * 0.8)
    top = (0, 0, 1.425)
    specs = [ring(15 + i * 60, 0.070, (0.05, -0.030), (0.15, 0.060), (0.245, 0.085), (0.340, 0.030), at=top) for i in range(6)]
    specs += [ring(-12 + i * 72, 0.070, (0.045, -0.02), (0.100, 0.120), (0.175, 0.200), (0.290, 0.235), at=top) for i in range(5)]
    specs += [ring(35 + i * 90, 0.066, (0.012, 0.0), (0.045, 0.140), (0.062, 0.255), (0.125, 0.350 - 0.03 * (i % 2)), at=top) for i in range(4)]

    def grin(face):
        crooked = Face(base, (0.012, 1.118), 0.248, turn=7, lift=0.003, kind="mouth")
        look = dict(wide=0.66, top=-0.50, tall=0.30)
        return join("smile", crooked.mouth(lips=0.024, teeth=0.42, **look)), crooked.cover(crooked.jaw(**look, count=30) * [1.05, 1.0])
    purple = lambda p: mix(mix("#6a3fb0", "#7d52c4", 0.5 + 0.5 * noise(p * 5)), "#ffd24a", smooth(p[:, 2], 0.612, 0.618) * smooth(-p[:, 2], -0.668, -0.662) * smooth(-np.abs(p[:, 0]), -0.188, -0.183))
    pieces = [head_piece(shape, ((-0.38, -0.36, 0.77), (0.38, 0.36, 1.47)), color, base, bump=pebbles(40, 0.004))]
    pieces += skin_pieces("#fcc02a") + [jersey(purple, "#ffd24a"), shorts("#34344f", "#ffd24a"), *shoes("#f4f3f1", "#8a62d0")]
    pieces.append(sprout(top, specs, colors=("#2f7a1c", "#569f28", "#a9d24e")))
    pieces += mouths(base, grin)
    dark, frame_, _ = shades(base, 1.120, (0.104, 0.073), 0.122, bow=1.30, gap=0.036, slant=0.22, budget=520, kind="gloss", corner=0.052,
                             temple=[(0.292, -0.185, 1.180), (0.345, -0.075, 1.175), (0.352, 0.030, 1.150)])
    pieces.append(("shades", dark, frame_, "close", (1.5, 0, 0), follow(["head"])))
    brows = [("browR", [(-0.045, 1.226), (-0.105, 1.272), (-0.175, 1.302)], 0.0125, UNDER), ("browL", [(0.050, 1.246), (0.115, 1.274), (0.180, 1.276)], 0.0125, UNDER)]
    return base, pieces, brows


def berry():
    """The strawberry who boosts early and regrets it."""
    base = union(ellipsoid((0, 0, 1.165), (0.374, 0.338, 0.285)), ellipsoid((0, 0, 1.005), (0.262, 0.244, 0.215)), k=0.20)
    clear = lambda q: ((q[:, 0] / 0.250) ** 2 + ((q[:, 2] - 1.090) / 0.185) ** 2 < 1) & (q[:, 1] < 0)
    shape, marks = seeded(base, (0, 0, 1.10), 120, clear, (0.0075, 0.0125, 0.0070), "#ffd98a", "peel")
    color = lambda p: mix(mix("#bf161c", "#dc2a28", smooth(p[:, 2], 0.80, 1.12)), "#ef5c50", 0.40 * smooth(p[:, 2], 1.24, 1.40))
    top = (0, 0, 1.452)
    specs = [ring(18 + k * 51.4, 0.088, (0.02, 0.0), (0.130, 0.032), (0.255, -0.030 + 0.012 * (k % 2)), (0.355 + 0.02 * (k % 3), -0.120 + 0.080 * (k % 2)), at=top) for k in range(7)]
    specs += [ring(a, 0.062, (0.0, 0.0), (0.030, 0.060), (0.070, 0.115), (0.140, 0.150), at=top) for a in (70, 200, 310)]

    def smirk(face):
        high = face.stroke([(-0.30, -0.60), (-0.12, -0.665), (0.10, -0.620), (0.255, -0.500), (0.300, -0.440)], 0.036)
        return high, reduce(high, 110)
    cream = lambda p: mix("#fff3e4", "#e23a6e", smooth(np.abs(p[:, 0]) + (p[:, 2] - 0.70) * 0.35, 0.176, 0.184))
    pieces = [head_piece(shape, ((-0.42, -0.38, 0.77), (0.42, 0.38, 1.48)), color, base, marks, rough=0.30)]
    pieces += skin_pieces("#d62a28") + [jersey(cream, "#e23a6e"), shorts("#4d9f35", "#fff3e4"), *shoes("#fff3ec", "#e23a6e")]
    pieces.append(sprout(top, specs, [(0, 0, 1.43), (0.004, 0, 1.510), (-0.010, 0, 1.565), (-0.045, -0.01, 1.605)], colors=("#3f8f22", "#64ad2e", "#b9dd62")))
    pieces += mouths(base, smirk)
    brows = [("browR", [(-0.036, 1.178), (-0.105, 1.222), (-0.195, 1.262)], 0.0155, UP), ("browL", [(0.036, 1.178), (0.105, 1.222), (0.195, 1.262)], 0.0155, UP)]
    return base, pieces, brows


def goggles(field):
    """Orange goggles pushed up on the forehead, with a strap round the back."""
    def lens(p, extra):
        a, b = np.abs(p[..., 0]) - 0.160 + 0.040, np.abs(p[..., 2] - 1.340 + 1.1 * p[..., 0] ** 2) - 0.042 + 0.040
        return np.maximum(np.hypot(np.maximum(a, 0), np.maximum(b, 0)) + np.minimum(np.maximum(a, b), 0) - 0.040 - extra, p[..., 1])

    def rim(p):
        d = -smin(-lens(p, 0.020), lens(p, -0.004), 0.008)
        return -smin(-d, -(field(p) - 0.036), 0.012)
    glass = lambda p: np.maximum(lens(p, 0.009), field(p) - 0.029)
    high_ = lambda p: (p[..., 2] - 1.232 + 0.38 * p[..., 1]) * 0.93
    band = lambda p: np.maximum(np.maximum(np.maximum(np.abs(high_(p)) - 0.021, field(p) - 0.011), -field(p) - 0.02), 0.155 - np.abs(p[..., 0]) - np.maximum(p[..., 1] + 0.1, 0) * 9)
    bounds = ((-0.42, -0.42, 1.04), (0.42, 0.40, 1.46))

    def mirrored(p):
        tone = mix("#8a4be0", "#20c5d8", smooth(p[:, 2], 1.295, 1.365))
        glare = smooth(0.020 - np.abs(np.abs(p[:, 0] + 0.03) - 0.06 - (p[:, 2] - 1.33) * 0.6), 0, 0.010) * smooth(p[:, 2], 1.310, 1.330)
        return tone + (1 - tone) * (0.65 * glare)[:, None]
    high = join("goggles", [paint(sculpt("rim", rim, bounds, 0.0042), "#ff8a1e", 0.30, kind="gloss"), paint(sculpt("glass", glass, bounds, 0.0042), mirrored, 0.10, kind="gloss"),
                            paint(sculpt("band", band, bounds, 0.0042), lambda p: mix("#27406e", "#ff8a1e", smooth(0.006 - np.abs(high_(p)), -0.002, 0.002)), 0.6, kind="gloss")])
    source = sculpt("goggles.low", lambda p: np.minimum(np.maximum(lens(p, 0.020), field(p) - 0.034), band(p)), bounds, 0.006)
    low = reduce(source, 760)
    bpy.data.objects.remove(source)
    return ("body", high, low, "close", (0, 0, 0), follow(["head"]))


def life_vest():
    """Fat orange foam panels, navy webbing and a buckle."""
    holes = mirror(cone((0.215, 0, 0.745), (0.42, 0, 0.560), 0.090, 0.125))
    plain = lambda p: -smin(-np.maximum(np.maximum(deke.torso_field(0.032)(p), p[..., 2] - 0.812), 0.470 - p[..., 2]), holes(p), 0.03)

    def shape(p):
        panel = np.abs(np.sin((p[..., 2] - 0.478) / 0.083 * math.pi))
        seam = np.exp(-(p[..., 0] / 0.009) ** 2) * (p[..., 1] < 0)
        return -smin(-(plain(p) - 0.010 * panel ** 0.5 + 0.018 * seam), -(0.472 - p[..., 2]), 0.012)
    bounds = ((-0.33, -0.29, 0.44), (0.33, 0.29, 0.84))
    foam = paint(sculpt("vest", shape, bounds, 0.0045), lambda p: mix("#f9661a", "#ff8630", 0.5 + 0.5 * noise(p * 6)), 0.55, "cloth", weave(300, 0.0006), "cloth")
    puffed = grow(plain, 0.009)
    source = sculpt("vest.low", puffed, bounds, 0.006)
    low = reduce(source, 1900)
    bpy.data.objects.remove(source)
    straps = []
    for z in (0.561, 0.644):
        path = snap(puffed, [(0.27 * math.sin(a), -0.22 * math.cos(a), z) for a in np.linspace(0, 2 * math.pi, 120, endpoint=False)])
        path[:, 2] = z
        straps.append(paint(sweep("strap", path, 0.0170, sides=10, closed=True, flat=0.42, normals=gradient(plain, path)), "#27406e", 0.6, "cloth", None, "cloth"))
        front = path[0].astype(np.float32) - vec(0, 0.010, 0)
        straps.append(paint(sculpt("buckle", box(front, (0.030, 0.011, 0.021), 0.007), (front - 0.045, front + 0.045), 0.003), "#f7f2e6", 0.35, "cloth", None, "cloth"))
    for middle, size, look in ((0.105, 0.043, 1), (0.0, 0.098, -1)):
        place = lambda q, middle=middle, size=size, look=look: (np.stack([middle + q[:, 0] * size * look, np.full(len(q), -0.6 * look), (0.703 if look > 0 else 0.655) + q[:, 1] * size], 1), (0, look, 0))
        for part, tint in zip(citrus("slice", "round", place, puffed, 8), ["#5a9f1c", "#f6ffdc"] + ["#a9dc3c"] * 8):
            straps.append(paint(part, tint, 0.45, "cloth", None, "cloth"))
    return ("body", join("vest", [foam, *straps]), low, "vest", (0, 0, 0), follow(["hips", "chest"]))


def limey():
    """The lime who treats every wave as a ramp."""
    base = union(ellipsoid((0, 0, 1.100), (0.382, 0.344, 0.306)), cone((0, 0, 1.385), (0, 0, 1.428), 0.056, 0.036), k=0.045)

    def color(p):
        streak = noise(np.stack([np.arctan2(p[:, 0], p[:, 1]) * 5, p[:, 2] * 3, p[:, 2] * 0], 1)) * 0.5 + 0.5
        tone = mix("#6fbb1c", "#a6dc36", 0.55 * streak + 0.45 * smooth(p[:, 2], 0.85, 1.25))
        return mix(tone, "#4f9417", 0.45 * smooth(-p[:, 2], -0.98, -0.80) + 0.5 * smooth(p[:, 2], 1.40, 1.45))
    top = (0, 0, 1.445)
    specs = [ring(78, 0.082, (0.010, 0.030), (0.090, 0.110), (0.200, 0.135), (0.330, 0.050), at=top), ring(262, 0.062, (0.010, 0.030), (0.065, 0.100), (0.140, 0.125), (0.225, 0.080), at=top)]

    def grin(face):
        look = dict(wide=0.92, top=-0.40, tall=0.40)
        return join("smile", face.mouth(lips=0.024, teeth=0.60, **look)), face.cover(face.jaw(**look, count=30) * [1.05, 1.0])
    pieces = [head_piece(base, ((-0.42, -0.38, 0.77), (0.42, 0.38, 1.50)), color, base, bump=pebbles(27, 0.011))]
    pieces += skin_pieces("#86c924", sleeves=False) + [life_vest(), shorts("#27406e", "#ffffff"), *shoes("#ff8a1e", "#f7f2e6"), goggles(base)]
    pieces.append(sprout(top, specs, [(0, 0, 1.42), (0, 0, 1.465), (0.010, 0, 1.500)], light=10, colors=("#357d1f", "#5fa62c", "#b5d957")))
    pieces += mouths(base, grin, dict(wide=0.98, top=-0.36, tall=0.60))
    brows = [("browR", [(-0.050, 1.214), (-0.115, 1.226), (-0.180, 1.206)], 0.0125, UNDER), ("browL", [(0.066, 1.216), (0.125, 1.244), (0.188, 1.222)], 0.0125, UNDER)]
    return base, pieces, brows


RIVALS = {"pip": pip, "berry": berry, "limey": limey}


def face_of(field, brows):
    with lend(field):
        parts = deke.face_parts()
        for side in "LR":
            bpy.data.objects.remove(parts.pop(f"brow{side}"))
        raised = {}
        for name, line, thick, lifted in brows:
            twin = brow(name, [(x * (1 if name == "browL" else -1), z) for x, z in lifted], thick)
            raised[name] = points_of(twin)
            bpy.data.objects.remove(twin)
            parts[name] = brow(name, line, thick)
        return parts, raised


def settle(obj, atlas):
    """One material for each kind of surface."""
    index = np.empty(len(obj.data.polygons), dtype=np.int32)
    obj.data.polygons.foreach_get("material_index", index)
    mats = list(obj.data.materials)
    kinds = [m.name.split(":")[0] for m in mats]
    used = [k for k in dict.fromkeys(kinds) if any(kinds[i] == k for i in np.unique(index))]
    for kind in used:
        name = f"{kind}:{atlas}@{atlas}"
        if name not in bpy.data.materials:
            mats[kinds.index(kind)].name = name
    obj.data.materials.clear()
    for kind in used:
        obj.data.materials.append(bpy.data.materials[f"{kind}:{atlas}@{atlas}"])
    obj.data.polygons.foreach_set("material_index", np.array([used.index(kinds[i]) for i in index], dtype=np.int32))


def rival(name, size=1024):
    field, pieces, brows = RIVALS[name]()
    face, raised = face_of(field, brows)
    card(name, [high for node, high, *_ in pieces if node not in ("laugh", "oh")] + list(face.values()), 22, 10)
    entries = [(high, low if isinstance(low, bpy.types.Object) else reduce(high, low), layer, aside, i) for i, (_, high, low, layer, aside, _) in enumerate(pieces)]
    everyone = bake_apart(name, entries, size, normal=1)
    armature = rig("deke", deke.BONES)
    nodes = {}
    for i, (node, *_, hold) in enumerate(pieces):
        part = split(everyone, f"{node}-{i}", i)
        tidy(part)
        hold(part, armature)
        nodes.setdefault(node, []).append(part)
    bpy.data.objects.remove(everyone)
    whole = [merge(node, parts) for node, parts in nodes.items()]
    for obj in whole:
        settle(obj, name)
        if obj.name == "shades":
            hinge = np.array([0, 0.02, 1.13])
            reshape(obj, "up", (points_of(obj) - hinge) @ rotation(x=-41).T * [1, 0.94, 0.94] + hinge)
    light = {"eyeL": 300, "eyeR": 300, "browL": 999, "browR": 999}
    rims = join("rims", [reduce(face.pop(key), 230) for key in ("rimL", "rimR")])
    for key, obj in [("rims", rims), *face.items()]:
        low = reduce(obj, light.get(key, 999)) if key.startswith("eye") else obj
        if low is not obj:
            bpy.data.objects.remove(obj)
        low.name = low.data.name = key
        skin(low, armature, deke.BONES, ["head"])
        if key in raised:
            reshape(low, "raise", raised[key])
        whole.append(low)
    print(name, {o.name: triangles(o) for o in whole}, sum(triangles(o) for o in whole))
    return armature, whole


def publish_rival(name):
    armature, whole = rival(name)
    export(f"cast/{name}", [armature, *whole])


def preview_rival(out, name):
    field, pieces, brows = RIVALS[name]()
    face_of(field, brows)
    for node, high, *_ in pieces:
        high.hide_render = node in ("laugh", "oh")
    for obj in bpy.data.objects:
        if ".low" in obj.name or obj.name.startswith("fill"):
            obj.hide_render = True
    for view, yaw in (("front", 0), ("three", 32), ("back", 180)):
        shoot(out / f"{name}-{view}.png", target=(0, 0, 0.90), yaw=yaw, height=0.45, size=(560, 900), samples=32, ortho=2.0)


TARGETS = {"fans": publish_fans} | {name: (lambda name=name: publish_rival(name)) for name in RIVALS}
PREVIEWS = {"fans": preview_fans} | {name: (lambda out, name=name: preview_fans(out, (name,))) for name in FANS} | {name: (lambda out, name=name: preview_rival(out, name)) for name in RIVALS}
