"""Cedar Cove's own set: a log cabin and its jetty under snow, the log boom, and lanterns."""
from land import granite, rough_stone
from propkit import *


def snow(name="stone:snow"):
    return paint(name, "#eef5fb", over(cloud(1.4, 0.42, 0.66, amount=0.45), "#cfe0ee"), over(facing(0.15, -0.5, amount=0.8), "#a9c3da"), over(edge(0.515, 0.57, 0.5), "#ffffff"), over(edge(0.488, 0.44, 0.7), "#b4cbe0"), rough=0.62, bump=grit(9, 0.012, 3.0))


def bark_wood(name, axis=2):
    return wood(name, "#9a5c33", "#56301a", "#cf8f56", axis=axis, scale=3.4, depth=0.022, rough=0.6)


def timbers(atlas):
    """A two-metre log and a board, laid along z, and a two-metre drift of snow to lie on them."""
    log = lathe("log", [(0.0, 0.0), (0.145, 0.0), (0.16, 0.03), (0.16, 1.97), (0.145, 2.0), (0.0, 2.0)], bark_wood("wood:log"), 48)
    ends = paint("wood:log-end", "#e0ab6c", over(lambda n: n.math("GREATER_THAN", n.math("FLOORED_MODULO", n.math("MULTIPLY", n("ShaderNodeVectorMath", {0: n("ShaderNodeVectorMath", {0: n("ShaderNodeTexCoord").outputs["Object"], 1: (1, 1, 0)}, operation="MULTIPLY").outputs[0]}, operation="LENGTH").outputs["Value"], 26), 1.0), 0.62), "#a86f3a"), rough=0.7)
    caps = [lathe("log-end", [(0.0, z), (0.14, z)] if z > 1 else [(0.14, z), (0.0, z)], ends, 48) for z in (-0.004, 2.004)]
    atlas.part("log", [log, *caps], lathe("log.low", [(0.0, 0.0), (0.158, 0.0), (0.158, 2.0), (0.0, 2.0)], log.data.materials[0], 7), 0.9)
    for name, mat in (("plank", bark_wood("wood:plank")), ("trim", wood("wood:trim", "#6b3c20", "#3c1f10", "#a5663a", scale=5, depth=0.012))):
        shape = warp(box((0, 0, 1.0), (0.100, 0.024, 1.0), 0.012), 0.005, 5, len(name))
        high = sculpt(f"board-{name}", shape, ((-0.12, -0.04, -0.02), (0.12, 0.04, 2.02)), 0.011, mat)
        low = add(f"board-{name}.low", [(x, y, z) for z in (0, 2.0) for x, y in ((-0.1, -0.024), (0.1, -0.024), (0.1, 0.024), (-0.1, 0.024))], [(0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7), (4, 5, 6, 7), (3, 2, 1, 0)], mat)
        atlas.part("board-" + name, high, low, 0.6)
    drift = warp(ellipsoid((0, 0.02, 1.0), (0.15, 0.13, 1.06)), 0.035, 2.6, 4)
    solid(atlas, "drift", both(drift, plane((0, -0.03, 0), (0, -1, 0)), k=0.03), ((-0.24, -0.1, -0.15), (0.24, 0.26, 2.15)), 0.018, snow(), 54, weight=0.6)


