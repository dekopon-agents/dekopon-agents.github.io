"""The Cedar Cove set: checkpoint arch, half-slice buoy, reef and the vault on its island."""
from land import granite, rough_stone
from propkit import *

CLEAR = 4.25


def grooved(field, axis, pitch, depth, width=0.012, wander=0.02, seed=1):
    """Long board lines cut into timber."""
    others = [i for i in range(3) if i != axis]

    def result(p):
        lines = 0
        for k in others:
            v = p[..., k] / pitch + wander / pitch * noise(np.stack([p[..., axis] * 1.3, 0 * p[..., k], 0 * p[..., k] + k], -1) + seed) + 0.5
            lines = np.maximum(lines, np.exp(-((v % 1.0 - 0.5) * pitch / width) ** 2))
        return field(p) + depth * lines
    return result


def cedar(name="wood:cedar", axis=2, scale=3.2, foot=None):
    return wood(name, "#a4632f", "#5f3216", "#d9975a", axis=axis, scale=scale, depth=0.022, foot=foot, rough=0.5)


def cedar_arch(atlas):
    """Posts 8.5 m apart leave 7 m clear and 4 m of headroom above the waterline."""
    timber = cedar()
    lean = lambda p, lo, hi: np.interp(p[..., 2], [-0.2, 4.6], [hi, lo])
    post = lambda p: length(np.maximum(np.abs(p[..., :2]) - lean(p, 0.33, 0.47)[..., None] + 0.05, 0)) + np.minimum(np.max(np.abs(p[..., :2]) - lean(p, 0.33, 0.47)[..., None] + 0.05, -1), 0) - 0.05
    shaft = grooved(both(post, lambda p: np.abs(p[..., 2] - 2.3) - 2.4), 2, 0.30, 0.040, 0.020, 0.05)
    solid(atlas, "arch-post", shaft, ((-0.56, -0.56, -0.2), (0.56, 0.56, 4.75)), 0.022, timber, 190, weight=0.85)
    cap = union(box((0, 0, 4.86), (0.55, 0.55, 0.17), 0.05), box((0, 0, 5.06), (0.40, 0.40, 0.07), 0.03), k=0.02)
    knob = lathe("cap-knob", rounded([(0.0, 5.10), (0.36, 5.10), (0.46, 5.24), (0.44, 5.36), (0.0, 5.74)], [0, 0.04, 0.06, 0.05, 0]), timber, 8)
    solid(atlas, "arch-post", grooved(cap, 0, 0.42, 0.018, 0.012), ((-0.62, -0.62, 4.64), (0.62, 0.62, 5.18)), 0.018, cedar("wood:cedar-x", 0), 110, weight=0.85)
    atlas.part("arch-post", knob, low_of(knob), 0.85)
    gold = paint("gloss:binding", "#ffbf2a", over(cloud(5, 0.42, 0.68, amount=0.4), "#ffd75e"), over(edge(0.488, 0.44, 0.95), "#a86506"), rough=0.30, coat=0.6)
    square = lambda size, z, count: [(math.copysign(abs(math.cos(a)) ** 0.42, math.cos(a)) * size, math.copysign(abs(math.sin(a)) ** 0.42, math.sin(a)) * size, z) for a in np.arange(count) * 2 * math.pi / count + math.pi / count]
    wraps = [sweep("wrap", square(0.480, z, 96), 0.062, gold, sides=16, closed=True) for z in (1.06, 1.17, 1.28)]
    low = sheet("wrap.low", np.array([square(0.500, 0.98, 12), square(0.548, 1.02, 12), square(0.545, 1.32, 12), square(0.495, 1.36, 12)]), gold, True)
    atlas.part("arch-post", wraps, low, 0.6)
    block = rough_stone(box((0, 0, 0), (0.76, 0.76, 0.56), 0.10), 17, 0.045, 0.045, 5, 0.6)
    solid(atlas, "arch-post", block, ((-0.88, -0.88, -0.65), (0.88, 0.88, 0.66)), 0.026, granite(), 260, weight=0.42)
    # Half of the bow, mirrored; it springs from the inside of the post.
    centre, inner = 0.55, 3.55

    def bow(p):
        x, y, z = p[..., 0], p[..., 1], p[..., 2]
        r = np.hypot(x, (z - centre) * 1.02)
        main = np.maximum(np.abs(r - inner - 0.62) - 0.27, np.abs(y) - 0.24)
        under = np.maximum(np.abs(r - inner - 0.20) - 0.11, np.abs(y) - 0.32)
        over_ = np.maximum(np.abs(r - inner - 0.95) - 0.075, np.abs(y) - 0.31)
        lines = 0.045 * np.exp(-((((r - inner) / 0.27) % 1.0 - 0.5) * 0.27 / 0.034) ** 2) * (np.abs(y) > 0.18)
        d = np.minimum(np.minimum(main + lines, under), over_) - 0.03
        return np.maximum(np.maximum(d, x - 4.25), 1.35 - z)
    curved = paint("wood:bow", "#a4632f", over(tone(0, 0.45, 0.85, 0.8), "#5f3216"), over(tone(1, 0.5, 0.9, 0.6), "#d9975a"), over(edge(0.515, 0.57, 0.7), "#e2a366"), over(edge(0.488, 0.44, 0.85), "#3f1f0c"), rough=0.5)
    high = sculpt("bow", bow, ((-0.03, -0.40, 1.3), (4.35, 0.40, 5.25)), 0.024, curved)
    p = points_of(high)
    r, a = np.hypot(p[:, 0], (p[:, 2] - centre) * 1.02), np.arctan2(p[:, 2] - centre, p[:, 0])
    run = np.stack([r * 9, p[:, 1] * 9, a * 2.2], 1).astype(np.float32)
    toned(high, 0.5 + 0.6 * noise(run) + 0.3 * noise(run * (3.1, 3.1, 1.5) + 3), 0.5 + 0.6 * noise(run * (0.7, 0.7, 1) + 9))
    atlas.part("bow", high, reduce(high, 620), 0.8)
    backing = both(lambda q: np.hypot(q[..., 0], q[..., 2] - 2.55) - 2.96, lambda q: np.abs(q[..., 0]) - 1.48, plane((0, 0, 4.02), (0, 0, -1)), lambda q: np.abs(q[..., 1]) - 0.30, k=0.04)
    crest = union(both(lambda q: np.hypot(q[..., 0], (q[..., 2] - 3.72) * 1.02) - 1.62, plane((0, 0, 4.02), (0, 0, -1)), lambda q: np.abs(q[..., 1]) - 0.38, k=0.05), backing, k=0.01)
    roof = lambda p: both(lambda q: np.abs(np.hypot(q[..., 0], (q[..., 2] - 2.55) * 1.0) - 3.02) - 0.115, lambda q: np.abs(q[..., 0]) - 1.72, lambda q: np.abs(q[..., 1]) - 0.47, lambda q: 3.0 - q[..., 2], k=0.05)(p)
    fronts = []
    for toward in ((0, 1, 0), (0, -1, 0)):
        fronts += slices("half", flat_place((0, 0, 4.22), (1.22, 1.02), toward, back=1.4), crest, 6, 0.9, 0.06, 9, 1.0, rind=paint("gloss:arch-rind", "#ffa01a", rough=0.3), juicy=juice(9, "arch-juice"), white=pith("arch-pith"))
    solid(atlas, "crest", crest, ((-1.72, -0.44, 3.95), (1.72, 0.44, 5.6)), 0.024, cedar("wood:cedar-crest", 0), 420, *fronts, weight=1.4)
    solid(atlas, "crest", grooved(roof, 0, 0.24, 0.03, 0.016), ((-1.85, -0.55, 4.9), (1.85, 0.55, 5.75)), 0.024, cedar("wood:cedar-roof", 0), 240, weight=0.8)
    for name, color, shade in (("gold", "#ffc024", "#e29a10"), ("cream", "#fff4dc", "#e6cfa2")):
        cloth = paint(f"cloth:pennant-{name}", color, over(cloud(4, 0.42, 0.68, amount=0.4), shade), rough=0.7, bump=weave(420, 0.0016))
        rows = lambda t, s: np.array([[(u * 0.27 * (1 - v) * s, 0.02 * math.sin(v * 5), -0.56 * v) for u in np.linspace(1, -1, 5)] for v in t])
        atlas.part(f"pennant-{name}", moved_flip(sheet("pennant", rows(np.linspace(0, 1, 20), 1.0), cloth)), moved_flip(sheet("pennant.low", rows((0, 0.5, 0.985), 0.97)[:, ::2], cloth)), 0.6)

    def together():
        pieces = []
        for flip in (None, True):
            side = lambda move=None: mirrored(move) if flip else (move or at())
            pieces += [("arch-post", side(at(x=CLEAR))), ("bow", side())]
        pieces.append("crest")
        for i in range(8):
            a = math.radians(90 + (i - 3.5) * 9.2)
            r = 3.66
            pieces.append((f"pennant-{'gold' if i % 3 else 'cream'}", then(flap(i), at(math.cos(a) * r, 0, centre + math.sin(a) * r / 1.02 + 0.02))))
        atlas.prop("cedar-arch", *pieces)
    atlas.after("cedar-arch", together)


