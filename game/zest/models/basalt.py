"""Sunset Zest's own set: basalt that grew in six-sided columns, an arch of it, and boats hung with lanterns."""
from propkit import *

SIX = np.arange(6) * math.pi / 3


def lava():
    return paint("stone:basalt", "#4a4058", over(cloud(0.9, 0.42, 0.64, (1, 1, 0.12), warp=0.6, amount=0.60), "#352d44"), over(cloud(2.6, 0.50, 0.66, (1, 1, 0.10), warp=0.4, amount=0.45), "#66566c"),
                 over(facing(0.45, 0.95, amount=0.60), "#7d6675"), over(edge(0.512, 0.56, 0.75), "#a1838a"), over(edge(0.488, 0.44, 0.9), "#1c1626"), over(cloud(14, 0.60, 0.74, amount=0.25), "#2a2338"), over(rising(0.25, -0.15, amount=0.45), "#2a2236"), rough=0.72, bump=grit(7, 0.03, 4.0))


def pillar(x, y, r, low, high, turn):
    """A six-sided column with worn corners, split across here and there."""
    normals = [np.array([math.cos(a + turn), math.sin(a + turn)]) for a in SIX[:3]]
    seed = x * 7.3 + y * 3.1

    def field(p):
        side = np.max([np.abs((p[..., 0] - x) * n[0] + (p[..., 1] - y) * n[1]) for n in normals], 0) - r * 0.93
        z = p[..., 2]
        joint = 0.05 * r * np.exp(-((((z + seed) / (3.1 * r) + 0.5) % 1 - 0.5) / 0.035) ** 2)
        a, b = side + joint, np.abs(z - (low + high) / 2) - (high - low) / 2
        round_by = 0.10 * r
        return np.minimum(np.maximum(a, b) + round_by, 0) + np.hypot(np.maximum(a + round_by, 0), np.maximum(b + round_by, 0)) - round_by
    return field


def prism(x, y, r, low, high, turn, open_foot=True):
    """The same column for the game: six sides and a lid."""
    out = r * 0.93 / math.cos(math.pi / 6)
    ring = [(x + math.cos(a + turn + math.pi / 6) * out, y + math.sin(a + turn + math.pi / 6) * out) for a in SIX]
    faces = [(i, (i + 1) % 6, 6 + (i + 1) % 6, 6 + i) for i in range(6)] + [tuple(range(6, 12))]
    return add("prism", [(a, b, z) for z in (low, high) for a, b in ring], faces + ([] if open_foot else [tuple(range(5, -1, -1))]))


def organ(atlas, key, columns, cell, weight=1.0, open_foot=True):
    """Columns standing together: sculpted once for the bake, plain prisms for the game."""
    reach = max(c[2] for c in columns) * 1.2
    low = [min(c[k] for c in columns) - reach for k in (0, 1)] + [min(c[3] for c in columns) - 0.1]
    high = [max(c[k] for c in columns) + reach for k in (0, 1)] + [max(c[4] for c in columns) + 0.1]
    stone = lava()
    fields = [pillar(*c) for c in columns]
    whole = lambda p: np.min([f(p) for f in fields], 0) - 0.012 * noise(p * 3.0)
    light = join(key + ".low", [prism(*c, open_foot) for c in columns])
    light.data.materials.append(stone)
    light["reach"] = reach * 0.12
    atlas.part(key, sculpt(key, whole, (low, high), cell, stone), light, weight)


def honeycomb(rows, r):
    """Middles of touching six-sided cells: (x, y) for each (column, row)."""
    return [(r * 2 * (i + 0.5 * (j % 2)), r * math.sqrt(3) * j) for i, j in rows]


