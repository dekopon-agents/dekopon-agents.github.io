"""Things to collect, dodge and win, from the props sheet."""
from propkit import *

GOLD = lambda: paint("metal:gold", "#ffc531", over(cloud(5, 0.42, 0.68, amount=0.35), "#ffde6e"), over(edge(0.488, 0.44, 0.85), "#a85f08"), over(facing(-0.05, -0.9, amount=0.50), "#c97a10"), over(edge(0.515, 0.57, 0.55), "#fff0a8"), rough=0.26, metal=0.35, coat=0.6)


def peel_skin(name="rind", color="#ff9a14", size=0.5, relief=1.0):
    cells = lambda n: n("ShaderNodeTexVoronoi", {"Vector": coords(n), "Scale": 13.0 / size, "Smoothness": 0.6}, feature="SMOOTH_F1").outputs["Distance"]
    return paint(f"peel:{name}", color, over(lambda n: remap(n, cells(n), 0.25, 0.62), "#e8720a"), over(cloud(2.5 / size, 0.42, 0.68, amount=0.45), "#ffb52e"), over(facing(-0.1, -0.95, amount=0.40), "#e06a08"),
                 rough=0.32, coat=0.4, bump=pebbles(14 / size, 0.030 * size * relief, 0.0025 * size * relief))


def zest_segment(atlas):
    tilt = 24
    face = lambda inset: both(lambda p: np.hypot(p[..., 0], p[..., 1]) - (1 - inset), lambda p: (0.93 + inset) - np.hypot(p[..., 0], p[..., 1] - 1.0), k=0.16)
    body = both(lambda p: face(0.0)(np.stack([p[..., 0], p[..., 2]], -1) / 0.5) * 0.5, lambda p: np.abs(p[..., 1]) - 0.085 - 0.20 * (p[..., 0] ** 2 + p[..., 2] ** 2), k=0.11)
    core = np.array([0, 0.10])
    cells = []
    for i in range(6):
        a0, a1 = (math.radians(153 + i * 39.0 + d) for d in (0, 39.0))
        left = lambda p, a=a0: (p[..., 0] - core[0]) * math.sin(a) - (p[..., 1] - core[1]) * math.cos(a) + 0.030
        right = lambda p, a=a1: -(p[..., 0] - core[0]) * math.sin(a) + (p[..., 1] - core[1]) * math.cos(a) + 0.030
        cells.append(contour(both(face(0.155), left, right, k=0.09), 64))
    high = []
    white, wet, glow = pith(), juice(24), paint("gloss:glint", "#fff3cf", rough=0.1)
    for toward in ((0, 1, 0), (0, -1, 0)):
        place = flat_place((0, 0, 0), 0.5, toward)
        high.append(lay("pith", contour(face(0.065), 160), place, body, white, 0.004, 0.002))
        for cell in cells:
            turned_cell = cell if toward[1] > 0 else (cell * (-1, 1))[::-1]
            high.append(lay("wedge", turned_cell, place, body, wet, 0.005, 0.009, 6))
            tip = turned_cell.mean(0) * 0.92 + np.array([0.03, 0.10])
            glint = tip + curve([(0.020, 0.085), (0.036, 0.0), (0.014, -0.075), (-0.012, 0.0)], 24, closed=True)[::-1]
            high.append(lay("glint", glint, place, body, glow, 0.0145, 0.0015, 2))
    solid(atlas, "segment", body, ((-0.56, -0.25, -0.56), (0.56, 0.25, 0.36)), 0.008, peel_skin(), 900, *high, weight=1.2)
    stem = tube([(0.27, 0, 0.10), (0.265, 0, 0.20), (0.245, 0, 0.275)], [0.026, 0.024, 0.034], k=0.01)
    solid(atlas, "segment", stem, ((0.18, -0.06, 0.05), (0.34, 0.06, 0.33)), 0.004, paint("leaf:stem", "#77a324", over(cloud(18, 0.45, 0.65, amount=0.5), "#4f7d1a"), rough=0.5), 90)
    atlas.after("zest-segment", lambda: atlas.prop("zest-segment", ("segment", at(z=0.50, rot=(0, -tilt, 0))), ("leaf", then(arch(0.5, 0, 48, -28, 0.92, -28, 0, (0.255, 0, 0.25)), at(z=0.50, rot=(0, -tilt, 0))))))


