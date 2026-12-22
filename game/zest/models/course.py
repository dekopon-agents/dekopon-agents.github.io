"""Buoys and everything that marks the course."""
from propkit import *

BALL, RIDE = 0.60, 0.42


def buoy_parts(atlas, name, color, deep, bright, bands):
    """A glossy ball riding 0.42 m above the waterline, with one raised band and a lifting eye."""
    ball = ellipsoid((0, 0, RIDE), (BALL, BALL, BALL * 0.97))

    def body(p):
        z = p[..., 2] - RIDE
        band = 0
        for middle, half in bands:
            band = band + 0.010 * (1 / (1 + np.exp((np.abs(z - middle) - half) / 0.0025))) - 0.007 * np.exp(-((np.abs(z - middle) - half - 0.004) / 0.005) ** 2)
        return ball(p) - band
    top = RIDE + BALL * 0.97
    a = np.arange(30) * 2 * math.pi / 30
    loop = np.stack([np.cos(a) * 0.118, 0 * a, top + 0.122 + np.sin(a) * 0.132], 1)
    eye = tube(np.concatenate([loop, loop[:1]]), 0.057, k=0.004)
    field = union(body, eye, k=0.055)

    settings = dict(rough=lambda n: n.math("ADD", 0.30, n.math("MULTIPLY", cloud(3, 0.4, 0.7)(n), 0.12)), coat=0.5, bump=pebbles(26, 0.0050, 0.0008))
    white = "#fdf6ec"
    in_band = lambda n: n.math("MINIMUM", sum_masks(n, bands), 1.0)

    def sum_masks(n, spans):
        z = n.math("SUBTRACT", n("ShaderNodeSeparateXYZ", {0: n("ShaderNodeTexCoord").outputs["Object"]}).outputs[2], RIDE)
        total = None
        for middle, half in spans:
            inside = n.math("LESS_THAN", n.math("ABSOLUTE", n.math("SUBTRACT", z, middle)), half + 0.0015)
            total = inside if total is None else n.math("ADD", total, inside)
        return total
    paintwork = paint(f"gloss:{name}", color, over(rising(RIDE + 0.05, RIDE + 0.62, amount=0.75), bright), over(rising(0.22, -0.12, amount=0.80), deep), over(cloud(3.2, 0.45, 0.70, amount=0.28), deep), over(in_band, white), **settings)
    # The band stands proud, so rings of points run along both its edges.
    edge = math.degrees(math.asin(bands[0][1] / BALL / 0.97))
    angles = np.concatenate([np.linspace(-90, -edge - 1.0, 9), [-edge + 0.6, 0, edge - 0.6], np.linspace(edge + 1.0, 90, 17)])
    low = lathe(name + ".low", [(math.cos(math.radians(a)) * BALL * (1.018 if abs(a) < edge else 1.003) if abs(a) < 90 else 0, RIDE + math.sin(math.radians(a)) * BALL * 0.973) for a in angles], paintwork, 60)
    ring = sweep("eye.low", loop, 0.058, paintwork, sides=14, closed=True)
    p = points_of(ring)
    meet = np.clip((top + 0.075 - p[:, 2]) / 0.09, 0, 1)
    p[:, :2] *= 1 + 0.28 * meet[:, None] ** 2
    ring.data.vertices.foreach_set("co", p.ravel())
    ball_and_eye = sculpt(name, field, ((-0.64, -0.64, -0.20), (0.64, 0.64, 1.32)), 0.0085, paintwork)
    atlas.part(name, ball_and_eye, join(name + ".low", [low, ring]))


def buoys(atlas):
    buoy_parts(atlas, "buoy-red", "#e93b2b", "#b8241c", "#f65a42", [(0.0, 0.105)])
    buoy_parts(atlas, "buoy-yellow", "#ffcf00", "#f2a900", "#ffe03c", [(0.0, 0.105)])


def float_buoys(atlas):
    for name in ("buoy-red", "buoy-yellow"):
        atlas.prop(name, name)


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


MAKERS = {"buoys": (buoys, float_buoys), "nowake": (no_wake, None), "banner": (start_banner, None), "flags": (checkpoint_flags, None)}
