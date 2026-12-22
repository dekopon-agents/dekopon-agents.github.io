"""Things to collect, dodge and win, from the props sheet.

Light meshes are laid out by hand here, not thinned from the sculpt: rims and curls stay round that way.
What repeats (a side, a fifth of a ring) is baked once, so its texture is that much sharper.
"""
from propkit import *

GOLD = lambda: paint("metal:gold", "#ffc531", over(cloud(5, 0.42, 0.68, amount=0.35), "#ffde6e"), over(edge(0.488, 0.44, 0.85), "#a85f08"), over(facing(-0.05, -0.9, amount=0.50), "#c97a10"), over(edge(0.515, 0.57, 0.55), "#fff0a8"), rough=0.26, metal=0.35, coat=0.6)


def peel_skin(name="rind", color="#ff9a14", size=0.5, relief=1.0):
    cells = lambda n: n("ShaderNodeTexVoronoi", {"Vector": coords(n), "Scale": 13.0 / size, "Smoothness": 0.6}, feature="SMOOTH_F1").outputs["Distance"]
    return paint(f"peel:{name}", color, over(lambda n: remap(n, cells(n), 0.25, 0.62), "#e8720a"), over(cloud(2.5 / size, 0.42, 0.68, amount=0.45), "#ffb52e"), over(facing(-0.1, -0.95, amount=0.40), "#e06a08"),
                 rough=0.32, coat=0.4, bump=pebbles(14 / size, 0.030 * size * relief, 0.0025 * size * relief))


def gild():
    return paint("metal:gild", "#ffb118", over(cloud(4, 0.42, 0.68, amount=0.30), "#ffcf45"), over(facing(0.1, 0.95, amount=0.55), "#ffe071"), over(facing(-0.15, -0.95, amount=0.70), "#dd7d0c"), over(edge(0.488, 0.44, 0.80), "#b0620a"), over(edge(0.515, 0.57, 0.65), "#fff0a8"), rough=0.20, metal=0.35, coat=0.7)


def rind(name, color="#ff9f16", deep="#f07c08", bright="#ffbe3c", size=0.5, *layers):
    """Clean golden peel: tone 0 is how high a pebble stands, where the mesh carries one."""
    return paint(f"peel:{name}", color, over(cloud(2.0 / size, 0.42, 0.68, amount=0.30), bright), *layers, over(facing(-0.2, -0.95, amount=0.35), deep), rough=0.26, coat=0.6, bump=grit(46 / size, 0.0022 * size, 2.0))


def flesh(name, core, size, rays=8.0, axis=0):
    """Juice sacs that run outward from a core, in the plane of one level axis and z."""
    def polar(n):
        axes = n("ShaderNodeSeparateXYZ", {0: n("ShaderNodeTexCoord").outputs["Object"]})
        x, z = (n.math("DIVIDE", n.math("SUBTRACT", axes.outputs[k], c), size) for k, c in ((axis, core[0]), (2, core[1])))
        r = n.math("MAXIMUM", n.math("SQRT", n.math("ADD", n.math("MULTIPLY", x, x), n.math("MULTIPLY", z, z))), 0.02)
        return n("ShaderNodeCombineXYZ", {0: n.math("MULTIPLY", n.math("DIVIDE", x, r), rays), 1: n.math("MULTIPLY", n.math("DIVIDE", z, r), rays), 2: n.math("MULTIPLY", r, 4.2)}).outputs[0]
    sac = lambda n: n("ShaderNodeTexVoronoi", {"Vector": polar(n), "Scale": 1.0, "Smoothness": 0.35, "Randomness": 0.9}, feature="SMOOTH_F1").outputs["Distance"]
    streak = lambda n: n("ShaderNodeTexNoise", {"Vector": polar(n), "Scale": 2.3, "Detail": 2.0}).outputs[0]
    return paint(f"gloss:{name}", "#ff9a0c", over(lambda n: n.math("MULTIPLY", remap(n, sac(n), 0.45, 0.80), 0.60), "#f27503"), over(lambda n: n.math("MULTIPLY", remap(n, sac(n), 0.38, 0.05), 0.55), "#ffb930"),
                 over(lambda n: n.math("MULTIPLY", remap(n, streak(n), 0.58, 0.72), 0.45), "#ffd568"), rough=0.12, coat=1.0, bump=lambda n: (n.math("SUBTRACT", 1.0, sac(n)), 0.020 * size))


def zest(name="membrane", color="#fff0c4"):
    return paint(f"gloss:{name}", color, over(cloud(10, 0.45, 0.70, amount=0.35), "#ffe09a"), rough=0.34, coat=0.3)


def cells(shape, core, angles, gap=0.026, k=0.075, hole=0.13, count=96):
    """Rounded outlines of the juice cells between rays from a core."""
    out = []
    for a0, a1 in zip(angles, angles[1:]):
        a0, a1 = math.radians(a0), math.radians(a1)
        left = lambda p, a=a0: (p[..., 0] - core[0]) * math.sin(a) - (p[..., 1] - core[1]) * math.cos(a) + gap
        right = lambda p, a=a1: -(p[..., 0] - core[0]) * math.sin(a) + (p[..., 1] - core[1]) * math.cos(a) + gap
        out.append(contour(both(shape, left, right, lambda p: hole - np.hypot(p[..., 0] - core[0], p[..., 1] - core[1]), k=k), count))
    return out


def upright(loop, y):
    """A 2D line stood up in the x-z plane at a depth."""
    return np.stack([loop[:, 0], np.broadcast_to(y, len(loop)), loop[:, 1]], 1)


def fitted(points, field, out=0.0):
    p = np.asarray(points, dtype=float)
    flat = p.reshape(-1, 3)
    return (snap(field, flat, 16) + gradient(field, flat) * out).reshape(p.shape)


def reaching(low, distance):
    """Rays start this far out. They have to clear whatever is raised on the surface, or they begin inside it."""
    low["reach"] = distance
    return low


def welded(obj, gap=0.0002):
    """Merge points that gathered in a corner: faces without area shade black."""
    import bmesh
    mesh = bmesh.new()
    mesh.from_mesh(obj.data)
    bmesh.ops.remove_doubles(mesh, verts=mesh.verts, dist=gap)
    mesh.to_mesh(obj.data)
    mesh.free()
    return obj


def paired(line):
    """Make a line that starts at the middle of the top exactly the same on both sides.
    A half that is turned round to make the back would leave slits otherwise."""
    line, half = line.copy(), len(line) // 2
    line[[0, half], 0] = 0
    line[half + 1:] = line[half - 1:0:-1] * (-1, 1)
    return line


half_turn = at(rot=(0, 0, 180))


# --- one leaf for all of them ---------------------------------------------------------------------

LEAF = 0.5


def leaf_rows(s, v, relief=1.0):
    """Lines across a plump leaf that lies along +z with its upper side toward +y."""
    s, v = np.meshgrid(s, v, indexing="ij")
    a = np.abs(v)
    width = np.clip(s, 0, 1) ** 0.55 * np.clip(1 - s, 0, 1) ** 0.80 / 0.401
    half = 0.125 * width
    crown = 0.036 * np.minimum(width, 1) ** 0.7 * np.clip(1 - a ** 2.6, 0, 1) ** 0.55
    middle = np.exp(-(v * half / 0.0060) ** 2)
    phase = s * 6.2 - a * 0.95
    inside = np.clip(a * 9, 0, 1) * np.clip((0.95 - a) * 7, 0, 1) * np.clip(s * 9, 0, 1) * np.clip((1 - s) * 7, 0, 1)
    vein = np.exp(-(((phase + 0.5) % 1.0 - 0.5) / 0.085) ** 2) * inside
    swell = np.sin(math.pi * phase) ** 2 * inside
    y = crown + relief * (0.0065 * swell - 0.0110 * middle * np.clip(width * 2, 0, 1))
    return np.stack([v * half, y, s * LEAF], -1), vein, middle, np.clip((a - 0.86) / 0.10, 0, 1)


def leaves(atlas):
    skin = paint("leaf:plump", "#58a51a", over(cloud(7, 0.42, 0.68, amount=0.45), "#79c028"), over(rising(0.18, 0.0, amount=0.45), "#357a14"), over(facing(0.75, 0.98, 1, 0.40), "#8fd036"), over(tone(0, 0.15, 0.9, 0.55), "#a8dc4c"), over(tone(2, 0.0, 1.0, 0.65), "#a5da44"), over(tone(1, 0.25, 0.85, 0.85), "#cdea78"),
                 over(facing(-0.2, -0.7, 1, 0.75), "#7fb83c"), rough=0.24, coat=0.7)
    top = -np.cos(np.linspace(0, math.pi, 71))
    grid, *tones = leaf_rows(np.linspace(0.002, 0.998, 170), top)
    under = grid[:, ::-1][:, 1:-1:3] * (1, 0, 1) + (0, -0.004, 0)
    wrap = lambda t: np.concatenate([t, np.zeros(under.shape[:2])], 1).ravel()
    away = lambda c: c - np.stack([0 * c[:, 0], 0 * c[:, 0] + 0.010, c[:, 2]], 1)
    high = lofted("leaf", np.concatenate([grid, under], 1), skin, away, caps=(grid[0].mean(0), grid[-1].mean(0)))
    toned(high, *[np.concatenate([wrap(t), [0, 0]]) for t in tones])
    low = leaf_rows(np.array([0.003, 0.025, 0.08, 0.18, 0.32, 0.48, 0.64, 0.78, 0.89, 0.96, 0.997]), np.array([-1, -0.55, 0, 0.55, 1.0]), 0.0)[0]
    atlas.part("leaf", high, lofted("leaf.low", low, skin, away), 1.5)


def sprout(x, y, z, angle, long, wide=1.0):
    """Lay the leaf on an upright face that looks toward -y, turned clockwise from straight up."""
    size = long / LEAF
    return ("leaf", then(lambda p: p * (size * wide, size, size), half_turn, at(rot=(0, angle, 0)), at(x, y, z)))


# --- pickups ----------------------------------------------------------------------------------------

def zest_segment(atlas):
    size, core, middle = 0.5, (0.0, 0.36), 2.54
    scoop = lambda p: middle - 0.20 - np.hypot(p[..., 0], p[..., 1] - middle)
    shape = lambda rim, cut, k=0.30: both(lambda p: np.hypot(p[..., 0], p[..., 1]) - (1 - rim), lambda p: scoop(p) + cut, k=k)
    flat = lambda p: np.stack([p[..., 0], p[..., 2]], -1) / size
    thick = lambda p: 0.122 + 0.034 * np.clip(np.hypot(p[..., 0], p[..., 2]) / size, 0, 1) ** 5
    body = both(lambda p: shape(0, 0)(flat(p)) * size, lambda p: np.abs(p[..., 1]) - thick(p), k=0.10)
    skin = rind("segment", "#ff9d14", "#ee7606", "#ffb832", size, over(tone(0, 0.2, 0.9, 1.0), "#ffeebd"), over(tone(1, 0.3, 0.8, 0.5), "#ffc54e"))
    high = sculpt("segment", body, ((-0.55, -0.20, -0.54), (0.55, 0.20, 0.36)), 0.0062, skin)
    p = points_of(high)
    out = np.hypot(p[:, 0], p[:, 2]) / size
    toned(high, np.clip(2.2 + scoop(flat(p)) / 0.07, 0, 1) * np.clip((0.955 - out) / 0.03, 0, 1), np.clip((out - 0.90) / 0.05, 0, 1) * np.clip((np.abs(p[:, 1]) - 0.10) / 0.03, 0, 1))
    place = flat_place((0, 0, 0), size, back=0.7)
    inside = shape(0.150, 0.062, 0.22)
    juicy = flesh("segment-flesh", (0, core[1] * size), size, 9.0)
    parts = [high, lay("pith", contour(shape(0.080, 0.018, 0.24), 260), place, body, zest(), 0.004, 0.002, 30)]
    parts += [lay("cell", cell, place, body, juicy, 0.005, 0.021, 10) for cell in cells(inside, core, np.linspace(180, 360, 7), 0.021)]
    line = contour(shape(0, 0), 1200)
    line = np.roll(line, -int(np.argmin(np.abs(line[:, 0]) + 9 * (line[:, 1] < 0))), 0)
    line = paired(respace(line, 48, 0.8))
    rows = [upright(inset(shape(0, 0), line, d) * size, y) for d, y in ((0, 0), (0.0, -0.055), (0.035, -0.108), (0.10, -0.140), (0.17, -0.140), (0.36, -0.132))]
    rows = [rows[0], *fitted(np.array(rows[1:]), body, 0.001)]
    atlas.part("segment", parts, reaching(lofted("segment.low", rows, skin, (0, -1, 0), caps=(None, (0, -0.133, -0.14))), 0.034), 1.45)
    path = curve([(0.146, 0, 0.075), (0.150, 0, 0.180), (0.170, 0, 0.285)], 24)
    stalk = paint("leaf:stem", "#6fae22", over(cloud(22, 0.45, 0.65, (1, 1, 0.2), amount=0.55), "#4b8a18"), over(rising(0.262, 0.285, amount=0.9), "#b9dc62"), rough=0.36, coat=0.3)
    girth = np.interp(np.linspace(0, 1, 24), [0, 0.35, 0.8, 0.95, 1], [0.050, 0.040, 0.042, 0.046, 0.040])
    atlas.part("segment-stem", sweep("stem", path, girth, stalk, sides=40), sweep("stem.low", path[[0, 8, 17, 23]], girth[[0, 8, 17, 23]], stalk, sides=8), 1.0)
    tip = at(z=size, rot=(0, -23, 0))
    leaf = then(arch(LEAF, -4, 40, -34, 1.22, -66, 0, (0.180, -0.020, 0.150)), tip)
    atlas.after("zest-segment", lambda: atlas.prop("zest-segment", ("segment", tip), ("segment", then(half_turn, tip)), ("segment-stem", tip), ("leaf", leaf)))


