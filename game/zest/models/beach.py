"""Palms, umbrellas, rope fence and bunting."""
from propkit import *


# --- palm --------------------------------------------------------------------------------------

FROND, TRUNK, LOBES = 2.35, 4.7, 8


def frond_grid(rows, cols, relief=1.0):
    """One broad frond lying along +z with its upper side toward +y; also returns groove, rib and height tones."""
    s, v = np.meshgrid(rows, cols, indexing="ij")
    t = np.clip((s - 0.05) / 0.95, 0, 1)
    wide = 0.46 * np.sin(math.pi * np.clip(t, 0, 1) ** 0.74) ** 0.72 * (1 - 0.18 * t) + 0.022 * (1 - t)
    f = (t * LOBES) % 1.0
    lobe = np.sqrt(np.clip(1 - np.abs(2 * f ** 0.8 - 1) ** 3.0, 0, 1))
    a = np.abs(v)
    reach = 1 - 0.46 * (1 - lobe) * a ** 1.6 * np.clip(t * 9, 0, 1)
    x = v * wide * reach
    z = FROND * (s + 0.115 * a ** 1.15 * np.sin(math.pi * np.clip(s, 0, 1)) ** 0.8)
    groove = np.exp(-(np.minimum(f, 1 - f) / 0.14) ** 2) * np.clip(a * 3, 0, 1) * np.clip(t * 9, 0, 1)
    rib = np.exp(-(x / 0.020) ** 2)
    y = -0.17 * a ** 1.7 * (wide / 0.46) + relief * ((1 - a ** 3) * (0.020 * np.sin(math.pi * f) * a - 0.030 * groove) + 0.020 * rib * (1 - 0.6 * t))
    return np.stack([x, y, z], -1)[:, ::-1], groove[:, ::-1].ravel(), np.clip(1.6 * rib, 0, 1)[:, ::-1].ravel(), s[:, ::-1].ravel()


def palm_parts(atlas):
    blade = paint("leaf:frond", "#7ba41b",
                  over(cloud(2.6, 0.40, 0.66, amount=0.6), "#9bbb28"), over(tone(2, 0.55, 1.0, 0.50), "#bcc83a"), over(tone(2, 0.30, 0.0, 0.70), "#4a7419"),
                  over(tone(0, 0.25, 1.0, 0.70), "#456b16"), over(tone(1, 0.35, 0.9, 0.85), "#d3dc68"), rough=0.46,
                  bump=lambda n: (n("ShaderNodeTexNoise", {"Vector": n("ShaderNodeVectorMath", {0: n("ShaderNodeTexCoord").outputs["Object"], 1: (1, 1, 0.35)}, operation="MULTIPLY").outputs[0], "Scale": 26.0, "Detail": 2.0}).outputs[0], 0.010))
    grid, *tones = frond_grid(np.linspace(0, 1, 260), np.linspace(-1, 1, 61))
    high = toned(sheet("frond", grid, blade), *tones)
    rows = sorted({0.0, 0.05, 1.0} | {0.05 + 0.95 * (i + f) / LOBES for i in range(LOBES) for f in (0.0, 0.32, 0.80) if i + f > 0})
    low = sheet("frond.low", frond_grid(np.array(rows), np.array([-0.96, -0.5, 0, 0.5, 0.96]), 0.3)[0], blade)
    atlas.part("frond", high, low, 1.5)

    bark = paint("wood:bark", "#a57d55", over(cloud(5, 0.42, 0.66, (1, 1, 0.5), warp=0.6, amount=0.7), "#c39c6d"), over(cloud(16, 0.52, 0.72, (1, 1, 0.12), amount=0.55), "#6d4527"),
                 over(tone(0, 0.3, 1.0, 0.70), "#64422a"), over(tone(1, 0.4, 1.0, 0.45), "#dcb585"), rough=0.7, bump=fibres(2, 14, 0.014))
    angle, z = np.meshgrid(np.arange(96) * 2 * math.pi / 96, np.linspace(0, TRUNK, 480))
    rng = np.random.default_rng(4)
    wobble = sum(rng.uniform(0.04, 0.10) * np.sin(angle * k + rng.uniform(0, 6) + z * rng.uniform(1.2, 2.6)) for k in (1, 2, 3))
    f = (z / 0.33 + wobble) % 1.0
    girth = np.interp(z, [0, 0.35, 0.9, 2.4, TRUNK], [0.40, 0.335, 0.275, 0.225, 0.185])
    radius = girth * (1 + 0.10 * f ** 1.8 - 0.05 * np.exp(-(f / 0.10) ** 2))
    high = sheet("trunk", np.stack([np.cos(angle) * radius, np.sin(angle) * radius, z], -1), bark, closed=True)
    toned(high, np.exp(-(f / 0.13) ** 2).ravel(), np.clip((f - 0.62) / 0.3, 0, 1).ravel() * (f < 0.97).ravel())
    angle, z = np.meshgrid(np.arange(11) * 2 * math.pi / 11, np.array([0, 0.35, 0.9, 1.5, 2.1, 2.7, 3.3, 3.9, 4.35, TRUNK]))
    girth = np.interp(z, [0, 0.35, 0.9, 2.4, TRUNK], [0.40, 0.335, 0.275, 0.225, 0.185]) * 1.05
    atlas.part("trunk", high, sheet("trunk.low", np.stack([np.cos(angle) * girth, np.sin(angle) * girth, z], -1), bark, closed=True), 0.8)

    husk = paint("wood:husk", "#8d572c", over(cloud(5, 0.42, 0.68, amount=0.7), "#ad7340"), over(cloud(22, 0.52, 0.70, (1, 1, 0.3), amount=0.45), "#5d361b"),
                 over(edge(0.492, 0.44, 0.95), "#33190c"), over(facing(0.1, 1.0, amount=0.45), "#cf985a"), over(facing(-0.1, -0.9, amount=0.45), "#4c2a15"), rough=0.55, bump=fibres(2, 16, 0.012))
    nuts = [sphere((math.cos(a) * 0.215, math.sin(a) * 0.215, -0.02 + 0.05 * math.sin(3 * a)), 0.195) for a in np.arange(5) * 2 * math.pi / 5 + 0.3]
    field = union(cone((0, 0, -0.25), (0, 0, 0.10), 0.19, 0.14), *nuts, k=0.012)
    high = sculpt("nuts", field, ((-0.45, -0.45, -0.47), (0.45, 0.45, 0.47)), 0.011, husk)
    atlas.part("nuts", high, reduce(high, 300), 1.0)


