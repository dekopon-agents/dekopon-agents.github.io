"""What Deke wears below the neck. Each maker returns pieces for deke.dress().

Garments are grids of points in rows and columns, so the light mesh is the same grid with fewer
lines and prints can follow the cloth. Sleeves are separate and end in a round cap on the shoulder
joint, so an arm can swing forward without pulling the side of the garment along.
"""
from kit import *
import deke
from craft import contour, lay, pulp, slice_outline, smooth, wedges

PRINTS = Path(__file__).resolve().parent / "prints"
FLAPS = ["chest", "coatL", "coatR", "coatB"]
TRUNK = ["hips", "chest"]
HIPS = ["hips", "thighL", "thighR"]


# --- cloth -------------------------------------------------------------------------------------

def unit(v):
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)


def slope(grid, axis, around):
    if around:
        return np.roll(grid, -1, axis) - np.roll(grid, 1, axis)
    return np.gradient(grid, axis=axis)


def facing(grid, around=False):
    """Normals of a grid whose columns run counter-clockwise seen from above and rows run up."""
    return unit(np.cross(slope(grid, 1, around), slope(grid, 0, False)))


def keep(count, want, around=False):
    if around:
        return np.unique(np.linspace(0, count, want, endpoint=False).round().astype(int))
    return np.unique(np.linspace(0, count - 1, want).round().astype(int))


def quads(rows, cols, around, base=0, flip=False):
    i, j = np.meshgrid(np.arange(rows - 1), np.arange(cols if around else cols - 1), indexing="ij")
    k = (j + 1) % cols
    faces = np.stack([i * cols + j, i * cols + k, (i + 1) * cols + k, (i + 1) * cols + j], -1).reshape(-1, 4) + base
    return faces[:, ::-1] if flip else faces


def weave_mesh(name, verts, faces, mats, slots=None, pattern=None):
    """A mesh from arrays. slots: material per face; pattern: print coordinates per face corner."""
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(np.asarray(verts, dtype=float).tolist(), [], [tuple(f) for f in np.asarray(faces).tolist()])
    for mat in mats:
        mesh.materials.append(mat)
    if slots is not None:
        mesh.polygons.foreach_set("material_index", np.asarray(slots, dtype=np.int32))
    if pattern is not None:
        mesh.uv_layers.new(name="print").data.foreach_set("uv", np.asarray(pattern, dtype=np.float32).ravel())
    mesh.shade_smooth()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    return obj


def corners(pattern, around):
    """Print coordinates for every quad corner; a closed grid carries one extra column of them."""
    a, b = pattern[:-1, :-1], pattern[:-1, 1:]
    c, d = pattern[1:, 1:], pattern[1:, :-1]
    return np.stack([a, b, c, d], 2).reshape(-1, 2)


def cloth(name, grid, light, bones, mats, around=True, thick=0.0, rows=None, pattern=None, trim=0):
    """One garment piece with its light twin. light: (rows, columns) to keep; thick makes a closed
    sheet with mats[0] outside, mats[1] inside and mats[trim] on its edges; rows gives a material per
    row of a single layer."""
    def build(label, g, row_mats, printed):
        n, m = g.shape[:2]
        if not thick:
            slots = None if row_mats is None else np.repeat(row_mats[:n - 1], m if around else m - 1)
            return weave_mesh(label, g.reshape(-1, 3), quads(n, m, around), mats, slots, printed)
        normal = facing(g, around) * thick / 2
        verts = np.concatenate([(g + normal).reshape(-1, 3), (g - normal).reshape(-1, 3)])
        front, back = quads(n, m, around), quads(n, m, around, n * m, True)
        index = np.arange(n * m).reshape(n, m)
        loops = [(index[0], 1), (index[-1], -1)] + ([] if around else [(index[:, 0], -1), (index[:, -1], 1)])
        rims = []
        for line, way in loops:
            a, b = (line, np.roll(line, -1)) if around else (line[:-1], line[1:])
            rim = np.stack([a, a + n * m, b + n * m, b], 1)
            rims.append(rim if way > 0 else rim[:, ::-1])
        rims = np.concatenate(rims)
        slots = np.concatenate([np.zeros(len(front)), np.full(len(back), len(mats) - 1), np.full(len(rims), trim)])
        if printed is not None:
            printed = np.concatenate([printed, printed.reshape(-1, 4, 2)[:, ::-1].reshape(-1, 2), np.zeros((len(rims) * 4, 2))])
        return weave_mesh(label, verts, np.concatenate([front, back, rims]), mats, slots, printed)
    grid = np.asarray(grid, dtype=float)
    n, m = grid.shape[:2]
    r = keep(n, light[0]) if np.isscalar(light[0]) else np.asarray(light[0])
    c = keep(m, light[1], around)
    high = build(name, grid, rows, None if pattern is None else corners(pattern, around))
    low = build(name + ".low", grid[np.ix_(r, c)], None if rows is None else np.asarray(rows)[r], None)
    return high, (low,), bones


class Trunk:
    """A garment body: ellipses stacked over height. Angle 0 faces front, a quarter turn is his left."""

    def __init__(self, heights, wide, deep, middle, wave=None):
        self.heights, self.wide, self.deep, self.middle, self.wave = heights, wide, deep, middle, wave

    def sizes(self, z, extra=0.0):
        return tuple(np.interp(z, self.heights, v) + e for v, e in ((self.wide, extra), (self.deep, extra), (self.middle, 0)))

    def ripple(self, angle, z):
        return self.wave(angle, z) if self.wave else 0.0

    def at(self, angle, z, extra=0.0):
        rx, ry, cy = self.sizes(z, extra)
        out = 1 + self.ripple(angle, z) / np.minimum(rx, ry)
        return np.stack(np.broadcast_arrays(rx * out * np.sin(angle), cy - ry * out * np.cos(angle), z), -1)

    def field(self, p):
        z = np.asarray(p[..., 2])
        rx, ry, cy = self.sizes(z)
        x, y = p[..., 0], p[..., 1] - cy
        k = np.sqrt((x / rx) ** 2 + (y / ry) ** 2)
        side = (k - 1) * np.minimum(rx, ry) * 0.94 - self.ripple(np.arctan2(x, -y), z)
        return np.maximum(side, z - self.heights[-1])


def rumple(angle, z, seed=0.0):
    """Soft dents for a Trunk, the same whichever way round the angle is counted."""
    where = np.stack(np.broadcast_arrays(np.sin(angle) * 1.9 + seed, np.cos(angle) * 1.9, z * 7.0), -1)
    return noise(where.astype(np.float32))


def even(path, step, closed=False):
    path = np.asarray(path, dtype=float)
    if closed:
        path = np.concatenate([path, path[:1]])
    along = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))])
    want = np.linspace(0, along[-1], max(3, int(round(along[-1] / step)) + (0 if closed else 1)), endpoint=not closed)
    return np.stack([np.interp(want, along, path[:, k]) for k in range(path.shape[1])], 1)


def relax(path, rounds=3, closed=False):
    path = np.array(path, dtype=float)
    for _ in range(rounds):
        soft = (np.roll(path, 1, 0) + path * 2 + np.roll(path, -1, 0)) / 4
        if not closed:
            soft[0], soft[-1] = path[0], path[-1]
        path = soft
    return path


def settled(p):
    """Where the game ends up drawing a point of his arms or clothes: drape() in render/materials.js
    slopes his shoulders as it loads them. The two must agree."""
    x, y, z = np.moveaxis(np.asarray(p, dtype=float), -1, 0)
    far, near = np.abs(x), 1 - smooth(np.abs(y), 0.23, 0.30)
    slim = 0.026 * smooth(far, 0.05, 0.21) * smooth(z, 0.42, 0.56) * (1 - smooth(far, 0.36, 0.44))
    drop = 0.048 * smooth(far, 0.11, 0.25) * smooth(z, 0.50, 0.70) * (1 - smooth(far, 0.37, 0.45))
    return np.stack([x - np.sign(x) * slim * near, y, z - drop * near], -1)


def unsettled(p):
    """The point that settles at p."""
    p = np.asarray(p, dtype=float)
    q = p.copy()
    for _ in range(60):
        q += (p - settled(q)) * 0.6
    return q


def shirtsleeve(name, sign, path, profile, light, bones=None, mats=(), rows=None, folds=0.003, turns=96, printed=None, steps=130, closed=True, dome=0.8, worn=False):
    """A tube along the arm from a round cap on the shoulder joint. profile: (distance along the
    path, radius) points; distances may run backwards to turn the cuff inside. closed=False is an open cuff;
    dome is how far the cap bulges into the body, in radii. worn: path and profile are what the game will show."""
    path = even(curve(path, 80), 0.002) * vec(sign, 1, 1)
    along = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))])
    ahead = unit(np.gradient(path, axis=0))
    s0, r0 = profile[0]
    cap = [(s0 - r0 * math.cos(a) * dome, r0 * math.sin(a)) for a in np.linspace(0.012, math.pi / 2, 14)[:-1]] if closed else profile[:1]
    line = even(np.concatenate([cap, profile]), 1e-4)
    line = line[np.linspace(0, len(line) - 1, steps).round().astype(int)]
    angles = np.linspace(0, 2 * math.pi, turns, endpoint=False)
    s = np.clip(line[:, 0], 0, along[-1])
    centers = np.stack([np.interp(s, along, path[:, k]) for k in range(3)], 1)
    t = unit(np.stack([np.interp(s, along, ahead[:, k]) for k in range(3)], 1))
    centers = centers + t * (line[:, 0] - s)[:, None]
    front = np.array([0.0, -1.0, 0.0])
    up = unit(np.cross(front, t)) * sign * -1
    # Columns must run counter-clockwise about the tube for outward normals once mirrored.
    ring = np.cos(angles)[None, :, None] * up[:, None] + np.sin(angles)[None, :, None] * front * -sign
    radius = line[:, 1][:, None] * np.ones(turns)
    body = smooth(line[:, 0], s0, s0 + 0.04)[:, None]
    here = centers[:, None] + ring * radius[..., None]
    radius = radius + folds * body * (np.sin(line[:, :1] * 115 + 2.6 * noise((here * 9).astype(np.float32)) + 1.1 * np.sin(angles + 0.5)) * 0.7 + noise((here * 15).astype(np.float32)))
    grid = centers[:, None] + ring * radius[..., None]
    if worn:
        grid = unsettled(grid)
    pattern = None
    if printed:
        wrap = np.append(angles, 2 * math.pi)
        length_along = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(line, axis=0), axis=1))])
        pattern = np.stack(np.broadcast_arrays((wrap[None] - math.pi / 2) * printed, length_along[:, None]), -1)
    if rows is not None:
        rows = np.array([rows(i / (steps - 1), line[i]) for i in range(steps)])
    side = "L" if sign > 0 else "R"
    return cloth(name + side, grid, light, bones or [f"arm{side}", f"fore{side}"], mats, True, rows=rows, pattern=pattern)


def flat(name, tint, rough=0.6, detail=None, **settings):
    """Colour in the map and a white tint, so parts of different colours can share one light mesh."""
    color = srgb(tint)

    def paint(n):
        shade = (detail or mottled(0.88, 14))(n)
        return n("ShaderNodeMix", {6: shade, 7: (*color, 1), 0: 1.0}, data_type="RGBA", blend_type="MULTIPLY").outputs[2]
    return material(name, "#ffffff", paint, rough=rough, **settings)


def group(name, objects, low, mat, bones):
    """Many small parts baked onto one light mesh."""
    low.data.materials.clear()
    low.data.materials.append(mat)
    return join(name, objects) if len(objects) > 1 else objects[0], (low,), bones


def bead(name, places, axes, size, mat, power=2.6):
    """The same rounded block at many places. axes: (count, 3, 3) rows along, across, up."""
    a, b = np.meshgrid(np.linspace(0, 2 * math.pi, 12, endpoint=False), np.linspace(-math.pi / 2, math.pi / 2, 7))
    lump = lambda v: np.sign(v) * np.abs(v) ** (2 / power)
    unit_block = np.stack([lump(np.cos(b)) * lump(np.cos(a)), lump(np.cos(b)) * lump(np.sin(a)), lump(np.sin(b))], -1).reshape(-1, 3)
    axes = np.array(axes, dtype=float)
    axes[np.linalg.det(axes) < 0, 1] *= -1
    verts = np.asarray(places)[:, None] + np.einsum("vk,nkd->nvd", unit_block * vec(*size), axes)
    count = len(unit_block)
    faces = np.concatenate([quads(7, 12, True, i * count) for i in range(len(verts))])
    return weave_mesh(name, verts.reshape(-1, 3), faces, [mat])


def zipper(name, path, normals, bones, step=0.0145, light=0.028, closed=False, size=1.0, tape="#a89a45", teeth="#fbefd6"):
    """Chunky teeth on a dark tape. The path is the edge of the cloth."""
    path = even(relax(path, 4, closed), step / 4, closed)
    up = np.asarray(normals(path), dtype=float)
    ahead = unit(slope(path, 0, closed))
    up = unit(up - ahead * np.sum(up * ahead, 1, keepdims=True))
    across = np.cross(ahead, up)
    band = sweep(name + "-tape", path, 0.0072 * size, flat("cloth:tape" + tape[1:], tape), sides=8, closed=closed, flat=0.62, normals=up)
    blocks = bead(name, path[2::4] + up[2::4] * 0.0012, np.stack([ahead, across, up], 1)[2::4], (0.0049 * size, 0.0098 * size, 0.0068 * size), flat("cloth:teeth" + teeth[1:], teeth, 0.42, mottled(0.95, 30)))
    every = max(1, int(round(light / (step / 4))))
    index = np.arange(0, len(path), every) if closed else np.unique(np.append(np.arange(0, len(path), every), len(path) - 1))
    low = sweep(name + ".low", path[index], 0.0098 * size, sides=6, closed=closed, flat=0.72, normals=up[index])
    return group(name, [band, blocks], low, flat("cloth:zip", "#fbefd6"), bones)


def emblem(name, kind, place, shape, count, bones, outline=None, parts=None, light=30):
    """A citrus slice patch: one light mesh for rind and pith, one for the recolourable juice."""
    rind, pith = outline or (slice_outline(kind), slice_outline(kind, 0.09))
    fruit = parts or wedges(kind, count)
    orange, cream = flat("cloth:rind", "#f58f0c", 0.45), flat("cloth:pith", "#fff1cf", 0.5, mottled(0.95, 12))
    juice = material("gloss:decal", "#ffa012", pulp, rough=0.22, coat=0.6, bump=lambda n: (n("ShaderNodeTexNoise", {"Vector": coords(n), "Scale": 40.0, "Detail": 2.0}).outputs[0], 0.004))
    base = [lay(name + "-rind", rind, place, shape, orange, 0.0065, 0.0), lay(name + "-pith", pith, place, shape, cream, 0.0084, 0.0004)]
    thin = lay(name + ".low", even(rind, 2 * math.pi / light, True), place, shape, orange, 0.0078, 0.0004, 3)
    pieces = [group(name, base, thin, flat("cloth:patch", "#fff1cf"), bones)]
    highs = [lay(f"{name}-{i}", w, place, shape, juice, 0.0096, 0.0045, 6) for i, w in enumerate(fruit)]
    lows = [lay(f"{name}-{i}.low", w[::max(1, len(w) // 14)], place, shape, juice, 0.0096, 0.0045, 2) for i, w in enumerate(fruit)]
    pieces.append((join(name + "-juice", highs), (join(name + "-juice.low", lows),), bones))
    return pieces


def pie(spread, count):
    """A slice cut to a point: outline and segments for emblem(), tip down, centred on its middle."""
    half = math.radians(spread / 2)
    ray = lambda way, inset: lambda p: way * p[..., 0] * math.cos(half) - p[..., 1] * math.sin(half) + inset
    disc = lambda inset: lambda p: np.hypot(p[..., 0], p[..., 1]) - 1 + inset
    whole = lambda inset, k: contour(both(disc(inset), ray(1, inset), ray(-1, inset), k=k), 110)
    parts = []
    for i in range(count):
        a, b = (half * (2 * (i + j) / count - 1) for j in (0, 1))
        left = lambda p, a=a: -(p[..., 0] * math.cos(a) - p[..., 1] * math.sin(a)) + 0.030
        right = lambda p, b=b: p[..., 0] * math.cos(b) - p[..., 1] * math.sin(b) + 0.030
        parts.append(contour(both(disc(0.17), ray(1, 0.13), ray(-1, 0.13), left, right, k=0.10), 56))
    down = np.array([0, 0.58])
    return {"outline": (whole(0.0, 0.16) - down, whole(0.065, 0.14) - down), "parts": [p - down for p in parts]}


def aim(yaw, height, wide, tall, tilt=0.0, away=0.7):
    """Lay an outline on a garment, seen from a compass direction around him."""
    turn, spin = rotation(z=yaw), rotation(y=tilt)

    def place(points):
        flat_points = np.stack([points[:, 0] * wide, np.zeros(len(points)), points[:, 1] * tall], 1) @ spin.T
        flat_points = flat_points + vec(0, -away, height)
        return flat_points @ turn.T, turn @ np.array([0, 1.0, 0])
    return place


def nearest(points, values):
    """Look up a value recorded along a path from the closest recorded point."""
    points = np.asarray(points, dtype=float)
    return lambda path: values[np.argmin(np.linalg.norm(np.asarray(path)[:, None] - points[None], axis=2), 1)]


def turnover(name, fold, progress, shape, width, height, light, bones, mats, thick=0.010, rows=36, lift=None, smoothing=30, back=0.009, **more):
    """Cloth folded back along a line and draped over a shape: lapels and collars. fold runs up his
    left front, round the neck and down the right; width and height are functions of progress.
    Returns the piece, its free edge and the edge's normals."""
    packed = even(relax(np.concatenate([fold, np.asarray(progress)[:, None]], 1), 8), 0.0045)
    fold, progress = relax(packed[:, :3], 6), packed[:, 3]
    up = gradient(shape, fold)
    ahead = unit(np.gradient(fold, axis=0))
    out = unit(np.cross(ahead, up))
    out = unit(np.stack([relax(out[:, k:k + 1], smoothing)[:, 0] for k in range(3)], 1))
    across = np.linspace(0, 1, rows)[:, None]
    wide = width(progress)
    points = (fold[None] + out[None] * (wide * across)[..., None] + up[None] * 0.035).astype(np.float32)
    flat_points, high = points.reshape(-1, 3), np.broadcast_to(height(across, progress, wide), points.shape[:2]).reshape(-1).astype(np.float32)
    for _ in range(26):
        flat_points = flat_points - gradient(shape, flat_points) * (shape(flat_points) - high)[:, None] * 0.6
    sheet = flat_points.reshape(points.shape).astype(float)
    if more.get("hang"):
        # Walk down the garment a row at a time, so a long piece hangs by its true length.
        row, step = snap(shape, fold.astype(np.float32), 6), out.astype(np.float32)
        laid = [row]
        for _ in range(rows - 1):
            ahead_row = snap(shape, row + step * (wide / (rows - 1))[:, None].astype(np.float32), 4)
            step = unit(ahead_row - row)
            row = ahead_row
            laid.append(row)
        base = np.stack(laid)
        sheet = (base + gradient(shape, base) * height(across, progress, wide)[..., None]).astype(float)
    if lift:
        sheet += lift(across, progress)
    sheet = np.concatenate([fold[None] - out[None] * 0.001 - up[None] * back, sheet])
    for _ in range(2):
        sheet[1:-1] = (sheet[:-2] + 2 * sheet[1:-1] + sheet[2:]) / 4
        sheet[:, 1:-1] = (sheet[:, :-2] + 2 * sheet[:, 1:-1] + sheet[:, 2:]) / 4
    pattern = None
    if more.get("printed"):
        along = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(fold, axis=0), axis=1))])
        pattern = np.stack(np.broadcast_arrays(along[None], np.linspace(0, 1, len(sheet))[:, None] * wide), -1)[::-1]
    piece = cloth(name, sheet[::-1], light, bones, mats, False, thick, pattern=pattern)
    return piece, sheet[-1], facing(sheet[::-1])[0]


