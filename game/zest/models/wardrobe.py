"""Everything Deke can wear. Each maker returns pieces: (mesh, triangle budget, bones it may follow)."""
from kit import *
import deke
from craft import citrus, smooth

TORSO = ["chest", "armL", "armR", "foreL", "foreR"]


def rounded(half, corner, middle=(0, 0)):
    """2D rounded rectangle in the front view."""
    def field(u, w):
        a, b = np.abs(u - middle[0]) - half[0] + corner, np.abs(w - middle[1]) - half[1] + corner
        return np.hypot(np.maximum(a, 0), np.maximum(b, 0)) + np.minimum(np.maximum(a, b), 0) - corner
    return field


# --- eyewear -----------------------------------------------------------------------------------

def shades(frame="#17130f"):
    """Chunky dark frames with a slice of sunset in the lenses."""
    front = lambda p: -0.372 + 0.75 * p[..., 0] ** 2
    lens2d = rounded((0.101, 0.073), 0.060, (0.131, 1.112))

    def lens_shape(p, extra=0.0):
        u, w = np.abs(p[..., 0]), p[..., 2]
        taper = 1 - 1.5 * (w - 1.112)
        return lens2d(0.128 + (u - 0.128) * taper, w) - extra

    def frame_field(p):
        flat = lens_shape(p, 0.0185)
        bridge = np.maximum(np.abs(p[..., 2] - 1.143) - 0.0135, np.abs(p[..., 0]) - 0.05)
        corner = np.hypot(np.abs(p[..., 0]) - 0.232, (p[..., 2] - 1.166) * 1.2) - 0.021
        outline = smin(smin(flat, bridge, 0.022), corner, 0.02)
        outline = -smin(-outline, lens_shape(p, -0.001), 0.007)
        depth = np.abs(p[..., 1] - front(p)) - 0.0125
        return -smin(-outline, -depth, 0.010)

    def temples(p):
        q = np.stack([np.abs(p[..., 0]), p[..., 1], p[..., 2]], -1)
        path = tube([(0.238, -0.322, 1.160), (0.318, -0.185, 1.156), (0.352, -0.02, 1.146), (0.345, 0.07, 1.120)], [0.0165, 0.0155, 0.0145, 0.012], k=0.01)
        squash = np.stack([q[..., 0], q[..., 1], 1.150 + (q[..., 2] - 1.150) * 0.78], -1)
        return path(squash)

    plastic = material("gloss:frame", frame, rough=0.24, coat=0.7)
    field = lambda p: smin(frame_field(p), temples(p), 0.008)
    pieces = [(sculpt("frame", field, ((-0.38, -0.40, 1.02), (0.38, 0.10, 1.20)), 0.0034, plastic), 3600, ["head"])]

    def dusk(n):
        height = n("ShaderNodeSeparateXYZ", {0: n("ShaderNodeTexCoord").outputs["Object"]}).outputs[2]
        value = n.math("MULTIPLY", n.math("SUBTRACT", height, 1.040), 6.6)
        return n.ramp(value, (0.0, (0.10, 0.055, 0.035)), (0.36, (0.16, 0.075, 0.04)), (0.43, (0.95, 0.36, 0.07)), (0.52, (0.62, 0.22, 0.09)), (0.72, (0.20, 0.12, 0.12)), (1.0, (0.07, 0.07, 0.11)))
    glass = material("lens:lens", "#ffffff", dusk, rough=0.06, coat=1.0)

    def lens(p):
        depth = np.abs(p[..., 1] - front(p) + 0.002 + 0.10 * np.clip(-lens_shape(p), 0, 0.06)) - 0.004
        return np.maximum(lens_shape(p, 0.002), depth)
    pieces.append((sculpt("lens", lens, ((-0.26, -0.40, 1.02), (0.26, -0.30, 1.20)), 0.0034, glass), 900, ["head"]))
    steel = material("metal:steel", "#d9d6cf", rough=0.25, metal=1.0)
    for sign in (1, -1):
        for lift in (0.0085, -0.0085):
            x, z = sign * 0.236, 1.168 + lift
            y = -0.372 + 0.75 * x * x - 0.0135
            pieces.append((sculpt("rivet", ellipsoid((x, y, z), (0.0075, 0.003, 0.0045)), ((x - 0.01, y - 0.006, z - 0.008), (x + 0.01, y + 0.006, z + 0.008)), 0.0012, steel), 60, ["head"]))
    return pieces