def flap(phase):
    return lambda p: p + np.stack([0 * p[:, 0], 0.05 * np.sin(p[:, 2] * 6 + phase * 1.7) * np.clip(-p[:, 2] / 0.5, 0, 1), 0 * p[:, 0]], 1)


def moved_flip(obj):
    obj.data.flip_normals()
    return obj


def buoy_cedar(atlas):
    """Half a slice in a cedar frame, bobbing on a banded tub."""
    amber = wood("wood:amber", "#d8862a", "#96500f", "#f6b85a", axis=0, scale=7, depth=0.010, rough=0.3)
    base = 0.30
    dome = lambda p: both(lambda q: np.sqrt((q[..., 0] / 0.60) ** 2 + ((q[..., 2] - base) / 0.60) ** 2 + (q[..., 1] / 0.44) ** 2) * 0.44 - 0.44, plane((0, 0, base), (0, 0, -1)), k=0.02)(p)
    niche = both(lambda p: np.hypot(p[..., 0], p[..., 2] - base) - 0.455, lambda p: 0.225 - np.abs(p[..., 1]), k=0.01)
    ring = tube([(math.cos(a) * 0.125, 0, base + 0.70 + math.sin(a) * 0.125) for a in np.linspace(0, 2 * math.pi, 25)], 0.052, k=0.004)
    field = union(cut(dome, niche, k=0.015), ring, k=0.05)
    high = []
    for toward in ((0, 1, 0), (0, -1, 0)):
        high += slices("half", flat_place((0, 0, base + 0.095), (0.44, 0.40), toward, back=1.0), field, 5, 0.32, 0.03, 24, 1.0, rind=paint("gloss:cove-rind", "#ff9a14", rough=0.3))
    solid(atlas, "buoy-cedar", field, ((-0.66, -0.50, 0.26), (0.66, 0.50, 1.22)), 0.0105, amber, 1300, *high, weight=2.4)
    tub = wood("wood:tub", "#8c7a66", "#54463a", "#bda88c", axis=2, scale=7, depth=0.012, foot=0.05)
    line = rounded([(0.0, -0.42), (0.52, -0.42), (0.62, -0.30), (0.66, 0.14), (0.0, 0.14)], [0, 0.06, 0.08, 0.02, 0])
    tub_high = lathe("tub", line, tub, 180)
    p = points_of(tub_high)
    a = np.arctan2(p[:, 1], p[:, 0])
    dent = 1 - 0.018 * np.exp(-((((a / (2 * math.pi) * 16) % 1.0) - 0.5) / 0.06) ** 2)
    tub_high.data.vertices.foreach_set("co", (p * np.stack([dent, dent, 1 + 0 * dent], 1)).astype(np.float32).ravel())
    atlas.part("buoy-cedar", tub_high, lathe("tub.low", thin(line, 0.01), tub, 22), 0.8)
    deck = rounded([(0.62, 0.13), (0.72, 0.13), (0.72, 0.29), (0.0, 0.31)], [0, 0.02, 0.03, 0], 6)
    atlas.part("buoy-cedar", *spun("tub-rim", deck, tub, 22, 0.008), 0.9)
    atlas.after("buoy-cedar", lambda: atlas.prop("buoy-cedar", "buoy-cedar"))


