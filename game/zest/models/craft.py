"""Watercraft. Every hull shares one footprint, seat, grips and footwells, so handling and Deke's pose never change."""
import math
from functools import lru_cache

import numpy as np

from kit import *

# Shared fit, in Blender space. The rider pose in render/deke.js repeats these numbers.
GRIP = (0.355, -0.170, 1.075)
FOOT = (0.265, 0.100, 0.470)
SEAT = (0, 0.260, 0.720)
RAIL = 0.405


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
    return np.where(y < 0.10, (0.10 - y) / (0.10 - FRONT), (y - 0.10) / (BACK - 0.10)), np.where(y < 0.10, 2.8, 3.6)


def outline(y):
    """Half-width of the hull at the rail: a blunt egg nose and a rounder square stern."""
    t, q = reach(y)
    return 0.555 * np.clip(1 - np.clip(t, 0, 1) ** q, 0, 1) ** (1 / q) * (1 - 0.13 * np.clip(y - 0.10, 0, 1))


def rail(y):
    """The rail dips amidships and lifts toward both ends, most at the nose."""
    return RAIL + 0.232 * smooth(-y, -0.15, 1.0) + 0.075 * smooth(y, 0.20, 0.92)


def hull_field(p, strakes=0.016):
    """Everything below the rail: one egg, with soft strakes that leave the nose and sweep down to the keel."""
    y = p[..., 1]
    t, q = reach(y)
    x = np.abs(p[..., 0]) / (0.555 * (1 - 0.13 * np.clip(y - 0.10, 0, 1)))
    z = np.clip(rail(y) - p[..., 2], 0, 2) / RAIL
    cross = (x ** 2.6 + z ** 2.6) ** (1 / 2.6)
    egg = (cross ** q + t ** q) ** (1 / q) - 1
    flow = 2.3 * np.arctan2(z, x + 1e-4) / (math.pi / 2) - 1.15 * (y - FRONT) / (BACK - FRONT) + 1.0
    step = flow - np.floor(flow)
    strake = strakes * step * (1 - smooth(step, 0.80, 1.0)) * np.clip(z * 5, 0, 1) * np.clip((1 - t) * 5, 0, 1)
    stem = 0.010 * np.exp(-(p[..., 0] / 0.030) ** 4) * np.clip(z * 4, 0, 1)
    return np.maximum(egg * 0.45 - np.maximum(strake, stem), p[..., 2] - rail(y))


# --- bodies --------------------------------------------------------------------------------------

def landscape(columns, stations):
    """A smooth deck height over (y, share of the beam), from rows of heights at stations along the hull."""
    from scipy.interpolate import Akima1DInterpolator
    ys, rows = np.array([s[0] for s in stations]), np.array([s[1:] for s in stations], dtype=float)
    columns = np.array(columns, dtype=float)
    fine_y, fine_s = np.linspace(FRONT, BACK, 200), np.linspace(0, 1, 90)
    grid = Akima1DInterpolator(ys, rows, axis=0, method="makima")(np.clip(fine_y, ys[0], ys[-1]))
    both_sides = np.concatenate([grid[:, :0:-1], grid], 1)
    grid = Akima1DInterpolator(np.concatenate([-columns[:0:-1], columns]), both_sides, axis=1, method="makima")(fine_s)
    rise, lean = np.gradient(grid, fine_y, fine_s)
    lean = lean / np.maximum(outline(fine_y), 0.08)[:, None]
    slope = np.sqrt(1 + np.clip(rise, -3, 3) ** 2 + np.clip(lean, -3, 3) ** 2)

    def top(p):
        y = p[..., 1]
        at = (y - FRONT) / (BACK - FRONT) * 199, np.clip(np.abs(p[..., 0]) / np.maximum(outline(y), 0.01), 0, 1) * 89
        return sample(grid, *at), sample(slope, *at)
    return top


@lru_cache
def footprint():
    """Distance outside the hull outline, seen from above."""
    from scipy.spatial import cKDTree
    xs, ys = np.arange(0, 0.90, 0.005), np.arange(-1.30, 1.30, 0.005)
    grid = np.stack(np.meshgrid(xs, ys, indexing="ij"), -1)
    away = cKDTree(loop(0, 0, 3000)[:, :2]).query(grid.reshape(-1, 2))[0].reshape(grid.shape[:2])
    signed = np.where(grid[..., 0] < outline(grid[..., 1]), -away, away)
    return lambda p: sample(signed, np.abs(p[..., 0]) / 0.005, (p[..., 1] + 1.30) / 0.005)


def sample(table, i, j):
    """Bilinear lookup that holds the border value outside the table."""
    from scipy.ndimage import map_coordinates
    return map_coordinates(table, [np.ravel(i), np.ravel(j)], order=1, mode="nearest").reshape(np.shape(i)).astype(np.float32)


def decked(top, tuck=0.22, inset=0.018, k=0.06):
    """The body above the rail: a landscape cut to the hull outline, its walls leaning in by tuck."""
    def field(p):
        y, z = p[..., 1], p[..., 2]
        height, slope = top(p)
        wall = footprint()(p) + inset + tuck * np.clip(z - rail(y), 0, 1)
        return np.maximum(-smin(-(z - height) / slope, -wall, k), rail(y) - 0.02 - z)
    return field


def well_field(p):
    """Room for boots on both sides of the seat."""
    side = np.abs(p[..., 0]) - 0.295
    d = np.stack([np.abs(side) - 0.090, np.abs(p[..., 1] - 0.13) - 0.20, 0.498 - p[..., 2]], -1)
    return length(np.maximum(d, 0)) + np.minimum(d.max(-1), 0) - 0.03


def loop(out=0.0, up=0.0, count=220):
    """The rail line all the way round, evenly spaced, pushed outward and up; out and up may be functions of y."""
    half = np.sin(np.linspace(0, math.pi / 2, 160)) ** 1.6
    ys = np.concatenate([0.1 - (0.1 - FRONT) * half[::-1], 0.1 + (BACK - 0.1) * half[1:]])
    side = np.stack([outline(ys), ys], 1)
    path = np.concatenate([side, (side * [-1, 1])[::-1][1:-1]])
    path = even(path, count)
    ahead = np.roll(path, -1, 0) - np.roll(path, 1, 0)
    outward = np.stack([ahead[:, 1], -ahead[:, 0]], 1) / np.linalg.norm(ahead, axis=1, keepdims=True)
    y = path[:, 1]
    push = out(y) if callable(out) else out
    lift = up(y) if callable(up) else up
    flat = path + outward * np.reshape(push * np.ones(count), (-1, 1))
    return np.column_stack([flat, rail(y) + lift])


def even(path, count):
    """Resample a closed line to equal steps."""
    ends = np.concatenate([path, path[:1]])
    along = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(ends, axis=0), axis=1))])
    want = np.linspace(0, along[-1], count, endpoint=False)
    return np.stack([np.interp(want, along, ends[:, k]) for k in range(path.shape[1])], 1)


def molding(name, path, wide, tall, mat, sides=14, power=3.0, coarse=70, ring=True):
    """A soft-cornered strip along a path round the hull, wide outward and tall upward; returns (high, low)."""
    path, tall = np.asarray(path, dtype=float), np.broadcast_to(tall, (len(path),)).astype(float)

    def build(label, path, tall, sides):
        count = len(path)
        ahead = np.roll(path, -1, 0) - np.roll(path, 1, 0)
        if not ring:
            ahead[0], ahead[-1] = path[1] - path[0], path[-1] - path[-2]
        out = np.stack([ahead[:, 1], -ahead[:, 0], 0 * ahead[:, 0]], 1)
        out /= np.linalg.norm(out, axis=1, keepdims=True)
        inward = np.einsum("ij,ij->", out, path * [1, 1, 0]) < 0
        out = -out if inward else out
        a = np.linspace(0, 2 * math.pi, sides, endpoint=False) + math.pi / sides
        c, s = np.cos(a), np.sin(a)
        r = (np.abs(c) ** power + np.abs(s) ** power) ** (-1 / power)
        verts = path[:, None] + out[:, None] * (r * c * wide)[None, :, None] + np.array([0, 0, 1.0]) * (tall[:, None] * r * s)[..., None]
        faces = [(i * sides + j, (i + 1) % count * sides + j, (i + 1) % count * sides + (j + 1) % sides, i * sides + (j + 1) % sides) for i in range(count if ring else count - 1) for j in range(sides)]
        if not ring:
            faces += [tuple(range(sides)), tuple((count - 1) * sides + j for j in range(sides))[::-1]]
        if inward:
            faces = [f[::-1] for f in faces]
        obj = add(label, verts.reshape(-1, 3), faces, mat)
        obj["cord"] = True
        return obj
    if ring:
        short, thin = even(path, coarse), np.full(coarse, tall[0])
    else:
        pick = np.linspace(0, len(path) - 1, coarse).round().astype(int)
        short, thin = path[pick], tall[pick]
    low = build(name + ".low", short, thin, 8)
    low.hide_render = True
    return build(name, path, tall, sides), low


# --- inlays --------------------------------------------------------------------------------------
# An inlay is a flat drawing (a 2D field and its bounds) projected onto a body. Its points keep the
# drawing's coordinates and their distance from the edge, so materials can shade across them.

def closed(points, count=160, smooth_line=True):
    """A drawing bounded by a line through these points."""
    line = curve(points, count, closed=True) if smooth_line else np.asarray(points, dtype=float)
    a, b = line, np.roll(line, -1, 0)

    def field(p):
        q = p.reshape(-1, 2)
        best, inside = np.full(len(q), 1e9), np.zeros(len(q), dtype=bool)
        for (ax, ay), (bx, by) in zip(a, b):
            dx, dy = bx - ax, by - ay
            t = np.clip(((q[:, 0] - ax) * dx + (q[:, 1] - ay) * dy) / (dx * dx + dy * dy + 1e-12), 0, 1)
            best = np.minimum(best, (q[:, 0] - ax - t * dx) ** 2 + (q[:, 1] - ay - t * dy) ** 2)
            crosses = (ay > q[:, 1]) != (by > q[:, 1])
            inside ^= crosses & (q[:, 0] < dx * (q[:, 1] - ay) / (dy if dy else 1e-12) + ax)
        return (np.sqrt(best) * np.where(inside, -1, 1)).reshape(p.shape[:-1])
    return field, (line.min(0), line.max(0))


def ellipse(x, y, long, tall, turn=0.0):
    a = np.linspace(0, 2 * math.pi, 48, endpoint=False)
    c, s = math.cos(math.radians(turn)), math.sin(math.radians(turn))
    return closed(np.stack([x + long * np.cos(a) * c - tall * np.sin(a) * s, y + long * np.cos(a) * s + tall * np.sin(a) * c], 1), smooth_line=False)


def stroke(points, widths, count=60):
    """A drawing of one line whose half width runs along the points."""
    line = curve(points, count)
    radii = np.interp(np.linspace(0, 1, count), np.linspace(0, 1, len(widths)), widths) if np.ndim(widths) else np.full(count, widths)

    def field(p):
        best = np.full(p.shape[:-1], 1e9)
        for i in range(count - 1):
            a, d = line[i], line[i + 1] - line[i]
            t = np.clip(((p - a) @ d) / (d @ d + 1e-12), 0, 1)
            best = np.minimum(best, np.hypot(*np.moveaxis(p - a - t[..., None] * d, -1, 0)) - (radii[i] + (radii[i + 1] - radii[i]) * t))
        return best
    wide = max(radii)
    return field, (line.min(0) - wide, line.max(0) + wide)


def less(drawing, *holes):
    """A drawing with others taken out of it."""
    holes = [hole[0] for hole in holes]
    kept = cut(drawing[0], *holes)
    if hasattr(drawing[0], "whole"):
        kept.whole = cut(drawing[0].whole, *holes)
    return kept, drawing[1]


def within(drawing, low, high):
    """Keep the part of a drawing between two stations; the cut ends stay square so halves can meet, a hair past the middle."""
    field, (a, b) = drawing
    kept = both(field, lambda p: np.maximum(low - p[..., 0], p[..., 0] - high))
    kept.whole = getattr(field, "whole", field)
    return kept, (np.maximum(a, [low, a[1]]), np.minimum(b, [high, b[1]]))


def tiles(drawing, step, rings, simple=0.0):
    """Triangulate a drawing: points, faces and each point's distance from the edge."""
    from scipy.spatial import Delaunay, cKDTree
    from skimage.measure import approximate_polygon, find_contours
    field, (low, high) = drawing
    pad = 0.02 * max(np.subtract(high, low))
    cell = max(np.subtract(high, low)) / 420
    axes = [np.arange(low[k] - pad - 2 * cell, high[k] + pad + 3 * cell, cell) for k in (0, 1)]
    grid = np.stack(np.meshgrid(*axes, indexing="ij"), -1)
    values = field(grid)
    lines = [np.asarray(c)[:-1] * cell + [axes[0][0], axes[1][0]] for c in find_contours(values, 0) if len(c) > 12]
    dense = np.concatenate([even(line, max(int(len(line) / 2), 12)) for line in lines])
    edge = cKDTree(dense)
    outer = []
    for line in lines:
        if simple:
            line = approximate_polygon(np.concatenate([line, line[:1]]), simple)
            spans = [np.linspace(a, b, max(1, math.ceil(np.linalg.norm(b - a) / step)), endpoint=False) for a, b in zip(line[:-1], line[1:])]
            line = np.concatenate(spans)
        else:
            line = even(line, max(8, int(np.linalg.norm(np.diff(line, axis=0), axis=1).sum() / step)))
        outer.append(line)
    points, inner = [np.concatenate(outer)], []
    for ring in rings:
        for line in outer:
            ahead = np.roll(line, -1, 0) - np.roll(line, 1, 0)
            side = np.stack([-ahead[:, 1], ahead[:, 0]], 1) / np.maximum(np.linalg.norm(ahead, axis=1, keepdims=True), 1e-9) * ring
            for moved in (line + side, line - side):
                keep = (field(moved) < 0) & (edge.query(moved)[0] > ring * 0.93)
                inner.append(moved[keep])
    rows = np.arange(low[1], high[1], step * 0.866)
    lattice = np.concatenate([np.stack([np.arange(low[0], high[0], step) + step / 2 * (i % 2), np.full(len(np.arange(low[0], high[0], step)), v)], 1) for i, v in enumerate(rows)])
    keep = (field(lattice) < 0) & (edge.query(lattice)[0] > (max(rings) if rings else 0) + step * 0.55)
    points = np.concatenate(points + inner + [lattice[keep]])
    mesh = Delaunay(points).simplices
    middle = points[mesh].mean(1)
    mesh = mesh[field(middle) < 0]
    depth = edge.query(points)[0]
    depth[:sum(len(line) for line in outer)] = 0
    return points, mesh, depth


def drape(field, origins, direction, reach=None):
    """Where rays land; those that clear the gunwale and fall past reach are lowered until they catch its edge."""
    hits, normals = surface(field, origins, direction)
    if reach is None:
        return hits, normals
    origins, direction = np.array(origins, dtype=float), np.broadcast_to(direction, origins.shape)
    for _ in range(60):
        lost = np.linalg.norm(hits - origins, axis=1) > reach
        if not lost.any():
            break
        origins[lost, 2] -= 0.004
        hits[lost], normals[lost] = surface(field, origins[lost], direction[lost])
    return hits, normals


def inlay(name, drawing, place, field, mat, lift=0.008, edge=0.012, crown=0.0, fine=0.011, coarse=0.055, sink=0.006, simple=0.0035, skirt=0.0):
    """Drape a drawing over a body as a raised panel; place(points) gives ray origins and directions. Returns (high, low).
    skirt closes the light one's rim down into the body, for panels seen edge on."""
    def build(label, step, rings, simple):
        points, faces, depth = tiles(drawing, step, rings, simple)
        hits, normals = drape(field, *place(points), getattr(place, "reach", None))
        depth = np.clip(-drawing[0].whole(points), 0, None) if hasattr(drawing[0], "whole") else depth
        # The light body strays a few millimetres from the real one, so light inlays never dip under it.
        under, round_off = (lift - 0.003, 0) if simple else (-sink, 1)
        rise = lift * np.sqrt(1 - round_off * (1 - np.clip(depth / edge, 0, 1)) ** 2) + crown * (1 - (1 - depth / max(depth.max(), 1e-6)) ** 2)
        rise[depth == 0] = under
        verts = hits + normals * rise[:, None]
        across = np.cross(verts[faces[:, 1]] - verts[faces[:, 0]], verts[faces[:, 2]] - verts[faces[:, 0]])
        wrong = np.einsum("ij,ij->i", across, normals[faces].sum(1)) < 0
        faces = np.where(wrong[:, None], faces[:, ::-1], faces)
        if simple and skirt:
            sides = np.concatenate([faces[:, [0, 1]], faces[:, [1, 2]], faces[:, [2, 0]]])
            whole = {(a, b) for a, b in sides.tolist()}
            a, b = np.array([(a, b) for a, b in sides.tolist() if (b, a) not in whole]).T
            rim, hem = np.unique(a, return_inverse=True)
            c, d = len(verts) + hem, len(verts) + np.searchsorted(rim, b)
            faces = np.concatenate([faces, np.column_stack([b, a, c]), np.column_stack([b, c, d])])
            verts = np.concatenate([verts, hits[rim] - normals[rim] * skirt])
            points, depth = np.concatenate([points, points[rim]]), np.concatenate([depth, depth[rim]])
        obj = add(label, verts, faces, mat)
        keep(obj, points, depth)
        obj["inlay"] = True
        return obj
    high = build(name, fine, [edge * 0.12, edge * 0.4, edge], 0.0)
    low = build(name + ".low", coarse, [edge * 0.8], simple)
    low.hide_render = True
    return high, low