def cabin(atlas):
    """Eight metres by six, its front with the door and two lit windows facing -y, smoke hole at (2.6, 1.0, 7.4)."""
    from camp import stick
    stone = granite()
    stack = rough_stone(box((2.6, 1.0, 4.4), (0.62, 0.56, 2.6), 0.06), 5, 0.05, 0.05, 6, 0.3)
    solid(atlas, "chimney", lambda p: stack(p) + 0.03 * np.exp(-(((p[..., 2] / 0.42 + 0.5) % 1 - 0.5) / 0.09) ** 2), ((1.8, 0.2, 1.7), (3.4, 1.8, 7.2)), 0.045, stone, 160, weight=0.8)
    solid(atlas, "chimney", warp(union(ellipsoid((2.6, 1.0, 7.02), (0.78, 0.72, 0.22)), k=0.05), 0.05, 2.0, 3), ((1.6, 0.1, 6.7), (3.6, 1.9, 7.4)), 0.04, snow("stone:cap"), 60, weight=0.4)
    eave, ridge, reach, over_ = 2.95, 5.55, 3.75, 4.75

    def slab(p):
        """Thick snow over both slopes, sagging a little and rounded at the eaves."""
        a = np.abs(p[..., 1])
        height = ridge - (ridge - eave + 0.35) * a / reach
        top, under = p[..., 2] - height - 0.52 - 0.10 * noise(np.stack([p[..., 0] * 0.7, p[..., 1] * 0.7, 0 * a], -1)), height - p[..., 2]
        side, front = np.abs(p[..., 0]) - over_ - 0.10 * noise(np.stack([p[..., 1], 0 * a, 0 * a + 5], -1)), a - reach - 0.12 * noise(np.stack([p[..., 0] * 1.3, 0 * a, 0 * a + 9], -1))
        d = np.stack([top * 0.82 + 0.16, under * 0.82 + 0.02, side + 0.16, front + 0.16], -1)
        return np.linalg.norm(np.maximum(d, 0), axis=-1) + np.minimum(d.max(-1), 0) - 0.16
    solid(atlas, "roof", slab, ((-5.1, -4.2, 2.3), (5.1, 4.2, 6.5)), 0.075, snow("stone:roof"), 620, weight=1.5)
    warm = paint("glow:window", "#ffb648", over(cloud(0.9, 0.42, 0.66, amount=0.6), "#ffdc86"), over(rising(2.4, 1.0, amount=0.4), "#ff8f2e"), rough=0.3, glow=0.9)
    frame = wood("wood:frame", "#6b3c20", "#3c1f10", "#a5663a", scale=5, depth=0.012)
    pane = box((0, 0, 0), (0.62, 0.02, 0.55), 0.01)
    bars_ = union(*[box((x, -0.04, 0), (0.05, 0.05, 0.62), 0.01) for x in (-0.62, 0, 0.62)], *[box((0, -0.04, z), (0.68, 0.05, 0.05), 0.01) for z in (-0.57, 0, 0.57)])
    glass = sculpt("glass", pane, ((-0.7, -0.05, -0.65), (0.7, 0.05, 0.65)), 0.02, warm)
    sash = sculpt("sash", bars_, ((-0.75, -0.12, -0.68), (0.75, 0.05, 0.68)), 0.014, frame)
    low = add("window.low", [(-0.68, -0.07, -0.62), (0.68, -0.07, -0.62), (0.68, -0.07, 0.62), (-0.68, -0.07, 0.62)], [(0, 1, 2, 3)], warm)
    low["reach"] = 0.08
    atlas.part("window", [glass, sash], low, 1.2)

    def together():
        wide, deep = 4.0, 3.0
        pieces = ["chimney", "roof"]
        for i in range(10):
            z = 0.16 + i * 0.30
            for y in (-deep, deep):
                pieces.append(stick((-wide - 0.28, y, z), (wide + 0.28, y, z), "log", 1.02))
            for x in (-wide, wide):
                pieces.append(stick((x, -deep - 0.28, z + 0.15), (x, deep + 0.28, z + 0.15), "log", 1.02))
        for i in range(8):
            z = 3.31 + i * 0.29
            half = (ridge - z) / (ridge - eave + 0.35) * reach - 0.15
            if half > 0.2:
                pieces += [stick((x, -half, z), (x, half, z), "log", 1.02) for x in (-wide, wide)]
        for s in (-1, 1):
            for i in range(8):
                a = (i + 0.5) / 8
                y, z = s * reach * (1 - a), ridge - (ridge - eave + 0.35) * (1 - a) - 0.05
                pieces.append(stick((-over_ + 0.08, y, z), (over_ - 0.08, y, z), "board-plank", 2.7, 1.6, (0, s * (ridge - eave), reach)))
            pieces += [stick((x, s * (reach + 0.02), eave - 0.45), (x, 0, ridge - 0.12), "board-trim", 1.3, 2.0, (x, 0, 0)) for x in (-over_ + 0.06, over_ - 0.06)]
        front = -deep - 0.19
        pieces += [("window", at(x, front, 1.65)) for x in (-2.35, 2.35)]
        pieces += [("window", at(s * (wide + 0.19), 0, 1.65, rot=(0, 0, s * 90))) for s in (-1, 1)]
        pieces += [("window", at(s * (wide + 0.19), 0, 3.75, rot=(0, 0, s * 90), scale=(0.72, 1, 0.72))) for s in (-1, 1)]
        pieces += [stick((x, front, 0.1), (x, front, 2.25), "board-trim", 1.45, 1.5, (0, -1, 0)) for x in (-0.42, -0.14, 0.14, 0.42)]
        pieces += [stick((-0.72, front - 0.02, 0.1), (-0.72, front - 0.02, 2.4), "board-plank", 0.9, 2.0, (0, -1, 0)), stick((0.72, front - 0.02, 0.1), (0.72, front - 0.02, 2.4), "board-plank", 0.9, 2.0, (0, -1, 0)), stick((-0.85, front - 0.02, 2.36), (0.85, front - 0.02, 2.36), "board-plank", 0.9, 2.0, (0, -1, 0))]
        atlas.prop("cabin", *pieces)
        atlas.far("cabin", 520)
    atlas.after("cabin", together)


