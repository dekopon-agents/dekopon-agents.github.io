"""Yangzest's own set: split limestone, the red lock, a pagoda, a footbridge and the orange terraces."""
from land import canopy_green, leafy, puffs, knobbly, rough_stone, slabs
from propkit import *

RED, DARK, LIGHT = "#c8321f", "#7a1710", "#ec6a45"


def limestone():
    return paint("stone:karst", "#a9aaa0", over(cloud(1.3, 0.42, 0.62, (1, 1, 0.10), warp=0.7, amount=0.70), "#7f837e"), over(cloud(3.4, 0.50, 0.64, (1, 1, 0.08), warp=0.6, amount=0.55), "#cfccbd"),
                 over(cloud(5.0, 0.58, 0.68, (1, 1, 0.07), warp=0.4, amount=0.45), "#8d7a63"), over(edge(0.512, 0.56, 0.65), "#dedbcb"), over(edge(0.488, 0.43, 0.9), "#4c524e"), over(cloud(24, 0.60, 0.74, amount=0.25), "#6d716b"),
                 over(facing(0.42, 0.86, amount=0.85), "#6f8c3c"), over(both_masks(facing(0.55, 0.95), cloud(5, 0.45, 0.62)), "#9db04a"), rough=0.82, bump=grit(9, 0.04, 5.0))


def lacquer(name="wood:lacquer", axis=2, scale=3.0):
    return wood(name, RED, DARK, LIGHT, axis=axis, scale=scale, depth=0.018, rough=0.42)


def tiles():
    return paint("gloss:tiles", "#d99a2b", over(cloud(3, 0.42, 0.66, amount=0.5), "#f0bd4c"), over(edge(0.488, 0.44, 0.9), "#8a5212"), over(facing(0.2, -0.5, amount=0.9), "#7a2a18"), rough=0.35, coat=0.5)


def boulders(atlas):
    """Upright slabs split from each other, which the garden stacks into cliffs. About a metre across at size 1."""
    clusters = (((0, 0, 0.44, 1.95), (0.46, 0.12, 0.36, 1.30), (-0.44, -0.10, 0.38, 1.55), (0.12, -0.42, 0.34, 1.05), (-0.16, 0.42, 0.36, 1.20)),
                ((0, 0, 0.50, 1.30), (0.50, -0.12, 0.38, 0.92), (-0.48, 0.14, 0.42, 1.05), (0.06, 0.46, 0.36, 0.78)),
                ((-0.24, 0, 0.42, 2.35), (0.30, 0.10, 0.44, 1.75), (0.02, -0.42, 0.36, 1.25), (0.66, -0.12, 0.30, 0.95)))
    for i, cells in enumerate(clusters, 1):
        lumps = []
        for j, (x, y, r, tall) in enumerate(cells):
            lump = slabs((r, r * 0.86, tall * 0.62 + 0.15), 210 + i * 10 + j, 16, 0.90, 0.05)
            lumps.append(lambda p, lump=lump, c=vec(x, y, tall * 0.38 - 0.15): lump(p - c))
        rock = rough_stone(union(*lumps, k=0.03), 60 + i, 0.045, 0.06, 6, 0.95)
        high = max(c[3] for c in cells) + 0.15
        name = f"boulder-karst-{i}"
        solid(atlas, name, both(rock, plane((0, 0, -0.3), (0, 0, -1))), ((-1.05, -1.0, -0.35), (1.15, 1.0, high)), 0.024, limestone(), 420, weight=1.0)
        atlas.after(name, lambda name=name: (atlas.prop(name, name), atlas.far(name, 90)))


HINGE, LEAF = 7.4, 6.9