def keep(obj, points, depth):
    """Remember where each vertex sat in its drawing, for materials."""
    flat = obj.data.attributes.new("flat", "FLOAT_VECTOR", "POINT")
    flat.data.foreach_set("vector", np.column_stack([points, 0 * points[:, 0]]).astype(np.float32).ravel())
    obj.data.attributes.new("depth", "FLOAT", "POINT").data.foreach_set("value", np.asarray(depth, dtype=np.float32))


def from_side(sign):
    """Draw in (y, z) and look at the flank."""
    return lambda q: (np.stack([np.full(len(q), sign * 1.0), q[:, 0], q[:, 1]], 1), (-sign, 0, 0))


def unrolled():
    """One side of the rail from nose to stern: distance aft of amidships, position, outward direction."""
    path = loop(0, 0, 2000)[:, :2]
    ahead = np.roll(path, -1, 0) - np.roll(path, 1, 0)
    out = np.stack([ahead[:, 1], -ahead[:, 0]], 1) / np.linalg.norm(ahead, axis=1, keepdims=True)
    side = slice(int(path[:, 1].argmin()), int(path[:, 1].argmax()) + 1)
    path, out = path[side], out[side]
    along = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))])
    return along - np.interp(0, path[:, 1], along), path, out


def from_rail(sign, base=rail):
    """Draw in (distance along the rail aft of amidships, height over the rail); follows the hull round nose and stern."""
    where, path, out = unrolled()

    def place(q):
        x, y, a, b = (np.interp(q[:, 0], where, column) for column in (path[:, 0], path[:, 1], out[:, 0], out[:, 1]))
        return np.stack([sign * (x + a * 0.25), y + b * 0.25, q[:, 1] + (base(y) if base else 0)], 1), np.stack([-sign * a, -b, 0 * a], 1)
    place.reach = 0.42
    return place


def flipped(place):
    """The same drawing on the other side of the craft."""
    def other(q):
        origins, direction = place(q)
        return origins * [-1, 1, 1], np.asarray(direction) * [-1, 1, 1]
    return other


QUARTER = 0.25


def stations(y):
    """How far aft along flank() a station y lies."""
    where, path, _ = unrolled()
    return np.where(np.asarray(y) < QUARTER, y, QUARTER + np.interp(y, path[:, 1], where) - np.interp(QUARTER, path[:, 1], where))


def flank(sign):
    """Draw in (y, z) looking square at the side, then from the quarter aft follow the rail round the stern."""
    where, path, _ = unrolled()
    turn = float(np.interp(QUARTER, path[:, 1], where))
    round_ = from_rail(sign, None)

    def place(q):
        origins, direction = round_(np.column_stack([q[:, 0] - QUARTER + turn, q[:, 1]]))
        fore = q[:, :1] < QUARTER
        return np.where(fore, np.column_stack([np.full(len(q), sign * 0.80), q]), origins), np.where(fore, [-sign, 0, 0], direction)
    place.reach = 0.46
    return place


def on_plane(center, across, up):
    """Draw in metres on a plane through center and look straight down onto it."""
    across, up = np.array(across, dtype=float), np.array(up, dtype=float)
    across /= np.linalg.norm(across)
    up = up - across * (up @ across)
    up /= np.linalg.norm(up)
    normal = np.cross(across, up)
    return lambda q: (np.array(center) + q[:, :1] * across + q[:, 1:] * up + normal * 0.4, -normal)


def flat_at(n, scale=1.0):
    return n("ShaderNodeVectorMath", {0: n("ShaderNodeAttribute", attribute_name="flat").outputs["Vector"], 1: (scale,) * 3}, operation="MULTIPLY").outputs[0]


def depth_at(n, scale=1.0):
    return n.math("MULTIPLY", n("ShaderNodeAttribute", attribute_name="depth").outputs["Fac"], scale)


def lamp_light(n):
    """White at the heart, cooling to pale blue where the glass meets its rim."""
    return n.ramp(depth_at(n, 17), (0.0, (0.30, 0.52, 0.66)), (0.10, (0.45, 0.72, 0.88)), (0.42, (0.78, 0.92, 1.0)), (0.80, (1.0, 1.0, 1.0)))


def gilded(n):
    """Painted metal: bright where it faces the sky, deep and warm underneath."""
    up = n("ShaderNodeSeparateXYZ", {0: n("ShaderNodeNewGeometry").outputs["Normal"]}).outputs[2]
    speck = n("ShaderNodeTexNoise", {"Vector": coords(n), "Scale": 9.0, "Detail": 2.0}).outputs[0]
    value = n.math("ADD", n.math("MULTIPLY", up, 0.42), n.math("MULTIPLY", speck, 0.30))
    return n.ramp(value, (0.0, (0.42, 0.27, 0.13)), (0.14, (0.72, 0.52, 0.30)), (0.30, (0.93, 0.80, 0.60)), (0.50, (1.0, 1.0, 0.92)))


def lens_light(n):
    """The same for warm lamps."""
    return n.ramp(depth_at(n, 15), (0.0, (0.80, 0.52, 0.22)), (0.18, (0.98, 0.80, 0.50)), (0.60, (1.0, 0.98, 0.86)), (1.0, (1.0, 1.0, 1.0)))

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
    x, y = (n("ShaderNodeSeparateXYZ", {0: flat_at(n)}).outputs[i] for i in (0, 1))
    around = n.math("MULTIPLY", n.math("ARCTAN2", y, x), 9.0)
    reach = n.math("SQRT", n.math("ADD", n.math("MULTIPLY", x, x), n.math("MULTIPLY", y, y)))
    where = n("ShaderNodeCombineXYZ", {0: around, 1: n.math("MULTIPLY", reach, 3.2), 2: 0.0}).outputs[0]
    value = n("ShaderNodeTexNoise", {"Vector": where, "Scale": 1.0, "Detail": 3.0, "Distortion": 0.5}).outputs[0]
    return n.ramp(value, (0.30, (0.97, 0.80, 0.60)), (0.50, (1.0, 0.93, 0.80)), (0.66, (1.0, 1.0, 1.0)))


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
    keep(obj, np.array(points), np.array(lifts) + 0.006)
    return obj


def paints():
    """Rind, pith and juice."""
    return (material("gloss:rind", "#ffb41a", rough=0.3, coat=0.4),
            material("gloss:pith", "#fff1cf", mottled(0.95, 12), rough=0.42),
            material("gloss:decal", "#ffae0a", pulp, rough=0.36, coat=0.2, bump=lambda n: (n("ShaderNodeTexNoise", {"Vector": coords(n), "Scale": 40.0, "Detail": 2.0}).outputs[0], 0.003)))


def citrus(name, kind, place, field, count):
    """A slice laid on a garment: rind, pith and juice."""
    rind, pith, juice = paints()
    ring = slice_outline(kind)
    return [lay(name + "-rind", ring, place, field, rind, 0.006, 0.0),
            lay(name + "-pith", slice_outline(kind, 0.07), place, field, pith, 0.0075, 0.0005)] + \
           [lay(f"{name}-{i}", w, place, field, juice, 0.0085, 0.0045, 5) for i, w in enumerate(wedges(kind, count))]


def slices(name, kind, place, field, count, size=0.25, rim=0.085):
    """The same slice as (high, low) inlays; size is its radius in metres."""
    rind, pith, juice = paints()
    whole = ((-1.1, -1.1), (1.1, 1.1))
    inside = segment(kind, rim)
    even_steps = dict(fine=min(0.011 / size, 0.06), edge=0.012 / max(size, 0.15), coarse=0.07 / size, simple=min(0.004 / size, 0.017))
    puffs = [closed(w, smooth_line=False) for w in wedges(kind, count)]
    return [inlay(name + "-rind", (both(segment(kind), lambda p: -0.01 - inside(p)), whole), place, field, rind, 0.010, **even_steps),
            inlay(name + "-pith", (inside, whole), place, field, pith, 0.0075, **even_steps)] + \
           [inlay(f"{name}-{i}", puff, place, field, juice, 0.0145, crown=0.003, **even_steps) for i, puff in enumerate(puffs)]


# --- seats and steering --------------------------------------------------------------------------

def saddle_field(channels=0.0, back=0.180):
    """A long plump cushion in three lobes, the last one leaning up the backrest; channels quilts them lengthwise."""
    def lobe(center, radii, tilt, power=2.4):
        turn = rotation(x=tilt)

        def field(p):
            q = np.abs((p - vec(*center)) @ turn) / vec(*radii)
            return ((q ** power).sum(-1) ** (1 / power) - 1) * min(radii)
        return field
    front = lobe((0, -0.010, 0.652), (0.182, 0.270, 0.108), -5)
    middle = lobe((0, 0.330, 0.632), (0.240, 0.215, 0.118), 4)
    rest = lobe((0, 0.590, 0.548 + back), (0.208, 0.115, back), -44 + (back - 0.18) * 160)
    whole = union(union(front, middle, k=0.006), rest, k=0.006)
    return (lambda p: whole(p) + channels * np.exp(-((np.abs(p[..., 0]) - 0.066) / 0.009) ** 2)) if channels else whole


CUP = (0.268, 0.330, 0.385)


def cup_rim(c, rise):
    return 0.622 + rise * smooth(c, -0.42, 1.0) ** 1.15


def cup_line(a, rise, grow=0.0, lean=0.50):
    """The cup's rim at an angle from the stern: low beside the thighs, high behind the back."""
    wide, long, middle = CUP
    s, c = np.sin(a), np.cos(a)
    z = cup_rim(c, rise)
    r = (np.abs(s) ** 2.5 + np.abs(c) ** 2.5) ** (-1 / 2.5)
    wide = wide - 0.16 * (z - 0.6)
    return np.stack([(wide + grow) * r * s, middle + (long + lean * (z - 0.6) + grow) * r * c, z], -1)


def cup_field(inner, outer, base, flare=0.0, rise=0.30, lean=0.50):
    """The shell between two distances from the cup's middle surface."""
    def field(p):
        wide, long, middle = CUP
        x, y, z = p[..., 0], p[..., 1] - middle, p[..., 2]
        wide, long = wide - 0.16 * np.clip(z - 0.6, 0, 1), long + lean * (z - 0.6)
        d = ((np.abs(x / wide) ** 2.5 + np.abs(y / long) ** 2.5) ** (1 / 2.5) - 1) * wide
        c = (y / long) / np.maximum(np.hypot(x / wide, y / long), 1e-4)
        wall = np.maximum(inner - d, d - outer - flare * smooth(z, 0.70, 0.55))
        return np.maximum(np.maximum(wall, (z - cup_rim(c, rise)) * 0.8), base - z)
    return field


def cup(skin, lining, piping, rise=0.30, thick=0.026, lean=0.50, bead=0.029):
    """Backrest shell: painted outside, lined inside, with a fat rolled rim."""
    angles = np.linspace(-2.18, 2.18, 120)
    rim = cup_line(angles, rise, 0.006, lean)
    taper = bead * (1 - 0.4 * smooth(np.abs(angles), 1.75, 2.18))
    bounds = ((-0.38, -0.05, 0.44), (0.38, 1.00, 0.68 + rise))
    parts = [(sculpt("cup", cup_field(-0.002, thick, 0.46, 0.030, rise, lean), bounds, 0.0075, skin), 1200),
             (sculpt("lining", cup_field(-0.020, 0.004, 0.56, 0.0, rise, lean), bounds, 0.0075, lining), 600),
             tube_pair("piping", rim, taper, piping, 14, 34)]
    if thick > 0.04:
        parts.append(tube_pair("rolled", cup_line(angles, rise, thick * 0.5, lean) - [0, 0, thick * 0.24], thick * 0.5 * taper / bead, skin, 14, 34, 8))
        parts.append(tube_pair("piping", cup_line(angles, rise, thick, lean) - [0, 0, 0.006], taper * 0.85, piping, 12, 34, 6))
    return parts


def tube_pair(name, points, radius, mat, sides=14, coarse=20, low_sides=8, flat=1.0):
    """A cord as (high, low)."""
    points = np.asarray(points, dtype=float)
    radii = np.broadcast_to(radius, (len(points),))
    pick = np.linspace(0, len(points) - 1, coarse).round().astype(int)
    low = sweep(name + ".low", points[pick], radii[pick] * 1.01, mat, sides=low_sides, flat=flat)
    low.hide_render = True
    high = sweep(name, points, radii, mat, sides=sides, flat=flat)
    high["cord"] = True
    return high, low


POD, POD_TILT = np.array((0, -0.238, 1.130)), 50


def pod_shape(p, grow=0.0, thick=0.060):
    """A rounded shield facing forward and up."""
    q = (p - vec(*POD)) @ rotation(x=POD_TILT)
    half = lerp(q[..., 1], [-0.17, -0.10, 0.0, 0.07, 0.15], [0.088, 0.122, 0.168, 0.172, 0.130]) + grow
    k = (np.abs(q[..., 0] / half) ** 2.5 + np.abs((q[..., 1] - 0.0) / (0.142 + grow)) ** 2.5) ** (1 / 2.5)
    return (np.sqrt(k * k + (q[..., 2] / thick) ** 2) - 1) * thick


def pod_place(points):
    turn = rotation(x=POD_TILT)
    flat = np.stack([points[:, 0] * 0.097, points[:, 1] * 0.093 + 0.004, np.full(len(points), 0.4)], 1) @ turn.T
    return flat + POD, -turn[:, 2]


def column_field(slim=0.0):
    """Steering column rising out of the cowl, cradling the pod and reaching out to the grips."""
    neck = tube([(0, -0.250, 0.84), (0, -0.212, 0.97), (0, -0.180, 1.060)], [0.150 - slim, 0.108 - slim, 0.100 - slim], k=0.06)
    arms = mirror(tube([(0.0, -0.180, 1.080), (0.14, -0.174, 1.080), (0.255, -0.169, 1.0745)], [0.092 - slim, 0.068 - slim / 2, 0.043], k=0.05))
    cradle = lambda p: pod_shape(p + vec(0, -0.022, 0.024), 0.016 - slim * 1.7, 0.062)
    return union(union(neck, arms, k=0.06), cradle, k=0.05)


def grips(skin, collar, cap=None, wraps=0):
    """Fat handlebar grips with a flanged end and a bright collar."""
    parts = []
    for sign in (1, -1):
        a, b = np.array([sign * 0.262, -0.169, 1.0745]), np.array([sign * 0.505, -0.172, 1.0800])
        t = np.concatenate([np.linspace(0, 0.80, 30 if not wraps else 90), np.linspace(0.81, 1, 26)])
        radius = 0.0460 + 0.0115 * smooth(t, 0.80, 0.86) - 0.022 * smooth(t, 0.93, 1.0) ** 2
        if wraps:
            radius = radius - 0.0035 * (np.abs(np.sin(np.clip(t, 0, 0.8) / 0.8 * math.pi * wraps)) < 0.22)
        path = a + (b - a) * t[:, None]
        split = len(t) if cap is None else int(np.argmax(t > 0.80))
        parts.append(tube_pair("grip", path[:split], radius[:split], skin, 22, 9 if cap is None else 5, 12))
        if cap is not None:
            parts.append(tube_pair("cap", path[split:], radius[split:], cap, 22, 6, 12))
        parts.append(tube_pair("collar", [a - (b - a) * 0.10, a - (b - a) * 0.085, a - (b - a) * 0.01, a + (b - a) * 0.005], [0.043, 0.0505, 0.0505, 0.043], collar, 22, 4, 12))
    return parts


# --- turned and bent parts -------------------------------------------------------------------------

def rounded_corners(profile, bevel):
    """Cut each inner corner of a polyline into a short arc."""
    if not bevel:
        return np.array(profile, dtype=float)
    points = [np.array(profile[0], dtype=float)]
    for a, b, c in zip(profile[:-2], profile[1:-1], profile[2:]):
        a, b, c = (np.array(v, dtype=float) for v in (a, b, c))
        r1, r2 = min(bevel, np.linalg.norm(a - b) * 0.45), min(bevel, np.linalg.norm(c - b) * 0.45)
        start, end = b + (a - b) / max(np.linalg.norm(a - b), 1e-9) * r1, b + (c - b) / max(np.linalg.norm(c - b), 1e-9) * r2
        points += [start, start * 0.25 + b * 0.5 + end * 0.25, end]
    return np.array(points + [np.array(profile[-1], dtype=float)])


def frame(axis, hint=(1, 0, 0)):
    """Two directions square to an axis, the first as close to hint as it can be."""
    axis = np.array(axis, dtype=float) / np.linalg.norm(axis)
    across = np.array(hint if abs(np.dot(hint, axis)) < 0.99 * np.linalg.norm(hint) else (0, 1, 0), dtype=float)
    across -= axis * (across @ axis)
    across /= np.linalg.norm(across)
    return across, np.cross(axis, across), axis


