"""The third wardrobe drop: a space suit, a lab coat, a bikini and two pairs of long board shorts."""
from wardrobe import *

TAU = 2 * math.pi
DRESS = deke.dress
LEGS = HIPS + ["shinL", "shinR"]
WHITE = lambda name="cloth:lab", color="#f7f8f6": material(name, color, mottled(0.93, 7), rough=0.72, bump=weave(300, 0.0008))


def hump(x, wide):
    return np.exp(-(x / wide) ** 2)


# --- long board shorts --------------------------------------------------------------------------


def knee_shorts(cotton, period, edge, rope, stripe=None):
    """Board shorts to the knee. Prints run round each leg; one repeat must go into 0.9 m a whole number of times."""
    hem, top = 0.182, 0.502
    base = union(legs([(0.098, 0, 0.44), (0.144, -0.002, 0.33), (0.158, -0.004, 0.23), (0.166, -0.004, 0.15)], [0.116, 0.129, 0.132, 0.137]), ellipsoid((0, 0.008, 0.445), (0.212, 0.180, 0.114)), GUSSET, k=0.045)
    solid = lambda p: base(p) - crumple(p, 5.0)
    room = ((-0.34, -0.24, 0.16), (0.34, 0.24, 0.52))
    body = sculpt("shorts", hide(solid, hem, top), room, 0.0042, cotton)

    def place(p):
        side = np.sign(p[:, 0]) + (p[:, 0] == 0)
        around = np.arctan2(np.abs(p[:, 0]) - 0.153, -p[:, 1])
        return np.stack([around * side * 0.45 / math.pi + 0.5 * period, p[:, 2] - hem], 1)
    print_on(body, place, period)
    outer = grow(solid, 0.007)
    middle = [sweep("rise", surface(outer, [(0.0, side * 0.6, z) for z in np.linspace(0.335, 0.470, 30)], (0, -side, 0))[0].astype(float), 0.0034, edge, sides=6) for side in (-1, 1)]
    pieces = [adorn((body, plain(body, 3200), LEGS), *middle)]
    for sign in (1, -1):
        bones = ["hips", f"thigh{'L' if sign > 0 else 'R'}", f"shin{'L' if sign > 0 else 'R'}"]
        pieces.append(strap(f"hem{sign}", leg_ring(outer, sign, hem + 0.012), 0.0125, 0.0048, outer, 26, bones, edge, closed=True)[0])
        if stripe:
            path = surface(outer, [(sign * 0.6, 0.0, z) for z in np.linspace(0.462, hem + 0.012, 40)], (-sign, 0, 0))[0]
            pieces.append(strap(f"stripe{sign}", path, 0.021, 0.0036, outer, 9, bones, stripe)[0])
    a = np.linspace(0, TAU, 150, endpoint=False)
    waist = snap(outer, np.stack([0.22 * np.sin(a), -0.18 * np.cos(a), np.full(150, 0.468)], 1), 8)
    pieces.append(strap("waistband", waist, 0.0185, 0.0050, outer, 30, ["hips"], edge, closed=True)[0])
    at, axes = frame_at(solid, 0, 0.452)
    return pieces + bow("lace", at + axes[2] * 0.020, axes, rope, 0.0074, ["hips"])


def bow(name, knot, axes, mat, thick, bones, size=1.0):
    """A cord tied in a bow, flat on a surface."""
    pieces = []
    for sign in (1, -1):
        loop = curve([(0, 0, 0), (0.026, 0.015, 0.008), (0.054, 0.004, 0.012), (0.062, -0.028, 0.012), (0.044, -0.040, 0.012), (0.020, -0.018, 0.010), (0, 0, 0)], 48) * vec(sign, 1, 1) * size
        tail = curve([(0, 0, 0), (0.009, -0.026, 0.010), (0.013, -0.056, 0.006), (0.020, -0.090, 0.009)], 24) * vec(sign, 1, 1) * size
        pieces.append(cord(f"{name}-loop{sign}", knot + loop @ axes, thick, mat, bones, step=2, sides=7))
        pieces.append(cord(f"{name}-tail{sign}", knot + tail @ axes, thick, mat, bones, step=2, sides=7))
    r = thick * 1.75
    pieces.append((sculpt(name + "-knot", ellipsoid(tuple(knot), (r, r * 0.8, r * 0.9)), (tuple(knot - r * 1.6), tuple(knot + r * 1.6)), r / 7, mat), 70, bones))
    return pieces