def lock(atlas):
    """A gate leaf that hangs from the origin toward +x, and the tower it hangs on."""
    timber, across = lacquer(), lacquer("wood:lacquer-x", 0)
    iron = paint("metal:strap", "#3c3a3c", over(cloud(6, 0.45, 0.65, amount=0.5), "#565054"), over(edge(0.512, 0.56, 0.7), "#8d858a"), rough=0.5)
    gold = paint("gloss:stud", "#e6ab34", over(edge(0.488, 0.44, 0.8), "#8a5212"), rough=0.3, coat=0.6)
    skin = box((LEAF / 2, 0, 2.2), (LEAF / 2, 0.13, 3.7), 0.03)
    planks = lambda p: skin(p) + 0.05 * np.exp(-((((p[..., 0] / 0.69 + 0.5) % 1) - 0.5) / 0.05) ** 2)
    solid(atlas, "leaf", planks, ((-0.1, -0.2, -1.6), (LEAF + 0.1, 0.2, 6.0)), 0.035, timber, 80, weight=0.8)
    for z in (-0.6, 2.1, 5.2):
        solid(atlas, "leaf", box((LEAF / 2, 0, z), (LEAF / 2 + 0.06, 0.26, 0.24), 0.05), ((-0.2, -0.35, z - 0.35), (LEAF + 0.2, 0.35, z + 0.35)), 0.035, across, 60, weight=0.5)
    for x in (0.20, LEAF - 0.20):
        solid(atlas, "leaf", box((x, 0, 2.2), (0.24, 0.24, 3.85), 0.05), ((x - 0.35, -0.35, -1.8), (x + 0.35, 0.35, 6.2)), 0.035, timber, 60, weight=0.4)
    for side in (-1, 1):
        for z in (-0.6, 2.1, 5.2):
            for x in (1.4, 3.45, 5.5):
                ball = lambda n, m: lathe(n, [(0.0, 0.16), (0.13, 0.12), (0.20, 0.0)], gold, m)
                for piece in (high := ball("stud", 20), low := ball("stud.low", 6)):
                    moved(piece, lambda p, x=x, z=z, side=side: np.stack([p[:, 0] + x, side * (p[:, 2] + 0.25), p[:, 1] * -side + z], 1))
                atlas.part("leaf", high, low, 0.25)
    stone = box((0, 0, -1.0), (1.25, 1.25, 2.6), 0.12)
    solid(atlas, "tower", rough_stone(stone, 7, 0.03, 0.03, 4, 0.8), ((-1.45, -1.45, -3.7), (1.45, 1.45, 1.75)), 0.04, limestone(), 120, weight=0.5)
    shaft = lambda p: box((0, 0, 4.9), (0.86, 0.86, 3.4), 0.06)(p) + 0.05 * np.exp(-((((p[..., 2] / 1.2) % 1) - 0.5) / 0.05) ** 2)
    solid(atlas, "tower", shaft, ((-1, -1, 1.4), (1, 1, 8.4)), 0.035, timber, 60, weight=0.7)
    for z, r, h in ((1.75, 1.05, 0.16), (7.6, 1.08, 0.18), (8.25, 1.28, 0.16)):
        solid(atlas, "tower", box((0, 0, z), (r, r, h), 0.05), ((-r - 0.1, -r - 0.1, z - h - 0.1), (r + 0.1, r + 0.1, z + h + 0.1)), 0.03, gold if z == 7.6 else timber, 72, weight=0.35)
    roof(atlas, "tower", 8.4, 1.95, 0.42, 1.35)
    atlas.part("tower", *spun("knob", rounded([(0.0, 9.55), (0.34, 9.6), (0.42, 9.95), (0.20, 10.25), (0.0, 10.7)], 0.05), gold, 10), 0.4)
    atlas.after("lock-leaf", lambda: atlas.prop("lock-leaf", "leaf"))
    atlas.after("lock-tower", lambda: (atlas.prop("lock-tower", "tower"), atlas.far("lock-tower", 140)))


def roof(atlas, key, z, wide, top, tall, weight=0.7):
    """A square roof that sweeps up at its four corners."""
    def grid(rows, cols):
        out = []
        for u in np.linspace(0, 1, rows):
            a = np.arange(cols) * 2 * math.pi / cols + math.pi / 4
            c, s = np.cos(a), np.sin(a)
            square = 1 / np.maximum(np.abs(c), np.abs(s))
            corner = np.clip((square - 1) / (math.sqrt(2) - 1), 0, 1) ** 2.2
            r = (wide + (top - wide) * u ** 0.72) * square * (1 + 0.05 * corner * (1 - u))
            out.append(np.stack([c * r, s * r, z + tall * u ** 1.55 + 0.20 * wide * corner * (1 - u) ** 2.2], 1))
        # And the underside, from the middle out to the eaves.
        lip = out[0]
        return [lip * (0.45, 0.45, 1) + (0, 0, 0.10 * tall), lip - (0, 0, 0.10 + 0.02 * wide)] + out
    mat, inside = tiles(), lambda c: c - (0, 0, z - 0.2)
    ridged = [row * 1.0 for row in grid(26, 192)]
    for row in ridged[2:]:
        a = np.arctan2(row[:, 1], row[:, 0])
        row[:, 2] += 0.022 * wide * np.abs(np.sin(a * 22))
    high = lofted("roof", ridged, mat, inside, caps=(None, (0, 0, z + tall)))
    low = lofted("roof.low", grid(5, 16), mat, inside, caps=(None, (0, 0, z + tall)))
    atlas.part(key, high, low, weight)