def lathe(name, center, axis, profile, mat, sides=36, low_sides=14, bevel=0.004, oval=(1, 1), hint=(1, 0, 0)):
    """Turn a profile of (radius, height) points about an axis, closing over the end if it reaches the axis; returns (high, low)."""
    across, up, axis = frame(axis, hint)
    profile = np.array(profile, dtype=float)
    middle, step = (profile[1:] + profile[:-1]) / 2, np.diff(profile, axis=0)
    if np.sum(middle[:, 0] * step[:, 1] - step[:, 0] * (middle[:, 1] - profile[:, 1].mean())) < 0:
        # Drawn from the front backwards: turn it round, or its faces would look inwards.
        profile = profile[::-1]

    def build(label, line, sides):
        a = np.linspace(0, 2 * math.pi, sides, endpoint=False)
        around = np.cos(a)[:, None] * across * oval[0] + np.sin(a)[:, None] * up * oval[1]
        first, last = line[0, 0] < 1e-3, line[-1, 0] < 1e-3
        rim = line[int(first):len(line) - int(last)]
        verts = np.array(center) + (rim[:, 0][:, None, None] * around[None] + rim[:, 1][:, None, None] * axis).reshape(-1, 3)
        count = len(rim)
        faces = [(i * sides + s, i * sides + (s + 1) % sides, (i + 1) * sides + (s + 1) % sides, (i + 1) * sides + s) for i in range(count - 1) for s in range(sides)]
        flat = (rim[:, 0][:, None, None] * np.stack([np.cos(a), np.sin(a)], 1)[None]).reshape(-1, 2)
        depth = np.repeat(line[:, 0].max() - rim[:, 0], sides)
        for closes, row, height, way in ((last, count - 1, line[-1, 1], 1), (first, 0, line[0, 1], -1)):
            if closes:
                tip = len(verts)
                verts = np.concatenate([verts, [np.array(center) + axis * height]])
                faces += [(row * sides + s, row * sides + (s + 1) % sides, tip)[::way] for s in range(sides)]
                flat, depth = np.concatenate([flat, [[0, 0]]]), np.append(depth, line[:, 0].max())
        obj = add(label, verts, faces, mat)
        keep(obj, flat, depth)
        obj["cord"] = True
        return obj
    low = build(name + ".low", profile, low_sides)
    low.hide_render = True
    return build(name, rounded_corners(profile, bevel), sides), low


def dome(name, center, normal, radius, height, mat, sides=20, low_sides=8, steps=7, rings=(0, 4, 7)):
    """A shallow button: a rivet, a bulb, an eye."""
    a = np.linspace(0, math.pi / 2, steps)
    high = np.stack([radius * np.cos(a), height * np.sin(a)], 1)
    high = np.concatenate([[[radius, -0.012]], high])
    high[-1, 0] = 0
    piece, low = lathe(name, center, normal, high, mat, sides, low_sides, 0)
    data = low.data
    bpy.data.objects.remove(low)
    bpy.data.meshes.remove(data)
    _, low = lathe(name, center, normal, high[list(rings)], mat, 4, low_sides, 0)
    bpy.data.objects.remove(_)
    return piece, low


def on_skin(field, points, sink=0.0):
    """Points moved to the nearest place on a body, then in or out along its normal."""
    hits = snap(field, np.asarray(points, dtype=np.float32), 24)
    return hits - gradient(field, hits) * sink


def lace(name, points, field, radius, mat, count=90, coarse=26, closed_loop=False, sink=0.0, sides=10, low_sides=6, flat=1.0):
    """A trim cord that follows a body near these points; returns (high, low)."""
    path = on_skin(field, curve(points, count, closed=closed_loop), sink)
    radii = np.broadcast_to(radius, (len(points),)) if np.ndim(radius) else None
    radii = np.interp(np.linspace(0, 1, count), np.linspace(0, 1, len(points)), radii) if radii is not None else np.full(count, radius)
    normals = gradient(field, path)
    pick = np.linspace(0, count, coarse, endpoint=False).astype(int) if closed_loop else np.linspace(0, count - 1, coarse).round().astype(int)
    low = sweep(name + ".low", path[pick], radii[pick], mat, low_sides, closed_loop, flat, normals[pick])
    low.hide_render = True
    high = sweep(name, path, radii, mat, sides, closed_loop, flat, normals)
    high["cord"] = True
    return high, low


def shoreline(start, end, count, out=0.0, up=0.0):
    """The rail line between two signed distances from the nose, positive on the left side; out and up may vary along it."""
    where, path, outward = unrolled()
    where = where - where[0]
    v = np.linspace(start, end, count)
    side = np.where(v < 0, -1.0, 1.0)
    x, y, a, b = (np.interp(np.abs(v), where, column) for column in (path[:, 0], path[:, 1], outward[:, 0], outward[:, 1]))
    out, up = np.broadcast_to(out, (count,)), np.broadcast_to(up, (count,))
    return np.stack([side * (x + a * out), y + b * out, rail(y) + up], 1)


def yoke(shaft):
    """Bare steering shafts between the column and the grip collars."""
    return [tube_pair("shaft", [(sign * 0.060, -0.182, 1.082), (sign * 0.150, -0.174, 1.080), (sign * 0.262, -0.169, 1.0745)], [0.036, 0.034, 0.032], shaft, 16, 4, 10) for sign in (1, -1)]


def vertices(obj):
    p, n = np.empty(len(obj.data.vertices) * 3, dtype=np.float32), np.empty(len(obj.data.vertices) * 3, dtype=np.float32)
    obj.data.vertices.foreach_get("co", p)
    obj.data.vertices.foreach_get("normal", n)
    return p.reshape(-1, 3), n.reshape(-1, 3)


def plate(name, drawing, center, across, up, thick, mat, edge=0.010, fine=0.010, coarse=0.06, simple=0.003):
    """A free-standing slab cut to a drawing, with rounded edges on both faces; returns (high, low)."""
    across, up = np.array(across, dtype=float), np.array(up, dtype=float)
    across /= np.linalg.norm(across)
    up = up - across * (up @ across)
    up /= np.linalg.norm(up)
    normal = np.cross(across, up)

    def build(label, step, rings, simple):
        points, faces, depth = tiles(drawing, step, rings, simple)
        rise = thick * np.sqrt(np.clip(1 - (1 - np.clip(depth / edge, 0, 1)) ** 2, 0, 1))
        flat = np.array(center) + points[:, :1] * across + points[:, 1:] * up
        a, b, c = (points[faces[:, k]] for k in range(3))
        turn = (b[:, 0] - a[:, 0]) * (c[:, 1] - a[:, 1]) - (b[:, 1] - a[:, 1]) * (c[:, 0] - a[:, 0]) < 0
        faces = np.where(turn[:, None], faces[:, ::-1], faces)
        # Both faces share the vertices on the edge.
        back = np.arange(len(points)) + len(points)
        back[depth == 0] = np.flatnonzero(depth == 0)
        obj = add(label, np.concatenate([flat + normal * rise[:, None], flat - normal * rise[:, None]]), np.concatenate([faces, back[faces[:, ::-1]]]), mat)
        keep(obj, np.concatenate([points, points]), np.concatenate([depth, depth]))
        obj["cord"] = True
        return obj
    # The bake cage is thin, so the light slab needs the same rounded edge.
    low = build(name + ".low", coarse, [edge * 0.12, edge * 0.42, edge], simple)
    low.hide_render = True
    return build(name, fine, [edge * 0.05, edge * 0.15, edge * 0.45, edge], 0.0), low


def upright(sign=1):
    """Draw in (x, z) on something that faces forward."""
    return lambda q: (np.stack([q[:, 0], np.full(len(q), -1.4), q[:, 1]], 1), (0, 1, 0))


def gold():
    return material("metal:brass", "#ffce58", gilded, rough=0.26, metal=0.55, coat=0.4)


# --- the fleet -----------------------------------------------------------------------------------

def rows(*stations):
    return landscape([0, 0.25, 0.45, 0.60, 0.75, 0.88, 1.0], stations)


STERN_ROWS = (
    (-0.05, 0.785, 0.765, 0.710, 0.690, 0.740, 0.716, 0.582),
    (0.08, 0.640, 0.635, 0.620, 0.620, 0.670, 0.662, 0.570),
    (0.22, 0.560, 0.560, 0.560, 0.565, 0.614, 0.616, 0.565),
    (0.42, 0.540, 0.540, 0.545, 0.560, 0.605, 0.614, 0.575),
    (0.65, 0.545, 0.545, 0.555, 0.585, 0.638, 0.648, 0.605),
    (0.80, 0.580, 0.580, 0.590, 0.625, 0.668, 0.678, 0.650),
    (0.86, 0.670, 0.670, 0.672, 0.676, 0.680, 0.682, 0.670),
    (0.92, 0.682, 0.682, 0.682, 0.682, 0.682, 0.682, 0.680))
BODY = ((-0.60, -1.04, 0.38), (0.60, 0.98, 1.05))
HULL = ((-0.60, -1.04, -0.06), (0.60, 0.98, 0.66))


def bow_place(points):
    """A half slice on the steep front of the cowl, its fan opening down toward the nose."""
    place = on_plane((0, -0.600, 0.91), (1, 0, 0), (0, 0.86, 0.50))
    return place(np.stack([points[:, 0] * 0.310, 0.150 - (points[:, 1] + 0.10) * 0.320], 1))


def lamp_place():
    """Beside the nose, on the front of each fender; drawn along the fender and up it."""
    return on_plane((0.366, -0.630, 0.757), (0.40, 0.91, 0.03), (-0.55, 0.0, 0.80))


LAMP = [(-0.165, -0.046), (-0.105, 0.010), (-0.010, 0.046), (0.090, 0.054), (0.150, 0.032), (0.128, -0.018), (0.050, -0.052), (-0.070, -0.064)]


FLANK = (-0.185, 0.070, 0.262, 0.236)


def flank_slice(sign):
    """Where the fan sits on the flank, flat side on the rail."""
    side = from_rail(sign)
    return lambda q: side(np.stack([FLANK[0] + q[:, 0] * FLANK[2], FLANK[1] + q[:, 1] * FLANK[3]], 1))


def back_place(points):
    """The painted back of the backrest, seen from astern."""
    return on_plane((0, 0.835, 0.795), (-1, 0, 0), (0, 0.447, 0.894))(points * 0.112)


def runner_deck():
    return cut(decked(rows(
        (-0.98, 0.620, 0.620, 0.619, 0.618, 0.616, 0.614, 0.610),
        (-0.92, 0.728, 0.725, 0.716, 0.704, 0.688, 0.660, 0.620),
        (-0.80, 0.818, 0.811, 0.793, 0.775, 0.754, 0.715, 0.630),
        (-0.62, 0.902, 0.890, 0.858, 0.832, 0.818, 0.772, 0.632),
        (-0.44, 0.985, 0.964, 0.900, 0.848, 0.843, 0.792, 0.622),
        (-0.32, 1.005, 0.976, 0.892, 0.826, 0.838, 0.788, 0.612),
        (-0.18, 0.930, 0.902, 0.822, 0.768, 0.804, 0.762, 0.598),
        *STERN_ROWS)), well_field, k=0.05)


def carve(name, field, bounds, cell, mat, budget, hidden=None):
    """Sculpt, then drop the faces nobody can see: hidden(points) is true there."""
    obj = sculpt(name, field, bounds, cell, mat)
    if hidden:
        import bmesh
        mesh = bmesh.new()
        mesh.from_mesh(obj.data)
        middles = np.array([f.calc_center_median() for f in mesh.faces], dtype=np.float32)
        gone = hidden(middles)
        bmesh.ops.delete(mesh, geom=[f for f, out in zip(mesh.faces, gone) if out], context="FACES")
        mesh.to_mesh(obj.data)
        mesh.free()
    return obj, budget


def mats(field, mat):
    """Ribbed rubber in both footwells."""
    pad = closed([(-0.075, -0.160), (0.075, -0.160), (0.085, -0.100), (0.085, 0.140), (0.070, 0.180), (-0.070, 0.180), (-0.085, 0.140), (-0.085, -0.100)])
    return [inlay("mat", pad, on_plane((sign * 0.295, 0.125, 0.50), (1, 0, 0), (0, 1, 0)), field, mat, 0.006, 0.010, fine=0.02) for sign in (1, -1)]


def ribs(n):
    y = n("ShaderNodeSeparateXYZ", {0: flat_at(n, 38.0)}).outputs[1]
    return n.math("SMOOTH_MIN", n.math("PINGPONG", y, 0.5), 0.3), 0.006


def under_deck(p):
    return p[..., 2] < rail(p[..., 1]) - 0.012


def over_hull(p):
    return p[..., 2] > rail(p[..., 1]) - 0.006


def zest_runner():
    teal = material("gloss:primary", "#00abad", mottled(0.93, 4), rough=0.30, coat=0.6)
    cream = material("gloss:secondary", "#fff0d2", mottled(0.96, 4), rough=0.32, coat=0.5)
    vinyl = material("cloth:primary", "#00a4a7", mottled(0.90, 6), rough=0.48, coat=0.15)
    lime = material("cloth:accent", "#a4d321", mottled(0.9, 6), rough=0.5)
    chrome = material("metal:chrome", "#c9d3d6", rough=0.22, metal=1.0)
    lamp = material("glow:lamp", "#f7fcff", lamp_light, rough=0.12, glow=0.9, coat=1.0)
    orange = material("gloss:stripe", "#ffae14", mottled(0.93, 6), rough=0.25, coat=0.6)
    body = runner_deck()
    parts = [
        carve("hull", hull_field, HULL, 0.010, teal, 2600, over_hull),
        carve("deck", body, BODY, 0.0085, cream, 4600, under_deck),
        molding("rail", loop(0.006, -0.012), 0.030, 0.046, teal),
        (sculpt("saddle", saddle_field(), ((-0.27, -0.32, 0.48), (0.27, 0.82, 1.06)), 0.007, vinyl), 1800),
        (sculpt("column", column_field(), ((-0.33, -0.50, 0.72), (0.33, -0.02, 1.26)), 0.005, teal), 1500),
        (sculpt("pod", pod_shape, ((-0.20, -0.42, 0.92), (0.20, -0.06, 1.28)), 0.004, cream), 600),
    ] + cup(teal, lime, cream) + grips(teal, chrome) + mats(body, material("rubber:mat", "#12686c", rough=0.7, bump=ribs))
    stern = float(unrolled()[0][-1])
    fan = (lambda p: segment("fan", 0.01)((p - vec(*FLANK[:2])) / vec(*FLANK[2:])) * FLANK[2], None)
    gold = within(stroke([(0.02, 0.106), (0.35, 0.104), (0.80, 0.100), (1.60, 0.098)], 0.0165), 0.0, stern + 0.004)
    white = within(stroke([(0.02, 0.060), (0.35, 0.060), (0.80, 0.058), (1.60, 0.056)], 0.028), 0.0, stern + 0.004)
    band = closed([(-0.530, 0.020), (-0.485, 0.130), (-0.390, 0.260), (-0.240, 0.336), (-0.080, 0.312), (0.045, 0.226), (0.160, 0.172), (0.320, 0.160), (0.550, 0.158), (0.800, 0.152), (1.050, 0.140), (1.600, 0.136), (1.600, 0.020), (0.900, 0.010), (0.200, 0.010), (-0.250, 0.010)])
    band = within(less(band, fan, gold, white), -0.7, stern + 0.004)
    gold, white = less(gold, fan), less(white, fan, gold)
    brow = less(closed([(-0.185, -0.056), (-0.130, 0.014), (-0.030, 0.070), (0.090, 0.090), (0.190, 0.062), (0.275, 0.000), (0.205, 0.004), (0.150, -0.020), (0.0, -0.05)]), closed(LAMP))
    for sign in (1, -1):
        lay_on = (lambda place: place) if sign > 0 else flipped
        parts += [inlay("band", band, from_rail(sign), body, teal, 0.007, 0.010),
                  inlay("stripe", gold, from_rail(sign), body, orange, 0.010, 0.008),
                  inlay("ribbon", white, from_rail(sign), body, cream, 0.008, 0.008),
                  inlay("brow", brow, lay_on(lamp_place()), body, teal, 0.008, 0.012, skirt=0.014),
                  inlay("lamp", closed(LAMP), lay_on(lamp_place()), body, lamp, 0.012, 0.012, crown=0.006, skirt=0.014)]
        parts += slices("flank", "fan", flank_slice(sign), body, 6, 0.23)
    parts += slices("back", "round", back_place, cup_field(-0.002, 0.026, 0.46, 0.030), 8, 0.12)
    parts += slices("dial", "round", pod_place, pod_shape, 8, 0.095, 0.11) + slices("bow", "half", bow_place, body, 5, 0.31)
    return parts


def lumber(piece, plank=0.105):
    """Tell planks which way they run: fore and aft over the top, along the rail down the sides."""
    obj = piece[0]
    p, n = vertices(obj)
    side = smooth(np.abs(n[:, 2]), 0.72, 0.55) * np.maximum(smooth(np.abs(n[:, 0]), 0.42, 0.62), smooth(p[:, 1], 0.2, 0.4))
    across = p[:, 0] / np.maximum(outline(p[:, 1]) * 0.55 + 0.17, 0.05) * 0.47
    keep(obj, np.stack([across / plank, p[:, 1]], 1), side)
    obj.data.attributes.new("down", "FLOAT", "POINT").data.foreach_set("value", ((p[:, 2] - rail(p[:, 1])) / 0.082 + 40).astype(np.float32))
    return piece