def boulders(atlas):
    """Clusters that the garden stacks into cliffs, about as big as the other boulders."""
    clusters = ((0.30, ((0, 0, 1.50), (1, 0, 1.18), (-1, 0, 1.32), (0, 1, 1.05), (-1, 1, 1.62), (0, -1, 0.86), (-1, -1, 1.12), (1, 1, 0.62))),
                (0.33, ((0, 0, 0.92), (1, 0, 0.66), (-1, 0, 0.78), (0, 1, 0.70), (-1, 1, 0.48), (0, -1, 0.52), (-1, -1, 0.84))),
                (0.27, ((0, 0, 1.95), (1, 0, 1.45), (-1, 0, 1.10), (0, 1, 1.66), (-1, 1, 1.28), (0, -1, 1.20), (1, -1, 0.70), (-1, -1, 0.80), (1, 1, 0.92))))
    for i, (r, cells) in enumerate(clusters, 1):
        columns = [(x, y, r, -0.30, tall, math.pi / 6 * 0) for (x, y), (*_, tall) in zip(honeycomb([c[:2] for c in cells], r), cells)]
        organ(atlas, f"boulder-basalt-{i}", columns, 0.022, 1.0)
        name = f"boulder-basalt-{i}"
        atlas.after(name, lambda name=name: (atlas.prop(name, name), atlas.far(name, 60)))


GATE = 9.5, 11.0


def arch(atlas):
    """Wide enough to ride through: the opening is 19 m across and 11 m high at the waterline, along y. It leans on the land at +x."""
    rng = np.random.default_rng(12)
    r, columns = 1.15, []
    wide, tall = GATE
    for i in range(-8, 9):
        for j in range(-2, 3):
            x, y = r * 2 * (i + 0.5 * (j % 2)), r * math.sqrt(3) * j
            crest = np.interp(x, [-19, -13, -5, 3, 12, 20], [3.5, 9.5, 14.0, 15.5, 17.5, 21.0]) - 1.1 * abs(j) + rng.uniform(-0.9, 0.9)
            inside = abs(x) / (wide + r)
            foot = -3.0 if inside >= 1 else tall * math.sqrt(1 - inside ** 2) + rng.uniform(-0.2, 0.5)
            if inside < 1 and abs(j) == 2 and i % 2:
                continue
            columns.append((x, y, r, foot, max(crest, foot + 1.6), 0.0))
    organ(atlas, "basalt-arch", columns, 0.10, 0.34, open_foot=False)
    atlas.after("basalt-arch", lambda: atlas.prop("basalt-arch", "basalt-arch"))


