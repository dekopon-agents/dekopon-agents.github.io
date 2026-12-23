"""Buoys and everything that marks the course."""
from propkit import *

FLOAT = [(0, -0.42), (0.34, -0.42), (0.60, -0.22), (0.68, 0.06), (0.62, 0.32), (0.44, 0.50)]


def stripes(*spans):
    """1 between each pair of heights."""
    def mask(n):
        z, total = n("ShaderNodeSeparateXYZ", {0: n("ShaderNodeTexCoord").outputs["Object"]}).outputs[2], 0.0
        for low, high in spans:
            total = n.math("ADD", total, n.math("LESS_THAN", n.math("ABSOLUTE", n.math("SUBTRACT", z, (low + high) / 2)), (high - low) / 2))
        return total
    return mask


def buoys(atlas):
    """Tall enough to show over a crest, and told apart by shape: red is one long cone, yellow a lemon on a stick.
    The pennant flies toward the side to pass on."""
    settings = dict(rough=0.30, coat=0.6, bump=pebbles(26, 0.0050, 0.0008))
    white, teal = "#fdf6ec", "#0d5a63"
    red = paint("gloss:buoy-red", "#e93b2b", over(cloud(3.2, 0.45, 0.70, amount=0.30), "#c92a1e"), over(rising(1.2, 3.0, amount=0.55), "#f65a42"), over(rising(0.25, -0.12, amount=0.8), "#a81f18"), over(stripes((0.10, 0.30), (1.02, 1.42), (2.02, 2.36)), white), **settings)
    cone = rounded([*FLOAT, (0.40, 0.62), (0.075, 3.12), (0.125, 3.20), (0.125, 3.30), (0.03, 3.42), (0.026, 4.02), (0, 4.04)], [0, 0.1, 0.15, 0.2, 0.15, 0.08, 0.1, 0.04, 0.03, 0.03, 0.04, 0, 0], 7)
    atlas.part("buoy-red", *spun("buoy-red", cone, red, 24, 0.010), 1.1)
    yellow = paint("gloss:buoy-yellow", "#ffcf00", over(cloud(3.2, 0.45, 0.70, amount=0.30), "#f5b400"), over(rising(2.4, 3.2, amount=0.6), "#ffe03c"), over(rising(0.25, -0.12, amount=0.8), "#e09200"), over(stripes((0.10, 0.30), (2.12, 2.42)), white), over(stripes((0.46, 1.34)), teal), **settings)
    a = np.linspace(-1, 1, 33)
    lemon = [(0.12 + 0.58 * (1 - abs(t) ** 1.7) ** 0.9, 2.27 + 0.88 * t) for t in a]
    stick = [*rounded([*FLOAT, (0.17, 0.62), (0.12, 1.30)], [0, 0.1, 0.15, 0.2, 0.15, 0.08, 0.12, 0], 7), *lemon, (0.09, 3.26), (0.03, 3.42), (0.026, 4.02), (0, 4.04)]
    atlas.part("buoy-yellow", *spun("buoy-yellow", stick, yellow, 24, 0.012), 1.1)
    for name, bright, deep in (("red", "#f0503c", "#c93426"), ("yellow", "#ffc81f", "#e39a00")):
        cloth = banner_cloth(f"pennant-{name}", "#fff6e2", "#ecd9b0")
        tri = lambda rows, cols, s=1.0: np.stack([(u := np.linspace(0, 1, cols)[None] * s * 0.98 + 0 * np.linspace(-1, 1, rows)[:, None]), 0 * u, np.linspace(-1, 1, rows)[:, None] * 0.29 * (1 - u * 0.97)], -1)
        point = tri(9, 15)
        point[..., 0] = 0.52 + point[..., 0] * 0.47
        point[..., 1] = -0.003
        point[..., 2] = np.linspace(-1, 1, 9)[:, None] * 0.29 * (1 - point[..., 0] / 0.98 * 0.97)
        atlas.part(f"pennant-{name}", [sheet("pennant", tri(9, 15), cloth), sheet("pennant-tip", point, banner_cloth(f"pennant-tip-{name}", bright, deep))], sheet("pennant.low", tri(3, 6), cloth), 0.8)