def wood(n):
    """Planks with dark seams, each its own tone, with long grain."""
    x, y = (n("ShaderNodeSeparateXYZ", {0: flat_at(n)}).outputs[i] for i in (0, 1))
    down = n("ShaderNodeAttribute", attribute_name="down").outputs["Fac"]

    def boards(across):
        board = n.math("FLOOR", across)
        inside = n.math("FRACT", across)
        gap = n.math("MINIMUM", inside, n.math("SUBTRACT", 1.0, inside))
        where = n("ShaderNodeCombineXYZ", {0: n.math("MULTIPLY", across, 3.2), 1: n.math("MULTIPLY", y, 1.5), 2: n.math("MULTIPLY", board, 5.3)}).outputs[0]
        grain = n("ShaderNodeTexNoise", {"Vector": where, "Scale": 3.0, "Detail": 5.0, "Distortion": 1.2}).outputs[0]
        tone = n("ShaderNodeTexWhiteNoise", {"W": board}, noise_dimensions="1D").outputs["Value"]
        value = n.math("ADD", n.math("MULTIPLY", grain, 0.85), n.math("MULTIPLY", tone, 0.20))
        color = n.ramp(value, (0.30, (0.52, 0.42, 0.36)), (0.52, (0.80, 0.72, 0.66)), (0.75, (1.0, 1.0, 1.0)))
        seam = n.ramp(gap, (0.0, (0.22, 0.14, 0.10)), (0.035, (0.42, 0.32, 0.27)), (0.07, (1.0, 1.0, 1.0)))
        return n("ShaderNodeMix", {6: color, 7: seam, 0: 1.0}, data_type="RGBA", blend_type="MULTIPLY").outputs[2]
    return n("ShaderNodeMix", {6: boards(n.math("ADD", x, 20.5)), 7: boards(down), 0: depth_at(n)}, data_type="RGBA").outputs[2]


def oiled(n):
    """Plain turned wood with streaks along its length."""
    where = n("ShaderNodeVectorMath", {0: coords(n), 1: (9.0, 9.0, 34.0)}, operation="MULTIPLY").outputs[0]
    return n.ramp(n("ShaderNodeTexNoise", {"Vector": where, "Scale": 1.0, "Detail": 4.0, "Distortion": 0.6}).outputs[0], (0.30, (0.66, 0.56, 0.50)), (0.65, (1.0, 1.0, 1.0)))


def veins(n):
    """A leaf in its own drawing: pale midrib and side veins, darker toward one half."""
    x, y = (n("ShaderNodeSeparateXYZ", {0: flat_at(n)}).outputs[i] for i in (0, 1))
    away = n.math("ABSOLUTE", x)
    rib = n.ramp(away, (0.0, (1.0, 1.0, 0.80)), (0.0035, (1.0, 1.0, 0.80)), (0.0065, (0.0, 0.0, 0.0)))
    wave = n.math("ABSOLUTE", n.math("SUBTRACT", n.math("FRACT", n.math("MULTIPLY", n.math("SUBTRACT", y, n.math("MULTIPLY", away, 0.9)), 24.0)), 0.5))
    side = n.ramp(wave, (0.0, (0.9, 1.0, 0.65)), (0.05, (0.7, 0.9, 0.5)), (0.11, (0.0, 0.0, 0.0)))
    base = n.ramp(n.math("ADD", n.math("MULTIPLY", x, 9.0), 0.5), (0.30, (0.62, 0.74, 0.50)), (0.52, (0.70, 0.82, 0.55)), (0.56, (0.86, 0.94, 0.72)), (0.90, (0.96, 1.0, 0.85)))
    lit = n("ShaderNodeMix", {6: base, 7: side, 0: 0.35}, data_type="RGBA", blend_type="SCREEN").outputs[2]
    return n("ShaderNodeMix", {6: lit, 7: rib, 0: 0.7}, data_type="RGBA", blend_type="SCREEN").outputs[2]


def cutter_deck():
    return cut(decked(rows(
        (-0.98, 0.650, 0.650, 0.649, 0.648, 0.645, 0.640, 0.630),
        (-0.93, 0.772, 0.770, 0.764, 0.754, 0.735, 0.700, 0.630),
        (-0.84, 0.842, 0.840, 0.832, 0.820, 0.804, 0.755, 0.638),
        (-0.62, 0.912, 0.902, 0.874, 0.850, 0.843, 0.790, 0.632),
        (-0.44, 0.975, 0.955, 0.898, 0.858, 0.854, 0.800, 0.622),
        (-0.32, 1.000, 0.972, 0.892, 0.842, 0.848, 0.795, 0.612),
        (-0.18, 0.930, 0.902, 0.825, 0.780, 0.812, 0.770, 0.598),
        *STERN_ROWS)), well_field, k=0.05)


def waterline(y):
    return rail(y) - 0.150


def painted_bottom(p):
    """Below the waterline and behind the stem."""
    return np.maximum(p[..., 2] - waterline(p[..., 1]), -0.66 + (0.38 - p[..., 2]) * 1.1 - p[..., 1])


def cedar_cutter():
    planks = material("wood:planks", "#b0673c", wood, rough=0.42, coat=0.35)
    turned_wood = material("wood:dark", "#9a5230", oiled, rough=0.42, coat=0.35)
    trim = material("wood:trim", "#e8b57c", mottled(0.86, 14), rough=0.45, coat=0.3)
    brass = gold()
    steel = material("metal:steel", "#c4c0b8", gilded, rough=0.30, metal=0.7, coat=0.3)
    shaft = material("metal:shaft", "#4a3a34", rough=0.45, metal=0.4)
    teal = material("gloss:primary", "#00abad", mottled(0.93, 4), rough=0.32, coat=0.5)
    cream = material("gloss:secondary", "#fff0d2", mottled(0.94, 6), rough=0.36, coat=0.4)
    moss = material("cloth:accent", "#578a30", mottled(0.86, 7), rough=0.58)
    leather = material("cloth:grip", "#8f4a2f", mottled(0.80, 24), rough=0.55, coat=0.1)
    leaf = material("leaf:emblem", "#58ab30", veins, rough=0.35, coat=0.4)
    glass = material("glow:lamp", "#fff3cc", lens_light, rough=0.12, glow=0.9, coat=1.0)
    lantern = material("glow:lantern", "#ffe58c", rough=0.2, glow=0.8)
    body = cutter_deck()
    smooth_hull = lambda p: hull_field(p, 0.0)
    bottom = grow(smooth_hull, 0.005)
    parts = [
        lumber(carve("hull", smooth_hull, HULL, 0.0100, planks, 1900, lambda p: over_hull(p) | (painted_bottom(p) < -0.045))),
        carve("bottom", lambda p: np.maximum(bottom(p), painted_bottom(p) * 0.7), HULL, 0.0090, teal, 1300, lambda p: bottom(p) < -0.0075),
        lumber(carve("deck", body, BODY, 0.0085, planks, 4300, under_deck)),
        (sculpt("saddle", saddle_field(), ((-0.27, -0.32, 0.48), (0.27, 0.82, 1.06)), 0.007, moss), 1500),
    ] + cup(turned_wood, moss, trim, 0.335, 0.066, 0.26, 0.024)
    stern = float(unrolled()[0][-1])
    middle = -float(unrolled()[0][0])
    line = stroke([(-1.05, -0.150), (0.4, -0.150), (1.6, -0.150)], 0.025)
    where, path, _ = unrolled()
    stem_cut = (lambda p: p[..., 0] - float(np.interp(-0.735, path[:, 1], where)) + (p[..., 1] + 0.150) * 1.1, None)
    for sign in (1, -1):
        parts.append(inlay("waterline", less(within(line, -1.0, stern + 0.004), stem_cut), from_rail(sign), bottom, cream, 0.008, 0.008))
    parts += mats(body, material("rubber:mat", "#4a3428", rough=0.7, bump=ribs))
    # Bumper round the nose, then a thin strip aft.
    reach_aft = middle - 0.20
    v = np.linspace(-reach_aft, reach_aft, 150)
    ends = smooth(reach_aft - np.abs(v), 0.0, 0.075)
    parts.append(molding("bumper", shoreline(-reach_aft, reach_aft, 150, 0.010, 0.002 - 0.012 * (1 - ends)), 0.030, 0.014 + 0.044 * ends, brass, coarse=36, ring=False))
    total = middle + stern
    for sign in (1, -1):
        parts.append(molding("strip", shoreline(sign * (reach_aft - 0.02), sign * (total - 0.001), 90, 0.002, 0.004), 0.017, 0.016, brass, sides=10, coarse=22, ring=False))
        for u in (-0.27, 0.12, 0.52):
            place = from_rail(sign)
            origin, inward = place(np.array([[u, 0]]))
            spot = shoreline(sign * (middle + u), sign * (middle + u), 1, 0.036 if u < -0.2 else 0.004, 0.0 if u < -0.2 else -0.040)[0]
            parts.append(dome("rivet", spot, -inward[0], 0.025, 0.017, brass, 18, 8))
    ridge = [(0, -0.890, 0.832), (0.17, -0.880, 0.826), (0.30, -0.815, 0.822), (0.375, -0.690, 0.840), (0.415, -0.500, 0.852), (0.435, -0.300, 0.848), (0.445, -0.130, 0.780), (0.462, 0.030, 0.695), (0.475, 0.200, 0.625), (0.475, 0.420, 0.615), (0.465, 0.640, 0.648), (0.425, 0.790, 0.678), (0.28, 0.868, 0.684)]
    ring = ridge + [(0, 0.880, 0.684)] + [(-x, y, z) for x, y, z in ridge[:0:-1]]
    parts.append(lace("ridge", ring, body, 0.019, trim, 260, 84, True, sink=0.004, sides=10, low_sides=6))
    # Leaf badge.
    place = on_plane((0, -0.585, 0.90), (1, 0, 0), (0, 0.93, 0.33))
    blade = closed([(0, -0.140), (0.050, -0.085), (0.074, -0.005), (0.055, 0.075), (0, 0.150), (-0.055, 0.075), (-0.074, -0.005), (-0.050, -0.085)])
    border = closed([(0.010, -0.250), (0.022, -0.180), (0.070, -0.108), (0.100, -0.005), (0.074, 0.092), (0.016, 0.180), (0.006, 0.250), (-0.006, 0.250), (-0.016, 0.180), (-0.074, 0.092), (-0.100, -0.005), (-0.070, -0.108), (-0.022, -0.180), (-0.010, -0.250)])
    parts += [inlay("badge", less(border, (grow(blade[0], -0.006), None)), place, body, brass, 0.014, 0.010, simple=0.002),
              inlay("leaf", blade, place, body, leaf, 0.008, 0.014, crown=0.010)]
    for sign in (1, -1):
        # Headlamps, grab rails.
        spot, look = np.array([sign * 0.305, -0.862, 0.732]), (sign * 0.36, -0.92, 0.06)
        parts += [lathe("lamp", spot, look, [(0.070, -0.06), (0.100, -0.05), (0.104, 0.030), (0.098, 0.050), (0.080, 0.052), (0.074, 0.036)], brass, 40, 16, 0.010),
                  lathe("glass", spot, look, [(0.077, 0.034), (0.066, 0.046), (0.040, 0.057), (0.0, 0.062)], glass, 36, 12, 0.006)]
        top = curve([(sign * 0.335, -0.690, 0.845), (sign * 0.340, -0.690, 0.930), (sign * 0.350, -0.640, 0.985), (sign * 0.360, -0.540, 1.000), (sign * 0.375, -0.330, 1.000), (sign * 0.382, -0.130, 0.985)], 60)
        parts += [tube_pair("rail", top[:26], 0.0235, brass, 14, 8, 8), tube_pair("bar", top[25:55], 0.0225, steel, 14, 4, 8), tube_pair("tip", top[54:], [0.0265] * 5 + [0.010], brass, 14, 3, 8),
                  lathe("foot", top[0] - np.array([0, 0, 0.010]), (0, 0, 1), [(0.044, -0.02), (0.046, 0.010), (0.034, 0.020), (0.026, 0.034)], brass, 24, 9, 0.006)]
        for at in (34, 53):
            base = on_skin(body, [top[at] - np.array([0, 0, 0.13])])[0]
            parts.append(tube_pair("post", [top[at], (top[at] + base) / 2, base - np.array([0, 0, 0.01])], [0.018, 0.018, 0.022], brass, 12, 2, 7))
    # Column, gold collar and dome.
    neck = tube([(0, -0.250, 0.86), (0, -0.215, 0.98), (0, -0.190, 1.060)], [0.135, 0.092, 0.080], k=0.05)
    knob = turned(ellipsoid((0, -0.195, 1.110), (0.142, 0.128, 0.074)), (0, -0.195, 1.110), (14, 0, 0))
    parts.append((sculpt("column", union(neck, knob, k=0.05), ((-0.2, -0.45, 0.80), (0.2, -0.02, 1.22)), 0.006, turned_wood), 1000))
    up = (0, -0.24, 0.97)
    parts += [lathe("collar", (0, -0.243, 0.935), (0, 0.16, 0.985), [(0.150, -0.05), (0.196, -0.03), (0.196, 0.010), (0.178, 0.018), (0.176, 0.044), (0.140, 0.052), (0.090, 0.050)], brass, 44, 18, 0.010),
              lathe("cap", (0, -0.212, 1.158), up, [(0.124, -0.012), (0.130, 0.004), (0.122, 0.018), (0.100, 0.016), (0.094, 0.010), (0.080, 0.022), (0.045, 0.032), (0.0, 0.036)], brass, 44, 18, 0.005, oval=(1, 0.86))]
    parts += yoke(shaft) + grips(leather, brass, brass, 4)
    # Lantern on a gooseneck.
    pole = curve([(0.105, 0.845, 0.900), (0.105, 0.872, 1.040), (0.105, 0.880, 1.220), (0.105, 0.858, 1.335), (0.105, 0.785, 1.390), (0.105, 0.705, 1.352), (0.105, 0.682, 1.290)], 70)
    hang = np.array([0.105, 0.682, 1.275])
    parts += [tube_pair("pole", pole, 0.0215, brass, 14, 16, 8),
              lathe("root", (0.105, 0.856, 0.945), (0, 0.18, 0.98), [(0.040, -0.05), (0.046, 0.0), (0.040, 0.012), (0.032, 0.020), (0.044, 0.045), (0.032, 0.070), (0.022, 0.078)], brass, 24, 10, 0.006),
              lathe("roof", hang, (0, 0, 1), [(0.0, 0.034), (0.032, 0.030), (0.034, 0.010), (0.030, 0.000), (0.052, -0.022), (0.098, -0.052), (0.100, -0.070), (0.078, -0.074)], brass, 36, 14, 0.006),
              lathe("light", hang, (0, 0, 1), [(0.078, -0.070), (0.078, -0.190)], lantern, 36, 12, 0.0),
              lathe("base", hang, (0, 0, 1), [(0.074, -0.182), (0.096, -0.188), (0.096, -0.208), (0.080, -0.218), (0.0, -0.222)], brass, 36, 14, 0.006)]
    for a in np.linspace(0, 2 * math.pi, 6, endpoint=False) + 0.35:
        foot = hang + np.array([0.080 * math.cos(a), 0.080 * math.sin(a), -0.066])
        parts.append(tube_pair("stay", [foot, foot - np.array([0, 0, 0.125])], 0.0075, brass, 8, 2, 4))
    return parts


def snout(p, front, radius):
    """An egg-shaped barrel along the craft, as wide as the hull amidships."""
    y = p[..., 1]
    stations = [front, front + 0.23, -0.42, -0.10, 0.25, 0.60, 0.85]
    flare = lerp(y, [front, front + 0.14, front + 0.40], [radius, radius + 0.068, radius + 0.210])
    wide = np.maximum(smin(flare, outline(y) + 0.004 - lerp(y, [-0.10, 0.25, 0.60, 0.85], [0.0, 0.018, 0.016, 0.060]), 0.03), 0.10)
    tall = lerp(y, stations, [radius, 0.476, 0.482, 0.462, 0.440, 0.390, 0.270])
    middle = lerp(y, [front, -0.5, 0.0], [0.505, 0.500, 0.480])
    return (np.hypot(p[..., 0] / wide, (p[..., 2] - middle) / tall) - 1) * tall * 0.9


def snouted(top, front, radius):
    """A deck and hull behind a barrel nose that swallows the bow; the well is cut last so the flanks stay full below it."""
    deck = decked(top, 0.16, 0.0)

    def barrel(p):
        y = p[..., 1]
        lid = (p[..., 2] - lerp(y, [-0.50, -0.32, -0.14, 0.02], [1.20, 0.84, 0.60, 0.46])) * 0.6
        return -smin(smin(-snout(p, front, radius), -lid, 0.08), -np.maximum(front - y, y - 0.84), 0.05)

    def behind(p):
        body = np.minimum(deck(p), hull_field(p, 0.0))
        return np.maximum(body, snout(p, front, radius) - lerp(p[..., 1], [-0.62, -0.38, -0.15, 0.0], [-0.015, 0.012, 0.50, 50.0]))
    return cut(union(behind, barrel, k=0.05), well_field, k=0.05)


def bullet_body():
    return snouted(rows(
        (-0.98, 0.620, 0.620, 0.619, 0.618, 0.616, 0.614, 0.610),
        (-0.70, 0.620, 0.620, 0.620, 0.620, 0.618, 0.616, 0.610),
        (-0.44, 0.830, 0.820, 0.790, 0.750, 0.715, 0.665, 0.610),
        (-0.20, 0.860, 0.850, 0.820, 0.790, 0.780, 0.735, 0.600),
        *STERN_ROWS), -0.885, 0.425)