def golden_dekopon(atlas):
    body = ellipsoid((0, 0, 0.395), (0.49, 0.48, 0.40))
    neck = ellipsoid((0, 0, 0.70), (0.23, 0.23, 0.17))
    knobs = [ellipsoid((math.cos(a) * 0.150, math.sin(a) * 0.150, 0.825 + 0.012 * math.sin(3 * a)), (0.102, 0.098, 0.105)) for a in np.arange(7) * 2 * math.pi / 7 + 0.2]
    field = warp(union(union(body, neck, k=0.14), *knobs, k=0.02), 0.012, 9)
    solid(atlas, "golden", field, ((-0.54, -0.54, -0.03), (0.54, 0.54, 0.98)), 0.0085, peel_skin("golden", "#ffa41c", 0.62), 1300, weight=1.1)
    gold = GOLD()
    spikes = 5
    a, h = np.meshgrid(np.linspace(0, 2 * math.pi, 241)[:-1], np.linspace(0, 1, 30))
    wave = 0.5 + 0.5 * np.cos(a * spikes)
    top = 0.075 + 0.155 * np.where(wave > 0, wave, 0) ** 1.25

    def wall(a, h, top, offset):
        r = 0.185 + 0.055 * h * top / 0.23 + offset
        return np.stack([np.cos(a) * r, np.sin(a) * r, h * top], -1)
    outer, inner = sheet("crown", wall(a, h, top, 0.016), gold, True), sheet("crown-in", wall(a, h, top, -0.010)[:, ::-1], gold, True)
    band = sweep("band", [(math.cos(t) * 0.196, math.sin(t) * 0.196, 0.012) for t in np.linspace(0, 2 * math.pi, 97)[:-1]], 0.022, gold, sides=12, closed=True)
    lip = sweep("lip", wall(a, h, top, 0.003)[-1], 0.0135, gold, sides=10, closed=True)
    gem = paint("metal:gem", "#19b7c4", over(facing(0.0, 0.8, amount=0.6), "#7ff0ee"), over(facing(0.0, -0.8, amount=0.6), "#0b7f95"), rough=0.08, metal=0.35)
    gems = []
    for i in range(spikes):
        t = i * 2 * math.pi / spikes
        stone = lathe("gem", [(0, -0.040), (0.030, 0), (0, 0.040)], gem, 4, 0.7)
        stone.data.shade_flat()
        out = at(0.232, 0, 0.098, rot=(0, 12, 0))(points_of(stone) * (0.65, 1, 1)) @ rotation(z=math.degrees(t)).T
        stone.data.vertices.foreach_set("co", out.astype(np.float32).ravel())
        gems.append(stone)
    a, h = np.meshgrid(np.arange(20) * 2 * math.pi / 20, np.array([-0.06, 0.05, 1.0]))
    top_low = 0.080 + 0.158 * (0.5 + 0.5 * np.cos(a * spikes)) ** 1.25
    low = sheet("crown.low", wall(a, h, top_low, 0.018), gold, True)
    low_in = sheet("crown-in.low", wall(a, h, top_low, -0.012)[:, ::-1], gold, True)
    atlas.part("crown", [outer, band, lip, *gems], low, 1.5)
    atlas.part("crown", [inner], low_in, 0.8)
    ball = lathe("crown-ball", [(math.sin(t) * 0.040, -math.cos(t) * 0.040) for t in np.linspace(0, math.pi, 20)], gold, 32)
    atlas.part("crown-ball", ball, lathe("crown-ball.low", [(math.sin(t) * 0.041, -math.cos(t) * 0.041) for t in np.linspace(0, math.pi, 5)], gold, 7), 1.0)
    seat = at(-0.02, 0, 0.855, rot=(6, -10, 0))
    balls = [("crown-ball", then(at(0.246 * math.cos(t), 0.246 * math.sin(t), 0.258), seat)) for t in np.arange(spikes) * 2 * math.pi / spikes]
    atlas.after("golden-dekopon", lambda: atlas.prop("golden-dekopon", "golden", ("crown", seat), *balls, ("leaf", arch(0.5, -12, 38, -62, 1.05, -22, 0, (0.13, -0.02, 0.84)))))


def leaf_shield(atlas):
    half = [(0.0, 0.56), (0.13, 0.485), (0.27, 0.435), (0.445, 0.415), (0.475, 0.36), (0.465, 0.12), (0.41, -0.12), (0.28, -0.35), (0.11, -0.52), (0.0, -0.585)]
    outline = drawn([(x, z) for x, z in half] + [(-x, z) for x, z in half[-2:0:-1]])
    rim2d = both(outline, lambda p: -(outline(p) + 0.085), k=0.02)
    groove = lambda p: 0.010 * np.exp(-((outline(p) + 0.034) / 0.006) ** 2)
    rim = plate(lambda p: rim2d(p) + 0 * p[..., 0], 0.105, 0.045)
    rim_cut = lambda p: rim(p) + groove(np.stack([p[..., 0], p[..., 2]], -1))
    ivory = paint("gloss:ivory", "#fbeac6", over(cloud(6, 0.42, 0.68, amount=0.45), "#ecd0a0"), over(edge(0.488, 0.44, 0.7), "#b98c58"), over(edge(0.515, 0.57, 0.5), "#fffaf0"), rough=0.35, coat=0.4)
    solid(atlas, "shield", rim_cut, ((-0.52, -0.13, -0.63), (0.52, 0.13, 0.60)), 0.0075, ivory, 900, weight=1.0)
    panel = both(lambda p: outline(np.stack([p[..., 0], p[..., 2]], -1)) + 0.070, lambda p: np.abs(p[..., 1]) - 0.062 + 0.10 * (p[..., 0] ** 2 + p[..., 2] ** 2), k=0.02)
    enamel = paint("gloss:enamel", "#14ab93", over(cloud(3, 0.40, 0.66, amount=0.5), "#2cc9ac"), over(rising(-0.1, -0.55, amount=0.55), "#0b8478"), over(rising(0.1, 0.45, amount=0.35), "#56dcc0"), rough=0.16, coat=1.0)
    stalk = paint("leaf:stalk", "#8cc63a", rough=0.4)
    stalks = []
    for sign in (1, -1):
        for path in ([(0, -0.36), (0.005, -0.18), (0.03, -0.02)], [(0.0, -0.22), (-0.06, -0.13), (-0.13, -0.07)], [(0.0, -0.25), (0.05, -0.20), (0.10, -0.165)]):
            stalks.append(sweep("stalk", curve([(x * sign, -sign * 0.066, z) for x, z in path], 20), np.linspace(0.020, 0.013, 20), stalk, sides=10))
    solid(atlas, "shield", panel, ((-0.50, -0.09, -0.60), (0.50, 0.09, 0.56)), 0.0075, enamel, 260, *stalks, weight=1.0)

    def sprig(sign):
        lies = lambda x, z, angle, scale: then(lambda p: p * (scale * 1.15, scale, scale), at(rot=(0, angle, 0)), lambda p: p * (1, -1, 1) if sign > 0 else p, at(x, -sign * 0.078, z))
        moves = [lies(0.030 * sign, -0.05, 14 * sign, 0.84), lies(-0.12 * sign, -0.08, -52 * sign, 0.58), lies(0.09 * sign, -0.17, 58 * sign, 0.56)]
        for move in moves:
            move.flips = sign > 0
        return [("leaf", move) for move in moves]
    atlas.after("leaf-shield", lambda: atlas.prop("leaf-shield", ("shield", at(z=0.585)), *[(key, lifted(move, 0.585)) for sign in (1, -1) for key, move in sprig(sign)]))


