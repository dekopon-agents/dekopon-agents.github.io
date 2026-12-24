"""Sandbox Shoals' own set: what is left lying round a paddling pool, seen by somebody toy-sized."""
from propkit import *


def soft(distance, wide=0.16):
    """One inside a shape and nothing outside, passing through a half at its edge, so that points further apart than the edge is sharp still draw it round."""
    return np.clip(0.5 - np.asarray(distance) / wide, 0, 1).astype(np.float32)


def flip_flop(atlas):
    """A sandal fourteen metres long, afloat with its toe toward -y. The sole's top is 1.3 m above the waterline."""
    outline = drawn([(0.2, -7.0), (2.4, -6.2), (3.2, -3.6), (2.7, -0.4), (2.2, 2.6), (2.5, 5.4), (0.9, 7.0), (-1.2, 6.9), (-2.4, 5.0), (-2.2, 2.0), (-2.9, -1.4), (-3.2, -4.4), (-1.9, -6.4)], 240, 1.2)
    dots = [(x * 1.45 + (j % 2) * 0.72, y * 1.3 + 0.2) for j, y in enumerate(range(-5, 6)) for x in range(-3, 3)]

    def spotted(p):
        return np.maximum(np.min([np.hypot(p[:, 0] - x, p[:, 1] - y) for x, y in dots], 0) - 0.36, 1.12 - p[:, 2])
    foam = paint("rubber:sole", "#ff6fa8", over(tone(0, 0.44, 0.56), "#fff3e6"), over(tone(1, 0.44, 0.56), "#fff3e6"), over(cloud(0.7, 0.45, 0.7, amount=0.25), "#ff96c2"), over(edge(0.488, 0.44, 0.6), "#c93f7c"), rough=0.55, bump=grit(5, 0.01))
    sole = plate(outline, 0.95, 0.22, axis=2, middle=0.35)
    high = sculpt("sole", sole, ((-3.7, -7.5, -0.8), (3.7, 7.5, 1.6)), 0.075, foam)
    p = points_of(high)
    toned(high, soft(spotted(p)), soft(np.abs(p[:, 2] - 0.35) - 0.16))
    atlas.part("flip-flop", high, reduce(low_of(high), 420), 2.0)
    strap = paint("rubber:strap", "#ffc53a", over(facing(0.2, 0.9, amount=0.5), "#ffdf80"), over(edge(0.488, 0.44, 0.6), "#d08a12"), rough=0.4, coat=0.3)
    for side in (-1, 1):
        line = curve([(0.0, -4.0, 1.2), (0.0, -3.8, 2.3), (side * 1.1, -2.2, 2.9), (side * 2.1, -0.2, 2.5), (side * 2.35, 1.3, 1.2)], 60)
        width = np.interp(np.linspace(0, 1, 60), [0, 0.2, 0.5, 1], [0.34, 0.40, 0.62, 0.50])
        atlas.part("flip-flop", sweep("strap", line, width, strap, sides=20, flat=0.5), sweep("strap.low", line[[0, 8, 16, 24, 34, 44, 52, 59]], width[[0, 8, 16, 24, 34, 44, 52, 59]], strap, sides=6, flat=0.5), 0.7)
    atlas.after("flip-flop", lambda: atlas.prop("flip-flop", "flip-flop"))