def frond_move(azimuth, start, end, scale=1.0, roll=0.0, bow=0.0, base=(0, 0, 0.13)):
    """Arch a frond outward from the crown: angles above the horizon at its base and tip."""
    s = np.linspace(0, 1, 40)
    lift = np.radians(start + (end - start) * s ** 1.15)
    swing = math.radians(azimuth) + np.radians(bow) * s ** 1.5
    out = np.stack([np.cos(swing), np.sin(swing), 0 * s], 1)
    ahead = out * np.cos(lift)[:, None] + np.array([0, 0, 1]) * np.sin(lift)[:, None]
    up = -out * np.sin(lift)[:, None] + np.array([0, 0, 1]) * np.cos(lift)[:, None]
    side = np.cross(up, ahead)
    up = up * math.cos(math.radians(roll)) + side * math.sin(math.radians(roll))
    path = np.concatenate([[(0, 0, 0)], np.cumsum((ahead[1:] + ahead[:-1]) / 2 * FROND / 39, 0)]) * scale
    path += np.array(base) + out[0] * 0.05
    return along(path, up, stretch=scale)


def palm(atlas, name, spine, fronds):
    path = curve(spine, 60)
    bend = along(path, (0, 1, 0))
    bend = along(path, (0, 1, 0), stretch=bend.length / TRUNK)
    top = path[-1]
    ahead = path[-1] - path[-2]
    lean = math.degrees(math.atan2(ahead[0], ahead[2]))
    crown = at(*top, rot=(0, lean * 0.35, 0))
    atlas.prop(name, ("trunk", bend), ("nuts", then(at(z=0.02, scale=1.12), crown)), *[("frond", then(frond_move(*f), crown)) for f in fronds])
    atlas.far(name, 380)