def vault(atlas):
    """The broker's vault, sprouting: a tunnel with the door on its own hinge. The way in faces -y.

    vault-door has its origin on the hinge, at x -1.50 y -1.62 of the vault. The opening is an arch 2.6 wide from a sill at 0.45 to 3.35."""
    steel = paint("metal:vault", "#8f959c", over(cloud(1.6, 0.42, 0.66, amount=0.5), "#a9afb4"), over(cloud(5, 0.54, 0.70, (1, 1, 0.4), amount=0.35), "#6f757e"), over(edge(0.515, 0.57, 0.7), "#d3d8da"), over(edge(0.488, 0.44, 0.9), "#3f444c"), over(rising(0.6, 0.0, amount=0.4), "#5f646c"), rough=0.42, metal=0.25)
    bright = paint("metal:wheel", "#d5dade", over(edge(0.515, 0.57, 0.5), "#ffffff"), over(edge(0.488, 0.44, 0.8), "#6b7078"), rough=0.25, metal=0.25)
    gold = paint("metal:hoard", "#ffbe2e", over(cloud(3, 0.42, 0.68, amount=0.5), "#ffd866"), over(edge(0.515, 0.57, 0.7), "#fff0a8"), over(edge(0.488, 0.44, 0.95), "#a4600a"), rough=0.28, metal=0.2)
    arch_of = lambda grow: (lambda q: np.where(q[..., 1] > 2.05, np.hypot(q[..., 0], q[..., 1] - 2.05) - 1.75 - grow, np.maximum(np.abs(q[..., 0]) - 1.75, -q[..., 1]) - grow))
    through = plate(arch_of(-0.33), 3.0, 0.0)
    lips = [both(plate(arch_of(0.10), 0.16, 0.05, middle=side * 1.42), lambda p: -arch_of(-0.22)(np.stack([p[..., 0], p[..., 2]], -1)), k=0.04) for side in (-1, 1)]
    bolts = [sphere((math.cos(a) * 1.69, side * 1.60, 2.05 + math.sin(a) * 1.69), 0.075) for side in (-1, 1) for a in np.radians((15, 50, 90, 130, 165))] + [sphere((x, side * 1.60, z), 0.075) for side in (-1, 1) for x in (-1.69, 1.69) for z in (0.55, 1.4)]
    solid(atlas, "vault", cut(union(plate(arch_of(0.0), 1.45, 0.10), *lips, *bolts, k=0.02), through, k=0.02), ((-1.95, -1.80, -0.05), (1.95, 1.80, 4.0)), 0.028, steel, 1500, weight=0.6)
    # Deposit boxes all the way through, so what shines when the door opens is worth having.
    lining = cut(plate(arch_of(-0.25), 1.36, 0.02), plate(arch_of(-0.47), 3.0, 0.0), k=0.01)

    def boxes(p):
        round_ = np.where(p[..., 2] > 2.05, np.arctan2(p[..., 2] - 2.05, np.abs(p[..., 0])) * 1.27 + 2.05, p[..., 2])
        lines = [np.exp(-(((v / pitch) % 1.0 - 0.5) * pitch / 0.016) ** 2) for v, pitch in ((round_, 0.30), (p[..., 1] + 0.17, 0.34))]
        return lining(p) + 0.03 * np.maximum(*lines)
    solid(atlas, "vault", boxes, ((-1.60, -1.44, 0.20), (1.60, 1.44, 3.65)), 0.022, gold, 900, weight=0.7)
    block = rough_stone(box((0, 0, -0.62), (2.30, 1.98, 0.62), 0.16), 31, 0.06, 0.055, 4, 0.8)
    solid(atlas, "vault", block, ((-2.5, -2.2, -1.35), (2.5, 2.2, 0.1)), 0.036, granite(), 460, weight=0.35)
    sprout = tube([(0, 0, 3.70), (0.02, 0, 4.05), (0, 0, 4.28)], [0.10, 0.075, 0.07], k=0.03)
    solid(atlas, "vault", sprout, ((-0.2, -0.2, 3.6), (0.2, 0.2, 4.4)), 0.015, paint("leaf:sprout", "#74ad24", rough=0.5), 60, weight=0.6)
    door = plate(arch_of(-0.33), 0.12, 0.05, middle=-1.60)
    ring = union(torus((0, -1.74, 1.95), 0.80, 0.085, rot=(90, 0, 0)), cylinder((0, -1.69, 1.95), 0.80, 0.05, 0.03, rot=(90, 0, 0)))
    hinges = [cylinder((-1.50, -1.62, z), 0.12, 0.28, 0.03) for z in (0.95, 2.35)]
    studs = [sphere((math.cos(a) * 1.18, -1.73, 2.02 + math.sin(a) * 1.18), 0.07) for a in np.radians((20, 60, 120, 160))] + [sphere((x, -1.73, 0.62), 0.07) for x in (-1.18, 1.18)]
    solid(atlas, "vault-door", union(door, *hinges, *studs, k=0.02), ((-1.68, -1.86, 0.25), (1.50, -1.42, 3.55)), 0.022, steel, 420, weight=0.8)
    solid(atlas, "vault-door", ring, ((-0.95, -1.86, 1.0), (0.95, -1.58, 2.9)), 0.018, steel, 300, weight=0.8)
    spokes = [cone((0, -1.94, 1.95), (math.cos(a) * 0.50, -1.94, 1.95 + math.sin(a) * 0.50), 0.055, 0.050) for a in np.arange(5) * 2 * math.pi / 5 + math.pi / 2]
    knobs = [sphere((math.cos(a) * 0.52, -1.94, 1.95 + math.sin(a) * 0.52), 0.095) for a in np.arange(5) * 2 * math.pi / 5 + math.pi / 2]
    wheel = union(cylinder((0, -1.90, 1.95), 0.17, 0.14, 0.04, rot=(90, 0, 0)), *spokes, *knobs, k=0.05)
    solid(atlas, "vault-door", wheel, ((-0.70, -2.09, 1.2), (0.70, -1.70, 2.65)), 0.014, bright, 420, weight=0.9)
    # Locking bars on the inside.
    bars = [cone((0, -1.42, 1.95), (math.cos(a) * 1.15, -1.42, 1.95 + math.sin(a) * 1.15), 0.07, 0.07) for a in np.radians((0, 60, 120, 180, 240, 300))]
    solid(atlas, "vault-door", union(cylinder((0, -1.46, 1.95), 0.34, 0.09, 0.03, rot=(90, 0, 0)), *bars, k=0.03), ((-1.3, -1.60, 0.7), (1.3, -1.28, 3.2)), 0.018, bright, 260, weight=0.6)
    atlas.after("vault", lambda: atlas.prop("vault", "vault", *[("cove-leaf", arch(1.0, a, 42, 4, 1.55, 0, 0, (0, 0, 4.22))) for a in (4, 176)]))
    atlas.after("vault-door", lambda: atlas.prop("vault-door", ("vault-door", at(x=1.50, y=1.62))))