def checked(n):
    """Black squares on a ground that takes the tint, a little uneven as if screened by hand."""
    where = n("ShaderNodeUVMap", uv_map="print").outputs[0]
    squares = n("ShaderNodeTexChecker", {"Vector": where, "Scale": 1 / 0.045, "Color1": (1, 1, 1, 1), "Color2": (0.012, 0.012, 0.016, 1)}).outputs[0]
    return n("ShaderNodeMix", {6: squares, 7: mottled(0.90, 7)(n), 0: 1.0}, data_type="RGBA", blend_type="MULTIPLY").outputs[2]


def checkered_shorts():
    cotton = material("cloth:primary", "#fff7e6", checked, rough=0.66, bump=weave(330, 0.0007))
    pink = material("cloth:secondary", "#ff3d8b", mottled(0.90, 8), rough=0.66, bump=weave(330, 0.0007))
    return knee_shorts(cotton, 0.09, pink, flat("cloth:rope", "#fdf6ea", 0.6), pink)


def wave_shorts():
    cotton = printed("cloth:waves", bpy.data.images.load(str(PRINTS / "wave-shorts.webp")), 0.45, 0.66, weave(330, 0.0007))
    lemon = material("cloth:secondary", "#ffd23f", mottled(0.90, 8), rough=0.66, bump=weave(330, 0.0007))
    return knee_shorts(cotton, 0.45, lemon, flat("cloth:rope", "#fdf6ea", 0.6))


# --- bikini --------------------------------------------------------------------------------------


NAVEL = (0.0, 0.550)


def shoulders(p):
    """The top of each arm, sinking into the real one before the elbow."""
    q = np.stack([np.abs(p[..., 0]), p[..., 1], p[..., 2]], -1)
    return deke.limb_field("L")(q) - 0.0025 + 0.030 * smooth(q[..., 0], 0.200, 0.265)


def midriff(p):
    """The belly a shirt hides. It draws in above the hips, so any waistband closes round the outside of it."""
    body = union(deke.torso_field(-0.004), ellipsoid((0, -0.026, 0.572), (0.226, 0.200, 0.120)), k=0.05)(p)
    whole = smin(body, shoulders(p), 0.05)
    z = p[..., 2]
    tuck = np.hypot(p[..., 0], p[..., 1] * 1.12) - np.interp(z, (0.40, 0.478, 0.505, 0.54, 0.60), (0.150, 0.176, 0.208, 0.262, 0.40))
    front = np.hypot(p[..., 0] - NAVEL[0], z - NAVEL[1]) + (p[..., 1] > 0)
    # Every navel orange has one.
    dimple = 0.030 * hump(front, 0.016) - 0.0095 * hump(front - 0.029, 0.0095)
    return -smin(-whole, -tuck, 0.03) + dimple


def seat(p):
    hips = union(ellipsoid((0, 0.004, 0.428), (0.200, 0.170, 0.105)), GUSSET, k=0.04)(p)
    stubs = mirror(tube([(0.100, 0, 0.42), (0.134, 0, 0.345), (0.151, 0, 0.245)], [0.108, 0.097, 0.066], k=0.03))(p)
    return smin(hips, stubs, 0.035)


def fruity(name="cloth:fruit"):
    return printed(name, bpy.data.images.load(str(PRINTS / "fruit-bikini.webp")), 0.18, 0.55, weave(330, 0.0006))


def round_print(p):
    """Print coordinates for a band round the trunk, upright at the front."""
    return np.stack([np.arctan2(p[:, 0], -p[:, 1]) * 0.72 / TAU + 0.085, p[:, 2] + 0.04], 1)