def lifted(move, z):
    result = then(move, at(z=z))
    result.flips = getattr(move, "flips", False)
    return result


def swim_ring(atlas):
    """The duck sits in it: teal and cream panels, a slice of citrus on every cream one."""
    major, minor, count = 0.385, 0.135, 10
    field = lambda p: np.hypot((np.hypot(p[..., 0], p[..., 1]) - major) * 0.96, p[..., 2]) - minor
    creased = lambda p: field(p) + 0.006 * np.exp(-((((np.arctan2(p[..., 1], p[..., 0]) / (2 * math.pi) * count + 0.5) % 1.0) - 0.5) / 0.022) ** 2)

    def panel(n):
        axes = n("ShaderNodeSeparateXYZ", {0: n("ShaderNodeTexCoord").outputs["Object"]})
        turn = n.math("DIVIDE", n.math("ARCTAN2", axes.outputs[1], axes.outputs[0]), 2 * math.pi / count)
        return n.math("GREATER_THAN", n.math("FLOORED_MODULO", turn, 2.0), 1.0)
    vinyl = paint("gloss:vinyl", "#fff0cf", over(panel, "#17a79b"), over(cloud(5, 0.44, 0.7, amount=0.18), "#d8cfa8"), rough=0.22, coat=0.8)
    emblems = []
    for i in range(0, count, 2):
        a = (i + 0.5) * 2 * math.pi / count
        out = np.array([math.cos(a), math.sin(a), 0.42])
        emblems += slices("fan", flat_place(np.array([math.cos(a) * major, math.sin(a) * major, 0.0]) + out * 0.10 + np.array([0, 0, -0.034]), (0.088, 0.115), -out, back=0.3), field, 4, 0.10, 0.10, 60, 1.2, rind=peel_skin("ring-rind", "#f5930f", 0.3))
    solid(atlas, "ring", creased, ((-0.56, -0.56, -0.15), (0.56, 0.56, 0.15)), 0.0075, vinyl, 900, *emblems, weight=1.0)


def rubber_duck(atlas):
    swim_ring(atlas)
    body = union(ellipsoid((0, 0.05, 0.17), (0.255, 0.315, 0.205)), cone((0, 0.22, 0.22), (0, 0.385, 0.40), 0.145, 0.050), k=0.10)
    head = ellipsoid((0, -0.115, 0.545), (0.200, 0.195, 0.190))
    neck = cone((0, -0.09, 0.30), (0, -0.11, 0.45), 0.150, 0.140)
    wing = mirror(union(ellipsoid((0.225, 0.10, 0.235), (0.060, 0.165, 0.105)), cone((0.235, 0.20, 0.27), (0.245, 0.30, 0.335), 0.062, 0.026), k=0.05))
    field = union(union(body, neck, head, k=0.07), wing, k=0.018)
    yellow = paint("gloss:duck", "#ffd21c", over(cloud(3, 0.42, 0.68, amount=0.35), "#ffe04a"), over(edge(0.492, 0.45, 0.7), "#d99206"), over(facing(-0.1, -0.9, amount=0.45), "#eda80e"), over(rising(0.15, 0.0, amount=0.35), "#eda80e"), rough=0.20, coat=0.8, bump=grit(70, 0.0014, 2.0))
    ink = paint("gloss:ink", "#2c1a10", rough=0.25)
    lids = []
    for sign in (1, -1):
        ring = [(sign * 0.105 + 0.034 * math.cos(t), 0.590 + 0.034 * math.sin(t)) for t in np.linspace(0.15, math.pi - 0.15, 22)]
        hits, normals = surface(field, np.array([(x, -0.6, z) for x, z in ring]), (0, 1, 0))
        lids.append(sweep("lid", hits + normals * 0.002, 0.0085 * np.sin(np.linspace(0.35, math.pi - 0.35, 22)) ** 0.5, ink, sides=8))
    solid(atlas, "duck", field, ((-0.32, -0.36, -0.03), (0.32, 0.46, 0.76)), 0.0075, yellow, 1500, *lids, weight=1.2, trim=0.03)
    orange = paint("gloss:bill", "#ff7d14", over(cloud(6, 0.42, 0.68, amount=0.4), "#ff9a2c"), over(edge(0.492, 0.45, 0.8), "#c24a06"), over(edge(0.515, 0.57, 0.5), "#ffb35a"), rough=0.24, coat=0.7)
    flare = lambda p: 0.050 * np.clip(np.abs(p[..., 0]) / 0.12, 0, 1) ** 2
    upper = lambda p: ellipsoid((0, -0.300, 0.555), (0.135, 0.125, 0.034))(np.stack([p[..., 0], p[..., 1], p[..., 2] - flare(p) + 0.18 * (p[..., 1] + 0.30)], -1))
    under = lambda p: ellipsoid((0, -0.275, 0.470), (0.098, 0.105, 0.030))(np.stack([p[..., 0], p[..., 1], p[..., 2] - flare(p) * 1.2 - 0.35 * (p[..., 1] + 0.27)], -1))
    solid(atlas, "duck", union(upper, under, k=0.012), ((-0.16, -0.45, 0.39), (0.16, -0.14, 0.68)), 0.0045, orange, 420, weight=1.2)
    mouth = paint("gloss:mouth", "#a92a1c", over(rising(0.52, 0.47, amount=0.8), "#e8604c"), rough=0.3)
    solid(atlas, "duck", ellipsoid((0, -0.255, 0.515), (0.098, 0.080, 0.040)), ((-0.12, -0.36, 0.45), (0.12, -0.16, 0.58)), 0.005, mouth, 90, weight=0.7)
    atlas.after("rubber-duck", lambda: atlas.prop("rubber-duck", "duck", ("ring", at(z=0.045))))