def palms(atlas):
    palm(atlas, "palm-1", [(0, 0, -0.35), (0.10, 0, 0.7), (0.42, 0, 2.1), (0.98, 0, 3.4), (1.62, 0, 4.35)], [
        (165, 88, -40, 1.0, 8, -10), (5, 66, -50, 1.02, -6, 10), (62, 52, -74, 0.98, -4, 6), (-26, 36, -84, 1.02, 5, -8), (-68, 58, -72, 1.0, -6, 8),
        (-112, 34, -92, 0.96, 4, 6), (-152, 62, -62, 1.04, -4, -8), (178, 40, -80, 1.0, 6, 8), (128, 56, -66, 1.0, 0, 12), (28, 30, -90, 0.94, 0, 4)])
    palm(atlas, "palm-2", [(0, 0, -0.35), (-0.03, 0, 0.8), (0.02, 0, 1.9), (0.20, 0, 2.9), (0.50, 0, 3.75)], [
        (20, 86, -46, 0.98, 4, 12), (-8, 58, -62, 1.0, -4, -10), (40, 40, -84, 0.94, 4, 8), (-44, 40, -80, 0.98, 6, 10), (-84, 64, -62, 1.0, -4, -10),
        (-124, 36, -86, 0.96, 2, 8), (-168, 60, -60, 1.0, 5, -6), (156, 38, -84, 0.96, -6, 8), (108, 54, -70, 0.98, 3, -8), (74, 30, -92, 0.92, 0, 6)])


# --- umbrella ------------------------------------------------------------------------------------

SPREAD, PANELS = 1.36, 8


def panel_grid(rows, cols):
    """One panel of the canopy between two ribs, hanging a short hem past the rim."""
    half = math.pi / PANELS
    s, u = np.meshgrid(rows, cols, indexing="ij")
    r, hem = np.clip(s, 0, 1), np.clip(s - 1, 0, 1)
    pull = np.cos(half) / np.cos(u * half) * (1 - 0.055 * (1 - u ** 2) * r ** 2)
    pull = pull + (1 - pull) * 0.35
    out = SPREAD * (r + hem * 0.10) * pull
    z = 0.56 * (1 - r ** 1.85) - hem * 0.62 * (1 - 0.35 * u ** 2) + 0.050 * (1 - u ** 2) * np.sin(math.pi * r ** 1.3)
    return np.stack([out * np.cos(u * half), out * np.sin(u * half), z], -1)[:, ::-1]


def umbrella_parts(atlas):
    for name, color, shade in (("coral", "#f47a5e", "#d85a44"), ("cream", "#fff0da", "#f0d2b0"), ("teal", "#24b1ad", "#158b8c")):
        cloth = paint(f"cloth:panel-{name}", color, over(cloud(4, 0.40, 0.68, amount=0.22), shade), over(tone(0, 0.5, 1.0, 0.45), shade), over(tone(1, 0.5, 1.0, 0.55), shade), rough=0.72, bump=weave(500, 0.0016))
        rows, cols = np.concatenate([np.linspace(0, 1, 70), np.linspace(1.004, 1.12, 14)]), np.linspace(-1, 1, 50)
        s, u = np.meshgrid(rows, cols, indexing="ij")
        high = toned(sheet(f"panel-{name}", panel_grid(rows, cols), cloth), np.exp(-((1 - np.abs(u)) / 0.030) ** 2)[:, ::-1].ravel(), np.exp(-((s - 0.965) / 0.008) ** 2)[:, ::-1].ravel())
        atlas.part(f"panel-{name}", high, sheet("panel.low", panel_grid(np.array([0, 0.28, 0.55, 0.80, 1.0, 1.12]), np.array([-1, -0.5, 0, 0.5, 1])), cloth), 0.9)
    pole = wood("wood:pole", "#b9814d", "#7c4d2b", "#e2b67c", scale=9)
    atlas.part("umbrella-pole", *spun("umbrella-pole", rounded([(0.0, -0.35), (0.043, -0.34), (0.040, 2.30), (0.0, 2.30)], 0.01), pole, 8), 0.7)
    knob = paint("wood:knob", "#c98d52", over(facing(0.3, 1.0, amount=0.5), "#edc189"), rough=0.45)
    atlas.part("umbrella-knob", *spun("umbrella-knob", rounded([(0.075, -0.045), (0.075, -0.005), (0.040, 0.015), (0.030, 0.035), (0.052, 0.075), (0.030, 0.118), (0.0, 0.122)], 0.03), knob, 9, 0.004), 1.0)
    rib = sweep("rib", [(0.04, 0, 0), (1, 0, 0)], 0.011, pole, sides=8)
    atlas.part("umbrella-rib", rib, sweep("rib.low", [(0.04, 0, 0), (1, 0, 0)], 0.013, pole, sides=3), 0.4)