def bikini_top():
    """A bandeau with a flounce, halter strings, and the belly it leaves bare."""
    fruit, trim = fruity(), material("cloth:secondary", "#ffd23f", mottled(0.92, 9), rough=0.6, bump=weave(330, 0.0006))
    skin = sculpt("belly", midriff, ((-0.33, -0.25, 0.41), (0.33, 0.23, 0.90)), 0.0036, deke.peel())
    pieces = [(skin, 1900, TRUNK + ["armL", "armR"])]
    trunk = union(deke.torso_field(0.0), ellipsoid((0, -0.026, 0.572), (0.226, 0.200, 0.120)), k=0.05)
    # Two gentle cups, for the look of the thing.
    cups = lambda p: 0.016 * hump(np.hypot(np.abs(p[..., 0]) - 0.082, (p[..., 2] - 0.668) * 1.15), 0.062) * (p[..., 1] < 0)
    solid = lambda p: trunk(p) - cups(p) - 0.0015 * noise(p * 12 + 3)
    low = lambda p: 0.624 + 0.020 * hump(p[..., 0], 0.035) * (p[..., 1] < 0) - p[..., 2]
    high = lambda p: p[..., 2] - 0.704 + 0.028 * hump(p[..., 0], 0.040) * (p[..., 1] < 0) + 0.020 * smooth(p[..., 1], -0.06, 0.10)
    band = sculpt("bandeau", both(shell(solid, 0.0075), low, high, k=0.005), ((-0.27, -0.26, 0.60), (0.27, 0.23, 0.73)), 0.0032, fruit)
    print_on(band, round_print, 0.72)
    outer = grow(solid, 0.0075)
    pieces.append((band, plain(band, 1100), TRUNK))
    a = np.linspace(0, TAU, 220, endpoint=False)

    def rim(edge, lift):
        path = np.stack([0.21 * np.sin(a), -0.19 * np.cos(a), np.full(220, 0.66)], 1).astype(np.float32)
        for _ in range(8):
            path[:, 2] += edge(path) * lift
            path = snap(outer, path, 2)
        return path.astype(float)
    pieces.append(cord("top-edge", rim(high, -1), 0.0058, trim, TRUNK, True, 5, 5))
    pieces.append(cord("low-edge", rim(low, 1), 0.0058, trim, TRUNK, True, 5, 5))
    for sign in (1, -1):
        path = curve([(sign * 0.105, -0.40, 0.700), (sign * 0.112, -0.36, 0.735), (sign * 0.108, -0.30, 0.770), (sign * 0.094, -0.24, 0.805)], 40)
        path = surface(outer, path, (0, 1, 0))[0].astype(float)
        pieces.append(strap(f"halter{sign}", path, 0.0105, 0.0052, outer, 9, ["chest"], trim)[0])
    at, axes = frame_at(solid, 0, 0.672)
    return pieces + bow("bow", at + axes[2] * 0.020, axes, trim, 0.0090, ["chest"], 0.82)


