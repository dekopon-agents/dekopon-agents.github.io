"""Beach furniture and buildings, mostly assembled from a few baked boards."""
from pickups import sand_paint
from propkit import *

BOARD = 2.0


def lumber(atlas):
    """Two-metre boards in three finishes and a square beam, laid along z. Buildings are lists of these."""
    raw = lambda: wood("wood:board", "#c08a55", "#7a4d2b", "#e8bd86", scale=5, depth=0.010)
    finishes = {"wood": raw(), "teal": painted("teal", "#1fa8a2", "#0f7f80", "#59cfc4"), "cream": painted("cream", "#fdeed2", "#d8bd8e", "#fffaf0"), "coral": painted("coral", "#ef6a4f", "#bf4632", "#ff9478")}
    for name, mat in finishes.items():
        shape = warp(box((0, 0, BOARD / 2), (0.100, 0.022, BOARD / 2), 0.012), 0.004, 5, len(name))
        high = sculpt(f"board-{name}", shape, ((-0.12, -0.04, -0.02), (0.12, 0.04, BOARD + 0.02)), 0.010, mat)
        low = add(f"board-{name}.low", [(x, y, z) for z in (0, BOARD) for x, y in ((-0.1, -0.022), (0.1, -0.022), (0.1, 0.022), (-0.1, 0.022))],
                  [(0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7), (4, 5, 6, 7), (3, 2, 1, 0)], mat)
        atlas.part(f"board-{name}", high, low, 0.8)
    for name in ("wood", "cream"):
        shape = warp(box((0, 0, BOARD / 2), (0.050, 0.050, BOARD / 2), 0.014), 0.004, 6, 3)
        high = sculpt(f"beam-{name}", shape, ((-0.07, -0.07, -0.02), (0.07, 0.07, BOARD + 0.02)), 0.008, finishes[name])
        low = lathe(f"beam-{name}.low", [(0, 0), (0.0685, 0), (0.0685, BOARD), (0, BOARD)], finishes[name], 4)
        moved(low, at(rot=(0, 0, 45)))
        atlas.part(f"beam-{name}", high, low, 0.8)


def painted(name, color, deep, bright):
    return paint(f"wood:paint-{name}", color, over(cloud(4, 0.42, 0.68, (1, 1, 0.12), amount=0.5), deep), over(cloud(9, 0.55, 0.70, (1, 1, 0.08), amount=0.45), bright), over(cloud(12, 0.63, 0.70, (1, 1, 0.12), amount=0.7), "#b98a5c"),
                 over(edge(0.515, 0.57, 0.6), bright), over(edge(0.488, 0.44, 0.8), deep), rough=0.55, bump=fibres(2, 9, 0.008))


def stick(a, b, kind="beam-wood", wide=1.0, thick=None, up=(0, 0, 1)):
    """Run a board from a to b; wide and thick scale its section, up is where its flat side faces."""
    a, b = np.asarray(a, dtype=float), np.asarray(b, dtype=float)
    ahead = b - a
    size = np.linalg.norm(ahead)
    ahead /= size
    top = np.asarray(up, dtype=float)
    if abs(top @ ahead) > 0.95:
        top = np.array([0, -1.0, 0])
    top = top - ahead * (top @ ahead)
    top /= np.linalg.norm(top)
    side = np.cross(top, ahead)
    thick = wide if thick is None else thick
    return kind, lambda p: a + p[:, :1] * wide * side + p[:, 1:2] * thick * top + p[:, 2:] * size / BOARD * ahead


def stripes(name, colors, axis, pitch, shade=0.3):
    """Awning cloth."""
    def pick(n):
        value = n("ShaderNodeSeparateXYZ", {0: n("ShaderNodeTexCoord").outputs["Object"]}).outputs[axis]
        return n.math("GREATER_THAN", n.math("FLOORED_MODULO", n.math("DIVIDE", value, pitch), 2.0), 1.0)
    return paint(f"cloth:{name}", colors[0], over(pick, colors[1]), over(cloud(5, 0.42, 0.68, amount=shade), "#d9b98e", "MULTIPLY"), over(tone(0, 0.4, 1.0, 0.5), "#c9a274", "MULTIPLY"), rough=0.72, bump=weave(420, 0.0016))