def sprinkler(atlas):
    """A garden sprinkler on a spike, 5 m high, its nozzle at z 4.9 and its hose running off along +y."""
    blue = paint("gloss:sprinkler", "#2f7fe0", over(cloud(1.0, 0.45, 0.7, amount=0.3), "#5fa6f2"), over(edge(0.488, 0.44, 0.7), "#17458c"), over(edge(0.515, 0.57, 0.5), "#a9d2ff"), rough=0.3, coat=0.6)
    brass = paint("gloss:brass", "#f0b43a", over(edge(0.515, 0.57, 0.5), "#ffe9a8"), over(edge(0.488, 0.44, 0.8), "#a36c0e"), rough=0.25, coat=0.5)
    body = rounded([(0.0, -0.6), (1.7, -0.6), (1.7, 0.1), (1.2, 0.5), (0.62, 0.9), (0.55, 2.6), (0.85, 2.8), (0.85, 3.6), (0.55, 3.8), (0.5, 4.2), (0.0, 4.25)], 0.12)
    atlas.part("sprinkler", *spun("body", body, blue, 16, 0.03), 1.4)
    atlas.part("sprinkler", *spun("head", rounded([(0.0, 4.15), (0.45, 4.15), (0.6, 4.35), (0.6, 4.75), (0.35, 4.95), (0.0, 5.0)], 0.06), brass, 12, 0.02), 0.6)
    for turn in (0, 120, 240):
        arm = np.array([(0, 0, 4.5), (1.0, 0, 4.62), (1.5, 0, 4.95)]) @ rotation(0, 0, turn).T
        atlas.part("sprinkler", sweep("arm", curve(arm, 20), 0.17, brass, sides=16), sweep("arm.low", arm, 0.18, brass, sides=6), 0.3)
    rubber = paint("rubber:hose", "#3fae4c", over(lambda n: n.math("GREATER_THAN", n.math("FLOORED_MODULO", n.math("MULTIPLY", n("ShaderNodeSeparateXYZ", {0: n("ShaderNodeTexCoord").outputs["Object"]}).outputs[1], 1.4), 1.0), 0.86), "#f6e25a"), over(edge(0.488, 0.44, 0.6), "#1e6a2a"), rough=0.45, coat=0.3)
    hose = curve([(0, 0.7, 0.35), (0, 2.6, 0.3), (1.2, 6, 0.25), (0.6, 11, 0.2), (-1.6, 16, 0.1), (-1.0, 22, 0.0)], 80)
    atlas.part("sprinkler", sweep("hose", hose, 0.34, rubber, sides=20), sweep("hose.low", hose[::6], 0.36, rubber, sides=6), 0.8)
    atlas.after("sprinkler", lambda: atlas.prop("sprinkler", "sprinkler"))


def blades(atlas):
    """Clumps of lawn as somebody ten centimetres tall sees it: seven to twelve metres, bending outward."""
    green = paint("leaf:lawn", "#6fc23a", over(rising(0.5, 0.0, amount=0.7), "#3d8a26"), over(rising(0.55, 1.0, amount=0.7), "#a6df55"), over(tone(0, 0.4, 0.6, 0.55), "#4c9c2b"), rough=0.5, bump=fibres(2, 9, 0.006))

    def blade(rows, cols):
        s, v = np.meshgrid(np.linspace(0, 1, rows), np.linspace(-1, 1, cols), indexing="ij")
        half = 0.050 * (1 - s ** 2.6) ** 0.8 * (0.75 + 0.5 * s) + 0.0008
        return np.stack([v * half, 0.35 * half * v ** 2, s], -1)
    high = sheet("blade", blade(80, 25), green)
    p = points_of(high)
    toned(high, (np.abs(p[:, 0]) < 0.006).astype(np.float32))
    atlas.part("blade", outward(high, (0, 1, 0)), outward(sheet("blade.low", blade(7, 3), green), (0, 1, 0)), 1.0)

    def clump(name, count, seed):
        rng = np.random.default_rng(seed)
        pieces = []
        for i in range(count):
            turn, tall = i * 360 / count + rng.uniform(-18, 18), rng.uniform(7, 12)
            a, lean, away = math.radians(turn), rng.uniform(2.0, 5.0), rng.uniform(0.2, 1.4)
            out = np.array([math.cos(a), math.sin(a), 0])
            path = curve([out * away - (0, 0, 0.4), out * (away + lean * 0.12) + (0, 0, tall * 0.45), out * (away + lean * 0.45) + (0, 0, tall * 0.82), out * (away + lean) + (0, 0, tall * (0.98 - 0.03 * lean))], 30)
            bend = along(path, -out + np.array([0, 0, 0.3]))
            long = np.linalg.norm(np.diff(path, axis=0), axis=1).sum()
            for flip in (False, True):
                piece = lambda p, bend=bend, long=long, flip=flip: bend(p * (long * (-1 if flip else 1), long, long))
                piece.flips = flip
                pieces.append(("blade", piece))
        atlas.prop(name, *pieces)
        atlas.far(name, 60)
    atlas.after("lawn", lambda: (clump("lawn-1", 7, 3), clump("lawn-2", 9, 8)))