def bikini_bottom():
    """High-waisted, tied at both hips, with a flounce."""
    fruit, trim = fruity(), material("cloth:secondary", "#ffd23f", mottled(0.92, 9), rough=0.6, bump=weave(330, 0.0006))
    room = ((-0.29, -0.23, 0.22), (0.29, 0.23, 0.55))
    skin = sculpt("hips", seat, room, 0.0036, deke.peel())
    pieces = [(skin, 1500, HIPS)]
    solid = lambda p: seat(p) - 0.0015 * noise(p * 12 + 8)
    leg = lambda p: 0.312 + 0.112 * smooth(np.abs(p[..., 0]), 0.030, 0.205) - p[..., 2]
    brief = sculpt("brief", both(shell(solid, 0.0085), leg, lambda p: p[..., 2] - 0.480, k=0.005), room, 0.0034, fruit)
    print_on(brief, round_print, 0.72)
    outer = grow(solid, 0.0085)
    pieces.append((brief, plain(brief, 1500), HIPS))
    a = np.linspace(0, TAU, 220, endpoint=False)
    waist = snap(outer, np.stack([0.21 * np.sin(a), -0.18 * np.cos(a), np.full(220, 0.470)], 1), 8)
    pieces.append(strap("waistband", waist, 0.0135, 0.0050, outer, 30, ["hips"], trim, closed=True)[0])
    # A frill over the hips, standing out in waves.
    turn, down = np.linspace(0, TAU, 480, endpoint=False)[None], np.linspace(0, 1, 26)[:, None]
    ring = snap(outer, np.stack([0.21 * np.sin(turn[0]), -0.18 * np.cos(turn[0]), np.full(480, 0.462)], 1).astype(np.float32), 8).astype(float)
    out = unit(ring * vec(1, 1, 0))
    flare = 0.004 + 0.040 * down ** 1.2 + 0.016 * down * np.sin(turn * 15) + 0.004 * down * np.sin(turn * 4 + 1)
    grid = ring[None] + out[None] * flare[..., None] - np.array([0, 0, 1.0]) * (0.078 * down * (1 + 0.05 * np.sin(turn * 15 + 1.2)))[..., None]
    grid = grid[::-1]
    wrap = np.linspace(0, 1, 481)[None] * 0.72 + 0.085
    pattern = np.stack(np.broadcast_arrays(wrap, 0.50 - 0.080 * down[::-1]), -1)
    pieces.append(cloth("frill", grid, (4, 60), HIPS, [fruit, trim, trim], True, 0.006, pattern=pattern, trim=1))
    for sign in (1, -1):
        at, axes = frame_at(outer, sign * 84, 0.470)
        pieces += bow(f"tie{sign}", at + axes[2] * 0.014, axes, trim, 0.0086, ["hips"], 0.95)
    return pieces


# --- lab coat ------------------------------------------------------------------------------------


LAB = Trunk((0.300, 0.36, 0.44, 0.52, 0.60, 0.68, 0.74, 0.775, 0.800, 0.822),
            (0.334, 0.322, 0.308, 0.306, 0.301, 0.290, 0.274, 0.250, 0.214, 0.170),
            (0.292, 0.284, 0.276, 0.279, 0.270, 0.252, 0.227, 0.203, 0.176, 0.145),
            (0.018, 0.015, 0.012, 0.010, 0.006, 0.004, 0.002, 0.002, 0.002, 0.002),
            lambda angle, z: 0.012 * np.sin(angle * 6 + 0.9) * smooth(z, 0.62, 0.32) + 0.003 * rumple(angle, z))