def pagoda(atlas):
    """Five storeys, 21 m tall, each a little smaller than the one it stands on."""
    timber = lacquer("wood:pagoda", 2, 1.4)
    pale = paint("wood:screen", "#f3dfae", over(cloud(3, 0.45, 0.66, amount=0.4), "#e2bd76"), rough=0.6)
    gold = paint("gloss:spire", "#f2bd3f", over(edge(0.488, 0.44, 0.8), "#8a5212"), rough=0.3, coat=0.6)
    solid(atlas, "pagoda", rough_stone(box((0, 0, 0.1), (5.2, 5.2, 0.9), 0.1), 5, 0.04, 0.03, 4), ((-5.5, -5.5, -0.9), (5.5, 5.5, 1.2)), 0.10, limestone(), 40, weight=0.25)
    z, wide, tall = 1.0, 3.9, 3.0
    for storey in range(5):
        wall = box((0, 0, z + tall / 2), (wide - 0.35, wide - 0.35, tall / 2), 0.04)
        solid(atlas, "pagoda", wall, ((-wide, -wide, z - 0.1), (wide, wide, z + tall + 0.1)), 0.07, pale, 60, weight=0.22)
        for i in range(4):
            for f in (-1, -0.36, 0.36):
                a = i * math.pi / 2
                x, y = math.cos(a) * wide - math.sin(a) * f * wide, math.sin(a) * wide + math.cos(a) * f * wide
                atlas.part("pagoda", sweep("pillar", [(x, y, z), (x, y, z + tall)], 0.21, timber, sides=16), sweep("pillar.low", [(x, y, z), (x, y, z + tall)], 0.22, timber, sides=5), 0.18)
            for h in (0.55, tall - 0.25):
                end = [(math.cos(a) * wide - math.sin(a) * f * wide, math.sin(a) * wide + math.cos(a) * f * wide, z + h) for f in (-1, 1)]
                atlas.part("pagoda", sweep("rail", end, 0.13, timber, sides=12), sweep("rail.low", end, 0.14, timber, sides=4), 0.14)
        roof(atlas, "pagoda", z + tall - 0.05, wide * 1.52, wide * 0.78, tall * 0.46, 0.34)
        z, wide, tall = z + tall * 1.36, wide * 0.84, tall * 0.92
    roof(atlas, "pagoda", z - 0.55, wide * 0.98, 0.12, 1.9, 0.3)
    atlas.part("pagoda", *spun("spire", rounded([(0.0, z + 1.1), (0.34, z + 1.2), (0.42, z + 1.6), (0.16, z + 1.9), (0.26, z + 2.2), (0.08, z + 2.6), (0.0, z + 3.6)], 0.05), gold, 8), 0.2)
    atlas.after("pagoda", lambda: (atlas.prop("pagoda", "pagoda"), atlas.far("pagoda", 700)))


SPAN, RISE = 44.0, 3.4


def bridge(atlas):
    """A red footbridge along x, 44 m from bank to bank. The deck is at the origin at both ends and 3.4 m higher in the middle."""
    timber, across, count = lacquer("wood:bridge"), lacquer("wood:bridge-x", 0), 11
    bay = SPAN / count
    solid(atlas, "bay", box((0, 0, -0.12), (bay / 2 + 0.05, 1.35, 0.12), 0.03), ((-bay / 2 - 0.15, -1.5, -0.35), (bay / 2 + 0.15, 1.5, 0.1)), 0.03, across, 60, weight=0.8)
    for side in (-1, 1):
        solid(atlas, "bay", box((0, side * 1.2, -0.50), (bay / 2 + 0.05, 0.16, 0.32), 0.04), ((-bay / 2 - 0.15, side * 1.2 - 0.3, -0.95), (bay / 2 + 0.15, side * 1.2 + 0.3, -0.05)), 0.03, across, 60, weight=0.6)
        for h, r in ((1.12, 0.10), (0.62, 0.07)):
            line = [(-bay / 2 - 0.05, side * 1.25, h), (bay / 2 + 0.05, side * 1.25, h)]
            atlas.part("bay", sweep("rail", line, r, across, sides=14), sweep("rail.low", line, r * 1.1, across, sides=4), 0.35)
        solid(atlas, "bay", box((0, side * 1.25, 0.60), (0.14, 0.14, 0.72), 0.04), ((-0.25, side * 1.25 - 0.25, -0.2), (0.25, side * 1.25 + 0.25, 1.45)), 0.025, timber, 60, weight=0.4)

    def whole():
        pieces = []
        for i in range(count):
            x = (i + 0.5) * bay - SPAN / 2
            u = x / (SPAN / 2)
            pieces.append(("bay", at(x, 0, RISE * (1 - u * u), (0, math.degrees(math.atan(2 * RISE * u / (SPAN / 2))), 0))))
        atlas.prop("footbridge", *pieces)
        atlas.far("footbridge", 260)
    atlas.after("footbridge", whole)