def beach_chair(atlas):
    """A folding sling chair facing -y."""
    path = curve([(0, 0.62, 1.04), (0, 0.42, 0.62), (0, 0.16, 0.30), (0, -0.16, 0.25), (0, -0.52, 0.42)], 60)
    lie = along(path, (0, -0.4, 1))
    size = lie.length
    cloth = stripes("sling", ("#fff0d6", "#f2694e"), 0, 0.098)
    flat = lambda rows, cols: np.stack([np.broadcast_to(cols[None], (len(rows), len(cols))), np.zeros((len(rows), len(cols))), np.broadcast_to(rows[:, None], (len(rows), len(cols)))], -1)[:, ::-1]
    high = sheet("sling", flat(np.linspace(0, size, 60), np.linspace(-0.27, 0.27, 40)), cloth)
    atlas.part("sling", high, sheet("sling.low", flat(np.linspace(0, size, 9), np.array([-0.27, 0, 0.27])), cloth), 0.8)

    def together():
        pieces = [("sling", lie)]
        for x in (-0.31, 0.31):
            pieces += [stick((x, 0.66, 1.08), (x, -0.42, 0.0), wide=0.55, thick=0.75), stick((x, -0.56, 0.46), (x, 0.52, 0.0), wide=0.55, thick=0.75), stick((x * 1.12, 0.44, 0.62), (x * 1.12, -0.36, 0.56), "board-wood", 0.40, 0.7)]
        pieces += [stick((-0.35, y, z), (0.35, y, z), wide=0.5) for y, z in ((0.65, 1.07), (-0.55, 0.45), (0.50, 0.03), (-0.40, 0.03))]
        atlas.prop("beach-chair", *pieces)
    atlas.after("beach-chair", together)


def towel(atlas):
    """Spread on the sand with a rumple, 1.0 by 1.9 m."""
    cloth = stripes("towel", ("#fff0d6", "#1fb0aa"), 1, 0.158, 0.35)
    ridge = lambda p: 0.030 + 0.022 * noise(np.stack([p[..., 0] * 2.2, p[..., 1] * 2.2, 0 * p[..., 0] + 3], -1).astype(np.float32)) + 0.03 * np.exp(-((p[..., 1] - 0.55 - 0.3 * p[..., 0]) / 0.07) ** 2) + 0.022 * np.exp(-((p[..., 1] + 0.45 + 0.4 * p[..., 0]) / 0.06) ** 2)

    def spread(rows, cols):
        y, x = np.meshgrid(rows, cols, indexing="ij")
        p = np.stack([x + 0.02 * np.sin(y * 5), y + 0.015 * np.sin(x * 7), 0 * x], -1)
        p[..., 2] = ridge(p)
        return p
    high = sheet("towel", spread(np.linspace(-0.95, 0.95, 150), np.linspace(-0.5, 0.5, 90)), cloth)
    field = lambda p: p[..., 2] - ridge(p)
    emblem = slices("round", flat_place((0, 0.0, 0), 0.34, (0, 0, -1), (0, 1, 0), back=0.5), field, 8, 0.10, 0.07, 26, 1.0, rind=paint("cloth:towel-rind", "#ff9a14", rough=0.7), juicy=juice(22, "towel-juice", "cloth", rough=0.7, coat=0.0), white=paint("cloth:towel-pith", "#fff6e2", rough=0.7))
    atlas.part("towel", [high, *emblem], sheet("towel.low", spread(np.linspace(-0.95, 0.95, 15), np.linspace(-0.5, 0.5, 7)), cloth), 0.8)
    atlas.after("towel", lambda: atlas.prop("towel", "towel"))


