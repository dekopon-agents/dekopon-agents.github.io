"""What the props share: painted materials, turned and bent shapes, leaves by the thousand, and one atlas per group.

Props are never recoloured, so their colour lives in the atlas and a whole group draws with one material per kind.
Parts are baked once and lying straight; props are assembled from copies of them, bent and turned afterwards.
"""
import math

import kit
from craft import contour, lay, slice_outline, wedges
from kit import *


# --- paint -------------------------------------------------------------------------------------
# A layer is layer(n, under) -> colour; a mask is mask(n) -> 0..1.

def paint(name, color, *layers, **settings):
    def detail(n):
        node = n("ShaderNodeRGB")
        node.outputs[0].default_value = (*srgb(color), 1)
        value = node.outputs[0]
        for layer in layers:
            value = layer(n, value)
        return value
    return material(name, "#ffffff", detail, **settings)


def over(mask, color, mode="MIX"):
    return lambda n, under: n("ShaderNodeMix", {0: mask(n), 6: under, 7: (*srgb(color), 1)}, data_type="RGBA", blend_type=mode).outputs[2]


def remap(n, value, a, b):
    return n("ShaderNodeMapRange", {0: value, 1: a, 2: b, 3: 0.0, 4: 1.0}, interpolation_type="SMOOTHSTEP").outputs[0]


def cloud(scale, a=0.45, b=0.65, stretch=(1, 1, 1), detail=4.0, warp=0.0, amount=1.0):
    def mask(n):
        where = n("ShaderNodeVectorMath", {0: n("ShaderNodeTexCoord").outputs["Object"], 1: stretch}, operation="MULTIPLY").outputs[0]
        value = n("ShaderNodeTexNoise", {"Vector": where, "Scale": scale, "Detail": detail, "Distortion": warp}).outputs[0]
        return n.math("MULTIPLY", remap(n, value, a, b), amount)
    return mask


def rising(a, b, axis=2, amount=1.0):
    def mask(n):
        value = n("ShaderNodeSeparateXYZ", {0: n("ShaderNodeTexCoord").outputs["Object"]}).outputs[axis]
        return n.math("MULTIPLY", remap(n, value, a, b), amount)
    return mask


def facing(a, b, axis=2, amount=1.0):
    def mask(n):
        value = n("ShaderNodeSeparateXYZ", {0: n("ShaderNodeNewGeometry").outputs["Normal"]}).outputs[axis]
        return n.math("MULTIPLY", remap(n, value, a, b), amount)
    return mask


def edge(a=0.52, b=0.60, amount=1.0):
    """Convex edges when b > a, creases when b < a."""
    return lambda n: n.math("MULTIPLY", remap(n, n("ShaderNodeNewGeometry").outputs["Pointiness"], a, b), amount)


def tone(channel=0, a=0.0, b=1.0, amount=1.0):
    """A mask written into the mesh by toned()."""
    def mask(n):
        value = n("ShaderNodeSeparateColor", {0: n("ShaderNodeAttribute", attribute_name="tone").outputs["Color"]}).outputs[channel]
        return n.math("MULTIPLY", remap(n, value, a, b), amount)
    return mask


def both_masks(first, second):
    return lambda n: n.math("MULTIPLY", first(n), second(n))


def toned(obj, *channels):
    count = len(obj.data.vertices)
    rgba = np.zeros((count, 4), dtype=np.float32)
    for i, channel in enumerate(channels):
        rgba[:, i] = np.broadcast_to(channel, count)
    obj.data.color_attributes.new("tone", "FLOAT_COLOR", "POINT").data.foreach_set("color", rgba.ravel())
    return obj


def points_of(obj):
    p = np.empty(len(obj.data.vertices) * 3, dtype=np.float32)
    obj.data.vertices.foreach_get("co", p)
    return p.reshape(-1, 3)


def fibres(axis=2, scale=9.0, depth=0.008, ratio=0.09):
    """Wood grain or cloth nap running along one axis."""
    def build(n):
        stretch = [1.0, 1.0, 1.0]
        stretch[axis] = ratio
        where = n("ShaderNodeVectorMath", {0: n("ShaderNodeTexCoord").outputs["Object"], 1: stretch}, operation="MULTIPLY").outputs[0]
        coarse = n("ShaderNodeTexNoise", {"Vector": where, "Scale": scale, "Detail": 3.0, "Distortion": 0.6}).outputs[0]
        fine = n("ShaderNodeTexNoise", {"Vector": where, "Scale": scale * 4.5, "Detail": 2.0}).outputs[0]
        return n.math("ADD", coarse, n.math("MULTIPLY", fine, 0.35)), depth
    return build