# --- jackets -----------------------------------------------------------------------------------

HEIGHTS = (0.40, 0.455, 0.52, 0.60, 0.70, 0.765, 0.800, 0.835, 0.870, 0.905)


def coat_shape(p, extra=0.0):
    """An A-line shell that opens into a wide collar."""
    z = p[..., 2]
    rx = np.interp(z, HEIGHTS, (0.375, 0.362, 0.335, 0.302, 0.262, 0.228, 0.236, 0.292, 0.362, 0.395)) + extra
    ry = np.interp(z, HEIGHTS, (0.330, 0.312, 0.280, 0.246, 0.212, 0.192, 0.204, 0.256, 0.316, 0.342)) + extra
    cy = np.interp(z, HEIGHTS, (0.050, 0.045, 0.030, 0.015, 0.004, 0.0, 0.004, 0.018, 0.034, 0.042))
    ripple = 0.010 * np.sin(np.arctan2(p[..., 1] - cy, p[..., 0]) * 7 + 0.6) * smooth(z, 0.62, 0.42)
    k = np.sqrt((p[..., 0] / rx) ** 2 + ((p[..., 1] - cy) / ry) ** 2)
    return (k - 1) * np.minimum(rx, ry) * 0.92 - ripple


def opening(z):
    return np.interp(z, HEIGHTS, (0.200, 0.190, 0.168, 0.142, 0.118, 0.116, 0.136, 0.196, 0.262, 0.30))