def surfboards(atlas):
    """Two boards from the garage scene leaning in a rack."""
    looks = (("sun", "#ff9f2e", "#ffd65a", "#e2761a"), ("sea", "#25b3bf", "#e9fbf6", "#128795"))
    for name, color, stripe, deep in looks:
        tall, wide = 2.05, 0.27
        width = lambda t: wide * np.sin(math.pi * np.clip(t, 0, 1) ** 0.86) ** 0.62

        def foil(rows, angles):
            t, a = np.meshgrid(rows, angles, indexing="ij")
            w = width(t)
            return np.stack([np.cos(a) * w, np.sin(a) * 0.034 * np.clip(w / wide * 1.6, 0, 1) + 0.16 * (t - 0.45) ** 2, t * tall], -1)
        across = lambda n: n.math("ABSOLUTE", n("ShaderNodeSeparateXYZ", {0: n("ShaderNodeTexCoord").outputs["Object"]}).outputs[0])
        gloss = paint(f"gloss:board-{name}", color, over(lambda n, s=stripe: n.math("LESS_THAN", across(n), 0.062), stripe), over(lambda n: n.math("LESS_THAN", across(n), 0.008), "#fff4dc"), over(cloud(2, 0.42, 0.68, amount=0.35), deep), rough=0.16, coat=1.0)
        rows = 0.5 - 0.5 * np.cos(np.linspace(0.02, math.pi - 0.02, 110))
        high = sheet(f"surfboard-{name}", foil(rows, np.arange(64) * 2 * math.pi / 64), gloss, True)
        low = sheet("surfboard.low", foil(0.5 - 0.5 * np.cos(np.linspace(0.03, math.pi - 0.03, 12)), np.arange(8) * math.pi / 4), gloss, True)
        for obj in (high, low):
            obj.data.update()
        atlas.part(f"surfboard-{name}", high, low, 0.9)

    def together():
        pieces = [("surfboard-sun", then(at(rot=(-9, 0, 0)), at(-0.40, -0.02, 0.10))), ("surfboard-sea", then(at(rot=(-9, 0, 0), scale=0.92), at(0.40, -0.02, 0.10)))]
        for x in (-0.85, 0.0, 0.85):
            pieces.append(stick((x, 0.36, -0.12), (x, 0.36, 1.35), wide=1.0))
        pieces += [stick((-0.95, 0.24, z), (0.95, 0.24, z), "board-wood", 0.7, 1.0, (0, -1, 0)) for z in (0.62, 1.22)]
        pieces += [stick((-0.95, -0.20, 0.09), (0.95, -0.20, 0.09), wide=1.0), stick((-0.95, 0.22, 0.09), (0.95, 0.22, 0.09), wide=0.8)]
        pieces += [stick((x, -0.30, 0.04), (x, 0.48, 0.04), wide=0.9) for x in (-0.85, 0.85)]
        atlas.prop("surfboard-rack", *pieces)
        atlas.prop("surfboard-sun", ("surfboard-sun", at()))
        atlas.prop("surfboard-sea", ("surfboard-sea", at()))
    atlas.after("surfboards", together)