def strap(name, path, half, thick, shape, light, bones, mat, closed=False, height=0.0, edge=3.4, belly=0.0):
    """A belt with rounded edges laid along a path on a shape. half is its half width, or that as a function of 0..1 along it."""
    path = snap(shape, even(relax(path, 6, closed), 0.006, closed), 14).astype(float)
    path = relax(path, 4, closed)
    up = gradient(shape, path)
    ahead = unit(slope(path, 0, closed))
    across = unit(np.cross(ahead, up))
    half = half(np.linspace(0, 1, len(path))) if callable(half) else np.full(len(path), half)

    def laid(side, rise):
        base = path[:, None] + across[:, None] * (side[None] * half[:, None])[..., None]
        flat_base = snap(shape, base.reshape(-1, 3), 8)
        normal = gradient(shape, flat_base).reshape(base.shape)
        grid = flat_base.reshape(base.shape) + normal * (height + thick * (0.5 + 0.5 * rise) + belly * np.maximum(rise, 0) * (1 - side ** 2))[None, :, None]
        if closed:
            grid = np.concatenate([grid, grid[:1]])
        return grid, len(side)
    ring = -np.linspace(0, 2 * math.pi, 28, endpoint=False)
    lump = lambda v: np.sign(v) * np.abs(v) ** (2 / edge)
    # The light belt is a bevelled slab: upright edges would unwrap to slivers thinner than a texel.
    high, spare = belt_mesh(name, *laid(lump(np.cos(ring)), lump(np.sin(ring))), light, bones, mat)
    extra, low = belt_mesh(name, *laid(np.array([1.0, -1.0, -0.74, 0.74]), np.array([-1.0, -1.0, 1.0, 1.0])), light, bones, mat)
    for obj in (spare, extra):
        bpy.data.objects.remove(obj)
    return (high, (low,), bones), path, up, across


def belt_mesh(name, grid, cols, light, bones, mat):
    high, (low,), _ = cloth(name, grid, (keep(len(grid), light), cols), bones, [mat])
    return high, low


def stand_in(name, field, bounds, cell, faces, mat):
    """A light mesh sculpted from a calmer field than its detailed twin, so it unwraps in few pieces."""
    low = sculpt(name + ".low", field, bounds, cell, mat)
    modify(low, "DECIMATE", ratio=min(1, faces / len(low.data.polygons)))
    low.data.shade_smooth()
    return (low,)


def placed(name, field, bounds, cell, mat, at, axes):
    """Sculpt in a local frame (x along, y across, z out of the surface) and set it down."""
    obj = sculpt(name, field, bounds, cell, mat)
    axes = np.asarray(axes, dtype=float)
    if np.linalg.det(axes) < 0:
        axes = axes * np.array([[1.0], [-1.0], [1.0]])
    count = len(obj.data.vertices)
    p = np.empty(count * 3, dtype=np.float32)
    obj.data.vertices.foreach_get("co", p)
    obj.data.vertices.foreach_set("co", (p.reshape(-1, 3) @ axes + np.asarray(at)).astype(np.float32).ravel())
    obj.data.update()
    return obj


def frame_at(shape, yaw, height, away=0.7, tilt=0.0):
    """The point, right, up and outward directions on a shape as seen from a compass direction."""
    turn = rotation(z=yaw)
    hit, normal = surface(shape, [turn @ np.array([0, -away, height])], turn @ np.array([0, 1.0, 0]))
    out = normal[0].astype(float)
    right = unit(np.cross(np.array([0, 0, 1.0]), out))
    up = np.cross(out, right)
    c, s = math.cos(math.radians(tilt)), math.sin(math.radians(tilt))
    return hit[0].astype(float), np.stack([right * c + up * s, up * c - right * s, out])


def buckle(name, at, axes, half, bar, bones, mat, faces=420, prong=True):
    """A rounded rectangular frame with a prong, half = (x, y)."""
    ring = lambda p: np.maximum(rounded(half, bar * 1.2)(p), -rounded((half[0] - bar, half[1] - bar), bar * 0.6)(p))
    field = lambda p: smin(both(ring, lambda q: np.abs(q[..., 2] - 0.005) - bar * 0.48, k=0.006)(p),
                           cone((-half[0] + bar * 0.6, 0, 0.009), (half[0] - bar * 0.6, 0, 0.012), 0.0046, 0.0036)(p) if prong else 9.0, 0.002)
    size = (half[0] + 0.01, half[1] + 0.01, 0.022)
    return placed(name, field, (tuple(-v for v in size), size), 0.0018, mat, at, axes), faces, bones


def rounded(half, corner):
    def field(p):
        a, b = np.abs(p[..., 0]) - half[0] + corner, np.abs(p[..., 1]) - half[1] + corner
        return np.hypot(np.maximum(a, 0), np.maximum(b, 0)) + np.minimum(np.maximum(a, b), 0) - corner
    return field


def discs(name, spots, radius, depth, high, low, bones, holes=4, dish=0.35):
    """Buttons: turned discs with a dished face. spots: (point, axes) pairs."""
    profile = [(0.0, depth * (1 - dish)), (0.62, depth * (1 - dish)), (0.72, depth), (0.90, depth), (1.0, depth * 0.55), (1.0, -0.002)]
    rings, turns = len(profile), 28
    a = np.linspace(0, 2 * math.pi, turns, endpoint=False)
    disc = np.stack([np.stack([r * radius * np.cos(a), r * radius * np.sin(a), np.full(turns, h)], -1) for r, h in profile])
    cover = [np.stack([r * radius * np.cos(a[::4]), r * radius * np.sin(a[::4]), np.full(7, h)], -1) for r, h in ((0.001, depth), (0.92, depth), (1.0, -0.002))]
    verts, faces, thin, thin_faces, dots, dot_axes = [], [], [], [], [], []
    for i, (at, axes) in enumerate(spots):
        axes = np.asarray(axes, dtype=float)
        verts.append(disc.reshape(-1, 3) @ axes + at)
        faces.append(quads(rings, turns, True, i * rings * turns, True))
        thin.append(np.concatenate(cover) @ axes + at)
        thin_faces.append(quads(3, 7, True, i * 21, True))
        for k in range(holes):
            b = 2 * math.pi * (k + 0.5) / holes
            dots.append(at + axes.T @ np.array([math.cos(b) * radius * 0.26, math.sin(b) * radius * 0.26, depth * (1 - dish)]))
            dot_axes.append(axes)
    parts = [weave_mesh(name, np.concatenate(verts), np.concatenate(faces), [high])]
    if holes:
        parts.append(bead(name + "-holes", dots, np.array(dot_axes), (radius * 0.12, radius * 0.12, 0.0006), flat("gloss:hole", "#1c120c", 0.6)))
    return group(name, parts, weave_mesh(name + ".low", np.concatenate(thin), np.concatenate(thin_faces), [low]), low, bones)


def pad(name, shape, yaw, height, outline, thick, mat, faces, bones, tilt=0.0, size=0.08, cell=0.0026, soft=0.007, sink=0.004, relief=None):
    """A puffed patch on a garment: outline(q) is a 2D field in the frame seen from yaw."""
    at, axes = frame_at(shape, yaw, height, tilt=tilt)
    turn = axes.astype(np.float32)

    def field(p):
        q = (p - at.astype(np.float32)) @ turn.T
        rise = shape(p)
        top = thick(q) if callable(thick) else thick
        d = both(outline, lambda _: rise - top, lambda _: -rise - sink, k=soft)(q)
        return d - relief(q) if relief else d
    size = np.broadcast_to(size, (3,))
    return sculpt(name, field, (tuple(at - size), tuple(at + size)), cell, mat), faces, bones


def outline_on(shape, yaw, height, outline, tilt=0.0, reach=0.09, count=60):
    """The rim of a pad, as points on the garment."""
    at, axes = frame_at(shape, yaw, height, tilt=tilt)
    ring = contour(lambda p: outline(np.concatenate([p * reach, np.zeros(p.shape[:-1] + (1,))], -1)), count) * reach
    return snap(shape, at + ring[:, :1] * axes[0] + ring[:, 1:] * axes[1], 12).astype(float)


def stitches(name, path, shape, mat, step=0.011, length=0.0036, lift=0.0012, closed=False, thick=0.0013):
    """Raised thread dashes along a path; join them into the piece they decorate."""
    path = snap(shape, even(path, step, closed), 10)
    up = gradient(shape, path)
    ahead = unit(slope(path.astype(float), 0, closed))
    return bead(name, path + up * lift, np.stack([ahead, unit(np.cross(ahead, up)), up], 1), (length, thick, thick * 0.8), mat, 2.2)


def adorn(piece, *parts):
    """Bake extra high-detail parts onto a piece that already has its light mesh."""
    high, low, bones = piece
    return join(high.name, [high, *parts]), low, bones


def print_on(obj, place, wrap):
    """Print coordinates for a sculpted mesh; place(points) gives them, wrapping sideways."""
    mesh = obj.data
    p = np.empty(len(mesh.vertices) * 3, dtype=np.float32)
    mesh.vertices.foreach_get("co", p)
    where = place(p.reshape(-1, 3))
    index = np.empty(len(mesh.loops), dtype=np.int32)
    mesh.loops.foreach_get("vertex_index", index)
    uv = where[index].reshape(-1, 3, 2)
    uv[..., 0] -= np.round((uv[..., 0] - uv[:, :1, 0]) / wrap) * wrap
    mesh.uv_layers.new(name="print").data.foreach_set("uv", uv.astype(np.float32).ravel())
    return obj


def plain(obj, faces):
    """The light twin of a sculpted mesh that carries a print."""
    low = reduce(obj, faces)
    low.data.uv_layers.remove(low.data.uv_layers["print"])
    return (low,)


# --- prints --------------------------------------------------------------------------------------

def picture(name, pixels):
    """An image from rows of 0..1 sRGB colour, first row at the bottom."""
    size = pixels.shape
    image = bpy.data.images.new(name, size[1], size[0], alpha=False)
    image.pixels.foreach_set(np.concatenate([pixels, np.ones(size[:2] + (1,))], -1).astype(np.float32).ravel())
    image.update()
    image.pack()
    return image


def hexes(value):
    return np.array([int(value.lstrip("#")[i:i + 2], 16) / 255 for i in (0, 2, 4)])


def printed(name, image, period, rough=0.7, bump=None, wear=0.90):
    """Cloth with a repeating picture; print coordinates are metres, one repeat is a period wide."""
    wide, tall = (period, period) if np.isscalar(period) else period

    def paint(n):
        where = n("ShaderNodeVectorMath", {0: n("ShaderNodeUVMap", uv_map="print").outputs[0], 1: (1 / wide, 1 / tall, 1)}, operation="MULTIPLY").outputs[0]
        color = n("ShaderNodeTexImage", {"Vector": where}, image=image).outputs[0]
        return n("ShaderNodeMix", {6: color, 7: mottled(wear, 7)(n), 0: 1.0}, data_type="RGBA", blend_type="MULTIPLY").outputs[2]
    return material(name, "#ffffff", paint, rough=rough, bump=bump or weave())


# --- citrus-peel jacket --------------------------------------------------------------------------

ARM = [(0.150, 0, 0.742), (0.235, 0, 0.703), (0.335, 0, 0.602), (0.400, -0.004, 0.520)]
COAT_ARM = ARM + [(0.426, -0.013, 0.472)]

COAT = Trunk((0.44, 0.52, 0.60, 0.68, 0.74, 0.775, 0.800, 0.822),
             (0.300, 0.306, 0.299, 0.282, 0.254, 0.224, 0.190, 0.158),
             (0.272, 0.279, 0.268, 0.248, 0.219, 0.193, 0.168, 0.142),
             (0.012, 0.010, 0.006, 0.004, 0.002, 0.002, 0.002, 0.002),
             lambda angle, z: 0.009 * np.sin(angle * 7 + 0.6) * smooth(z, 0.66, 0.46) + 0.003 * rumple(angle, z))


def sheath(path, radius):
    """Both sleeves as a field, for draping things over the shoulders."""
    line = even(curve(path, 40), 0.02)
    return mirror(tube([tuple(p) for p in line], radius, k=0.02))


def open_front(trunk, half, hem, top, rows=90, cols=230):
    """Angles and heights for a coat body from his left front edge round the back to the right one."""
    u, v = np.linspace(0, 1, cols)[None], np.linspace(0, 1, rows)[:, None]
    near = np.minimum(u, 1 - u)
    low, high = hem(near), top(near)
    z = low + (high - low) * v
    start = np.arcsin(np.clip(half(z) / trunk.sizes(z)[0], 0, 0.95))
    return start + u * (2 * math.pi - 2 * start), z


def edges(body):
    """The open edge of a coat body, and progress along it: 0 hem, 1 top of the front, 1.5 nape."""
    fold = np.concatenate([body[:, 0], body[-1, 1:-1], body[::-1, -1]])
    rise = np.linspace(0, 1, len(body))
    turn = 1 + np.minimum(np.linspace(0, 1, body.shape[1]), np.linspace(1, 0, body.shape[1]))[1:-1]
    return fold, np.concatenate([rise, turn, rise[::-1]])


def peel_jacket():
    """Orange outside, soft lime pith inside: turned back along the front, open at the collar, rolled at the wrist."""
    rind = material("cloth:jacket", "#f6901f", deke.peel_color, rough=0.52, bump=pebbles(30, 0.0095, 0.0006))
    lining = material("cloth:lining", "#babd55", mottled(0.82, 6), rough=0.7, bump=weave(260, 0.0008))
    steel = material("metal:zip", "#e2d2b0", rough=0.32, metal=0.7)
    half = lambda z: np.interp(z, (0.44, 0.50, 0.60, 0.70, 0.765, 0.79, 0.812), (0.122, 0.116, 0.112, 0.114, 0.120, 0.128, 0.142))
    body = COAT.at(*open_front(COAT, half, lambda e: 0.462 - 0.010 * smooth(e, 0, 0.2) + 0.020 * np.exp(-(e / 0.012) ** 2),
                               lambda e: 0.812 - 0.018 * np.exp(-(e / 0.022) ** 2)))
    pieces = [cloth("coat", body, (11, 44), FLAPS, [rind, lining], False, 0.013, trim=1)]

    shape = union(COAT.field, sheath(COAT_ARM, 0.122), k=0.05)
    point = lambda g: np.exp(-((g - 1.02) / np.where(g < 1.02, 0.045, 0.09)) ** 2)
    width = lambda g: np.interp(g, (0, 0.22, 0.42, 0.60, 0.76, 0.90, 0.98, 1.03, 1.08, 1.15, 1.25, 1.5), (0.036, 0.040, 0.052, 0.072, 0.097, 0.127, 0.154, 0.170, 0.150, 0.110, 0.088, 0.084))
    height = lambda a, g, w: 0.004 + 0.012 * smooth(a, 0, 0.18) + w * 0.035 * np.sin(math.pi * a ** 0.8) + point(g) * 0.026 * a ** 1.6 + smooth(g, 1.08, 1.25) * 0.030 * np.sin(math.pi * np.clip(a * 0.86, 0, 1))
    rise = lambda a, g: (point(g) * a ** 1.5)[..., None] * np.array([0, -0.006, 0.066])
    collar, edge, normals = turnover("collar", *edges(body), shape, width, height, (7, 78), FLAPS, [lining, rind], 0.011, lift=rise, smoothing=800)
    pieces.append(collar)
    pieces.append(zipper("zip", edge, nearest(edge, normals), FLAPS, 0.0115, size=0.60, tape="#98a24a"))
    pieces.append(strap("hem", body[3, ::3], 0.0170, 0.0110, COAT.field, 40, FLAPS, lining)[0])

    for sign in (1, -1):
        profile = [(0.025, 0.120), (0.09, 0.125), (0.16, 0.125), (0.215, 0.119), (0.262, 0.104), (0.280, 0.090), (0.286, 0.099), (0.294, 0.106), (0.312, 0.108), (0.330, 0.106), (0.339, 0.099), (0.341, 0.091), (0.336, 0.086), (0.322, 0.084), (0.27, 0.083)]
        lines = [0, 8, 18, 34, 52, 68, 80, 86, 90, 94, 99, 103, 107, 112, 129]
        pieces.append(shirtsleeve("sleeve", sign, settled(COAT_ARM), profile, (lines, 20), mats=[rind, lining], rows=lambda t, at: int(at[0] > 0.3385 or (t > 0.8 and at[1] < 0.1)), folds=0.0036, dome=0.3, worn=True))

    corner = edge[0] + np.array([0.002, -0.010, -0.006])
    tab = union(box((0, 0, 0), (0.0080, 0.0045, 0.011), 0.0035), cut(box((0, -0.002, -0.029), (0.0100, 0.0032, 0.018), 0.003), box((0, -0.002, -0.033), (0.0050, 0.02, 0.0085), 0.0025), k=0.002), k=0.004)
    pieces.append((sculpt("pull", lambda p: tab(p - vec(*corner)), (tuple(corner - vec(0.02, 0.015, 0.055)), tuple(corner + vec(0.02, 0.015, 0.02))), 0.0016, steel), 200, ["coatL"]))

    pieces += emblem("badge", "round", aim(180, 0.625, 0.118, 0.118), COAT.field, 8, ["chest", "coatB"])
    for sign, bone in ((1, "coatL"), (-1, "coatR")):
        bones = ["chest", bone]
        pieces.append(pad(f"pocket{sign}", COAT.field, sign * 48, 0.548, lambda q: rounded((0.052, 0.050), 0.014)(q), 0.015, rind, 220, bones, soft=0.010))
        pieces.append(pad(f"flap{sign}", COAT.field, sign * 48, 0.590, lambda q: rounded((0.057, 0.021), 0.010)(q), 0.024, rind, 200, bones, soft=0.010))
    pieces += emblem("patch", "", aim(48, 0.537, 0.066, 0.056), lambda p: COAT.field(p) - 0.013, 3, ["chest", "coatL"], light=20, **pie(86, 3))
    return pieces