def umbrellas(atlas):
    for name, color in (("umbrella-coral", "panel-coral"), ("umbrella-teal", "panel-teal")):
        pieces = [(color if i % 2 else "panel-cream", at(z=1.92, rot=(0, 0, i * 360 / PANELS))) for i in range(PANELS)]
        # Ribs run just under the seams from a collar on the pole to the rim.
        slope = math.degrees(math.atan2(0.34, 1.02))
        pieces += [("umbrella-rib", then(at(rot=(0, slope, 0), scale=1.05), at(z=2.36, rot=(0, 0, (i + 0.5) * 360 / PANELS)))) for i in range(PANELS)]
        atlas.prop(name, *pieces, "umbrella-pole", ("umbrella-knob", at(z=2.485)))
        atlas.far(name, 130)


# --- rope, fence, bunting ----------------------------------------------------------------------

ROPE = 0.5


def rope_parts(atlas):
    """Half a metre of rope that repeats end to end."""
    hemp = paint("wood:hemp", "#d9a765", over(cloud(40, 0.45, 0.65, amount=0.4), "#b57f41"), over(tone(0, 0.6, 0.1, 0.9), "#7a4c25"), over(tone(0, 0.7, 1.0, 0.6), "#f5d59c"), rough=0.8, bump=fibres(2, 60, 0.002, 0.4))
    strands = []
    for k in range(3):
        t = np.linspace(-0.02, ROPE + 0.02, 180)
        a = t / ROPE * 2 * math.pi * 4 + k * 2 * math.pi / 3
        strand = sweep("strand", np.stack([np.cos(a) * 0.0165, np.sin(a) * 0.0165, t], 1), 0.0180, hemp, sides=12)
        toned(strand, np.clip((np.hypot(*points_of(strand)[:, :2].T) - 0.016) / 0.0185, 0, 1))
        strands.append(strand)
    angle, z = np.meshgrid(np.arange(6) * math.pi / 3, np.array([0, ROPE / 2, ROPE]))
    rope = join("rope", strands)
    atlas.part("rope", rope, sheet("rope.low", np.stack([np.cos(angle) * 0.0320, np.sin(angle) * 0.0320, z], -1), hemp, closed=True), 1.6)
    angle, z = np.meshgrid(np.arange(6) * math.pi / 3, np.linspace(0, ROPE, 6))
    coil = sheet("coil.low", np.stack([np.cos(angle) * 0.0320, np.sin(angle) * 0.0320, z], -1), hemp, closed=True)
    atlas.part("rope-coil", low_of(rope, "coil"), coil, 1.4)

def coil(size, lift, lean=0.0):
    """Two half turns of rope around a square post."""
    a = np.linspace(0, 2 * math.pi, 41)
    soft = lambda v: np.sign(v) * np.abs(v) ** 0.72 * size
    path = np.stack([soft(np.cos(a)), soft(np.sin(a)), lift + lean * np.sin(a)], 1)
    stretch = along(path).length / (2 * ROPE)
    return [("rope-coil", along(path, start=i * ROPE * stretch, stretch=stretch)) for i in (0, 1)]


def ropes(path, count):
    move = along(path)
    stretch = move.length / (ROPE * count)
    return [("rope", along(path, start=i * ROPE * stretch, stretch=stretch)) for i in range(count)]


def fence_parts(atlas):
    timber = wood("wood:post", "#b98351", "#754a2a", "#e5b981", scale=9, foot=0.30)
    post = warp(box((0, 0, 0.33), (0.114, 0.114, 0.60), 0.034), 0.012, 5, 3)
    bevel = [plane((0, 0, 0.93), n) for n in ((1, 0, 0.9), (-1, 0, 0.9), (0, 1, 0.9), (0, -1, 0.9))]
    split = union(*[cone((x, y, 0.35), (x * 1.02, y, 0.95), 0.003, 0.009) for x, y in ((0.04, -0.121), (-0.121, 0.03), (0.122, -0.04), (-0.03, 0.122))])
    field = cut(both(post, *[grow(b, 0.058) for b in bevel], k=0.02), split, k=0.008)
    high = sculpt("post", field, ((-0.15, -0.15, -0.29), (0.15, 0.15, 0.96)), 0.0065, timber)
    atlas.part("post", high, reduce(open_bottom(low_of(high), -0.2), 130), 1.1)
    bpy.data.objects["post.low"].hide_render = True