def keyhole(width=1.0):
    """A keyhole one unit wide at the eye."""
    eye = lambda p: np.hypot(p[..., 0], p[..., 1] - 0.34 * width) - 0.50 * width
    skirt = closed([(-0.16 * width, 0.2 * width), (0.16 * width, 0.2 * width), (0.42 * width, -1.05 * width), (-0.42 * width, -1.05 * width)], smooth_line=False)[0]
    return union(eye, skirt, k=0.05 * width), (vec(-0.55 * width, -1.1 * width), vec(0.55 * width, 0.9 * width))


def brushed(n):
    """Machined steel: rings of fine scratches, bright on top."""
    up = n("ShaderNodeSeparateXYZ", {0: n("ShaderNodeNewGeometry").outputs["Normal"]}).outputs[2]
    reach = n("ShaderNodeVectorMath", {0: flat_at(n)}, operation="LENGTH").outputs["Value"]
    scratch = n("ShaderNodeTexNoise", {"Vector": n("ShaderNodeCombineXYZ", {0: n.math("MULTIPLY", reach, 90.0)}).outputs[0], "Scale": 1.0, "Detail": 3.0}).outputs[0]
    patch = n("ShaderNodeTexNoise", {"Vector": coords(n), "Scale": 4.0, "Detail": 3.0}).outputs[0]
    value = n.math("ADD", n.math("MULTIPLY", up, 0.16), n.math("ADD", n.math("MULTIPLY", scratch, 0.42), n.math("MULTIPLY", patch, 0.42)))
    return n.ramp(value, (0.20, (0.62, 0.58, 0.58)), (0.45, (0.86, 0.83, 0.81)), (0.65, (1.0, 1.0, 1.0)))


def broker_bullet():
    green = material("gloss:primary", "#46ae74", mottled(0.90, 4), rough=0.32, coat=0.5)
    cream = material("gloss:secondary", "#fff0d8", mottled(0.95, 4), rough=0.34, coat=0.45)
    hide = material("cloth:secondary", "#f3dfbd", mottled(0.92, 7), rough=0.55)
    steel = material("metal:door", "#d6cabf", brushed, rough=0.42, metal=0.15)
    slate = material("metal:slate", "#7d7a83", brushed, rough=0.45, metal=0.15)
    dark = material("ink:hole", "#2a2118", rough=0.7)
    shaft = material("metal:shaft", "#3b4354", gilded, rough=0.35, metal=0.4)
    amber = material("gloss:dial", "#8a6238", lens_light, rough=0.12, coat=1.0)
    lamp = material("glow:lamp", "#f7fcff", lamp_light, rough=0.12, glow=0.9, coat=1.0)
    brass = gold()
    body = bullet_body()
    bottom = lambda p: lerp(p[..., 1], [-0.95, -0.60, -0.10, 0.45, 0.92], [0.180, 0.190, 0.230, 0.285, 0.340]) - p[..., 2]

    def cockpit(p):
        """Negative over everything painted green round the seat."""
        y, z, inboard = p[..., 1], p[..., 2], -footprint()(p)
        behind_cowl = (0.015 + (0.70 - z) * 0.50 - y) * 0.9
        on_top = np.minimum(rail(y) + 0.125 - z, 0.07 - inboard)
        return np.maximum(np.maximum(behind_cowl, on_top), np.minimum(inboard - 0.135, 0.34 - y))
    behind_door = lambda p: (p[:, 1] < -0.87) & (np.hypot(p[:, 0], p[:, 2] - 0.505) < 0.38)
    stern, aft = float(unrolled()[0][-1]), float(stations(unrolled()[1][-1, 1]))
    keel, lining = grow(body, 0.005), grow(body, 0.004)
    parts = [
        carve("body", body, ((-0.60, -0.92, -0.06), (0.60, 0.98, 1.06)), 0.0092, cream, 3900, lambda p: (bottom(p) > 0.030) | (cockpit(p) < -0.030) | behind_door(p)),
        carve("lining", lambda p: np.maximum(lining(p), cockpit(p)), ((-0.60, -0.16, 0.42), (0.60, 0.98, 0.90)), 0.0085, green, 2000, lambda p: lining(p) < -0.0075)]
    parts.append(carve("keel", lambda p: np.maximum(keel(p), -bottom(p)), ((-0.60, -0.90, -0.06), (0.60, 0.98, 0.42)), 0.0085, green, 1300, lambda p: (keel(p) < -0.0075) | behind_door(p)))
    # Livery.
    cap = closed([(0, -0.862), (0.150, -0.858), (0.268, -0.840), (0.318, -0.740), (0.352, -0.560), (0.362, -0.380), (0.330, -0.235), (0.200, -0.170), (0, -0.150), (-0.200, -0.170), (-0.330, -0.235), (-0.362, -0.380), (-0.352, -0.560), (-0.318, -0.740), (-0.268, -0.840), (-0.150, -0.858)])
    band = within((lambda p: np.maximum(np.abs(p[..., 0]) - 0.062, cap[0](p)), (vec(-0.07, -0.9), vec(0.07, -0.12))), -1, 1)
    above = on_plane((0, 0, 1.2), (1, 0, 0), (0, 1, 0))
    parts += [inlay("cap", less(cap, (lambda p: np.abs(p[..., 0]) - 0.058, None)), above, body, green, 0.012, 0.012),
              inlay("sash", band, above, body, cream, 0.012, 0.010)]
    for sign in (1, -1):
        rim = np.array([(0.268, -0.845), (0.318, -0.740), (0.354, -0.560), (0.364, -0.380), (0.334, -0.232), (0.210, -0.164)])
        hits, _ = surface(body, np.column_stack([rim[:, 0] * sign, rim[:, 1], np.full(len(rim), 1.2)]), (0, 0, -1))
        parts.append(lace("piping", hits, body, 0.0095, brass, 70, 22, sink=-0.006))
        mirrored = (lambda place: place) if sign > 0 else flipped
        side = from_side(sign)
        fender = closed([(-0.825, 0.545), (-0.790, 0.680), (-0.690, 0.758), (-0.560, 0.780), (-0.400, 0.752), (-0.240, 0.690), (-0.100, 0.615), (-0.260, 0.632), (-0.420, 0.625), (-0.580, 0.585), (-0.720, 0.530)])
        eye = ellipse(-0.600, 0.668, 0.150, 0.054, 24)
        parts += [inlay("fender", fender, side, body, green, 0.010, 0.012), inlay("lamp", eye, side, grow(body, 0.010), lamp, 0.010, 0.012, crown=0.006)]
        # Gunwale: green lip, cream band, green band.
        rail_side = from_rail(sign)
        belt = closed([(-0.060, 0.190), (0.080, 0.110), (0.250, 0.055), (0.450, 0.040), (1.000, 0.036), (1.600, 0.036), (1.600, 0.105), (0.600, 0.105), (0.320, 0.108), (0.150, 0.125), (0.040, 0.165)])
        parts.append(inlay("belt", within(belt, -0.2, stern + 0.004), rail_side, body, green, 0.009, 0.012))
        lip = np.array([(0.040, 0.206), (0.080, 0.190), (0.130, 0.158), (0.260, 0.128), (0.450, 0.124), (0.800, 0.124), (1.150, 0.124), (stern, 0.124)])
        hits, _ = surface(body, *rail_side(curve(lip, 60)))
        parts.append(lace("lip", hits, body, [0.004, 0.009, 0.013] + [0.0165] * 57, cream, 130, 42, sink=0.002))
        pin = np.array([(-0.74, 0.105), (-0.64, 0.200), (-0.52, 0.315), (-0.38, 0.400), (-0.20, 0.440), (0.05, 0.445), (0.35, 0.448), (0.65, 0.470), (0.90, 0.488), (aft, 0.488)])
        hits, _ = surface(body, *flank(sign)(curve(pin, 90)))
        parts.append(lace("pinstripe", hits, body, 0.0115, brass, 150, 44, sink=-0.003))
        slant = lambda y, z: (y + (z - 0.29) * 0.55, z)
        box_line = lambda y0, y1, z0, z1: closed([slant(y0, z0), slant(y1, z0), slant(y1, z1), slant(y0, z1)], smooth_line=False)
        slots = [box_line(-0.150 + i * 0.082, -0.098 + i * 0.082, 0.232, 0.345) for i in range(3)]
        parts.append(inlay("vent", less(box_line(-0.180, 0.096, 0.205, 0.372), *slots), side, body, brass, 0.014, 0.008, fine=0.008, simple=0.002))
        parts += [inlay("slot", slot, side, body, dark, 0.003, 0.006, fine=0.012, simple=0.002) for slot in slots]
    # Vault door.
    ahead, face = (0, -1, 0), np.array([0, -0.880, 0.505])
    parts += [lathe("door", face, ahead, [(0.400, -0.04), (0.438, -0.02), (0.442, 0.018), (0.430, 0.032), (0.336, 0.036), (0.326, 0.028), (0.320, 0.006)], steel, 72, 32, 0.010, hint=(1, 0, 0)),
              lathe("well", face, ahead, [(0.330, 0.012), (0.316, 0.006), (0.270, 0.014), (0.130, 0.022)], slate, 64, 28, 0.010),
              lathe("rim", face, ahead, [(0.318, 0.004), (0.327, 0.016), (0.335, 0.040), (0.326, 0.044), (0.316, 0.020)], brass, 64, 28, 0.003),
              lathe("hub", face, ahead, [(0.136, 0.010), (0.136, 0.048), (0.125, 0.066), (0.107, 0.068), (0.096, 0.060), (0.0, 0.060)], brass, 48, 20, 0.008)]
    hub_front = plane(face + np.array([0, -0.060, 0]), (0, -1, 0))
    parts.append(inlay("lock", keyhole(0.062), on_plane(face + np.array([0, -0.06, 0.004]), (1, 0, 0), (0, 0, 1)), hub_front, dark, 0.004, 0.004, fine=0.006, simple=0.0015))
    for i in range(6):
        a = math.pi / 2 + i * math.pi / 3
        out = np.array([math.cos(a), 0, math.sin(a)])
        parts.append(lathe("spoke", face + np.array([0, -0.036, 0]), out, [(0.0225, 0.113), (0.0250, 0.210), (0.0325, 0.238), (0.0325, 0.264), (0.0, 0.272)], brass, 20, 9, 0.010, hint=(0, 1, 0)))
    for i in range(8):
        a = math.pi / 2 + i * math.pi / 4
        parts.append(dome("rivet", face + np.array([0.383 * math.cos(a), -0.032, 0.383 * math.sin(a)]), ahead, 0.028, 0.025, brass, 20, 9))
    # Seat and steering.
    parts.append((sculpt("saddle", saddle_field(0.010, 0.215), ((-0.27, -0.32, 0.48), (0.27, 0.92, 1.10)), 0.007, hide), 1500))
    shell = cup_field(-0.002, 0.052, 0.46, 0.030, 0.370, 0.34)
    astern = on_plane((0, 0.835, 0.780), (-1, 0, 0), (0, 0.33, 0.94))
    parts += [inlay("badge", ellipse(0, 0, 0.092, 0.092), astern, shell, brass, 0.014, 0.012, simple=0.002),
              inlay("lock", keyhole(0.066), (lambda q: astern(q + vec(0, 0.006))), grow(shell, 0.013), dark, 0.004, 0.004, fine=0.006, simple=0.0015)]
    parts += cup(green, green, brass, 0.370, 0.052, 0.34, 0.016) + mats(body, material("rubber:mat", "#23563a", rough=0.7, bump=ribs))
    neck = tube([(0, -0.250, 0.88), (0, -0.215, 0.99), (0, -0.190, 1.070)], [0.152, 0.120, 0.112], k=0.05)
    head = box((0, -0.196, 1.095), (0.138, 0.105, 0.062), 0.050, (16, 0, 0))
    column = union(neck, head, k=0.05)
    parts.append((sculpt("column", column, ((-0.22, -0.45, 0.80), (0.22, -0.02, 1.22)), 0.006, green), 1000))
    chest = on_plane((0, -0.32, 1.02), (1, 0, 0), (0, 0.30, 0.95))
    ribbon = closed([(0.052, -0.13), (0.094, -0.13), (0.108, 0.088), (0.067, 0.088)], smooth_line=False)
    for sign in (1, -1):
        parts.append(inlay("sash", (lambda p, s=sign: ribbon[0](p * vec(s, 1)), (vec(-0.12, -0.14), vec(0.12, 0.14))), chest, column, cream, 0.006, 0.006, fine=0.008))
    parts.append(inlay("lock", (lambda p: np.abs(keyhole(0.046)[0](p)) - 0.0055, (vec(-0.04, -0.07), vec(0.04, 0.06))), chest, column, brass, 0.008, 0.005, fine=0.005, simple=0.0015))
    parts.append(inlay("lock", keyhole(0.044), chest, column, dark, 0.004, 0.004, fine=0.006, simple=0.0015))
    parts += [lathe("dial", (0, -0.190, 1.150), (0, -0.10, 0.99), [(0.098, -0.012), (0.112, 0.004), (0.106, 0.022), (0.088, 0.028), (0.080, 0.020)], brass, 44, 18, 0.006),
              lathe("glass", (0, -0.190, 1.150), (0, -0.10, 0.99), [(0.083, 0.016), (0.060, 0.028), (0.030, 0.034), (0.0, 0.036)], amber, 36, 14, 0.004)]
    return parts + yoke(shaft) + grips(hide, brass, brass, 4)


def sand(n):
    """Packed sand: warm grains, a few dark and a few bright."""
    where = coords(n)
    patch = n("ShaderNodeTexNoise", {"Vector": where, "Scale": 5.0, "Detail": 4.0}).outputs[0]
    grain = n("ShaderNodeTexNoise", {"Vector": where, "Scale": 130.0, "Detail": 2.0}).outputs[0]
    base = n.ramp(n.math("ADD", n.math("MULTIPLY", patch, 0.45), n.math("MULTIPLY", grain, 0.55)), (0.32, (0.80, 0.70, 0.56)), (0.50, (0.95, 0.91, 0.84)), (0.62, (1.0, 1.0, 1.0)))
    cells = n("ShaderNodeTexVoronoi", {"Vector": where, "Scale": 34.0}, feature="F1").outputs["Distance"]
    specks = n.ramp(cells, (0.0, (0.52, 0.36, 0.22)), (0.10, (0.62, 0.46, 0.32)), (0.17, (1.0, 1.0, 1.0)))
    return n("ShaderNodeMix", {6: base, 7: specks, 0: 1.0}, data_type="RGBA", blend_type="MULTIPLY").outputs[2]


def grainy(n):
    return n("ShaderNodeTexNoise", {"Vector": coords(n), "Scale": 95.0, "Detail": 3.0}).outputs[0], 0.004


def dotted(n):
    """A starfish: the tint is its pale dots, where depth runs out, and the map burns the rest down to ember."""
    where = n("ShaderNodeTexNoise", {"Vector": coords(n), "Scale": 30.0, "Detail": 3.0}).outputs[0]
    base = n.ramp(where, (0.35, (0.80, 0.20, 0.05)), (0.65, (0.96, 0.33, 0.09)))
    dots = n.ramp(depth_at(n, 30), (0.0, (1.0, 1.0, 1.0)), (0.36, (1.0, 1.0, 1.0)), (0.48, (0.0, 0.0, 0.0)))
    return n("ShaderNodeMix", {6: base, 7: (1.0, 1.0, 1.0, 1.0), 0: dots}, data_type="RGBA").outputs[2]


def starfish(center, across, up, size, mat):
    """Five knobbly arms lying on the cowl."""
    axis = frame(np.cross(across, up), across)
    turn = np.array(axis, dtype=np.float32).T
    angles = [math.pi / 2 + 0.16 + i * 2 * math.pi / 5 for i in range(5)]
    arms = [tube([(0, 0, 0.012), (0.55 * size * math.cos(a), 0.55 * size * math.sin(a), 0.004), (size * math.cos(a + 0.10), size * math.sin(a + 0.10), -0.020)], [0.055 * size / 0.18, 0.040 * size / 0.18, 0.020 * size / 0.18], k=0.02) for a in angles]
    local = union(*arms, k=0.045)
    field = lambda p: local((p - vec(*center)) @ turn)
    reach = size * 1.25
    low, high = np.array(center) - reach, np.array(center) + reach
    star = sculpt("star", field, (tuple(low), tuple(high)), 0.0055, mat)
    p, _ = vertices(star)
    q = (p - np.array(center, dtype=np.float32)) @ turn
    spots = [(0, 0, 0.0)] + [(r * size * math.cos(a), r * size * math.sin(a), 0.0055) for a in angles for r in (0.30, 0.52, 0.72)]
    near = np.min([np.hypot(q[:, 0] - x, q[:, 1] - y) + less_by for x, y, less_by in spots], 0)
    keep(star, q[:, :2], np.where(q[:, 2] > 0, near, 1.0))
    return star, 700