def spaced(points, gap, seed=3):
    """Thin a cloud of points until none are closer than the gap."""
    from scipy.spatial import cKDTree
    order = np.random.default_rng(seed).permutation(len(points))
    tree, open_ = cKDTree(points), np.ones(len(points), dtype=bool)
    keep = []
    for i in order:
        if open_[i]:
            keep.append(i)
            open_[tree.query_ball_point(points[i], gap)] = False
    return points[keep]


def pebbled(obj, field, gap, depth, fade=None):
    """Raise soft round pebbles and write their height to tone 0."""
    from scipy.spatial import cKDTree
    p = points_of(obj).astype(float)
    normal = gradient(field, p)
    total = np.zeros(len(p))
    for size, share, seed in ((gap, 0.70, 3), (gap * 2.1, 0.30, 5)):
        seeds = spaced(scatter(obj, 14000, seed)[0], size, seed)
        d, _ = cKDTree(seeds).query(p + 0.20 * size * np.stack([noise(p * 26 + k) for k in (0, 7, 13)], 1), 6)
        swell = np.exp(-(d / (0.44 * size)) ** 2).max(1) + 0.35 * np.exp(-(d / (0.55 * size)) ** 2).sum(1)
        low, high = np.percentile(swell, (2, 98))
        total += share * np.clip((swell - low) / (high - low), 0, 1.1)
    amount = depth if fade is None else depth * fade(p)
    obj.data.vertices.foreach_set("co", (p + normal * (amount * (total - 0.60))[:, None]).astype(np.float32).ravel())
    obj.data.update()
    return toned(obj, total)


def golden_dekopon(atlas):
    body = ellipsoid((0, 0, 0.400), (0.490, 0.480, 0.400))
    neck = cylinder((0, 0, 0.78), 0.165, 0.10, 0.03)
    turn = np.arange(8) * math.pi / 4 + math.pi / 8
    knobs = [ellipsoid((math.cos(a) * 0.166, math.sin(a) * 0.166, 0.808), (0.100, 0.100, 0.094)) for a in turn]
    field = union(union(body, neck, k=0.05), *knobs, k=0.010)
    skin = rind("golden", "#ff8f0c", "#ec7206", "#ff9f1a", 0.62, over(tone(0, 0.50, 0.05, 0.75), "#e76a02"), over(tone(0, 0.70, 0.98, 0.60), "#ffbe3c"), over(edge(0.480, 0.42, 0.5), "#dc6403"))
    high = sculpt("golden", field, ((-0.52, -0.51, -0.03), (0.52, 0.51, 0.94)), 0.0052, skin)
    pebbled(high, field, 0.060, 0.021, lambda p: 1 - 0.75 * np.clip((p[:, 2] - 0.72) / 0.05, 0, 1))
    around_it = np.arange(44) * 2 * math.pi / 44
    ring = np.stack([np.cos(around_it), np.sin(around_it)], 1)
    rows = []
    for lift in (-74, -57, -42, -28, -14, 0, 13, 26, 38, 49):
        t = math.radians(lift)
        way = np.column_stack([ring * math.cos(t), np.full(44, math.sin(t))])
        rows.append(surface(field, np.array([0, 0, 0.40]) + way, -way)[0])
    for z in (0.750, 0.785, 0.825, 0.868):
        way = np.column_stack([ring, np.zeros(44)])
        rows.append(surface(field, np.array([0, 0, z]) + way * 0.6, -way)[0])
    low = lofted("golden.low", np.array(rows) * (1.004, 1.004, 1), skin, lambda c: c - (0, 0, 0.4), caps=((0, 0, 0.0), (0, 0, 0.885)))
    atlas.part("golden", high, low, 1.35)

    gold = gild()
    def fifth(turns, profile):
        """Fifth of a crown around the point that faces -y."""
        grid = []
        for a in turns:
            top = 0.108 + 0.127 * (1 - abs(a) / 36.0) ** 1.45
            wide = 0.214 + 0.052 * (top - 0.07) / 0.165
            grid.append(profile([(0.204, -0.012), (0.236, 0.004), (0.243, 0.034), (0.231, 0.060), (0.215, 0.070), (wide, top), (wide - 0.032, top + 0.002), (0.178, 0.030)]))
        turn = np.radians(np.asarray(turns) - 90)
        return [[(math.cos(t) * r, math.sin(t) * r, z) for t, (r, z) in zip(turn, row)] for row in np.swapaxes(np.array(grid), 0, 1)]

    def soft(profile):
        line = rounded(profile, [0, 0.012, 0.014, 0.010, 0.008, 0.013, 0.013, 0], 7)
        steps = np.concatenate([np.linspace(i, i + 1, 5, endpoint=False) for i in range(len(line) - 1)] + [[len(line) - 1]])
        return np.stack([np.interp(steps, np.arange(len(line)), line[:, k]) for k in range(2)], 1)
    outside = lambda c: np.stack([c[:, 0], c[:, 1], 0 * c[:, 2]], 1) * np.where(np.hypot(c[:, 0], c[:, 1]) > 0.2, 1, 0)[:, None]
    wall = lofted("crown", fifth(np.linspace(-40, 40, 161), soft), gold, outside, closed=False)
    atlas.part("crown", wall, lofted("crown.low", fifth(np.linspace(-36, 36, 7), np.array), gold, outside, closed=False), 1.3)
    globe = lambda sides, rings, r: lathe("ball", [(max(math.sin(t) * r, 0), -math.cos(t) * r) for t in np.linspace(0, math.pi, rings)], gold, sides)
    seat = at(0, -0.250, 0.272)
    atlas.part("crown", moved(globe(48, 33, 0.052), seat), moved(globe(9, 6, 0.0535), seat), 1.0)
    gem = paint("metal:gem", "#1bb4c6", over(facing(0.05, 0.5, amount=0.8), "#7df0ee"), over(facing(-0.05, -0.5, amount=0.75), "#087790"), over(facing(0.1, 0.5, 0, 0.35), "#0c93a8"), rough=0.06, metal=0.35, coat=1.0)

    def stone(grow_by):
        corners = [(0, -0.060), (0.048, 0), (0, 0.060), (-0.048, 0)]
        table = [(x * 0.42, z * 0.42) for x, z in corners]
        points = [(x * grow_by, 0.012, z * grow_by) for x, z in corners] + [(x, -0.020, z) for x, z in table]
        cut_ = add("gem", points, [(i, (i + 1) % 4, 4 + (i + 1) % 4, 4 + i) for i in range(4)] + [(4, 5, 6, 7)], gem, smooth=False)
        return moved(outward(cut_, (0, -1, 0)), then(at(rot=(-10, 0, 0)), at(0, -0.240, 0.140)))
    atlas.part("crown", stone(1.0), stone(1.02), 1.6)
    seat = then(lambda p: p * 0.93, at(-0.012, 0, 0.872, rot=(5, -9, 0)))
    leaf = arch(LEAF, -14, 26, -74, 1.12, -50, 0, (0.150, -0.055, 0.880))
    atlas.after("golden-dekopon", lambda: atlas.prop("golden-dekopon", "golden", *whole("crown", 5, seat), ("leaf", leaf)))


def shield_line():
    top = curve([(0, 1.125), (0.100, 1.062), (0.209, 1.005), (0.317, 0.965), (0.407, 0.946), (0.478, 0.930)], 60)
    side = curve([(0.478, 0.930), (0.500, 0.860), (0.498, 0.700), (0.470, 0.545), (0.407, 0.390), (0.310, 0.245), (0.170, 0.108), (0, 0)], 90)
    line = np.concatenate([top[:-1], side])
    return np.concatenate([line, line[-2:0:-1] * (-1, 1)])


