"""Undergrowth for the shore: a bush, grass, flowering leaves and a branch heavy with oranges."""
from land import canopy_green, knobbly, leafy, puffs
from pickups import peel_skin
from propkit import *


def tropic_leaves(atlas):
    leaf_part(atlas, "broad-leaf", 0.62, 0.155, "#5fa324", "#93c83a", "#2f6b1c", "#b9dd62", weight=1.4, rows=5, veins=8.0, cup=0.45)
    leaf_part(atlas, "citrus-leaf", 0.42, 0.105, "#6d9c22", "#a8bb35", "#3b6a1a", "#c9d765", weight=1.4, rows=5, veins=6.0, cup=0.40)


def rosette(key, size, rings, base=(0, 0, 0.06), seed=1):
    """Leaves in rings: (count, start angle, end angle, scale)."""
    rng = np.random.default_rng(seed)
    pieces = []
    for k, (count, start, end, scale) in enumerate(rings):
        for i in range(count):
            a = 360 * (i + 0.5 * (k % 2)) / count + rng.uniform(-9, 9)
            spot = np.array(base) + np.array([math.cos(math.radians(a)) * 0.05, math.sin(math.radians(a)) * 0.05, 0.03 * k])
            pieces.append((key, arch(size, a, start + rng.uniform(-8, 8), end + rng.uniform(-14, 14), scale * rng.uniform(0.88, 1.10), rng.uniform(-16, 16), rng.uniform(-14, 14), tuple(spot))))
    return pieces


def flower_part(atlas):
    """A white five-petalled bloom with a yellow throat, opening along +z."""
    petal = paint("cloth:petal", "#fffaf0", over(tone(0, 0.42, 0.10, 0.95), "#ffc21f"), over(tone(0, 0.20, 0.0, 0.8), "#ee8d10"), over(tone(1, 0.4, 1.0, 0.35), "#e6d9d4"), rough=0.5)

    def bloom(rows, angles, size=1.0):
        t, a = np.meshgrid(rows, angles, indexing="ij")
        lobe = np.abs(np.cos(a * 2.5)) ** 0.42
        r = 0.115 * size * t * (0.36 + 0.64 * lobe)
        z = 0.030 * t ** 0.6 + 0.022 * np.sin(math.pi * t) * lobe - 0.018 * t ** 3
        return np.stack([np.cos(a) * r, np.sin(a) * r, z], -1), t, 1 - lobe
    grid, t, gap = bloom(np.linspace(0.002, 1, 40), np.arange(200) * 2 * math.pi / 200)
    high = toned(sheet("bloom", grid[:, ::1], petal, True), t.ravel(), gap.ravel())
    low = sheet("bloom.low", bloom(np.array([0.002, 0.55, 1.0]), np.arange(20) * 2 * math.pi / 20, 0.97)[0], petal, True)
    for obj in (high, low):
        if np.mean([f.normal.z for f in obj.data.polygons]) < 0:
            obj.data.flip_normals()
    atlas.part("bloom", high, low, 1.8)


def flower_bush(atlas):
    flower_part(atlas)
    rings = [(9, 14, -38, 1.0), (8, 40, -22, 0.96), (6, 62, 2, 0.86), (3, 80, 40, 0.66)]

    def together():
        rng = np.random.default_rng(6)
        pieces = rosette("broad-leaf", 0.62, rings, (0, 0, 0.10), 3) + rosette("broad-leaf", 0.62, [(6, 24, -40, 0.72), (4, 58, -4, 0.62)], (0.42, -0.16, 0.05), 5) + rosette("broad-leaf", 0.62, [(6, 24, -40, 0.70), (4, 58, -4, 0.60)], (-0.40, 0.08, 0.05), 8)
        for a, r, z in ((-95, 0.30, 0.50), (-40, 0.36, 0.42), (-150, 0.42, 0.40), (30, 0.34, 0.46), (110, 0.32, 0.47), (-70, 0.12, 0.62), (-62, 0.56, 0.27)):
            t = math.radians(a)
            tilt = 28 + 46 * r
            pieces.append(("bloom", then(at(rot=(0, tilt, 0), scale=rng.uniform(0.95, 1.2)), at(rot=(0, 0, a)), at(math.cos(t) * r, math.sin(t) * r, z))))
        atlas.prop("flower-bush", *pieces)
        atlas.prop("flower-bush-far", *rosette("broad-leaf", 0.62, [(5, 18, -34, 1.12), (4, 52, -8, 1.0)], (0, 0, 0.10), 3), *[p for p in pieces if p[0] == "bloom"][:3])
    atlas.after("flower-bush", together)