def scallop(center, normal, up, size, mat):
    """A fan shell: ribs from a hinge, resting on a surface."""
    normal, up = np.array(normal, dtype=float), np.array(up, dtype=float)
    side, up, out = np.cross(up, normal), up, normal
    turn = np.stack([side / np.linalg.norm(side), up / np.linalg.norm(up), out / np.linalg.norm(out)], 1).astype(np.float32)

    def field(p):
        q = (p - vec(*center)) @ turn / size
        x, y, z = q[..., 0], q[..., 1] + 0.62, q[..., 2]
        angle, r = np.arctan2(x, y), np.hypot(x, y)
        rib = np.abs(np.cos(angle * 6.0))
        edge = 1.42 + 0.07 * rib - 0.10 * angle ** 2
        body = np.maximum(r - edge, (np.abs(angle) - 1.02) * np.maximum(r, 0.15))
        height = 0.42 * np.sqrt(np.clip(1 - (r / edge) ** 2.6, 0, 1)) * (0.80 + 0.20 * rib)
        fan = np.maximum(body, np.abs(z) - height)
        hinge = np.sqrt((x / 0.36) ** 2 + ((y - 0.02) / 0.15) ** 2 + (z / 0.17) ** 2) - 1
        return smin(fan, hinge * 0.15, 0.05) * size * 0.8
    reach = size * 1.15
    return sculpt("shell", field, (tuple(np.array(center) - reach), tuple(np.array(center) + reach)), 0.0055, mat), 520


def scoop(sign, mat):
    """A toy shovel head on the end of the bar, dished toward the bow."""
    middle = (sign * 0.535, -0.176, 1.088)
    turn = dict(x=-28, y=0, z=0)
    outer = box(middle, (0.122, 0.036, 0.108), 0.032)
    dish = box((middle[0], middle[1] - 0.036, middle[2]), (0.092, 0.040, 0.078), 0.024)
    blade = turned(cut(outer, dish, k=0.012), middle, tuple(turn.values()))
    neck = tube([(sign * 0.372, -0.169, 1.0755), (sign * 0.440, -0.172, 1.078)], [0.048, 0.050], k=0.01)
    field = union(blade, neck, k=0.018)
    ends = sorted((sign * 0.30, sign * 0.70))
    return sculpt("scoop", field, ((ends[0], -0.30, 0.94), (ends[1], -0.05, 1.22)), 0.0055, mat), 620


def skiff_deck():
    return cut(decked(rows(
        (-0.98, 0.640, 0.640, 0.639, 0.638, 0.636, 0.632, 0.622),
        (-0.92, 0.742, 0.738, 0.728, 0.715, 0.696, 0.668, 0.628),
        (-0.80, 0.822, 0.814, 0.796, 0.780, 0.760, 0.720, 0.635),
        (-0.62, 0.895, 0.884, 0.852, 0.830, 0.822, 0.778, 0.640),
        (-0.44, 0.950, 0.932, 0.878, 0.838, 0.842, 0.795, 0.632),
        (-0.32, 0.960, 0.938, 0.872, 0.822, 0.838, 0.792, 0.625),
        (-0.18, 0.900, 0.876, 0.810, 0.772, 0.806, 0.772, 0.625),
        (-0.05, 0.785, 0.765, 0.710, 0.690, 0.748, 0.735, 0.630),
        (0.08, 0.640, 0.635, 0.620, 0.620, 0.660, 0.658, 0.590),
        (0.22, 0.560, 0.560, 0.560, 0.562, 0.608, 0.622, 0.590),
        (0.42, 0.540, 0.540, 0.545, 0.560, 0.632, 0.655, 0.625),
        (0.65, 0.545, 0.545, 0.555, 0.585, 0.705, 0.735, 0.700),
        (0.80, 0.560, 0.560, 0.575, 0.640, 0.765, 0.785, 0.750),
        (0.86, 0.700, 0.700, 0.710, 0.740, 0.785, 0.795, 0.765),
        (0.92, 0.790, 0.790, 0.790, 0.792, 0.795, 0.796, 0.775)), tuck=0.10), well_field, k=0.05)


SURF = [(-0.545, 0.030), (-0.440, 0.105), (-0.330, 0.165), (-0.215, 0.180), (-0.120, 0.148), (-0.080, 0.090), (-0.105, 0.044), (-0.150, 0.044), (-0.168, 0.076), (-0.142, 0.100), (-0.180, 0.112), (-0.222, 0.086), (-0.232, 0.050), (-0.215, 0.028)]


def surf(start, long, tall):
    """One curling wave on the flank, as a drawing over the rail."""
    return closed([(start + (x + 0.545) / 0.465 * long, 0.030 + (y - 0.030) / 0.150 * tall) for x, y in SURF], 140)


def sandbox_skiff():
    yellow = material("gloss:primary", "#ffc928", mottled(0.92, 4), rough=0.30, coat=0.5)
    beach = material("sand:body", "#f0d3a0", sand, rough=0.88, bump=grainy)
    teal = material("gloss:accent", "#16aea6", mottled(0.92, 5), rough=0.32, coat=0.5)
    coral = material("gloss:secondary", "#ff6f55", mottled(0.92, 7), rough=0.34, coat=0.4)
    ember = material("cloth:starfish", "#ffdca0", dotted, rough=0.62, bump=grainy)
    pearl = material("gloss:shell", "#ffe2a4", mottled(0.86, 9), rough=0.42, coat=0.3)
    lamp = material("glow:lamp", "#f7fcff", lamp_light, rough=0.12, glow=0.9, coat=1.0)
    dark = material("ink:window", "#6e5335", rough=0.8)
    pole = material("gloss:pole", "#c9553c", rough=0.4, coat=0.3)
    body, stern = skiff_deck(), float(unrolled()[0][-1])
    parts = [
        carve("hull", hull_field, HULL, 0.010, yellow, 2500, over_hull),
        carve("deck", body, ((-0.60, -1.04, 0.36), (0.60, 0.98, 1.05)), 0.0085, beach, 4700, under_deck),
        molding("rail", loop(0.008, -0.014), 0.030, 0.034, yellow),
        starfish((0.0, -0.690, 0.866), (1, 0, 0), (0, 0.88, 0.47), 0.195, ember),
    ]
    for sign in (1, -1):
        mirrored = (lambda place: place) if sign > 0 else flipped
        eye = closed(LAMP)
        parts.append(inlay("lamp", eye, mirrored(lamp_place()), body, lamp, 0.010, 0.012, crown=0.006, skirt=0.014))
        lid = closed([(x * 1.17 + 0.004, y * 1.42 + 0.002) for x, y in LAMP])
        parts.append(inlay("lid", less(lid, eye), mirrored(lamp_place()), body, beach, 0.024, 0.014, fine=0.009, skirt=0.014))
        side = from_rail(sign)
        for start, long, tall in ((-0.560, 0.480, 0.160), (0.110, 0.790, 0.190)):
            wave = surf(start, long, tall)
            parts.append(inlay("wave", wave, side, body, teal, 0.007, 0.010))
            crest = [(start + (x + 0.545) / 0.465 * long, 0.030 + (y - 0.030) / 0.150 * tall) for x, y in SURF[:12]]
            origins, direction = side(np.array(crest))
            hits, _ = surface(body, origins, direction)
            parts.append(lace("foam", hits, body, [0.012, 0.019, 0.022, 0.023, 0.022, 0.020, 0.018, 0.017, 0.016, 0.014, 0.012, 0.010], beach, 110, 34, sink=0.002, sides=10, low_sides=5))
        spot, _ = surface(body, *side(np.array([[0.045, 0.100]])))
        parts.append(scallop(tuple(spot[0] + np.array([sign * 0.020, 0, 0])), (sign * 0.95, -0.14, 0.28), (0, 0.05, 1), 0.112, pearl))
    spot, _ = surface(body, *from_rail(1)(np.array([[stern, 0.130]])))
    parts.append(scallop(tuple(spot[0] + np.array([0, 0.020, 0])), (0, 0.96, 0.28), (0, 0, 1), 0.120, pearl))
    v = np.linspace(-0.80, 0.80, 130)
    swell = smooth(0.80 - np.abs(v), 0.0, 0.20)
    parts.append(molding("lip", shoreline(-0.80, 0.80, 130, -0.030 + 0.026 * swell, 0.032), 0.020, 0.004 + 0.022 * swell, beach, coarse=34, ring=False))
    # Bucket seat with its handle over the back.
    middle = (0, 0.290, 0.0)
    parts += [lathe("bucket", middle, (0, 0, 1), [(0.196, 0.46), (0.232, 0.640), (0.246, 0.650), (0.250, 0.690), (0.240, 0.706), (0.222, 0.704), (0.205, 0.716), (0.120, 0.728), (0.0, 0.730)], yellow, 56, 24, 0.008)]
    for i in range(18):
        a = 2 * math.pi * i / 18
        out = np.array([math.cos(a), math.sin(a), 0])
        parts.append(tube_pair("flute", [np.array(middle) + out * 0.206 + [0, 0, 0.50], np.array(middle) + out * 0.2305 + [0, 0, 0.622]], [0.013, 0.016], yellow, 10, 2, 4))

    def back(p):
        y = p[..., 1] - 0.290 - 0.16 * (p[..., 2] - 0.70)
        r = np.hypot(p[..., 0], y)
        top = 0.985 - 1.9 * np.clip(np.abs(p[..., 0]) - 0.02, 0, 1) ** 2
        wall = np.abs(r - 0.262) - 0.020
        return -smin(-np.maximum(wall, 0.66 - p[..., 2]), -np.maximum(p[..., 2] - top, 0.08 - y), 0.03)
    parts.append((sculpt("back", back, ((-0.32, 0.30, 0.62), (0.32, 0.70, 1.04)), 0.0065, yellow), 700))
    arch = curve([(0.285, 0.400, 0.690), (0.300, 0.450, 0.820), (0.292, 0.520, 1.000), (0.225, 0.580, 1.140), (0.110, 0.610, 1.205), (0, 0.618, 1.222), (-0.110, 0.610, 1.205), (-0.225, 0.580, 1.140), (-0.292, 0.520, 1.000), (-0.300, 0.450, 0.820), (-0.285, 0.400, 0.690)], 110)
    parts += [tube_pair("handle", arch, 0.0255, yellow, 16, 26, 8), tube_pair("sleeve", arch[43:67], [0.026] + [0.043] * 22 + [0.026], yellow, 18, 8, 10)]
    for sign in (1, -1):
        parts.append(dome("pin", (sign * 0.300, 0.400, 0.690), (sign * 1.0, 0, 0), 0.036, 0.020, yellow, 18, 8))
    # Sandcastle on the stern.
    keep_at = np.array([0.185, 0.765, 0.0])

    def castle(p):
        q = p - vec(*keep_at)
        r, a, z = np.hypot(q[..., 0], q[..., 1]), np.arctan2(q[..., 1], q[..., 0]), q[..., 2]

        def tower(radius, low, high, flare, teeth):
            wide = radius + flare * smooth(z, high - 0.075, high - 0.060) - 0.06 * (z - low)
            wall = np.maximum(r - wide, np.maximum(low - z, z - high))
            notch = np.maximum(np.cos(a * teeth) * 0.030 + 0.002, high - 0.026 - z)
            hollow = np.maximum(r - wide + 0.030, high - 0.030 - z)
            return np.maximum(np.maximum(wall, -np.maximum(notch, wide - 0.040 - r)), -hollow)
        return np.minimum(tower(0.132, 0.54, 0.905, 0.016, 7), tower(0.080, 0.86, 1.035, 0.012, 5))
    parts.append((sculpt("castle", castle, ((0.005, 0.585, 0.53), (0.365, 0.945, 1.06)), 0.0055, beach), 1500))
    round_wall = lambda p: np.hypot(p[..., 0] - keep_at[0], p[..., 1] - keep_at[1]) - lerp(p[..., 2], [0.54, 0.89, 0.90, 1.03], [0.132, 0.112, 0.078, 0.072])
    arched = lambda w, h: (lambda p: np.maximum(np.hypot(p[..., 0], np.maximum(p[..., 1], 0)) - w, -h - p[..., 1]), (vec(-w, -h), vec(w, w)))
    for a, z, w in ((-60, 0.760, 0.024), (15, 0.760, 0.024), (90, 0.760, 0.024), (-60, 0.962, 0.014), (30, 0.962, 0.014), (120, 0.962, 0.014)):
        out = np.array([math.cos(math.radians(a)), math.sin(math.radians(a)), 0])
        parts.append(inlay("window", arched(w, w * 1.3), on_plane(keep_at + out * 0.10 + [0, 0, z], (-out[1], out[0], 0), (0, 0, 1)), round_wall, dark, 0.004, 0.004, fine=0.006, simple=0.002))
    top = keep_at + [0, 0, 1.0]
    parts += [tube_pair("mast", [top, top + [0, 0, 0.21]], 0.0095, pole, 10, 2, 6), dome("knob", top + [0, 0, 0.205], (0, 0, 1), 0.014, 0.012, pole, 12, 6),
              plate("flag", closed([(0.0, 0.0), (0.060, -0.018), (0.128, -0.042), (0.060, -0.066), (0.0, -0.088)], smooth_line=False), top + [0, 0, 0.200], (0.75, 0.66, 0), (0, 0, 1), 0.007, coral, 0.006, 0.010, 0.08)]
    # Column, cap and shovels.
    parts.append((sculpt("column", column_field(0.034), ((-0.33, -0.50, 0.78), (0.33, -0.02, 1.30)), 0.006, teal), 1300))
    parts.append((sculpt("pod", lambda p: pod_shape(p, -0.058, 0.064), ((-0.20, -0.42, 0.92), (0.20, -0.06, 1.30)), 0.005, yellow), 500))
    parts.append(lathe("collar", (0, -0.262, 0.905), (0, 0.10, 0.995), [(0.150, -0.05), (0.205, -0.03), (0.212, 0.000), (0.200, 0.026), (0.160, 0.036), (0.090, 0.040)], yellow, 44, 18, 0.014))
    for sign in (1, -1):
        parts += [tube_pair("shaft", [(sign * 0.225, -0.169, 1.0755), (sign * 0.395, -0.170, 1.0765)], 0.0415, teal, 20, 2, 12), scoop(sign, coral)]
    return parts + mats(body, material("rubber:mat", "#0f7d78", rough=0.7, bump=ribs))

def duck_deck():
    lower = decked(rows(
        (-0.98, 0.640, 0.640, 0.639, 0.638, 0.636, 0.632, 0.622),
        (-0.92, 0.700, 0.698, 0.694, 0.688, 0.678, 0.660, 0.628),
        (-0.80, 0.740, 0.738, 0.734, 0.732, 0.728, 0.705, 0.635),
        (-0.62, 0.790, 0.788, 0.782, 0.784, 0.794, 0.762, 0.640),
        (-0.44, 0.830, 0.826, 0.812, 0.812, 0.838, 0.796, 0.632),
        (-0.32, 0.850, 0.840, 0.815, 0.806, 0.838, 0.794, 0.620),
        (-0.18, 0.840, 0.826, 0.790, 0.766, 0.806, 0.768, 0.605),
        (-0.05, 0.770, 0.750, 0.700, 0.690, 0.744, 0.722, 0.590),
        (0.08, 0.640, 0.635, 0.620, 0.625, 0.682, 0.678, 0.575),
        (0.22, 0.560, 0.560, 0.560, 0.572, 0.640, 0.646, 0.575),
        (0.42, 0.540, 0.540, 0.545, 0.560, 0.620, 0.632, 0.585),
        (0.65, 0.545, 0.545, 0.555, 0.585, 0.635, 0.645, 0.605),
        (0.80, 0.580, 0.580, 0.590, 0.625, 0.655, 0.660, 0.625),
        (0.86, 0.645, 0.645, 0.648, 0.652, 0.658, 0.660, 0.640),
        (0.92, 0.655, 0.655, 0.655, 0.656, 0.656, 0.656, 0.650)))
    head = ellipsoid((0, -0.470, 0.705), (0.385, 0.400, 0.325))
    tail = turned(ellipsoid((0, 0.760, 0.860), (0.165, 0.112, 0.225)), (0, 0.760, 0.860), (-24, 0, 0))
    tuft = turned(ellipsoid((0, 0.865, 0.735), (0.125, 0.085, 0.140)), (0, 0.865, 0.735), (-52, 0, 0))
    rump = union(ellipsoid((0, 0.640, 0.620), (0.290, 0.220, 0.170)), union(tail, tuft, k=0.020), k=0.06)
    return cut(union(union(lower, head, k=0.05), rump, k=0.05), well_field, k=0.05)


def bill(p):
    """A broad smiling beak: upper bill over a tucked lower lip, with a soft ridge."""
    x, y, z = np.abs(p[..., 0]), p[..., 1], p[..., 2]
    bend = 0.42 * np.clip(-0.800 - y, -0.2, 0.3) - 0.85 * x ** 2
    q = np.stack([x, y, z - bend * 0.55], -1)
    upper = ellipsoid((0, -0.790, 0.722), (0.292, 0.212, 0.078))(q)
    ridge = ellipsoid((0, -0.760, 0.772), (0.125, 0.155, 0.066))(q)
    lower = ellipsoid((0, -0.780, 0.662), (0.245, 0.172, 0.064))(q)
    nostril = np.sqrt(((x - 0.058) / 0.016) ** 2 + ((y + 0.850) / 0.024) ** 2 + ((z - 0.796) / 0.03) ** 2) - 1
    top = smin(upper, ridge, 0.05)
    return np.maximum(smin(top, lower, 0.012), -nostril * 0.016)


