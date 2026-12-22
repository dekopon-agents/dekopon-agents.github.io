"""Cedar Cove's big landforms: leaning cedars, a sea stack and a run of cliff."""
from land import blush, knobbly, leafy, puffs, rough_stone, slabs
from propkit import *


def cedar_green():
    return paint("leaf:cedar", "#578b30", over(tone(0, 0.38, 0.05, 0.90), "#2e5c24"), over(tone(0, 0.42, 0.80, 0.85), "#83ab3a"), over(tone(0, 0.70, 1.0, 0.75), "#c2cb58"),
                 over(tone(1, 0.60, 1.0, 0.35), "#90b446"), over(tone(1, 0.40, 0.0, 0.38), "#386a28"), over(tone(2, 0.5, 1.0, 0.35), "#b6cc64"), rough=0.6)


def cedar_trees(atlas):
    """Leaning trunks under flat, cloudy pads of foliage."""
    bark = wood("wood:cedar-bark", "#8a5a38", "#4c2c18", "#bb8656", scale=3.5, depth=0.03, foot=0.5, rough=0.75)
    trees = ((((0, 0, -0.4), (0.10, 0, 0.9), (0.45, 0.05, 2.0), (0.70, 0.05, 3.1)), [((1.05, 0.0, 4.35), 1.35, 0.62), ((-0.55, 0.15, 3.75), 1.05, 0.50), ((1.95, -0.25, 3.45), 0.85, 0.42), ((0.35, -0.55, 4.95), 0.95, 0.48)], 3),
             (((0, 0, -0.4), (-0.05, 0, 1.0), (-0.30, 0, 2.3), (-0.25, 0, 3.6)), [((-0.25, 0.0, 5.10), 1.25, 0.65), ((0.85, 0.15, 4.10), 0.95, 0.48), ((-1.45, -0.10, 3.95), 1.05, 0.50)], 9))
    for i, (spine, pads, seed) in enumerate(trees, 1):
        path = curve(spine, 16)
        limbs = [tube(path, np.linspace(0.34, 0.17, 16), k=0.05)]
        for (x, y, z), wide, _ in pads:
            fork = path[10 if z < 4.2 else 13]
            limbs.append(tube(curve([fork, ((fork[0] + x) / 2, (fork[1] + y) / 2, (fork[2] + z) / 2 - 0.12), (x, y, z - 0.10)], 6), np.linspace(0.13, 0.07, 6), k=0.03))
        roots = [cone((0, 0, 0.35), (math.cos(a) * 0.62, math.sin(a) * 0.55, -0.12), 0.18, 0.09) for a in np.arange(5) * 1.2566 + 0.4]
        trunk = warp(union(*limbs, *roots, k=0.10), 0.03, 2.5, seed)
        solid(atlas, f"cedar-tree-{i}", trunk, ((-1.9, -0.9, -0.4), (2.3, 0.9, 5.2)), 0.034, bark, 520, weight=0.5)
        balls = []
        for k, ((x, y, z), wide, tall) in enumerate(pads):
            for x2, y2, z2, r in puffs((0, 0, 0), (wide, wide * 0.92, tall), 9, (0.36 * wide, 0.50 * wide), seed + k):
                balls.append((x + x2, y + y2, z + max(z2, -0.05) * 0.8, r * 0.72))
        crown = knobbly(np.array(balls), 4, (0.17, 0.30), seed)
        leafy(atlas, f"cedar-tree-{i}", crown, cedar_green(), 0.20, 9000, 1500, 0.55, seed, floor=-9.0, cell=0.055, core=[ellipsoid(c, (w * 0.75, w * 0.70, t * 0.6)) for c, w, t in pads])
        atlas.after(f"cedar-tree-{i}", lambda i=i: (atlas.prop(f"cedar-tree-{i}", f"cedar-tree-{i}"), atlas.far(f"cedar-tree-{i}", 300)))


