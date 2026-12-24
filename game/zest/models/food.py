"""Things to throw, what they leave behind, and the press that squeezes a rider flat.

They are read in half a second at racing speed, so each has one loud outline and one loud colour.
"""
from propkit import *

TURN = 2 * math.pi


def spread(a, b, centre=(0, 0, 0), size=(1, 1, 1), amount=1.0):
    """How far out a point is, on any squashed ball."""
    def mask(n):
        offset = n("ShaderNodeVectorMath", {0: n("ShaderNodeTexCoord").outputs["Object"], 1: centre}, operation="SUBTRACT").outputs[0]
        scaled = n("ShaderNodeVectorMath", {0: offset, 1: size}, operation="DIVIDE").outputs[0]
        return n.math("MULTIPLY", remap(n, n("ShaderNodeVectorMath", {0: scaled}, operation="LENGTH").outputs["Value"], a, b), amount)
    return mask


def stood(points):
    """(across, up) pairs as points in the x-z plane."""
    p = np.asarray(points, dtype=float)
    return np.stack([p[:, 0], 0 * p[:, 0], p[:, 1]], 1)


# --- in the hand and in the air ---------------------------------------------------------------------

def item_seeds(atlas):
    """A fat slice of watermelon with a bite out of it, the rind down."""
    top, r = 0.20, 0.44
    disc = lambda p: np.hypot(p[..., 0], p[..., 2] - top) - r
    wedge = lambda p: np.abs(p[..., 1]) - (0.050 + 0.175 * np.clip(top - p[..., 2], 0, 1))
    body = both(disc, wedge, lambda p: p[..., 2] - top, k=0.035)
    bites = [cylinder((x, 0, top + 0.035), 0.090, 0.4, 0.0, rot=(90, 0, 0)) for x in (0.055, 0.175)]
    field = cut(body, *bites, k=0.012)
    out = dict(centre=(0, 0, top), size=(r, 100, r))
    skin = paint("gloss:melon", "#f03345", over(cloud(16, 0.40, 0.66, amount=0.5), "#ff5c5f"), over(cloud(34, 0.55, 0.72, amount=0.35), "#d81f3a"), over(spread(0.70, 0.84, **out), "#ff8d84"), over(spread(0.835, 0.865, **out), "#fbffdf"),
                 over(spread(0.91, 0.945, **out), "#3fa42c"), over(both_masks(spread(0.95, 0.965, **out), cloud(8, 0.47, 0.53, (1.2, 0.35, 1.2), 2.0, 0.6)), "#155a26"), rough=0.20, coat=0.8, bump=grit(46, 0.003, 2.0))
    seed = paint("gloss:pip", "#1f1310", over(facing(0.2, 0.9, amount=0.5), "#5a3a2c"), rough=0.12, coat=1.0)
    pips = []
    for side in (-1, 1):
        for x, z in ((-0.27, 0.10), (-0.155, 0.045), (0.0, 0.005), (0.155, 0.045), (0.27, 0.10), (-0.195, -0.075), (-0.065, -0.115), (0.065, -0.115), (0.195, -0.075)):
            lean = math.degrees(math.atan2(x, top - z))
            place = (x, side * (0.050 + 0.175 * (top - z)), z)
            pips.append(sculpt("pip", ellipsoid((0, 0, 0), (0.021, 0.014, 0.034)), ((-0.03, -0.03, -0.045), (0.03, 0.03, 0.045)), 0.004, seed))
            moved(pips[-1], at(*place, rot=(0, lean, 0)))
    solid(atlas, "melon", field, ((-0.48, -0.18, -0.28), (0.48, 0.18, 0.24)), 0.0065, skin, 560, *pips, weight=1.3)
    atlas.after("item-seeds", lambda: atlas.prop("item-seeds", "melon"))


def seed(atlas):
    """One seed, as big as a spat seed feels."""
    mat = paint("gloss:seed", "#1d110e", over(facing(0.1, 0.9, amount=0.6), "#6b4634"), over(edge(0.51, 0.56, 0.5), "#8a6048"), rough=0.10, coat=1.0)
    solid(atlas, "seed", cone((0, 0.03, 0), (0, -0.075, 0), 0.056, 0.020), ((-0.07, -0.11, -0.07), (0.07, 0.10, 0.07)), 0.004, mat, 44, weight=0.5)
    atlas.after("seed", lambda: atlas.prop("seed", "seed"))


