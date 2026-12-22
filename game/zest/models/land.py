"""Rock and greenery that dress the terrain."""
from propkit import *


def crack(spot, normal, width, seed):
    """A split along a wandering plane, fading in and out."""
    side = plane(spot, normal)
    return lambda p: np.exp(-((side(p) + 0.16 * noise(p * 1.7 + seed) + 0.03 * noise(p * 6 + seed)) / width) ** 2) * np.clip(0.75 + 1.2 * noise(p * 0.9 + seed + 5), 0, 1)


def slabs(radii, seed, count=20, bite=0.88, soft=0.07):
    """A boulder: an ellipsoid with broad soft facets."""
    rng = np.random.default_rng(seed)
    field = ellipsoid((0, 0, 0), radii)
    tools = []
    for i in range(count):
        a, z = 2 * math.pi * (i * 0.618 + rng.uniform(-0.06, 0.06)), rng.uniform(-0.15, 0.95)
        flat = math.sqrt(1 - z * z)
        n = np.array([math.cos(a) * flat, math.sin(a) * flat, z])
        n = n / np.array(radii)
        n /= np.linalg.norm(n)
        tools.append(plane(n * np.linalg.norm(n * np.array(radii)) * bite * rng.uniform(0.94, 1.06), n))
    return both(field, *tools, k=soft)


def rough_stone(field, seed, crumple=0.05, cracks=0.040, count=5, upright=0.5):
    """Crumple and split a rock. upright turns the splits from any direction toward standing ones."""
    rng = np.random.default_rng(seed)
    lines = []
    for i in range(count):
        n = rng.normal(0, 1, 3) * (1, 1, 1 - upright)
        lines.append(crack(rng.uniform(-0.7, 0.7, 3), n, rng.uniform(0.014, 0.028), seed + i * 3))

    def result(p):
        chips = np.abs(noise(p * 3.1 + seed))
        return field(p) - crumple * noise(p * 1.9 + seed) - crumple * 0.55 * chips - crumple * 0.25 * noise(p * 8 + seed) + cracks * np.max([line(p) for line in lines], 0)
    return result


def granite():
    return paint("stone:granite", "#a09288", over(cloud(1.6, 0.42, 0.62, warp=0.8, amount=0.60), "#847a75"), over(cloud(5.0, 0.50, 0.64, (1, 1, 0.45), warp=1.4, amount=0.55), "#bba896"),
                 over(cloud(7.0, 0.54, 0.66, (0.5, 1, 1), warp=1.6, amount=0.45), "#776d69"), over(facing(0.35, 0.95, amount=0.50), "#cfb8a3"), over(edge(0.512, 0.56, 0.70), "#e2ccb5"), over(edge(0.488, 0.44, 0.75), "#645955"), over(cloud(34, 0.60, 0.72, amount=0.25), "#6f6661"),
                 over(rising(0.18, -0.06, amount=0.35), "#766c67"), rough=0.80, bump=grit(11, 0.045, 5.0))


def blush():
    return paint("stone:blush", "#c3a18b", over(cloud(1.6, 0.42, 0.64, (1, 1, 0.35), warp=0.9, amount=0.65), "#a07f70"), over(cloud(4.0, 0.50, 0.64, (1, 1, 0.22), warp=0.9, amount=0.60), "#dcc0a6"),
                 over(cloud(6.0, 0.55, 0.66, (1, 1, 0.18), warp=1.0, amount=0.50), "#8a6a60"), over(facing(0.25, 0.95, amount=0.50), "#ead2b8"), over(edge(0.512, 0.56, 0.60), "#f3dfc8"), over(edge(0.488, 0.44, 0.85), "#6a4d44"), over(cloud(30, 0.60, 0.74, amount=0.25), "#8a5c4d"),
                 over(rising(0.20, -0.06, amount=0.40), "#806257"), rough=0.80, bump=grit(9, 0.045, 5.0))


def boulder_parts(atlas):
    for i, (radii, seed) in enumerate((((1.25, 0.95, 0.80), 3), ((0.95, 0.90, 0.92), 11), ((1.10, 0.75, 0.48), 23)), 1):
        lift = radii[2] * 0.42
        rock = rough_stone(slabs(radii, seed), seed)
        field = lambda p, rock=rock, lift=lift: rock(p - vec(0, 0, lift))
        size = [r * 1.12 for r in radii]
        high = sculpt(f"boulder-grey-{i}", both(field, plane((0, 0, -0.25), (0, 0, -1))), ((-size[0], -size[1], -0.3), (size[0], size[1], size[2] + lift)), 0.020, granite())
        atlas.part(f"boulder-grey-{i}", high, reduce(open_bottom(low_of(high), -0.2), 640))
    # The warm rock stands in rounded columns split by upright clefts.
    stacks = ([((0, 0, 0.55), (0.85, 0.75, 1.15)), ((0.85, 0.10, 0.25), (0.62, 0.62, 0.80)), ((-0.72, -0.18, 0.20), (0.55, 0.60, 0.72))],
              [((0, 0, 0.45), (1.05, 0.90, 0.85)), ((-0.95, 0.05, 0.12), (0.55, 0.60, 0.55))],
              [((-0.42, 0, 0.75), (0.62, 0.62, 1.45)), ((0.42, 0.08, 0.50), (0.66, 0.60, 1.10)), ((1.02, -0.05, 0.15), (0.48, 0.50, 0.62)), ((0.02, -0.55, 0.10), (0.50, 0.45, 0.55))])
    for i, stack in enumerate(stacks, 1):
        seed = 40 + i * 9
        lumps = []
        for j, (centre, radii) in enumerate(stack):
            lump = slabs(radii, seed + j, 16, 0.91, 0.09)
            lumps.append(lambda p, lump=lump, centre=centre: lump(p - vec(*centre)))
        rock = rough_stone(union(*lumps, k=0.03), seed, 0.045, 0.045, 6, 0.85)
        high = sculpt(f"boulder-pink-{i}", both(rock, plane((0, 0, -0.25), (0, 0, -1))), ((-1.65, -1.25, -0.3), (1.65, 1.15, 2.35)), 0.022, blush())
        atlas.part(f"boulder-pink-{i}", high, reduce(open_bottom(low_of(high), -0.2), 680))