def bucket_parts(atlas, key, color, deep, bright, handle):
    pail = paint(f"gloss:{key}", color, over(cloud(4, 0.42, 0.68, amount=0.35), bright), over(rising(0.25, 0.0, amount=0.5), deep), over(edge(0.488, 0.44, 0.7), deep), over(edge(0.515, 0.57, 0.5), bright), rough=0.34, coat=0.4, bump=grit(80, 0.0014, 2.0))
    profile = rounded([(0, 0), (0.262, 0), (0.335, 0.52), (0.378, 0.522), (0.392, 0.660), (0.350, 0.668), (0.338, 0.60), (0.325, 0.55)], [0, 0.03, 0.012, 0.014, 0.022, 0.022, 0.01, 0], 5)
    atlas.part(key, lathe(key, profile, pail, 120), lathe(key + ".low", thin(profile, 0.007), pail, 22), 0.9)
    grip = paint(f"gloss:{key}-handle", handle[0], over(cloud(6, 0.42, 0.68, amount=0.35), handle[1]), over(edge(0.488, 0.44, 0.7), handle[2]), rough=0.28, coat=0.6)
    t = np.linspace(0, 1, 60)
    a = np.radians(-38)
    hoop = np.stack([np.cos(t * math.pi) * 0.402, -np.sin(t * math.pi) * 0.402 * math.cos(a) , 0.585 + np.sin(t * math.pi) * 0.402 * math.sin(a)], 1)
    high = sweep("hoop", hoop, 0.033, grip, sides=20, flat=0.55)
    rivets = [lathe("rivet", [(0.052, 0), (0.050, 0.020), (0.030, 0.030), (0.0, 0.032)], grip, 28) for _ in range(2)]
    for sign, rivet in zip((1, -1), rivets):
        rivet.data.vertices.foreach_set("co", at(sign * 0.386, 0, 0.585, rot=(0, sign * 90, 0))(points_of(rivet)).astype(np.float32).ravel())
    low = sweep("hoop.low", hoop[::5], 0.035, grip, sides=6, flat=0.6)
    low_rivets = [low_of(r) for r in rivets]
    atlas.part(key, [high], low, 0.9)
    for rivet, light in zip(rivets, low_rivets):
        atlas.part(key, rivet, reduce(light, 30), 0.7)
        light.hide_render = True


def sand_paint(name="sand"):
    return paint(f"sand:{name}", "#e9c78d", over(cloud(5, 0.42, 0.66, amount=0.55), "#f6dcaa"), over(cloud(70, 0.56, 0.66, amount=0.6), "#b88a54"), over(cloud(110, 0.58, 0.68, amount=0.6), "#fff0cc"), over(edge(0.488, 0.44, 0.7), "#a87a48"), rough=0.92, bump=grit(75, 0.010, 4.0))