def sandcastle(atlas):
    """The Sandbox Shoals castle: battlements, a second tower, a flag, a scallop and a starfish. Shell side faces -y."""
    grit_ = lambda field: warp(warp(field, 0.022, 4), 0.010, 14, 5)
    keep = lambda p: (np.hypot(p[..., 0], p[..., 1]) - np.interp(p[..., 2], [0, 0.12, 0.95, 1.12], [1.02, 0.94, 0.63, 0.66])) * 0.9
    base = both(keep, plane((0, 0, 1.0), (0, 0, 1)), k=0.03)
    collar = both(lambda p: np.hypot(p[..., 0], p[..., 1]) - 0.755, lambda p: np.abs(p[..., 2] - 1.03) - 0.10, k=0.05)
    wall = both(lambda p: np.abs(np.hypot(p[..., 0], p[..., 1]) - 0.685) - 0.075, lambda p: np.abs(p[..., 2] - 1.19) - 0.13, k=0.04)
    gaps = lambda p: np.maximum(np.abs((np.arctan2(p[..., 1], p[..., 0]) / (2 * math.pi) * 8 + 0.5) % 1.0 - 0.5) * 0.54 - 0.085, 1.17 - p[..., 2])
    wall = cut(wall, gaps, k=0.04)
    tower = union(both(lambda p: np.hypot(p[..., 0], p[..., 1]) - np.interp(p[..., 2], [1.0, 1.62], [0.34, 0.28]), lambda p: np.abs(p[..., 2] - 1.32) - 0.32, k=0.03), both(lambda p: np.hypot(p[..., 0], p[..., 1]) - 0.345, lambda p: np.abs(p[..., 2] - 1.655) - 0.045, k=0.03), k=0.02)
    roof = lambda p: (np.hypot(p[..., 0], p[..., 1]) - np.interp(p[..., 2], [1.68, 2.10], [0.33, 0.02])) * 0.75
    roof = both(roof, lambda p: np.abs(p[..., 2] - 1.90) - 0.21, k=0.03)
    skirts = [ellipsoid((x, y, 0.0), r) for x, y, r in ((-0.95, -0.45, (0.42, 0.36, 0.26)), (0.95, -0.25, (0.36, 0.34, 0.20)), (0.2, 0.95, (0.5, 0.35, 0.22)), (-0.45, -1.02, (0.28, 0.22, 0.13)), (0.55, -0.98, (0.24, 0.2, 0.11)))]
    windows = []
    for a, z, s, r in ((-128, 0.72, 1.0, 0.80), (-52, 0.72, 1.0, 0.80), (-90, 1.40, 0.65, 0.33), (35, 0.72, 1.0, 0.80), (145, 0.72, 1.0, 0.80)):
        c, sn = math.cos(math.radians(a)), math.sin(math.radians(a))
        windows.append(cone((c * r, sn * r, z + 0.05 * s), (c * (r - 0.28), sn * (r - 0.28), z + 0.05 * s), 0.085 * s, 0.085 * s))
        windows.append(cone((c * r, sn * r, z - 0.05 * s), (c * (r - 0.28), sn * (r - 0.28), z - 0.05 * s), 0.080 * s, 0.080 * s))
    field = grit_(cut(union(union(base, collar, *skirts, k=0.05), wall, tower, roof, k=0.02), *windows, k=0.02))
    sand = sand_paint("castle")
    solid(atlas, "sandcastle", both(field, plane((0, 0, -0.10), (0, 0, -1))), ((-1.4, -1.35, -0.12), (1.4, 1.35, 2.16)), 0.020, sand, 2500, weight=0.75, trim=0.0)
    fan = paint("gloss:scallop", "#e9b8c0", over(tone(0, 0.5, 0.0, 0.7), "#b97f95"), over(tone(0, 0.6, 1.0, 0.5), "#fbe0dc"), over(rising(0.0, 0.42, amount=0.4), "#fbe3da"), rough=0.35, coat=0.4)
    a, t = np.meshgrid(np.linspace(-1.12, 1.12, 160), np.linspace(0, 1, 50))
    rib = np.abs(np.cos(a / 2.24 * math.pi * 9))
    r = 0.44 * t * (1 - 0.10 * (np.abs(a) / 1.12) ** 3) * (0.96 + 0.05 * rib * t)
    dome = 0.13 * np.sin(math.pi * np.clip(t, 0, 1) ** 0.7 * 0.92 + 0.12) + 0.020 * rib * t
    shell_grid = lambda s=1.0: np.stack([np.sin(a) * r * s, -dome, np.cos(a) * r * s], -1)
    high = toned(sheet("scallop", shell_grid(), fan), rib.ravel())
    pick = np.ix_(np.linspace(1, 49, 6).astype(int), np.linspace(0, 159, 10).astype(int))
    low = sheet("scallop.low", shell_grid(0.985)[pick], fan)
    atlas.part("scallop", high, low, 1.0)
    arms = union(*[cone((0, 0, 0.03), (math.cos(t) * 0.24, math.sin(t) * 0.24, 0.018), 0.062, 0.026) for t in np.arange(5) * 2 * math.pi / 5 + 0.3], k=0.05)
    orange = paint("gloss:starfish", "#f0692a", over(cloud(8, 0.42, 0.68, amount=0.45), "#ff9148"), over(facing(0.9, 0.2, amount=0.5), "#b9431a"), over(cloud(75, 0.58, 0.66, amount=0.8), "#ffd3a0"), rough=0.5, bump=grit(60, 0.008, 1.0))
    solid(atlas, "starfish", arms, ((-0.32, -0.32, -0.06), (0.32, 0.32, 0.12)), 0.0075, orange, 180, weight=1.0, trim=0.0)
    yellow = paint("cloth:castle-flag", "#ffc021", over(cloud(6, 0.42, 0.68, amount=0.4), "#e8960e"), rough=0.7)
    rows = lambda t, s: np.array([[(0.40 * u * s, 0.025 * math.sin(u * 6), 0.105 * v * (1 - 0.85 * u)) for u in t] for v in (-1, 0, 1)])
    atlas.part("castle-flag", sheet("castle-flag", rows(np.linspace(0, 1, 24), 1.0), yellow), sheet("castle-flag.low", rows((0, 0.33, 0.66, 1.0), 0.98), yellow), 0.8)
    twig = wood("wood:twig", "#a5713f", "#5f3a1e", "#d3a26a", scale=16, depth=0.004)
    atlas.part("castle-flag", *spun("castle-pole", [(0, -0.42), (0.018, -0.42), (0.015, 0.15), (0, 0.16)], twig, 5), 0.6)

    def together():
        pieces = ["sandcastle", ("scallop", then(at(rot=(-17, 0, 0)), at(0, -0.93, 0.20))), ("castle-flag", at(0.0, 0, 2.42))]
        atlas.prop("sandcastle", *pieces, ("starfish", then(at(rot=(14, 6, 0)), at(0.86, -1.06, 0.03))))
        atlas.prop("starfish", "starfish")
        atlas.prop("scallop", ("scallop", then(at(rot=(68, 0, 0)), at(z=0.02))))
    atlas.after("sandcastle", together)