def float_buoys(atlas):
    ripple = lambda p: p + np.stack([0 * p[:, 0], 0.07 * np.sin(p[:, 0] * 6.5) * np.clip(p[:, 0] * 2, 0, 1), 0 * p[:, 0]], 1)
    atlas.prop("buoy-red", "buoy-red", ("pennant-red", then(ripple, at(x=0.02, z=3.72))))
    atlas.prop("buoy-yellow", "buoy-yellow", ("pennant-yellow", mirrored(then(ripple, at(x=0.02, z=3.72)))))


def slab(name, outline, near, deep, mat):
    """A flat shape in x and z, given thickness toward +y."""
    n = len(outline)
    verts = [(x, y, z) for y in (near, near + deep) for x, z in outline]
    return add(name, verts, [tuple(range(n)), tuple(range(2 * n - 1, n - 1, -1)), *[(i, i + n, (i + 1) % n + n, (i + 1) % n) for i in range(n)]], mat, smooth=False)


def strip(name, inner, outer, mat, y=-0.004):
    """A ribbon between two lines of points, laid just in front of a face."""
    n = len(inner)
    return add(name, [(x, y, z) for x, z in [*inner, *outer]], [(i, i + n, i + n + 1, i + 1) for i in range(n - 1)], mat)


def signs(atlas):
    """Arrow boards for the bends, a disc that says turn back, and slim pins for the edge of the course."""
    cream = paint("gloss:board", "#fff3da", over(cloud(3, 0.42, 0.68, amount=0.30), "#f2dcb0"), rough=0.5)
    coral = paint("gloss:board-coral", "#ee4a34", over(cloud(4, 0.44, 0.7, amount=0.3), "#d43724"), rough=0.45)
    teal = paint("gloss:board-teal", "#0d6a72", over(cloud(4, 0.44, 0.7, amount=0.3), "#0a5058"), rough=0.45)
    back = wood("wood:board-back", "#a9693a", "#64391e", "#d9a062", axis=0, scale=4.5, depth=0.012)
    outline = lambda k=0.0: [(-2.30 + 1.45 * k, 0), (-1.45 + 0.4 * k, -0.86 + k), (2.05 - k, -0.86 + k), (1.50 - k * 0.6, 0), (2.05 - k, 0.86 - k), (-1.45 + 0.4 * k, 0.86 - k)]
    high = [slab("board", outline(), 0, 0.05, coral), slab("board-back", outline(), 0.05, 0.05, back), slab("board-face", outline(0.11), -0.004, 0.02, cream)]
    for x in (-1.42, -0.38, 0.66):
        points = [(x + 0.50, -0.56), (x, 0), (x + 0.50, 0.56)]
        high.append(strip("chevron", points, [(px + 0.42, z) for px, z in points], coral if x > -1 else teal, -0.008))
    atlas.part("turn-board", high, slab("turn-board.low", outline(), 0, 0.10, cream), 0.9)

    ring = lambda r, n=48: [(math.cos(t) * r, math.sin(t) * r) for t in np.arange(n) * -2 * math.pi / n]
    disc = [slab("disc", ring(1.0)[::-1], 0, 0.05, coral), slab("disc-back", ring(1.0)[::-1], 0.05, 0.05, back), slab("disc-face", ring(0.86)[::-1], -0.004, 0.02, cream)]
    bend = np.linspace(0, math.pi, 25)
    hook = lambda r: [(r, -0.48), *[(math.cos(t) * r, 0.08 + math.sin(t) * r) for t in bend], (-r, -0.12)]
    disc.append(strip("hook", hook(0.24), hook(0.48), teal, -0.008))
    disc.append(add("head", [(-0.68, -0.008, -0.10), (-0.04, -0.008, -0.10), (-0.36, -0.008, -0.56)], [(0, 2, 1)], teal))
    atlas.part("back-disc", disc, slab("back-disc.low", ring(1.0, 20)[::-1], 0, 0.10, cream), 0.7)

    pin = paint("gloss:pin", "#fdf6ec", over(stripes((-0.4, 0.10), (0.62, 1.00), (1.38, 1.76), (2.14, 2.6)), "#0d6a72"), over(cloud(4, 0.44, 0.7, amount=0.12), "#d8c9a8"), rough=0.32, coat=0.6)
    line = rounded([(0, -0.24), (0.20, -0.24), (0.31, -0.02), (0.27, 0.18), (0.095, 0.30), (0.085, 1.9), (0, 2.55)], [0, 0.08, 0.12, 0.10, 0.08, 0.2, 0], 6)
    atlas.part("edge-pin", *spun("edge-pin", line, pin, 10, 0.010), 0.7)