def leaf_shield(atlas):
    """Front and back are the same half, turned round."""
    line = shield_line()
    sharp = drawn(line, len(line), 0.12, 900)
    outline = lambda p: sharp(p + 0) - 0.006
    ivory = paint("gloss:ivory", "#fbdfb4", over(cloud(5, 0.45, 0.70, amount=0.25), "#f3cd97"), over(facing(0.05, -0.75, amount=0.75), "#dca768"), over(facing(0.2, 0.9, amount=0.5), "#fff8e8"), over(edge(0.512, 0.56, 0.6), "#fffaf0"), rough=0.28, coat=0.6)
    profile = [(0, 0), (0, -0.058), (0.012, -0.082), (0.044, -0.116), (0.056, -0.116), (0.092, -0.080), (0.102, -0.058), (0.104, -0.036)]
    soft = rounded(profile, [0, 0.008, 0.008, 0.007, 0.007, 0.006, 0.006, 0], 7)
    from scipy.ndimage import gaussian_filter1d
    # Lines slid inward zigzag where they gather in a corner; easing them keeps hairlines out of the bake.
    eased = lambda line, by: paired(gaussian_filter1d(line, by, axis=0, mode="wrap"))

    def rim(name, line, profile, ease=None):
        slid = [(inset(outline, line, d), y) for d, y in profile]
        return lofted(name, [upright(eased(row, ease) if ease else row, y) for row, y in slid], ivory, (0, -1, 0))
    fine = paired(respace(line, 900, 0.5))
    # Between its corners the light rim keeps a bevel's width clear of them, or the mitres fold.
    corner = 59

    def stops(run, count):
        walked = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(run, axis=0), axis=1))])
        return np.stack([np.interp(np.linspace(0.095, walked[-1] - 0.095, count), walked, run[:, k]) for k in range(2)], 1)
    down = line[:len(line) // 2 + 1]
    right = np.concatenate([down[:1], stops(down[:corner + 1], 6), down[corner:corner + 1], stops(down[corner:], 14), down[-1:]])
    light = np.concatenate([right, right[-2:0:-1] * (-1, 1)])
    atlas.part("shield", welded(rim("rim", fine, soft, 2.5)), rim("rim.low", light, [profile[i] for i in (0, 1, 2, 3, 5, 7)]), 1.25)
    sprig = [sprout(0.004, -0.060, 0.500, 24, 0.415, 1.66), sprout(-0.055, -0.060, 0.428, -46, 0.360, 1.62), sprout(-0.012, -0.060, 0.372, 60, 0.365, 1.58)]
    stalks = [curve(path, 40) for path in ([(-0.062, 0, 0.262), (-0.050, 0, 0.350), (-0.028, 0, 0.430), (0.018, 0, 0.525)], [(-0.040, 0, 0.385), (-0.056, 0, 0.415), (-0.085, 0, 0.455)], [(-0.050, 0, 0.330), (-0.025, 0, 0.365), (0.025, 0, 0.392)])]
    enamel = paint("gloss:enamel", "#11a98f", over(rising(0.55, 1.02, amount=0.65), "#3fd6b8"), over(rising(0.45, 0.05, amount=0.55), "#078070"), over(cloud(3, 0.42, 0.68, amount=0.25), "#22bfa3"), over(tone(1, 0.0, 1.0, 0.45), "#6fe9d0"), over(tone(0, 0.1, 1.0, 0.70), "#045a50"), rough=0.10, coat=1.0)

    def dome(line):
        # The swell ignores the outline: following it would crease the enamel from every corner.
        d = -outline(line)
        return -0.044 - 0.010 * np.clip((d - 0.100) / 0.012, 0, 1) - 0.012 * np.clip((d - 0.120) / 0.014, 0, 1) - 0.012 * np.exp(-(line[..., 0] / 0.26) ** 2 - ((line[..., 1] - 0.60) / 0.30) ** 2)
    # Lines that shrink toward the middle: stepping in from the edge would fold them up in the corners.
    middle = np.array([0, 0.60])

    def pane(name, count, sharp, shares):
        edge_ = paired(respace(eased(inset(outline, fine, 0.098), 5), count, sharp))
        rows = [middle + (edge_ - middle) * t for t in shares]
        return lofted(name, [upright(row, dome(row)) for row in rows], enamel, (0, -1, 0), caps=(None, (0, float(dome(middle[None])[0]), 0.60)))
    panel = pane("panel", 800, 0.5, np.concatenate([np.linspace(1, 0.80, 40), np.linspace(0.79, 0.03, 60)]))
    from scipy.spatial import cKDTree
    p = points_of(panel)
    drawing = np.concatenate([move(leaf_rows(np.linspace(0, 1, 40), np.linspace(-1, 1, 21), 0.0)[0].reshape(-1, 3))[:, [0, 2]] for _, move in sprig] + [path[:, [0, 2]] for path in stalks])
    near = cKDTree(drawing).query(p[:, [0, 2]] + np.array([-0.010, 0.014]))[0]
    d = -outline(p[:, [0, 2]])
    toned(panel, np.exp(-(near / 0.034) ** 2) + np.exp(-((d - 0.098) / 0.010) ** 2), np.exp(-((d - 0.126) / 0.006) ** 2))
    atlas.part("shield", panel, pane("panel.low", 44, 2.0, (1.0, 0.88, 0.50)), 1.0)
    stalk = paint("leaf:stalk", "#7cbf2c", over(facing(0.4, -0.6, amount=0.5), "#4e901b"), over(rising(0.290, 0.262, amount=0.7), "#c4e272"), rough=0.3, coat=0.5)
    for path, thick in zip(stalks, (0.024, 0.017, 0.017)):
        path[:, 1] = -0.072
        girth = np.linspace(1.15, 0.62, 40) * thick
        pick = [0, 13, 26, 39] if thick > 0.02 else [0, 20, 39]
        atlas.part("shield", sweep("stalk", path, girth, stalk, sides=28), sweep("stalk.low", path[pick], girth[pick] * 1.04, stalk, sides=6), 1.0)
    front = [("shield", None), *sprig]
    atlas.after("leaf-shield", lambda: atlas.prop("leaf-shield", *front, *[(key, then(move or at(), half_turn)) for key, move in front]))


def swim_ring(atlas):
    """A fifth of the ring: a cream panel with a slice of citrus, and half a teal one on either side."""
    major, minor, pair = 0.390, 0.155, 2 * math.pi / 5
    tube_ = lambda p: np.hypot(np.hypot(p[..., 0], p[..., 1]) - major, p[..., 2]) - minor

    def across(p):
        """Distance along the ring from the nearest panel edge; positive on the cream."""
        a = np.arctan2(p[..., 1], p[..., 0]) + math.pi / 2
        return (pair / 4 - np.abs((a + pair / 2) % pair - pair / 2)) * np.maximum(np.hypot(p[..., 0], p[..., 1]), 0.1)
    field = lambda p: tube_(p) + 0.011 * np.exp(-(across(p) / 0.011) ** 2) - 0.004 * np.clip(np.abs(across(p)) / 0.05, 0, 1)
    vinyl = paint("gloss:vinyl", "#0fa596", over(cloud(4, 0.44, 0.7, amount=0.25), "#22bdab"), over(facing(0.2, 0.95, amount=0.35), "#3fd0bd"), over(facing(-0.1, -0.9, amount=0.45), "#087c74"), over(tone(0, 0.45, 0.55), "#fff0cc"), over(both_masks(tone(0, 0.45, 0.55), facing(-0.1, -0.9, amount=0.5)), "#eccb8c"), over(tone(1, 0.35, 1.0, 0.55), "#a8885a"), rough=0.16, coat=0.9)
    u, v = np.meshgrid(np.linspace(-pair * 0.56, pair * 0.56, 420), np.linspace(0, 2 * math.pi, 200), indexing="ij")
    def bend(u, v, r):
        out = major + r * np.cos(v)
        return np.stack([np.cos(u - math.pi / 2) * out, np.sin(u - math.pi / 2) * out, r * np.sin(v)], -1)
    grid = bend(u, v, minor)
    grid = bend(u, v, minor + tube_(grid) - field(grid))
    rim = lambda c: c - np.stack([c[:, 0], c[:, 1], 0 * c[:, 2]], 1) / np.maximum(np.hypot(c[:, 0], c[:, 1]), 0.01)[:, None] * major
    high = lofted("ring", grid, vinyl, rim, closed=False)
    toned(high, (across(grid) > 0).ravel().astype(float), np.exp(-(across(grid) / 0.006) ** 2).ravel())
    tilt = math.radians(16)
    out = np.array([0, -math.cos(tilt), math.sin(tilt)])
    up = np.array([0, math.sin(tilt), math.cos(tilt)])
    place = flat_place(np.array([0, -major, 0]) + out * minor - up * 0.070, (0.148, 0.150), -out, up, back=0.10)
    fan = lambda trim: both(lambda p: np.hypot(p[..., 0], p[..., 1]) - (1 - trim), lambda p: trim - p[..., 1], k=0.12)
    ember = paint("gloss:ring-rind", "#ffab1c", over(cloud(20, 0.45, 0.7, amount=0.4), "#f08a0a"), rough=0.2, coat=0.8)
    spot = np.array([0, -major, 0]) + out * minor - up * 0.070
    slice_ = [lay("ring-rind", contour(fan(0.0), 200), place, field, ember, 0.004, 0.0), lay("ring-pith", contour(fan(0.065), 200), place, field, zest(), 0.006, 0.0)]
    slice_ += [lay("ring-cell", cell, place, field, flesh("ring-flesh", (0, spot[2]), 0.150, 7.0), 0.007, 0.008, 8) for cell in cells(fan(0.13), (0, 0.06), np.linspace(0, 180, 6), 0.030, 0.07, 0.12)]
    low = bend(*np.meshgrid(np.linspace(-pair / 2, pair / 2, 9), np.linspace(0, 2 * math.pi, 13), indexing="ij"), minor * 1.006)
    atlas.part("ring", [high, *slice_], reaching(lofted("ring.low", low, vinyl, rim, closed=False), 0.028), 1.25)


def rubber_duck(atlas):
    swim_ring(atlas)
    body = union(ellipsoid((0, 0.045, 0.310), (0.262, 0.335, 0.215)), cone((0, 0.235, 0.360), (0, 0.415, 0.555), 0.150, 0.058), k=0.12)
    head = ellipsoid((0, -0.120, 0.690), (0.218, 0.212, 0.206))
    neck = cone((0, -0.080, 0.42), (0, -0.110, 0.56), 0.175, 0.160)
    wing = union(ellipsoid((0.238, 0.085, 0.355), (0.066, 0.180, 0.112)), cone((0.250, 0.20, 0.390), (0.262, 0.330, 0.465), 0.072, 0.026), k=0.05)
    for low_, high_ in (((0.31, 0.150, 0.300), (0.31, 0.330, 0.410)), ((0.31, 0.110, 0.345), (0.31, 0.300, 0.448))):
        wing = cut(wing, cone(low_, high_, 0.011, 0.006), k=0.024)
    field = union(union(body, neck, k=0.10), head, k=0.055)
    yellow = paint("gloss:duck", "#ffd51f", over(cloud(3, 0.42, 0.68, amount=0.25), "#ffe147"), over(facing(0.3, 0.95, amount=0.45), "#ffea6a"), over(facing(-0.1, -0.9, amount=0.55), "#f7ae10"), over(edge(0.494, 0.46, 0.75), "#ee9c0a"), over(rising(0.34, 0.20, amount=0.35), "#f7b414"), rough=0.16, coat=0.9, bump=grit(70, 0.0010, 2.0))
    solid(atlas, "duck", field, ((-0.34, -0.36, 0.10), (0.34, 0.50, 0.92)), 0.0072, yellow, 684, weight=0.95, trim=0.22)
    solid(atlas, "duck-wing", wing, ((0.14, -0.14, 0.22), (0.33, 0.38, 0.51)), 0.0046, yellow, 130, weight=0.9)

    ink = paint("gloss:ink", "#2a160d", over(facing(0.2, 0.9, amount=0.35), "#5a3826"), rough=0.2, coat=0.8)
    t = np.linspace(math.radians(4), math.radians(176), 40)
    side = np.array([math.cos(math.radians(-44)), math.sin(math.radians(-44)), 0])
    lid = np.array([0, -0.120, 0.712]) + side * 0.4 + np.outer(np.cos(t) * 0.052, np.cross((0, 0, 1), side)) + np.outer(np.sin(t) * 0.050, (0, 0, 1))
    hits, normals = surface(head, lid, -side)
    line = hits + normals * 0.004
    girth = 0.0125 * np.sin(np.linspace(0.42, math.pi - 0.42, 40)) ** 0.35
    pick = [0, 3, 9, 15, 20, 24, 30, 36, 39]
    atlas.part("duck-eye", sweep("lid", line, girth, ink, sides=24), sweep("lid.low", line[pick], girth[pick] * 1.06, ink, sides=5), 1.3)

    bill = paint("gloss:bill", "#ff7f16", over(cloud(6, 0.42, 0.68, amount=0.35), "#ff962c"), over(facing(0.2, 0.95, amount=0.45), "#ffa63e"), over(facing(-0.1, -0.9, amount=0.55), "#e2560a"), over(edge(0.515, 0.57, 0.55), "#ffbd66"), over(tone(0, 0.45, 0.55), "#8e1d18"), over(tone(1, 0.0, 1.0, 0.8), "#5a0f12"), rough=0.18, coat=0.8)

    def mouth(turn):
        """Lines from the cheeks out over the lips and back down the throat, all round the open bill."""
        c, s = np.cos(turn), np.sin(turn)
        upper, a = s > 0, np.abs(s)
        full = np.sign(c) * np.abs(c) ** 0.80
        reach = np.where(upper, 0.205, 0.150) * a ** 0.85
        lift = np.where(upper, 0.070 * a ** 1.3 + 0.014 * np.sin(2.6 * a), -0.082 * a ** 0.9)
        way = np.stack([0.45 * c, 0 * c, np.where(upper, 1.0, -1.0) * a ** 0.5], 1)
        way /= np.maximum(np.linalg.norm(way, axis=1, keepdims=True), 1e-6)
        lip = np.stack([0.158 * full, -0.268 - reach, 0.652 + lift], 1)
        root = np.stack([0.118 * full, np.full(len(c), -0.235), 0.652 + np.where(upper, 0.066, -0.058) * a], 1)
        half = (lip + root) / 2 + way * 0.012
        ahead = np.array([0, -0.022, 0])

        def lining(k):
            """The back of the mouth, kept just in front of the head."""
            x, z = 0.158 * full * k, 0.652 + lift * k
            bulge = np.sqrt(np.clip(1 - (x / 0.218) ** 2 - ((z - 0.690) / 0.206) ** 2, 0, 1))
            return np.stack([x, -0.120 - 0.212 * bulge - 0.013, z], 1)
        gum = np.stack([0.158 * full * 0.84, -0.268 - reach * 0.74, 0.652 + lift * 0.80], 1)
        return np.array([root, half, lip + way * 0.024, lip + way * 0.017 + ahead, lip - way * 0.012 + ahead, gum, lining(0.72), lining(0.30)])

    def along_rows(rows, steps):
        flat = curve(rows.reshape(len(rows), -1), int(steps * (len(rows) - 1)) + 1)
        return flat.reshape(-1, *rows.shape[1:])
    turn = np.arange(260) * 2 * math.pi / 260
    beak = lambda c: np.stack([c[:, 0], 0 * c[:, 1] - 0.2, (c[:, 2] - 0.652) * 3], 1)
    grid = along_rows(mouth(turn), 16)
    throat = lambda grid: grid[-1].mean(0)
    skin = lofted("bill", grid, bill, beak, caps=(None, throat(grid)))
    step = np.repeat(np.arange(len(grid)) / 16, 260)
    toned(skin, np.append(step > 4.35, 1), np.append(np.clip((step - 5.4) / 1.4, 0, 1), 1))
    cols = np.concatenate([np.linspace(0, math.pi, 13)[:-1], np.linspace(math.pi, 2 * math.pi, 11)[:-1]])
    low = mouth(cols)
    atlas.part("duck", skin, lofted("bill.low", low, bill, beak, caps=(None, throat(low))), 1.35)
    tongue = paint("gloss:tongue", "#ef5a48", over(facing(0.2, 0.95, amount=0.5), "#ff8a72"), over(edge(0.494, 0.46, 0.7), "#b52c22"), rough=0.2, coat=0.8)
    lick = cut(ellipsoid((0, -0.345, 0.602), (0.084, 0.070, 0.026)), cone((0, -0.44, 0.636), (0, -0.30, 0.636), 0.010, 0.010), k=0.012)
    solid(atlas, "duck", lick, ((-0.10, -0.43, 0.56), (0.10, -0.26, 0.65)), 0.0035, tongue, 90, weight=1.0)
    atlas.after("rubber-duck", lambda: atlas.prop("rubber-duck", "duck", "duck-wing", ("duck-wing", mirrored()), "duck-eye", ("duck-eye", mirrored()), *whole("ring", 5, at(z=0.155))))


def bucket_parts(atlas, key, color, deep, bright, handle):
    pail = paint(f"gloss:{key}", color, over(rising(0.22, 0.0, amount=0.40), deep), over(both_masks(rising(0.44, 0.52), rising(0.524, 0.519)), deep), over(facing(0.3, 0.95, amount=0.6), bright), over(edge(0.515, 0.57, 0.6), bright), rough=0.28, coat=0.5, bump=grit(80, 0.0010, 2.0))
    profile = rounded([(0.004, 0), (0.262, 0), (0.335, 0.520), (0.378, 0.522), (0.392, 0.660), (0.350, 0.668), (0.338, 0.60), (0.325, 0.55)], [0, 0.03, 0.012, 0.014, 0.022, 0.022, 0.01, 0], 5)
    quartered(atlas, key, profile, pail, sides=28, tolerance=0.006, weight=0.95)
    grip = paint(f"gloss:{key}-handle", handle[0], over(cloud(6, 0.42, 0.68, amount=0.3), handle[1]), over(facing(0.3, 0.95, amount=0.4), handle[1]), over(facing(-0.2, -0.9, amount=0.5), handle[2]), rough=0.24, coat=0.7)
    t = np.linspace(0, 1, 60)
    lean = math.radians(-38)
    hoop = np.stack([np.cos(t * math.pi) * 0.410, -np.sin(t * math.pi) * 0.410 * math.cos(lean), 0.592 + np.sin(t * math.pi) * 0.410 * math.sin(lean)], 1)
    atlas.part(key + "-hoop", sweep("hoop", hoop, 0.034, grip, sides=28, flat=0.55), sweep("hoop.low", hoop[np.linspace(0, 59, 15).astype(int)], 0.0355, grip, sides=8, flat=0.58), 0.9)
    brass = paint("gloss:rivet", "#ff9c1e", over(facing(0.2, 0.9, amount=0.5), "#ffc254"), over(edge(0.488, 0.44, 0.7), "#b85c08"), rough=0.2, coat=0.8)
    seat = at(0.384, 0, 0.592, rot=(0, 90, 0))
    knuckle = [(0.066, 0), (0.064, 0.026), (0.056, 0.034), (0.030, 0.034)]
    rivet = [(0.031, 0.030), (0.029, 0.044), (0.018, 0.051), (0.0, 0.052)]
    fine = [moved(lathe("knuckle", rounded(knuckle, 0.007, 5), grip, 60), seat), moved(lathe("rivet", rounded(rivet, 0.007, 5), brass, 40), seat)]
    atlas.part(key + "-rivet", fine, join("knuckle.low", [moved(lathe("knuckle.low", knuckle, grip, 12), seat), moved(lathe("rivet.low", [rivet[0], rivet[1], rivet[3]], brass, 8), seat)]), 1.0)


def bucket_pieces(key):
    return [*whole(key), key + "-hoop", key + "-rivet", (key + "-rivet", mirrored())]


def sand_paint(name="sand"):
    return paint(f"sand:{name}", "#e9c78d", over(cloud(5, 0.42, 0.66, amount=0.55), "#f6dcaa"), over(cloud(70, 0.56, 0.66, amount=0.6), "#b88a54"), over(cloud(110, 0.58, 0.68, amount=0.6), "#fff0cc"), over(edge(0.488, 0.44, 0.7), "#a87a48"), rough=0.92, bump=grit(75, 0.010, 4.0))


def bucket_spade(atlas):
    coral = ("#f0503c", "#ff7a5e", "#b32a1c")
    bucket_parts(atlas, "bucket-yellow", "#ffc61c", "#ea9a0a", "#ffe06a", coral)
    bucket_parts(atlas, "bucket-red", "#ec4634", "#b32518", "#ff7a62", ("#ffc61c", "#ffe06a", "#d08808"))
    # The bucket narrows below the rim: sand wider than the wall there would show outside it.
    mound = warp(warp(union(ellipsoid((0, 0, 0.555), (0.350, 0.350, 0.085)), ellipsoid((-0.03, 0.03, 0.595), (0.20, 0.19, 0.135)), k=0.08), 0.030, 9), 0.016, 24, 5)
    solid(atlas, "sand-heap", both(mound, cylinder((0, 0, 0.7), 0.329, 0.4), k=0.01), ((-0.35, -0.35, 0.52), (0.35, 0.35, 0.77)), 0.0075, sand_paint(), 260, weight=0.9, trim=0.585)

    red = paint("gloss:spade", coral[0], over(cloud(6, 0.42, 0.68, amount=0.3), coral[1]), over(facing(0.35, 0.95, amount=0.35), "#ff8a70"), over(tone(0, 0.0, 1.0, 0.45), coral[2]), over(edge(0.515, 0.57, 0.6), "#ffab96"), rough=0.22, coat=0.7)
    line = np.array([(-0.150, 0.0), (0.150, 0.0), (0.170, 0.160), (0.168, 0.215), (0.156, 0.258), (0.132, 0.290), (0.098, 0.308), (0.055, 0.315), (-0.055, 0.315), (-0.098, 0.308), (-0.132, 0.290), (-0.156, 0.258), (-0.168, 0.215), (-0.170, 0.160)])
    dense = np.concatenate([np.linspace(a, b, 24, endpoint=False) for a, b in zip(line, np.roll(line, -1, 0))])
    sharp = drawn(dense, len(dense), 0.1, 600)
    blade = lambda p: sharp(p) - 0.012

    def pan(loop, rows):
        """The pan's lip stands high at the back and dies away toward the tip."""
        high_ = np.clip((loop[:, 1] - 0.015) / 0.15, 0, 1) ** 0.8
        return [upright(inset(blade, loop, d), base - lip * high_ * 0.085) for d, base, lip in rows]
    profile = [(0.045, 0.014, 0), (0.012, 0.010, 0), (0.0, 0.0, 0.10), (0.0, -0.006, 0.92), (0.006, -0.012, 1.0), (0.018, -0.012, 1.0), (0.025, -0.006, 0.92), (0.036, -0.006, 0.12), (0.055, -0.004, 0.0)]
    fine, light = respace(dense, 700, 1.0), respace(dense, 40, 1.6)
    steps = np.linspace(0, len(profile) - 1, 60)
    smooth = np.stack([np.interp(steps, np.arange(len(profile)), column) for column in np.array(profile).T], 1)
    sides = lambda c: np.sign(c - 0.004) * (0, 1, 0)
    high = lofted("pan", pan(fine, smooth), red, sides, caps=((0, 0.014, 0.16), (0, -0.004, 0.16)))
    toned(high, np.append(np.repeat(np.exp(-((smooth[:, 0] - 0.036) / 0.010) ** 2) * (steps > 5), 700), [0, 0]))
    low = lofted("pan.low", pan(light, [profile[i] for i in (1, 2, 4, 5, 7)]), red, sides, caps=((0, 0.014, 0.16), (0, -0.005, 0.16)))
    atlas.part("spade", high, low, 1.15)
    shaft = [(0, -0.040, 0.322), (0, -0.028, 0.385), (0, -0.010, 0.465), (0, 0.0, 0.532)]
    girth = np.array([0.040, 0.034, 0.029, 0.034])
    atlas.part("spade", sweep("shaft", curve(shaft, 40), np.interp(np.linspace(0, 3, 40), range(4), girth), red, sides=40), sweep("shaft.low", shaft, girth * 1.02, red, sides=8), 1.0)
    ring = lambda count: [(math.cos(a) * 0.074, 0, 0.605 + math.sin(a) * 0.074) for a in np.arange(count) * 2 * math.pi / count]
    atlas.part("spade", sweep("grip", ring(90), 0.029, red, sides=32, closed=True), sweep("grip.low", ring(16), 0.030, red, sides=8, closed=True), 1.0)
    lean = at(0.33, -0.47, 0.078, rot=(-24, 26, 12))
    lean = then(lambda p: p * 1.08, lean)
    atlas.after("bucket-spade", lambda: (atlas.prop("bucket-spade", *bucket_pieces("bucket-yellow"), "sand-heap", ("spade", lean)), atlas.prop("bucket-yellow", *bucket_pieces("bucket-yellow"), "sand-heap"),
                                        atlas.prop("bucket-red", *bucket_pieces("bucket-red"), "sand-heap"), atlas.prop("spade", ("spade", at(z=0.05, rot=(-82, 0, 0))))))


def token_mustache(atlas):
    """One half, cut flat where the two meet, so that they close without a gap."""
    unit = 0.00178
    marks = np.array([(0, 35, 66), (55, 32, 101), (115, 4, 109), (172, -28, 86), (226, -32, 63), (268, 0, 46), (284, 50, 34), (266, 90, 28), (234, 100, 24), (207, 88, 20), (195, 66, 14)], dtype=float) * unit
    # How far each cross-section has turned. Following the line exactly would make the fat ones overlap.
    heading = np.array([0, -3, -12, -14, 10, 48, 90, 134, 178, 216, 238], dtype=float)[:, None]
    count, sides = 620, 420
    dense = curve(np.hstack([marks, heading]), count)
    span = np.linspace(0, len(marks) - 1, count)
    path, girth = np.stack([dense[:, 0], 0 * dense[:, 0], dense[:, 1]], 1), dense[:, 2]
    girth = girth * np.sqrt(np.clip(1 - np.clip((span - 9.5) / 0.52, 0, 1) ** 2, 0, 1))
    facing_ = np.radians(dense[:, 3])
    ahead = np.stack([np.cos(facing_), 0 * facing_, np.sin(facing_)], 1)
    side = np.cross(ahead, (0, 1, 0))

    def strands(i, a):
        ring = np.stack([np.cos(a), np.sin(a), 0 * a], -1)
        t = np.broadcast_to(span[i][..., None], a.shape)[..., None] * np.array([0, 0, 1.0])
        lines = lambda k, drift, width, seed: np.exp(-(noise((ring * k + t * drift + seed).astype(np.float32)) / width) ** 2)
        return 1 - 0.55 * lines(3.0, 0.34, 0.16, 11) - 0.30 * lines(7.5, 0.55, 0.20, 23), 1 - lines(17.0, 0.9, 0.30, 41)

    def coat(rows, angles, relief):
        i, a = np.meshgrid(rows, angles, indexing="ij")
        clump, fine = strands(rows, a) if relief else (1.0, 1.0)
        r = girth[i] * (1 + relief * (0.105 * (clump - 1) + 0.020 * (fine - 1)))
        return path[i] + side[i] * (np.cos(a) * r)[..., None] + np.array([0, -1.0, 0]) * (np.sin(a) * r * 0.74)[..., None], clump, fine
    hair = paint("gloss:hair", "#974a20", over(facing(0.15, 0.95, amount=0.60), "#dc8c4c"), over(facing(-0.1, -0.95, amount=0.65), "#5c2a10"), over(tone(0, 0.80, 0.25, 0.75), "#57260f"), over(tone(1, 0.55, 0.05, 0.38), "#6a3114"), over(tone(1, 0.75, 1.0, 0.18), "#e9a566"), over(rising(0.035, 0.0, 0, 0.55), "#4d220e"), rough=0.24, coat=0.7)
    rows = np.arange(count - 1)
    grid, clump, fine = coat(rows, np.arange(sides) * 2 * math.pi / sides, 1.0)
    high = lofted("tache", grid, hair, (0, 0, 0))
    normals_out(high)
    toned(high, clump.ravel(), fine.ravel())
    picks = np.searchsorted(span, [0, 0.18, 0.42, 0.7, 1.0, 1.3, 1.65, 2.0, 2.4, 2.8, 3.2, 3.6, 4.0, 4.4, 4.8, 5.2, 5.6, 6.0, 6.4, 6.8, 7.2, 7.6, 8.0, 8.5, 9.0, 9.45, 9.78, 9.94])
    low = lofted("tache.low", coat(picks, np.arange(20) * 2 * math.pi / 20, 0.0)[0], hair, (0, 0, 0), caps=(None, path[-1]))
    normals_out(low)
    atlas.part("tache", high, low, 1.3)
    lift = at(z=float(-grid[..., 2].min()))
    atlas.after("token-mustache", lambda: atlas.prop("token-mustache", ("tache", lift), ("tache", mirrored(lift))))


def normals_out(obj):
    import bmesh
    mesh = bmesh.new()
    mesh.from_mesh(obj.data)
    bmesh.ops.recalc_face_normals(mesh, faces=mesh.faces)
    mesh.to_mesh(obj.data)
    mesh.free()


def sunset(size=512):
    """Dusk over the bay with an islet of palms, painted for the lenses at twice the size and averaged down."""
    big = size * 2
    y, x = np.mgrid[0:big, 0:big] / (big - 1)
    c = lambda h: np.array(srgb(h))
    noise2 = lambda sx, sy, s: noise(np.stack([x * sx, y * sy, np.full_like(x, s)], -1).astype(np.float32))
    mix = lambda a, b, t: a + (b - a) * np.clip(t, 0, 1)[..., None]
    horizon = 0.37
    stops = [(0.0, "#ffb14a"), (0.07, "#fb8b45"), (0.17, "#d8677a"), (0.30, "#8a5fa6"), (0.46, "#4f5cb4"), (0.63, "#2f46a0")]
    image = np.stack([np.interp(y - horizon, [s for s, _ in stops], [c(h)[k] for _, h in stops]) for k in range(3)], -1)
    sun = np.hypot(x - 0.47, y - horizon - 0.055)
    image = mix(image, c("#ffdf7a"), np.exp(-(sun / 0.15) ** 2) * 0.85)
    for cx, cy, wide, seed in ((0.30, 0.70, 0.20, 3.3), (0.13, 0.565, 0.13, 8.1), (0.70, 0.80, 0.10, 5.7)):
        lumps = 1 - np.hypot((x - cx) / wide, (y - cy) / (wide * np.where(y > cy, 0.50, 0.16))) + 0.42 * noise2(13, 17, seed) + 0.20 * noise2(29, 37, seed)
        body = np.clip(lumps * 5, 0, 1)
        lit = np.clip((y - cy) / (wide * 0.45) + 0.45 + 0.5 * noise2(17, 23, seed + 1), 0, 1)
        image = mix(image, c("#e8694c") + (c("#ffcf74") - c("#e8694c")) * lit[..., None], body * 0.95)
    image = mix(image, c("#fff7cf"), (0.034 - sun) / 0.006)
    depth = np.clip((horizon - y) / horizon, 0, 1)
    sea = mix(np.broadcast_to(c("#35557c"), image.shape), c("#0e2440"), depth ** 0.7)
    ripple = noise2(7, 90, 1.7) + 0.6 * noise2(17, 160, 4.2)
    sea = mix(sea, c("#4f7698"), np.clip(ripple - 0.25, 0, 1) * 0.55)
    glitter = np.exp(-((x - 0.47) / (0.030 + 0.16 * depth)) ** 2) * np.clip(ripple * 1.6 + 0.45, 0, 1) * (1 - 0.6 * depth)
    sea = mix(sea, c("#ffb04a"), glitter)
    image = np.where((y > horizon)[..., None], image, sea)

    def stroke(points, radii, color):
        """A tapering line, drawn only where it can reach."""
        nonlocal image
        points, wide = np.asarray(points), float(np.max(radii)) + 0.006
        window = tuple(slice(max(int((points[:, k].min() - wide) * big), 0), min(int((points[:, k].max() + wide) * big) + 1, big)) for k in (1, 0))
        px, py = x[window], y[window]
        near = np.min([np.hypot(px - a, py - b) - r for (a, b), r in zip(points, radii)], 0)
        image[window] = image[window] + (c(color) - image[window]) * np.clip(0.5 - near * big, 0, 1)[..., None]
    hill = horizon - 0.012 + 0.085 * np.exp(-((x - 0.88) / 0.17) ** 2) + 0.012 * noise2(26, 0, 9.0) * np.exp(-((x - 0.88) / 0.2) ** 2)
    ground = np.clip((hill - y) * big * 0.5, 0, 1) * np.clip((y - horizon + 0.020) * big * 0.5, 0, 1)
    image = mix(image, c("#2c4d2c") + (c("#5d7d34") - c("#2c4d2c")) * np.clip((y - horizon) * 14 + 0.4 * noise2(40, 60, 2.0), 0, 1)[..., None], ground)
    t = np.linspace(0, 1, 40)
    for px, py, lean, tall, reach in ((0.79, horizon + 0.035, -0.045, 0.26, 0.135), (0.925, horizon + 0.045, 0.030, 0.185, 0.105)):
        stroke(np.stack([px + lean * t ** 1.7, py + tall * t], 1), 0.0125 - 0.005 * t, "#4a2f22")
        crown = np.array([px + lean, py + tall])
        for i, angle in enumerate((-28, 208, 4, 176, 34, 146, 66, 112, 90)):
            a = math.radians(angle)
            long = reach * (0.92 if i > 5 else 1.0)
            spine = crown + long * np.stack([math.cos(a) * t, math.sin(a) * t - 0.62 * t ** 2], 1)
            stroke(spine, 0.0155 * np.sin(math.pi * np.clip(t * 0.93 + 0.05, 0, 1)) ** 0.8 * (0.72 + 0.28 * np.sin(t * 60)), "#23401f" if i < 4 else "#3f6d2b")
    image = np.clip(image, 0, 1).reshape(size, 2, size, 2, 3).mean((1, 3))
    picture = bpy.data.images.new("sunset", size, size, alpha=False, float_buffer=True)
    picture.colorspace_settings.name = "Non-Color"
    picture.pixels.foreach_set(np.concatenate([image, np.ones((size, size, 1))], -1).astype(np.float32).ravel())
    picture.update()
    return picture


def token_sunglasses(atlas):
    """A frame of two mirrored halves that share the middle of the bridge."""
    unit, half, soft = 0.00164, 0.030, 0.013
    lens = np.array([(52, 62), (62, 78), (100, 93), (150, 99), (205, 93), (238, 80), (249, 62), (252, 45), (250, 20), (243, -20), (225, -60), (195, -86), (150, -95), (105, -88), (72, -66), (54, -30), (46, 5), (45, 35)]) * unit
    edge_ = np.array([(0, 93), (22, 93), (70, 104), (140, 124), (215, 125), (285, 114), (305, 104), (306, 62), (292, 38), (281, -15), (261, -62), (221, -102), (155, -118), (92, -106), (59, -70), (36, -10), (23, 23), (0, 37)]) * unit
    ring = curve(np.concatenate([edge_, edge_[-2:0:-1] * (-1, 1)]), 34 * 24, closed=True)
    whole_ = drawn(ring, len(ring), 0.12, 1100)
    pane2d = drawn(curve(lens, 240, closed=True), 240, 0.12, 700)
    glass2d = lambda p: pane2d(np.stack([np.abs(p[..., 0]), p[..., 1]], -1))
    rim2d = lambda p: np.maximum(whole_(p), -glass2d(p))
    face = lambda p: np.stack([p[..., 0], p[..., 2]], -1)
    step = lambda p: 0.005 * np.clip((0.014 - glass2d(face(p))) / 0.004, 0, 1)
    frame = both(lambda p: rim2d(face(p)), lambda p: np.abs(p[..., 1]) - half + step(p), k=0.026)
    bow = lambda p: np.stack([p[:, 0], p[:, 1] + 0.11 * p[:, 0] ** 2, p[:, 2]], 1)
    shell_ = paint("gloss:frame", "#1d1411", over(cloud(5, 0.42, 0.68, amount=0.35), "#281c17"), over(facing(0.2, 0.95, amount=0.45), "#4a372e"), over(edge(0.510, 0.60, 0.30), "#74594b"), rough=0.20, coat=0.9)
    high = moved(sculpt("shades", frame, ((-0.035, -0.045, -0.225), (0.530, 0.045, 0.230)), 0.0040, shell_), bow)

    # Three points to every mark; the last three climb the cut through the bridge.
    inner = curve(lens, 54, closed=True)
    outer = np.concatenate([ring[:51 * 8 + 1:8], np.stack([np.zeros(3), np.linspace(edge_[-1][1], edge_[0][1], 4)[:3]], 1)[1:]])
    outer[[0, 51], 0] = 0

    def slide(field, line, depth):
        """Move a line in from the real edge; points on the cut are already deep enough."""
        p, e = line.copy(), 0.001
        for i in range(24):
            g = np.stack([field(p + d) - field(p - d) for d in np.eye(2) * e], -1)
            p -= g / np.maximum(np.linalg.norm(g, axis=1, keepdims=True), 1e-9) * np.maximum(field(p) + depth * min(1, (i + 1) / 12), 0)[:, None]
            p[:, 0] = np.where(line[:, 0] == 0, 0, np.maximum(p[:, 0], 0))
        return p
    rows = [upright(inner, half), upright(inner, -half + soft + 0.004), upright(slide(lambda p: -glass2d(p), inner, soft), -half + 0.002), upright(slide(whole_, outer, soft), -half), upright(outer, -half + soft), upright(outer, half - soft), upright(slide(whole_, outer, soft), half), upright(inner, half)]
    low = lofted("shades.low", rows, shell_, (0, 0, 0))
    normals_out(low)
    if sum(p.normal.y * p.area for p in low.data.polygons if abs(p.normal.y) > 0.9 and p.center.y < 0) > 0:
        low.data.flip_normals()
    import bmesh
    mesh = bmesh.new()
    mesh.from_mesh(low.data)
    bmesh.ops.delete(mesh, geom=[f for f in mesh.faces if all(abs(v.co.x) < 1e-5 for v in f.verts)], context="FACES_ONLY")
    mesh.to_mesh(low.data)
    mesh.free()
    atlas.part("shades", high, moved(low, bow), 1.15)

    arm = [(0.489, 0.030, 0.128), (0.502, 0.110, 0.128), (0.500, 0.300, 0.122), (0.488, 0.410, 0.090), (0.474, 0.500, 0.000)]
    girth = np.array([0.030, 0.029, 0.026, 0.024, 0.019])
    fine = curve(arm, 60)
    atlas.part("shades-arm", sweep("arm", fine, np.interp(np.linspace(0, 4, 60), range(5), girth), shell_, sides=28, normals=[(1.0, 0, 0)] * 60, flat=0.55), sweep("arm.low", arm, girth * 1.03, shell_, sides=8, normals=[(1.0, 0, 0)] * 5, flat=0.57), 0.6)
    gold = gild()
    seat = at(273 * unit, 0.11 * (273 * unit) ** 2 - half + 0.002, 86 * unit, rot=(90, 0, 0))
    dome = [(0.0205, 0), (0.0190, 0.008), (0.012, 0.0145), (0, 0.0165)]
    atlas.part("shades-arm", moved(lathe("stud", rounded(dome, 0.004, 5), gold, 40), seat), moved(lathe("stud.low", dome, gold, 10), seat), 1.2)

    view = sunset()
    centre = lens.mean(0)
    line = curve(lens, 300, closed=True)
    left, right = lens[:, 0].min(), lens[:, 0].max()
    for sign in (1, -1):
        # Both lenses reflect the same scene, so the picture is not mirrored with the glass.
        def scene(n, sign=sign):
            axes = n("ShaderNodeSeparateXYZ", {0: n("ShaderNodeTexCoord").outputs["Object"]})
            a, b = (left, right) if sign > 0 else (-right, -left)
            u = n("ShaderNodeMapRange", {0: axes.outputs[0], 1: a, 2: b, 3: 0.0, 4: 1.0}).outputs[0]
            v = n("ShaderNodeMapRange", {0: axes.outputs[2], 1: -0.160, 2: 0.168, 3: 0.0, 4: 1.0}).outputs[0]
            seen = n("ShaderNodeTexImage", {"Vector": n("ShaderNodeCombineXYZ", {0: u, 1: v, 2: 0.0}).outputs[0]}, image=view).outputs[0]
            return over(tone(0, 0.0, 1.0, 0.75), "#120c16")(n, seen)
        glass = material(f"gloss:sunset-{'left' if sign > 0 else 'right'}", "#ffffff", scene, rough=0.05, coat=1.0)
        deep = lambda t: -half * 0.35 - 0.012 * (1 - t ** 2)
        pane = lambda line, ts, name: lofted(name, [upright((centre + (line - centre) * t) * (sign, 1), deep(t)) for t in ts], glass, (0, -1, 0), caps=(None, (centre[0] * sign, deep(0.0), centre[1])))
        shine = np.linspace(1.02, 0.05, 60)
        disc = pane(line, shine, "pane")
        p = points_of(disc)
        toned(disc, np.exp(-np.clip(-glass2d(face(p)), 0, 1) / 0.0075))
        atlas.part("shades-lens", moved(disc, bow), moved(pane(line[::10], (1.02, 0.55), "pane.low"), bow), 2.1)
    lift = 118 * unit
    atlas.after("token-sunglasses", lambda: atlas.prop("token-sunglasses", *[(key, at(z=lift)) for key in ("shades", "shades-arm", "shades-lens")], *[(key, mirrored(at(z=lift))) for key in ("shades", "shades-arm")]))


def token_boot(atlas):
    """The outer side of a stubby cowboy boot, toe to -y; the other side is its mirror image."""
    leather = paint("gloss:leather", "#87421b", over(cloud(5, 0.40, 0.66, warp=0.6, amount=0.45), "#9f5427"), over(cloud(14, 0.54, 0.72, amount=0.35), "#6d3616"), over(facing(0.3, 0.95, amount=0.50), "#c17c45"), over(facing(0.0, -0.8, amount=0.55), "#6f3a18"), over(edge(0.490, 0.45, 0.8), "#54290f"), over(edge(0.515, 0.57, 0.6), "#dc9a5c"), rough=0.30, coat=0.5, bump=grit(40, 0.004, 4.0))
    dark = paint("gloss:sole", "#5e3520", over(cloud(9, 0.42, 0.66, (1, 0.25, 1), amount=0.5), "#7b4a2c"), over(edge(0.515, 0.57, 0.65), "#a87048"), over(rising(0.03, 0.0, amount=0.4), "#40210f"), rough=0.4, coat=0.2)
    thread = paint("gloss:thread", "#ffe6ae", over(facing(-0.1, -0.9, amount=0.5), "#dcae6a"), rough=0.5)
    ys = np.linspace(-0.6, 0.5, 200)
    from scipy.ndimage import gaussian_filter1d
    tread = gaussian_filter1d(np.interp(ys, [-0.48, -0.40, -0.30, -0.16, -0.06, 0.05, 0.13, 0.40], [0.075, 0.050, 0.031, 0.031, 0.052, 0.092, 0.100, 0.100]), 5)
    ground = lambda y: np.interp(y, ys, tread)
    middle = lambda z: np.interp(z, [0.10, 0.45, 0.90], [0.135, 0.125, 0.115])
    wide = lambda z: np.interp(z, [0.10, 0.30, 0.45, 0.65, 0.90], [0.182, 0.184, 0.190, 0.214, 0.250])
    deep = lambda z: np.interp(z, [0.10, 0.30, 0.45, 0.65, 0.90], [0.205, 0.206, 0.206, 0.230, 0.270])

    def leg(p, grow_by=0.0):
        a, b = wide(p[..., 2]) + grow_by, deep(p[..., 2]) + grow_by
        return (np.sqrt((p[..., 0] / a) ** 2 + ((p[..., 1] - middle(p[..., 2])) / b) ** 2) - 1) * np.minimum(a, b)

    def brim(p):
        """The top edge rises at the sides and dips in front and behind."""
        x, y = p[..., 0] / wide(p[..., 2]), (p[..., 1] - middle(p[..., 2])) / deep(p[..., 2])
        return 0.835 + 0.050 * (x * x - y * y) / np.maximum(x * x + y * y, 0.05)
    foot = union(cone((0, 0.120, 0.265), (0, -0.140, 0.195), 0.180, 0.168), ellipsoid((0, -0.262, 0.180), (0.186, 0.196, 0.152)), k=0.09)
    solid_boot = union(both(leg, lambda p: p[..., 2] - 1.0, k=0.02), foot, k=0.12)
    side = np.array([(0, -0.486), (0.075, -0.470), (0.140, -0.420), (0.184, -0.335), (0.196, -0.235), (0.178, -0.110), (0.158, 0.010), (0.160, 0.120), (0.176, 0.215), (0.168, 0.290), (0.110, 0.340), (0, 0.355)])
    print_ = curve(side, 120)
    print_[[0, -1], 0] = 0
    ringed = np.concatenate([print_, print_[-2:0:-1] * (-1, 1)])
    sole2d = drawn(ringed, len(ringed), 0.12, 700)
    # The upper fills the sole right up to the welt, all the way round.
    last = both(lambda p: sole2d(p[..., :2]) + 0.022, lambda p: np.abs(p[..., 2] - ground(p[..., 1]) - 0.050) - 0.036, k=0.03)
    solid_boot = union(solid_boot, last, k=0.075)
    solid_boot = both(solid_boot, lambda p: ground(p[..., 1]) + 0.012 - p[..., 2], k=0.015)
    cuffed = lambda p: solid_boot(p) - 0.013 * np.clip((p[..., 2] - brim(p) + 0.062) / 0.008, 0, 1)
    crease = lambda p: 0.007 * np.exp(-((p[..., 2] - 0.345 + 0.55 * (p[..., 1] + 0.08)) / 0.018) ** 2) * np.clip(1 - np.abs(p[..., 1] + 0.09) * 9, 0, 1)
    leathery = lambda p: cuffed(p) + crease(p)
    hollow = both(lambda p: leg(p, -0.036), lambda p: 0.50 - p[..., 2], k=0.03)
    boot = cut(both(leathery, lambda p: p[..., 2] - brim(p), k=0.030), hollow, k=0.024)
    body = sculpt("boot", boot, ((-0.03, -0.48, 0.02), (0.30, 0.42, 0.92)), 0.0058, leather)

    # The strap droops at the side, where the slice buckles it.
    slope = lambda y: 0.418 - 0.036 * np.clip(1 - ((y - 0.125) / 0.21) ** 2, 0, 1) + 0.050 * np.clip((0.02 - y) / 0.12, 0, 1)
    belt_half = 0.054
    strapped = lambda p: both(lambda q: np.abs(solid_boot(q) - 0.006) - 0.016, lambda q: np.abs(q[..., 2] - slope(q[..., 1])) - belt_half, k=0.014)(p)
    over_all = union(boot, strapped, k=0.003)
    outward_x = lambda y, z, size, back=0.7: flat_place((0, y, z), size, (-1, 0, 0), back=back)

    decal = []
    wedge = lambda trim: both(lambda p: np.hypot(p[..., 0], p[..., 1]) - (1 - trim), *[lambda p, a=math.radians(a), s=s: s * (p[..., 0] * math.sin(a) - p[..., 1] * math.cos(a)) + trim for a, s in ((74, 1), (140, -1))], k=0.10)
    spot = outward_x(0.175, 0.505, 0.262)
    amber = paint("gloss:amber", "#ffb21e", over(cloud(20, 0.45, 0.7, amount=0.35), "#ffcd4c"), over(facing(-0.1, -0.9, amount=0.5), "#e98a0a"), rough=0.18, coat=0.8)
    decal += [lay("wedge-rind", contour(wedge(0.0), 220), spot, boot, amber, 0.010, 0.0), lay("wedge-pith", contour(wedge(0.055), 200), spot, boot, zest(), 0.012, 0.001)]
    decal += [lay("wedge-cell", cell, spot, boot, flesh("wedge-flesh", (0.175, 0.505), 0.262, 9.0, 1), 0.013, 0.009, 9) for cell in cells(wedge(0.105), (0, 0), (74, 107, 140), 0.026, 0.06, 0.16)]

    def stitched(line, field, direction, on, off, radius=0.0056, onto=decal):
        """Dashes of thread along a line dropped onto the leather."""
        hits, normals = surface(field, np.array(line), direction)
        hits = hits + normals * 0.003
        walked = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(hits, axis=0), axis=1))])
        for start in np.arange(off, walked[-1] - on, on + off):
            piece = np.stack([np.interp(np.linspace(start, start + on, 6), walked, hits[:, k]) for k in range(3)], 1)
            onto.append(sweep("stitch", piece, radius * np.array([0.55, 1, 1, 1, 1, 0.55]), thread, sides=8))
    round_leg = lambda z_of, reach=0.45: ([(math.sin(a) * reach, 0.125 - math.cos(a) * reach, z_of(0.125 - 0.21 * math.cos(a), a)) for a in np.linspace(0.02, math.pi - 0.02, 160)], [(-math.sin(a), math.cos(a), 0) for a in np.linspace(0.02, math.pi - 0.02, 160)])
    line, way = round_leg(lambda y, a: 0.835 + 0.050 * (math.sin(a) ** 2 - math.cos(a) ** 2) - 0.082)
    stitched(line, boot, np.array(way), 0.034, 0.018)
    seams = []
    for edge_ in (belt_half - 0.016, -belt_half + 0.016):
        line, way = round_leg(lambda y, a: float(slope(np.array(y))) + edge_)
        stitched(line, over_all, np.array(way), 0.028, 0.016, onto=seams)
    # A cap seam arches over the toes.
    lobe = [(math.sin(a) * 0.5, -0.262 - 0.050 * math.sin(a) ** 2 + 0.045 * (1 - math.sin(a)), 0.17 + math.cos(a) * 0.5) for a in np.linspace(0.04, 1.75, 90)]
    stitched(lobe, boot, np.array([(-math.sin(a), 0, -math.cos(a)) for a in np.linspace(0.04, 1.75, 90)]), 0.030, 0.017)

    turns = np.radians([-90, -86, -68, -50, -33, -16, 2, 20, 38, 57, 74, 86, 90])
    inside_out = lambda p: -solid_boot(p)

    def ray(centre, up):
        way = np.outer(np.cos(turns), (1.0, 0, 0)) + np.outer(np.sin(turns), up)
        centre = np.broadcast_to(np.asarray(centre, dtype=float), way.shape)
        hits = surface(inside_out, centre, way)[0]
        hits[[0, -1], 0] = 0
        return hits
    rows = [ray((0, y, z), (0, 0, 1)) for y, z in ((-0.455, 0.100), (-0.435, 0.115), (-0.390, 0.140), (-0.310, 0.150), (-0.215, 0.150))]
    for turn in (10, 26, 40, 54, 68, 82):
        t = math.radians(turn)
        rows.append(ray((0, -0.190 + 0.300 * math.sin(t), 0.500 - 0.300 * math.cos(t)), (0, -math.sin(t), math.cos(t))))
    rows += [ray((0, middle(z), z), (0, -1, 0)) for z in (0.560, 0.680)]
    lean = np.sin(turns)
    crest = 0.835 + 0.050 * (np.cos(turns) ** 2 - lean ** 2)
    def hoop(z, grow_by):
        return np.stack([np.cos(turns) * (wide(z) + grow_by), middle(z) - lean * (deep(z) + grow_by), z], 1)
    rows += [hoop(crest - 0.066, 0.002), hoop(crest - 0.054, 0.014), hoop(crest - 0.012, 0.012), hoop(crest, -0.004), hoop(crest, -0.024), hoop(crest - 0.020, -0.036), hoop(np.full(13, 0.60), -0.036)]
    for row in rows:
        row[[0, -1], 0] = 0
        near = row[:, 2] < ground(row[:, 1]) + 0.115
        row[near, :2] = row[near, :2] * 0.93 + (0, -0.006)
    # A skirt round the footprint closes the upper onto the welt, where the rows above cut the corner.
    foot_ = np.stack([np.interp(np.linspace(0, 119, 16), np.arange(120), print_[:, k]) for k in range(2)], 1)
    inward = inset(sole2d, foot_, 0.02) - foot_
    inward[[0, -1], 0] = 0
    inward = np.column_stack([inward / np.linalg.norm(inward, axis=1, keepdims=True), np.zeros(16)])
    skirt = []
    for lift, sunk in ((0.020, 0), (0.055, 0), (0.095, 0), (0.135, 0.004), (0.165, 0.020)):
        hits = surface(solid_boot, np.column_stack([foot_, ground(foot_[:, 1]) + lift]) - inward * 0.04, inward)[0]
        skirt.append(hits + inward * sunk)
        skirt[-1][[0, -1], 0] = 0
    skirt = lofted("boot.skirt", skirt, leather, lambda c: (c - (0, -0.05, 0)) * (1, 1, 0), closed=False)
    low = lofted("boot.low", rows, leather, lambda c: c - (0, 0.05, 0.4), closed=False, caps=((0, -0.463, 0.100), (0, 0.125, 0.52)))
    belt = sculpt("strap", strapped, ((-0.02, -0.16, 0.28), (0.26, 0.38, 0.52)), 0.0042, leather)
    ring = []
    for dz, out in ((belt_half - 0.001, 0.0), (belt_half - 0.006, 0.021), (-belt_half + 0.006, 0.021), (-belt_half + 0.001, 0.0)):
        way = np.outer(np.cos(turns), (1.0, 0, 0)) + np.outer(lean, (0, -1.0, 0))
        start = np.array([(0, 0.125, float(slope(np.array(0.125 - 0.21 * s))) + dz) for s in lean])
        hits, normals = surface(inside_out, start, way)
        ring.append(hits - normals * out)
        ring[-1][[0, -1], 0] = 0
    atlas.part("boot", [belt, *seams], lofted("strap.low", ring, leather, lambda c: (c - (0, 0.125, 0)) * (1, 1, 0), closed=False), 1.25)
    atlas.part("boot", [body, *decal], reaching(join("boot.low", [low, skirt]), 0.034), 1.25)

    buckle = then(at(rot=(0, 90, 0)), at(0.196, 0.118, 0.384, rot=(0, 0, -3)))
    disc = [(0.088, 0.0), (0.088, 0.024), (0.080, 0.034), (0.066, 0.034), (0.060, 0.029), (0.0, 0.031)]
    plate_ = lathe("buckle", rounded(disc, [0, 0.010, 0.010, 0.006, 0.006, 0], 6), amber, 120)
    top = lambda p: p[..., 2] - 0.030
    seal = lambda points: (np.stack([points[:, 0] * 0.062, points[:, 1] * 0.062, np.full(len(points), 0.2)], 1), np.array([0, 0, -1.0]))
    disc2d = lambda trim: (lambda p: np.hypot(p[..., 0], p[..., 1]) - (1 - trim))
    pulp = paint("gloss:buckle-flesh", "#ff9a10", over(cloud(60, 0.42, 0.62, amount=0.6), "#ffbe3e"), over(edge(0.494, 0.46, 0.7), "#ec7404"), rough=0.14, coat=1.0, bump=grit(90, 0.0016, 2.0))
    coin = [plate_, lay("seal-pith", contour(disc2d(0.0), 160), seal, top, zest(), 0.002, 0.0)] + [lay("seal-cell", cell, seal, top, pulp, 0.003, 0.005, 8) for cell in cells(disc2d(0.10), (0, 0), np.linspace(22.5, 382.5, 9), 0.045, 0.09, 0.17)]
    light = lathe("buckle.low", [disc[0], disc[1], disc[2], (0.03, 0.036)], amber, 16)
    light = join("buckle.low", [light, add("buckle.top", [(math.cos(a) * 0.03, math.sin(a) * 0.03, 0.036) for a in np.arange(16) * math.pi / 8], [tuple(range(16))], amber)])
    # The disc faces +x, so its picture has to stand upright there: +x of the drawing becomes -z.
    stand = then(at(rot=(0, 0, 90)), buckle)
    atlas.part("boot-buckle", moved(join("coin", coin), stand), moved(light, stand), 1.7)

    pull = both(lambda p: np.abs(leg(p, 0.010)) - 0.017, lambda p: np.hypot(np.maximum(np.abs(p[..., 1] - 0.205) - 0.022, 0), np.maximum(np.abs(p[..., 2] - 0.850) - 0.062, 0)) - 0.024, k=0.012)
    pull = both(pull, lambda p: 0.05 - p[..., 0], k=0)
    solid(atlas, "boot", pull, ((0.10, 0.12, 0.74), (0.30, 0.30, 0.96)), 0.0048, leather, 70, weight=1.1)

    slab = both(lambda p: sole2d(p[..., :2]), lambda p: np.abs(p[..., 2] - ground(p[..., 1])) - 0.029, k=0.016)
    rand = lambda p: slab(p) + 0.005 * np.exp(-((p[..., 2] - ground(p[..., 1]) - 0.010) / 0.004) ** 2)
    heel = both(lambda p: sole2d(p[..., :2] * (1 + 0.35 * (0.09 - p[..., 2:3]) * np.array([1.0, 0.0]))) + 0.006, lambda p: np.abs(p[..., 2] - 0.046) - 0.046, lambda p: 0.085 + 0.25 * (0.09 - p[..., 2]) - p[..., 1], k=0.012)
    welt_thread = []
    welt = np.column_stack([inset(sole2d, print_[2:-2], 0.013), np.full(116, 0.5)])
    stitched(welt, rand, (0, 0, -1), 0.030, 0.014, 0.0062, onto=welt_thread)
    base = sculpt("sole", union(rand, heel, k=0.004), ((-0.03, -0.51, -0.01), (0.22, 0.38, 0.15)), 0.0050, dark)
    outer = np.stack([np.interp(np.linspace(0, 119, 18), np.arange(120), print_[:, k]) for k in range(2)], 1)
    level = lambda line, dz: np.column_stack([line, ground(line[:, 1]) + dz])
    inner = np.column_stack([np.maximum(outer[:, 0] - 0.060, 0), outer[:, 1] * 0.90 - 0.005])
    slab_rows = [level(inner, 0.029), level(outer * (0.985, 0.992), 0.029), level(outer, 0.016), level(outer, -0.018), level(outer * (0.97, 0.985), -0.029), level(outer * (0, 0.985), -0.029)]
    outside = lambda c: (c - np.stack([0 * c[:, 0], c[:, 1] * 0.8, ground(c[:, 1])], 1)) * (1, 1, 2)
    atlas.part("boot", [base, *welt_thread], lofted("sole.low", slab_rows, dark, outside, closed=False), 1.0)
    back = curve(side, 23)[14:]
    back[0, 1] = max(back[0, 1], 0.085)
    front = np.array([[0, back[0, 1]]])
    walk = np.concatenate([front, back])
    blocks = [np.column_stack([walk * (0.965, 0.985) + (0, 0.004), np.full(len(walk), 0.076)]), np.column_stack([walk * (0.935, 0.965) + (0, 0.020), np.full(len(walk), 0.002)])]
    low = lofted("heel.low", blocks, dark, lambda c: (c - (0, 0.22, 0)) * (1, 1, 0), closed=False)
    floor = add("heel.floor", blocks[1], [tuple(range(len(walk)))], dark)
    outward(floor, (0, 0, -1))
    atlas.part("boot", low_of(base, "sole-heel"), join("heel.low", [low, floor]), 0.8)

    def pinned(y, z, angle, long, wide_=1.0):
        """A leaf on the outer side, turned from straight up toward the heel."""
        size = long / LEAF
        return ("leaf", then(lambda p: p * (size * wide_, size, size), at(rot=(0, 0, -90)), at(rot=(-angle, 0, 0)), at(0.200, y, z, rot=(0, 6, 0))))
    sprig = [pinned(0.128, 0.450, 30, 0.215, 1.0), pinned(0.085, 0.440, -50, 0.175, 1.05)]
    half = [("boot", None), ("boot-buckle", None), *sprig]
    atlas.after("token-boot", lambda: atlas.prop("token-boot", *half, *[(key, mirrored(move)) for key, move in half]))