def item_fruit(atlas):
    """A pineapple; its crown also comes off alone, to be worn."""
    centre, radii = (0, 0, -0.07), (0.235, 0.235, 0.305)
    ball = ellipsoid(centre, radii)

    def studs(p):
        a, z = np.arctan2(p[..., 1], p[..., 0]) * 4, p[..., 2] * 16.5
        return np.abs(np.cos(a + z) * np.cos(a - z)) ** 0.45
    field = lambda p: (ball(p) - 0.030 * studs(p)) * 0.75
    skin = paint("peel:pineapple", "#d87a08", over(tone(0, 0.30, 0.62), "#ffb818"), over(tone(0, 0.70, 0.95, 0.8), "#ffdf4a"), over(tone(0, 0.965, 0.995, 0.9), "#a85a10"), over(facing(-0.2, -0.95, amount=0.4), "#e07c0a"), rough=0.32, coat=0.5)
    high = sculpt("pineapple", field, ((-0.29, -0.29, -0.42), (0.29, 0.29, 0.28)), 0.0055, skin)
    toned(high, studs(points_of(high)))
    low = lathe("pineapple.low", [(math.sin(t) * 0.258, -0.07 - math.cos(t) * 0.328) for t in np.linspace(0, math.pi, 9)], skin, 14)
    atlas.part("pineapple", high, reaching_out(low, 0.05), 1.4)
    leaf_part(atlas, "blade", 0.5, 0.062, "#3f9a2a", "#86c83a", "#1f6a26", "#b5de62", 0.7, 6, 3.0, 0.5)
    crown = lambda z: [("blade", arch(0.5, i * 360 / n + turn, start, end, scale, 0, 0, (0, 0, z))) for n, turn, start, end, scale in ((7, 0, 42, -38, 0.62), (6, 26, 64, 4, 0.80), (4, 10, 82, 52, 0.94)) for i in range(n)]
    atlas.after("item-fruit", lambda: atlas.prop("item-fruit", "pineapple", *crown(0.20)))
    atlas.after("worn-fruit", lambda: atlas.prop("worn-fruit", *crown(0.0)))


def reaching_out(low, distance):
    low["reach"] = distance
    return low


def flap(name, line, wide, thick, mat, stations, sides):
    """One strip of peel along a line in the x-z plane, thicker down its middle."""
    path = curve(stood(line), stations)
    s = np.linspace(0, 1, stations)
    ahead = np.gradient(path, axis=0)
    ahead /= np.linalg.norm(ahead, axis=1, keepdims=True)
    side = np.array([0.0, 1.0, 0.0])
    up = np.cross(ahead, side)
    half = np.interp(s, *wide)
    a = np.arange(sides) * TURN / sides
    # The outside bulges like the fruit it came off; the inside is nearly flat.
    rows = [p + side * h * np.cos(a)[:, None] + u * (thick * (np.where(np.sin(a) > 0, 1.7, 0.6) * np.sin(a)) * min(1, h / 0.05) - 0.35 * h * np.cos(a) ** 2)[:, None] for p, h, u in zip(path, half, up)]
    made = lofted(name, np.array(rows), mat, lambda c: c - path[np.argmin(np.linalg.norm(c[:, None] - path[None], axis=-1), axis=1)], caps=(path[0], path[-1]))
    under = np.where(np.sin(a) < -0.05, 1.0, 0.0)
    return toned(made, np.concatenate([np.tile(under, stations), [0, 0]]), np.concatenate([np.repeat(s, sides), [0, 1]]))