def float_signs(atlas):
    post = lambda x: ("gate-post", at(x=x, y=0.20, scale=0.70))
    atlas.prop("turn-left", ("turn-board", at(z=2.62)), post(-0.95), post(1.10))
    atlas.prop("turn-right", ("turn-board", mirrored(at(z=2.62))), post(0.95), post(-1.10))
    atlas.prop("turn-back", ("back-disc", at(z=2.62)), post(0))
    atlas.prop("edge-pin", "edge-pin")


def no_wake(atlas):
    """A very serious policy buoy."""
    white = paint("gloss:pillar", "#fdf6ea", over(cloud(4, 0.44, 0.7, amount=0.3), "#eadfcd"), over(rising(0.30, -0.10, amount=0.55), "#c9b9a0"), over(edge(0.488, 0.44, 0.6), "#a99377"), rough=0.32, coat=0.5, bump=grit(60, 0.0018, 2.0))
    amber = paint("gloss:amber", "#ff7d1a", over(cloud(5, 0.44, 0.7, amount=0.35), "#ff9a35"), rough=0.3, coat=0.5)
    ink = paint("gloss:notice", "#27221f", rough=0.4)
    girth = 0.36
    profile = rounded([(0, -0.55), (0.30, -0.55), (girth, -0.45), (girth, 1.62), (0.335, 1.70), (0.20, 1.80), (0.12, 1.83), (0, 1.84)], [0, 0.05, 0.05, 0.06, 0.05, 0.05, 0.03, 0], 7)
    high = [lathe("pillar", profile, white, 160)]
    for z, half in ((1.52, 0.055), (0.42, 0.055)):
        high.append(lathe("band", rounded([(girth - 0.01, z - half), (girth + 0.008, z - half), (girth + 0.008, z + half), (girth - 0.01, z + half)], 0.006), amber, 160))
    for turn in (-90, 90):
        ring = np.linspace(0, 2 * math.pi, 121)[:-1]
        picture = [add("hoop", [(math.cos(a) * r, -0.007, 1.05 + math.sin(a) * r) for r in (0.262, 0.312) for a in ring],
                       [(120 + i, 120 + (i + 1) % 120, (i + 1) % 120, i) for i in range(120)], amber)]
        for text, size, z in (("NO", 0.185, 1.135), ("WAKE", 0.150, 0.985)):
            picture.append(moved(letters(text, size, ink), at(z=z, y=-0.004)))
        picture.append(moved(letters("POLICY ZONE", 0.088, ink), at(z=0.665, y=-0.004)))
        picture.append(moved(letters("LEAST WAKE ONLY", 0.056, ink), at(z=0.565, y=-0.004)))
        high += [moved(item, around(girth, turn)) for item in picture]
    atlas.part("buoy-nowake", high, lathe("pillar.low", thin(profile[2:], 0.008), white, 26), 1.3)
    collar = paint("gloss:collar", "#ff7d1a", over(cloud(4, 0.44, 0.7, amount=0.35), "#ff9a35"), over(rising(0.02, -0.14, amount=0.6), "#b84c0a"), rough=0.3, coat=0.6)
    tyre = [(0.50 + 0.155 * math.cos(a), 0.03 + 0.135 * math.sin(a)) for a in np.linspace(-math.pi, math.pi, 41)]
    atlas.part("buoy-nowake", lathe("collar", tyre, collar, 160), lathe("collar.low", tyre[::5], collar, 24), 0.7)
    steel = paint("metal:steel", "#c9c6bd", over(edge(0.488, 0.44, 0.6), "#6f6a62"), rough=0.32, metal=0.6)
    lamp = paint("glow:lamp", "#ffb02a", over(facing(0.0, 0.9, amount=0.6), "#ffe6a0"), rough=0.12, glow=1.8)
    atlas.part("buoy-nowake", *spun("lamp-seat", rounded([(0.150, 1.80), (0.150, 1.845), (0.120, 1.860), (0.0, 1.861)], 0.012), steel, 14), 0.8)
    atlas.part("buoy-nowake", *spun("lamp", rounded([(0.098, 1.855), (0.098, 1.955), (0.070, 2.015), (0.0, 2.025)], 0.04), lamp, 14), 1.0)
    atlas.after("buoy-nowake", lambda: atlas.prop("buoy-nowake", "buoy-nowake"))