def terrace(atlas):
    """Ten metres of dry stone wall along x with a rail, 2.4 m above the waterline. The river is at -y."""
    wall = box((0, 1.6, -0.35), (5.05, 1.9, 2.75), 0.15)
    courses = lambda p: wall(p) + 0.05 * np.exp(-((((p[..., 2] / 0.62) % 1) - 0.5) / 0.07) ** 2) + 0.045 * np.exp(-((((p[..., 0] / 1.15 + 0.5 * (np.floor(p[..., 2] / 0.62) % 2)) % 1) - 0.5) / 0.045) ** 2)
    solid(atlas, "terrace", rough_stone(courses, 13, 0.05, 0.02, 3), ((-5.4, -0.6, -3.3), (5.4, 3.8, 2.6)), 0.055, limestone(), 90, weight=0.5)
    timber = wood("wood:terrace", "#b98550", "#6f4527", "#e0b070", axis=0, scale=4)
    for h in (2.95, 3.35):
        line = [(-5.0, -0.05, h), (5.0, -0.05, h)]
        atlas.part("terrace", sweep("rail", line, 0.07, timber, sides=12), sweep("rail.low", line, 0.08, timber, sides=4), 0.35)
    for x in (-3.75, -1.25, 1.25, 3.75):
        post = [(x, -0.05, 2.3), (x, -0.05, 3.55)]
        atlas.part("terrace", sweep("post", post, 0.11, timber, sides=12), sweep("post.low", post, 0.12, timber, sides=5), 0.3)
    atlas.after("terrace", lambda: (atlas.prop("terrace", "terrace"), atlas.far("terrace", 60)))


def orange_tree(atlas):
    """A round navel orange tree, heavy with fruit, 3.4 m tall."""
    bark = wood("wood:orange-bark", "#7d5a3c", "#46301e", "#a98058", scale=5, depth=0.02)
    trunk = union(cone((0, 0, -0.3), (0.05, 0, 1.5), 0.19, 0.11), cone((0.02, 0, 0.9), (0.55, 0.1, 1.8), 0.10, 0.06), cone((0.02, 0, 0.9), (-0.5, -0.1, 1.9), 0.10, 0.06), k=0.05)
    solid(atlas, "orange-tree", trunk, ((-0.8, -0.4, -0.35), (0.8, 0.4, 2.0)), 0.03, bark, 110, weight=0.4)
    balls = knobbly(puffs((0, 0, 1.75), (1.25, 1.2, 1.35), 12, (0.5, 0.68), 41), 3, (0.2, 0.3), 9)
    leafy(atlas, "orange-tree", balls, canopy_green(), 0.22, 6500, 700, 0.8, 17, floor=1.05, cell=0.05, core=[ellipsoid((0, 0, 2.0), (0.95, 0.9, 0.9))])
    skin = paint("peel:navel", "#ff8a12", over(cloud(6, 0.45, 0.65, amount=0.4), "#ffb03a"), rough=0.4, coat=0.3)
    rng = np.random.default_rng(6)
    for i in range(16):
        a, up = i * 2.39996, 0.75 - i / 16 * 1.05
        flat = math.sqrt(1 - up * up)
        where, r = np.array([math.cos(a) * flat * 1.36, math.sin(a) * flat * 1.30, 1.95 + up * 1.22]), rng.uniform(0.17, 0.22)
        ball = lambda n, m, k: moved(lathe(n, [(math.sin(t) * r, -math.cos(t) * r) for t in np.linspace(0, math.pi, k)], skin, m), lambda p: p + where)
        atlas.part("orange-tree", ball("orange", 24, 14), ball("orange.low", 7, 5), 0.35)
    atlas.after("orange-tree", lambda: (atlas.prop("orange-tree", "orange-tree"), atlas.far("orange-tree", 170)))


MAKERS = {"boulders": (boulders, None), "lock": (lock, None), "pagoda": (pagoda, None), "bridge": (bridge, None), "terrace": (terrace, None), "orange": (orange_tree, None)}