def driftwood(atlas):
    """A bleached, forked branch, 2.2 m long."""
    grey = wood("wood:drift", "#b9a48c", "#75614f", "#e4d5bd", axis=0, scale=7, depth=0.018, rough=0.85)
    trunk = tube(curve([(-1.10, 0.05, 0.10), (-0.45, -0.05, 0.16), (0.25, 0.06, 0.15), (0.95, -0.02, 0.30), (1.15, -0.03, 0.40)], 18), np.interp(np.linspace(0, 1, 18), [0, 0.2, 0.7, 1], [0.13, 0.15, 0.105, 0.045]), k=0.04)
    arm = tube(curve([(0.05, 0.02, 0.18), (0.30, 0.18, 0.40), (0.62, 0.26, 0.66), (0.72, 0.30, 0.86)], 10), np.linspace(0.085, 0.030, 10), k=0.03)
    twig = tube([(-0.55, -0.05, 0.18), (-0.70, -0.25, 0.36), (-0.92, -0.36, 0.46)], [0.065, 0.045, 0.022], k=0.03)
    stub = cone((0.55, 0.0, 0.20), (0.66, -0.20, 0.26), 0.060, 0.030)
    lines = lambda p: 0.012 * np.abs(noise(p * vec(1.2, 9, 9) + 4))
    field = lambda p: union(trunk, arm, twig, stub, k=0.05)(p) + lines(p) - 0.010 * noise(p * 5)
    solid(atlas, "driftwood", field, ((-1.32, -0.5, -0.1), (1.28, 0.45, 0.98)), 0.013, grey, 560, weight=0.8)
    atlas.after("driftwood", lambda: atlas.prop("driftwood", "driftwood"))