def trophy_cup(atlas):
    """A golden bowl cut to show half a slice, on a turned stem with a teal band."""
    unit = 0.00156
    gold = gild()
    turn_at, low_r, brim = 0.720, 0.350, 0.800
    round_ = lambda p: (np.abs(p[..., 0] / 0.350) ** 2.7 + np.abs(p[..., 1] / 0.262) ** 2.7) ** (1 / 2.7)
    drop = lambda p: np.clip((turn_at - p[..., 2]) / low_r, 0, None)
    bowl = lambda p: ((round_(p) ** 2.3 + drop(p) ** 2.3) ** (1 / 2.3) - 1) * 0.27 - 0.008 * np.clip((p[..., 2] - 0.776) / 0.006, 0, 1)
    well = both(lambda p: (round_(p) - 0.875) * 0.27, lambda p: 0.752 - p[..., 2], k=0.02)
    cup = cut(both(bowl, lambda p: p[..., 2] - brim, k=0.016), well, k=0.012)
    metal = sculpt("cup", cup, ((-0.38, -0.29, 0.36), (0.38, 0.29, 0.82)), 0.0062, gold)
    half = lambda trim, k=0.16: both(lambda p: np.hypot(p[..., 0], p[..., 1]) - (1 - trim), lambda p: p[..., 1] + trim, k=k)
    place = flat_place((0, 0, 0.752), (0.298, 0.300), back=0.6)
    face = [lay("cup-pith", contour(half(0.0), 260), place, cup, zest(), 0.005, 0.0)]
    face += [lay("cup-cell", cell, place, cup, flesh("cup-flesh", (0, 0.752), 0.300, 8.0), 0.007, 0.014, 10) for cell in cells(half(0.085), (0, 0.02), (180, 223, 270, 317, 360), 0.032, 0.09, 0.12)]
    turns = np.radians(np.concatenate([[180, 192, 206, 222], np.linspace(240, 300, 5), [318, 334, 348, 360]]))
    ring = np.stack([np.cos(turns), np.sin(turns), 0 * turns], 1)
    rows = [surface(cup, np.array([0, 0, z]) + ring * 0.6, -ring)[0] for z in (0.384, 0.402, 0.435, 0.490, 0.570, 0.670, 0.768, 0.784)]
    lip = surface(bowl, np.array([0, 0, 0.79]) + ring * 0.6, -ring)[0]
    rows += [lip * (0.975, 0.965, 0) + (0, 0, brim), lip * (0.88, 0.86, 0) + (0, 0, brim), lip * (0.855, 0.83, 0) + (0, 0, 0.756)]
    rows = np.array(rows)
    rows[:, [0, -1], 1] = 0
    atlas.part("cup", [metal, *face], reaching(lofted("cup.low", rows, gold, lambda c: c - (0, 0, 0.72), closed=False, caps=(None, (0, 0, 0.753))), 0.036), 1.35)

    foot = paint("metal:foot", "#ffb118", over(cloud(4, 0.42, 0.68, amount=0.30), "#ffcf45"), over(facing(0.1, 0.95, amount=0.55), "#ffe071"), over(facing(-0.15, -0.95, amount=0.70), "#dd7d0c"), over(edge(0.488, 0.44, 0.80), "#b0620a"), over(both_masks(rising(0.1000, 0.1012), rising(0.1935, 0.1920)), "#14aa9c"), over(both_masks(both_masks(rising(0.1000, 0.1012), rising(0.1935, 0.1920)), rising(0.12, 0.19, amount=0.5)), "#3dcdbb"),
                 over(edge(0.515, 0.57, 0.55), "#fff0a8"), rough=0.20, metal=0.35, coat=0.7)
    profile = [(0.270, 0), (0.292, 0.010), (0.292, 0.082), (0.278, 0.099), (0.257, 0.099), (0.228, 0.193), (0.184, 0.194), (0.188, 0.232), (0.156, 0.240), (0.156, 0.264), (0.096, 0.274), (0.066, 0.306), (0.070, 0.336), (0.112, 0.342), (0.114, 0.372), (0.070, 0.388)]
    quartered(atlas, "cup-foot", rounded(profile, [0, 0.008, 0.014, 0.008, 0.004, 0.012, 0.006, 0.012, 0.010, 0.012, 0.012, 0.02, 0.006, 0.012, 0.012, 0], 6), foot, sides=20, tolerance=0.0056, weight=1.1)

    vine = paint("leaf:vine", "#5fae20", over(facing(0.2, 0.95, amount=0.55), "#9bd63e"), over(facing(-0.1, -0.9, amount=0.55), "#3b7d14"), rough=0.24, coat=0.7)
    path = curve(np.array([(236, 0, 436), (262, 0, 437), (284, 0, 404), (278, 0, 344), (238, 0, 294), (180, 0, 262), (106, 0, 262)]) * unit, 60)
    girth = np.interp(np.linspace(0, 1, 60), [0, 0.06, 0.3, 0.8, 1], [0.020, 0.028, 0.026, 0.021, 0.017])
    picks = [0, 6, 14, 24, 36, 48, 59]
    atlas.part("cup-vine", sweep("vine", path, girth, vine, sides=36), sweep("vine.low", path[picks], girth[picks] * 1.05, vine, sides=5), 0.9)
    knob = [(0.0, -0.050), (0.034, -0.036), (0.049, 0.0), (0.034, 0.036), (0.0, 0.050)]
    seat = at(0.386, 0, 0.690)
    atlas.part("cup-vine", moved(lathe("knob", [(max(0, math.cos(t)) * 0.049, math.sin(t) * 0.049) for t in np.linspace(-math.pi / 2, math.pi / 2, 30)], gold, 40), seat), moved(lathe("knob.low", knob, gold, 7), seat), 0.8)
    twig = lambda x, z, angle, long, wide: sprout(x * unit, 0.012, z * unit, angle, long, wide)
    garland = [twig(292, 398, -14, 0.215, 1.05), twig(296, 338, 18, 0.200, 1.0), twig(268, 292, 38, 0.175, 1.0), twig(218, 262, 62, 0.150, 1.05), twig(166, 238, 88, 0.110, 1.1)]
    stub = [(-0.020, 0, 0.750), (-0.022, 0, 0.810), (-0.030, 0, 0.878)]
    thick = np.array([0.028, 0.024, 0.027])
    atlas.part("cup-stub", sweep("stub", curve(stub, 24), np.interp(np.linspace(0, 2, 24), range(3), thick), paint("leaf:stub", "#6fae22", over(cloud(22, 0.45, 0.65, (1, 1, 0.2), amount=0.5), "#4b8a18"), over(rising(0.862, 0.878, amount=0.9), "#b9dc62"), rough=0.36, coat=0.3), sides=32), sweep("stub.low", stub, thick * 1.03, vine, sides=7), 0.8)
    leaf = arch(LEAF, 0, 62, -34, 0.70, -62, 0, (-0.010, -0.015, 0.790))
    side = [("cup-vine", None), *garland]
    atlas.after("trophy-cup", lambda: atlas.prop("trophy-cup", "cup", ("cup", half_turn), *whole("cup-foot"), *side, *[(key, mirrored(move)) for key, move in side], "cup-stub", ("leaf", leaf)))