def banner_cloth(name, color, shade, scale=0.0012):
    return paint(f"cloth:{name}", color, over(cloud(3, 0.42, 0.68, amount=0.35), shade), rough=0.7, bump=weave(420, scale))


def flat_field(p):
    """The cloth plane that emblems are laid on before anything is bent."""
    return p[..., 1]


def checks(width, height, z, rows=2, size=0.12):
    """A chequered strip as quads just in front of the cloth."""
    ink = paint("cloth:checks", "#3a2a22", rough=0.7)
    verts, faces = [], []
    for row in range(rows):
        for i in range(int(round(width / size))):
            if (i + row) % 2:
                continue
            x, base = -width / 2 + i * size, z + row * size
            k = len(verts)
            verts += [(x, -0.004, base), (x + size, -0.004, base), (x + size, -0.004, base + size), (x, -0.004, base + size)]
            faces.append((k, k + 1, k + 2, k + 3))
    return add("checks", verts, faces, ink)


GATE, CLOTH = 9.0, (8.1, 1.35)


def start_banner(atlas):
    """A gate over the water: 8 m between floating posts, the cloth hanging 3.6 m up."""
    wide, tall = CLOTH
    cream = banner_cloth("banner", "#fff0d4", "#ecd3a6")
    grid = lambda rows, cols, s=1.0: np.stack(np.meshgrid(np.linspace(-wide / 2, wide / 2, cols) * s, np.linspace(-tall / 2, tall / 2, rows) * s, indexing="xy"), -1)
    cloth = lambda name, rows, cols, s=1.0: sheet(name, np.insert(grid(rows, cols, s), 1, 0.0, axis=2), cream)
    high = [cloth("banner", 20, 90)]
    coral, teal = banner_cloth("banner-coral", "#f0614a", "#d2452f"), paint("cloth:letters", "#0f9a98", over(cloud(3, 0.44, 0.7, amount=0.4), "#22b3ac"), rough=0.6)
    for z in (-tall / 2, tall / 2 - 0.10):
        high.append(add("trim", [(-wide / 2, -0.003, z), (wide / 2, -0.003, z), (wide / 2, -0.003, z + 0.10), (-wide / 2, -0.003, z + 0.10)], [(0, 1, 2, 3)], coral))
    high += [checks(wide, 0.24, -tall / 2 + 0.10, 2, 0.1125), checks(wide, 0.24, tall / 2 - 0.10 - 0.225, 2, 0.1125)]
    for word, x in (("ZEST", -1.72), ("COAST", 1.80)):
        high.append(moved(letters(word, 0.70, teal, 0.003, 0.022), at(x=x, y=-0.006, z=-0.012)))
    field = lambda p: np.abs(p[..., 1]) - 0.001
    for x, size in ((0.0, 0.36), (-3.55, 0.27), (3.55, 0.27)):
        high += slices("round", flat_place((x, 0, 0), size, back=0.4), field, 8, 0.10, 0.10, 14, 1.0, rind=paint("gloss:gate-rind", "#ff9a14", rough=0.35))
    atlas.part("gate-cloth", high, cloth("banner.low", 4, 19, 0.997), 0.62)
    timber = wood("wood:gate", "#a9693a", "#64391e", "#d9a062", scale=4.5, depth=0.016, foot=0.7)
    square = lambda p: box((0, 0, 1.9), (0.150, 0.150, 2.55), 0.035)(p)
    atlas_post = sculpt("gate-post", warp(square, 0.012, 3), ((-0.2, -0.2, -0.68), (0.2, 0.2, 4.5)), 0.014, timber)
    atlas.part("gate-post", atlas_post, reduce(atlas_post, 90), 0.55)
    cap = lathe("gate-cap", rounded([(0.0, 4.40), (0.27, 4.40), (0.285, 4.47), (0.27, 4.53), (0.18, 4.56), (0.20, 4.62), (0.0, 4.86)], 0.02), timber, 4)
    moved(cap, at(rot=(0, 0, 45)))
    atlas.part("gate-post", cap, low_of(cap), 0.6)
    gold = paint("gloss:cord", "#ffc02e", over(edge(0.488, 0.44, 0.9), "#b06c08"), rough=0.35)
    cords = [lathe("cord", [(0.222 + 0.030 * math.cos(a), z + 0.030 * math.sin(a)) for a in np.linspace(-math.pi, math.pi, 17)], gold, 64) for z in (1.02, 1.08, 1.14)]
    atlas.part("gate-post", cords, lathe("cords.low", [(0.205, 0.99), (0.250, 1.01), (0.250, 1.15), (0.205, 1.17)], gold, 10), 0.6)
    raft = paint("gloss:gate-float", "#ee4e38", over(rising(0.10, -0.25, amount=0.6), "#a82a1a"), over(lambda n: n.math("LESS_THAN", n.math("ABSOLUTE", n.math("SUBTRACT", n("ShaderNodeSeparateXYZ", {0: n("ShaderNodeTexCoord").outputs["Object"]}).outputs[2], 0.10)), 0.075), "#fdf3e6"), rough=0.3, coat=0.6)
    float_line = rounded([(0, -0.62), (0.50, -0.62), (0.66, -0.35), (0.68, 0.10), (0.60, 0.33), (0.36, 0.42), (0.0, 0.42)], [0, 0.12, 0.2, 0.2, 0.14, 0.06, 0], 7)
    atlas.part("gate-post", *spun("gate-float", float_line, raft, 18, 0.014), 0.55)
    billow = lambda p: p + np.stack([0 * p[:, 0], -0.16 * np.cos(p[:, 0] / wide * math.pi) * (0.6 - p[:, 2] / tall) + 0.05 * np.sin(p[:, 0] * 2.1 + p[:, 2] * 2), -0.14 * np.cos(p[:, 0] / wide * math.pi)], 1)
    atlas.after("start-banner", lambda: atlas.prop("start-banner", ("gate-cloth", then(billow, at(z=3.72))), ("gate-post", at(x=-GATE / 2 + 0.17)), ("gate-post", at(x=GATE / 2 - 0.17))))