def sunflower(atlas):
    """Fifteen metres of sunflower, its face toward -y."""
    stem = paint("leaf:stem", "#5fae35", over(cloud(3, 0.45, 0.7, (1, 1, 0.1), amount=0.5), "#3f8426"), rough=0.6)
    line = curve([(0, 0.6, -0.4), (0.3, 0.7, 5.0), (0.1, 0.8, 9.5), (0, 0.55, 11.9), (0, 0.15, 12.3)], 50)
    atlas.part("sunflower", sweep("stem", line, 0.30, stem, sides=16), sweep("stem.low", line[::8], 0.32, stem, sides=5), 0.5)
    seeds = paint("cloth:seeds", "#6b3a17", over(cloud(7, 0.45, 0.62, amount=0.7), "#3c1d0a"), over(tone(0, 0.3, 0.9), "#c9812a"), rough=0.9, bump=grit(8, 0.06))
    turn = at(0, 0.1, 12.3, rot=(100, 0, 0))
    face = [(0.0, 0.42), (0.9, 0.40), (1.35, 0.22), (1.45, 0.0), (0.0, -0.05)][::-1]
    high = moved(lathe("face", curve(np.array([(r, 0, z) for r, z in face]), 60)[:, [0, 2]].clip([0, -1], None), seeds, 160), turn)
    atlas.part("sunflower", high, moved(lathe("face.low", face, seeds, 14), turn), 0.7)
    gold = paint("leaf:petal", "#ffc21f", over(rising(0.1, 0.9, amount=0.6), "#ffdf5a"), over(rising(0.35, 0.0, amount=0.7), "#f08a12"), rough=0.55)

    def petal(rows, cols):
        s, v = np.meshgrid(np.linspace(0, 1, rows), np.linspace(-1, 1, cols), indexing="ij")
        half = 0.20 * np.sin(math.pi * np.clip(s * 0.94 + 0.06, 0, 1) ** 0.8) ** 0.75 + 0.002
        return np.stack([v * half, 0.05 * v ** 2 + 0.02 * np.cos(v * 9), s], -1)
    leaf = paint("leaf:big", "#62b33a", over(rising(0.0, 0.8, amount=0.5), "#8fd052"), over(tone(0, 0.4, 0.6, 0.6), "#3f8a26"), rough=0.6)
    for name, mat in (("petal", gold), ("big-leaf", leaf)):
        high = sheet(name, petal(50, 21), mat)
        toned(high, (np.abs(points_of(high)[:, 0]) < 0.012).astype(np.float32))
        atlas.part(name, outward(high, (0, 1, 0)), outward(sheet(name + ".low", petal(5, 3), mat), (0, 1, 0)), 0.7)

    def together():
        pieces = ["sunflower"]
        for ring_, (count, size, lift) in enumerate(((17, 1.9, 8), (17, 1.6, 26))):
            for i in range(count):
                a = (i + ring_ * 0.5) * 360 / count
                pieces.append(("petal", then(at(z=0.62, scale=1.0), lambda p, size=size: p * (size * 1.25, size, size), at(rot=(lift, 0, 0)), at(rot=(0, a, 0)), at(rot=(-10, 0, 0)), at(0, 0.05, 12.3))))
        for z, a, size in ((3.4, 20, 3.4), (5.6, 200, 3.6), (7.8, 80, 3.0), (9.2, 290, 2.4)):
            for flip in (False, True):
                move = then(lambda p, size=size, flip=flip: p * (size * 1.5 * (-1 if flip else 1), size, size), at(rot=(-62, 0, 0)), at(rot=(0, 0, a)), at(0.2, 0.7, z))
                move.flips = flip
                pieces.append(("big-leaf", move))
        atlas.prop("sunflower", *pieces)
        atlas.far("sunflower", 160)
    atlas.after("sunflower", together)