def trophy(atlas):
    """A golden slice between laurels, on a block of dark wood with a blank plaque."""
    gold = GOLD()
    timber = wood("gloss:plinth", "#6b4026", "#3f2314", "#94603a", axis=0, scale=9, depth=0.006, rough=0.4)
    block = lambda p: np.maximum(box((0, 0, 0.085), (0.30, 0.20, 0.085), 0.018)(p), (np.maximum(np.abs(p[..., 0]) - 0.30, np.abs(p[..., 1]) - 0.20) + 0.42 * (p[..., 2] - 0.02)) * 0.9)
    solid(atlas, "trophy", block, ((-0.32, -0.22, -0.01), (0.32, 0.22, 0.18)), 0.007, timber, 60, weight=0.8, trim=0.0)
    plaque = lambda p: box((0, 0, 0), (0.165, 0.014, 0.046), 0.008)(np.stack([p[..., 0], p[..., 1] + 0.172 - 0.42 * (p[..., 2] - 0.085), p[..., 2] - 0.085], -1))
    solid(atlas, "trophy", plaque, ((-0.19, -0.23, 0.02), (0.19, -0.12, 0.15)), 0.005, gold, 24, weight=1.0, trim=0.0)
    stem = union(box((0, 0, 0.185), (0.135, 0.105, 0.022), 0.014), cone((0, 0, 0.18), (0, 0, 0.42), 0.088, 0.070), box((0, 0, 0.375), (0.105, 0.080, 0.020), 0.012), k=0.03)
    solid(atlas, "trophy", stem, ((-0.16, -0.13, 0.15), (0.16, 0.13, 0.42)), 0.0065, gold, 220, weight=0.9)
    middle = 0.665
    disc = cylinder((0, 0, middle), 0.300, 0.085, 0.035, rot=(90, 0, 0))
    hollow = union(*[cylinder((0, y, middle), 0.248, 0.020, 0.010, rot=(90, 0, 0)) for y in (-0.092, 0.092)])
    coin = cut(disc, hollow, k=0.012)
    high = []
    for toward in ((0, 1, 0), (0, -1, 0)):
        high += slices("round", flat_place((0, 0, middle), 0.246, toward), coin, 8, 0.10, 0.05, 26, 1.0)
    solid(atlas, "trophy", coin, ((-0.32, -0.11, 0.35), (0.32, 0.11, 0.98)), 0.0065, gold, 620, *high, weight=1.3)
    lens = lambda p: np.maximum(np.hypot(p[..., 0] - 0.1375, p[..., 2] - 0.12), np.hypot(p[..., 0] + 0.1375, p[..., 2] - 0.12)) - 0.1825
    laurel = lambda p: np.maximum(lens(p), np.abs(p[..., 1]) - 0.010 - 0.42 * np.clip(-lens(p), 0, 0.045) + 0.007 * np.exp(-(p[..., 0] / 0.005) ** 2)) - 0.003
    solid(atlas, "laurel", laurel, ((-0.06, -0.045, -0.01), (0.06, 0.045, 0.25)), 0.004, gold, 90, weight=1.0, trim=0.0)
    vine = curve([(0.05, 0, 0.30), (0.16, 0, 0.335), (0.27, 0, 0.42), (0.345, 0, 0.55)], 24)
    atlas.part("laurel-stem", sweep("laurel-stem", vine, 0.015, gold, sides=12), sweep("laurel-stem.low", vine[::6], 0.017, gold, sides=5), 0.7)
    spray = [("laurel-stem", None)] + [("laurel", then(at(rot=(0, turn, 0), scale=size), at(x, 0, z))) for x, z, turn, size in ((0.13, 0.325, 82, 0.92), (0.21, 0.365, 62, 1.05), (0.285, 0.435, 44, 1.10), (0.335, 0.535, 14, 1.12), (0.255, 0.405, 8, 0.70))]
    atlas.after("trophy", lambda: atlas.prop("trophy", "trophy", *spray, *[(key, mirrored(move or at())) for key, move in spray]))