def sea_stack(atlas):
    """A pillar of warm granite with greenery on its shoulders; the waterline is at the origin."""
    stack = [((0, 0, 1.6), (1.35, 1.25, 4.3)), ((1.25, 0.2, 0.6), (0.95, 0.95, 2.6)), ((-1.15, -0.15, 0.4), (0.95, 0.90, 2.1)), ((0.35, -1.05, 0.0), (0.85, 0.75, 1.5)), ((-0.35, 1.0, 0.2), (0.9, 0.8, 2.2))]
    lumps = []
    for j, (centre, radii) in enumerate(stack):
        lump = slabs(radii, 70 + j, 18, 0.91, 0.14)
        lumps.append(lambda p, lump=lump, centre=centre: lump(p - vec(*centre)))
    rock = rough_stone(union(*lumps, k=0.06), 77, 0.10, 0.10, 7, 0.88)
    solid(atlas, "sea-stack", both(rock, plane((0, 0, -1.0), (0, 0, -1))), ((-2.4, -2.1, -1.05), (2.5, 2.1, 6.1)), 0.048, blush(), 1050, weight=0.42)
    tufts = np.concatenate([puffs((0, 0, 5.35), (1.05, 1.0, 0.65), 9, (0.38, 0.60), 4), puffs((1.35, 0.2, 2.85), (0.70, 0.7, 0.45), 6, (0.28, 0.42), 5), puffs((-1.2, -0.1, 2.15), (0.65, 0.6, 0.40), 5, (0.26, 0.40), 6)])
    leafy(atlas, "sea-stack", knobbly(tufts, 5, (0.16, 0.28), 8), cedar_green(), 0.20, 7000, 900, 0.5, 8, floor=-9.0, cell=0.06)
    atlas.after("sea-stack", lambda: (atlas.prop("sea-stack", "sea-stack"), atlas.far("sea-stack", 300)))


def cliff_segment(atlas):
    """Ten metres of headland: upright columns of warm rock that overlap their neighbours, trees along the top."""
    rng = np.random.default_rng(31)
    lumps = []
    for i in range(15):
        x = -5.2 + i * 0.75 + rng.uniform(-0.25, 0.25)
        tall = 4.6 + 1.0 * math.sin(i * 0.9 + 1) + rng.uniform(-0.5, 0.5)
        wide = rng.uniform(0.75, 1.15)
        lump = slabs((wide, rng.uniform(1.2, 1.7), tall), 90 + i, 14, 0.92, 0.12)
        lumps.append(lambda p, lump=lump, c=vec(x, rng.uniform(-0.35, 0.45), 0.2): lump(p - c))
    for i in range(7):
        x = -4.8 + i * 1.6 + rng.uniform(-0.3, 0.3)
        lump = slabs((rng.uniform(0.6, 1.0), 0.8, rng.uniform(0.9, 1.7)), 130 + i, 14, 0.92, 0.10)
        lumps.append(lambda p, lump=lump, c=vec(x, -1.35, 0.0): lump(p - c))
    rock = rough_stone(union(*lumps, k=0.05), 91, 0.10, 0.09, 8, 0.9)
    solid(atlas, "cliff-segment", both(rock, plane((0, 0, -0.8), (0, 0, -1)), plane((0, 0.9, 0), (0, 1, 0))), ((-6.4, -2.3, -0.85), (6.4, 0.95, 6.3)), 0.062, blush(), 1900, weight=0.36)
    tops = np.concatenate([puffs((-5.0 + i * 1.65, 0.0, 4.5 + 0.7 * math.sin(i * 1.35 + 0.4)), (1.25, 1.2, 1.15), 7, (0.50, 0.85), 40 + i) for i in range(7)])
    leafy(atlas, "cliff-segment", knobbly(tops, 4, (0.24, 0.40), 41), cedar_green(), 0.27, 14000, 1900, 0.42, 41, floor=-9.0, cell=0.075)
    atlas.after("cliff-segment", lambda: (atlas.prop("cliff-segment", "cliff-segment"), atlas.far("cliff-segment", 560)))


MAKERS = {"cedars": (cedar_trees, None), "stack": (sea_stack, None), "cliff": (cliff_segment, None)}