def cat(atlas):
    """The family cat, curled up asleep: twenty metres of it, nose toward -y."""
    fur = paint("cloth:fur", "#f0a04a", over(tone(0, 0.35, 0.75), "#c56a1f"), over(tone(1, 0.42, 0.58), "#fff1da"), over(tone(2, 0.42, 0.58), "#5a2f1c"), over(cloud(0.8, 0.45, 0.7, amount=0.25), "#ffbf73"), over(edge(0.488, 0.44, 0.6), "#9c4f14"), rough=0.9, bump=fibres(0, 5, 0.03))
    curl = curve([(4.6, 5.0, 2.4), (0.5, 6.4, 3.2), (-4.6, 4.2, 3.4), (-6.4, -0.6, 3.0), (-4.4, -4.8, 2.4)], 16)
    tail = curve([(5.2, 3.8, 1.2), (7.6, 0.4, 1.0), (6.4, -4.2, 1.0), (2.6, -6.4, 1.0), (-0.8, -6.6, 0.9)], 16)
    head = (-1.0, -3.6, 2.9)
    x, y, z = head
    ear = lambda s: cone((x + s * 1.7, y + 0.5, z + 1.5), (x + s * 2.3, y + 0.5, z + 3.4), 0.95, 0.16)
    body = union(tube(curl, np.array([3.0, 3.2, 3.4, 3.5, 3.6, 3.6, 3.6, 3.5, 3.4, 3.4, 3.3, 3.2, 3.0, 2.7, 2.3, 1.9]), k=0.8), ellipsoid((1.8, 3.0, 2.0), (4.4, 3.6, 2.6)), k=1.0)
    whole = union(body, tube(tail, np.linspace(1.2, 0.8, 16), k=0.3), ellipsoid(head, (2.9, 2.4, 2.2)), ear(-1), ear(1), ellipsoid((x - 0.6, y - 2.0, z - 0.6), (0.95, 0.7, 0.65)), ellipsoid((x + 0.6, y - 2.0, z - 0.6), (0.95, 0.7, 0.65)), ellipsoid((3.2, -3.4, 0.8), (1.6, 1.3, 0.9)), k=0.35)
    high = sculpt("cat", both(whole, plane((0, 0, -0.4), (0, 0, -1)), k=0.1), ((-10.5, -8.5, -0.6), (9.5, 10.5, 7.6)), 0.10, fur)
    p = points_of(high)
    near = np.linalg.norm(p - np.array(head), axis=1) < 3.4
    bands = np.where(near, np.sin(p[:, 0] * 3.4) * (p[:, 2] > z + 0.9), np.sin(np.arctan2(p[:, 1], p[:, 0]) * 13))
    muzzle = np.minimum(np.hypot(p[:, 0] - x + 0.6, p[:, 2] - z + 0.6), np.hypot(p[:, 0] - x - 0.6, p[:, 2] - z + 0.6)) - 0.78
    behind = p[:, 1] - y + 1.0
    lid = np.min([np.maximum(np.abs(np.hypot(p[:, 0] - x - s * 1.5, p[:, 2] - z - 1.05) - 0.62) - 0.10, p[:, 2] - z - 0.95) for s in (-1, 1)], 0)
    nose = np.hypot((p[:, 0] - x) * 0.8, p[:, 2] - z - 0.02) - 0.26
    toned(high, np.clip(bands, 0, 1), soft(np.minimum(np.maximum(muzzle, behind), np.hypot(p[:, 0] + 0.8, p[:, 1] + 6.6) - 1.2)), soft(np.minimum(np.maximum(lid, behind), np.maximum(nose, p[:, 1] - y + 1.9))))
    atlas.part("cat", high, reduce(low_of(high), 1500), 2.4)
    atlas.after("cat", lambda: atlas.prop("cat", "cat"))


MAKERS = {"flip-flop": (flip_flop, None), "sprinkler": (sprinkler, None), "lawn": (blades, None), "sunflower": (sunflower, None), "cat": (cat, None)}