def trophy_stump(atlas):
    """The sawn stump a trophy stands on, 0.72 m tall."""
    tall, wide = 0.72, 0.55

    def bark(p):
        a, z = np.arctan2(p[..., 1], p[..., 0]), p[..., 2]
        r = np.hypot(p[..., 0], p[..., 1])
        around_it = np.stack([np.cos(a) * 1.7, np.sin(a) * 1.7, z * 0.45], -1).astype(np.float32)
        furrow = np.exp(-(noise(around_it * 3.2 + 7) / 0.10) ** 2) * 0.034 + np.exp(-(noise(around_it * 6.5 + 3) / 0.13) ** 2) * 0.014
        foot = 0.10 * np.exp(-np.clip(z, 0, None) / 0.13) * (1 + 0.55 * np.cos(a * 5 + 0.7))
        side = r - (wide - 0.035 + foot + 0.030 * noise(around_it * 1.1)) + furrow
        return np.maximum(side * 0.85, z - tall)

    def rings(n):
        where = n("ShaderNodeTexCoord").outputs["Object"]
        axes = n("ShaderNodeSeparateXYZ", {0: where})
        out = n.math("SQRT", n.math("ADD", n.math("POWER", n.math("SUBTRACT", axes.outputs[0], 0.04), 2.0), n.math("POWER", n.math("ADD", axes.outputs[1], 0.03), 2.0)))
        wander = n("ShaderNodeTexNoise", {"Vector": where, "Scale": 5.0, "Detail": 2.0}).outputs[0]
        return remap(n, n.math("SINE", n.math("ADD", n.math("MULTIPLY", out, 88.0), n.math("MULTIPLY", wander, 7.0))), 0.1, 0.95)
    sawn = both_masks(facing(0.75, 0.95), rising(tall - 0.03, tall - 0.012))
    skin = paint("wood:stump", "#8b5a38", over(cloud(6, 0.42, 0.68, (1, 1, 0.10), 3.0, 0.7, 0.75), "#5a3520"), over(cloud(9, 0.52, 0.70, (1, 1, 0.12), amount=0.6), "#b98154"), over(edge(0.488, 0.44, 0.9), "#3c2114"), over(edge(0.515, 0.57, 0.6), "#cf9a68"),
                 over(rising(0.16, 0.0, amount=0.4), "#55331f"), over(sawn, "#efc88e"), over(both_masks(sawn, lambda n: n.math("MULTIPLY", rings(n), 0.55)), "#c98f55"), over(both_masks(sawn, cloud(4, 0.50, 0.70, amount=0.35)), "#fbe0b0"), rough=0.75)
    solid(atlas, "trophy-stump", both(bark, plane((0, 0, -0.10), (0, 0, -1))), ((-0.78, -0.78, -0.12), (0.78, 0.78, tall + 0.04)), 0.0115, skin, 440, weight=0.62, trim=-0.05)
    atlas.after("trophy-stump", lambda: atlas.prop("trophy-stump", "trophy-stump"))