# --- shirts --------------------------------------------------------------------------------------

SLEEVE = [(0.150, 0, 0.760), (0.228, 0, 0.710), (0.335, 0, 0.602), (0.405, -0.004, 0.512)]
# Rows of a sleeve's fine mesh to keep when it ends in a roll: few down the arm, close together round the cuff.
ROLLED = (0, 7, 16, 32, 50, 66, 78, 83, 86, 90, 97, 103, 108, 112, 117, 129)

SHIRT = Trunk((0.44, 0.50, 0.56, 0.64, 0.70, 0.74, 0.77, 0.80, 0.822),
              (0.238, 0.242, 0.247, 0.238, 0.224, 0.214, 0.202, 0.174, 0.142),
              (0.202, 0.206, 0.208, 0.199, 0.187, 0.175, 0.161, 0.142, 0.118),
              (0.0,) * 9,
              lambda angle, z: 0.0035 * rumple(angle, z, 5.0) + 0.003 * np.sin(angle * 6 + z * 20) * smooth(z, 0.60, 0.46))


# The rash guard's outside, for everything worn over it.
UNDER = union(deke.torso_field(0.0145), mirror(tube([(0.10, 0, 0.735), (0.235, 0, 0.700), (0.350, 0, 0.590)], [0.1135, 0.1105, 0.1025], k=0.03)), k=0.055)


def yoke(mat, lift, bones=("chest",), wide=0.215, low=0.770):
    """Shoulders of a coat, fitted over the shirt beneath where a stack of ellipses cannot reach."""
    solid = grow(UNDER, lift)
    hole = lambda p: np.hypot(p[..., 0] / 1.12, p[..., 1]) - 0.105
    piece = both(solid, lambda p: -UNDER(p) - 0.002 + lift * 0.4, plane((0, 0, low), (0, 0, -1)), lambda p: np.abs(p[..., 0]) - wide, lambda p: -hole(p), lambda p: np.minimum(0.135 - np.abs(p[..., 0]), -p[..., 1]), k=0.006)
    return sculpt("yoke", piece, ((-0.25, -0.22, low - 0.01), (0.25, 0.22, 0.90)), 0.0042, mat), 700, list(bones)


def shirt_body(name, trunk, mats, light=(15, 48), hem=0.452, neck=lambda a: 0.815, placket=0.0, bones=TRUNK, repeat=0.0, rows=110, cols=240, bottom=None):
    """A closed shirt: hem and neck turn inside. neck gives its height by angle; placket is the half
    width of a raised button strip; repeat is the circumference its print is measured on."""
    angle = np.linspace(0, 2 * math.pi, cols, endpoint=False)[None]
    away = np.minimum(angle, 2 * math.pi - angle)
    steps = even([(0.0, -0.013), (0.0, -0.013), (0.02, -0.013), (0.045, -0.013), (0.052, -0.006), (0.045, 0.0), (0.045, 0.0)], 0.001)
    top = neck(away)
    low = np.full_like(top, hem) if bottom is None else bottom(away)
    v = np.linspace(0, 1, rows)[:, None]
    z = [low + 0.05 - 0.05 * t for t in np.linspace(0, 1, 6)[:, None]] + [low - 0.003] + [low + (top - low) * v] + [top + 0.003] + [top - 0.03 * t for t in np.linspace(0, 1, 5)[:, None]]
    inset = [np.full((6, 1), -0.012), np.full((1, 1), -0.006), np.zeros((rows, 1)), np.full((1, 1), -0.006), np.full((5, 1), -0.012)]
    z = np.concatenate([np.atleast_2d(q) for q in z])
    extra = np.concatenate(inset) * np.ones_like(z)
    if placket:
        across = trunk.sizes(z)[0] * np.sin(np.minimum(away, math.pi / 2))
        extra = extra + 0.0042 * smooth(np.abs(across), placket + 0.0022, placket - 0.0008) * (extra > -0.001)
    grid = trunk.at(angle, z, extra)
    pattern = None
    if repeat:
        wrap = np.linspace(0, 1, cols + 1)[None] * repeat
        pattern = np.stack(np.broadcast_arrays(wrap, np.concatenate([z, z[:, :1]], 1)), -1)
    first = 7
    chosen = np.concatenate([[0, first - 2, first], first + keep(rows, light[0])[1:-1], [first + rows - 1, len(z) - 3, len(z) - 1]])
    return cloth(name, grid, (chosen, light[1]), bones, mats, pattern=pattern)


def throat(trunk, low, spread=0.55, extra=-0.010, bones=("chest",)):
    """Peel showing in an open neckline."""
    angle, z = np.linspace(-spread, spread, 40)[None], np.linspace(low, 0.835, 30)[:, None]
    return cloth("throat", trunk.at(angle, z, extra), (5, 7), list(bones), [deke.peel()], False, 0.006)