def item_banana(atlas):
    """The peel, sitting up on its flaps the way peels do."""
    skin = paint("peel:banana", "#ffd21c", over(cloud(6, 0.42, 0.68, amount=0.45), "#ffe452"), over(cloud(15, 0.66, 0.74, (1, 1, 0.5), amount=0.7), "#a86a14"), over(tone(0, 0.4, 0.6), "#fff3c8"), over(tone(1, 0.93, 0.99, 0.9), "#6e4218"), over(edge(0.515, 0.57, 0.4), "#fff08a"), rough=0.30, coat=0.5)
    line = [(0.015, 0.43), (0.105, 0.40), (0.225, 0.285), (0.325, 0.115), (0.440, 0.022), (0.565, 0.040), (0.640, 0.115)]
    wide = ([0, 0.12, 0.35, 0.62, 0.88, 1], [0.060, 0.092, 0.128, 0.118, 0.062, 0.016])
    atlas.part("flap", flap("flap", line, wide, 0.022, skin, 90, 48), flap("flap.low", line, wide, 0.022, skin, 9, 6), 1.3)
    stem = paint("peel:stem", "#ffd21c", over(rising(0.55, 0.64), "#b8a028"), over(rising(0.655, 0.675), "#5f3a18"), over(cloud(18, 0.5, 0.7, (1, 1, 0.2), amount=0.4), "#e8a80e"), rough=0.34, coat=0.4)
    field = tube([(0, 0, 0.36), (0, 0, 0.46), (0.012, 0, 0.56), (0.045, 0, 0.68)], [0.100, 0.082, 0.045, 0.040], k=0.03)
    solid(atlas, "stem", field, ((-0.13, -0.13, 0.22), (0.13, 0.13, 0.75)), 0.0055, stem, 110, weight=0.9)
    spots = ((8, 1.0), (100, 0.92), (187, 1.06), (276, 0.97))
    atlas.after("item-banana", lambda: atlas.prop("item-banana", "stem", *[("flap", then(lambda p, long=long: p * (long, 1.1, 1), at(rot=(0, 0, turn)))) for turn, long in spots]))


NET = 8


def item_net(atlas):
    """A throwing net caught at full spread, with cork floats round the hem."""
    rope = paint("cloth:net", "#fff4dc", over(cloud(40, 0.45, 0.65, (1, 1, 1), amount=0.5), "#e3c99a"), over(edge(0.49, 0.44, 0.5), "#b9935c"), rough=0.7, bump=grit(120, 0.004))
    cork = paint("peel:cork", "#ff8a1c", over(cloud(9, 0.42, 0.68, amount=0.4), "#ffae3c"), over(both_masks(rising(-0.028, -0.02), rising(0.028, 0.02)), "#fff3d6"), over(facing(-0.1, -0.9, amount=0.4), "#d8650a"), rough=0.4, coat=0.3)
    dome = lambda out: 0.72 * (1 - out ** 2.3)
    sector = TURN / NET

    def cords(name, fine):
        pieces, sides = [], 8 if fine else 3
        line = [(out, 0, dome(out)) for out in np.linspace(0.02, 1.0, 40 if fine else 7)]
        pieces.append(sweep(name, line, 0.024, rope, sides=sides))
        for out in (0.30, 0.54, 0.78, 1.0):
            swing = np.linspace(0, sector, 16 if fine else 3)
            sag_ = 0.045 * np.sin(swing / sector * math.pi)
            pieces.append(sweep(name, np.stack([np.cos(swing) * out, np.sin(swing) * out, dome(out) - sag_], 1), 0.034 if out == 1 else 0.021, rope, sides=sides))
        return join(name, pieces)
    atlas.part("cords", cords("cords", True), cords("cords.low", False), 1.0)
    solid(atlas, "cork", ellipsoid((0, 0, 0), (0.078, 0.078, 0.098)), ((-0.09,) * 3, (0.09,) * 2 + (0.11,)), 0.006, cork, 60, weight=0.6)
    corks = [("cork", then(at(rot=(90, 0, 0)), at(1.0, 0, -0.01), at(rot=(0, 0, 360 / NET * i)))) for i in range(NET)]
    atlas.after("item-net", lambda: atlas.prop("item-net", *whole("cords", NET), *corks))