def peel_jacket():
    """Citrus peel outside, lime pith inside, cream zip along every edge."""
    sleeve = mirror(tube([(0.12, 0.0, 0.735), (0.245, 0.0, 0.695), (0.372, 0.0, 0.560)], [0.118, 0.129, 0.130], k=0.03))
    arm_end = mirror(plane((0.360, 0, 0.572), (0.70, 0, -0.72)))
    body = lambda p: coat_shape(p)
    solid = union(body, sleeve, k=0.035)
    hollow = lambda p: smin(coat_shape(p, -0.013), sleeve(p) + 0.013, 0.035)
    gap = lambda p: np.maximum(np.abs(p[..., 0]) - opening(p[..., 2]), p[..., 1] - 0.0)
    hem = lambda p: 0.455 + 0.035 * np.clip(-p[..., 1] * 3, -0.4, 1) - p[..., 2]
    collar = lambda p: p[..., 2] - (0.868 + 0.030 * np.cos(np.arctan2(p[..., 0], p[..., 1] + 0.02)))
    limits = lambda p: np.maximum(np.maximum(-gap(p), np.maximum(hem(p), collar(p))), np.where(coat_shape(p) > 0.004, arm_end(p), -1))
    skin_side = lambda p: np.maximum(np.maximum(solid(p), -hollow(p) + 0.0035), limits(p))
    pith_side = lambda p: np.maximum(np.maximum(solid(p) + 0.0095, -hollow(p) - 0.0080), limits(p) + 0.0015)
    bounds = ((-0.47, -0.32, 0.40), (0.47, 0.38, 0.92))
    rind = material("peel:jacket", "#ffa308", deke.peel_color, rough=0.40, bump=pebbles(30, 0.009), coat=0.25)
    lining = material("cloth:lining", "#a5d03c", mottled(0.80, 6), rough=0.6, bump=weave(260, 0.0008))
    zipper = material("cloth:zip", "#f3e6cf", mottled(0.93, 30), rough=0.5)
    steel = material("metal:zip", "#d8c9a8", rough=0.35, metal=0.8)
    pieces = [(sculpt("peel", skin_side, bounds, 0.0042, rind), 11000, TORSO + ["coatL", "coatR", "coatB"]),
              (sculpt("lining", pith_side, bounds, 0.0042, lining), 8000, TORSO + ["coatL", "coatR", "coatB"])]
    coat = ["chest", "coatL", "coatR", "coatB"]

    # One zip runs up the left front, round the collar and down the right.
    def edge(sign, z):
        x = sign * opening(z)
        probe = np.stack([x, np.full_like(x, -0.5), z], -1)
        hits, _ = surface(lambda p: coat_shape(p, -0.006), probe, (0, 1, 0), 0.6)
        return hits
    heights = np.linspace(0.490, 0.885, 60)
    rim = [(0.30 * math.sin(a), 0.03 - 0.28 * math.cos(a)) for a in np.linspace(0.86, 2 * math.pi - 0.86, 90)]
    rim = np.array([(x, y, 0.868 + 0.030 * math.cos(math.atan2(x, y + 0.02))) for x, y in rim])
    for _ in range(6):
        rim = snap(lambda p: coat_shape(p, -0.006), rim, 2)
        rim[:, 2] = 0.868 + 0.030 * np.cos(np.arctan2(rim[:, 0], rim[:, 1] + 0.02))
    left, right = edge(1.0, heights[:-3]), edge(-1.0, heights[:-3])
    front = np.concatenate([left, rim, right[::-1]])
    around = [(0.33 * math.sin(a), 0.03 - 0.28 * math.cos(a)) for a in np.linspace(0.52, 2 * math.pi - 0.52, 120)]
    skirt = np.array([(x, y, 0.47) for x, y in around])
    for _ in range(8):
        skirt = snap(lambda p: coat_shape(p, -0.006), skirt, 2)
        skirt[:, 2] = 0.455 + 0.035 * np.clip(-skirt[:, 1] * 3, -0.4, 1)
    skirt = np.concatenate([left[:1], skirt, right[:1]])
    for name, path in (("zip", front), ("hem", skirt)):
        steps = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))])
        count = int(steps[-1] / 0.0026)
        even = np.stack([np.interp(np.linspace(0, steps[-1], count), steps, path[:, i]) for i in range(3)], 1)
        for _ in range(3):
            even[1:-1] = (even[:-2] + even[1:-1] * 2 + even[2:]) / 4
        teeth = 0.0074 + 0.0026 * (np.sin(np.arange(count) * 0.0026 / 0.0135 * 2 * math.pi) > -0.1)
        pieces.append((sweep(name, even, teeth, zipper, sides=8), (sweep(name + ".low", even[::6], 0.0092, zipper, sides=6),), coat))
    for sign in (1, -1):
        cuff = np.array([(sign * (0.360 + 0.129 * 0.72 * math.cos(a)), 0.129 * math.sin(a), 0.572 + 0.129 * 0.70 * math.cos(a)) for a in np.linspace(0, 2 * math.pi, 48, endpoint=False)])
        pieces.append((sweep("cuff", cuff, 0.0115, lining, sides=8, closed=True), 100000, ["armL", "foreL"] if sign > 0 else ["armR", "foreR"]))
    pull = left[0] + np.array([0.004, -0.016, -0.012])
    pieces.append((sculpt("pull", union(torus(tuple(pull + np.array([0, 0, -0.030])), 0.0125, 0.0042, (90, 0, 0)), box(tuple(pull), (0.0085, 0.0045, 0.013), 0.003), k=0.004),
                          (tuple(pull - 0.055), tuple(pull + 0.03)), 0.0017, steel), 260, ["coatL"]))

    def back(points):
        return np.stack([points[:, 0] * -0.115, np.full(len(points), 0.6), 0.620 + points[:, 1] * 0.100], 1), (0, -1, 0)

    def panel(sign):
        def place(points):
            turn = rotation(z=sign * 52)
            flat = np.stack([points[:, 0] * 0.072, np.full(len(points), -0.6), 0.555 + points[:, 1] * 0.060], 1) @ turn.T
            return flat, turn @ np.array([0, 1.0, 0])
        return place
    shape = lambda p: coat_shape(p)
    pieces += [(o, 100000, ["chest", "coatB"]) for o in citrus("badge", "round", back, shape, 8)]
    for sign, bone in ((1, "coatL"), (-1, "coatR")):
        pieces += [(o, 100000, ["chest", bone]) for o in citrus(f"patch{sign}", "half", panel(sign), shape, 3)]
    return pieces


def coat_limit(bone, p):
    if bone[:3] not in ("arm", "for"):
        return 1.0
    outside = np.clip((coat_shape(p) - 0.006) / 0.070, 0, 1)
    return outside ** 2 * (3 - 2 * outside) + 1e-4


LIMITS = {"peel-jacket": coat_limit}
WEAR = {"shades": (shades, 512), "peel-jacket": (peel_jacket, 1024)}