def checkpoint_flags(atlas):
    """A feather flag on a float; coral for the left of a pair, teal for the right."""
    tall, wide = 2.35, 0.80
    edge_of = lambda t: wide * np.clip(np.sin(math.pi * np.clip(t, 0, 1) ** 0.62 * 0.90 + 0.30), 0.02, 1) ** 0.75
    for side, color, shade in (("left", "#f2664c", "#d04630"), ("right", "#16a9a4", "#0c8486")):
        cloth = banner_cloth(f"feather-{side}", color, shade)
        blade = lambda rows, cols, s=1.0: np.stack([edge_of(rows)[:, None] * cols[None] * s, np.zeros((len(rows), len(cols))), (rows[:, None] * tall) + 0 * cols[None]], -1)
        high = [sheet(f"feather-{side}", blade(np.linspace(0, 1, 90), np.linspace(0, 1, 40)), cloth)]
        band = blade(np.linspace(0.0, 0.10, 8), np.linspace(0, 1, 30))
        band[..., 1] = -0.003
        high.append(sheet("feather-band", band, banner_cloth("feather-cream", "#fff0d4", "#ecd3a6")))
        field = lambda p: np.abs(p[..., 1]) - 0.001
        for z, size in ((1.28, 0.27),):
            high += slices("round", flat_place((0.40, 0, z), size, back=0.4), field, 8, 0.10, 0.10, 18, 1.0)
        ink = paint("cloth:feather-mark", "#fff0d4", rough=0.7)
        for z in (0.42, 0.66):
            points = np.array([(0.18, z + 0.12), (0.40, z), (0.62, z + 0.12), (0.62, z + 0.23), (0.40, z + 0.11), (0.18, z + 0.23)])
            high.append(add("chevron", [(x, -0.003, zz) for x, zz in points], [(0, 1, 4, 5), (1, 2, 3, 4)], ink))
        atlas.part(f"feather-{side}", high, sheet("feather.low", blade(np.array([0.002, 0.05, 0.12, 0.22, 0.34, 0.46, 0.58, 0.70, 0.82, 0.92, 0.998]), np.linspace(0, 0.995, 5)), cloth), 0.9)
    ivory = paint("gloss:flagpole", "#fff4e0", over(cloud(4, 0.44, 0.7, amount=0.3), "#e2cda8"), rough=0.35)
    atlas.part("flagpole", *spun("flagpole", rounded([(0.040, 0.3), (0.034, 3.18), (0.055, 3.20), (0.055, 3.27), (0, 3.31)], 0.02), ivory, 8), 0.6)
    raft = paint("gloss:flag-float", "#ffc21c", over(rising(0.10, -0.2, amount=0.6), "#d58a05"), over(lambda n: n.math("LESS_THAN", n.math("ABSOLUTE", n.math("SUBTRACT", n("ShaderNodeSeparateXYZ", {0: n("ShaderNodeTexCoord").outputs["Object"]}).outputs[2], 0.10)), 0.050), "#fdf3e6"), rough=0.26, coat=0.7)
    line = rounded([(0, -0.34), (0.26, -0.34), (0.42, -0.14), (0.42, 0.14), (0.30, 0.30), (0.10, 0.36), (0.0, 0.36)], [0, 0.10, 0.16, 0.16, 0.12, 0.05, 0], 7)
    atlas.part("flagpole", *spun("flag-float", line, raft, 18, 0.010), 0.7)
    wave = lambda p: p + np.stack([0 * p[:, 0], 0.09 * np.sin(p[:, 0] * 6 - p[:, 2] * 1.6) * np.clip(p[:, 0] / 0.5, 0, 1), 0 * p[:, 0]], 1)
    for side in ("left", "right"):
        atlas.after(f"checkpoint-{side}", lambda side=side: atlas.prop(f"checkpoint-{side}", "flagpole", (f"feather-{side}", then(wave, at(x=0.03, z=0.80)))))


MAKERS = {"buoys": (buoys, float_buoys), "nowake": (no_wake, None), "banner": (start_banner, None), "flags": (checkpoint_flags, None), "signs": (signs, float_signs)}