def item_mine(atlas):
    """A sour lemon with a sour face, five plungers and a magnet."""
    long = ellipsoid((0, 0, 0), (0.44, 0.355, 0.355))
    body = union(long, ellipsoid((0.45, 0, 0), (0.105, 0.080, 0.080)), ellipsoid((-0.45, 0, 0), (0.090, 0.095, 0.095)), k=0.10)
    skin = paint("peel:lemon", "#ffe019", over(cloud(5, 0.42, 0.68, amount=0.45), "#fff05a"), over(facing(-0.1, -0.95, amount=0.55), "#e9a90a"), over(spread(0.43, 0.54, size=(1, 100, 100), amount=0.5), "#c8c62a"), rough=0.28, coat=0.6, bump=pebbles(30, 0.012, 0.0015))
    ink = paint("gloss:scowl", "#3a2210", rough=0.25, coat=0.6)
    white = paint("gloss:glare", "#fffdf0", rough=0.15, coat=1.0)
    face = []

    def drape(outline, lift, puff, mat):
        face.append(lay("scowl", np.asarray(outline, dtype=float), flat_place((0, 0, 0), 1.0, back=0.8), body, mat, lift, puff, 12))
    oval = lambda x, z, a, b, n=60: [(x + math.cos(t) * a, z + math.sin(t) * b) for t in np.arange(n) * TURN / n]
    for side in (-1, 1):
        drape(oval(side * 0.110, 0.050, 0.072, 0.080), 0.002, 0.006, white)
        drape(oval(side * 0.086, 0.030, 0.034, 0.042), 0.009, 0.003, ink)
        brow = curve([(side * 0.018, 0.078), (side * 0.110, 0.140), (side * 0.205, 0.196), (side * 0.224, 0.158), (side * 0.125, 0.086), (side * 0.030, 0.026)][::side], 60, closed=True)
        drape(brow, 0.012, 0.005, ink)
    drape(curve([(-0.105, -0.150), (-0.060, -0.095), (0, -0.080), (0.060, -0.095), (0.105, -0.150), (0.050, -0.122), (0, -0.112), (-0.050, -0.122)], 80, closed=True), 0.003, 0.006, ink)
    solid(atlas, "lemon", body, ((-0.58, -0.38, -0.38), (0.58, 0.38, 0.38)), 0.0075, skin, 420, *face, weight=1.6)
    horn = [(0, 0), (0.052, 0.0), (0.052, 0.045), (0.034, 0.050), (0.034, 0.080), (0.062, 0.092), (0.066, 0.118), (0.045, 0.145), (0, 0.152)]
    steel = paint("metal:horn", "#d6dde0", over(rising(0.082, 0.088), "#f0352b"), over(rising(0.12, 0.15, amount=0.6), "#ff8068"), over(edge(0.49, 0.43, 0.5), "#7f8c92"), rough=0.22, metal=0.3, coat=0.8)
    atlas.part("horn", lathe("horn", rounded(horn, 0.012), steel, 40), lathe("horn.low", [horn[0], (0.050, 0.02), (0.036, 0.065), (0.066, 0.100), (0.045, 0.145), horn[-1]], steel, 8), 0.7)
    hoop = [(-0.125, 0.30), (-0.125, 0.16), (-0.088, 0.055), (0, 0.015), (0.088, 0.055), (0.125, 0.16), (0.125, 0.30)]
    red = paint("gloss:magnet", "#ee2c2c", over(cloud(6, 0.42, 0.68, amount=0.3), "#ff5548"), over(rising(0.212, 0.216), "#f4f8f8"), over(facing(-0.2, -0.9, amount=0.4), "#a81420"), rough=0.18, coat=1.0)
    line = curve(stood(hoop), 60)
    atlas.part("magnet", sweep("magnet", line, 0.052, red, sides=24, flat=0.9), sweep("magnet.low", line[::6].tolist() + [line[-1]], 0.054, red, sides=6, flat=0.9), 0.9)
    horns = []
    for turn, lift in ((52, 32), (128, 32), (0, -28), (180, -28), (90, -52)):
        a, b = math.radians(turn), math.radians(lift)
        way = np.array([[math.cos(a) * math.cos(b), math.sin(a) * math.cos(b), math.sin(b)]])
        horns.append(("horn", then(at(rot=(0, 90 - lift, turn)), at(*(surface(body, way * 1.2, -way)[0][0] * 0.975)))))
    atlas.after("item-mine", lambda: atlas.prop("item-mine", "lemon", *horns, ("magnet", at(z=0.315))))