def lab_coat():
    """Worn open over whatever he was doing. Pens leak, the manuscript is ready."""
    white, inside = WHITE(), WHITE("cloth:lab-lining", "#dfe8ea")
    seam = flat("cloth:lab-seam", "#c3cfd3", 0.7)
    half = lambda z: np.interp(z, (0.30, 0.44, 0.55, 0.66, 0.74, 0.775, 0.79, 0.812), (0.168, 0.146, 0.130, 0.116, 0.114, 0.118, 0.124, 0.138))
    body = LAB.at(*open_front(LAB, half, lambda e: 0.318 - 0.010 * smooth(e, 0, 0.2) + 0.018 * np.exp(-(e / 0.012) ** 2), lambda e: 0.812 - 0.018 * np.exp(-(e / 0.022) ** 2)))
    pieces = [cloth("coat", body, (13, 46), FLAPS, [white, inside], False, 0.012, trim=0)]
    shape = union(LAB.field, sheath(COAT_ARM, 0.120), k=0.05)
    # A notched lapel, then a collar lying flat round the neck; below them only a turned edge.
    width = lambda g: np.interp(g, (0, 0.44, 0.52, 0.70, 0.86, 0.945, 0.965, 0.985, 1.02, 1.10, 1.25, 1.5), (0.012, 0.012, 0.022, 0.064, 0.096, 0.104, 0.060, 0.058, 0.096, 0.100, 0.094, 0.078))
    height = lambda a, g, w: 0.004 + 0.012 * smooth(a, 0, 0.18) + w * 0.022 * np.sin(math.pi * a ** 0.8)
    collar, edge, normals = turnover("lapel", *edges(body), shape, width, height, (6, 96), FLAPS, [white, inside], 0.010, smoothing=500)
    line = edge + normals * 0.0045
    pieces.append(adorn(collar, sweep("lapel-seam", relax(line, 4), 0.0016, seam, sides=5)))
    for sign in (1, -1):
        profile = [(0.025, 0.118), (0.09, 0.121), (0.16, 0.119), (0.215, 0.114), (0.262, 0.108), (0.300, 0.104), (0.322, 0.103), (0.333, 0.101), (0.336, 0.096), (0.328, 0.090), (0.27, 0.088)]
        lines = [0, 8, 18, 34, 52, 68, 80, 90, 99, 106, 112, 129]
        pieces.append(shirtsleeve("sleeve", sign, settled(COAT_ARM), profile, (lines, 20), mats=[white, inside], rows=lambda t, at: int(t > 0.8 and at[1] < 0.097), folds=0.0040, dome=0.3, worn=True))
    box2 = lambda w, t, r=0.010, drop=0.0: lambda q: rounded((w, t), r)(q + vec(0, drop, 0))

    def pocket(name, yaw, z, w, t, bones):
        bag = pad(name, LAB.field, yaw, z, box2(w, t, 0.012), 0.017, white, 220, bones, size=0.10)
        rim = outline_on(LAB.field, yaw, z, box2(w - 0.007, t - 0.007, 0.008))
        hem = outline_on(LAB.field, yaw, z + t - 0.012, box2(w - 0.003, 0.0012, 0.001))
        pieces.append(adorn((bag[0], (reduce(bag[0], 220),), bones), stitches(name + "-thread", rim, lambda p: LAB.field(p) - 0.0155, seam, closed=True), stitches(name + "-hem", hem, lambda p: LAB.field(p) - 0.0165, seam)))
    left, right = ["chest", "coatL"], ["chest", "coatR"]
    pocket("breast", 47, 0.622, 0.046, 0.044, left)
    pocket("side-left", 52, 0.430, 0.058, 0.054, left)
    pocket("side-right", -52, 0.430, 0.058, 0.054, right)

    # Three pens stand in the breast pocket, and the blue one has leaked.
    at, axes = frame_at(LAB.field, 47, 0.648)
    pens, thin = [], []
    for x, tint, lean, tall in ((-0.024, "#1f5fd0", 6, 0.056), (0.0, "#e23a2e", -4, 0.066), (0.024, "#1f9a58", 5, 0.050)):
        c, s = math.cos(math.radians(lean)), math.sin(math.radians(lean))
        spin = np.stack([axes[0] * c - axes[1] * s, axes[1] * c + axes[0] * s, axes[2]])
        shape_ = union(cone((0, -0.02, 0), (0, tall, 0), 0.0098, 0.0092), box((0.0, tall - 0.014, 0.0112), (0.0026, 0.020, 0.0020), 0.001), k=0.001)
        pens.append(placed("pen", shape_, ((-0.014, -0.034, -0.012), (0.014, tall + 0.013, 0.016)), 0.0015, flat("gloss:pen" + tint[1:], tint, 0.3), at + axes[0] * x + axes[2] * 0.013, spin))
        thin.append(reduce(pens[-1], 70))
    pieces.append(group("pens", pens, join("pens.low", thin), flat("gloss:pens", "#1f5fd0", 0.3), left))
    ink = flat("gloss:ink", "#2358c4", 0.45)
    blot = contour(lambda p: np.hypot(p[..., 0], p[..., 1]) - 0.62 - 0.16 * np.sin(5 * np.arctan2(p[..., 1], p[..., 0]) + 0.7) - 0.09 * np.sin(3 * np.arctan2(p[..., 1], p[..., 0])), 70)
    pieces[-2 - 2] = adorn(pieces[-2 - 2], lay("blot", blot, aim(43.5, 0.600, 0.016, 0.018), lambda p: LAB.field(p) - 0.0165, ink, 0.0012, 0.0004))

    # The paper itself, rolled up in the other pocket under a red ribbon.
    at, axes = frame_at(LAB.field, -56, 0.468)
    paper, ribbon = flat("cloth:paper", "#fff6df", 0.7), flat("gloss:ribbon", "#e23a2e", 0.4)
    c, s = math.cos(math.radians(-14)), math.sin(math.radians(-14))
    spin = np.stack([axes[0] * c - axes[1] * s, axes[1] * c + axes[0] * s, axes[2]])

    def roll(p):
        q, a = np.hypot(p[..., 0], p[..., 2]), np.arctan2(p[..., 2], p[..., 0])
        wound = 0.0050 * smooth(np.sin(q / 0.0050 * math.pi - a), 0.1, 0.8)
        return np.maximum(q - 0.0235, np.abs(p[..., 1] - 0.045) - 0.075 + wound) * 0.8
    size = ((-0.030, -0.035, -0.030), (0.030, 0.125, 0.030))
    scroll = [placed("paper", roll, size, 0.0018, paper, at + axes[2] * 0.014, spin), placed("tie", lambda p: np.hypot(np.hypot(p[..., 0], p[..., 2]) - 0.0235, (p[..., 1] - 0.062) * 0.5) - 0.0034, size, 0.0018, ribbon, at + axes[2] * 0.014, spin)]
    pieces.append(group("scroll", scroll, reduce(scroll[0], 260), flat("cloth:paper-low", "#fff6df", 0.7), right))

    pieces += emblem("badge", "round", aim(-46, 0.640, 0.036, 0.036), LAB.field, 8, right, light=20)
    spots = [frame_at(LAB.field, yaw, z) for yaw, z in ((33.5, 0.545), (34.5, 0.475), (35.5, 0.405))]
    button = flat("gloss:lab-button", "#eef3f4", 0.35)
    pieces.append(discs("buttons", [(at + axes[2] * 0.006, axes) for at, axes in spots], 0.0115, 0.0055, button, button, left))
    return pieces