def roped(n):
    """Twisted strands."""
    where = n("ShaderNodeVectorMath", {0: coords(n), 1: (1.0, 1.0, 1.0)}, operation="DOT_PRODUCT").outputs["Value"]
    return n.ramp(n.math("PINGPONG", n.math("MULTIPLY", where, 62.0), 1.0), (0.0, (0.60, 0.46, 0.32)), (0.30, (0.90, 0.82, 0.70)), (0.6, (1.0, 1.0, 1.0)))


def striped(n):
    """Eight bands round a ring, white and orange."""
    x, y = (n("ShaderNodeSeparateXYZ", {0: flat_at(n)}).outputs[i] for i in (0, 1))
    turn = n.math("FRACT", n.math("ADD", n.math("MULTIPLY", n.math("ARCTAN2", y, x), 4 / (2 * math.pi)), 4.30))
    return n.ramp(n.math("ABSOLUTE", n.math("SUBTRACT", turn, 0.5)), (0.0, (1.0, 0.96, 0.89)), (0.236, (1.0, 0.96, 0.89)), (0.262, (1.0, 0.145, 0.012)), (0.5, (1.0, 0.145, 0.012)))


def life_ring(sign, white, rope):
    """A lifebuoy leaning on the flank with its line looped round it."""
    middle, out = np.array([sign * 0.560, 0.400, 0.655]), np.array([sign * 0.86, -0.38, 0.30])
    across, up, axis = frame(out, (0, 1, 0))
    a = np.linspace(0, 2 * math.pi, 23)
    ring = np.stack([0.108 + 0.052 * np.cos(a), 0.052 * np.sin(a)], 1)
    b = np.linspace(0, 2 * math.pi, 11)
    parts = [lathe("ring", middle, out, ring, white, 48, 18, 0.0, hint=(0, 1, 0))]
    data = parts[0][1]
    light = lathe("ringlet", middle, out, np.stack([0.108 + 0.053 * np.cos(b), 0.053 * np.sin(b)], 1), white, 4, 30, 0.0, hint=(0, 1, 0))
    bpy.data.objects.remove(data)
    bpy.data.objects.remove(light[0])
    parts = [(parts[0][0], light[1])]
    line = []
    for t in np.linspace(0, 2 * math.pi, 40, endpoint=False):
        droop = 0.172 + 0.020 * abs(math.sin(2 * t + 0.4))
        line.append(middle - axis * 0.012 + across * droop * math.cos(t) + up * droop * math.sin(t))
    parts.append(tube_pair("rope", np.array(line + line[:1]), 0.0135, rope, 10, 25, 5))
    tail = curve([middle + across * 0.150 + up * 0.090, middle + across * 0.235 + up * 0.075, middle + across * 0.262 - up * 0.010 - axis * 0.03, middle + across * 0.205 - up * 0.075 - axis * 0.02, middle + across * 0.135 - up * 0.100], 40)
    parts.append(tube_pair("rope", tail, 0.0135, rope, 10, 10, 5))
    return parts


def cream_light(n):
    return n.ramp(depth_at(n, 20), (0.0, (0.90, 0.72, 0.40)), (0.22, (1.0, 0.90, 0.64)), (0.65, (1.0, 1.0, 1.0)))


WING = [(-0.300, -0.030), (-0.262, 0.062), (-0.160, 0.104), (-0.030, 0.108), (0.100, 0.138), (0.230, 0.195), (0.300, 0.208), (0.318, 0.168), (0.262, 0.096), (0.180, 0.050), (0.262, 0.062), (0.298, 0.040), (0.262, -0.014), (0.160, -0.050), (0.215, -0.056), (0.228, -0.086), (0.160, -0.122), (0.040, -0.148), (-0.110, -0.148), (-0.240, -0.108)]


def duck_craft():
    yellow = material("gloss:primary", "#ffcb1f", mottled(0.93, 3), rough=0.24, coat=0.7)
    pale = material("gloss:secondary", "#f2e9da", mottled(0.93, 4), rough=0.36, coat=0.4)
    teal = material("gloss:accent", "#0fa79f", mottled(0.92, 5), rough=0.32, coat=0.4)
    vinyl = material("cloth:accent", "#0f9f98", mottled(0.88, 6), rough=0.5, coat=0.1)
    beak = material("gloss:decal", "#ff8420", mottled(0.86, 5), rough=0.30, coat=0.6)
    black = material("eye:pupil", "#1d1a1c", rough=0.10, coat=1.0)
    shine = material("glow:shine", "#ffffff", rough=0.1, glow=0.6)
    lamp = material("glow:lamp", "#fffdf0", cream_light, rough=0.12, glow=0.9, coat=1.0)
    bezel = material("gloss:bezel", "#ecdcb4", rough=0.35, coat=0.4)
    shaft = material("metal:shaft", "#4a5260", gilded, rough=0.35, metal=0.4)
    ring = material("gloss:ring", "#ffffff", striped, rough=0.38, coat=0.3)
    rope = material("cloth:rope", "#e8cf9c", roped, rough=0.8)
    brass = gold()
    body = duck_deck()
    parts = [
        carve("hull", hull_field, HULL, 0.010, pale, 2500, over_hull),
        carve("deck", body, ((-0.60, -1.04, 0.36), (0.60, 1.02, 1.08)), 0.0085, yellow, 5400, under_deck),
        molding("rail", loop(0.010, 0.004), 0.030, 0.034, yellow),
        molding("stripe", loop(0.004, -0.050), 0.020, 0.026, teal),
        (sculpt("bill", bill, ((-0.34, -1.04, 0.54), (0.34, -0.54, 0.92)), 0.0060, beak), 1300),
        (sculpt("saddle", saddle_field(), ((-0.27, -0.32, 0.48), (0.27, 0.82, 1.06)), 0.007, vinyl), 1500),
    ]
    head = ellipsoid((0, -0.470, 0.705), (0.385, 0.400, 0.325))
    wing_line = closed(WING)[0]
    for sign in (1, -1):
        mirrored = (lambda place: place) if sign > 0 else flipped
        look = np.array([sign * 0.47, -0.76, 0.33])
        spot, normal = surface(head, [np.array([0, -0.470, 0.705]) + look], -look)
        spot, normal = spot[0], normal[0]
        parts += [lathe("eye", spot, normal, [(0.078, -0.014), (0.070, 0.008), (0.048, 0.017), (0.0, 0.021)], black, 36, 16, 0.006, oval=(0.74, 1.0), hint=(normal[1] * -1, normal[0], 0)),
                  dome("shine", spot + normal * 0.0135 + 0.036 * (np.array([0, 0, 1.0]) - normal * normal[2]), normal, 0.020, 0.008, shine, 18, 12)]
        eye = closed([(x * 0.80, y * 1.02 - 0.004) for x, y in [(-0.150, -0.030), (-0.090, 0.034), (0.000, 0.064), (0.100, 0.060), (0.150, 0.022), (0.110, -0.032), (0.010, -0.062), (-0.100, -0.062)]])
        lid = closed([(x * 0.98, y * 1.34 - 0.004) for x, y in [(-0.150, -0.030), (-0.090, 0.034), (0.000, 0.064), (0.100, 0.060), (0.150, 0.022), (0.110, -0.032), (0.010, -0.062), (-0.100, -0.062)]])
        spot_on = mirrored(on_plane((0.420, -0.470, 0.775), (0.22, 0.97, 0.05), (-0.62, 0.0, 0.78)))
        parts += [inlay("bezel", less(lid, eye), spot_on, body, bezel, 0.013, 0.010, fine=0.009), inlay("lamp", eye, spot_on, body, lamp, 0.010, 0.012, crown=0.006)]
        wing = (lambda p, s=sign: wing_line(p * vec(s, 1)), (vec(-0.36, -0.20), vec(0.36, 0.24)))
        parts.append(plate("wing", wing, (sign * 0.516, -0.030, 0.604), (0, sign, 0.05), (sign * -0.30, 0, 0.95), 0.046, yellow, edge=0.050, fine=0.009, coarse=0.034, simple=0.002))
    parts += life_ring(1, ring, rope)
    # The ruff behind the head, the crest over the bars.
    ruff = [(0.318, -0.180, 0.830), (0.300, -0.215, 0.905), (0.235, -0.262, 0.972), (0.130, -0.292, 1.005), (0, -0.300, 1.015), (-0.130, -0.292, 1.005), (-0.235, -0.262, 0.972), (-0.300, -0.215, 0.905), (-0.318, -0.180, 0.830)]
    parts.append(tube_pair("ruff", curve(ruff, 80), 0.012 + 0.050 * np.sin(np.linspace(0.06, math.pi - 0.06, 80)) ** 0.6, yellow, 18, 22, 9))
    neck = tube([(0, -0.225, 0.86), (0, -0.200, 0.98), (0, -0.185, 1.060)], [0.150, 0.118, 0.100], k=0.05)
    knob = turned(ellipsoid((0, -0.195, 1.095), (0.158, 0.120, 0.086)), (0, -0.195, 1.095), (24, 0, 0))
    plume = union(turned(ellipsoid((0, -0.225, 1.240), (0.064, 0.074, 0.118)), (0, -0.225, 1.240), (-14, 0, 0)), turned(ellipsoid((0, -0.130, 1.212), (0.056, 0.058, 0.098)), (0, -0.130, 1.212), (-52, 0, 0)), turned(ellipsoid((0, -0.085, 1.148), (0.046, 0.048, 0.078)), (0, -0.085, 1.148), (-82, 0, 0)), k=0.008)
    parts.append((sculpt("column", union(union(neck, knob, k=0.05), plume, k=0.016), ((-0.22, -0.45, 0.80), (0.22, 0.02, 1.40)), 0.006, yellow), 1300))
    return parts + yoke(shaft) + grips(teal, brass) + mats(body, material("rubber:mat", "#c98a12", rough=0.7, bump=ribs))

BULBS = dict(gold=0, orange=1, pink=2, cyan=3, blue=4, white=5)


def hues(n):
    """One paint for every coloured bulb: the first flat coordinate picks the hue, white-hot at the heart."""
    which = n("ShaderNodeSeparateXYZ", {0: flat_at(n)}).outputs[0]
    colours = [(1.0, 0.56, 0.04), (1.0, 0.28, 0.05), (1.0, 0.10, 0.40), (0.05, 0.78, 0.76), (0.08, 0.46, 1.0), (1.0, 0.86, 0.72)]
    stops = [((i + shift) / 6 if i + shift < 6 else 1.0, c) for i, c in enumerate(colours) for shift in (0.02, 0.98)]
    base = n.ramp(n.math("DIVIDE", n.math("ADD", which, 0.5), 6.0), *stops)
    heart = n.ramp(depth_at(n, 1.0), (0.45, (0.0, 0.0, 0.0)), (1.0, (0.55, 0.55, 0.55)))
    return n("ShaderNodeMix", {6: base, 7: (1.0, 1.0, 1.0, 1.0), 0: heart}, data_type="RGBA").outputs[2]


def bulb(spot, normal, hue, mat, radius=0.026):
    high, low = dome("bulb", spot, normal, radius, radius * 0.8, mat, 18, 10)
    p, _ = vertices(high)
    far = np.linalg.norm(p - np.array(spot, dtype=np.float32), axis=1)
    rise = np.clip((p - np.array(spot, dtype=np.float32)) @ np.array(normal, dtype=np.float32) / (radius * 0.8), 0, 1)
    high.data.attributes["flat"].data.foreach_set("vector", np.tile(np.array([BULBS[hue], 0, 0], dtype=np.float32), len(far)))
    high.data.attributes["depth"].data.foreach_set("value", rise.astype(np.float32))
    return high, low


BALL = 0.432


def mosaic(n):
    """Mirror tiles over a citrus: wedges at the heart, every colour of the rainbow round the edge."""
    split_ = n("ShaderNodeSeparateXYZ", {0: flat_at(n, 1 / BALL)})
    x, y = split_.outputs[0], split_.outputs[1]
    r = n("ShaderNodeVectorMath", {0: flat_at(n, 1 / BALL)}, operation="LENGTH").outputs["Value"]
    ring, turn, gap = mirrors(n)
    tile = n("ShaderNodeCombineXYZ", {0: n.math("FLOOR", ring), 1: n.math("FLOOR", turn)}).outputs[0]
    chance = n("ShaderNodeTexWhiteNoise", {"Vector": tile}, noise_dimensions="3D").outputs["Value"]
    mix = lambda a, b, f: n("ShaderNodeMix", {6: a, 7: b, 0: f}, data_type="RGBA").outputs[2]
    juice = n.ramp(n.math("ADD", n.math("MULTIPLY", y, 0.5), 0.5), (0.12, (0.66, 0.01, 0.10)), (0.30, (0.92, 0.06, 0.01)), (0.52, (1.0, 0.18, 0.005)), (0.80, (1.0, 0.33, 0.01)))
    juice = mix(juice, (1.0, 0.62, 0.08, 1.0), n.ramp(chance, (0.55, (0, 0, 0)), (1.0, (0.55, 0.55, 0.55))))
    juice = n("ShaderNodeMix", {6: juice, 7: n.ramp(chance, (0.0, (0.58, 0.50, 0.50)), (0.45, (1.0, 1.0, 1.0))), 0: 1.0}, data_type="RGBA", blend_type="MULTIPLY").outputs[2]
    around = n.ramp(n.math("DIVIDE", turn, 32.0), (0.0, (1.0, 0.50, 0.20)), (0.14, (0.95, 0.16, 0.42)), (0.25, (0.62, 0.16, 0.80)), (0.36, (0.16, 0.24, 0.95)), (0.45, (0.10, 0.62, 1.0)), (0.55, (0.55, 0.80, 1.0)), (0.68, (0.95, 0.80, 0.80)), (0.80, (1.0, 0.78, 0.62)), (0.92, (1.0, 0.62, 0.30)), (1.0, (1.0, 0.50, 0.20)))
    around = mix(around, (1.0, 0.98, 0.96, 1.0), n.ramp(chance, (0.25, (0.0, 0.0, 0.0)), (0.95, (0.75, 0.75, 0.75))))
    spoke = n.math("LESS_THAN", n.math("MULTIPLY", n.math("PINGPONG", turn, 2.0), n.math("MULTIPLY", r, BALL * math.pi / 16)), 0.0140)
    core = n.math("LESS_THAN", r, 0.115)
    outside = n.math("GREATER_THAN", ring, n.math("SUBTRACT", 5.0, n.math("LESS_THAN", y, -0.05)))
    pale = mix((1.0, 0.86, 0.66, 1.0), (1.0, 0.97, 0.90, 1.0), chance)
    colour = mix(juice, pale, n.math("MAXIMUM", spoke, core))
    colour = mix(colour, around, outside)
    return mix((1.0, 0.90, 0.78, 1.0), colour, n.math("GREATER_THAN", gap, 0.0034))


def mirrors(n):
    """Tile coordinates on the ball: ring, turn, and metres to the nearest joint."""
    split_ = n("ShaderNodeSeparateXYZ", {0: flat_at(n, 1 / BALL)})
    r = n("ShaderNodeVectorMath", {0: flat_at(n, 1 / BALL)}, operation="LENGTH").outputs["Value"]
    ring = n.math("MULTIPLY", n.math("ARCSINE", n.math("MINIMUM", r, 1.0)), 8 / (math.pi / 2))
    turn = n.math("MULTIPLY", n.math("ADD", n.math("DIVIDE", n.math("ARCTAN2", split_.outputs[1], split_.outputs[0]), 2 * math.pi), 0.5), 32.0)
    joint = n.math("MULTIPLY", n.math("PINGPONG", ring, 0.5), BALL * math.pi / 16)
    seam = n.math("MULTIPLY", n.math("PINGPONG", turn, 0.5), n.math("MULTIPLY", r, BALL * math.pi / 16))
    return ring, turn, n.math("MINIMUM", joint, n.math("MAXIMUM", seam, n.math("MULTIPLY", n.math("LESS_THAN", r, 0.115), 1.0)))


def faceted(n):
    """Every mirror sits at its own slight angle."""
    ring, turn, gap = mirrors(n)
    tile = n("ShaderNodeCombineXYZ", {0: n.math("FLOOR", ring), 1: n.math("FLOOR", turn)}).outputs[0]
    lean = n("ShaderNodeSeparateXYZ", {0: n("ShaderNodeTexWhiteNoise", {"Vector": tile}, noise_dimensions="3D").outputs["Color"]})
    tip = n.math("ADD", n.math("MULTIPLY", n.math("SUBTRACT", n.math("FRACT", ring), 0.5), n.math("SUBTRACT", lean.outputs[0], 0.5)), n.math("MULTIPLY", n.math("SUBTRACT", n.math("FRACT", turn), 0.5), n.math("SUBTRACT", lean.outputs[1], 0.5)))
    r = n("ShaderNodeVectorMath", {0: flat_at(n, 1 / BALL)}, operation="LENGTH").outputs["Value"]
    return n.math("ADD", n.math("MULTIPLY", tip, n.math("MULTIPLY", n.math("GREATER_THAN", r, 0.115), 2.2)), n.math("MINIMUM", n.math("DIVIDE", gap, 0.007), 1.0)), 0.004


def glitter(n):
    """Star sugar: the tint shows through a scatter of white sparks."""
    cells = n("ShaderNodeTexVoronoi", {"Vector": coords(n), "Scale": 75.0}, feature="F1")
    spark = n("ShaderNodeSeparateXYZ", {0: cells.outputs["Color"]}).outputs[0]
    base = hues(n)
    return n("ShaderNodeMix", {6: base, 7: (1.0, 1.0, 0.95, 1.0), 0: n.ramp(spark, (0.45, (0.04, 0.04, 0.04)), (1.0, (0.90, 0.90, 0.90)))}, data_type="RGBA").outputs[2]