def pier(atlas):
    """Four metres of dock along y, 2.2 m wide. The origin is the waterline, the deck is 0.72 m above it."""
    timber = wood("wood:pile", "#8f6540", "#4d301c", "#c4976a", scale=4, depth=0.02, foot=0.35)
    atlas.part("pile", *spun("pile", rounded([(0.0, -1.4), (0.13, -1.4), (0.125, 1.30), (0.10, 1.36), (0.0, 1.38)], 0.03), timber, 8, 0.01), 0.5)
    rope = paint("wood:pier-rope", "#d9a765", over(cloud(40, 0.45, 0.65, amount=0.5), "#8f5e30"), rough=0.8)
    a = np.linspace(-math.pi, math.pi, 13)
    rings = [lathe("pier-rope", [(0.140 + 0.026 * math.cos(t), z + 0.024 * math.sin(t)) for t in a], rope, 48) for z in (1.00, 1.045, 1.09)]
    atlas.part("pile", rings, lathe("pier-rope.low", [(0.12, 0.97), (0.166, 0.985), (0.166, 1.105), (0.12, 1.12)], rope, 8), 0.7)

    def together():
        rng = np.random.default_rng(2)
        pieces = []
        for i in range(16):
            y = -1.875 + i * 0.25
            pieces.append(stick((-1.10 + rng.uniform(-0.04, 0.03), y, 0.72 + rng.uniform(-0.006, 0.006)), (1.10 + rng.uniform(-0.03, 0.04), y, 0.72 + rng.uniform(-0.006, 0.006)), "board-wood", 1.14, 1.1))
        pieces += [stick((x, -2.0, 0.60), (x, 2.0, 0.60), "beam-wood", 1.3, 2.0) for x in (-0.85, 0.85)]
        pieces += [("pile", at(x, y, 0)) for x in (-1.16, 1.16) for y in (-1.4, 1.4)]
        pieces += [stick((-1.1, y, 0.42), (1.1, y, 0.42), "beam-wood", 1.0, 1.4) for y in (-1.4, 1.4)]
        atlas.prop("pier", *pieces)
    atlas.after("pier", together)


def lifeguard_chair(atlas):
    """A tall white chair with a coral sign and a life ring; it faces -y."""
    cork = paint("gloss:lifering", "#fff4e0", over(lambda n: n.math("GREATER_THAN", n.math("FLOORED_MODULO", n.math("DIVIDE", n.math("ADD", n.math("ARCTAN2", *[n("ShaderNodeSeparateXYZ", {0: n("ShaderNodeTexCoord").outputs["Object"]}).outputs[k] for k in (2, 0)]), math.pi / 8), math.pi / 4), 2.0), 1.0), "#ef5b42"), rough=0.35, coat=0.5)
    turn = lambda obj: moved(obj, at(rot=(90, 0, 0)))
    line = [(0.27 + 0.085 * math.cos(t), 0.070 * math.sin(t)) for t in np.linspace(-math.pi, math.pi, 25)]
    atlas.part("lifering", turn(lathe("lifering", line, cork, 96)), turn(lathe("lifering.low", line[::4], cork, 16)), 0.9)
    ink = paint("wood:sign-ink", "#fff4e0", rough=0.6)
    sign = painted("sign", "#ef6a4f", "#c94c36", "#ff8f72")
    plaque = box((0, 0, 0), (0.62, 0.028, 0.19), 0.02)
    solid(atlas, "guard-sign", plaque, ((-0.68, -0.06, -0.24), (0.68, 0.06, 0.24)), 0.011, sign, 60, moved(letters("LIFEGUARD", 0.205, ink), at(y=-0.030, z=-0.004)), weight=1.2)

    def together():
        pieces = []
        for x in (-1, 1):
            front, back = (x * 0.78, -0.62, -0.2), (x * 0.78, 0.86, -0.2)
            pieces += [stick(front, (x * 0.50, -0.34, 2.05), "beam-cream", 1.2), stick(back, (x * 0.50, 0.36, 2.95), "beam-cream", 1.2)]
            pieces += [stick((x * 0.70, -0.55, 0.45), (x * 0.70, 0.74, 0.45), "beam-cream", 0.9), stick((x * 0.60, -0.44, 1.25), (x * 0.60, 0.60, 1.25), "beam-cream", 0.9), stick((x * 0.735, -0.58, 0.2), (x * 0.60, 0.62, 1.25), "board-cream", 0.45)]
            pieces += [stick((x * 0.52, -0.40, 2.12), (x * 0.52, 0.44, 2.12), "board-cream", 0.8)]
        pieces += [stick((-0.55, y, 1.72), (0.55, y, 1.72), "board-teal", 0.95) for y in (-0.33, -0.13, 0.07, 0.27)]
        pieces += [stick((-0.55, 0.36 + 0.02 * i, 1.95 + 0.21 * i), (0.55, 0.36 + 0.02 * i, 1.95 + 0.21 * i), "board-teal", 0.95, 1.0, (0, -1, 0.1)) for i in range(4)]
        pieces += [stick((-0.60 + 0.02 * i, -0.60 + 0.055 * i, 0.32 + 0.36 * i), (0.60 - 0.02 * i, -0.60 + 0.055 * i, 0.32 + 0.36 * i), "beam-cream", 0.7) for i in range(4)]
        pieces += [("guard-sign", at(0, 0.25, 2.93)), ("lifering", then(at(scale=0.9), at(0.74, 0.06, 1.62), lambda p: p)), stick((-0.62, -0.72, 1.60), (0.62, -0.72, 1.60), "board-cream", 1.2)]
        atlas.prop("lifeguard-chair", *pieces)
    atlas.after("lifeguard-chair", together)