def beach_ball(atlas):
    names = ("#ff6f52", "#fff3dc", "#18aba6", "#fff3dc", "#ffc52e", "#fff3dc")

    def panels(n):
        axes = n("ShaderNodeSeparateXYZ", {0: n("ShaderNodeTexCoord").outputs["Object"]})
        return n.math("FLOORED_MODULO", n.math("DIVIDE", n.math("ARCTAN2", axes.outputs[1], axes.outputs[0]), 2 * math.pi / 6), 6.0)
    layers = [over(lambda n, i=i: n.math("COMPARE", n.math("FLOOR", panels(n)), float(i)) , color) for i, color in enumerate(names)]
    layers.append(over(cloud(3, 0.44, 0.7, amount=0.12), "#c9b48c"))
    skin = paint("gloss:ball", "#fff3dc", *layers, rough=0.20, coat=0.9)
    seam = lambda p: 0.006 * np.exp(-((((np.arctan2(p[..., 1], p[..., 0]) / (2 * math.pi) * 6 + 0.5) % 1.0) - 0.5) / 0.030) ** 2) * np.clip(np.hypot(p[..., 0], p[..., 1]) * 6, 0, 1)
    ball = lambda p: length(p) - 0.45 + seam(p)
    caps = [sculpt("cap", both(grow(ball, 0.008), box((0, 0, sign * 0.46), (0.085, 0.085, 0.05), 0.0), k=0.004), ((-0.1, -0.1, sign * 0.45 - 0.06), (0.1, 0.1, sign * 0.45 + 0.05)), 0.004, pith("cap", "#fffaf0")) for sign in (1, -1)]
    high = sculpt("beach-ball", ball, ((-0.47,) * 3, (0.47,) * 3), 0.0085, skin)
    low = lathe("beach-ball.low", [(math.sin(t) * 0.452, -math.cos(t) * 0.452) for t in np.linspace(0, math.pi, 13)], skin, 24)
    atlas.part("ball", [high, *caps], low, 0.9)
    atlas.after("beach-ball", lambda: atlas.prop("beach-ball", ("ball", then(at(rot=(24, 18, 0)), at(z=0.33)))))