def grit(scale=60.0, depth=0.004, detail=3.0):
    return lambda n: (n("ShaderNodeTexNoise", {"Vector": coords(n), "Scale": scale, "Detail": detail}).outputs[0], depth)


def wood(name, base="#b07a48", dark="#6f4527", light="#dcab6f", axis=2, scale=7.0, depth=0.010, foot=None, rough=0.62):
    """Hand-painted timber: long dark strokes, pale worn edges."""
    stretch = [1.0, 1.0, 1.0]
    stretch[axis] = 0.07
    layers = [over(cloud(scale, 0.42, 0.70, stretch, 3.0, 0.8, 0.75), dark), over(cloud(scale * 0.55, 0.52, 0.70, stretch, 2.0, 0.4, 0.55), light),
              over(cloud(scale * 4, 0.60, 0.72, stretch, 2.0, 0.0, 0.55), dark), over(edge(0.515, 0.60, 0.75), light), over(edge(0.485, 0.42, 0.7), dark)]
    if foot:
        layers.append(over(rising(foot, 0.0, amount=0.45), dark))
    return paint(name, base, *layers, rough=rough, bump=fibres(axis, scale * 1.3, depth))


# --- shapes ------------------------------------------------------------------------------------

def lathe(name, profile, mat=None, sides=48, squash=1.0):
    """Turn (radius, z) pairs about the z axis. A profile that climbs on the outside faces outward."""
    verts, faces, rings = [], [], []
    for r, z in profile:
        if r < 1e-5:
            rings.append([len(verts)] * sides)
            verts.append((0, 0, z))
            continue
        rings.append(list(range(len(verts), len(verts) + sides)))
        verts += [(math.cos(a) * r, math.sin(a) * r * squash, z) for a in np.arange(sides) * 2 * math.pi / sides]
    for low, high in zip(rings, rings[1:]):
        for s in range(sides):
            t = (s + 1) % sides
            face = list(dict.fromkeys((low[s], low[t], high[t], high[s])))
            if len(face) > 2:
                faces.append(face)
    return add(name, verts, faces, mat)


def thin(line, tolerance):
    """Drop the points of a polyline that a coarser one can do without."""
    line = np.asarray(line, dtype=float)
    if len(line) < 3:
        return line
    a, b = line[0], line[-1]
    ab = (b - a) / (np.linalg.norm(b - a) or 1)
    away = line - a
    distance = np.linalg.norm(away - np.outer(away @ ab, ab), axis=1)
    i = int(distance.argmax())
    if distance[i] <= tolerance:
        return np.array([a, b])
    return np.concatenate([thin(line[:i + 1], tolerance)[:-1], thin(line[i:], tolerance)])


def rounded(corners, radius=0.02, steps=5):
    """Round the inner corners of a (radius, z) profile."""
    corners = np.asarray(corners, dtype=float)
    radius = np.broadcast_to(radius, len(corners))
    out = [corners[0]]
    for i in range(1, len(corners) - 1):
        before, at, after = corners[i - 1:i + 2]
        u, v = before - at, after - at
        reach = min(radius[i], np.linalg.norm(u) * 0.45, np.linalg.norm(v) * 0.45)
        p, q = at + u / np.linalg.norm(u) * reach, at + v / np.linalg.norm(v) * reach
        out += [(1 - t) ** 2 * p + 2 * t * (1 - t) * at + t * t * q for t in np.linspace(0, 1, steps)]
    return np.array(out + [corners[-1]])


def spun(name, profile, mat, sides=20, tolerance=0.006, fine=96):
    """A turned shape as a (high, low) pair from one profile."""
    return lathe(name, profile, mat, fine), lathe(name + ".low", thin(profile, tolerance), mat, sides)


def sheet(name, grid, mat=None, closed=False):
    """A surface through a (rows, columns, 3) grid. Faces look along (next column) x (next row)."""
    grid = np.asarray(grid, dtype=float)
    rows, cols = grid.shape[:2]
    faces = [(i * cols + j, i * cols + (j + 1) % cols, (i + 1) * cols + (j + 1) % cols, (i + 1) * cols + j)
             for i in range(rows - 1) for j in range(cols if closed else cols - 1)]
    return add(name, grid.reshape(-1, 3), faces, mat)


def solid(atlas, key, field, bounds, cell, mat, faces, *extras, weight=1.0, trim=None):
    """A sculpted piece and its light copy; extras are surface details that only the bake sees."""
    high = sculpt(f"{key}-{len(atlas.pairs)}", field, bounds, cell, mat)
    low = high if trim is None else open_bottom(low_of(high), trim)
    light = reduce(low, faces)
    if low is not high:
        bpy.data.objects.remove(low)
    atlas.part(key, [high, *extras], light, weight)
    return high