def fences(atlas):
    loops = [turn for h in (0.52, 0.80) for turn in coil(0.128, h, 0.012)]
    atlas.prop("rope-fence", "post", *loops, *[r for h in (0.52, 0.80) for r in ropes(sag((0.09, 0, h), (1.91, 0, h), 0.075, 13), 4)])
    atlas.prop("rope-fence-end", "post", *loops)
    atlas.far("rope-fence", 130)


FLAG = (0.36, 0.44)


def flag_grid(rows, cols):
    t, u = np.meshgrid(rows, cols, indexing="ij")
    wide = FLAG[0] / 2 * (1 - t) + 0.006 * t
    return np.stack([u * wide, 0.018 * np.sin(u * 2.2 + t * 2.5), -FLAG[1] * t + 0.03 * (t < 0)], -1)


def bunting_parts(atlas):
    for name, color, shade in (("coral", "#f27f62", "#d25d45"), ("teal", "#35b5ae", "#1f918f"), ("lemon", "#ffe29a", "#ecc06a"), ("orange", "#f8a84c", "#dc842f")):
        cloth = paint(f"cloth:flag-{name}", color, over(cloud(7, 0.42, 0.66, amount=0.45), shade), over(tone(0, 0.5, 1.0, 0.6), shade), rough=0.72, bump=weave(700, 0.0012))
        rows, cols = np.linspace(-0.02, 1, 60), np.linspace(1, -1, 40)
        t, u = np.meshgrid(rows, cols, indexing="ij")
        wide = FLAG[0] / 2 * (1 - t)
        high = toned(sheet(f"flag-{name}", flag_grid(rows, cols), cloth), np.maximum(np.exp(-(((1 - np.abs(u)) * wide - 0.022) / 0.005) ** 2), np.exp(-((t - 0.05) / 0.012) ** 2)).ravel())
        low = sheet("flag.low", flag_grid(np.array([-0.01, 0.33, 0.66, 0.985]), np.array([0.97, 0, -0.97])), cloth)
        for obj in (high, low):
            obj.data.flip_normals()
        atlas.part(f"flag-{name}", high, low, 0.9)
    timber = bpy.data.materials["wood:post"]
    profile = rounded([(0.095, -0.35), (0.082, 0.5), (0.070, 3.02), (0.062, 3.04), (0.062, 3.09), (0.088, 3.12), (0.088, 3.19), (0.050, 3.26), (0.0, 3.27)], 0.02)
    atlas.part("bunting-pole", *spun("bunting-pole", profile, timber, 9, 0.007), 0.7)


def flutter(phase):
    return lambda p: p + np.stack([0 * p[:, 0], 0.055 * np.sin(p[:, 2] * 7 + phase) * np.clip(-p[:, 2] / FLAG[1], 0, 1), 0 * p[:, 0]], 1)


def buntings(atlas):
    span = 5.0
    cord = sag((0, 0, 0), (span, 0, 0), 0.40, 40)
    colors = ("coral", "orange", "lemon", "teal", "coral", "lemon", "orange", "teal", "coral", "lemon")
    pieces = []
    for i, color in enumerate(colors):
        t = (i + 0.5) / len(colors)
        x = t * span
        z = -0.40 * 4 * t * (1 - t)
        tilt = math.degrees(math.atan2(0.40 * 4 * (1 - 2 * t), span))
        pieces.append((f"flag-{color}", then(flutter(i * 1.9), at(x, 0, z, rot=(6 * math.sin(i * 2.3), tilt, 7 * math.sin(i * 1.7))))))
    thin_rope = lambda move: then(lambda p: p * (0.45, 0.45, 1), move)
    line = along(cord)
    count = 5
    stretch = line.length / (ROPE * count)
    pieces += [("rope", thin_rope(along(cord, start=i * ROPE * stretch, stretch=stretch))) for i in range(count)]
    atlas.prop("bunting", *pieces)
    atlas.prop("bunting-pole", "bunting-pole", *coil(0.085, 2.96, 0.02))


MAKERS = {"palm": (palm_parts, palms), "umbrella": (umbrella_parts, umbrellas), "fence": (lambda atlas: (rope_parts(atlas), fence_parts(atlas)), fences), "bunting": (bunting_parts, buntings)}