def lantern_boat(atlas):
    """Seven metres of wooden boat along x, bow at +x, for three to stand in. The deck is 0.42 above the waterline."""
    length, count = 7.0, 25
    timber = wood("wood:boat", "#a4683a", "#5c3319", "#dca063", axis=0, scale=2.6, depth=0.02)
    dark = wood("wood:boat-trim", "#7b4524", "#43220f", "#b9753f", axis=0, scale=4, depth=0.012)
    t = np.linspace(-1, 1, count)
    half = 1.28 * (1 - np.abs(t) ** 2.6) ** 0.75 + 0.03
    keel = -0.55 + 1.55 * np.abs(t) ** 3.4
    rail = 0.92 + 0.80 * np.abs(t) ** 2.6

    def rows(inner, steps, lift=0.0):
        """Cross-sections from one rail round under the keel to the other."""
        out = []
        for k in range(count):
            a = np.linspace(0, math.pi, steps)
            w, bottom = max(half[k] - inner, 0.012), keel[k] + inner + lift
            y, z = np.cos(a), np.sin(a) ** 0.8
            out.append(np.stack([np.full(steps, t[k] * (length / 2 - inner)), np.sign(y) * np.abs(y) ** 0.7 * w, rail[k] - z * (rail[k] - bottom)], 1))
        return out
    strakes = 5
    fine = rows(0, 61)
    for row in fine:
        row[:, 1] *= 1 + 0.030 * (1 - (np.linspace(0, 2 * strakes, 61) % 1))
    outside, inside = lambda c: c - (0, 0, 0.6), lambda c: (0, 0, 0.9) - c
    for high, low, weight in ((lofted("hull", fine, timber, outside, closed=False), lofted("hull.low", rows(-0.004, 11)[::2], timber, outside, closed=False), 0.8),
                              (lofted("well", rows(0.09, 41), dark, inside, closed=False), lofted("well.low", rows(0.09, 7)[::3], dark, inside, closed=False), 0.45)):
        # The two skins are close together: a longer ray would find the other one.
        low["reach"] = 0.035
        atlas.part("hull", high, low, weight)
    for side in (-1, 1):
        line = np.stack([t * length / 2, side * (half - 0.03), rail + 0.02], 1)
        atlas.part("hull", sweep("rail", curve(line, 80), 0.075, dark, sides=14), sweep("rail.low", line[::2], 0.078, dark, sides=4), 0.6)
    boards = box((0, 0, 0.36), (2.45, 1.02, 0.05), 0.02)
    split = lambda p: boards(p) + 0.03 * np.exp(-(((p[..., 1] / 0.29 + 0.5) % 1 - 0.5) / 0.06) ** 2)
    solid(atlas, "hull", split, ((-2.5, -1.1, 0.28), (2.5, 1.1, 0.44)), 0.02, timber, 12, weight=0.5)
    pole = wood("wood:boat-pole", "#8a5630", "#4d2b14", "#c98f55", scale=5)
    tops = {-1: (-3.05, 0, 3.35), 1: (3.0, 0, 3.75)}
    for end, (x, y, z) in tops.items():
        atlas.part("poles", sweep("pole", [(x, y, 0.6), (x, y, z)], 0.075, pole, sides=16), sweep("pole.low", [(x, y, 0.6), (x, y, z)], 0.08, pole, sides=5), 0.5)
    cord = sag(tops[-1], tops[1], 0.62, 41)
    rope = paint("wood:boat-rope", "#e0b070", rough=0.8)
    atlas.part("poles", sweep("cord", cord, 0.022, rope, sides=8), sweep("cord.low", cord[::5], 0.026, rope, sides=3), 0.3)
    paper = paint("glow:lantern", "#26d9c4", over(lambda n: n.math("LESS_THAN", n.math("ABSOLUTE", n.math("SUBTRACT", n.math("FLOORED_MODULO", n.math("MULTIPLY", n("ShaderNodeSeparateXYZ", {0: n("ShaderNodeTexCoord").outputs["Object"]}).outputs[2], 9.0), 1.0), 0.5)), 0.09), "#0c8f92"), over(facing(0.3, -0.6, amount=0.5), "#c9fff2"), rough=0.4, glow=0.95)
    cap = paint("wood:lantern-cap", "#5a3018", rough=0.6)
    globe = [(0.0, -0.66), (0.10, -0.65), (0.23, -0.54), (0.285, -0.36), (0.23, -0.18), (0.10, -0.07), (0.0, -0.06)]
    atlas.part("lantern", lathe("lantern", curve(np.array([(r, 0, z) for r, z in globe]), 60)[:, [0, 2]].clip([0, -1], [1, 1]), paper, 48), lathe("lantern.low", globe, paper, 12), 0.9)
    atlas.part("lantern", *spun("cap", [(0.0, -0.10), (0.12, -0.09), (0.10, 0.02), (0.0, 0.03)], cap, 7, 0.003), 0.4)

    def together():
        pieces = ["hull", "poles"]
        for f in (0.02, 0.26, 0.5, 0.74, 0.98):
            spot = np.array([np.interp(f, np.linspace(0, 1, 41), cord[:, k]) for k in range(3)])
            pieces.append(("lantern", at(*spot, scale=1.25 if f in (0.02, 0.98) else 1.0)))
        atlas.prop("lantern-boat", *pieces)
        atlas.far("lantern-boat", 260)
    atlas.after("lantern-boat", together)


MAKERS = {"boulders": (boulders, None), "arch": (arch, None), "boat": (lantern_boat, None)}