def neckline(trunk, points, extra=0.002, count=200):
    """A line on a trunk given by (angle, height) from his left front round to the nape, mirrored."""
    line = curve(points, count // 2)
    angle = np.concatenate([line[:, 0], 2 * math.pi - line[::-1, 0]])
    z = np.concatenate([line[:, 1], line[::-1, 1]])
    progress = np.concatenate([np.linspace(0, 1, len(line)), np.linspace(1, 0, len(line))])
    return trunk.at(angle, z, extra), progress


def buttons(trunk, heights, radius, high, low, bones=TRUNK, extra=0.0045, x=0.0):
    spots = []
    for z in heights:
        hit, axes = frame_at(lambda p: trunk.field(p) - extra, 0, z)
        if x:
            hit, axes = frame_at(lambda p: trunk.field(p) - extra, math.degrees(math.asin(x / trunk.sizes(z)[0])), z)
        spots.append((hit, axes))
    return discs("buttons", spots, radius, 0.0055, high, low, list(bones))


def tartan(size=256):
    """Rust red under broad dark bands with a pale over-check."""
    t = (np.arange(size) + 0.5) / size
    band = lambda c, w, s=0.012: np.clip((w - np.abs((t - c + 0.5) % 1 - 0.5)) / s + 0.5, 0, 1)
    dark = np.clip(band(0.27, 0.15) * 0.85 + band(0.60, 0.030) * 0.55, 0, 1)
    pale = band(0.77, 0.012, 0.008)
    twill = 0.5 + 0.5 * np.sin((t[:, None] + t[None]) * 2 * math.pi * 32)
    base, deep, line = hexes("#c4473a"), hexes("#5e211d"), hexes("#eaa684")
    d = (dark[:, None] + dark[None]) / 2 + 0.22 * dark[:, None] * dark[None]
    color = base * (1 - d[..., None]) + deep * d[..., None]
    p = np.clip(pale[:, None] * (0.35 + 0.35 * twill) + pale[None] * (0.35 + 0.35 * (1 - twill)), 0, 1)[..., None]
    return picture("tartan", np.clip(color * (1 - p) + line * p, 0, 1))


def plaid_shirt():
    """Rolled sleeves, a real collar and a button strip."""
    period, around = 0.084, 17 * 0.084
    flannel = printed("cloth:plaid", tartan(), period, rough=0.82, bump=weave(300, 0.0009))
    horn, plain = flat("gloss:horn", "#3b2620", 0.35), flat("gloss:button", "#3b2620", 0.35)
    trunk = SHIRT
    pieces = [shirt_body("shirt", trunk, [flannel], neck=lambda a: 0.816 - 0.052 * np.clip(1 - a / 0.42, 0, 1) + 0.020 * smooth(a, 1.0, 2.2), placket=0.024, repeat=around)]
    pieces.append(throat(trunk, 0.735))
    shape = union(trunk.field, sheath(SLEEVE, 0.098), k=0.05)
    fold, progress = neckline(trunk, [(0.06, 0.766), (0.24, 0.788), (0.55, 0.812), (1.1, 0.826), (2.0, 0.832), (math.pi, 0.834)])
    width = lambda g: np.interp(g, (0, 0.04, 0.14, 0.3, 1), (0.088, 0.098, 0.088, 0.070, 0.062))
    height = lambda a, g, w: 0.005 + 0.013 * smooth(a, 0, 0.15) + 0.012 * np.sin(math.pi * a) + 0.007 * a
    collar, _, _ = turnover("collar", fold, progress, shape, width, height, (6, 34), ["chest"], [flannel], 0.008, printed=True)
    pieces.append(collar)
    for sign in (1, -1):
        cuff = [(0.010, 0.099), (0.07, 0.108), (0.15, 0.109), (0.205, 0.102), (0.226, 0.094), (0.230, 0.102), (0.237, 0.111), (0.256, 0.1145), (0.282, 0.113), (0.296, 0.107), (0.299, 0.098), (0.290, 0.091), (0.24, 0.088)]
        pieces.append(shirtsleeve("sleeve", sign, settled(SLEEVE), cuff, (ROLLED, 26), mats=[flannel], folds=0.0032, printed=8 * period / (2 * math.pi), worn=True))
    pieces.append(buttons(trunk, (0.735, 0.665, 0.595, 0.525), 0.0115, horn, plain))
    return pieces


def sailor(size=128):
    t = (np.arange(size) + 0.5) / size
    blue = np.clip((0.25 - np.abs(t - 0.5)) / 0.014 + 0.5, 0, 1)[:, None]
    tint = hexes("#2f63a6") * blue + hexes("#f4f0e8") * (1 - blue)
    return picture("sailor", np.repeat(tint[:, None], size, 1))


SASH = Trunk((0.42, 0.455, 0.475, 0.505, 0.535, 0.555, 0.58), (0.262, 0.270, 0.274, 0.272, 0.268, 0.260, 0.252), (0.222, 0.232, 0.236, 0.234, 0.228, 0.222, 0.214), (0.0,) * 7)


def sash_limit(bone, p):
    """The knot stays on the hip while the tails swing with the coat's left flap."""
    if bone != "coatL":
        return 1.0
    return 40 * smooth(p[:, 2], 0.50, 0.36) + 1e-4


def pirate_stripes():
    """Striped jersey, cross strap with a big brass buckle, and a knotted red sash."""
    period = 0.064
    jersey = printed("cloth:stripes", sailor(), period, rough=0.72, bump=weave(330, 0.0008))
    blue = flat("cloth:band", "#2f63a6", 0.72, bump=weave(330, 0.0008))
    leather = flat("cloth:leather", "#6d4426", 0.55, lambda n: mottled(0.62, 16)(n), bump=lambda n: (n("ShaderNodeTexNoise", {"Vector": coords(n), "Scale": 60.0, "Detail": 3.0}).outputs[0], 0.0012))
    thread = flat("cloth:thread", "#b98a55", 0.6)
    brass = material("metal:brass", "#f3b62c", mottled(0.85, 18), rough=0.26, metal=0.75)
    red = material("cloth:sash", "#bd2130", mottled(0.74, 9), rough=0.75, bump=weave(300, 0.0008))
    trunk = SHIRT
    pieces = [shirt_body("jersey", trunk, [jersey], hem=0.482, neck=lambda a: 0.812 - 0.010 * np.exp(-(a / 0.6) ** 2), repeat=1.0)]
    ring = trunk.at(np.linspace(0, 2 * math.pi, 160, endpoint=False), 0.813 - 0.010 * np.exp(-(np.minimum(np.linspace(0, 2 * math.pi, 160, endpoint=False), 2 * math.pi - np.linspace(0, 2 * math.pi, 160, endpoint=False)) / 0.6) ** 2), -0.003)
    pieces.append((sweep("neck", ring, 0.0105, blue, sides=10, closed=True), (sweep("neck.low", ring[::5], 0.0105, blue, sides=5, closed=True),), ["chest"]))
    for sign in (1, -1):
        cuff = [(0.0, 0.093), (0.08, 0.101), (0.165, 0.105), (0.196, 0.107), (0.204, 0.103), (0.200, 0.097), (0.14, 0.094)]
        pieces.append(shirtsleeve("sleeve", sign, SLEEVE, cuff, (13, 26), mats=[jersey], folds=0.0028, printed=0.1))

    shape = union(trunk.field, sheath(SLEEVE, 0.094), k=0.03)
    over = union(shape, both(grow(SASH.field, 0.002), plane((0, 0, 0.558), (0, 0, 1)), k=0.012), k=0.03)
    cross = curve([(-0.135, -0.075, 0.830), (-0.085, -0.170, 0.745), (0.010, -0.215, 0.650), (0.100, -0.215, 0.560), (0.160, -0.180, 0.478)], 60)
    belt, path, up, across = strap("strap", cross, lambda t: 0.032 * np.clip((1.012 - t) / 0.075, 0.06, 1) ** 0.6, 0.011, over, 22, ["chest"], leather, height=0.001)
    holes = bead("strap-holes", (path + up * 0.0122)[24:50:7], np.stack([unit(np.gradient(path, axis=0)), across, up], 1)[24:50:7], (0.0050, 0.0022, 0.0012), flat("cloth:hole", "#24140a"))
    sewn = [stitches(f"strap-thread{s}", (path + across * s * 0.0262)[:-14], lambda p: over(p) - 0.0102, thread, 0.0125, 0.0042) for s in (1, -1)]
    pieces.append(adorn(belt, holes, *sewn))
    behind = curve([(-0.135, -0.075, 0.830), (-0.128, 0.060, 0.835), (-0.060, 0.170, 0.740), (0.060, 0.215, 0.620), (0.180, 0.150, 0.500)], 60)
    rear, path_back, up_back, across_back = strap("strap-back", behind, 0.032, 0.011, shape, 18, ["chest"], leather, height=0.001)
    pieces.append(adorn(rear, *[stitches(f"back-thread{s}", path_back + across_back * s * 0.0262, lambda p: shape(p) - 0.0102, thread, 0.0125, 0.0042) for s in (1, -1)]))
    k = int(np.argmin(np.abs(path[:, 2] - 0.565)))
    top = unit(up[k - 8:k + 9].mean(0))
    top = unit(top - across[k] * (top @ across[k]))
    pieces.append(buckle("buckle", path[k] + top * 0.019, np.stack([np.cross(across[k], top), across[k], top]), (0.054, 0.056), 0.0165, ["chest"], brass, 560))

    # Gathered cloth round the waist: ridges that wander as they go.
    angle, v = np.linspace(0, 2 * math.pi, 260, endpoint=False)[None], np.linspace(0, 1, 70)[:, None]
    z = 0.464 + 0.092 * v + 0.012 * np.sin(angle + 0.4)
    pleat = 0.0075 * np.abs(np.sin((v * 3.1 + 0.22 * np.sin(angle * 2 + 1) + 0.10 * np.sin(angle * 5)) * math.pi)) ** 0.7
    puff = 0.012 * np.sin(math.pi * v) ** 0.5 - 0.010
    waist = SASH.at(angle, z, pleat + puff)
    pieces.append(cloth("sash", waist, (9, 36), TRUNK, [red], True, 0.006))
    knot_at = np.array([0.200, -0.172, 0.520])
    lumps = union(turned(ellipsoid(tuple(knot_at), (0.036, 0.034, 0.042)), knot_at, (0, 20, 35)), ellipsoid(tuple(knot_at + [0.030, 0.012, 0.020]), (0.030, 0.026, 0.026)), k=0.012)
    creased = lambda p: lumps(p) - 0.0045 * np.sin((p[..., 0] * 0.8 + p[..., 2] * 0.5) * 210 + 2.5 * noise(p * 22))
    pieces.append((sculpt("knot", creased, (tuple(knot_at - 0.07), tuple(knot_at + 0.08)), 0.0028, red), 420, TRUNK))
    for i, (bend, wide, twist) in enumerate((([(0.0, 0, 0.0), (0.012, -0.030, -0.080), (0.040, -0.040, -0.165), (0.052, -0.034, -0.262)], 0.052, 0.3),
                                            ([(0.01, 0, 0.0), (0.050, -0.010, -0.060), (0.098, -0.014, -0.120), (0.128, -0.010, -0.185)], 0.046, -0.5))):
        spine = curve([tuple(knot_at + np.array(b)) for b in bend], 70)
        t = np.linspace(0, 1, 70)[:, None]
        u = np.linspace(-1, 1, 44)[None]
        out = unit(np.array([0.55 + 0.25 * i, -0.80, 0.0]))
        side = unit(np.cross(unit(np.gradient(spine, axis=0)), out))
        half = wide * (0.30 + 0.70 * smooth(t, 0, 0.75))
        slant = 0.026 * u * smooth(t, 0.6, 1.0) * (1 if i else -1)
        gather = 0.010 * np.cos(u * 5.2 + twist * 4 + t * 1.5) * (0.35 + 0.65 * t)
        tail = spine[:, None] + side[:, None] * (u * half)[..., None] + out * gather[..., None] + np.array([0, 0, 1.0]) * slant[..., None]
        pieces.append(cloth(f"tail{i}", tail[::-1], (9, 9), ["hips", "coatL"], [red], False, 0.006))
    return pieces



# --- disco jacket --------------------------------------------------------------------------------

DISCO = Trunk((0.42, 0.52, 0.60, 0.68, 0.74, 0.775, 0.800, 0.822),
              (0.296, 0.282, 0.272, 0.262, 0.244, 0.218, 0.190, 0.158),
              (0.266, 0.254, 0.246, 0.232, 0.210, 0.190, 0.168, 0.142),
              (0.010, 0.006, 0.004, 0.002, 0.0, 0.0, 0.0, 0.0),
              lambda angle, z: 0.004 * np.sin(angle * 6 + 0.9) * smooth(z, 0.62, 0.44) + 0.003 * rumple(angle, z, 2.0))


def sequins(n):
    """Mosaic of small gold tiles, a few of them catching the light."""
    where = coords(n)
    cell = n("ShaderNodeTexVoronoi", {"Vector": where, "Scale": 62.0, "Randomness": 0.62}, distance="CHEBYCHEV")
    edge = n("ShaderNodeTexVoronoi", {"Vector": where, "Scale": 62.0, "Randomness": 0.62}, feature="DISTANCE_TO_EDGE").outputs["Distance"]
    pick = n("ShaderNodeSeparateColor", {0: cell.outputs["Color"]}).outputs[0]
    gold = n.ramp(pick, (0.0, (0.50, 0.23, 0.010)), (0.28, (0.74, 0.40, 0.018)), (0.60, (0.92, 0.57, 0.035)), (0.80, (1.0, 0.74, 0.10)), (0.95, (1.0, 0.90, 0.38)))
    gap = n.ramp(edge, (0.02, (0.46, 0.30, 0.14)), (0.09, (1.0, 1.0, 1.0)))
    return n("ShaderNodeMix", {6: gold, 7: gap, 0: 1.0}, data_type="RGBA", blend_type="MULTIPLY").outputs[2]


def tilted(n):
    """Every tile leans its own way, so the whole coat glitters."""
    where = coords(n)
    cell = n("ShaderNodeTexVoronoi", {"Vector": where, "Scale": 62.0, "Randomness": 0.62}, distance="CHEBYCHEV")
    scaled = n("ShaderNodeVectorMath", {0: where, 1: (62.0,) * 3}, operation="MULTIPLY").outputs[0]
    middle = n("ShaderNodeVectorMath", {0: cell.outputs["Position"], 1: (62.0,) * 3}, operation="MULTIPLY").outputs[0]
    away = n("ShaderNodeVectorMath", {0: where, 1: cell.outputs["Position"]}, operation="SUBTRACT").outputs[0]
    lean = n("ShaderNodeVectorMath", {0: cell.outputs["Color"], 1: (0.5,) * 3}, operation="SUBTRACT").outputs[0]
    slant = n("ShaderNodeVectorMath", {0: away, 1: lean}, operation="DOT_PRODUCT").outputs["Value"]
    edge = n("ShaderNodeTexVoronoi", {"Vector": where, "Scale": 62.0, "Randomness": 0.62}, feature="DISTANCE_TO_EDGE").outputs["Distance"]
    step = n("ShaderNodeMapRange", {"Value": edge, "From Min": 0.0, "From Max": 0.09, "To Min": 0.0, "To Max": 0.10}).outputs[0]
    return n.math("ADD", n.math("MULTIPLY", slant, 48.0), step), 0.016


def leaf_print(size=256):
    """One citrus leaf: pale midrib, side veins, deeper green toward the rim."""
    x, t = np.meshgrid(np.linspace(-1, 1, size), np.linspace(0, 1, size))
    vein = np.abs(((t * 6.5 - np.abs(x) * 1.25) % 1) - 0.5)
    vein = np.clip(1 - vein / 0.075, 0, 1) * np.clip(np.abs(x) * 5, 0, 1) * np.clip((1 - np.abs(x)) * 4, 0, 1)
    rib = np.clip(1 - np.abs(x) / (0.055 * (1.15 - t)), 0, 1) ** 0.6
    shade = np.clip(0.30 + 0.55 * np.abs(x) ** 1.4 + 0.18 * np.sin(t * 6.5 * 2 * math.pi - np.abs(x) * 7.85) * (1 - np.abs(x)), 0, 1)[..., None]
    color = hexes("#9ccb35") * (1 - shade) + hexes("#4f8f1c") * shade
    pale = np.clip(vein * 0.55 + rib, 0, 1)[..., None]
    return picture("leaf-print", np.clip(color * (1 - pale) + hexes("#cfe27a") * pale, 0, 1))


def leaf_cloth():
    image = bpy.data.images.get("leaf-print") or leaf_print()
    return printed("leaf:collar", image, 1.0, 0.42, lambda n: (n("ShaderNodeTexNoise", {"Vector": coords(n), "Scale": 30.0}).outputs[0], 0.0008), 0.92)


def blade(name, spine, up, half, bones, light=(9, 5), cup=0.22, mat=None):
    """A cupped leaf along a spine; up is the direction its face looks at each point."""
    ahead = unit(np.gradient(spine, axis=0))
    up = unit(up - ahead * np.sum(up * ahead, 1, keepdims=True))
    side = np.cross(ahead, up)
    t, v = np.linspace(0, 1, len(spine))[:, None], np.linspace(-1, 1, 25)[None]
    wide = half * np.maximum(np.sin(math.pi * np.clip(t, 0, 1) ** 0.80), 0.02) ** 0.74
    vein = 0.0022 * np.cos((t * 6.5 - np.abs(v) * 1.25) * 2 * math.pi) * np.clip(np.abs(v) * 4, 0, 1) * (1 - np.abs(v))
    rise = cup * np.abs(v) ** 1.6 * wide + vein - 0.0035 * np.exp(-(v / 0.07) ** 2)
    grid = spine[:, None] + side[:, None] * (v * wide)[..., None] + up[:, None] * rise[..., None]
    pattern = np.stack(np.broadcast_arrays(v * 0.496 + 0.5, t * 0.99 + 0.005), -1)
    return cloth(name, grid[:, ::-1], light, bones, [mat or leaf_cloth()], False, 0.005, pattern=pattern[:, ::-1])


def disco_jacket():
    """Gold mosaic coat, green blouse, and a ring of citrus leaves for a collar."""
    gold = material("gloss:sequin", "#ffffff", sequins, rough=0.24, metal=0.45, bump=tilted, coat=0.4)
    satin = material("cloth:satin", "#9c6a12", mottled(0.8, 8), rough=0.45)
    green = material("cloth:blouse", "#6da33a", mottled(0.80, 7), rough=0.62, bump=weave(300, 0.0008))
    brass = material("metal:brass", "#f3b62c", mottled(0.85, 18), rough=0.26, metal=0.75)
    half = lambda z: np.interp(z, (0.43, 0.455, 0.49, 0.55, 0.62, 0.70, 0.76, 0.79), (0.100, 0.060, 0.034, 0.024, 0.026, 0.060, 0.104, 0.125))
    body = DISCO.at(*open_front(DISCO, half, lambda e: 0.436 - 0.012 * smooth(e, 0.2, 0.5) + 0.022 * np.exp(-(e / 0.020) ** 2), lambda e: 0.780 + 0.024 * smooth(e, 0, 0.16)))
    pieces = [cloth("coat", body, (12, 44), FLAPS, [gold, satin], False, 0.012)]
    shape = union(DISCO.field, sheath(ARM, 0.124), k=0.05)
    fold, progress = edges(body)
    lapel, brim, _ = turnover("lapel", fold, progress, shape, lambda g: np.interp(g, (0, 0.42, 0.52, 0.80, 1.0, 1.2, 1.5), (0.004, 0.006, 0.050, 0.066, 0.060, 0.050, 0.050)),
                           lambda a, g, w: 0.003 + 0.010 * smooth(a, 0, 0.15) + 0.006 * np.sin(math.pi * a), (5, 56), FLAPS, [gold, satin], 0.008)
    pieces.append(lapel)
    cream = flat("cloth:piping", "#c98a1a", 0.4)
    chest = brim[(brim[:, 1] < -0.10) & (brim[:, 2] < 0.775)]
    for sign in (1, -1):
        pieces.append(cord(f"trim{sign}", even(chest[chest[:, 0] * sign > 0], 0.008), 0.0050, cream, FLAPS, sides=4))
    for sign in (1, -1):
        cuff = [(0.025, 0.121), (0.09, 0.126), (0.16, 0.124), (0.23, 0.115), (0.29, 0.107), (0.325, 0.104), (0.333, 0.100), (0.331, 0.094), (0.31, 0.090), (0.25, 0.088)]
        pieces.append(shirtsleeve("sleeve", sign, settled(COAT_ARM), cuff, ((0, 8, 18, 34, 52, 68, 82, 92, 97, 101, 106, 112, 129), 20), mats=[gold, satin], rows=lambda t, at: int(t > 0.78 and at[1] < 0.097), folds=0.0024, dome=0.3, worn=True))

    # The blouse covers whatever shirt is worn underneath.
    angle = np.linspace(-0.85, 0.85, 90)[None]
    top = 0.690 + 0.115 * smooth(np.abs(angle), 0.02, 0.36)
    z = 0.446 + (top - 0.446) * np.linspace(0, 1, 60)[:, None]
    front = SHIRT.at(angle, z, 0.021)
    pieces.append(cloth("blouse", front, (8, 15), ["chest"], [green], False, 0.007))
    pieces.append(throat(SHIRT, 0.655, 0.52, 0.0135))
    collar = front[-1]
    pieces.append((sweep("blouse-edge", collar + np.array([0, -0.003, 0.0]), 0.0085, green, sides=10), (sweep("blouse-edge.low", (collar + np.array([0, -0.003, 0.0]))[::6], 0.0085, green, sides=5),), ["chest"]))
    fly = SHIRT.at(np.zeros(40), np.linspace(0.455, 0.688, 40), 0.0260)
    pieces.append(zipper("fly", fly, lambda p: np.tile([0, -1.0, 0], (len(p), 1)), ["chest"], 0.0090, 0.05, size=0.52, tape="#4d7a26", teeth="#f0c14a"))

    pieces.append(yoke(gold, 0.017))
    side = both(grow(UNDER, 0.010), lambda p: -UNDER(p), plane((0, 0, 0.752), (0, 0, -1)), lambda p: p[..., 1] - 0.01, lambda p: np.maximum(0.066 - np.abs(p[..., 0]), np.abs(p[..., 0]) - 0.165),
                lambda p: 0.105 - np.hypot(p[..., 0] / 1.12, p[..., 1]), k=0.004)
    pieces.append((sculpt("blouse-shoulders", side, ((-0.18, -0.20, 0.74), (0.18, 0.03, 0.90)), 0.0040, green), 260, ["chest"]))
    piping = flat("cloth:piping", "#c98a1a", 0.4)
    flap = lambda q: rounded((0.046, 0.019), 0.007)(q)
    for sign, bone in ((1, "L"), (-1, "R")):
        pieces.append(pad(f"pocket{bone}", DISCO.field, sign * 40, 0.560, lambda q: rounded((0.043, 0.036), 0.010)(q + vec(0, 0.022, 0)), 0.0055, gold, 160, FLAPS, sign * 6))
        lid = pad(f"flap{bone}", DISCO.field, sign * 40, 0.566, flap, 0.013, gold, 180, FLAPS, sign * 6)
        rim = outline_on(DISCO.field, sign * 40, 0.566, flap, sign * 6)
        pieces.append(adorn((lid[0], (reduce(lid[0], 180),), FLAPS), sweep("rim", rim + gradient(DISCO.field, rim) * 0.011, 0.0032, piping, sides=6, closed=True)))
    spots = [frame_at(lambda p: DISCO.field(p) - 0.006, yaw, z) for yaw, z in ((12, 0.572), (-12, 0.572), (41, 0.552), (-41, 0.552))]
    pieces.append(discs("buttons", spots, 0.0150, 0.010, brass, brass, FLAPS, holes=0, dish=0.2))

    for sign in (1, -1):
        for i, (at, heading, length, wide, lift) in enumerate(((26, (0.55, 0.05, -0.80), 0.170, 0.068, 0.020), (66, (0.97, -0.12, -0.14), 0.195, 0.066, 0.085),
                                                               (112, (0.90, 0.42, -0.14), 0.180, 0.064, 0.070), (160, (0.42, 0.25, -0.80), 0.165, 0.064, 0.020))):
            a = math.radians(at)
            root = DISCO.at(np.array(a), np.array(0.806), -0.034) * vec(sign, 1, 1)
            t = np.linspace(0, 1, 46)[:, None]
            guess = (root + np.array(heading) * vec(sign, 1, 1) * length * t + np.array([0, 0, 0.06]) * (1 - (2 * t - 0.6) ** 2)).astype(np.float32)
            height = (0.022 + 0.020 * np.sin(math.pi * np.clip(t * 1.1, 0, 1)) + lift * t ** 2.2)[:, 0].astype(np.float32)
            for _ in range(20):
                guess -= gradient(shape, guess) * (shape(guess) - height)[:, None] * 0.6
            spine = relax(guess.astype(float), 6)
            # Front leaves ride on the shoulder, so a reaching arm lifts them instead of cutting through.
            # They turn their faces a little to the front, where they are looked at.
            pieces.append(blade(f"leaf{sign}{i}", spine, gradient(shape, spine) + vec(0, -0.8 if i < 2 else 0, 0), wide, ["chest", "armL" if sign > 0 else "armR"] if i < 2 else ["chest"]))
    return pieces


# --- vests and other things over the shirt -------------------------------------------------------

# What a vest has to clear once its armholes are open: the shirt without its sleeves.
BODICE = union(deke.torso_field(0.0145), mirror(cone((0.10, 0, 0.735), (0.175, 0, 0.722), 0.1135, 0.1115)), k=0.055)


def vest_field(lift, trunk, half, hem, thick=0.0065, ease=0.0):
    """An open vest over the rash guard: solid, and its shell with neck, front, hem and armholes cut."""
    solid = lambda p: smin(BODICE(p) - lift, trunk.field(p), 0.05)
    # Armholes are cut straight through from the side, so their rims stay clean.
    arm = lambda p: np.maximum((np.sqrt(((p[..., 1] + 0.012) / 0.122) ** 2 + (np.minimum(p[..., 2] - 0.735, 0) / 0.122) ** 2) - 1) * 0.12 - ease, 0.190 - np.abs(p[..., 0]))
    neck = lambda p: np.maximum(np.hypot(p[..., 0], p[..., 1] * 1.08) - 0.118, 0.80 - p[..., 2])
    front = lambda p: np.maximum(np.abs(p[..., 0]) - half(p[..., 2]), p[..., 1]) if half else np.full(p.shape[:-1], 1.0, dtype=np.float32)
    below = lambda p: hem(p) - p[..., 2]
    cuts = lambda p: np.maximum(np.maximum(-arm(p), -neck(p)), np.maximum(-front(p), below(p)))
    return solid, lambda p: np.maximum(np.maximum(solid(p), -solid(p) - thick * 2), cuts(p)), {"arm": arm, "neck": neck, "front": front, "hem": below}


def vest(name, lift, trunk, half, hem, mat, faces, bones, thick=0.0065, folds=None, ease=0.0, mats=None):
    solid, shape, tools = vest_field(lift, trunk, half, hem, thick, ease)
    body = (lambda p: shape(p) - folds(p)) if folds else shape
    return sculpt(name, body, ((-0.36, -0.34, 0.40), (0.36, 0.36, 0.90)), 0.0044, mat), solid, tools, (faces, bones)


def crossing(f, g, start, rounds=40):
    """Pull points onto the line where two surfaces meet."""
    p = np.asarray(start, dtype=np.float32).copy()
    for _ in range(rounds):
        p -= gradient(f, p) * f(p)[:, None] * 0.8
        p -= gradient(g, p) * g(p)[:, None] * 0.8
    return p.astype(float)


def armhole(solid, tools, sign, count=60, inset=0.004):
    """The rim of a vest's armhole, up one side, over the shoulder and down the other."""
    a = np.linspace(-0.5 * math.pi, 0.5 * math.pi, count)
    low = np.stack([np.full(count, sign * 0.24), -0.012 + 0.122 * np.sin(a), 0.735 - 0.122 * np.cos(a)], 1)
    line = crossing(solid, lambda p: tools["arm"](p) - inset, low)
    over = np.linspace(1, -1, 40)[1:-1]
    top = crossing(solid, lambda p: 0.190 - inset - np.abs(p[..., 0]), np.stack([np.full(38, sign * 0.182), -0.012 + 0.125 * over, 0.86 - 0.10 * over ** 2], 1))
    return even(relax(np.concatenate([line, top]), 4, True), 0.006, True)


def cord(name, path, radius, mat, bones, closed=False, sides=5, step=4):
    path = np.asarray(path, dtype=float)
    low = sweep(name + ".low", path[::step] if closed else path[np.unique(np.append(np.arange(0, len(path), step), len(path) - 1))], radius, mat, sides=sides, closed=closed)
    return sweep(name, path, radius, mat, sides=9, closed=closed), (low,), bones


VEST = Trunk((0.42, 0.50, 0.58, 0.66, 0.74, 0.80, 0.82),
             (0.296, 0.284, 0.272, 0.252, 0.215, 0.160, 0.10),
             (0.258, 0.246, 0.238, 0.220, 0.180, 0.130, 0.08),
             (0.004,) * 7,
             lambda angle, z: 0.003 * rumple(angle, z, 9.0))


def canvas(name, tint, low=0.80, scale=10, rough=0.8):
    return material(name, tint, mottled(low, scale), rough=rough, bump=weave(320, 0.0010))


def explorer_vest():
    """Khaki field vest with four pockets, pens, a hand lens and rolled cream cuffs."""
    khaki = canvas("cloth:khaki", "#e2bf88")
    pocket = canvas("cloth:khaki", "#e2bf88")
    olive = flat("cloth:olive", "#8f8a5c", 0.8)
    thread = flat("cloth:thread", "#a07a48", 0.7)
    half = lambda z: np.interp(z, (0.40, 0.455, 0.475, 0.62, 0.70, 0.78, 0.82), (0.030, 0.018, -0.004, -0.004, 0.040, 0.092, 0.110))
    hem = lambda p: 0.452 + 0.010 * np.exp(-(p[..., 0] / 0.05) ** 2)
    body, solid, tools, (faces, bones) = vest("vest", 0.016, VEST, half, hem, khaki, 3600, TRUNK,
                                               folds=lambda p: -0.006 * np.exp(-(p[..., 0] / 0.0024) ** 2) * (p[..., 1] < 0))
    # Small triangles round the hem would otherwise tilt the shading of the wide ones above it.
    low = (modify(reduce(body, faces), "WEIGHTED_NORMAL", weight=100),)
    decor = []
    z = np.linspace(0.475, 0.775, 60)
    for sign in (1, -1):
        rim = armhole(solid, tools, sign, inset=0.013)
        decor.append(stitches("arm-thread", rim, solid, thread, closed=True))
        line, _ = surface(solid, np.stack([sign * (half(z) + 0.012), np.full(60, -0.6), z], 1), (0, 1, 0))
        decor.append(stitches("front-thread", line, solid, thread))
    a = np.linspace(0, 2 * math.pi, 160, endpoint=False)
    ring = snap(solid, np.stack([0.29 * np.sin(a), -0.25 * np.cos(a), np.full(160, 0.466)], 1), 10)
    ring[:, 2] = 0.466
    decor.append(stitches("hem-thread", ring, solid, thread, closed=True))
    pieces = [adorn((body, low, bones), *decor)]

    fold = np.concatenate([surface(solid, np.stack([(half(q) + 0.001), np.full(40, -0.6), q], 1), (0, 1, 0))[0] for q in [np.linspace(0.655, 0.800, 40)]])
    nape = crossing(solid, lambda p: tools["neck"](p) - 0.002, np.stack([0.13 * np.sin(b := np.linspace(0.9, math.pi, 50)), -0.12 * np.cos(b), np.full(50, 0.84)], 1))
    side = np.concatenate([fold, nape])
    path = np.concatenate([side, side[::-1][1:] * vec(-1, 1, 1)])
    progress = np.concatenate([np.linspace(0, 1, len(side)), np.linspace(1, 0, len(side))[1:]])
    collar, brim, _ = turnover("collar", path, progress, solid, lambda g: np.interp(g, (0, 0.10, 0.36, 0.42, 0.50, 1), (0.004, 0.026, 0.074, 0.082, 0.056, 0.050)),
                               lambda b, g, w: 0.004 + 0.009 * smooth(b, 0, 0.2) + 0.005 * np.sin(math.pi * b), (5, 46), ["chest"], [khaki], 0.008)
    pieces.append(collar)

    box2 = lambda w, t, r=0.010, drop=0.0: lambda q: rounded((w, t), r)(q + vec(0, drop, 0))
    for sign in (1, -1):
        bag = pad("bag", solid, sign * 38, 0.532, box2(0.064, 0.050), 0.018, pocket, 260, bones)
        rim = outline_on(solid, sign * 38, 0.532, box2(0.057, 0.043))
        pieces.append(adorn((bag[0], (reduce(bag[0], 260),), bones), stitches("bag-thread", rim, lambda p: solid(p) - 0.0165, thread, closed=True)))
        lid = pad("lid", solid, sign * 38, 0.578, box2(0.069, 0.021, 0.009), 0.026, pocket, 220, bones)
        rim = outline_on(solid, sign * 38, 0.578, box2(0.062, 0.014, 0.006))
        pieces.append(adorn((lid[0], (reduce(lid[0], 220),), bones), stitches("lid-thread", rim, lambda p: solid(p) - 0.0245, thread, closed=True)))
    pieces.append(pad("pen-pocket", solid, -33, 0.665, box2(0.041, 0.030, 0.006), 0.020, olive, 200, bones))
    pens = []
    at, axes = frame_at(solid, -33, 0.690)
    for x, tint, lean, tall in ((-0.022, "#2f5f8a", 5, 0.036), (-0.004, "#3d8f8a", -3, 0.046), (0.017, "#24485e", 4, 0.040)):
        c, s = math.cos(math.radians(lean)), math.sin(math.radians(lean))
        spin = np.stack([axes[0] * c - axes[1] * s, axes[1] * c + axes[0] * s, axes[2]])
        shape = union(cone((0, -0.02, 0), (0, tall, 0), 0.0075, 0.0070), box((0.0, tall - 0.012, 0.0088), (0.0020, 0.016, 0.0016), 0.001), k=0.001)
        pens.append(placed("pen", shape, ((-0.012, -0.03, -0.01), (0.012, tall + 0.01, 0.012)), 0.0014, flat("gloss:pen" + tint[1:], tint, 0.3), at + axes[0] * x + axes[2] * 0.012, spin))
    thin = [reduce(p, 60) for p in pens]
    pieces.append(group("pens", pens, join("pens.low", thin), flat("gloss:pens", "#2f5f8a", 0.3), bones))

    black = flat("gloss:rim", "#262322", 0.3, mottled(0.9, 12))
    at, axes = frame_at(solid, 33, 0.660, tilt=22)
    at = at + axes[2] * 0.024
    lens = placed("lens", ellipsoid((0, 0, 0), (0.053, 0.053, 0.0085)), ((-0.06, -0.06, -0.012), (0.06, 0.06, 0.012)), 0.0024, material("lens:glass", "#dfeae6", lambda n: n.ramp(n("ShaderNodeTexNoise", {"Vector": coords(n), "Scale": 16.0}).outputs[0], (0.35, (0.70, 0.76, 0.75)), (0.62, (1.0, 1.0, 1.0))), rough=0.08, coat=1.0), at, axes)
    pieces.append((lens, 110, bones))
    glass = union(torus((0, 0, 0), 0.055, 0.0100), cone((0, -0.064, 0), (0, -0.080, 0), 0.0066, 0.0066), cone((0, -0.090, 0), (0, -0.128, 0), 0.0125, 0.0142), k=0.003)
    pieces.append((placed("hand-lens", glass, ((-0.072, -0.15, -0.020), (0.072, 0.072, 0.020)), 0.0022, black, at, axes), 620, bones))

    pieces += [cord(f"arm-rim{sign}", armhole(solid, tools, sign, inset=0.001), 0.0062, khaki, TRUNK, True, 4, 5) for sign in (1, -1)]
    snaps = [frame_at(solid, yaw, q) for yaw, q in ((5.5, 0.600), (5.5, 0.545), (5.5, 0.490))]
    pieces.append(discs("snaps", snaps, 0.0085, 0.005, flat("gloss:snap", "#c49a5c", 0.4), flat("gloss:snap", "#c49a5c", 0.4), bones, holes=0))
    cream = canvas("cloth:cuff", "#f2e8da", 0.86)
    for sign in (1, -1):
        # It takes over where the shirt's sleeve ends, no wider than the sleeve, so it can't stand off the arm.
        roll = [(0.168, 0.078), (0.150, 0.084), (0.143, 0.092), (0.143, 0.099), (0.150, 0.104), (0.168, 0.106), (0.188, 0.105), (0.202, 0.101), (0.207, 0.094), (0.203, 0.086), (0.186, 0.078)]
        pieces.append(shirtsleeve("cuff", sign, [(0.190, 0, 0.694), (0.275, 0, 0.613), (0.360, 0, 0.532)], roll, (12, 22), mats=[cream], folds=0.0012, steps=60, closed=False, worn=True))
    return pieces


def star(points=5, inner=0.52, soft=0.10):
    """A rounded star in the unit circle."""
    def field(p):
        a = np.arctan2(p[..., 0], p[..., 1])
        step = 2 * math.pi / points
        a = np.abs((a + step / 2) % step - step / 2)
        r = np.hypot(p[..., 0], p[..., 1])
        x, y = r * np.sin(a), r * np.cos(a)
        tip, notch = np.array([0, 1.0]), inner * np.array([math.sin(step / 2), math.cos(step / 2)])
        along = notch - tip
        across = np.array([-along[1], along[0]]) / np.linalg.norm(along)
        return (x - tip[0]) * across[0] + (y - tip[1]) * across[1] - 0 * soft
    return field


def fringe_vest():
    """Brown suede, a long fringe, a sheriff's star and a big buckle."""
    suede = flat("cloth:suede", "#7a4a26", 0.9, lambda n: mottled(0.62, 13)(n), bump=lambda n: (n("ShaderNodeTexNoise", {"Vector": coords(n), "Scale": 90.0, "Detail": 3.0}).outputs[0], 0.0016))
    strip = flat("cloth:fringe", "#b57f48", 0.85, mottled(0.70, 20))
    thread = flat("cloth:thread", "#cf9a5a", 0.7)
    gold = material("metal:gold", "#ffc62b", mottled(0.86, 14), rough=0.24, metal=0.65)
    leather = flat("cloth:leather", "#5d3820", 0.55, mottled(0.70, 16))
    half = lambda z: np.interp(z, (0.40, 0.50, 0.56, 0.66, 0.74, 0.82), (0.094, 0.078, 0.070, 0.074, 0.098, 0.125))
    body, solid, tools, _ = vest("vest", 0.016, VEST, half, lambda p: np.full(p.shape[:-1], 0.518, dtype=np.float32), suede, 0, FLAPS)
    low = (reduce(body, 3000),)
    decor = []
    z = np.linspace(0.545, 0.785, 50)
    for sign in (1, -1):
        decor.append(stitches("arm-thread", armhole(solid, tools, sign, inset=0.012), solid, thread, 0.013, 0.0046, closed=True))
        line, _ = surface(solid, np.stack([sign * (half(z) + 0.012), np.full(50, -0.6), z], 1), (0, 1, 0))
        decor.append(stitches("front-thread", line, solid, thread, 0.013, 0.0046))
    start = math.asin(half(0.52) / 0.27)
    a = np.linspace(start + 0.03, 2 * math.pi - start - 0.03, 60)
    ring = snap(solid, np.stack([0.28 * np.sin(a), -0.24 * np.cos(a), np.full(60, 0.536)], 1), 10)
    decor.append(stitches("hem-thread", ring, solid, thread, 0.013, 0.0046))
    pieces = [adorn((body, low, FLAPS), *decor)]

    pieces += [cord(f"arm-rim{sign}", armhole(solid, tools, sign, inset=0.001), 0.0062, suede, FLAPS, True, 4, 5) for sign in (1, -1)]
    rng = np.random.default_rng(7)
    count = 50
    a = np.linspace(start + 0.045, 2 * math.pi - start - 0.045, count)
    top = snap(solid, np.stack([0.28 * np.sin(a), -0.24 * np.cos(a), np.full(count, 0.535)], 1), 12)
    out = gradient(solid, top).astype(float)
    out[:, 2] = 0
    out = unit(out)
    side = np.cross(np.array([0, 0, 1.0]), out)
    length_of = rng.uniform(0.082, 0.098, count)
    verts, faces, thin, thin_faces = [], [], [], []
    for i in range(count):
        lean = side[i] * rng.uniform(-0.10, 0.10) + out[i] * rng.uniform(0.10, 0.26)
        down = unit(np.array([0, 0, -1.0]) + lean)
        face = unit(out[i] - down * (out[i] @ down) + side[i] * rng.uniform(-0.35, 0.35))
        wide = np.cross(face, down)
        for store, index, rows, belly in ((verts, faces, 9, 1), (thin, thin_faces, 3, 0)):
            t = np.linspace(0, 1, rows)
            half_wide = 0.0155 - 0.0035 * t ** 2
            ringlet = np.array([(1, -1), (0.8, 1), (-0.8, 1), (-1, -1)]) if not belly else np.array([(0, -1), (1, -0.6), (0.9, 0.6), (0.4, 1), (-0.4, 1), (-0.9, 0.6), (-1, -0.6)])
            m = len(ringlet)
            base = len(store) and sum(len(v) for v in store)
            curl = 0.010 * np.sin(t * 2.4 + i) * t
            grid = top[i] + out[i] * 0.0045 + down * (t * length_of[i])[:, None, None] + wide * (half_wide[:, None] * ringlet[:, 0])[..., None] + face * (0.0042 * ringlet[:, 1] + curl[:, None])[..., None]
            store.append(grid.reshape(-1, 3))
            index.append(quads(rows, m, True, base))
            index.append(np.array([[base + (rows - 1) * m + k for k in (m - 1, m // 2 + (m > 4), 1, 0)]]))
    pieces.append((weave_mesh("fringe", np.concatenate(verts), np.concatenate(faces), [strip]), (weave_mesh("fringe.low", np.concatenate(thin), np.concatenate(thin_faces), [strip]),), FLAPS))

    # Turned halfway to the front, so its points don't foreshorten; the thick back fills the gap that leaves.
    at, axes = frame_at(solid, 38, 0.640)
    out = unit(axes[2] + vec(0, -0.9, 0))
    right = unit(np.cross(np.array([0, 0, 1.0]), out))
    axes = np.stack([right, np.cross(out, right), out])
    puffed = lambda p: both(lambda q: star(inner=0.54)(q[..., :2] / 0.068) * 0.068, lambda q: q[..., 2] - 0.0175 + 0.15 * np.hypot(q[..., 0], q[..., 1]), lambda q: -q[..., 2] - 0.024, k=0.007)(p)
    badge = union(puffed, *[sphere((0.059 * math.sin(k * 2 * math.pi / 5), 0.059 * math.cos(k * 2 * math.pi / 5), 0.003), 0.0085) for k in range(5)], k=0.007)
    pieces.append((placed("star", badge, ((-0.085, -0.085, -0.032), (0.085, 0.085, 0.030)), 0.0026, gold, at + axes[2] * 0.006, axes), 460, FLAPS))

    ringed = Trunk((0.42, 0.455, 0.475, 0.51), (0.262, 0.264, 0.264, 0.262), (0.222, 0.224, 0.225, 0.223), (0.0,) * 4)
    a = np.linspace(0, 2 * math.pi, 160, endpoint=False)
    belt, _, _, _ = strap("belt", ringed.at(a, np.full(160, 0.474)), 0.021, 0.008, ringed.field, 34, TRUNK, leather, closed=True)
    pieces.append(belt)
    at, axes = frame_at(ringed.field, 0, 0.474)
    plate = lambda p: both(rounded((0.050, 0.041), 0.014), lambda q: np.abs(q[..., 2] - 0.012) - 0.0045, k=0.004)(p)
    pieces.append((placed("plate", plate, ((-0.06, -0.05, -0.005), (0.06, 0.05, 0.03)), 0.0024, flat("metal:dark", "#8a5a12", 0.4, metal=0.5), at, axes), 60, TRUNK))
    pieces.append(buckle("buckle", at + axes[2] * 0.014, axes, (0.053, 0.044), 0.0135, TRUNK, gold, 460))
    return pieces


def pinstripe(size=128):
    t = (np.arange(size) + 0.5) / size
    line = np.clip((0.045 - np.abs(t - 0.5)) / 0.02 + 0.5, 0, 1)[None, :, None] * 0.72
    return picture("pinstripe", np.repeat(hexes("#23516b") * (1 - line) + hexes("#e8eadb") * line, size, 0))


def broker_vest():
    """A pinstripe waistcoat with a key on its chain, and a vault dial on the mint silk back."""
    stripe = 0.030
    wool = printed("cloth:pinstripe", pinstripe(), stripe, 0.82, weave(330, 0.0008))
    silk = flat("cloth:silk", "#7fcdb2", 0.42, mottled(0.86, 8), bump=weave(200, 0.0005))
    navy = flat("cloth:navy", "#1b4259", 0.7)
    gold = material("metal:gold", "#ffc62b", mottled(0.86, 14), rough=0.24, metal=0.65)
    ivory = flat("cloth:ivory", "#fff3d6", 0.6)
    half = lambda z: np.interp(z, (0.40, 0.445, 0.475, 0.49, 0.60, 0.70, 0.78, 0.82), (0.060, 0.034, 0.006, -0.004, -0.004, 0.050, 0.092, 0.112))
    points = lambda p: 0.462 - 0.030 * np.exp(-((np.abs(p[..., 0]) - 0.055) / 0.045) ** 2) * (p[..., 1] < 0)
    body, solid, tools, _ = vest("vest", 0.016, VEST, half, points, wool, 0, TRUNK, folds=lambda p: -0.006 * np.exp(-(p[..., 0] / 0.0024) ** 2) * (p[..., 1] < 0))
    print_on(body, lambda p: np.stack([np.where(p[:, 1] < 0.04, np.arctan2(p[:, 0], -p[:, 1]) * 0.24, 0), p[:, 2]], 1), 1e9)
    low = plain(body, 3400)
    pieces = [(body, low, TRUNK)]

    # The back panel sits a hair proud of the wool, so the light mesh needs no seam of its own.
    back_tools = vest_field(0.0185, VEST, half, lambda p: points(p) + 0.004, 0.004, 0.003)[1]
    back = sculpt("back", lambda p: np.maximum(back_tools(p), 0.045 - p[..., 1] + 0.05 * smooth(p[..., 2], 0.62, 0.50)), ((-0.33, 0.0, 0.42), (0.33, 0.32, 0.90)), 0.0044, silk)
    pieces.append((back, 1300, TRUNK))
    rims = []
    for sign in (1, -1):
        rims.append(cord(f"arm-rim{sign}", armhole(solid, tools, sign, inset=0.002) , 0.0052, navy, TRUNK, True, 4, 5))
    z = np.linspace(0.63, 0.80, 40)
    fold = surface(solid, np.stack([half(z) + 0.001, np.full(40, -0.6), z], 1), (0, 1, 0))[0]
    b = np.linspace(0.9, math.pi, 50)
    nape = crossing(solid, lambda p: tools["neck"](p) - 0.002, np.stack([0.13 * np.sin(b), -0.12 * np.cos(b), np.full(50, 0.84)], 1))
    side = np.concatenate([fold, nape])
    path = np.concatenate([side, side[::-1][1:] * vec(-1, 1, 1)])
    progress = np.concatenate([np.linspace(0, 1, len(side)), np.linspace(1, 0, len(side))[1:]])
    collar, _, _ = turnover("collar", path, progress, solid, lambda g: np.interp(g, (0, 0.12, 0.34, 0.40, 0.48, 1), (0.004, 0.030, 0.070, 0.080, 0.046, 0.030)),
                            lambda q, g, w: 0.004 + 0.008 * smooth(q, 0, 0.2) + 0.004 * np.sin(math.pi * q), (5, 46), ["chest"], [navy], 0.007)
    pieces += [collar, *rims]
    spots = [frame_at(solid, 4.0, q) for q in (0.632, 0.590, 0.548, 0.506)]
    pieces.append(discs("buttons", spots, 0.0115, 0.0075, gold, gold, TRUNK, holes=0, dish=0.3))
    for sign, height in ((1, 0.535), (-1, 0.535)):
        pieces.append(pad(f"welt{sign}", solid, sign * 40, height, lambda q: rounded((0.040, 0.0095), 0.004)(q), 0.008, navy, 90, TRUNK, -sign * 8))
    pieces.append(pad("breast", solid, 40, 0.672, lambda q: rounded((0.031, 0.0085), 0.004)(q), 0.008, navy, 90, TRUNK, -8))
    at, axes = frame_at(solid, 40, 0.690, tilt=-6)
    kerchief = lambda p: np.maximum(np.abs(p[..., 2] - 0.002) - 0.0045 + 0.0015 * np.sin(p[..., 0] * 260), np.maximum(np.minimum(np.abs(p[..., 0] + 0.011) + p[..., 1] * 0.7 - 0.020, np.abs(p[..., 0] - 0.011) + p[..., 1] * 0.75 - 0.017), -p[..., 1] - 0.016))
    pieces.append((placed("kerchief", kerchief, ((-0.04, -0.02, -0.008), (0.04, 0.035, 0.012)), 0.0018, ivory, at + axes[2] * 0.004, axes), 110, TRUNK))

    # Watch chain from the second button to the pocket, with the key hanging free of it.
    start, _ = frame_at(solid, 5, 0.590)
    end, _ = frame_at(solid, 44, 0.540)
    t = np.linspace(0, 1, 60)[:, None]
    chain = surface(solid, (start * (1 - t) + end * t + np.array([0, 0, -0.045]) * np.sin(math.pi * t)) * vec(1, 0, 1) + vec(0, -0.6, 0), (0, 1, 0))
    path = even(chain[0] + chain[1] * 0.005, 0.0085)
    up = gradient(solid, path).astype(float)
    ahead = unit(np.gradient(path, axis=0))
    across = np.cross(ahead, up)
    links = bead("links", path, np.stack([ahead, across, up], 1), (0.0062, 0.0040, 0.0030), gold, 2.2)
    pieces.append((links, (sweep("links.low", path[::2], 0.0042, gold, sides=4),), TRUNK))
    at, axes = frame_at(solid, 24, 0.517, tilt=6)
    key = union(torus((0, 0, 0), 0.0135, 0.0042), cone((0, -0.014, 0), (0, -0.052, 0), 0.0040, 0.0040), box((0.0070, -0.050, 0), (0.0065, 0.0032, 0.0030), 0.001), box((0.0060, -0.040, 0), (0.0050, 0.0030, 0.0030), 0.001), k=0.002)
    pieces.append((placed("key", key, ((-0.022, -0.062, -0.008), (0.022, 0.022, 0.008)), 0.0013, gold, at + axes[2] * 0.007, axes), 260, TRUNK))

    # The broker keeps the vault: a combination dial across the shoulder blades.
    at, axes = frame_at(solid, 180, 0.645)
    ring = lambda p: np.hypot(p[..., 0], p[..., 1])
    dial = lambda p: both(lambda q: ring(q) - 0.074, lambda q: np.abs(q[..., 2]) - 0.009 - 0.004 * smooth(ring(q), 0.058, 0.062), k=0.004)(p) - 0.0
    ticks = lambda p: dial(p) + 0.0026 * (np.cos(np.arctan2(p[..., 1], p[..., 0]) * 24) > 0.55) * (np.abs(ring(p) - 0.049) < 0.007) * (p[..., 2] > 0)
    pieces.append((placed("dial", ticks, ((-0.08, -0.08, -0.014), (0.08, 0.08, 0.018)), 0.0021, ivory, at, axes), 300, ["chest"]))
    spokes = union(*[cone((0, 0, 0.018), (0.050 * math.cos(q), 0.050 * math.sin(q), 0.018), 0.0052, 0.0046) for q in np.arange(5) * 2 * math.pi / 5 + math.pi / 2],
                   *[sphere((0.052 * math.cos(q), 0.052 * math.sin(q), 0.018), 0.0092) for q in np.arange(5) * 2 * math.pi / 5 + math.pi / 2], ellipsoid((0, 0, 0.018), (0.0185, 0.0185, 0.0125)), k=0.004)
    pieces.append((placed("wheel", spokes, ((-0.068, -0.068, 0.0), (0.068, 0.068, 0.034)), 0.0021, gold, at, axes), 620, ["chest"]))
    return pieces


def life_vest():
    """Fat foam panels, two webbing belts with clips, and a citrus slice on the back."""
    nylon = material("cloth:float", "#ffc92e", mottled(0.84, 8), rough=0.55, bump=weave(260, 0.0007))
    webbing = flat("cloth:webbing", "#0b6f85", 0.7, mottled(0.80, 12), bump=weave(420, 0.0010))
    dark = flat("gloss:clip", "#2b2f33", 0.35, mottled(0.9, 20))
    half = lambda z: np.interp(z, (0.40, 0.45, 0.62, 0.70, 0.78, 0.82), (0.010, 0.004, 0.004, 0.040, 0.092, 0.112))
    seams = (0.500, 0.590, 0.680)
    gap = lambda d, w: np.clip(d / w, 0, 1) ** 0.5
    level = lambda p: np.full(p.shape[:-1], 0.448, dtype=np.float32)
    plump = lambda p: 0.014 * gap(np.min([np.abs(p[..., 2] - s) for s in seams] + [np.abs(p[..., 2] - 0.440)], 0), 0.040) * gap(np.abs(p[..., 0]) + 9 * (p[..., 1] > 0), 0.030)
    body, solid, tools, _ = vest("vest", 0.020, VEST, half, level, nylon, 0, TRUNK, thick=0.011, folds=plump, ease=-0.004)
    _, shape, _ = vest_field(0.020, VEST, half, level, 0.011, -0.004)
    calm = lambda p: 0.011 * smooth(np.min([np.abs(p[..., 2] - s) for s in seams] + [np.abs(p[..., 2] - 0.440)], 0), 0.0, 0.034) * smooth(np.abs(p[..., 0]) + 9 * (p[..., 1] > 0), 0.0, 0.034)
    pieces = [(body, stand_in("vest", lambda p: shape(p) - calm(p), ((-0.36, -0.34, 0.40), (0.36, 0.36, 0.90)), 0.0075, 3800, nylon), TRUNK)]
    outer = lambda p: solid(p) - plump(p) * 0.8
    zip_line = surface(outer, np.stack([np.zeros(50), np.full(50, -0.6), np.linspace(0.452, 0.630, 50)], 1), (0, 1, 0))[0]
    pieces.append(zipper("zip", zip_line + vec(0, -0.002, 0), lambda p: np.tile([0, -1.0, 0], (len(p), 1)), TRUNK, 0.0125, 0.05, size=0.85, tape="#0b6f85"))
    for i, height in enumerate((0.500, 0.590)):
        a = np.linspace(0, 2 * math.pi, 180, endpoint=False)
        rx, ry, cy = VEST.sizes(np.array(height), 0.02)
        belt = snap(solid, np.stack([rx * np.sin(a), cy - ry * np.cos(a), np.full(180, height)], 1), 10)
        belt[:, 2] = height
        pieces.append(strap(f"belt{i}", belt, 0.0145, 0.0065, lambda p: solid(p) - 0.0035, 34, TRUNK, webbing, closed=True)[0])
        at, axes = frame_at(solid, 13, height)
        clip = union(box((-0.020, 0, 0.010), (0.020, 0.0195, 0.0085), 0.006), cut(box((0.022, 0, 0.010), (0.024, 0.0165, 0.0075), 0.005), box((0.024, 0, 0.018), (0.010, 0.0075, 0.006), 0.003), k=0.003), k=0.002)
        pieces.append((placed(f"clip{i}", clip, ((-0.046, -0.024, -0.004), (0.050, 0.024, 0.024)), 0.0020, dark, at + axes[2] * 0.006, axes), 200, TRUNK))
    pieces += emblem("badge", "round", aim(180, 0.688, 0.076, 0.076), outer, 8, ["chest"])
    pieces += emblem("patch", "half", aim(-34, 0.650, 0.046, 0.046, 0), outer, 3, ["chest"], light=20)
    return pieces


# --- more shirts ---------------------------------------------------------------------------------

def floral_shirt():
    """A camp-collar beach shirt covered in hibiscus."""
    around = 4 * 0.36
    cotton = printed("cloth:floral", bpy.data.images.load(str(PRINTS / "floral-shirt.webp")), 0.36, 0.66, weave(330, 0.0007))
    shell_white = flat("gloss:shell", "#fff1d6", 0.3)
    trunk = Trunk(SHIRT.heights, tuple(w + e for w, e in zip(SHIRT.wide, (0.014, 0.010, 0.006, 0.003, 0, 0, 0, 0, 0))), tuple(w + e for w, e in zip(SHIRT.deep, (0.014, 0.010, 0.006, 0.003, 0, 0, 0, 0, 0))), SHIRT.middle,
                  lambda angle, z: 0.0035 * rumple(angle, z, 3.0) + 0.0055 * np.sin(angle * 6 + 0.7) * smooth(z, 0.62, 0.45))
    pieces = [shirt_body("shirt", trunk, [cotton], hem=0.446, neck=lambda a: 0.816 - 0.085 * np.clip(1 - a / 0.46, 0, 1) + 0.020 * smooth(a, 1.0, 2.2), placket=0.022, repeat=around)]
    pieces.append(throat(trunk, 0.70))
    shape = union(trunk.field, sheath(SLEEVE, 0.098), k=0.05)
    fold, progress = neckline(trunk, [(0.07, 0.735), (0.24, 0.772), (0.52, 0.808), (1.1, 0.826), (2.0, 0.832), (math.pi, 0.834)])
    collar, _, _ = turnover("collar", fold, progress, shape, lambda g: np.interp(g, (0, 0.05, 0.17, 0.21, 0.27, 0.45, 1), (0.036, 0.052, 0.088, 0.070, 0.082, 0.064, 0.058)),
                            lambda a, g, w: 0.005 + 0.010 * smooth(a, 0, 0.15) + 0.009 * np.sin(math.pi * a) + 0.004 * a, (6, 38), ["chest"], [cotton], 0.007, printed=True)
    pieces.append(collar)
    for sign in (1, -1):
        cuff = [(0.0, 0.094), (0.08, 0.106), (0.17, 0.118), (0.212, 0.124), (0.221, 0.121), (0.218, 0.114), (0.15, 0.104)]
        pieces.append(shirtsleeve("sleeve", sign, SLEEVE, cuff, (13, 26), mats=[cotton], folds=0.0036, printed=2 * 0.36 / (2 * math.pi)))
    pieces.append(buttons(trunk, (0.690, 0.625, 0.560, 0.495), 0.0110, shell_white, shell_white))
    pocket = pad("pocket", trunk.field, 36, 0.655, lambda q: rounded((0.036, 0.036), 0.008)(q), 0.0055, cotton, 120, TRUNK)
    print_on(pocket[0], lambda p: np.stack([np.arctan2(p[:, 0], -p[:, 1]) * around / (2 * math.pi), p[:, 2]], 1), 1e9)
    pieces.append((pocket[0], plain(pocket[0], 120), TRUNK))
    return pieces


def pine(size=1.0):
    """The cedar emblem from the ranger cap: three tiers and a trunk, in the unit square."""
    def tier(top, base, wide):
        def field(p):
            slope_x, slope_y = top - base, wide
            norm = math.hypot(slope_x, slope_y)
            side = (np.abs(p[..., 0]) * slope_x + (p[..., 1] - top) * slope_y) / norm
            return np.maximum(side, base - p[..., 1] - 0.10 * np.abs(p[..., 0]))
        return field
    stem = lambda p: np.maximum(np.abs(p[..., 0]) - 0.11, np.maximum(-0.95 - p[..., 1], p[..., 1] + 0.4))
    return union(tier(1.0, 0.28, 0.46), tier(0.62, -0.18, 0.66), tier(0.20, -0.66, 0.84), stem, k=0.05)


def tree_patch(name, shape, yaw, height, size, bones, faces=420):
    """A tan felt disc with the cedar cut into it."""
    tan, dark = flat("cloth:felt", "#e0b36c", 0.8, mottled(0.86, 20)), flat("cloth:cedar", "#2f5a33", 0.8, mottled(0.8, 20))
    thread = flat("cloth:thread", "#8a5f2d", 0.7)
    disc = lambda q: np.hypot(q[..., 0], q[..., 1]) - size
    base = pad(name, shape, yaw, height, disc, 0.0070, tan, faces, bones, size=size * 1.4, cell=size / 30)
    tree = pad(name + "-tree", shape, yaw, height - size * 0.03, lambda q: pine()(q[..., :2] / (size * 0.72)) * size * 0.72, 0.0110, dark, faces, bones, size=size * 1.2, cell=size / 34, soft=0.003)
    rim = outline_on(shape, yaw, height, lambda q: np.hypot(q[..., 0], q[..., 1]) - size * 0.88, reach=size * 1.3)
    return adorn((base[0], (reduce(base[0], faces),), bones), tree[0], stitches(name + "-thread", rim, lambda p: shape(p) - 0.0062, thread, closed=True))


def cedar_hoodie():
    """Forest fleece with the cedar on chest and back, a pouch and a hood lying behind the neck."""
    fleece = material("cloth:fleece", "#4d7a45", mottled(0.72, 8), rough=0.88, bump=weave(240, 0.0012))
    lining = material("cloth:hood", "#e0b36c", mottled(0.80, 7), rough=0.85, bump=weave(240, 0.0010))
    ribbed = material("cloth:rib", "#3a6136", mottled(0.80, 10), rough=0.85)
    rope = flat("cloth:rope", "#fff1d6", 0.7)
    trunk = Trunk((0.44, 0.475, 0.50, 0.56, 0.64, 0.70, 0.74, 0.77, 0.80, 0.822),
                  (0.240, 0.246, 0.262, 0.268, 0.256, 0.238, 0.224, 0.208, 0.178, 0.146),
                  (0.204, 0.210, 0.226, 0.230, 0.218, 0.200, 0.186, 0.170, 0.148, 0.122), (0.0,) * 10,
                  lambda angle, z: 0.0040 * rumple(angle, z, 7.0) + 0.0020 * np.sin(angle * 70) * smooth(z, 0.492, 0.484))
    pieces = [shirt_body("hoodie", trunk, [fleece], hem=0.446, neck=lambda a: 0.815 - 0.030 * np.exp(-(a / 0.34) ** 2), light=(16, 48))]
    pieces.append(throat(trunk, 0.755, 0.50))
    wrist = [(0.0, 0.096), (0.10, 0.111), (0.20, 0.116), (0.285, 0.117), (0.305, 0.108), (0.312, 0.100), (0.345, 0.098), (0.352, 0.094), (0.345, 0.086)]
    for sign in (1, -1):
        pieces.append(shirtsleeve("sleeve", sign, SLEEVE, wrist, (17, 22), mats=[fleece, ribbed], rows=lambda t, at: int(at[0] > 0.300), folds=0.0048))
    shape = union(trunk.field, sheath(SLEEVE, 0.104), k=0.05)
    fold, progress = neckline(trunk, [(0.05, 0.782), (0.26, 0.798), (0.60, 0.815), (1.1, 0.826), (2.0, 0.832), (math.pi, 0.834)])
    hood, brim, _ = turnover("hood", fold, progress, shape, lambda g: np.interp(g, (0, 0.06, 0.25, 0.50, 0.75, 1), (0.034, 0.048, 0.070, 0.125, 0.180, 0.204)),
                             lambda a, g, w: 0.006 + 0.018 * smooth(a, 0, 0.12) + w * (0.14 + 0.12 * g) * np.sin(math.pi * a ** 0.9) + 0.007 * np.sin(math.pi * a * 4) * smooth(g, 0.4, 0.9), (10, 44), ["chest", "coatB"], [fleece, lining], 0.012, hang=True)
    pieces.append(hood)
    mouth = neckline(trunk, [(0.10, 0.786), (0.40, 0.810), (0.9, 0.826), (2.0, 0.836), (math.pi, 0.838)], -0.006)[0]
    pieces.append(cord("neck", even(mouth, 0.006), 0.0125, lining, ["chest"], step=5, sides=6))
    for sign in (1, -1):
        top = trunk.at(np.array(sign * 0.22), np.array(0.772), 0.018)
        line = curve([top, top + [sign * 0.010, -0.014, -0.035], top + [sign * 0.004, -0.024, -0.080], top + [sign * 0.010, -0.026, -0.118]], 40)
        line = np.where((trunk.field(line.astype(np.float32)) < 0.008)[:, None], snap(lambda p: trunk.field(p) - 0.008, line, 10), line)
        pull = cord(f"string{sign}", line, 0.0058, rope, ["chest", "coatL" if sign > 0 else "coatR"], step=6)
        tip = ellipsoid(tuple(line[-1]), (0.0085, 0.0085, 0.0130))
        pieces += [pull, (sculpt("tip", tip, (tuple(line[-1] - 0.02), tuple(line[-1] + 0.02)), 0.0018, rope), 60, pull[2])]
    pouch = lambda q: np.maximum(rounded((0.108, 0.052), 0.016)(q), 0.75 * (np.abs(q[..., 0]) - 0.074) + 0.66 * (q[..., 1] - 0.018))
    front = pad("pouch", trunk.field, 0, 0.555, pouch, 0.0125, fleece, 420, TRUNK, size=(0.14, 0.12, 0.08))
    rim = outline_on(trunk.field, 0, 0.555, lambda q: pouch(q) + 0.007, reach=0.12, count=90)
    pieces.append(adorn((front[0], (reduce(front[0], 420),), TRUNK), stitches("pouch-thread", rim, lambda p: trunk.field(p) - 0.0112, flat("cloth:thread-green", "#a9c78a", 0.7), closed=True)))
    pieces.append(tree_patch("badge", trunk.field, 34, 0.680, 0.036, TRUNK, 260))
    pieces.append(tree_patch("cedar", trunk.field, 180, 0.563, 0.080, TRUNK, 420))
    return pieces


# --- cardboard -----------------------------------------------------------------------------------

def cardboard(n):
    """Kraft paper: faint flutes, fibres and scuffs."""
    where = coords(n)
    fibre = n("ShaderNodeTexNoise", {"Vector": n("ShaderNodeVectorMath", {0: where, 1: (60.0, 60.0, 9.0)}, operation="MULTIPLY").outputs[0], "Scale": 1.0, "Detail": 4.0}).outputs[0]
    cloud = n("ShaderNodeTexNoise", {"Vector": where, "Scale": 7.0, "Detail": 3.0}).outputs[0]
    value = n.math("ADD", n.math("MULTIPLY", fibre, 0.45), n.math("MULTIPLY", cloud, 0.55))
    return n.ramp(value, (0.30, (0.76, 0.70, 0.62)), (0.55, (0.94, 0.92, 0.89)), (0.75, (1.0, 1.0, 1.0)))


def flutes(n):
    where = coords(n)
    x = n("ShaderNodeSeparateXYZ", {0: where}).outputs[0]
    y = n("ShaderNodeSeparateXYZ", {0: where}).outputs[1]
    wave = n.math("SINE", n.math("MULTIPLY", n.math("ADD", x, y), 560.0))
    return n.math("ADD", n.math("MULTIPLY", wave, 0.06), n("ShaderNodeTexNoise", {"Vector": where, "Scale": 30.0}).outputs[0]), 0.0011


def crinkled(scale=26, depth=0.006):
    return lambda n: (n("ShaderNodeTexVoronoi", {"Vector": n("ShaderNodeVectorMath", {0: coords(n), 1: n("ShaderNodeVectorMath", {0: n("ShaderNodeTexNoise", {"Vector": coords(n), "Scale": 18.0}).outputs["Color"], 1: (0.05,) * 3}, operation="MULTIPLY").outputs[0]}, operation="ADD").outputs[0], "Scale": scale}).outputs["Distance"], depth)


def robot_chest():
    """A taped-up box with a foil speaker and three very important buttons."""
    kraft = material("wood:cardboard", "#dcae72", cardboard, rough=0.85, bump=flutes)
    inside = flat("wood:inside", "#a87440", 0.9)
    tape = material("gloss:tape", "#a9adb0", mottled(0.80, 16), rough=0.38, bump=crinkled(34, 0.003))
    foil = material("metal:foil", "#dfe3e6", mottled(0.80, 12), rough=0.24, metal=0.85, bump=crinkled())
    ink = flat("wood:crease", "#8a5c2e", 0.9)
    z_of = np.array([0.395, 0.490, 0.850])
    wide = lambda z: np.interp(z, z_of, (0.304, 0.276, 0.218))
    deep = lambda z: np.interp(z, z_of, (0.262, 0.238, 0.190))

    def walls(p):
        d = np.stack([np.abs(p[..., 0]) - wide(p[..., 2]) + 0.010, np.abs(p[..., 1]) - deep(p[..., 2]) + 0.010], -1)
        return length(np.maximum(d, 0)) + np.minimum(d.max(-1), 0) - 0.010
    crease = lambda p: 0.0030 * np.exp(-((p[..., 2] - 0.490) / 0.0028) ** 2)
    hole = lambda p: np.hypot(p[..., 0], p[..., 1]) - 0.135
    outer = both(walls, plane((0, 0, 0.846), (0, 0, 1)), k=0.004)
    box_shape = lambda p: np.maximum(np.maximum(outer(p) + crease(p), -np.maximum(walls(p) + 0.0105, p[..., 2] - 0.836)), np.maximum(0.397 + 0.004 * np.sin(p[..., 0] * 31) - p[..., 2], -hole(p)))
    body = sculpt("box", box_shape, ((-0.33, -0.29, 0.38), (0.33, 0.29, 0.86)), 0.0044, kraft)
    ringed = []
    for sign_x in (1, -1):
        for sign_y in (1, -1):
            z = np.linspace(0.40, 0.842, 60)
            ringed.append(sweep("corner", np.stack([sign_x * (wide(z) - 0.0020), sign_y * (deep(z) - 0.0020), z], 1), 0.0016, ink, sides=6))
    # Open corrugation shows along the cut bottom edge.
    spots, axes = [], []
    for a, b, away in (((-1, -1), (1, -1), (0, -1, 0)), ((1, -1), (1, 1), (1, 0, 0)), ((1, 1), (-1, 1), (0, 1, 0)), ((-1, 1), (-1, -1), (-1, 0, 0))):
        run = np.array([(b[0] - a[0]) * wide(0.4), (b[1] - a[1]) * deep(0.4), 0]) / 2
        count = int(np.linalg.norm(run) * 2 / 0.0135)
        for t in (np.arange(count) + 0.5) / count:
            spot = np.array([(a[0] + (b[0] - a[0]) * t) * wide(0.402), (a[1] + (b[1] - a[1]) * t) * deep(0.402), 0.4035])
            spots.append(spot - np.array(away) * 0.0002)
            axes.append(np.stack([unit(run), np.array(away, dtype=float), np.array([0, 0, 1.0])]))
    ringed.append(bead("flutes", spots, np.array(axes), (0.0042, 0.0012, 0.0030), ink))
    pieces = [adorn((body, (reduce(body, 2600),), TRUNK), *ringed)]

    seat = lambda p: walls(p)
    at, frame = frame_at(seat, -8, 0.690, away=0.9)
    ripple = lambda p: 0.0052 * np.sin((p[..., 0] * 0.42 + p[..., 1]) * 300 + 1.6 * noise(p * vec(26, 26, 0) + 4))
    plate = lambda p: both(lambda q: np.hypot(q[..., 0], q[..., 1]) - 0.098, lambda q: np.abs(q[..., 2] - 0.004) - 0.0115 - ripple(q) * smooth(np.hypot(q[..., 0], q[..., 1]), 0.092, 0.080) + 0.004 * smooth(np.hypot(q[..., 0], q[..., 1]), 0.082, 0.086), k=0.006)(p)
    pieces.append((placed("speaker", plate, ((-0.105, -0.105, -0.012), (0.105, 0.105, 0.026)), 0.0026, foil, at, frame), 620, TRUNK))
    for name, tint, x, z, r in (("red", "#e23a2e", 0.140, 0.748, 0.042), ("yellow", "#ffc81f", 0.152, 0.664, 0.030), ("blue", "#1f86cf", 0.163, 0.596, 0.029)):
        hit, normal = surface(seat, [(x, -0.7, z)], (0, 1, 0))
        out = normal[0].astype(float)
        right = unit(np.cross([0, 0, 1.0], out))
        knob = both(lambda p, r=r: np.hypot(p[..., 0], p[..., 1]) - r, lambda p, r=r: np.abs(p[..., 2] - 0.004) - 0.0165 + 6.0 * (np.maximum(np.hypot(p[..., 0], p[..., 1]) - r * 0.55, 0)) ** 2, k=0.009)
        pieces.append((placed(name, knob, ((-r - 0.01, -r - 0.01, -0.014), (r + 0.01, r + 0.01, 0.03)), 0.0022, material("gloss:" + name, tint, mottled(0.93, 14), rough=0.28, coat=0.5), hit[0], np.stack([right, np.cross(out, right), out])), 190, TRUNK))
    strip = lambda q: rounded((0.031, 0.060), 0.002)(q) - 0.0015 * np.sin(q[..., 0] * 900) * (np.abs(q[..., 1]) > 0.055)
    for yaw_x, side in ((-0.125, -1), (0.185, -1), (-0.16, 1), (0.13, 1)):
        hit, normal = surface(seat, [(yaw_x, side * 0.7, 0.452)], (0, -side, 0))
        yaw = math.degrees(math.atan2(hit[0][0], -hit[0][1]))
        out = normal[0].astype(float)
        field = lambda p, o=hit[0].copy(), s=side: np.maximum(np.maximum(np.abs(p[..., 0] - o[0]) - 0.031, np.abs(p[..., 2] - 0.452) - 0.058 - 0.0016 * np.sin(p[..., 0] * 800)), np.abs(seat(p)) - 0.0042)
        low, high = hit[0] - vec(0.036, 0.05, 0.066), hit[0] + vec(0.036, 0.05, 0.066)
        pieces.append((sculpt("tape", field, (tuple(low), tuple(high)), 0.0022, tape), 130, TRUNK))
    teal = material("cloth:primary", "#06b6c6", mottled(0.88, 5), rough=0.62, bump=weave())
    pale = material("cloth:trim", "#e9f1ee", mottled(0.9, 30), rough=0.6)
    for sign in (1, -1):
        cuff = [(0.02, 0.092), (0.08, 0.101), (0.165, 0.105), (0.198, 0.107), (0.206, 0.103), (0.202, 0.097), (0.14, 0.094)]
        pieces.append(shirtsleeve("sleeve", sign, SLEEVE, cuff, (11, 22), mats=[teal], folds=0.0028))
        path = even(curve(SLEEVE, 80), 0.002) * vec(sign, 1, 1)
        k = 90
        ahead = unit(path[k + 1] - path[k - 1])
        up = unit(np.cross(ahead, [0, 1.0, 0]))
        a = np.linspace(0, 2 * math.pi, 60, endpoint=False)[:, None]
        pieces.append(cord(f"piping{sign}", path[k] + 0.1085 * (np.cos(a) * up + np.sin(a) * np.array([0, 1.0, 0])), 0.0032, pale, [f"arm{'L' if sign > 0 else 'R'}", f"fore{'L' if sign > 0 else 'R'}"], True, 4, 3))
    return pieces


# --- below the waist -----------------------------------------------------------------------------

# Closes the shorts between the legs, above the notch.
GUSSET = ellipsoid((0, 0, 0.402), (0.085, 0.138, 0.080))
BAND = Trunk((0.40, 0.44, 0.475, 0.52), (0.244, 0.258, 0.266, 0.266), (0.206, 0.219, 0.227, 0.227), (0.0,) * 4)


def legs(path, radii):
    return mirror(tube(path, radii, k=0.03))


def hide(solid, hem, top, thick=0.008, soft=0.006):
    """Hollow trousers cut off at the hem and waist; hem may be a function of the point."""
    low = hem if callable(hem) else (lambda p: hem - p[..., 2])
    return cut(shell(solid, thick), lambda p: -np.maximum(low(p), p[..., 2] - top), k=soft)


def tub(solid, hem, top, thick=0.008, deep=0.045, soft=0.005):
    """The light twin of hide(): hollow only near its openings, so hidden walls take no texture."""
    low = hem if callable(hem) else (lambda p: hem - p[..., 2])
    outer = both(grow(solid, thick), low, lambda p: p[..., 2] - top, k=soft)
    return cut(outer, lambda p: np.maximum(solid(p) + thick, np.minimum(-low(p), top - p[..., 2]) - deep), k=soft)


def leg_ring(solid, sign, z, radius=0.15, center=0.162, count=72):
    ring = np.array([(sign * center + radius * math.cos(a), radius * math.sin(a), z) for a in np.linspace(0, 2 * math.pi, count, endpoint=False)], dtype=np.float32)
    for _ in range(10):
        ring = snap(solid, ring, 2)
        ring[:, 2] = z
    return ring.astype(float)


def crumple(p, seed=9.0):
    return 0.0042 * noise(p * vec(9, 9, 5) + seed) + 0.0026 * np.sin(np.arctan2(p[..., 1], np.abs(p[..., 0]) - 0.14) * 7 + seed) * np.clip((0.41 - p[..., 2]) * 8, 0, 1)


def floral_shorts():
    """Hibiscus board shorts with a tied drawstring."""
    period = 0.45
    cotton = printed("cloth:floral-teal", bpy.data.images.load(str(PRINTS / "floral-shorts.webp")), period, 0.66, weave(330, 0.0007))
    edge = flat("cloth:hem", "#27907f", 0.7)
    rope = flat("cloth:rope", "#fdf6ea", 0.6)
    base = union(legs([(0.098, 0, 0.44), (0.144, -0.002, 0.33), (0.163, -0.004, 0.23)], [0.116, 0.127, 0.131]), ellipsoid((0, 0.008, 0.445), (0.212, 0.180, 0.114)), GUSSET, k=0.045)
    solid = lambda p: base(p) - crumple(p)
    body = sculpt("shorts", hide(solid, 0.246, 0.502), ((-0.33, -0.23, 0.22), (0.33, 0.23, 0.52)), 0.0042, cotton)

    def place(p):
        side = np.sign(p[:, 0]) + (p[:, 0] == 0)
        around = np.arctan2(np.abs(p[:, 0]) - 0.153, -p[:, 1])
        return np.stack([(around * side * 0.1432 + 0.5 * period), p[:, 2] - 0.246], 1)
    print_on(body, place, period)
    outer = grow(solid, 0.007)
    middle = [sweep("rise", surface(outer, [(0.0, side * 0.6, z) for z in np.linspace(0.335, 0.470, 30)], (0, -side, 0))[0].astype(float), 0.0034, edge, sides=6) for side in (-1, 1)]
    pieces = [adorn((body, plain(body, 3000), HIPS), *middle)]
    for sign in (1, -1):
        pieces.append(cord(f"hem{sign}", leg_ring(outer, sign, 0.251), 0.0075, edge, HIPS, True, 5, 3))
    at, axes = frame_at(solid, 0, 0.446)
    knot = at + axes[2] * 0.016
    for sign in (1, -1):
        loop = curve([(0, 0, 0), (0.026, 0.015, 0.008), (0.054, 0.004, 0.012), (0.062, -0.028, 0.012), (0.044, -0.040, 0.012), (0.020, -0.018, 0.010), (0, 0, 0)], 48) * vec(sign, 1, 1)
        tail = curve([(0, 0, 0), (0.009, -0.026, 0.010), (0.013, -0.056, 0.006), (0.020, -0.090, 0.009)], 24) * vec(sign, 1, 1)
        pieces.append(cord(f"loop{sign}", knot + loop @ axes, 0.0074, rope, ["hips"], step=2, sides=7))
        pieces.append(cord(f"tail{sign}", knot + tail @ axes, 0.0074, rope, ["hips"], step=2, sides=7))
    pieces.append((sculpt("knot", ellipsoid(tuple(knot), (0.0135, 0.010, 0.0115)), (tuple(knot - 0.02), tuple(knot + 0.02)), 0.0020, rope), 70, ["hips"]))
    return pieces


def cargo_shorts():
    """Khaki shorts with flap pockets, turn-ups, loops and a buckled belt."""
    khaki = material("cloth:cargo", "#b09a62", mottled(0.74, 9), rough=0.82, bump=weave(300, 0.0010))
    light = material("cloth:cargo-pocket", "#cbb277", mottled(0.78, 10), rough=0.82, bump=weave(300, 0.0010))
    leather = flat("cloth:leather", "#5f3a22", 0.5, mottled(0.70, 16))
    steel = material("metal:buckle", "#ead9bd", mottled(0.90, 14), rough=0.30, metal=0.55)
    thread = flat("cloth:thread", "#7d6c39", 0.7)
    leg = legs([(0.098, 0, 0.44), (0.146, -0.002, 0.33), (0.165, -0.004, 0.23)], [0.124, 0.132, 0.134])
    seat = Trunk((0.30, 0.34, 0.38, 0.42, 0.45, 0.475, 0.52), (0.120, 0.172, 0.215, 0.244, 0.260, 0.266, 0.266), (0.100, 0.140, 0.172, 0.200, 0.218, 0.227, 0.227), (0.0,) * 7)
    base = union(leg, both(seat.field, plane((0, 0, 0.335), (0, 0, -1)), k=0.02), GUSSET, k=0.045)
    fly = lambda p: 0.0030 * smooth(np.abs(p[..., 0] - 0.012), 0.0225, 0.0195) * (p[..., 1] < 0) * smooth(p[..., 2], 0.385, 0.395)
    # The waist is drawn in under the belt: the game bends the two by different amounts, and khaki must not come through.
    waist = lambda p: 0.0075 * smooth(p[..., 2], 0.450, 0.466)
    solid = lambda p: base(p) - crumple(p, 4.0) * smooth(p[..., 2], 0.47, 0.43) - fly(p)
    worn = lambda p: solid(p) + waist(p)
    body = sculpt("shorts", hide(worn, 0.262, 0.516), ((-0.34, -0.27, 0.23), (0.34, 0.27, 0.53)), 0.0042, khaki)
    outer = grow(solid, 0.008)
    seams = [stitches("fly-thread", surface(outer, [(0.030, -0.6, z) for z in np.linspace(0.392, 0.455, 12)], (0, 1, 0))[0], outer, thread)]
    seams.append(stitches("rise", surface(outer, [(0.0, -0.6, z) for z in np.linspace(0.335, 0.385, 8)], (0, 1, 0))[0], outer, thread))
    pieces = [adorn((body, stand_in("shorts", tub(lambda p: base(p) - fly(p) + waist(p), 0.262, 0.516), ((-0.34, -0.27, 0.23), (0.34, 0.27, 0.53)), 0.0065, 3000, khaki), HIPS), *seams)]
    for sign in (1, -1):
        turn_up = both(grow(leg, 0.0170), lambda p: -leg(p) + 0.004, lambda p: np.abs(p[..., 2] - 0.272) - 0.021, lambda p: 0.0015 - sign * p[..., 0], k=0.008)
        low, high = sorted((sign * -0.002, sign * 0.34))
        pieces.append((sculpt("turn-up", turn_up, ((low, -0.20, 0.24), (high, 0.20, 0.31)), 0.0040, khaki), 620, HIPS))
        yaw = sign * 52
        bag = pad("bag", outer, yaw, 0.366, lambda q: rounded((0.052, 0.044), 0.010)(q), 0.020, light, 240, HIPS, size=0.09)
        rim = outline_on(outer, yaw, 0.366, lambda q: rounded((0.045, 0.037), 0.006)(q))
        pieces.append(adorn((bag[0], (reduce(bag[0], 240),), HIPS), stitches("bag-thread", rim, lambda p: outer(p) - 0.0185, thread, closed=True)))
        flap = lambda q: np.maximum(rounded((0.057, 0.024), 0.008)(q), -(q[..., 1] + 0.024) * 0.9 + 0.012 - 0.30 * (0.057 - np.abs(q[..., 0])))
        lid = pad("lid", outer, yaw, 0.398, flap, 0.029, light, 220, HIPS, size=0.09)
        pieces.append(lid)
        hip = curve([(sign * 0.085, -0.6, 0.462), (sign * 0.120, -0.6, 0.436), (sign * 0.190, -0.6, 0.424)], 24)
        pieces[0] = adorn(pieces[0], stitches("hip-thread", surface(outer, hip, (0, 1, 0))[0], outer, thread))
    a = np.linspace(0, 2 * math.pi, 180, endpoint=False)
    belt, _, _, _ = strap("belt", BAND.at(a, np.full(180, 0.487), 0.008), 0.0235, 0.0080, outer, 38, ["hips"], leather, closed=True)
    pieces.append(belt)
    for i, yaw in enumerate((-38, 38, 100, -100, 150, -150)):
        pieces.append(pad(f"loop{i}", outer, yaw, 0.487, lambda q: rounded((0.0125, 0.0290), 0.003)(q), 0.0130, khaki, 70, ["hips"], size=0.04))
    at, axes = frame_at(outer, 0, 0.487)
    pieces.append(buckle("buckle", at + axes[2] * 0.012, axes, (0.049, 0.039), 0.0115, ["hips"], steel, 460))
    return pieces


def disco_flares():
    """Cream flares with gold sequin stripes."""
    cream = material("cloth:flares", "#f6ead6", mottled(0.86, 8), rough=0.72, bump=weave(280, 0.0009))
    gold = material("gloss:sequin", "#ffffff", sequins, rough=0.24, metal=0.45, bump=tilted, coat=0.4)
    piping = flat("cloth:piping", "#d79a22", 0.4)
    base = union(legs([(0.098, 0, 0.44), (0.132, -0.004, 0.33), (0.148, -0.010, 0.22), (0.173, -0.026, 0.075)], [0.114, 0.119, 0.113, 0.151]), ellipsoid((0, 0.008, 0.445), (0.212, 0.180, 0.114)), k=0.045)
    drape_folds = lambda p: 0.0050 * np.sin(np.arctan2(p[..., 1] + 0.02, np.abs(p[..., 0]) - 0.158) * 6 + 0.5) * smooth(p[..., 2], 0.24, 0.10) + 0.0035 * noise(p * vec(8, 8, 5) + 2)
    solid = lambda p: base(p) - drape_folds(p)
    room = ((-0.37, -0.24, 0.07), (0.37, 0.22, 0.52))
    body = sculpt("flares", hide(solid, 0.092, 0.502), room, 0.0044, cream)
    outer = grow(solid, 0.008)
    pieces = [(body, stand_in("flares", tub(solid, 0.092, 0.502), room, 0.0065, 3400, cream), HIPS + ["shinL", "shinR"])]
    for sign in (1, -1):
        bones = ["hips", f"thigh{'L' if sign > 0 else 'R'}", f"shin{'L' if sign > 0 else 'R'}"]
        for i, (top, knee, foot) in enumerate((((0.190, 0.455), (0.232, 0.270), (0.284, 0.104)),)):
            line = curve([(sign * 0.150, -0.6, 0.462), (sign * 0.188, -0.6, 0.340), (sign * 0.196, -0.6, 0.230), (sign * 0.236, -0.6, 0.100)], 60)
            path = surface(outer, line, (0, 1, 0))[0]
            stripe, mid, up, across = strap("stripe", path, 0.0175, 0.0045, outer, 14, bones, gold)
            pieces.append(adorn(stripe, *[sweep("stripe-edge", mid + across * s * 0.0178 + up * 0.0030, 0.0030, piping, sides=6) for s in (1, -1)]))
    a = np.linspace(0, 2 * math.pi, 150, endpoint=False)
    waist = snap(outer, np.stack([0.22 * np.sin(a), -0.18 * np.cos(a), np.full(150, 0.462)], 1), 8)
    pieces.append(strap("waistband", waist, 0.017, 0.0050, outer, 30, ["hips"], cream, closed=True)[0])
    return pieces


BELT = Trunk((0.40, 0.44, 0.475, 0.53), (0.258, 0.264, 0.266, 0.264), (0.219, 0.225, 0.227, 0.225), (0.0,) * 4)


def belt_line(tilt=0.0, z=0.482, extra=0.0, count=180):
    a = np.linspace(0, 2 * math.pi, count, endpoint=False)
    return BELT.at(a, z + tilt * np.sin(a), extra)


def fanny_pack():
    """A coral pouch slung to one side, with a fat zip."""
    nylon = material("cloth:secondary", "#fb6a45", mottled(0.84, 8), rough=0.55, bump=weave(260, 0.0007))
    webbing = flat("cloth:webbing-black", "#2c2b2d", 0.7, mottled(0.80, 12), bump=weave(420, 0.0010))
    brass = material("metal:brass", "#f3b62c", mottled(0.85, 18), rough=0.26, metal=0.75)
    dark = flat("gloss:clip", "#2b2f33", 0.35, mottled(0.9, 20))
    pieces = [strap("belt", belt_line(-0.010, 0.480), 0.0185, 0.0070, BELT.field, 36, ["hips"], webbing, closed=True)[0]]
    at, axes = frame_at(BELT.field, 12, 0.448)
    turn = axes.astype(np.float32)
    local = lambda p: (p - at.astype(np.float32)) @ turn.T

    def pouch(p):
        q = local(p)
        half_moon = np.maximum(np.sqrt((q[..., 0] / 0.138) ** 2 + (np.minimum(q[..., 1] - 0.030, 0) / 0.098) ** 2) - 1, 0) * 0.098 + np.minimum(np.sqrt((q[..., 0] / 0.138) ** 2 + (np.minimum(q[..., 1] - 0.030, 0) / 0.098) ** 2) - 1, 0) * 0.098
        flat_side = both(lambda _: half_moon, lambda _: q[..., 1] - 0.056 + 0.9 * q[..., 0] ** 2, lambda _: BELT.field(p) - 0.074 + 1.1 * q[..., 0] ** 2, lambda _: -BELT.field(p) - 0.004, k=0.036)(q)
        wings = both(lambda _: rounded((0.185, 0.034 ), 0.012)(q + vec(0, -0.022, 0)) + 0.16 * np.maximum(np.abs(q[..., 0]) - 0.11, 0), lambda _: BELT.field(p) - 0.0125, lambda _: -BELT.field(p) - 0.003, k=0.006)(q)
        return smin(flat_side, wings, 0.012)
    seam = lambda p: 0.0035 * np.exp(-((local(p)[..., 1] - 0.050 + 0.9 * local(p)[..., 0] ** 2) / 0.0028) ** 2) * (BELT.field(p) > 0.02)
    body = lambda p: pouch(p) + seam(p) - 0.0022 * noise(p * 13)
    size = np.array([0.24, 0.20, 0.13])
    bag = sculpt("pouch", body, (tuple(at - size), tuple(at + size)), 0.0036, nylon)
    x = np.linspace(-0.102, 0.102, 70)
    start = at + x[:, None] * axes[0] + (0.0245 - 0.9 * x ** 2)[:, None] * axes[1] + 0.30 * axes[2]
    line, normals = surface(pouch, start, -axes[2])
    slot = sweep("slot", line + normals * 0.0005, 0.0098, dark, sides=8, flat=0.35, normals=normals)
    welt = flat("cloth:welt", "#c4472c", 0.5)
    ring = contour(lambda q: pouch(at + (np.concatenate([q * 0.2, np.full(q.shape[:-1] + (1,), 0.030)], -1)) @ axes), 110) * 0.2
    ring = snap(pouch, at + ring[:, :1] * axes[0] + ring[:, 1:] * axes[1] + 0.030 * axes[2], 10).astype(float)
    pieces.append(adorn((bag, (reduce(bag, 1900),), ["hips"]), slot, sweep("welt", ring, 0.0036, welt, sides=6, closed=True)))
    pieces.append(zipper("zip", line + normals * 0.0022, nearest(line, normals), ["hips"], 0.0085, 0.030, size=0.62, tape="#1f1f22", teeth="#4b4c50"))
    k = 9
    out = normals[k].astype(float)
    along = unit((line[k + 2] - line[k - 2]).astype(float))
    pull = union(box((0, 0, 0.006), (0.0095, 0.0075, 0.0055), 0.003), cut(box((0, -0.026, 0.004), (0.0078, 0.0185, 0.0030), 0.0028), box((0, -0.034, 0.004), (0.0036, 0.0065, 0.02), 0.002), k=0.002), k=0.003)
    pieces.append((placed("pull", pull, ((-0.015, -0.05, -0.006), (0.015, 0.012, 0.016)), 0.0014, brass, line[k] + out * 0.004, np.stack([along, np.cross(out, along), out])), 220, ["hips"]))
    at2, axes2 = frame_at(BELT.field, -42, 0.480)
    pieces.append((placed("clip", box((0, 0, 0.008), (0.017, 0.0225, 0.0065), 0.005), ((-0.022, -0.028, -0.002), (0.022, 0.028, 0.02)), 0.0024, dark, at2 + axes2[2] * 0.004, axes2), 90, ["hips"]))
    return pieces


def tool_belt():
    """A leather belt carrying a hammer, a wrench, a screwdriver, a pencil and a tape."""
    leather = flat("cloth:leather", "#8a5630", 0.55, mottled(0.66, 14), bump=lambda n: (n("ShaderNodeTexNoise", {"Vector": coords(n), "Scale": 60.0, "Detail": 3.0}).outputs[0], 0.0012))
    pouch_skin = flat("cloth:hide", "#b57a45", 0.6, mottled(0.70, 14), bump=lambda n: (n("ShaderNodeTexNoise", {"Vector": coords(n), "Scale": 60.0, "Detail": 3.0}).outputs[0], 0.0012))
    thread = flat("cloth:thread", "#f0d2a0", 0.7)
    brass = material("metal:brass", "#f3b62c", mottled(0.85, 18), rough=0.26, metal=0.75)
    steel = material("metal:steel", "#c9d0d4", mottled(0.86, 14), rough=0.26, metal=0.85)
    wood = material("wood:handle", "#d79a52", mottled(0.72, 12), rough=0.5)
    red, yellow, teal = flat("gloss:grip", "#e8492f", 0.35), flat("gloss:tape-case", "#ffc92e", 0.35), flat("gloss:teal", "#0b8f9c", 0.35)
    belt, path, up, across = strap("belt", belt_line(0.0, 0.480), 0.0215, 0.0080, BELT.field, 38, ["hips"], leather, closed=True)
    pieces = [adorn(belt, *[stitches(f"belt-thread{s}", path + across * s * 0.0165, lambda p: BELT.field(p) - 0.0075, thread, 0.0125, 0.0042, closed=True) for s in (1, -1)])]
    at, axes = frame_at(BELT.field, 0, 0.480)
    pieces.append(buckle("buckle", at + axes[2] * 0.012, axes, (0.042, 0.035), 0.0110, ["hips"], brass, 420))

    def bag(yaw, height, wide, tall, deep, name):
        mouth = lambda q: rounded((wide, tall), 0.018)(q)
        body = pad(name, BELT.field, yaw, height, mouth, lambda q: deep * (1 - 0.28 * (q[..., 1] + tall) / (2 * tall)), pouch_skin, 380, ["hips"], size=0.10, cell=0.0032, soft=0.014)
        at, axes = frame_at(BELT.field, yaw, height)
        ring = contour(lambda q: rounded((wide - 0.010, tall - 0.010), 0.010)(np.concatenate([q * 0.09, np.zeros(q.shape[:-1] + (1,))], -1)), 60) * 0.09
        face = lambda p: BELT.field(p) - deep * (1 - 0.28 * (p[..., 2] - height + tall) / (2 * tall))
        hung = surface(face, at + ring[:, :1] * axes[0] + ring[:, 1:] * axes[1] + 0.12 * axes[2], -axes[2])[0].astype(float)
        return adorn((body[0], (reduce(body[0], 380),), ["hips"]), stitches(name + "-thread", hung, face, thread, 0.0125, 0.0042, closed=True))
    pieces += [bag(-62, 0.432, 0.062, 0.055, 0.046, "pouch-right"), bag(48, 0.436, 0.046, 0.048, 0.040, "pouch-left")]

    def tool(name, yaw, height, out, tilt, parts):
        at, axes = frame_at(BELT.field, yaw, height, tilt=tilt)
        made = []
        for i, (field, bounds, mat, faces) in enumerate(parts):
            made.append((placed(f"{name}{i}", field, bounds, 0.0024, mat, at + axes[2] * out, axes), faces, ["hips"]))
        return made
    hammer_head = union(cylinder((-0.026, 0.074, 0), 0.0165, 0.016, 0.004, (0, 90, 0)), box((0.0, 0.074, 0), (0.016, 0.0125, 0.0125), 0.004), cone((0.012, 0.074, 0.004), (0.048, 0.060, 0.006), 0.0095, 0.0045), k=0.006)
    pieces += tool("hammer", 82, 0.470, 0.024, -6, [(cone((0, -0.115, 0), (0, 0.072, 0), 0.0125, 0.0100), ((-0.02, -0.135, -0.02), (0.02, 0.09, 0.02)), wood, 130), (hammer_head, ((-0.05, 0.045, -0.024), (0.06, 0.10, 0.024)), steel, 260)])
    pieces += tool("hammer-loop", 82, 0.452, 0.0, 0, [(both(lambda p: torus((0, 0, 0.022), 0.0215, 0.0040, (90, 0, 0), (1.0, 1.0))(p * vec(1, 1, 1)), lambda p: np.abs(p[..., 1]) - 0.016, k=0.002), ((-0.03, -0.02, -0.004), (0.03, 0.02, 0.05)), leather, 90)])
    wrench = cut(union(cone((0, -0.05, 0), (0, 0.055, 0), 0.0085, 0.0085), cylinder((0, 0.074, 0), 0.0205, 0.0065, 0.003), k=0.010), box((0.004, 0.090, 0), (0.0088, 0.0180, 0.02), 0.001, (0, 0, 14)), k=0.002)
    flat_wrench = both(wrench, lambda p: np.abs(p[..., 2]) - 0.0062, k=0.003)
    pieces += tool("wrench", -74, 0.470, 0.022, 7, [(flat_wrench, ((-0.026, -0.06, -0.01), (0.026, 0.105, 0.01)), steel, 260)])
    grooves = lambda p: cone((0, 0.016, 0), (0, 0.062, 0), 0.0125, 0.0105)(p) + 0.0012 * np.cos(np.arctan2(p[..., 0], p[..., 2]) * 8)
    pieces += tool("driver", -50, 0.474, 0.022, -5, [(grooves, ((-0.018, 0.0, -0.018), (0.018, 0.08, 0.018)), red, 150), (cone((0, -0.03, 0), (0, 0.010, 0), 0.0045, 0.0045), ((-0.008, -0.04, -0.008), (0.008, 0.02, 0.008)), steel, 40)])
    pieces += tool("pencil", 40, 0.476, 0.018, -7, [(cone((0, -0.03, 0), (0, 0.048, 0), 0.0065, 0.0065), ((-0.01, -0.04, -0.01), (0.01, 0.06, 0.01)), teal, 60), (cone((0, 0.052, 0), (0, 0.070, 0), 0.0060, 0.0012), ((-0.01, 0.044, -0.01), (0.01, 0.075, 0.01)), wood, 40)])
    case = union(cylinder((0, 0, 0), 0.036, 0.0160, 0.006), box((0.012, -0.020, 0), (0.028, 0.0155, 0.0160), 0.006), k=0.006)
    pieces += tool("tape", 27, 0.432, 0.024, 0, [(case, ((-0.045, -0.045, -0.022), (0.05, 0.045, 0.022)), yellow, 300), (cylinder((0, 0, 0.0165), 0.0190, 0.0022, 0.001), ((-0.024, -0.024, 0.010), (0.024, 0.024, 0.022)), steel, 70)])
    return pieces


def grass_skirt():
    """Two layers of raffia under a braided band with plumeria."""
    image = np.linspace(0, 1, 128)[:, None, None]
    ramp = hexes("#5f9a34") * (1 - image) + hexes("#c9c55a") * image
    streak = 1 - 0.22 * np.random.default_rng(3).random((1, 128, 1))
    raffia = printed("cloth:grass", picture("raffia", np.clip(ramp * streak, 0, 1)), 1.0, 0.75, lambda n: (n("ShaderNodeTexNoise", {"Vector": coords(n), "Scale": 40.0}).outputs[0], 0.0008), 0.80)
    under = flat("cloth:under", "#3f6f2c", 0.85)
    twine = flat("cloth:twine", "#d9b368", 0.8, mottled(0.72, 24))
    rng = np.random.default_rng(11)
    a, v = np.linspace(0, 2 * math.pi, 96, endpoint=False)[None], np.linspace(1, 0, 24)[:, None]
    z = 0.492 - 0.200 * v
    pleated = 0.004 * np.sin(a * 24)
    liner = np.stack(np.broadcast_arrays((0.240 + 0.036 * v + pleated) * np.sin(a), -(0.204 + 0.034 * v + pleated) * np.cos(a), z), -1)
    pieces = [cloth("liner", liner, (4, 26), HIPS, [under])]
    verts, faces, uvs, thin, thin_faces = [], [], [], [], []
    for layer, (count, long, flare, inset) in enumerate(((44, 0.236, 0.074, 0.0), (44, 0.200, 0.092, 0.009))):
        for i in range(count):
            angle = 2 * math.pi * (i + 0.5 * layer + rng.uniform(-0.25, 0.25)) / count
            out = np.array([math.sin(angle), -math.cos(angle), 0])
            side = np.array([math.cos(angle), math.sin(angle), 0])
            root = np.array([(0.246 + inset) * math.sin(angle), -(0.210 + inset) * math.cos(angle), 0.490])
            reach, spread, sway = long * rng.uniform(0.86, 1.06), flare * rng.uniform(0.8, 1.25), rng.uniform(-0.030, 0.030)
            yaw = rng.uniform(-0.45, 0.45)
            across = side * math.cos(yaw) + out * math.sin(yaw)
            for store, index, rows, cols in ((verts, faces, 14, 7), (thin, thin_faces, 5, 3)):
                t, u = np.linspace(0, 1, rows)[:, None], np.linspace(1, -1, cols)[None]
                wide = 0.0205 * np.minimum(1, (1.03 - t) / 0.42) ** 0.75
                spine = root - np.array([0, 0, 1.0]) * reach * t[..., None] + out * (spread * t ** 1.5)[..., None] + side * (sway * t ** 2)[..., None]
                grid = spine + across * (u * wide)[..., None] - out * (0.30 * np.abs(u) * wide)[..., None]
                base = sum(len(s) for s in store)
                store.append(grid.reshape(-1, 3))
                index.append(quads(rows, cols, False, base))
                if store is verts:
                    uvs.append(corners(np.stack(np.broadcast_arrays(u * 0.12 + rng.uniform(0.2, 0.8), 0.02 + 0.96 * t ** 0.8), -1), False))
    pieces.append((weave_mesh("grass", np.concatenate(verts), np.concatenate(faces), [raffia], None, np.concatenate(uvs)), (weave_mesh("grass.low", np.concatenate(thin), np.concatenate(thin_faces), [raffia]),), HIPS))
    count = 420
    a = np.linspace(0, 2 * math.pi, count, endpoint=False)
    plaits = []
    for k in range(3):
        phase = a * 30 + k * 2 * math.pi / 3
        plaits.append(sweep(f"plait{k}", BELT.at(a, 0.486 + 0.0115 * np.sin(phase), 0.006 + 0.0055 * np.sin(phase * 2)), 0.0088, twine, sides=8, closed=True))
    ring = BELT.at(a[::12], np.full(35, 0.486), 0.004)
    low = sweep("band.low", ring, 0.0185, twine, sides=6, closed=True, flat=0.62, normals=unit(ring * vec(1, 1, 0)))
    pieces.append((join("band", plaits), (low,), ["hips"]))
    for i, (yaw, size, kind) in enumerate(((22, 0.058, "pink"), (40, 0.046, "yellow"), (5, 0.043, "yellow"))):
        pieces.append(plumeria(f"flower{i}", BELT.field, yaw, 0.482, size, kind, ["hips"], i * 25))
    return pieces


def plumeria(name, shape, yaw, height, size, kind, bones, spin=0):
    """Five overlapping petals round a warm throat."""
    rim, throat_tint = {"pink": ("#f2679f", "#ffcf4a"), "yellow": ("#fff0c0", "#ffc22e")}[kind]
    side = 128
    y = np.linspace(0, 1, side)[:, None, None]
    mix = np.clip((y - 0.12) / 0.45, 0, 1) ** 0.8
    image = bpy.data.images.get("petal-" + kind) or picture("petal-" + kind, np.repeat(hexes(throat_tint) * (1 - mix) + hexes(rim) * mix, side, 1))
    petal = printed("cloth:petal-" + kind, image, 1.0, 0.5, lambda n: (n("ShaderNodeTexNoise", {"Vector": coords(n), "Scale": 60.0}).outputs[0], 0.0005), 0.95)
    at, axes = frame_at(shape, yaw, height)
    verts, faces, uvs, thin, thin_faces = [], [], [], [], []
    for k in range(5):
        a = math.radians(spin) + k * 2 * math.pi / 5
        out, across = np.array([math.cos(a), math.sin(a), 0]), np.array([-math.sin(a), math.cos(a), 0])
        for store, index, rows, cols in ((verts, faces, 14, 11), (thin, thin_faces, 8, 6)):
            t, u = np.linspace(0.04, 1, rows)[:, None], np.linspace(-1, 1, cols)[None]
            wide = size * 0.50 * np.sin(math.pi * np.clip(t, 0, 0.985) ** 1.35 * 0.96 + 0.06) ** 0.62
            rise = 0.016 + size * (0.30 * t - 0.26 * t ** 2.4 + 0.14 * u * np.sin(math.pi * t) + 0.05 * u ** 2)
            grid = out * (t * size)[..., None] + across * (u * wide)[..., None] + np.array([0, 0, 1.0]) * rise[..., None]
            base = sum(len(s) for s in store)
            store.append(grid.reshape(-1, 3) @ axes + at)
            index.append(quads(rows, cols, False, base, True))
            if store is verts:
                uvs.append(corners(np.stack(np.broadcast_arrays(u * 0.45 + 0.5, t * 0.97 + 0.01), -1), False)[:, :].reshape(-1, 4, 2)[:, ::-1].reshape(-1, 2))
    high = weave_mesh(name, np.concatenate(verts), np.concatenate(faces), [petal], None, np.concatenate(uvs))
    return high, (weave_mesh(name + ".low", np.concatenate(thin), np.concatenate(thin_faces), [petal]),), bones


def wear(name, make, size=512, limit=None, view=(24, 14)):
    return lambda: deke.dress(name, make(), size, limit, view)


TARGETS = {
    "peel-jacket": wear("peel-jacket", peel_jacket, 896, view=(16, 6)),
    "plaid-shirt": wear("plaid-shirt", plaid_shirt, 1024),
    "pirate-stripes": wear("pirate-stripes", pirate_stripes, 1024, sash_limit),
    "disco-jacket": wear("disco-jacket", disco_jacket, 800, view=(16, 6)),
    "explorer-vest": wear("explorer-vest", explorer_vest, 1024),
    "fringe-vest": wear("fringe-vest", fringe_vest, 1024),
    "broker-vest": wear("broker-vest", broker_vest, 1024),
    "life-vest": wear("life-vest", life_vest),
    "floral-shirt": wear("floral-shirt", floral_shirt, 1024),
    "cedar-hoodie": wear("cedar-hoodie", cedar_hoodie, 1024),
    "robot-chest": wear("robot-chest", robot_chest, 1024),
    "floral-shorts": wear("floral-shorts", floral_shorts, 1024),
    "cargo-shorts": wear("cargo-shorts", cargo_shorts, 1024),
    "disco-flares": wear("disco-flares", disco_flares, 1024),
    "fanny-pack": wear("fanny-pack", fanny_pack),
    "tool-belt": wear("tool-belt", tool_belt),
    "grass-skirt": wear("grass-skirt", grass_skirt),
}