def outward(obj, toward):
    """Turn an open shell the way toward points: a direction, or a function of the face centres."""
    mesh = obj.data
    middle, normal, area = (np.empty(len(mesh.polygons) * n, dtype=np.float32) for n in (3, 3, 1))
    mesh.polygons.foreach_get("center", middle)
    mesh.polygons.foreach_get("normal", normal)
    mesh.polygons.foreach_get("area", area)
    way = toward(middle.reshape(-1, 3)) if callable(toward) else np.asarray(toward)
    if np.sum(np.sum(normal.reshape(-1, 3) * way, -1) * area) < 0:
        mesh.flip_normals()
    return obj


def lofted(name, rows, mat, toward, closed=True, caps=(None, None)):
    """Skin a stack of lines that have the same number of points. A cap is the point that closes that end."""
    grid = np.asarray(rows, dtype=float)
    count, cols = grid.shape[:2]
    verts = list(grid.reshape(-1, 3))
    span = cols if closed else cols - 1
    faces = [(i * cols + j, i * cols + (j + 1) % cols, (i + 1) * cols + (j + 1) % cols, (i + 1) * cols + j) for i in range(count - 1) for j in range(span)]
    for cap, start, turn in ((caps[0], 0, -1), (caps[1], (count - 1) * cols, 1)):
        if cap is not None:
            verts.append(np.asarray(cap, dtype=float))
            faces += [(len(verts) - 1, start + j, start + (j + 1) % cols)[::turn] for j in range(span)]
    return outward(add(name, verts, faces, mat), toward)


def respace(line, count, sharp=0.0):
    """Walk a closed 2D line with evenly spaced points, or closer together where it turns."""
    ring = np.vstack([line, line[:1]])
    walked = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(ring, axis=0), axis=1))])
    s = np.linspace(0, walked[-1], 2400, endpoint=False)
    p = np.stack([np.interp(s, walked, ring[:, k]) for k in range(2)], 1)
    ahead, behind = np.roll(p, -12, 0) - p, p - np.roll(p, 12, 0)
    turn = np.abs(np.arctan2(behind[:, 0] * ahead[:, 1] - behind[:, 1] * ahead[:, 0], np.sum(ahead * behind, 1)))
    turn = np.mean([np.roll(turn, k) for k in range(-20, 21)], 0)
    share = np.cumsum(1 + sharp * turn / max(turn.mean(), 1e-9))
    return p[np.searchsorted(share, share[0] + (share[-1] - share[0]) * np.arange(count) / count)]


def inset(field, loop, depth, steps=16):
    """Slide a 2D line inward to a depth; points gather in corners and never cross."""
    p = np.asarray(loop, dtype=float).copy()
    e = 0.001
    for i in range(steps * 2 if depth else 0):
        want = depth * min(1.0, (i + 1) / steps)
        g = np.stack([field(p + d) - field(p - d) for d in np.eye(2) * e], -1)
        p -= g / np.maximum(np.linalg.norm(g, axis=1, keepdims=True), 1e-9) * (field(p) + want)[:, None]
    return p