def citrus_branch(atlas):
    """Ripe fruit in a crown of leaves, to push in from the edge of a view."""
    orange = peel_skin("orange", "#ff9a16", 0.30, 0.45)
    high = sculpt("orange", warp(ellipsoid((0, 0, 0), (0.170, 0.170, 0.160)), 0.004, 14), ((-0.19,) * 3, (0.19,) * 3), 0.0055, orange)
    low = lathe("orange.low", [(math.sin(t) * 0.172, -math.cos(t) * 0.162) for t in np.linspace(0, math.pi, 8)], orange, 13)
    atlas.part("orange", high, low, 1.3)
    bark = wood("wood:twig", "#8a6a3a", "#553c1c", "#b99a5c", scale=12, depth=0.006)
    path = curve([(0, 0.45, -0.06), (0.03, 0.20, 0.04), (0, 0.0, 0.10), (0.02, -0.12, 0.13)], 20)
    atlas.part("branch", sweep("branch", path, np.linspace(0.034, 0.018, 20), bark, sides=14), sweep("branch.low", path[::6], np.linspace(0.036, 0.020, 4), bark, sides=5), 0.7)

    def together():
        pieces = ["branch", ("orange", at(0.17, -0.20, 0.10)), ("orange", at(-0.16, -0.15, 0.06, scale=0.90)), ("orange", at(0.03, -0.12, 0.36, scale=0.86))]
        pieces += rosette("citrus-leaf", 0.42, [(9, 6, -46, 1.05), (8, 34, -26, 1.0), (6, 58, 0, 0.92), (3, 78, 30, 0.7)], (0, 0.04, 0.16), 12)
        pieces += rosette("citrus-leaf", 0.42, [(5, 20, -36, 0.8), (3, 60, 4, 0.7)], (0.02, 0.34, 0.03), 15)
        atlas.prop("citrus-branch", *pieces)
    atlas.after("citrus-branch", together)


def bush(atlas):
    balls = knobbly(puffs((0, 0, 0.18), (0.95, 0.85, 0.80), 11, (0.30, 0.46), 21), 5, (0.13, 0.22), 21)
    leafy(atlas, "bush", balls, canopy_green(), 0.135, 7000, 900, 1.0, 21, cell=0.032, core=[ellipsoid((0, 0, 0.2), (0.75, 0.68, 0.62))])
    atlas.after("bush", lambda: (atlas.prop("bush", "bush"), atlas.far("bush", 150)))


def grass(atlas):
    blade = paint("leaf:blade", "#8fae34", over(rising(0.25, 0.0, amount=0.85), "#4f7424"), over(rising(0.30, 0.5, amount=0.7), "#d2d06a"), over(cloud(30, 0.45, 0.65, (1, 1, 0.1), amount=0.4), "#688f28"), rough=0.6)
    strip = lambda rows, cols, s=1.0: np.array([[(0.022 * u * (1 - t) ** 0.7 * s + 0.0005 * u, 0.008 * u * u, 0.5 * t) for u in cols] for t in rows])[:, ::-1]
    atlas.part("blade", sheet("blade", strip(np.linspace(0, 1, 40), np.linspace(-1, 1, 11)), blade), sheet("blade.low", strip((0, 0.4, 0.75, 0.995), (-1, 1), 0.96), blade), 1.0)

    def together():
        rng = np.random.default_rng(4)
        pieces = []
        for i in range(22):
            a, r = i * 137.5 + rng.uniform(-20, 20), 0.13 * math.sqrt((i + 0.5) / 22)
            t = math.radians(a)
            pieces.append(("blade", arch(0.5, a, rng.uniform(66, 88), rng.uniform(-5, 50), rng.uniform(0.7, 1.15), 0, rng.uniform(-20, 20), (math.cos(t) * r, math.sin(t) * r, -0.02))))
        atlas.prop("grass-tuft", *pieces)
    atlas.after("grass-tuft", together)


MAKERS = {"flowers": (flower_bush, None), "citrus": (citrus_branch, None), "bush": (bush, None), "grass": (grass, None)}
ALWAYS = [tropic_leaves]