def crate(atlas):
    plank = wood("wood:crate", "#b98048", "#6d4022", "#e6b67a", axis=0, scale=7, depth=0.012)
    post = wood("wood:crate-post", "#a56d3a", "#5e361c", "#d6a066", axis=2, scale=7, depth=0.012)
    rng = np.random.default_rng(9)
    slats, posts = [], []
    for side in range(4):
        spin = rotation(z=side * 90)
        for row in range(4):
            z = -0.315 + row * 0.21
            slat = box((0, -0.385, z), (0.40, 0.024, 0.096), 0.014, rot=(rng.uniform(-2, 2), rng.uniform(-1.2, 1.2), 0))
            slats.append(lambda p, slat=slat, spin=spin: slat(p @ spin))
    for x in (-0.36, 0.36):
        for y in (-0.36, 0.36):
            posts.append(box((x * 1.075, y * 1.075, 0), (0.062, 0.062, 0.435), 0.016))
    for row in range(4):
        slats.append(box((0, -0.315 + row * 0.21, 0.405), (0.40, 0.096, 0.022), 0.014, rot=(0, rng.uniform(-1.5, 1.5), rng.uniform(-1, 1))))
        slats.append(box((0, -0.315 + row * 0.21, -0.405), (0.40, 0.096, 0.022), 0.014))
    brand = slices("round", flat_place((0, -0.41, 0.0), 0.20, back=0.4), box((0, 0, 0), (0.42, 0.409, 0.42), 0.0), 8, 0.12, 0.10, 40)
    inner = box((0, 0, 0), (0.372, 0.372, 0.392), 0.0)
    high = sculpt("crate", union(*slats, inner), ((-0.45,) * 3, (0.45,) * 3), 0.0085, plank)
    low = add("crate.low", [(x * 0.41, y * 0.41, z * 0.428) for x in (-1, 1) for y in (-1, 1) for z in (-1, 1)], [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)], plank)
    modify(low, "BEVEL", width=0.02, segments=1)
    atlas.part("crate", [high, *brand], low, 1.0)
    for field, x, y in zip(posts, (-1, -1, 1, 1), (-1, 1, -1, 1)):
        centre = np.array([x * 0.387, y * 0.387, 0])
        high = sculpt("crate-post", field, (centre - (0.08, 0.08, 0.45), centre + (0.08, 0.08, 0.45)), 0.0075, post)
        atlas.part("crate", high, reduce(high, 60), 0.8)
    atlas.after("crate", lambda: atlas.prop("crate", ("crate", then(at(rot=(9, -12, 18)), at(z=0.12)))))


MAKERS = {make.__name__.replace("_", "-"): (make, None) for make in (zest_segment, golden_dekopon, leaf_shield, rubber_duck, bucket_spade, token_mustache, token_sunglasses, token_boot, trophy, trophy_cup, trophy_stump, beach_ball, crate)}
ALWAYS = [leaves]
CARDS = ("zest-segment", "golden-dekopon", "leaf-shield", "rubber-duck", "bucket-spade", "token-mustache", "token-sunglasses", "token-boot", "trophy", "trophy-cup", "beach-ball", "crate")
# Turned away from the usual angle where that would hide what tells the item apart.
CARD_TURNS = {"token-boot": 52}