# --- space suit ----------------------------------------------------------------------------------


def puffy(name, color):
    return material(name, color, mottled(0.90, 6), rough=0.58, bump=lambda n: (n("ShaderNodeTexNoise", {"Vector": coords(n), "Scale": 26.0, "Detail": 3.0}).outputs[0], 0.0035))


def shiny(name="gloss:suit-ring", color="#c9d3da"):
    return flat(name, color, 0.25, mottled(0.92, 10), coat=0.6)


def moon_suit():
    """Pressurised to the point of roundness, with a chest box of important buttons."""
    white, orange = puffy("cloth:primary", "#f4f5f1"), material("cloth:secondary", "#ff7a1c", mottled(0.90, 8), rough=0.6, bump=weave(300, 0.0006))
    ring = shiny()
    base = union(ellipsoid((0, 0.004, 0.560), (0.262, 0.226, 0.205)), ellipsoid((0, 0, 0.700), (0.232, 0.196, 0.140)), mirror(cone((0.10, 0, 0.735), (0.175, 0, 0.722), 0.118, 0.116)), k=0.05)
    seams = lambda p: 0.013 * hump(p[..., 2] - 0.512, 0.010) + 0.011 * hump(p[..., 2] - 0.740 + 0.10 * np.abs(p[..., 0]), 0.009) * (np.abs(p[..., 0]) < 0.24)
    solid = lambda p: base(p) + seams(p) - 0.0030 * noise(p * vec(9, 9, 7) + 4)
    room = ((-0.32, -0.27, 0.42), (0.32, 0.27, 0.88))
    # The shoulders stand higher than the collar: without this they bulge up through it.
    neck = lambda p: np.maximum(np.hypot(p[..., 0], p[..., 1] * 1.07) - 0.176, 0.785 - p[..., 2])
    body = sculpt("suit", cut(hide(solid, 0.446, 0.860), neck, k=0.006), room, 0.0044, white)
    outer = grow(solid, 0.008)
    pieces = [(body, stand_in("suit", cut(tub(lambda p: base(p) + seams(p), 0.446, 0.860), neck, k=0.006), room, 0.0065, 2400, white), TRUNK)]
    around = np.linspace(0, TAU, 160, endpoint=False)
    hoop = lambda rx, ry, z: np.stack([rx * np.sin(around), -ry * np.cos(around), np.full(160, z)], 1)
    pieces.append(cord("collar", hoop(0.182, 0.170, 0.806), 0.0210, ring, ["chest"], True, 7, 6))
    pieces.append(strap("belt", snap(outer, hoop(0.25, 0.22, 0.466), 8), 0.0200, 0.0110, outer, 34, TRUNK, orange, closed=True)[0])
    for sign in (1, -1):
        profile = [(0.020, 0.118), (0.060, 0.126), (0.105, 0.120), (0.122, 0.106), (0.139, 0.119), (0.175, 0.126), (0.205, 0.119), (0.221, 0.103), (0.237, 0.114), (0.268, 0.118), (0.292, 0.110),
                   (0.300, 0.098), (0.304, 0.108), (0.322, 0.108), (0.328, 0.099), (0.322, 0.088), (0.27, 0.084)]
        line = lambda t, at: 1 if (0.299 < at[0] < 0.3275 and at[1] > 0.0975) else 2 if (0.161 < at[0] < 0.193 and at[1] > 0.110) else 0
        chosen = np.unique(np.concatenate([[0, 6, 13], np.linspace(14, 129, 27).round().astype(int)]))
        pieces.append(shirtsleeve("sleeve", sign, settled(COAT_ARM), profile, (chosen, 18), mats=[white, ring, orange], rows=line, folds=0.0016, dome=0.3, worn=True))

    grey, dark = flat("gloss:panel", "#dfe5e8", 0.35, coat=0.5), flat("gloss:panel-face", "#3a4a58", 0.4)
    at, axes = frame_at(outer, 0, 0.640)
    at = at + axes[2] * 0.012
    case = lambda p: both(rounded((0.088, 0.058), 0.018), lambda q: np.abs(q[..., 2] - 0.006) - 0.026, k=0.012)(p)
    face = lambda p: both(rounded((0.074, 0.044), 0.010), lambda q: np.abs(q[..., 2] - 0.032) - 0.0030, k=0.002)(p)
    size = ((-0.10, -0.07, -0.026), (0.10, 0.07, 0.042))
    pieces.append((placed("case", case, size, 0.0026, grey, at, axes), 320, ["chest"]))
    pieces.append((placed("face", face, size, 0.0022, dark, at, axes), 90, ["chest"]))
    knobs = []
    for x, y, r, tint in ((0.048, 0.020, 0.0135, "#e23a2e"), (0.048, -0.018, 0.0135, "#ffc81f"), (0.014, -0.018, 0.0135, "#25b6b0")):
        knobs.append((placed("knob" + tint[1:], both(lambda p: np.hypot(p[..., 0], p[..., 1]) - r, lambda p: np.abs(p[..., 2]) - 0.0105, k=0.006), ((-0.018, -0.018, -0.014), (0.018, 0.018, 0.014)), 0.0016, flat("gloss:knob" + tint[1:], tint, 0.25, coat=0.6), at + np.array([x, y, 0.040]) @ axes, axes), 90, ["chest"]))
    pieces += knobs
    # The gauge reads citrus.
    middle = at + np.array([-0.036, 0.0, 0.0345]) @ axes
    dial = lambda points: (np.asarray(points)[:, :1] * 0.031 * axes[0] + np.asarray(points)[:, 1:2] * 0.031 * axes[1] + middle + axes[2] * 0.2, -axes[2])
    pieces += emblem("dial", "round", dial, lambda p: (p - middle.astype(np.float32)) @ axes[2].astype(np.float32), 8, ["chest"], light=18)
    for sign in (1, -1):
        hose = curve([tuple(at + np.array([sign * 0.050, -0.050, 0.004]) @ axes), tuple(at + np.array([sign * 0.066, -0.092, 0.022]) @ axes), (sign * 0.150, -0.232, 0.512), (sign * 0.226, -0.140, 0.516), (sign * 0.262, -0.020, 0.545), (sign * 0.240, 0.110, 0.600)], 120)
        push = np.maximum(0.017 - outer(hose.astype(np.float32)), 0)[:, None]
        hose[14:] += (gradient(outer, hose.astype(np.float32)) * push)[14:]
        hose = relax(hose, 6)
        ribs = 0.0135 + 0.0024 * np.sin(np.arange(120) * 1.35)
        high = sweep(f"hose{sign}", hose, ribs, flat("rubber:hose", "#ff7a1c", 0.5), sides=12)
        pieces.append((high, (sweep(f"hose{sign}.low", hose[np.linspace(0, 119, 15).round().astype(int)], 0.0145, flat("rubber:hose", "#ff7a1c", 0.5), sides=6),), ["chest"]))
    pieces += emblem("patch", "round", aim(180, 0.655, 0.090, 0.090), outer, 8, ["chest"])
    return pieces