def bucket_spade(atlas):
    coral = ("#ee4b38", "#ff6a50", "#a82418")
    bucket_parts(atlas, "bucket-yellow", "#ffc41e", "#e2930a", "#ffd954", coral)
    bucket_parts(atlas, "bucket-red", "#e8402f", "#b02318", "#ff6048", ("#ffc41e", "#ffd954", "#c97f08"))
    mound = warp(warp(union(ellipsoid((0, 0, 0.53), (0.342, 0.342, 0.10)), ellipsoid((-0.03, 0.03, 0.58), (0.20, 0.19, 0.135)), k=0.08), 0.030, 9), 0.016, 24, 5)
    solid(atlas, "sand-heap", both(mound, cylinder((0, 0, 0.6), 0.336, 0.4), k=0.01), ((-0.35, -0.35, 0.50), (0.35, 0.35, 0.76)), 0.0075, sand_paint(), 260, weight=0.9, trim=0.56)
    red = paint("gloss:spade", coral[0], over(cloud(6, 0.42, 0.68, amount=0.35), coral[1]), over(edge(0.488, 0.44, 0.75), coral[2]), over(edge(0.515, 0.57, 0.45), "#ff8f78"), rough=0.28, coat=0.6)
    blade2d = drawn([(-0.150, 0.0), (-0.158, 0.16), (-0.135, 0.27), (-0.07, 0.305), (0.07, 0.305), (0.135, 0.27), (0.158, 0.16), (0.150, 0.0), (0.06, -0.012), (-0.06, -0.012)], 160, 0.2)
    dish = lambda p: 1.6 * p[..., 0] ** 2 + 0.10 * np.clip(p[..., 2] - 0.18, 0, 1)
    scoop = lambda p: np.maximum(blade2d(np.stack([p[..., 0], p[..., 2]], -1)), np.abs(p[..., 1] + dish(p) - 0.02) - 0.011) - 0.006
    wall = lambda p: both(lambda q: np.abs(blade2d(np.stack([q[..., 0], q[..., 2]], -1)) + 0.010) - 0.010, box((0, -0.035, 0.18), (0.2, 0.040, 0.16)), k=0.012)(p)
    shaft = union(cone((0, 0.010, 0.27), (0, 0.010, 0.52), 0.032, 0.024), k=0)
    ring = torus((0, 0.010, 0.605), 0.068, 0.026, rot=(90, 0, 0))
    solid(atlas, "spade", union(union(scoop, wall, k=0.012), union(shaft, ring, k=0.03), k=0.03), ((-0.19, -0.11, -0.03), (0.19, 0.06, 0.71)), 0.0048, red, 750, weight=1.1)
    lean = at(0.40, -0.40, 0.02, rot=(-26, 24, 20))
    atlas.after("bucket-spade", lambda: (atlas.prop("bucket-spade", "bucket-yellow", "sand-heap", ("spade", lean)), atlas.prop("bucket-yellow", "bucket-yellow", "sand-heap"),
                                        atlas.prop("bucket-red", "bucket-red", "sand-heap"), atlas.prop("spade", ("spade", at(z=0.05, rot=(-82, 0, 0))))))


def token_mustache(atlas):
    path = curve([(0.012, 0, 0.02), (0.13, -0.012, 0.075), (0.27, -0.005, 0.02), (0.395, 0, -0.045), (0.505, 0, 0.005), (0.520, 0, 0.115), (0.448, 0, 0.158), (0.405, 0, 0.105), (0.440, 0, 0.070)], 150)
    t = np.linspace(0, 1, 150)
    girth = np.interp(t, [0, 0.10, 0.24, 0.42, 0.58, 0.72, 0.86, 1.0], [0.085, 0.135, 0.145, 0.115, 0.066, 0.042, 0.030, 0.014])
    ahead = np.gradient(path, axis=0)
    ahead /= np.linalg.norm(ahead, axis=1, keepdims=True)
    side = np.cross(ahead, (0, 1, 0))

    def coat(rows, angles, relief):
        out = []
        for i in rows:
            a = angles + 0.9 * t[i]
            strand = np.abs(np.sin(a * 6 + 0.5 * np.sin(a * 2 + 9 * t[i]))) ** 0.55
            r = girth[i] * (1 + relief * (0.085 * (strand - 1) + 0.022 * np.sin(a * 23)))
            out.append(path[i] + side[i] * (np.cos(angles) * r)[:, None] + np.array([0, -1, 0]) * (np.sin(angles) * r * 0.78)[:, None])
        return np.array(out)
    angles = np.arange(200) * 2 * math.pi / 200
    hair = paint("gloss:hair", "#9a5a2e", over(tone(0, 0.55, 0.05, 0.85), "#5a2c12"), over(tone(0, 0.7, 1.0, 0.45), "#c98650"), over(facing(0.2, 1.0, amount=0.40), "#d79a62"), over(facing(-0.2, -1.0, amount=0.45), "#5f3015"), rough=0.36, coat=0.35)
    high = sheet("tache", coat(range(150), angles, 1.0), hair, True)
    rows = np.arange(150)
    strands = np.concatenate([np.abs(np.sin((angles + 0.9 * t[i]) * 6 + 0.5 * np.sin((angles + 0.9 * t[i]) * 2 + 9 * t[i]))) ** 0.55 for i in rows])
    toned(high, strands)
    low = sheet("tache.low", coat([0, 3, 9, 17, 26, 36, 47, 58, 68, 77, 86, 94, 101, 108, 115, 122, 129, 136, 143, 149], np.arange(14) * 2 * math.pi / 14, 0.0), hair, True)
    for obj in (high, low):
        normals_out(obj)
    atlas.part("tache", high, low, 1.2)
    atlas.after("token-mustache", lambda: atlas.prop("token-mustache", ("tache", at(z=0.17)), ("tache", mirrored(at(z=0.17)))))


def normals_out(obj):
    import bmesh
    mesh = bmesh.new()
    mesh.from_mesh(obj.data)
    bmesh.ops.recalc_face_normals(mesh, faces=mesh.faces)
    mesh.to_mesh(obj.data)
    mesh.free()