def jetty(atlas):
    """Four metres of dock along y from the origin, 3.4 m wide on log piles, its deck 1.1 m above the waterline, a rail along -x. And the post with a lantern, 2.6 m high."""
    from camp import stick
    glass = paint("glow:lamp", "#ffb84c", over(facing(0.3, -0.7, amount=0.5), "#ffe6a4"), rough=0.3, glow=0.95)
    iron = paint("rubber:lamp-iron", "#2f2a2c", over(edge(0.515, 0.57, 0.6), "#6d6468"), rough=0.5)
    atlas.part("lamp", *spun("lamp", rounded([(0.0, -0.44), (0.10, -0.44), (0.14, -0.36), (0.14, -0.10), (0.09, -0.04), (0.0, -0.04)], 0.03), glass, 7, 0.01), 0.6)
    atlas.part("lamp", *spun("lamp-lid", rounded([(0.21, -0.12), (0.20, -0.06), (0.06, 0.06), (0.04, 0.12), (0.0, 0.13)], 0.02), iron, 7, 0.01), 0.4)
    atlas.part("lamp", *spun("lamp-foot", rounded([(0.0, -0.53), (0.15, -0.52), (0.16, -0.42), (0.0, -0.41)], 0.02), iron, 7, 0.01), 0.3)

    def together():
        rng = np.random.default_rng(6)
        pieces = []
        for i in range(12):
            y = (i + 0.5) / 3
            pieces.append(stick((-1.7 + rng.uniform(-0.05, 0.05), y, 1.1), (1.7 + rng.uniform(-0.05, 0.05), y, 1.1), "board-plank", 1.58, 1.3))
        pieces += [stick((x, 0, 0.93), (x, 4.0, 0.93), "log", 0.85) for x in (-1.3, 1.3)]
        for x in (-1.55, 1.55):
            pieces += [stick((x, 0.5, -3.0), (x, 0.5, 2.15 if x < 0 else 1.45), "log", 1.1), ("drift", then(at(rot=(-90, 0, 0)), lambda p, x=x: p * (0.9, 0.17, 1.1) + (x, 0.32, 2.12 if x < 0 else 1.42)))]
        pieces += [stick((-1.55, 0, z), (-1.55, 4.0, z), "log", 0.55) for z in (1.55, 2.0)]
        pieces.append(stick((-1.55, 0.1, 2.10), (-1.55, 3.9, 2.10), "drift", 0.62, 0.62))
        pieces += [stick((1.62, 0.1, 1.12), (1.62, 3.9, 1.12), "drift", 1.2, 0.9), stick((-1.42, 0.3, 1.12), (-1.42, 3.6, 1.12), "drift", 1.1, 0.8)]
        atlas.prop("snow-jetty", *pieces)
        atlas.prop("lantern-post", stick((0, 0, -0.6), (0, 0, 2.6), "log", 0.62), stick((0, 0.12, 2.42), (0, -0.62, 2.42), "log", 0.40), ("lamp", at(0, -0.5, 2.34)), ("drift", then(at(rot=(-90, 0, 0)), lambda p: p * (0.7, 0.09, 0.9) + (0, -0.09, 2.58))))
    atlas.after("jetty", together)


def boom(atlas):
    """Two logs afloat end to end along y, 12 m in all, chained, with snow on their backs."""
    chain = paint("gloss:chain", "#4c4f58", over(edge(0.515, 0.57, 0.5), "#a5abb5"), rough=0.4)
    links = [sweep("link", [(math.cos(a) * 0.07 * (1 if i % 2 else 0.2), i * 0.13 - 0.30 + math.sin(a) * 0.10, math.cos(a) * 0.07 * (0.2 if i % 2 else 1)) for a in np.arange(20) * math.pi / 10], 0.022, chain, sides=8, closed=True) for i in range(5)]
    atlas.part("chain", links, sweep("chain.low", [(0, -0.36, 0), (0, 0.36, 0)], 0.07, chain, sides=4), 0.3)

    def together():
        from camp import stick
        pieces = [("chain", at(0, 0, 0.12))]
        for start, end, roll in ((-6.0, -0.32, 0.05), (0.32, 6.0, -0.04)):
            pieces += [stick((roll, start, 0.10), (-roll, end, 0.10), "log", 2.7), stick((roll, start + 0.3, 0.44), (-roll, end - 0.3, 0.44), "drift", 1.7, 1.0)]
        atlas.prop("log-boom", *pieces)
    atlas.after("boom", together)


MAKERS = {"cabin": (cabin, None), "jetty": (jetty, None), "boom": (boom, None)}
ALWAYS = [timbers]