def moon_trousers():
    """The other half of the suit, ballooning between its rings."""
    white, orange = puffy("cloth:primary", "#f4f5f1"), material("cloth:secondary", "#ff7a1c", mottled(0.90, 8), rough=0.6, bump=weave(300, 0.0006))
    ring = shiny()
    base = union(legs([(0.098, 0, 0.44), (0.142, -0.004, 0.33), (0.156, -0.006, 0.22), (0.164, -0.012, 0.105)], [0.122, 0.131, 0.128, 0.126]), ellipsoid((0, 0.008, 0.445), (0.218, 0.186, 0.114)), k=0.040)
    pleats = lambda p: 0.016 * (hump(p[..., 2] - 0.292, 0.011) + hump(p[..., 2] - 0.198, 0.011)) + 0.012 * smooth(p[..., 2], 0.135, 0.108)
    solid = lambda p: base(p) + pleats(p) - 0.0030 * noise(p * vec(9, 9, 7) + 2)
    room = ((-0.34, -0.24, 0.07), (0.34, 0.24, 0.52))
    body = sculpt("trousers", hide(solid, 0.090, 0.502), room, 0.0044, white)
    outer = grow(solid, 0.008)
    pieces = [(body, stand_in("trousers", tub(lambda p: base(p) + pleats(p), 0.090, 0.502), room, 0.0065, 3000, white), LEGS)]
    for sign in (1, -1):
        bones = ["hips", f"thigh{'L' if sign > 0 else 'R'}", f"shin{'L' if sign > 0 else 'R'}"]
        pieces.append(strap(f"cuff{sign}", leg_ring(outer, sign, 0.108, 0.13, 0.164), 0.0150, 0.0110, outer, 24, bones, ring, closed=True)[0])
        pieces.append(strap(f"band{sign}", leg_ring(outer, sign, 0.245, 0.14, 0.154), 0.0150, 0.0050, outer, 24, bones, orange, closed=True)[0])
    a = np.linspace(0, TAU, 150, endpoint=False)
    waist = snap(outer, np.stack([0.22 * np.sin(a), -0.18 * np.cos(a), np.full(150, 0.462)], 1), 8)
    pieces.append(strap("waistband", waist, 0.0170, 0.0080, outer, 30, ["hips"], ring, closed=True)[0])
    return pieces


def bare(name, make):
    """wear() for clothes that bring his skin along. Their menu picture leaves it out: only on him has it a peel colour."""
    def publish():
        pieces = make()
        deke.dress(name, pieces, 1024)
        if deke.dress is DRESS:  # preview.py swaps dress() to catch the pieces unpublished
            card(name, [high for high, _, _ in pieces if not high.data.materials[0].name.startswith("peel:")])
    return publish


TARGETS = {
    "checkered-shorts": wear("checkered-shorts", checkered_shorts, 1024),
    "wave-shorts": wear("wave-shorts", wave_shorts, 1024),
    "bikini-top": bare("bikini-top", bikini_top),
    "bikini-bottom": bare("bikini-bottom", bikini_bottom),
    "lab-coat": wear("lab-coat", lab_coat, 1024, view=(16, 8)),
    "moon-suit": wear("moon-suit", moon_suit, 1024),
    "moon-trousers": wear("moon-trousers", moon_trousers, 768),
}