def sunset(size=512):
    """Dusk over the bay with two leaning palms, painted for the lenses."""
    y, x = np.mgrid[0:size, 0:size] / (size - 1)
    mix = lambda a, b, t: a + (b - a) * np.clip(t, 0, 1)[..., None]
    c = lambda h: np.array(srgb(h))
    noise2 = lambda sx, sy, s: noise(np.stack([x * sx, y * sy, np.full_like(x, s)], -1).astype(np.float32))
    horizon = 0.40
    sky = mix(np.broadcast_to(c("#ff9d2e"), (size, size, 3)), c("#e2683a"), (y - horizon) / 0.14)
    sky = mix(sky, c("#6d4a8c"), (y - horizon - 0.10) / 0.22)
    sky = mix(sky, c("#27377e"), (y - horizon - 0.28) / 0.28)
    puff = np.clip(noise2(5, 11, 3.3) + 0.6 * noise2(11, 24, 7.1) - 0.10, 0, 0.7) * np.clip((y - horizon - 0.06) * 8, 0, 1) * np.clip((0.95 - y) * 4, 0, 1)
    sky = mix(sky, c("#ffb35c"), puff * 1.7)
    sun = np.hypot((x - 0.52), (y - horizon - 0.045))
    sky = mix(sky, c("#ffe58a"), np.exp(-(sun / 0.13) ** 2) * 0.9)
    sky = mix(sky, c("#fff6cf"), np.clip((0.050 - sun) / 0.008, 0, 1))
    sea = mix(np.broadcast_to(c("#1d3a63"), (size, size, 3)), c("#0c1c3a"), (horizon - y) / 0.35)
    glitter = np.exp(-((x - 0.52) / (0.05 + 0.25 * (horizon - y).clip(0, 1))) ** 2) * np.clip(noise2(9, 70, 1.7) + 0.35, 0, 1)
    sea = mix(sea, c("#ff9a3a"), glitter * 1.1)
    image = np.where((y > horizon)[..., None], sky, sea)
    dark = c("#0d1226")
    hill = horizon + 0.050 * np.clip(noise2(4, 0, 9.0) + 0.6 - np.abs(x - 0.86) * 2.6, 0, 1) + 0.02 * np.clip((x - 0.6) * 5, 0, 1)
    image = np.where(((y < hill) & (y > horizon - 0.012) & (x > 0.58))[..., None], dark, image)
    for px, py, lean, tall, reach in ((0.80, horizon - 0.01, -0.05, 0.27, 0.13), (0.92, horizon - 0.02, 0.03, 0.20, 0.10)):
        along_trunk = np.clip((y - py) / tall, 0, 1)
        trunk = np.abs(x - px - lean * along_trunk ** 1.6) < 0.011 - 0.004 * along_trunk
        image = np.where((trunk & (y > py) & (y < py + tall))[..., None], dark, image)
        tx, ty = px + lean, py + tall
        for angle in (10, 48, 90, 130, 172, 205, -28):
            a = math.radians(angle)
            s = ((x - tx) * math.cos(a) + (y - ty + 0.45 * ((x - tx) ** 2 + (y - ty) ** 2) / reach) * math.sin(a)) / reach
            d = np.abs(-(x - tx) * math.sin(a) + (y - ty + 0.45 * ((x - tx) ** 2 + (y - ty) ** 2) / reach) * math.cos(a))
            image = np.where(((s > 0) & (s < 1) & (d < 0.022 * np.sin(math.pi * np.clip(s, 0, 1)) ** 0.7 + 0.002))[..., None], dark, image)
    picture = bpy.data.images.new("sunset", size, size, alpha=False, float_buffer=True)
    picture.colorspace_settings.name = "Non-Color"
    picture.pixels.foreach_set(np.concatenate([np.clip(image, 0, 1), np.ones((size, size, 1))], -1).astype(np.float32).ravel())
    picture.update()
    return picture


def token_sunglasses(atlas):
    half = [(0.055, 0.105), (0.17, 0.140), (0.32, 0.146), (0.415, 0.118), (0.405, 0.0), (0.345, -0.128), (0.215, -0.158), (0.105, -0.118), (0.062, -0.01)]
    lens2d = drawn(half, 160, 0.3)
    lens = lambda p: lens2d(np.stack([np.abs(p[..., 0]), p[..., 2]], -1))
    outer = lambda p: smin(lens(p) - 0.040, smin(np.maximum(np.abs(p[..., 0]) - 0.075, np.abs(p[..., 2] - 0.082) - 0.022), np.maximum(np.maximum(0.38 - np.abs(p[..., 0]), np.abs(p[..., 0]) - 0.482), np.abs(p[..., 2] - 0.122) - 0.045) - 0.006, 0.02), 0.03)
    bow = lambda p: p[..., 1] - 0.10 * p[..., 0] ** 2
    frame = lambda p: -smin(-np.maximum(outer(p), np.abs(bow(p)) - 0.022) , lens(p) - 0.002, 0.012) - 0.004
    arms = mirror(tube([(0.470, 0.030, 0.118), (0.476, 0.16, 0.118), (0.470, 0.36, 0.110), (0.455, 0.47, 0.070), (0.445, 0.53, -0.010)], [0.027, 0.025, 0.022, 0.021, 0.017], k=0.01))
    shell_brown = paint("gloss:frame", "#33241d", over(cloud(5, 0.42, 0.68, amount=0.5), "#4a3328"), over(edge(0.515, 0.57, 0.6), "#8a6450"), rough=0.24, coat=0.9)
    gold = GOLD()
    studs = []
    for sign in (1, -1):
        stud = lathe("stud", [(0.020, 0), (0.019, 0.010), (0.010, 0.016), (0, 0.017)], gold, 24)
        stud.data.vertices.foreach_set("co", at(sign * 0.432, 0.10 * 0.432 ** 2 - 0.028, 0.128, rot=(90, 0, 0))(points_of(stud)).astype(np.float32).ravel())
        studs.append(stud)
    solid(atlas, "shades", union(frame, arms, k=0.012), ((-0.53, -0.05, -0.24), (0.53, 0.58, 0.22)), 0.0062, shell_brown, 1500, *studs, weight=1.0)
    glass = paint("gloss:lens", "#ffffff", rough=0.06, coat=1.0)
    view = sunset()
    if "sunset-lens" not in bpy.data.materials:
        def scene(n):
            axes = n("ShaderNodeSeparateXYZ", {0: n("ShaderNodeTexCoord").outputs["Object"]})
            u = n("ShaderNodeMapRange", {0: n.math("ABSOLUTE", axes.outputs[0]), 1: 0.04, 2: 0.43, 3: 0.0, 4: 1.0}).outputs[0]
            flip = n.math("LESS_THAN", axes.outputs[0], 0.0)
            u = n("ShaderNodeMix", {0: flip, 2: u, 3: n.math("SUBTRACT", 1.0, u)}).outputs[0]
            v = n("ShaderNodeMapRange", {0: axes.outputs[2], 1: -0.175, 2: 0.175, 3: 0.0, 4: 1.0}).outputs[0]
            where = n("ShaderNodeCombineXYZ", {0: u, 1: v, 2: 0.0}).outputs[0]
            return n("ShaderNodeTexImage", {"Vector": where}, image=view).outputs[0]
        glass = material("gloss:sunset-lens", "#ffffff", scene, rough=0.06, coat=1.0)
    pane = lambda p: np.maximum(lens(p) - 0.006, np.abs(bow(p) - 0.002 + 0.10 * np.clip(-lens(p), 0, 0.08)) - 0.006)
    solid(atlas, "shades", pane, ((-0.45, -0.05, -0.19), (0.45, 0.06, 0.18)), 0.0062, glass, 500, weight=1.8)
    atlas.after("token-sunglasses", lambda: atlas.prop("token-sunglasses", ("shades", at(z=0.21))))