def beach_hut(atlas):
    """A juice bar with a striped awning under a thatched roof; the counter faces -y."""
    straw = paint("cloth:thatch", "#d9aa5c", over(cloud(9, 0.42, 0.66, (1, 1, 0.12), warp=0.4, amount=0.75), "#a87433"), over(cloud(22, 0.52, 0.70, (1, 1, 0.08), amount=0.6), "#f5d890"), over(tone(0, 0.4, 1.0, 0.75), "#6f4720"), over(tone(1, 0.5, 1.0, 0.5), "#f8dc98"), rough=0.9, bump=fibres(2, 22, 0.05, 0.07))
    tiers, half = 5, 1.0

    def thatch(rows, cols, relief):
        """One slope of the roof as a trapezoid, laid flat: x across, z from the eave up to the ridge."""
        t, u = np.meshgrid(rows, cols, indexing="ij")
        f = (t * tiers) % 1.0
        # Frayed ends hang down over the row below, never up, so the eave has no holes.
        ragged = -relief * 0.10 * np.abs(noise(np.stack([u * 16, np.floor(t * tiers) * 3.7, 0 * u], -1).astype(np.float32)))
        lift = 0.13 * (1 - f) ** 1.5 * (relief > 0) + 0.05
        return np.stack([u, -lift - relief * 0.02 * noise(np.stack([u * 60, t * 6, 0 * u], -1).astype(np.float32)), t + ragged * (f < 0.12)], -1), np.exp(-((f - 0.96) / 0.07) ** 2), np.clip((0.18 - f) / 0.18, 0, 1)
    grid, dark, light = thatch(np.linspace(0, 0.999, 180), np.linspace(-half, half, 200), 1.0)
    high = toned(sheet("thatch", grid, straw), dark.ravel(), light.ravel())
    low = sheet("thatch.low", thatch(np.array([0.0, 0.33, 0.66, 0.998]), np.linspace(-half, half, 7), 0.0)[0] - (0, 0.05, 0), straw)
    atlas.part("thatch", high, low, 0.7)
    cloth = stripes("awning", ("#fff0d6", "#ef6349"), 0, 0.25)

    def awning(rows, cols):
        t, u = np.meshgrid(rows, cols, indexing="ij")
        r, hem = np.clip(t, 0, 1), np.clip(t - 1, 0, 1)
        scallop = np.abs(np.sin(u / 0.25 * math.pi)) ** 0.7
        return np.stack([u, -0.75 * r - 0.02 * hem, -0.34 * r - 0.03 * np.sin(math.pi * r) - hem * (0.10 + 0.09 * scallop)], -1)
    high = sheet("awning", awning(np.concatenate([np.linspace(0, 1, 30), np.linspace(1.05, 2, 16)]), np.linspace(-1.5, 1.5, 241)), cloth)
    low = sheet("awning.low", awning(np.array([0, 0.5, 1.0, 1.98]), np.linspace(-1.5, 1.5, 25)), cloth)
    atlas.part("awning", high, low, 0.7)
    panel = painted("hut-sign", "#fff0d6", "#dcbf90", "#fffaf0")
    sign_shape = drawn([(-0.95, -0.20), (-0.98, 0.10), (-0.55, 0.26), (0.0, 0.44), (0.55, 0.26), (0.98, 0.10), (0.95, -0.20), (0.0, -0.24)], 120, 0.2)
    teal = paint("wood:hut-ink", "#138f8e", rough=0.6)
    high = [moved(letters("ZEST BAR", 0.27, teal), at(y=-0.042, z=-0.07))]
    solid(atlas, "hut-sign", plate(sign_shape, 0.040, 0.02), ((-1.08, -0.08, -0.34), (1.08, 0.08, 0.54)), 0.016, panel, 90, *high, weight=0.9)

    def together():
        wide, deep, tall = 1.55, 1.15, 2.25
        pieces = []
        for i in range(8):
            y = -1.05 + i * 0.30
            for x in (-wide, wide):
                pieces.append(stick((x, y, 0.0), (x, y, tall), "board-teal", 1.5, 1.2, (math.copysign(1, x), 0, 0)))
        for i in range(10):
            pieces.append(stick((-1.40 + i * 0.311, deep, 0), (-1.40 + i * 0.311, deep, tall), "board-teal", 1.55, 1.2, (0, 1, 0)))
            pieces.append(stick((-1.40 + i * 0.311, -deep, 0), (-1.40 + i * 0.311, -deep, 0.95), "board-cream", 1.55, 1.2, (0, -1, 0)))
        pieces += [stick((-1.72, y, 1.00), (1.72, y, 1.00), "board-wood", 1.3, 1.5) for y in (-1.38, -1.13, -0.88)]
        pieces += [stick((x, y, -0.2), (x, y, tall + 0.1), "beam-wood", 1.5) for x in (-wide, wide) for y in (-deep, deep)]
        pieces += [stick((-1.75, y, tall + 0.05), (1.75, y, tall + 0.05), "beam-wood", 1.4) for y in (-deep, deep)]
        pieces += [stick((x, -1.6, tall + 0.02), (x, 1.6, tall + 0.02), "beam-wood", 1.2) for x in (-wide, wide)]
        pieces += [stick((-1.4, 0.95, z), (1.4, 0.95, z), "board-wood", 1.3) for z in (1.15, 1.60)]
        # Four slopes meet over the middle; each is the flat thatch squeezed toward the ridge.
        rise, eave = 1.45, tall - 0.12
        for turn, reach, ridge, span in ((0, 1.95, 0.0, 2.35), (180, 1.95, 0.0, 2.35), (90, 2.35, 0.55, 1.95), (270, 2.35, 0.55, 1.95)):
            def slope(p, reach=reach, ridge=ridge, span=span):
                t = p[:, 2]
                narrow = span * (1 - t) + (0.55 if span > 2 else 0.0) * t
                out = reach * (1 - t) + ridge * t
                n = np.array([0, -math.sin(math.atan2(rise, reach - ridge)), math.cos(math.atan2(rise, reach - ridge))])
                puff = -p[:, 1:2]
                return np.stack([p[:, 0] * narrow, -out, eave + rise * t], 1) + puff * n
            pieces.append(("thatch", then(slope, at(rot=(0, 0, turn)))))
        pieces.append(stick((-0.66, 0, eave + rise + 0.03), (0.66, 0, eave + rise + 0.03), "beam-wood", 2.2))
        pieces += [("awning", at(0, -deep - 0.10, 2.12)), ("hut-sign", then(at(rot=(8, 0, 0)), at(0, -1.98, 2.62)))]
        atlas.prop("beach-hut", *pieces)
    atlas.after("beach-hut", together)


MAKERS = {"chair": (beach_chair, None), "towel": (towel, None), "surfboards": (surfboards, None), "sandcastle": (sandcastle, None), "driftwood": (driftwood, None), "pier": (pier, None),
          "lifeguard": (lifeguard_chair, None), "hut": (beach_hut, None)}
ALWAYS = [lumber]