def coral(atlas):
    """Four reef colours: two finger clumps, a branching one and a knobbly one."""
    kinds = (("pink", "#f0365c", "#ff7f8e", "#a0143e", 5, 24, 0.108, 0.70), ("gold", "#ff9a0c", "#ffc93c", "#b84c04", 8, 32, 0.086, 0.42),
             ("plum", "#b234b4", "#ea7ddc", "#621a78", 12, 19, 0.072, 0.58), ("rust", "#ee5a1c", "#ff9a52", "#8c2412", 21, 22, 0.060, 0.52))
    for name, color, tip, deep, seed, count, girth, reach in kinds:
        rng = np.random.default_rng(seed)
        fingers = []
        for i in range(count):
            up = 1 - (i + 0.5) / count * 0.92
            a = i * 2.39996 + rng.uniform(-0.2, 0.2)
            flat = math.sqrt(1 - up * up)
            out = np.array([math.cos(a) * flat, math.sin(a) * flat, up * 0.95 + 0.12])
            base = np.array([out[0] * 0.18, out[1] * 0.18, 0.02])
            stretch = reach * rng.uniform(0.78, 1.12)
            knee = base + out * stretch * 0.55
            end = base + (out + np.array([0, 0, 0.22])) * stretch
            r = girth * rng.uniform(0.85, 1.15)
            fingers.append(union(cone(base, knee, r * 0.80, r * 0.92), cone(knee, end, r * 0.92, r * 1.10), k=0.02))
            if name in ("plum", "rust"):
                turn = np.array([-out[1], out[0], 0.5]) * rng.choice([-1, 1])
                fingers.append(cone(knee, knee + (out * 0.7 + turn * 0.6) * stretch * 0.42, r * 0.8, r * 0.85))
        field = warp(union(*fingers, ellipsoid((0, 0, 0.0), (0.30, 0.30, 0.16)), k=0.035), 0.012, 9, seed)
        span = reach * 1.35 + 0.18
        skin = paint(f"stone:coral-{name}", color, over(lambda n: remap(n, n("ShaderNodeVectorMath", {0: n("ShaderNodeTexCoord").outputs["Object"]}, operation="LENGTH").outputs["Value"], reach * 0.72, reach * 1.18), tip),
                     over(lambda n, reach=reach: remap(n, n("ShaderNodeVectorMath", {0: n("ShaderNodeTexCoord").outputs["Object"]}, operation="LENGTH").outputs["Value"], reach * 0.70, reach * 0.25), deep), over(edge(0.488, 0.44, 0.7), deep), over(cloud(60, 0.56, 0.68, amount=0.4), tip), rough=0.6, bump=grit(70, 0.006, 2.0))
        solid(atlas, f"coral-{name}", both(field, plane((0, 0, -0.06), (0, 0, -1))), ((-span, -span, -0.1), (span, span, span)), 0.0125, skin, 1500, weight=0.9, trim=0.0)
        atlas.after(f"coral-{name}", lambda name=name: atlas.prop(f"coral-{name}", f"coral-{name}"))


def cove_leaf(atlas):
    leaf_part(atlas, "cove-leaf", 1.0, 0.25, weight=0.6)


MAKERS = {"arch": (cedar_arch, None), "buoy": (buoy_cedar, None), "vault": (vault, None), "coral": (coral, None)}
ALWAYS = [cove_leaf]