def token_boot(atlas):
    """A stitched cowboy boot with a citrus wedge, a sprig and a slice for a buckle; the toe points to -y."""
    leather = paint("gloss:leather", "#8f5228", over(cloud(5, 0.40, 0.66, warp=0.6, amount=0.6), "#a9672f"), over(cloud(12, 0.54, 0.70, amount=0.45), "#6a3817"), over(edge(0.490, 0.45, 0.8), "#4a230d"), over(edge(0.515, 0.57, 0.65), "#d08a4c"), rough=0.42, coat=0.25, bump=grit(40, 0.006, 4.0))
    dark = paint("gloss:sole", "#5b3118", over(cloud(7, 0.42, 0.66, (1, 1, 0.3), amount=0.5), "#7a4524"), over(edge(0.515, 0.57, 0.55), "#a8683a"), rough=0.5)
    thread = paint("gloss:thread", "#ffe2a4", rough=0.6)

    def leg(p, grow=0.0):
        z = p[..., 2]
        wide = np.interp(z, [0.10, 0.30, 0.50, 0.72, 0.95], [0.135, 0.140, 0.150, 0.185, 0.215]) + grow
        deep = np.interp(z, [0.10, 0.30, 0.50, 0.72, 0.95], [0.175, 0.165, 0.175, 0.205, 0.235]) + grow
        shift = np.interp(z, [0.10, 0.4, 0.95], [0.16, 0.15, 0.125])
        return (np.sqrt((p[..., 0] / wide) ** 2 + ((p[..., 1] - shift) / deep) ** 2) - 1) * np.minimum(wide, deep)
    top = lambda p: p[..., 2] - (0.850 + 0.055 * np.cos((p[..., 1] - 0.125) / 0.235 * math.pi) * -1 + 0.02 * np.abs(p[..., 0]))
    shaft = both(leg, top, plane((0, 0, 0.09), (0, 0, -1)), k=0.025)
    hollow = both(lambda p: leg(p, -0.036), plane((0, 0, 0.45), (0, 0, -1)), k=0.02)
    foot = union(cone((0, 0.12, 0.215), (0, -0.20, 0.185), 0.155, 0.135), ellipsoid((0, -0.335, 0.170), (0.150, 0.180, 0.110)), k=0.08)
    foot = both(foot, plane((0, 0, 0.085), (0, 0, -1)), k=0.02)
    boot = cut(union(shaft, foot, k=0.10), hollow, k=0.012)
    creases = lambda p: boot(p) + 0.010 * np.exp(-((p[..., 2] - 0.335 + 0.6 * (p[..., 1] + 0.05)) / 0.016) ** 2) * np.clip(1 - np.abs(p[..., 1] + 0.05) * 6, 0, 1)
    strap = lambda p: both(lambda q: np.abs(boot(q)) - 0.016, lambda q: np.abs(q[..., 2] - 0.335 - 0.22 * (q[..., 1] - 0.12)) - 0.045, k=0.010)(p)
    pull = mirror(both(lambda q: np.abs(leg(q)) - 0.018, box((0.2, 0.125, 0.86), (0.10, 0.045, 0.085)), k=0.01))
    body = union(creases, strap, pull, k=0.004)
    high = []
    for sign in (1, -1):
        place = lambda y, z, size, back=0.8, sign=sign: flat_place((0, y, z), size, (-sign, 0, 0), back=back)
        wedge = lambda inset: both(lambda p: np.hypot(p[..., 0], p[..., 1] + 0.55) - (1.25 - inset), lambda p: np.abs(p[..., 0]) * 0.86 - (p[..., 1] + 0.75) * 0.50 + inset, k=0.12)
        spot = place(0.135, 0.690, 0.125)
        high += [lay("patch-rind", contour(wedge(0.0), 90), spot, body, peel_skin("patch", "#ff9d18", 0.2), 0.008, 0.0), lay("patch-pith", contour(wedge(0.10), 90), spot, body, pith(), 0.011, 0.002)]
        for a0, a1 in ((-0.50, 0.0), (0.0, 0.50)):
            cell = both(wedge(0.24), lambda p, a=a0: -(p[..., 0] - (p[..., 1] + 0.80) * a * 1.16) + 0.045, lambda p, a=a1: (p[..., 0] - (p[..., 1] + 0.80) * a * 1.16) + 0.045, k=0.05)
            high.append(lay("patch-juice", contour(cell, 50), spot, body, juice(40), 0.013, 0.006, 4))
        buckle = place(0.115, 0.335, 0.078)
        gold = GOLD()
        high += [lay("buckle", slice_outline("round"), buckle, body, gold, 0.026, 0.0), *slices("round", buckle, grow(body, 0.026), 8, 0.09, 0.14, 60, 1.0)]
    # Stitches follow the seams as short dashes.
    seams = []
    for sign in (1, -1):
        seams.append(([(sign * 0.6, y, 0.795 + 0.055 * math.cos((y - 0.125) / 0.235 * math.pi) * -1) for y in np.linspace(-0.09, 0.34, 80)], (-sign, 0, 0)))
        for edge_z in (0.030, -0.030):
            seams.append(([(sign * 0.6, y, 0.335 + 0.22 * (y - 0.12) + edge_z) for y in np.linspace(-0.05, 0.32, 70)], (-sign, 0, 0)))
        seams.append(([(sign * 0.6, -0.17 - 0.09 * math.sin(t), 0.12 + 0.13 * t / 1.6) for t in np.linspace(0, 1.6, 40)], (-sign, 0, 0)))
    for line, direction in seams:
        hits, normals = surface(body, np.array(line), direction)
        hits = hits + normals * 0.003
        for i in range(0, len(hits) - 4, 6):
            seams_piece = hits[i:i + 4]
            if np.linalg.norm(seams_piece[-1] - seams_piece[0]) < 0.06:
                high.append(sweep("stitch", seams_piece, 0.0055, thread, sides=6))
    solid(atlas, "boot", body, ((-0.27, -0.53, 0.07), (0.27, 0.41, 0.96)), 0.0068, leather, 2200, *high, weight=1.2)
    sole2d = drawn([(0.0, -0.545), (0.115, -0.50), (0.172, -0.36), (0.165, -0.20), (0.130, -0.02), (0.135, 0.14), (0.165, 0.27), (0.10, 0.345), (0.0, 0.36), (-0.10, 0.345), (-0.165, 0.27), (-0.135, 0.14), (-0.130, -0.02), (-0.165, -0.20), (-0.172, -0.36), (-0.115, -0.50)], 200, 0.2)
    toe = lambda p: 0.045 * np.clip((-0.28 - p[..., 1]) / 0.27, 0, 1) ** 2
    welted = lambda p: np.maximum(sole2d(np.stack([p[..., 0], p[..., 1]], -1)), np.abs(p[..., 2] - 0.088 - toe(p)) - 0.016) - 0.008
    heel = both(lambda p: sole2d(np.stack([p[..., 0] * (1 + 0.5 * (0.09 - p[..., 2])), p[..., 1]], -1)) + 0.012, box((0, 0.225, 0.042), (0.3, 0.125, 0.042)), k=0.015)
    stitches = []
    ring = curve([(0.0, -0.545), (0.115, -0.50), (0.172, -0.36), (0.165, -0.20), (0.130, -0.02)], 60)
    for sign in (1, -1):
        for i in range(0, 56, 5):
            piece = np.array([(sign * x * 0.955, y * 0.985, 0.1155 + 0.045 * np.clip((-0.28 - y) / 0.27, 0, 1) ** 2) for x, y in ring[i:i + 3]])
            stitches.append(sweep("stitch", piece, 0.0060, thread, sides=6))
    solid(atlas, "boot", union(welted, heel, k=0.008), ((-0.21, -0.58, -0.01), (0.21, 0.40, 0.17)), 0.0060, dark, 420, *stitches, weight=0.9)
    sprigs = []
    for sign in (1, -1):
        for angle, scale in ((8, 0.42), (-52, 0.36)):
            move = then(lambda p, scale=scale: p * (scale * 1.2, scale, scale), at(rot=(0, angle * 1.0, 0)), at(rot=(0, 0, 90 * sign)), at(sign * 0.176, 0.115, 0.375))
            sprigs.append(("leaf", move))
    atlas.after("token-boot", lambda: atlas.prop("token-boot", "boot", *sprigs))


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


def leaves(atlas):
    leaf_part(atlas, "leaf", 0.5, 0.125, weight=1.3)


MAKERS = {make.__name__.replace("_", "-"): (make, None) for make in (zest_segment, golden_dekopon, leaf_shield, rubber_duck, bucket_spade, token_mustache, token_sunglasses, token_boot, trophy, trophy_stump, beach_ball, crate)}
ALWAYS = [leaves]
CARDS = ("zest-segment", "golden-dekopon", "leaf-shield", "rubber-duck", "bucket-spade", "token-mustache", "token-sunglasses", "token-boot", "trophy", "beach-ball", "crate")