def item_reamer(atlas):
    """A ridged juice reamer: a turned handle and a head that means business."""
    tall = 0.60
    line = curve([(0, 0.105), (0.10, 0.168), (0.24, 0.200), (0.45, 0.180), (0.70, 0.118), (0.90, 0.048), (1.0, 0.010)], 60)
    shape = line[:, 0], line[:, 1]

    def profile(z):
        t = np.clip(z / tall, 0, 1)
        return np.interp(t, *shape)

    def ridged(p):
        r, a = np.hypot(p[..., 0], p[..., 1]), np.arctan2(p[..., 1], p[..., 0])
        rib = np.abs(np.cos(a * 4 + p[..., 2] * 2.4)) ** 0.8
        side = (r - profile(p[..., 2]) * (0.70 + 0.32 * rib)) * 0.55
        return np.maximum(side, np.maximum(-p[..., 2], p[..., 2] - tall))
    head = both(ridged, lambda p: -p[..., 2], k=0.03)
    rib = lambda p: np.abs(np.cos(np.arctan2(p[:, 1], p[:, 0]) * 4 + p[:, 2] * 2.4)) ** 0.8
    juicy = paint("gloss:reamer", "#ff8a12", over(tone(0, 0.55, 0.05, 0.85), "#df4d06"), over(tone(0, 0.75, 1.0, 0.8), "#ffc23a"), over(rising(0.46, 0.60, amount=0.6), "#ffd968"), rough=0.16, coat=1.0)
    high = sculpt("ream", head, ((-0.23, -0.23, -0.03), (0.23, 0.23, 0.62)), 0.0065, juicy)
    toned(high, rib(points_of(high)))
    atlas.part("ream", high, reduce(high, 460), 1.4)
    handle = [(0, -0.44), (0.050, -0.44), (0.088, -0.38), (0.084, -0.28), (0.056, -0.18), (0.054, -0.12), (0.076, -0.085), (0.112, -0.070), (0.128, -0.030), (0.112, 0.010), (0.060, 0.030), (0, 0.030)]
    beech = wood("wood:handle", "#d79a55", "#9a5c28", "#f6cf90", scale=11, depth=0.004, rough=0.4)
    smooth = rounded(handle, 0.03, 6)
    atlas.part("handle", lathe("handle", smooth, beech, 64), lathe("handle.low", thin(smooth, 0.007), beech, 10), 1.0)
    atlas.after("item-reamer", lambda: atlas.prop("item-reamer", "ream", "handle"))


# --- on the water ----------------------------------------------------------------------------------