def star(size, round_off=0.16, waist=0.54):
    """Five soft points."""
    a = math.pi / 2 + np.arange(10) * math.pi / 5
    r = np.where(np.arange(10) % 2, waist, 1.0) * size * (1 - round_off * 1.3)
    field = closed(np.stack([r * np.cos(a), r * np.sin(a)], 1), smooth_line=False)[0]
    return lambda p: field(p) - size * round_off, (vec(-size, -size), vec(size, size))


def dyed(pair, hue):
    """Give a plate or panel one of the bulb colours."""
    count = len(pair[0].data.vertices)
    pair[0].data.attributes["flat"].data.foreach_set("vector", np.tile(np.array([BULBS[hue], 0, 0], dtype=np.float32), count))
    pair[0].data.attributes["depth"].data.foreach_set("value", np.zeros(count, dtype=np.float32))
    return pair


def disco_deco():
    purple = material("gloss:primary", "#9a5cc6", mottled(0.88, 4), rough=0.32, coat=0.5)
    cream = material("gloss:secondary", "#fff0dc", mottled(0.95, 4), rough=0.34, coat=0.45)
    hide = material("cloth:secondary", "#f6e2c4", mottled(0.93, 7), rough=0.55)
    wrap = material("cloth:primary", "#8450b4", mottled(0.86, 14), rough=0.5, coat=0.1)
    shaft = material("metal:shaft", "#8d8791", gilded, rough=0.32, metal=0.6)
    ball = material("gloss:ball", "#ffffff", mosaic, rough=0.10, coat=1.0, bump=faceted, glow=0.10)
    lamp = material("glow:lamp", "#fdf8ff", lamp_light, rough=0.12, glow=0.9, coat=1.0)
    lit = material("glow:bulbs", "#ffffff", hues, rough=0.15, glow=0.9, coat=1.0)
    sugar = material("glow:stars", "#ffffff", glitter, rough=0.25, glow=0.7, coat=1.0)
    candy = material("gloss:candy", "#ffffff", hues, rough=0.25, coat=0.8)
    brass = gold()
    body = snouted(rows(
        (-0.98, 0.620, 0.620, 0.619, 0.618, 0.616, 0.614, 0.610),
        (-0.70, 0.620, 0.620, 0.620, 0.620, 0.618, 0.616, 0.610),
        (-0.44, 0.830, 0.820, 0.790, 0.750, 0.715, 0.665, 0.610),
        (-0.20, 0.870, 0.855, 0.820, 0.785, 0.775, 0.730, 0.600),
        (-0.05, 0.770, 0.750, 0.700, 0.690, 0.735, 0.712, 0.600),
        (0.08, 0.640, 0.635, 0.620, 0.620, 0.668, 0.670, 0.590),
        (0.22, 0.560, 0.560, 0.560, 0.565, 0.645, 0.656, 0.590),
        (0.42, 0.540, 0.540, 0.545, 0.565, 0.680, 0.702, 0.645),
        (0.65, 0.545, 0.545, 0.560, 0.600, 0.748, 0.775, 0.715),
        (0.80, 0.600, 0.600, 0.615, 0.680, 0.790, 0.806, 0.745),
        (0.86, 0.740, 0.740, 0.745, 0.765, 0.800, 0.806, 0.750),
        (0.92, 0.790, 0.790, 0.792, 0.794, 0.798, 0.798, 0.755)), -0.735, 0.425)
    stern = float(stations(unrolled()[1][-1, 1]))
    two = lambda first, second: np.concatenate([curve(np.array(first), 50), curve(np.array(second), 50)])
    line = two([(-0.72, 0.085), (-0.66, 0.200), (-0.56, 0.335), (-0.42, 0.450), (-0.26, 0.508), (-0.11, 0.502), (0.0, 0.460)],
               [(0.0, 0.460), (0.11, 0.550), (0.28, 0.622), (0.48, 0.654), (0.72, 0.662), (0.92, 0.662)])
    lower = two([(-0.60, 0.075), (-0.54, 0.155), (-0.44, 0.250), (-0.29, 0.335), (-0.12, 0.350), (0.02, 0.300)],
                [(0.02, 0.300), (0.16, 0.392), (0.36, 0.460), (0.60, 0.494), (0.80, 0.500), (0.92, 0.500)])
    above = lambda p: p[..., 2] - np.interp(p[..., 1], line[:, 0], line[:, 1], left=0.085)
    skirt = grow(body, 0.006)
    parts = [
        carve("body", body, ((-0.60, -0.78, -0.06), (0.60, 0.98, 1.06)), 0.0092, cream, 4000, lambda p: (above(p) < -0.030) | (p[:, 1] < -0.725)),
        carve("skirt", lambda p: np.maximum(skirt(p), above(p) * 0.7), ((-0.60, -0.78, -0.06), (0.60, 0.98, 0.70)), 0.0092, purple, 2300, lambda p: (skirt(p) < -0.0075) | (p[:, 1] < -0.725)),
        (sculpt("saddle", saddle_field(), ((-0.27, -0.32, 0.48), (0.27, 0.82, 1.06)), 0.007, hide), 1500),
        lathe("tray", (0, 0.300, 0), (0, 0, 1), [(0.250, 0.47), (0.282, 0.580), (0.284, 0.640), (0.270, 0.655), (0.220, 0.650)], purple, 44, 20, 0.010, oval=(1, 1.05)),
        dome("ball", (0, -0.600, 0.505), (0, -1, 0), BALL, 0.380, ball, 96, 32, 26, (0, 1, 4, 8, 12, 16, 20, 23, 26)),
        lathe("ring", (0, -0.735, 0.505), (0, -1, 0), [(0.405, -0.022), (0.438, -0.018), (0.446, 0.000), (0.440, 0.020), (0.424, 0.026), (0.395, 0.018)], brass, 72, 32, 0.008),
    ]
    # Livery on both flanks, meeting at the stern.
    edge, hem = np.column_stack([stations(line[:, 0]), line[:, 1]]), np.column_stack([stations(lower[:, 0]), lower[:, 1]])
    drop = np.interp(lower[:, 0], [-0.60, -0.40, -0.10, 0.02, 0.10, 0.92], [0.030, 0.054, 0.058, 0.064, 0.058, 0.056])
    band = closed(np.concatenate([hem, (hem - np.column_stack([0 * drop - 0.012 * (lower[:, 0] < -0.3), drop]))[::-1]]), smooth_line=False)
    lights = [(-0.555, 0.235, "gold"), (-0.440, 0.342, "cyan"), (-0.315, 0.410, "blue"), (-0.185, 0.434, "orange"), (-0.062, 0.412, "cyan"), (0.115, 0.468, "pink"), (0.245, 0.532, "gold"), (0.390, 0.562, "cyan"), (0.545, 0.579, "blue"), (0.700, 0.584, "gold")]
    for sign in (1, -1):
        lay_on = (lambda place: place) if sign > 0 else flipped
        place, side = flank(sign), from_side(sign)
        parts.append(inlay("band", within(band, -1.0, stern + 0.004), place, skirt, cream, 0.010, 0.012, skirt=0.010))
        for k, trim in enumerate((edge[:50], edge[50:], hem[:50], hem[50:])):
            hits, _ = drape(skirt, *place(trim[(k == 2) * 3::3] if k % 2 == 0 else np.concatenate([trim[::3], trim[-1:]])))
            # Its front end thins out and sinks into the hull behind the ring.
            thick = np.full(len(hits), 0.0115) if k % 2 else np.interp(np.arange(len(hits)), [0, 1, 5], [0.001, 0.003, 0.0115])
            proud = 0.007 if k < 2 else 0.013
            parts.append(lace("piping", hits, skirt, thick, brass, 80, 24, sink=-proud if k % 2 else np.interp(np.arange(80), [0, 14], [0.012, -proud])[:, None]))
        spots = [(float(stations(y)), z, hue) for y, z, hue in lights] + [(stern - 0.16, 0.584, "pink")]
        hits, normals = drape(skirt, *place(np.array([(u, z) for u, z, _ in spots])))
        parts += [bulb(tuple(h), tuple(m), hue, lit, 0.030) for h, m, (_, _, hue) in zip(hits, normals, spots)]
        hood = closed([(-0.690, 0.500), (-0.655, 0.590), (-0.560, 0.660), (-0.420, 0.695), (-0.250, 0.690), (-0.330, 0.640), (-0.400, 0.575), (-0.500, 0.510), (-0.610, 0.470)])
        parts += [inlay("hood", hood, side, body, purple, 0.012, 0.014), inlay("lamp", ellipse(-0.545, 0.582, 0.118, 0.050, 32), side, grow(body, 0.012), lamp, 0.010, 0.012, crown=0.006)]
    # The lit collar behind the ball.
    down = on_plane((0, 0, 1.2), (1, 0, 0), (0, 1, 0))
    arch = curve([(-0.420, -0.150), (-0.372, -0.235), (-0.245, -0.342), (0, -0.402), (0.245, -0.342), (0.372, -0.235), (0.420, -0.150)], 60)
    parts.append(inlay("collar", stroke(arch, 0.050), down, body, purple, 0.024, 0.016))
    ahead = np.gradient(arch, axis=0)
    out = np.stack([ahead[:, 1], -ahead[:, 0]], 1) / np.linalg.norm(ahead, axis=1, keepdims=True)
    for shift in (0.052, -0.052):
        hits, _ = surface(body, *down(arch[2:-2:3] + out[2:-2:3] * shift))
        parts.append(lace("piping", hits, body, 0.0095, brass, 80, 26, sink=-0.012))
    for at, hue in ((6, "orange"), (14, "gold"), (22, "pink"), (30, "cyan"), (37, "gold"), (45, "pink"), (53, "blue")):
        hit, normal = surface(body, *down(arch[at:at + 1]))
        parts.append(bulb(tuple(hit[0] + normal[0] * 0.022), tuple(normal[0]), hue, lit, 0.022))
    # Column with the citrus dial.
    neck = tube([(0, -0.250, 0.86), (0, -0.215, 0.97), (0, -0.185, 1.050)], [0.140, 0.112, 0.105], k=0.05)
    swivel = rotation(x=POD_TILT)
    a = np.linspace(0, 2 * math.pi, 48, endpoint=False)
    spin = np.stack([np.cos(a), np.sin(a), 0 * a], 1) @ swivel.T
    girth, _ = surface(pod_shape, np.array(POD) + spin * 0.32, -spin)
    parts += [(sculpt("column", union(neck, lambda p: pod_shape(p + vec(0, -0.022, 0.024), 0.010, 0.074), k=0.05), ((-0.25, -0.50, 0.72), (0.25, -0.02, 1.26)), 0.006, cream), 1100),
              (sculpt("pod", pod_shape, ((-0.20, -0.42, 0.92), (0.20, -0.06, 1.28)), 0.005, cream), 500),
              lace("bezel", girth, pod_shape, 0.0115, brass, 120, 34, True, sink=-0.004),
              lathe("root", (0, -0.243, 0.925), (0, 0.16, 0.985), [(0.140, -0.05), (0.172, -0.03), (0.176, -0.008), (0.166, 0.010), (0.110, 0.016)], brass, 44, 18, 0.008)]
    parts += slices("dial", "round", pod_place, pod_shape, 8, 0.095, 0.11) + grips(wrap, brass, None, 3)
    parts += [dome("stud", (sign * 0.503, -0.172, 1.080), (sign, 0, 0), 0.030, 0.022, brass, 18, 12) for sign in (1, -1)]
    # Fan backrest.
    middle, toward = np.array([0, 0.655, 0.735]), np.array([0, -0.975, 0.222])
    across, tall = np.array([1.0, 0, 0]), np.array([0, 0.222, 0.975])
    rim = 0.335
    parts += [lathe("fan", middle, toward, [(0.0, -0.108), (rim - 0.020, -0.105), (rim, -0.090), (rim, -0.070), (rim, -0.020), (rim, 0.0), (rim - 0.020, 0.010), (0.0, 0.010)], purple, 64, 28, 0.010),
              lathe("hoop", middle, toward, [(rim - 0.028, 0.004), (rim - 0.022, 0.026), (rim, 0.030), (rim + 0.016, 0.018), (rim + 0.012, -0.006), (rim - 0.004, -0.010)], brass, 64, 28, 0.008),
              lathe("hoop", middle, toward, [(rim - 0.004, -0.082), (rim + 0.010, -0.088), (rim + 0.008, -0.108), (rim - 0.016, -0.114), (rim - 0.026, -0.102)], brass, 64, 28, 0.006)]
    ray = lambda degrees: across * math.cos(math.radians(degrees)) + tall * math.sin(math.radians(degrees))
    face, back = plane(middle + toward * 0.010, toward), plane(middle - toward * 0.108, -toward)
    for i, degrees in enumerate(range(-6, 187, 32)):
        c, s = math.cos(math.radians(degrees)), math.sin(math.radians(degrees))
        parts.append(inlay("ray", stroke([(0.13 * c, 0.13 * s), (0.285 * c, 0.285 * s)], [0.012, 0.030]), on_plane(middle, across, tall), face, cream, 0.007, 0.008))
        parts.append(bulb(tuple(middle + toward * 0.016 + ray(degrees) * 0.268), tuple(toward), ("white", "pink", "orange", "white", "orange", "pink", "white")[i], lit, 0.024))
        if i < 6:
            parts.append(bulb(tuple(middle + toward * 0.009 + ray(degrees + 16) * 0.282), tuple(toward), ("pink", "cyan", "pink", "pink", "cyan", "pink")[i], lit, 0.015))
            parts.append(bulb(tuple(middle - toward * 0.046 + ray(degrees + 16) * (rim - 0.001)), tuple(ray(degrees + 16)), ("gold", "orange", "gold", "gold", "orange", "gold")[i], lit, 0.023))
    parts += slices("back", "round", (lambda place: lambda q: place(q * 0.215))(on_plane(middle + tall * 0.075, -across, tall)), back, 8, 0.215)
    # Stars.
    for x, size, hue, frame_mat, lean in ((0.0, 0.150, "gold", brass, 0), (0.285, 0.098, "pink", candy, 20), (-0.285, 0.098, "cyan", candy, -20)):
        c, s = math.cos(math.radians(lean)), math.sin(math.radians(lean))
        root = middle - toward * 0.050 + (ray(90 - 2.1 * lean) * rim if lean else tall * rim)
        heart = np.array([x, 0.785, 1.325]) if not lean else np.array([x, 0.755, 1.165])
        right, up = np.array([c, 0, -s]), np.array([s * 0.995, 0.10, c * 0.995])
        parts.append(tube_pair("stick", [root - (heart - root) * 0.08, (root + heart) / 2, heart], [0.0165, 0.0150, 0.0150] if not lean else 0.0125, brass, 14, 3, 8))
        slab = plate("star", star(size), heart, right, up, 0.024 if not lean else 0.018, frame_mat, edge=0.014, fine=0.010, coarse=0.06)
        parts.append(slab if not lean else dyed(slab, hue))
        front = np.cross(right, up)
        front /= np.linalg.norm(front)
        for facing in (1, -1):
            skin = plane(heart + front * facing * (0.024 if not lean else 0.018), front * facing)
            parts.append(dyed(inlay("sugar", star(size * 0.74), on_plane(heart, right * facing, up), skin, sugar, 0.005, 0.006, simple=0.002), hue))
    return parts + yoke(shaft) + mats(body, material("rubber:mat", "#5b3a80", rough=0.7, bump=ribs))

CRAFT = {"zest-runner": zest_runner, "cedar-cutter": cedar_cutter, "broker-bullet": broker_bullet, "sandbox-skiff": sandbox_skiff, "duck-craft": duck_craft, "disco-deco": disco_deco}


def gathered(pieces):
    """Bake neighbours that share a paint and never overlap as one, so a craft takes minutes and not an hour."""
    groups = {}
    for high, low in pieces:
        if not isinstance(low, bpy.types.Object):
            low = reduce(high, low)
        key = (high.data.materials[0].name, high.name.split("-")[-1][:4] if high.get("inlay") else "cord") if high.get("inlay") or high.get("cord") else (high.name,)
        groups.setdefault(key, []).append((high, low))
    return [(join(pairs[0][0].name, [h for h, _ in pairs]), join(pairs[0][1].name, [l for _, l in pairs])) if len(pairs) > 1 else pairs[0] for pairs in groups.values()]


def settled(name):
    """Rays that graze a crease bring back normals that face into the surface and shade black; borrow the nearest sound one."""
    from scipy.ndimage import distance_transform_edt
    image = bpy.data.images[f"{name}-normal"]
    flat = np.empty(len(image.pixels), dtype=np.float32)
    image.pixels.foreach_get(flat)
    grid = flat.reshape(image.size[1], image.size[0], 4)
    turned_in = grid[..., 2] < 0.62
    if turned_in.any():
        y, x = distance_transform_edt(turned_in, return_distances=False, return_indices=True)
        image.pixels.foreach_set(grid[y, x].ravel())
        image.update()


def publish(name):
    pieces = CRAFT[name]()
    card(name, [high for high, _ in pieces], 47, 20)
    lows = bake(name, gathered(pieces), 1024, samples=48)
    settled(name)
    export(f"craft/{name}", [join(name, lows)])


TARGETS = {name: (lambda name=name: publish(name)) for name in CRAFT}