def puffs(centre, radii, count, size, seed):
    """Overlapping balls spread over a dome: (n, 3) centres and radii."""
    rng = np.random.default_rng(seed)
    out = []
    for i in range(count):
        up = 1 - (i + 0.5) / count * 1.06
        a = i * 2.39996 + rng.uniform(-0.25, 0.25)
        flat = math.sqrt(max(0, 1 - up * up))
        r = rng.uniform(*size)
        out.append((*(np.array(centre) + np.array([math.cos(a) * flat, math.sin(a) * flat, up]) * (np.array(radii) - r * 0.55)), r))
    return np.array(out)


def knobbly(balls, each, size, seed):
    """Smaller balls budding from bigger ones."""
    rng = np.random.default_rng(seed)
    out = list(balls)
    for x, y, z, r in balls:
        for i in range(each):
            up = 1 - (i + 0.5) / each * 1.5
            a, flat = i * 2.39996 + rng.uniform(0, 6), math.sqrt(1 - up * up)
            s = rng.uniform(*size)
            out.append((*(np.array([x, y, z]) + np.array([math.cos(a) * flat, math.sin(a) * flat, up]) * (r - s * 0.42)), s))
    return np.array(out)


def leafy(atlas, name, balls, mat, leaf, count, faces, weight=1.0, seed=5, floor=0.0, cell=0.06, core=None, squash=0.0):
    """A canopy: leaves by the thousand on overlapping balls, baked onto a light shell."""
    solid = union(*[sphere(b[:3], b[3]) for b in balls], *(core or []), k=0.03)
    field = lambda p: solid(p) - 0.05 * noise(p * 2.6 + seed)
    ground = plane((0, 0, floor), (0, 0, -1))
    low, high = balls[:, :3].min(0) - balls[:, 3].max() - 0.1, balls[:, :3].max(0) + balls[:, 3].max() + 0.1
    low[2] = floor - 0.05
    shell_mesh = sculpt(name + "-core", both(field, ground), (low, high), cell, mat)
    toned(shell_mesh, 0.18, 0.3, 0.0)

    def lit(p):
        """How high a point sits on its own ball, mixed with how high it sits in the canopy."""
        gap = np.linalg.norm(p[:, None] - balls[None, :, :3], axis=2) - balls[None, :, 3]
        mine = gap.argmin(1)
        local = (p[:, 2] - balls[mine, 2]) / balls[mine, 3]
        overall = (p[:, 2] - low[2]) / (high[2] - low[2])
        second = np.sort(gap, 1)[:, 1]
        return np.clip(0.38 + 0.60 * local + 0.30 * (overall - 0.4), 0, 1) * np.clip(0.40 + second / 0.12, 0.40, 1)
    where, normals = scatter(shell_mesh, count, seed, lambda m, n: (m[:, 2] > floor + 0.03) * (n[:, 2] > -0.75))
    leaves = foliage(name + "-leaves", where, normals, leaf, mat, seed, lift=leaf * 0.12, tilt=0.42, shade=lit(where), droop=0.6)
    light = open_bottom(low_of(shell_mesh, name + ".low"), floor + 0.01, -0.8)
    modify(light, "SMOOTH", factor=0.5, iterations=2)
    grown = reduce(light, faces)
    light.hide_render = True
    atlas.part(name, [shell_mesh, leaves], grown, weight)


def canopy_green():
    return paint("leaf:canopy", "#668f2c", over(tone(0, 0.38, 0.05, 0.90), "#386424"), over(tone(0, 0.42, 0.80, 0.85), "#92ae37"), over(tone(0, 0.70, 1.0, 0.75), "#d2c856"),
                 over(tone(1, 0.60, 1.0, 0.35), "#a5b944"), over(tone(1, 0.40, 0.0, 0.38), "#43722a"), over(tone(2, 0.5, 1.0, 0.35), "#c6cd62"), rough=0.62)


def clump_parts(atlas):
    for i, (radii, count, size, seed) in enumerate((((2.5, 2.2, 2.3), 13, (0.70, 1.15), 2), ((2.0, 1.9, 2.7), 11, (0.70, 1.10), 8), ((3.0, 2.0, 1.75), 13, (0.60, 1.05), 14)), 1):
        balls = knobbly(puffs((0, 0, 0.35), radii, count, size, seed), 7, (0.26, 0.46), seed)
        core = [ellipsoid((0, 0, 0.3), [r * 0.80 for r in radii])]
        leafy(atlas, f"tree-clump-{i}", balls, canopy_green(), 0.36, 8000, 1450, 0.62, seed, core=core)


def alone(*names, far):
    def together(atlas):
        for name in names:
            atlas.prop(name, name)
            atlas.far(name, far)
    return together


MAKERS = {"boulder": (boulder_parts, alone(*[f"boulder-{c}-{i}" for c in ("grey", "pink") for i in (1, 2, 3)], far=100)),
          "clump": (clump_parts, alone(*[f"tree-clump-{i}" for i in (1, 2, 3)], far=210))}