def item_crate(atlas):
    """A market crate with a question on every side, heaped with what might be in it."""
    half, tall = 0.48, 0.56
    teal = paint("wood:crate", "#16b3ad", over(cloud(7, 0.44, 0.68, (0.08, 1, 1), 3.0, 0.7, 0.6), "#3ed2c6"), over(cloud(12, 0.55, 0.72, (0.08, 1, 1), 2.0, 0.0, 0.5), "#0c8890"), over(edge(0.515, 0.58, 0.7), "#b8f2e6"), over(edge(0.485, 0.42, 0.6), "#0a6f7a"), rough=0.45, coat=0.3, bump=fibres(0, 9, 0.006))
    slats = [box((0, -half, z), (half + 0.02, 0.028, 0.082), 0.016) for z in (0.095, 0.280, 0.465)]
    corner = box((-half, -half, tall / 2), (0.062, 0.062, tall / 2 + 0.03), 0.020)
    back = box((0, -half + 0.05, tall / 2), (half, 0.012, tall / 2 - 0.02), 0.0)
    cream = paint("gloss:question", "#fffbe8", rough=0.25, coat=0.6)
    sign = paint("gloss:sign", "#ff9417", over(cloud(6, 0.42, 0.68, amount=0.3), "#ffb63a"), rough=0.25, coat=0.6)
    disc = moved(lathe("disc", rounded([(0, 0.0), (0.205, 0.0), (0.215, 0.018), (0.195, 0.034), (0, 0.040)], 0.008), sign, 64), then(at(rot=(90, 0, 0)), at(y=-half - 0.018, z=0.280)))
    mark = moved(letters("?", 0.40, cream, 0.010, 0.012), at(y=-half - 0.064, z=0.270))
    high = sculpt("panel", union(*slats, corner, back), ((-half - 0.08, -half - 0.08, -0.05), (half + 0.08, -half + 0.08, tall + 0.05)), 0.0075, teal)
    n, m, t = half - 0.062, half + 0.062, tall + 0.03
    f = -half - 0.028
    points = [(-m, -m, 0), (-n, -m, 0), (-n, f, 0), (n, f, 0), (-m, -m, t), (-n, -m, t), (-n, f, t - 0.02), (n, f, t - 0.02), (-n, -n, t), (-m, -n, t), (n, -n + 0.04, t - 0.02), (-n, -n + 0.04, t - 0.02), (-m, -n, 0)]
    low = add("panel.low", points, [(0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (4, 5, 8, 9), (6, 7, 10, 11), (12, 0, 4, 9)], teal, smooth=False)
    atlas.part("panel", [high, disc, mark], reaching_out(low, 0.09), 2.2)
    straw = paint("cloth:straw", "#e9b64c", over(cloud(26, 0.42, 0.62, (0.2, 1, 1), 3.0, 1.2, 0.8), "#fbdc82"), over(cloud(20, 0.50, 0.68, (1, 0.2, 1), 3.0, 1.0, 0.8), "#a56a1c"), rough=0.8)
    lid = lambda n: sheet("straw", [[(x * (half - 0.02), y * (half - 0.02), tall - 0.06 + 0.09 * (1 - max(abs(x), abs(y)) ** 2)) for x in np.linspace(-1, 1, n)] for y in np.linspace(-1, 1, n)], straw)
    atlas.part("straw", lid(40), lid(5), 0.6)

    def heap():
        load = [("pineapple", at(-0.13, 0.12, 0.72, rot=(0, -14, 0), scale=0.92))]
        load += [("blade", then(arch(0.5, i * 360 / 7 + turn, start, end, scale, 0, 0, (0, 0, 0.20)), at(-0.13, 0.12, 0.72, rot=(0, -14, 0)))) for turn, start, end, scale in ((0, 44, -30, 0.66), (26, 72, 20, 0.88)) for i in range(7)]
        load += [("melon", at(0.17, -0.20, 0.76, rot=(-14, 10, 14), scale=0.86)), ("lemon", at(0.24, 0.22, 0.66, rot=(0, 20, 60), scale=0.52))]
        atlas.prop("item-crate", *whole("panel", 4), "straw", *load)
    atlas.after("item-crate", heap)


POST, BEAM, CUP = 5.4, 5.35, 1.75


def juicer(atlas):
    """A hand press big enough for a boat. The cup and the lever move, so they are their own props."""
    teal = lambda name, *more: paint(f"gloss:{name}", "#12a9a8", over(cloud(1.2, 0.42, 0.68, amount=0.35), "#2fc7bd"), *more, over(edge(0.512, 0.56, 0.5), "#a8f0e4"), over(edge(0.488, 0.44, 0.5), "#08707c"), rough=0.24, coat=0.8)
    trim = paint("metal:brass", "#ffb416", over(cloud(3, 0.42, 0.68, amount=0.3), "#ffd04a"), over(facing(-0.1, -0.9, amount=0.5), "#c67a10"), rough=0.22, metal=0.35, coat=0.7)
    orange = paint("peel:float", "#ff9214", over(cloud(3, 0.42, 0.68, amount=0.35), "#ffb63a"), over(both_masks(rising(0.10, 0.12), rising(0.42, 0.40)), "#fff6e0"), over(rising(0.06, -0.25, amount=0.6), "#c8580a"), rough=0.32, coat=0.4, bump=pebbles(8, 0.012))
    quartered(atlas, "float", rounded([(0, -0.55), (0.62, -0.55), (0.90, -0.20), (0.92, 0.30), (0.78, 0.58), (0.50, 0.66), (0.30, 0.68)], 0.16, 8), orange, 20, tolerance=0.02, weight=1.0)
    quartered(atlas, "post", rounded([(0.40, 0.60), (0.40, 0.95), (0.30, 1.05), (0.27, 1.30), (0.27, 4.50), (0.30, 4.80), (0.42, 4.95), (0.42, 5.20)], 0.06, 6), teal("post", over(both_masks(rising(0.98, 1.02), rising(1.24, 1.20)), "#ffc02c"), over(both_masks(rising(4.50, 4.54), rising(4.86, 4.82)), "#ffc02c")), 16, tolerance=0.012, weight=1.2)
    long = curve([(0, 0, BEAM + 0.42), (2.0, 0, BEAM + 0.32), (4.0, 0, BEAM + 0.08), (POST + 0.30, 0, BEAM - 0.22)], 60)
    girth = np.interp(np.linspace(0, 1, 60), [0, 0.5, 0.95, 1], [0.50, 0.40, 0.36, 0.26])
    pick = [0, 12, 24, 36, 48, 56, 59]
    beam = teal("beam", over(both_masks(rising(4.55, 4.60, 0), rising(4.85, 4.80, 0)), "#ffc02c"))
    atlas.part("beam", sweep("beam", long, girth, beam, sides=40, flat=0.8), sweep("beam.low", long[pick], girth[pick], beam, sides=8, flat=0.8), 1.4)
    quartered(atlas, "hub", rounded([(0.30, BEAM - 0.36), (0.72, BEAM - 0.36), (0.80, BEAM - 0.22), (0.80, BEAM + 0.92), (0.66, BEAM + 1.08), (0.22, BEAM + 1.12)], 0.08, 6), trim, 16, tolerance=0.015, weight=0.8)
    # Half an orange on each side of the beam says what the thing is for.
    r = 1.15
    rind_ = paint("peel:sign", "#ff8f10", over(cloud(3, 0.42, 0.68, amount=0.35), "#ffb234"), rough=0.3, coat=0.5, bump=pebbles(12, 0.012))
    disc = cylinder((0, 0, 0), r, 0.17, 0.09, rot=(90, 0, 0))
    emblem = slices("round", flat_place((0, 0, 0), r * 0.95, back=1.4), disc, 10, 0.55, 0.10, 9.0)
    half = sculpt("sign", disc, ((-1.2, -0.22, -1.2), (1.2, 0.02, 1.2)), 0.02, rind_)
    low = moved(lathe("sign.low", [(0, 0.172), (r - 0.09, 0.172), (r, 0.08), (r, 0.0)][::-1], rind_, 24), at(rot=(90, 0, 0)))
    atlas.part("sign", [half, *emblem], reaching_out(low, 0.10), 1.5)

    def frame():
        side = lambda x: [piece for key in ("float", "post") for piece in whole(key, 4, at(x))]
        seat = at(0, 0, BEAM + 1.35)
        atlas.prop("juicer", *side(-POST), *side(POST), "beam", ("beam", at(rot=(0, 0, 180))), *whole("hub"), ("sign", then(at(y=-0.42), seat)), ("sign", then(at(y=-0.42), at(rot=(0, 0, 180)), seat)))
    atlas.after("juicer", frame)

    # The cup looks like half a fruit from outside, and has the reamer's ridges inside.
    bowl = [(CUP - 0.10, 0.02), (CUP, 0.0), (CUP + 0.05, 0.10), (CUP - 0.02, 0.30), (CUP - 0.14, 0.62), (CUP - 0.50, 1.02), (CUP - 1.05, 1.24), (0.24, 1.32), (0.20, 1.50)]
    peel = paint("peel:cup", "#ff9614", over(cloud(2.2, 0.42, 0.68, amount=0.35), "#ffb93c"), over(rising(0.16, 0.12), "#ffc93c"), over(both_masks(rising(0.11, 0.13), rising(0.19, 0.17)), "#c86408"), over(facing(-0.1, -0.9, amount=0.4), "#d9600a"), rough=0.28, coat=0.6, bump=pebbles(8, 0.018))
    quartered(atlas, "cup", rounded(bowl, 0.08, 6), peel, 28, tolerance=0.02, weight=1.6)
    inner = paint("gloss:inside", "#ffb02e", over(cloud(3, 0.42, 0.66, amount=0.5), "#ffd062"), over(tone(0, 0.6, 0.0, 0.8), "#ee6e06"), rough=0.16, coat=1.0)

    def ridges(name, around_it, rings):
        sectors, grid = np.linspace(0, math.pi / 2, around_it), []
        for t in np.linspace(0, 1, rings):
            r = (CUP - 0.10) * (1 - t)
            rib = np.abs(np.cos(sectors * 4))
            z = 0.02 + 0.34 * math.sin(min(t * 2.4, 1) * math.pi / 2) * (1 - 0.35 * rib) - 0.55 * max(0, t - 0.55) / 0.45
            grid.append(np.stack([np.cos(sectors) * r, np.sin(sectors) * r, z], 1))
        made = outward(sheet(name, grid, inner), (0, 0, -1))
        return toned(made, np.tile(np.abs(np.cos(sectors * 4)), rings))
    atlas.part("ridges", ridges("ridges", 90, 60), ridges("ridges.low", 9, 7), 1.0)
    rod = paint("metal:rod", "#e9f1f2", over(cloud(3, 0.42, 0.68, (1, 1, 0.1), amount=0.4), "#b8c8cc"), over(edge(0.49, 0.44, 0.5), "#72858c"), rough=0.16, metal=0.4, coat=0.8)
    quartered(atlas, "rod", [(0.17, 1.40), (0.17, 5.30)], rod, 12, weight=0.5)
    bar = lathe("bar", rounded([(0, -1.0), (0.13, -0.98), (0.17, -0.84), (0.13, -0.70), (0.075, -0.66), (0.075, 0)], 0.04, 5), trim, 40)
    light = lathe("bar.low", [(0, -1.0), (0.13, -0.96), (0.17, -0.84), (0.08, -0.66), (0.08, 0)], trim, 8)
    atlas.part("bar", bar, light, 0.6)
    atlas.after("juicer-cup", lambda: atlas.prop("juicer-cup", *whole("cup"), *whole("ridges"), *whole("rod"), ("bar", at(z=5.25, rot=(0, 90, 0))), ("bar", at(z=5.25, rot=(0, -90, 0)))))

    knob = [(0, 0.0), (0.10, 0.0), (0.10, 1.62), (0.20, 1.70), (0.30, 1.88), (0.30, 2.02), (0.18, 2.20), (0, 2.24)]
    pole = paint("gloss:lever", "#f0f5f3", over(rising(1.62, 1.66), "#f0302a"), over(rising(2.0, 2.24, amount=0.6), "#ff7058"), rough=0.16, coat=1.0)
    atlas.part("pole", lathe("pole", rounded(knob, 0.09, 7), pole, 48), lathe("pole.low", [knob[0], (0.10, 0.02), (0.10, 1.62), (0.27, 1.76), (0.32, 1.95), (0.18, 2.20), knob[-1]], pole, 10), 0.9)
    atlas.after("juicer-arm", lambda: atlas.prop("juicer-arm", "pole"))
    atlas.after("juicer-base", lambda: atlas.prop("juicer-base", *whole("float", 4, at(z=0.05, scale=0.92))))


MAKERS = {"item-seeds": (item_seeds, None), "seed": (seed, None), "item-fruit": (item_fruit, None), "item-banana": (item_banana, None), "item-net": (item_net, None), "item-mine": (item_mine, None), "item-reamer": (item_reamer, None), "item-crate": (item_crate, None), "juicer": (juicer, None)}
CARDS = ("item-seeds", "item-fruit", "item-banana", "item-net", "item-mine", "item-reamer")
CARD_TURNS = {"item-net": 20, "item-seeds": 18, "item-mine": 14}