def quartered(atlas, key, profile, mat, sides=24, sectors=4, tolerance=0.005, weight=1.0, fine=192):
    """A turned shape of which one sector is baked; whole() puts the sectors together."""
    low = thin(profile, tolerance)
    turn = np.linspace(0, 2 * math.pi / sectors, sides // sectors + 1)
    grid = [[(math.cos(a) * r, math.sin(a) * r, z) for a in turn] for r, z in low]
    atlas.part(key, lathe(key, profile, mat, fine), sheet(key + ".low", grid, mat), weight)


def whole(key, sectors=4, move=None):
    """Every sector of a part that was baked once."""
    return [(key, then(at(rot=(0, 0, 360 / sectors * i)), *([move] if move else []))) for i in range(sectors)]


def drawn(points, count=200, reach=0.4, grid=420):
    """A 2D distance field from a closed outline, sampled once so big volumes stay quick."""
    from scipy.ndimage import map_coordinates
    line = curve(points, count, closed=True)
    after = np.roll(line, -1, 0)
    low, high = line.min(0) - reach, line.max(0) + reach
    axes = [np.linspace(low[k], high[k], grid) for k in (0, 1)]
    p = np.stack(np.meshgrid(*axes, indexing="ij"), -1).reshape(-1, 2)
    best, inside = np.full(len(p), 1e9), np.zeros(len(p), dtype=bool)
    for a, b in zip(line, after):
        ab, ap = b - a, p - a
        t = np.clip(ap @ ab / (ab @ ab), 0, 1)
        best = np.minimum(best, np.sum((ap - t[:, None] * ab) ** 2, 1))
        crosses = (a[1] > p[:, 1]) != (b[1] > p[:, 1])
        if a[1] != b[1]:
            inside ^= crosses & (p[:, 0] < ab[0] * (p[:, 1] - a[1]) / ab[1] + a[0])
    table = (np.sqrt(best) * np.where(inside, -1, 1)).reshape(grid, grid)

    def field(q):
        where = [(q[..., k] - low[k]) / (high[k] - low[k]) * (grid - 1) for k in (0, 1)]
        outside = np.hypot(*[np.maximum(np.maximum(low[k] - q[..., k], q[..., k] - high[k]), 0) for k in (0, 1)])
        return map_coordinates(table, [np.clip(w, 0, grid - 1).ravel() for w in where], order=1).reshape(q.shape[:-1]).astype(np.float32) + outside
    return field


def plate(outline, half, k=0.02, axis=1, middle=0.0):
    """Give a 2D outline thickness along one axis; the outline reads the other two in order."""
    others = [i for i in range(3) if i != axis]
    return both(lambda p: outline(np.stack([p[..., i] for i in others], -1)), lambda p: np.abs(p[..., axis] - middle) - half, k=k)


def low_of(obj, name=None):
    """A copy to serve as its own light version."""
    low = obj.copy()
    low.data = obj.data.copy()
    low.name = name or obj.name + ".low"
    bpy.context.collection.objects.link(low)
    return low


def unfold(obj):
    """Thinning can turn a few faces inside out in tight creases, and those shade black."""
    import bmesh
    mesh = bmesh.new()
    mesh.from_mesh(obj.data)
    for turn in range(14):
        mesh.normal_update()
        bad = [f for f in mesh.faces if min(v.normal.dot(f.normal) for v in f.verts) < 0.1]
        if not bad:
            break
        if turn % 3 < 2:
            bmesh.ops.smooth_vert(mesh, verts=list({v for f in bad for v in f.verts}), factor=0.5, use_axis_x=True, use_axis_y=True, use_axis_z=True)
        else:
            bmesh.ops.collapse(mesh, edges=list({min(f.edges, key=lambda e: e.calc_length()) for f in bad}))
    mesh.to_mesh(obj.data)
    mesh.free()
    obj.data.validate()
    obj.data.shade_smooth()
    return obj


def reduce(obj, faces):
    return unfold(kit.reduce(obj, faces))


def open_bottom(obj, z, slope=-0.6):
    """Delete faces nobody can see under a prop that stands on the ground."""
    import bmesh
    mesh = bmesh.new()
    mesh.from_mesh(obj.data)
    mesh.normal_update()
    bmesh.ops.delete(mesh, geom=[f for f in mesh.faces if f.normal.z < slope and f.calc_center_median().z < z], context="FACES")
    mesh.to_mesh(obj.data)
    mesh.free()
    return obj


def letters(text, size, mat, depth=0.004, bold=0.006):
    """Block lettering in the x-z plane, centred, facing -y."""
    data = bpy.data.curves.new("letters", "FONT")
    data.body, data.size, data.align_x, data.align_y, data.extrude, data.offset = text, size, "CENTER", "CENTER", depth, bold * size
    obj = bpy.data.objects.new("letters", data)
    bpy.context.collection.objects.link(obj)
    mesh = bpy.data.meshes.new_from_object(obj.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    bpy.data.objects.remove(obj)
    p = np.empty(len(mesh.vertices) * 3, dtype=np.float32)
    mesh.vertices.foreach_get("co", p)
    p = p.reshape(-1, 3)[:, [0, 2, 1]] * (1, -1, 1)
    faces = [tuple(f.vertices) for f in mesh.polygons]
    return add("letters", p, faces, mat, smooth=False)


def moved(obj, move):
    obj.data.vertices.foreach_set("co", np.asarray(move(points_of(obj).astype(float)), dtype=np.float32).ravel())
    obj.data.update()
    return obj


def around(radius, turn=-90.0):
    """Wrap a flat x-z picture onto an upright cylinder; -y of the picture faces out."""
    def move(p):
        a = math.radians(turn) + p[:, 0] / radius
        r = radius - p[:, 1]
        return np.stack([np.cos(a) * r, np.sin(a) * r, p[:, 2]], 1)
    return move


# --- moves: functions from points to points ------------------------------------------------------

def at(x=0.0, y=0.0, z=0.0, rot=(0, 0, 0), scale=1.0):
    turn, shift = rotation(*rot), np.array([x, y, z])
    return lambda p: (p * np.asarray(scale)) @ turn.T + shift


def then(*moves):
    def result(p):
        for move in moves:
            p = move(p)
        return p
    return result


def along(path, up=(0, 0, 1), start=0.0, stretch=1.0):
    """Bend something built up the z axis onto a path. Its +y side faces up."""
    path = np.asarray(path, dtype=float)
    steps = np.linalg.norm(np.diff(path, axis=0), axis=1)
    lengths = np.concatenate([[0], np.cumsum(steps)])
    ahead = np.gradient(path, lengths, axis=0)
    ahead /= np.linalg.norm(ahead, axis=1, keepdims=True)
    up = np.broadcast_to(np.asarray(up, dtype=float), path.shape)
    top = up - ahead * np.sum(ahead * up, 1, keepdims=True)
    top /= np.linalg.norm(top, axis=1, keepdims=True)
    side = np.cross(top, ahead)

    def move(p):
        t = start + p[:, 2] * stretch
        pick = lambda values: np.stack([np.interp(t, lengths, values[:, k]) for k in range(3)], 1)
        tail = (t - np.clip(t, 0, lengths[-1]))[:, None]
        return pick(path) + pick(side) * p[:, :1] + pick(top) * p[:, 1:2] + pick(ahead) * tail
    move.length = lengths[-1]
    return move


def sag(a, b, drop, count=24):
    """A cord hanging between two points."""
    a, b = np.asarray(a, dtype=float), np.asarray(b, dtype=float)
    t = np.linspace(0, 1, count)[:, None]
    return a + (b - a) * t - np.array([0, 0, drop]) * 4 * t * (1 - t)


def arch(size, azimuth, start, end, scale=1.0, roll=0.0, bow=0.0, base=(0, 0, 0)):
    """Curve a leaf of a given length outward: angles above the horizon at its base and tip."""
    s = np.linspace(0, 1, 40)
    lift = np.radians(start + (end - start) * s ** 1.15)
    swing = math.radians(azimuth) + np.radians(bow) * s ** 1.5
    out = np.stack([np.cos(swing), np.sin(swing), 0 * s], 1)
    ahead = out * np.cos(lift)[:, None] + np.array([0, 0, 1]) * np.sin(lift)[:, None]
    up = -out * np.sin(lift)[:, None] + np.array([0, 0, 1]) * np.cos(lift)[:, None]
    side = np.cross(up, ahead)
    up = up * math.cos(math.radians(roll)) + side * math.sin(math.radians(roll))
    path = np.concatenate([[(0, 0, 0)], np.cumsum((ahead[1:] + ahead[:-1]) / 2 * size / 39, 0)]) * scale
    bend = along(path + np.array(base), up, stretch=scale)
    return lambda p: bend(p * (scale, scale, 1.0))


def mirrored(move=None):
    def result(p):
        p = move(p) if move else p
        return p * (-1, 1, 1)
    result.flips = True
    return result


# --- leaves ------------------------------------------------------------------------------------

def leaf_part(atlas, key="leaf", size=0.5, wide=0.13, color="#6fae1c", bright="#a4cf34", deep="#3f7d18", rib="#c4e06a", weight=1.0, rows=8, veins=7.0, cup=0.35):
    """One broad citrus leaf lying along +z with its upper side toward +y, baked once and bent into place with arch()."""
    def grid(s, v, relief=1.0):
        s, v = np.meshgrid(s, v, indexing="ij")
        a = np.abs(v)
        half = wide * np.sin(math.pi * np.clip(s, 0, 1) ** 0.80) ** 0.80 + 0.0012 * size
        vein = np.exp(-((((s * veins - a * 1.15) + 0.5) % 1.0 - 0.5) / 0.11) ** 2) * np.clip(a * 4, 0, 1) * np.clip((1 - a) * 5, 0, 1)
        middle = np.exp(-(v * half / (0.030 * size)) ** 2)
        y = cup * a ** 1.6 * half - relief * size * (0.012 * vein - 0.016 * middle)
        return np.stack([v * half, y, s * size], -1)[:, ::-1], vein[:, ::-1].ravel(), middle[:, ::-1].ravel(), s[:, ::-1].ravel()
    skin = paint(f"leaf:{key}", color, over(cloud(4.0 / size, 0.40, 0.66, amount=0.45), bright), over(tone(2, 0.35, 0.0, 0.65), deep), over(tone(2, 0.6, 1.0, 0.35), bright),
                 over(tone(0, 0.2, 1.0, 0.45), bright), over(tone(1, 0.3, 0.9, 0.85), rib), rough=0.34, coat=0.4)
    shape, *tones = grid(np.linspace(0, 1, 120), np.linspace(-1, 1, 49))
    high = toned(sheet(key, shape, skin), *tones)
    low = sheet(key + ".low", grid(np.linspace(0, 1, rows) ** 0.9, np.array([-0.97, 0, 0.97]) if rows < 7 else np.array([-0.97, -0.5, 0, 0.5, 0.97]), 0.0)[0], skin)
    atlas.part(key, high, low, weight)


def foliage(name, places, normals, size, mat, seed=1, lift=0.0, tilt=0.55, shape=0.42, shade=None, droop=0.0):
    """Thousands of small folded leaves standing on a surface, as bake source. shade goes to tone 0, a random value to tone 1."""
    rng = np.random.default_rng(seed)
    count = len(places)
    size = np.broadcast_to(size, count) * rng.uniform(0.75, 1.25, count)
    lean = normals + rng.normal(0, tilt, (count, 3)) * 0.6
    lean /= np.linalg.norm(lean, axis=1, keepdims=True)
    ahead = rng.normal(0, 1, (count, 3)) + np.array([0, 0, -droop])
    ahead -= lean * np.sum(ahead * lean, 1, keepdims=True)
    ahead /= np.linalg.norm(ahead, axis=1, keepdims=True)
    side = np.cross(ahead, lean)
    rows = np.array([(-0.5, 0.0, 0.0), (-0.22, 0.80, 0.05), (0.08, 1.0, 0.08), (0.34, 0.62, 0.03), (0.56, 0.0, -0.06)])
    verts = []
    base = places + normals * lift
    for t, w, z in rows:
        spine = base + ahead * (t * size)[:, None] + lean * (z * size)[:, None]
        verts.append(spine)
        if w:
            for sign in (-1, 1):
                verts.append(spine + side * (sign * w * shape * size)[:, None] + lean * (0.10 * size)[:, None])
    stacked = np.stack(verts, 1).reshape(-1, 3)
    # Vertex order per leaf: base, three rows of (spine, left, right), tip.
    pattern = [(0, 1, 2), (0, 3, 1), (1, 4, 5, 2), (1, 3, 6, 4), (4, 7, 8, 5), (4, 6, 9, 7), (7, 10, 8), (7, 9, 10)]
    offsets = np.arange(count) * 11
    faces = [tuple(int(o) + k for k in face) for o in offsets for face in pattern]
    leaf = add(name, stacked, faces, mat)
    shade = np.ones(count) if shade is None else shade
    toned(leaf, np.repeat(shade, 11), np.repeat(rng.uniform(0, 1, count), 11), np.tile([1, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], count))
    return leaf


def scatter(obj, count, seed=1, keep=None):
    """Points spread evenly over a mesh, with its normals."""
    mesh = obj.data
    mesh.calc_loop_triangles()
    tris = np.empty(len(mesh.loop_triangles) * 3, dtype=np.int32)
    mesh.loop_triangles.foreach_get("vertices", tris)
    p = points_of(obj)
    a, b, c = (p[tris.reshape(-1, 3)[:, k]] for k in range(3))
    normal = np.cross(b - a, c - a)
    area = np.linalg.norm(normal, axis=1)
    normal /= np.maximum(area, 1e-9)[:, None]
    if keep is not None:
        area = area * keep((a + b + c) / 3, normal)
    rng = np.random.default_rng(seed)
    pick = rng.choice(len(area), count, p=area / area.sum())
    u, v = np.sqrt(rng.uniform(0, 1, count)), rng.uniform(0, 1, count)
    where = a[pick] * (1 - u)[:, None] + b[pick] * (u * (1 - v))[:, None] + c[pick] * (u * v)[:, None]
    return where, normal[pick]


# --- citrus slices -------------------------------------------------------------------------------

def juice(grain=26.0, name="juice", kind="gloss", **settings):
    return paint(f"{kind}:{name}", "#ff9f12", over(cloud(grain, 0.40, 0.62, warp=0.9, amount=0.75), "#ffc13c"), over(cloud(grain * 0.5, 0.52, 0.70, warp=0.6, amount=0.45), "#f58806"), **{**dict(rough=0.20, coat=0.7, bump=grit(grain * 1.5, 0.10 / grain, 2.0)), **settings})


def pith(name="pith", color="#fff2d0", **settings):
    return paint(f"gloss:{name}", color, over(cloud(12, 0.45, 0.70, amount=0.30), "#f6dfae"), **{**dict(rough=0.42), **settings})


def slices(kind, place, field, count, size=0.3, inset=0.07, grain=26.0, lift=1.0, rind=None, juicy=None, white=None):
    """A citrus emblem draped over a surface: pith, then plump wedges of juice. For the bake only."""
    white, juicy = white or pith(), juicy or juice(grain)
    parts = [] if rind is None else [lay("rind", slice_outline(kind), place, field, rind, 0.010 * size * lift, 0.0)]
    parts.append(lay("pith", slice_outline(kind, inset), place, field, white, 0.016 * size * lift, 0.004 * size))
    return parts + [lay("wedge", w, place, field, juicy, 0.020 * size * lift, 0.045 * size, 5) for w in wedges(kind, count)]


def flat_place(centre, size, toward=(0, 1, 0), up=(0, 0, 1), back=2.0):
    """Project a unit outline along a direction onto whatever stands there."""
    toward, up = np.asarray(toward, dtype=float), np.asarray(up, dtype=float)
    toward = toward / np.linalg.norm(toward)
    across = np.cross(toward, up)
    across /= np.linalg.norm(across)
    up = np.cross(across, toward)
    size = np.broadcast_to(size, 2)
    return lambda points: (np.asarray(centre) + points[:, :1] * size[0] * across + points[:, 1:2] * size[1] * up - toward * back, toward)


# --- one atlas per group -------------------------------------------------------------------------

class Atlas:
    def __init__(self, name, size=1024, relief=1024, quality=80, shade=0.7, fine=1):
        """size is the colour map; relief the normal map, with occlusion at half that. Baking fine times
        larger and averaging down is the only way to smooth painted edges: one ray decides each texel."""
        self.relief, self.quality, self.shade, self.fine = min(size, relief), quality, shade, fine
        self.name, self.size, self.pairs, self.props, self.later = name, size, [], {}, []

    def part(self, key, high, low, weight=1.0):
        """high may be several objects that show on one light mesh."""
        if isinstance(high, (list, tuple)):
            high = join(key, list(high)) if len(high) > 1 else high[0]
        self.pairs.append((key, high, low, weight))

    def bake(self, samples=48):
        scene = bpy.context.scene
        # Hundreds of short bakes: the processor starts each one sooner than the graphics card.
        scene.cycles.device = "CPU"
        if not scene.world:
            scene.world = bpy.data.worlds.new("bake")
        scene.world.light_settings.distance = 2.0
        keys = list(dict.fromkeys(key for key, *_ in self.pairs))
        for key, high, low, _ in self.pairs:
            i = keys.index(key)
            high.location = low.location = (i % 6 * 24, i // 6 * 24, 0)
        bpy.context.view_layer.update()
        # Islands must sit further apart than two bake margins, or neighbours print on each other.
        lows = bake(self.name, [(high, low) for _, high, low, _ in self.pairs], self.size * self.fine, samples=max(4, samples // self.fine ** 2), margin=4 * self.fine, spacing=10 / self.size, weights=[w for *_, w in self.pairs])
        self.flood()
        kinds = {}
        for low in lows:
            low.location = (0, 0, 0)
            for i, mat in enumerate(low.data.materials):
                kind = mat.name.split(":")[0]
                if kind not in kinds:
                    kinds[kind] = mat
                    mat.name = f"{kind}:{self.name}@{self.name}"
                low.data.materials[i] = kinds[kind]
        self.baked = {key: [low for (k, *_), low in zip(self.pairs, lows) if k == key] for key in keys}
        for low in lows:
            low.hide_render = True
        return self

    def after(self, name, assemble):
        """Queue a prop to be put together once its parts are baked."""
        self.later.append((name, assemble))

    def assemble(self):
        for _, assemble in self.later:
            assemble()

    def far(self, name, faces, *pieces):
        """A light twin for the distance, on the same atlas: pieces, or the finished prop itself, thinned."""
        twin = f"{name}-far"
        if pieces:
            made = self.prop(twin, *pieces)
        else:
            made = low_of(self.props[name], twin)
            made.data.name = twin
            self.props[twin] = made
        count = sum(len(p.vertices) - 2 for p in made.data.polygons)
        if count > faces:
            modify(made, "TRIANGULATE")
            modify(made, "DECIMATE", ratio=faces / count)
            made.data.shade_smooth()
        print(f"{twin}: {len(made.data.polygons)} triangles")
        return made

    def flood(self):
        """Carry island colours across the empty texels, so distant mip levels never fade to the background."""
        from scipy.ndimage import binary_dilation, distance_transform_edt
        images = [bpy.data.images[f"{self.name}-{key}"] for key in ("color", "orm", "normal")]
        side = self.size * self.fine
        flat = np.empty(side * side * 4, dtype=np.float32)
        empty = None
        for image in images:
            image.pixels.foreach_get(flat)
            pixels = flat.reshape(side, side, 4)
            if image.name.endswith("orm"):
                # Full-strength creases turn black once the game adds its own shadows.
                pixels[..., 0] = 1 - (1 - pixels[..., 0]) * self.shade
            if empty is None:
                # Rays that find nothing leave black; the outermost margin is half background.
                empty = np.all(np.abs(pixels[..., :3] - 0.8) < 0.003, -1) | (pixels[..., :3].max(-1) < 0.004)
                empty = binary_dilation(empty, iterations=2)
                nearest = distance_transform_edt(empty, return_distances=False, return_indices=True)
            pixels = pixels[nearest[0], nearest[1]]
            if image.name.endswith("normal"):
                # A ray that meets the back of a leaf leaves a normal pointing into the surface, which no light reaches.
                facing_out = pixels[..., :3] * 2 - 1
                facing_out *= np.where(facing_out[..., 2:] < 0, -1, 1)
                facing_out[..., 2] = np.maximum(facing_out[..., 2], 0.25)
                pixels[..., :3] = facing_out / np.linalg.norm(facing_out, axis=-1, keepdims=True) / 2 + 0.5
            if self.fine > 1:
                pixels = pixels.reshape(self.size, self.fine, self.size, self.fine, 4).mean((1, 3))
                image.scale(self.size, self.size)
            image.pixels.foreach_set(pixels.astype(np.float32).ravel())
            image.update()
        for key, side in (("normal", self.relief), ("orm", max(512, self.relief // 2))):
            if side < self.size:
                bpy.data.images[f"{self.name}-{key}"].scale(side, side)

    def prop(self, name, *pieces):
        """pieces: part keys, or (key, move) with a function from points to points."""
        copies = []
        for piece in pieces:
            key, move = piece if isinstance(piece, tuple) else (piece, None)
            for low in self.baked[key]:
                copy = low_of(low, name)
                copy.hide_render = False
                if move:
                    copy.data.vertices.foreach_set("co", np.asarray(move(points_of(copy).astype(float)), dtype=np.float32).ravel())
                    if getattr(move, "flips", False):
                        copy.data.flip_normals()
                    copy.data.update()
                copies.append(copy)
        made = join(name, copies) if len(copies) > 1 else copies[0]
        for block, table in ((made, bpy.data.objects), (made.data, bpy.data.meshes)):
            # The bake source may hold the name the game looks for.
            if name in table and table[name] is not block:
                table[name].name = name + "-source"
            block.name = name
        tidy(made)
        self.props[name] = made
        print(f"{name}: {sum(len(p.vertices) - 2 for p in made.data.polygons)} triangles, {len(made.data.materials)} materials")
        return made

    def export(self):
        # Quantizing leaves an offset and a scale on every mesh node. An empty above each keeps the
        # named node clean, so the game can place, clone and scale it by its own origin.
        nodes = []
        for name, prop in self.props.items():
            prop.name = name + "-mesh"
            holder = bpy.data.objects.new(name, None)
            bpy.context.collection.objects.link(holder)
            assert holder.name == name, holder.name
            prop.parent = holder
            nodes += [holder, prop]
        return export(f"props/{self.name}", nodes, quality=self.quality)


def tidy(obj):
    """One slot per material, so each kind is one draw."""
    mesh = obj.data
    slots = list(mesh.materials)
    unique = list(dict.fromkeys(slots))
    if len(unique) < len(slots):
        index = np.empty(len(mesh.polygons), dtype=np.int32)
        mesh.polygons.foreach_get("material_index", index)
        index = np.array([unique.index(m) for m in slots], dtype=np.int32)[index]
        mesh.materials.clear()
        for mat in unique:
            mesh.materials.append(mat)
        mesh.polygons.foreach_set("material_index", index)
        mesh.update()


# --- previews ----------------------------------------------------------------------------------

def daylight(sky="#8fcdf5", ground="#efc98c", sun=3.6, turn=(48, 0, -38), color=(1.0, 0.90, 0.74), fill=0.85):
    """Late-morning beach light, for judging props against the key art."""
    scene = bpy.context.scene
    world = bpy.data.worlds.new("daylight")
    scene.world = world
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (*srgb(sky), 1)
    world.node_tree.nodes["Background"].inputs[1].default_value = fill
    light = bpy.data.lights.new("sun", "SUN")
    light.energy, light.angle, light.color = sun, 0.03, color
    obj = bpy.data.objects.new("sun", light)
    obj.rotation_euler = [math.radians(v) for v in turn]
    bpy.context.collection.objects.link(obj)
    if ground:
        add("ground", [(-90, -90, 0), (90, -90, 0), (90, 90, 0), (-90, 90, 0)], [(0, 1, 2, 3)], material("ground", ground, rough=0.95))
    scene.render.film_transparent = False
    scene.view_settings.view_transform = "Khronos PBR Neutral"
