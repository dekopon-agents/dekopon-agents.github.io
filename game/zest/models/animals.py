"""The wild ones: whoever leaps out of the water beside a rider, and the crabs on the sand.

One file each in assets/life, holding one mesh with its middle at the origin (the crab stands on it). The face looks
along -y, a leaper's back is up, and every one of them grins. The game turns and moves the whole thing; what bends is
a pair of shape keys, played from -1 to 1:

beat    one stroke of whatever drives it: wings up, legs tucked, tail to its left
bend    the whole body curved to its left

The crab has three of its own: step, wave and pinch.

To add an animal: write a maker here that returns its pieces and its moves, add it to ANIMALS, build it, and give it a
row in sim/leap.js. A course then names it with "animal". Colour is all painted, so each file is one draw.
"""
from cast import *

GLINT = np.array([-0.38, -0.62, 0.68]) / np.linalg.norm([-0.38, -0.62, 0.68])


# --- parts -------------------------------------------------------------------------------------
# A piece is (bake source, light mesh or triangle budget, what it moves with).

def part(name, field, bounds, color, budget, who, cell=0.007, rough=0.30, extra=(), bump=None):
    high = paint(sculpt(name, field, bounds, cell), color, rough, "wild", bump)
    low = reduce(high, budget)
    return (join(name, [high, *extra]) if extra else high), low, who


def eye(centre, size, look, who, iris="#2a1a16", pupil=0.62, budget=110, squash=1.0):
    """A big wet eye. look: which way it stares."""
    look = np.array(look, dtype=float) / np.linalg.norm(look)

    def color(p):
        q = (p - np.array(centre)) / size
        q /= np.linalg.norm(q, axis=1, keepdims=True)
        off = np.arccos(np.clip(q @ look, -1, 1))
        tone = mix("#fffdf8", iris, 1 - smooth(off, pupil + 0.13, pupil + 0.18))
        tone = mix(tone, "#120b0c", 1 - smooth(off, pupil - 0.05, pupil))
        glint = look + (GLINT - look * (GLINT @ look)) * 0.42
        near = np.arccos(np.clip(q @ (glint / np.linalg.norm(glint)), -1, 1))
        small = look - (GLINT - look * (GLINT @ look)) * 0.40
        spark = np.arccos(np.clip(q @ (small / np.linalg.norm(small)), -1, 1))
        return mix(tone, "#ffffff", np.maximum(1 - smooth(near, 0.17, 0.22), 0.8 * (1 - smooth(spark, 0.07, 0.11))))
    ball = ellipsoid(centre, (size, size * squash, size))
    c = np.array(centre)
    return part("eye", ball, (c - size * 1.15, c + size * 1.15), color, budget, who, cell=size / 16, rough=0.08)


def fin(place, color, thick, who, light=(5, 4), fine=(44, 30), rough=0.28):
    """A thin blade. place(u, v) says where it goes: u from its root to its tip, v from -1 to 1 across it."""
    def made(name, rows, cols):
        u, v = (a.ravel() for a in np.meshgrid(np.linspace(0, 1, rows + 1), np.linspace(-1, 1, cols + 1), indexing="ij"))
        e = 1e-3
        middle = place(u, v)
        out = np.cross(place(np.minimum(u + e, 1), v) - place(np.maximum(u - e, 0), v), place(u, np.minimum(v + e, 1)) - place(u, np.maximum(v - e, -1)))
        out /= np.maximum(np.linalg.norm(out, axis=1, keepdims=True), 1e-12)
        deep = (thick * (1 - 0.8 * u) * np.sqrt(np.clip(1 - v ** 4, 0, 1)) * (u < 0.999) + 0.0012)[:, None]
        n, w = len(u), cols + 1
        quads = [(i * w + j, (i + 1) * w + j, (i + 1) * w + j + 1, i * w + j + 1) for i in range(rows) for j in range(cols)]
        rim = [i * w for i in range(rows + 1)] + [rows * w + j for j in range(1, cols + 1)] + [i * w + cols for i in range(rows - 1, -1, -1)]
        faces = quads + [tuple(n + i for i in q[::-1]) for q in quads] + [(a, a + n, b + n, b) for a, b in zip(rim, rim[1:])]
        obj = add(name, np.concatenate([middle + out * deep, middle - out * deep]), faces)
        tones = color(u, v)
        return paint(obj, np.concatenate([tones, tones]), rough, "wild")
    return made("fin", *fine), made("fin.low", *light), who


def rays(u, v, count, skin, tip, line, sharp=0.16):
    """Spines fanning out through a fin, paler toward its edge."""
    ridge = np.abs((v * count / 2) % 1 - 0.5) * 2
    tone = mix(skin, tip, smooth(u, 0.35, 1.0))
    tone = mix(tone, line, (1 - smooth(ridge, sharp, sharp + 0.22)) * 0.75 * (1 - 0.5 * smooth(u, 0.7, 1)))
    return mix(tone, line, smooth(np.maximum(np.abs(v), u), 0.90, 0.97) * 0.55)


def curved(p, amount, start, long, axis=1):
    """Bend a body sideways, its tail far more than its head."""
    p = p.astype(float)
    t = (p[:, axis] - start) / long
    p[:, 0] += amount * np.where(t > 0, t * t, 0.22 * t * t)
    return p


def turn_about(p, at, x=0.0, y=0.0, z=0.0):
    return (p - np.array(at)) @ rotation(x, y, z).T + np.array(at)


def cheeks(p, at, size, color, strength=0.55):
    """Rosy, on both sides of a face looking along -y."""
    d = np.hypot((np.abs(p[:, 0]) - at[0]) / size, (p[:, 2] - at[1]) / size)
    return np.exp(-d ** 2) * (p[:, 1] < 0) * strength, color


def blushing(tone, p, at, size, color="#ff7f86", strength=0.55):
    share, color = cheeks(p, at, size, color, strength)
    return mix(tone, color, share)


# --- the leapers -------------------------------------------------------------------------------

def flying_fish():
    """Wings like a paper plane's and very pleased about it."""
    body = union(ellipsoid((0, -0.10, 0), (0.190, 0.270, 0.190)), cone((0, 0.06, 0.005), (0, 0.46, 0.030), 0.130, 0.034), k=0.12)

    def color(p):
        front = smooth(-p[:, 1], 0.10, 0.34)
        z = p[:, 2] - 0.075 * front + 0.012 * np.sin(p[:, 1] * 24)
        tone = mix("#fffaf0", "#48c9ee", smooth(z, -0.055, -0.025))
        tone = mix(tone, "#1f6be0", smooth(z, 0.020, 0.105))
        tone = mix(tone, "#143f9f", smooth(p[:, 2], 0.120, 0.200) * 0.8)
        return blushing(tone, p, (0.140, -0.035), 0.040)
    face = Face(body, (0, 0.045), 0.170)
    pieces = [part("body", body, ((-0.23, -0.42, -0.23), (0.23, 0.53, 0.23)), color, 520, "body", extra=face.mouth(wide=1.05, top=-0.38, tall=0.62))]
    pieces += [eye((s * 0.098, -0.285, 0.085), 0.076, (s * 0.10, -1, 0.02), "body") for s in (-1, 1)]
    for s in (-1, 1):
        def wing(u, v, s=s):
            half = 0.225 * (0.30 + 0.70 * smooth(u, 0.0, 0.62)) * np.sqrt(np.clip(1 - u ** 5, 0, 1)) * (1 + 0.07 * np.cos(u * 40) * (v > 0.5))
            return np.stack([s * (0.13 + 0.66 * u - 0.05 * u * u), -0.13 + 0.12 * u + v * half + 0.16 * u * u, 0.035 + 0.17 * u + 0.05 * np.sin(u * math.pi) * (1 - v * v)], 1)
        pieces.append(fin(wing, lambda u, v: rays(u, v, 7, "#2fb6f0", "#d9f8ff", "#1a55c4"), 0.012, "wingL" if s > 0 else "wingR", light=(6, 4)))
    for up in (1, -1):
        lobe = lambda u, v, up=up: np.stack([0 * u, 0.44 + 0.27 * u + v * 0.062 * np.sqrt(np.clip(1 - u ** 3, 0, 1)), 0.030 + up * (0.015 + 0.24 * u)], 1)
        pieces.append(fin(lobe, lambda u, v: rays(u, v, 4, "#2fa8ea", "#c4f1ff", "#1a55c4"), 0.012, "body", light=(3, 2)))
    crest = lambda u, v: np.stack([0 * u, 0.08 + v * 0.10 * (1 - 0.6 * u) + 0.10 * u, 0.125 + 0.15 * u], 1)
    pieces.append(fin(crest, lambda u, v: rays(u, v, 4, "#1f6be0", "#8fe0ff", "#143f9f"), 0.010, "body", light=(2, 2)))

    def moves(key, who, p):
        if key == "beat" and who.startswith("wing"):
            s = 1 if who == "wingL" else -1
            return turn_about(p, (s * 0.13, 0, 0.035), y=-s * 46)
        return curved(p, 0.20, -0.02, 0.60) if key == "bend" else p
    return pieces, moves


SALMON = dict(coat=("#ff8f6b", "#e0322f", "#a81d2a", "#ff7d5c"), head=("#fff3d8", "#7dab3f", "#4c7a2a"), spot="#4a1420", fins=("#d93a35", "#ff9c78", "#8d1a28"))
CARP = dict(coat=("#fff0b8", "#ffb21f", "#e07d0c", "#ffe88a"), head=("#fff6da", "#ffc02e", "#ee8a12"), spot="#e8590c", fins=("#ff8f1a", "#ffe08a", "#c9560a"))


def salmon(dress=SALMON, whiskers=False):
    """Dressed for the run: red coat, green head, jaw to match."""
    (belly, side, ridge, glint), (chin, cheek, brow) = dress["coat"], dress["head"]
    body = union(ellipsoid((0, -0.12, 0), (0.200, 0.450, 0.245)), ellipsoid((0, -0.42, 0.010), (0.170, 0.210, 0.185)), cone((0, 0.20, 0.0), (0, 0.66, 0.015), 0.135, 0.050), k=0.10)
    snout = union(body, cone((0, -0.58, 0.035), (0, -0.665, 0.005), 0.085, 0.055), k=0.06)
    if whiskers:
        snout = union(snout, *[cone((s * 0.075, -0.60, -0.02), (s * 0.17, -0.655, -0.13), 0.022, 0.012) for s in (-1, 1)], k=0.02)
    spots = np.random.default_rng(3).uniform((-0.2, -0.36, 0.07), (0.2, 0.55, 0.25), (46, 3))

    def color(p):
        head = 1 - smooth(p[:, 1] + 0.10 * np.abs(p[:, 2]), -0.335, -0.300)
        coat = mix(belly, side, smooth(p[:, 2], -0.17, 0.02))
        coat = mix(coat, ridge, smooth(p[:, 2], 0.10, 0.24))
        scale = np.sin(p[:, 1] * 62) * np.sin((p[:, 2] + p[:, 1] * 0.3) * 62)
        coat = mix(coat, glint, smooth(scale, 0.35, 0.95) * 0.28)
        skin = mix(chin, cheek, smooth(p[:, 2] + 0.05 * smooth(-p[:, 1], 0.5, 0.66), -0.050, 0.010))
        skin = mix(skin, brow, smooth(p[:, 2], 0.08, 0.18) * 0.85)
        tone = mix(coat, skin, head)
        near = np.min(np.linalg.norm(p[:, None] * (1, 1, 0.8) - spots[None] * (1, 1, 0.8), axis=2) if len(p) < 4000 else np.concatenate([np.linalg.norm(q[:, None] * (1, 1, 0.8) - spots[None] * (1, 1, 0.8), axis=2) for q in np.array_split(p, len(p) // 4000 + 1)]), 1)
        tone = mix(tone, dress["spot"], (1 - smooth(near, 0.018, 0.028)) * 0.85)
        return blushing(tone, p, (0.150, -0.045), 0.045, strength=0.40)
    face = Face(snout, (0, 0.040), 0.165)
    pieces = [part("body", snout, ((-0.25, -0.75, -0.28), (0.25, 0.74, 0.28)), color, 620, "body", cell=0.008, extra=face.mouth(wide=1.10, top=-0.34, tall=0.62, teeth=0.30))]
    pieces += [eye((s * 0.112, -0.520, 0.125), 0.080, (s * 0.22, -1, 0.02), "body", iris="#d99a22", pupil=0.50) for s in (-1, 1)]
    red, pale, line = dress["fins"]
    for up in (1, -1):
        lobe = lambda u, v, up=up: np.stack([0 * u, 0.64 + 0.24 * u + v * 0.105 * np.sqrt(np.clip(1 - u ** 3, 0, 1)), 0.015 + up * (0.02 + 0.26 * u)], 1)
        pieces.append(fin(lobe, lambda u, v: rays(u, v, 5, red, pale, line), 0.016, "body", light=(3, 2)))
    back = lambda u, v: np.stack([0 * u, -0.05 + v * 0.150 * (1 - 0.45 * u) + 0.10 * u, 0.215 + 0.19 * u], 1)
    under = lambda u, v: np.stack([0 * u, 0.32 + v * 0.075 * (1 - 0.4 * u) + 0.08 * u, -0.105 - 0.14 * u], 1)
    pieces += [fin(blade_, lambda u, v: rays(u, v, 5, red, pale, line), 0.014, "body", light=(2, 2)) for blade_ in (back, under)]
    for s in (-1, 1):
        flipper = lambda u, v, s=s: np.stack([s * (0.155 + 0.24 * u), -0.24 + 0.10 * u + v * 0.070 * np.sqrt(np.clip(1.02 - u ** 4, 0, 1)), -0.09 - 0.06 * u], 1)
        pieces.append(fin(flipper, lambda u, v: rays(u, v, 5, red, pale, line), 0.013, "finL" if s > 0 else "finR", light=(3, 2)))

    def moves(key, who, p):
        if key == "beat" and who.startswith("fin"):
            s = 1 if who == "finL" else -1
            p = turn_about(p, (s * 0.155, -0.24, -0.09), y=-s * 42)
        return curved(p, 0.30 if key == "bend" else 0.12, -0.10, 0.85)
    return pieces, moves


def carp():
    """The salmon's cousin from the gorge: all gold, with whiskers."""
    return salmon(CARP, whiskers=True)


FROG_ARM = ((0.20, 0.0, 0.08), (0.42, -0.03, 0.15), (0.585, -0.07, 0.36))
FROG_LEG = ((0.14, 0.02, -0.17), (0.40, -0.10, -0.26), (0.375, 0.05, -0.56))


def frog():
    """In armbands, because the water here is up to his knees."""
    trunk = union(ellipsoid((0, 0, 0.0), (0.262, 0.215, 0.262)), ellipsoid((0, -0.035, 0.265), (0.312, 0.240, 0.190)), mirror(sphere((0.170, -0.060, 0.430), 0.098)), k=0.08)
    marks = np.array([(0.10, 0.20, 0.30), (-0.13, 0.20, 0.22), (0.04, 0.22, 0.08), (-0.10, 0.20, -0.05), (0.17, 0.14, 0.12), (0.0, 0.10, 0.44), (-0.24, 0.10, 0.30), (0.25, 0.08, 0.33), (0.16, 0.16, -0.10), (-0.20, 0.12, 0.06)])

    def color(p):
        tone = mix("#4aa82b", "#7ed63f", smooth(p[:, 2], -0.20, 0.36))
        near = np.min(np.stack([np.linalg.norm(p - m, axis=1) / r for m, r in zip(marks, np.linspace(0.075, 0.045, len(marks)))], 1), 1)
        tone = mix(tone, "#2f7d25", (1 - smooth(near, 0.80, 1.0)) * 0.85)
        belly = np.hypot(p[:, 0] / 0.195, (p[:, 2] + 0.045) / 0.205)
        chin = np.hypot(p[:, 0] / 0.265, (p[:, 2] - 0.170) / 0.105)
        tone = mix(tone, "#fdf7cf", (1 - smooth(np.minimum(belly, chin), 0.88, 1.0)) * smooth(-p[:, 1], 0.02, 0.07))
        return blushing(tone, p, (0.235, 0.255), 0.045)
    face = Face(trunk, (0, 0.375), 0.215)
    pieces = [part("trunk", trunk, ((-0.36, -0.32, -0.30), (0.36, 0.26, 0.56)), color, 640, "body", cell=0.008, extra=face.mouth(wide=1.75, top=-0.44, tall=0.66, teeth=0))]
    pieces += [eye((s * 0.170, -0.100, 0.442), 0.084, (s * 0.06, -1, 0.04), "body", iris="#e9b52c", pupil=0.46) for s in (-1, 1)]
    skin = lambda p: mix("#55b52f", "#86dc46", smooth(p[:, 2], -0.60, 0.40))
    for s, side in ((1, "L"), (-1, "R")):
        side_of = lambda points: [np.array(q) * (s, 1, 1) for q in points]
        shoulder, elbow, hand = side_of(FROG_ARM)
        way = (hand - elbow) / np.linalg.norm(hand - elbow)
        across = np.cross(way, (0, -1, 0))
        across /= np.linalg.norm(across)
        tips = [hand + way * 0.125 * math.cos(a) + across * 0.125 * math.sin(a) for a in (-0.85, -0.28, 0.28, 0.85)]
        limb = union(tube([shoulder, elbow, hand], [0.066, 0.052, 0.046], k=0.03), sphere(hand + way * 0.02, 0.052), k=0.03)
        webbed = union(limb, *[cone(hand, t, 0.024, 0.020) for t in tips], k=0.034)
        toes = union(webbed, *[sphere(t, 0.031) for t in tips], k=0.012)
        box_ = np.array([shoulder, elbow, hand, *tips])
        pieces.append(part("arm", toes, (box_.min(0) - 0.08, box_.max(0) + 0.08), skin, 330, "arm" + side))
        at_, lean = shoulder + (elbow - shoulder) * 0.62, elbow - shoulder
        turned_ = np.degrees(math.atan2(lean[0], lean[2]))
        band = lambda p, at_=at_, turned_=turned_: smin(torus(at_, 0.070, 0.040, rot=(0, turned_, 0))(p), torus(at_ + lean * 0.17, 0.066, 0.036, rot=(0, turned_, 0))(p), 0.02)
        stripe = lambda p, at_=at_, lean=lean: mix("#ff7a1a", "#fff6e6", smooth(0.016 - np.abs((p - at_ - lean * 0.09) @ (lean / np.linalg.norm(lean))), -0.003, 0.003))
        pieces.append(part("band", band, (at_ - 0.15, at_ + 0.16), stripe, 200, "arm" + side, rough=0.18))
        hip, knee, ankle = side_of(FROG_LEG)
        sole = [ankle + np.array([s * x, y, z]) for x, y, z in ((0.02, -0.16, -0.05), (0.10, -0.15, -0.05), (0.17, -0.10, -0.05))]
        leg = union(tube([hip, knee], [0.105, 0.062], k=0.03), tube([knee, ankle], [0.060, 0.040], k=0.03), k=0.04)
        leg = union(union(leg, *[cone(ankle, t, 0.034, 0.022) for t in sole], k=0.045), *[sphere(t, 0.033) for t in sole], k=0.012)
        box_ = np.array([hip, knee, ankle, *sole])
        pieces.append(part("leg", leg, (box_.min(0) - 0.12, box_.max(0) + 0.12), skin, 360, "leg" + side))

    def moves(key, who, p):
        s = np.array([-1 if who.endswith("R") else 1, 1, 1])
        if key == "beat" and who.startswith("leg"):
            return reach(p * s, FROG_LEG, ((0.15, 0.0, -0.15), (0.40, -0.20, 0.00), (0.30, -0.06, -0.27))) * s
        if key == "beat" and who.startswith("arm"):
            return reach(p * s, FROG_ARM, ((0.20, 0.0, 0.08), (0.40, -0.08, 0.02), (0.43, -0.22, 0.20))) * s
        if key == "bend":
            if who == "armL":
                p = reach(p.astype(float), FROG_ARM, ((0.20, 0.0, 0.08), (0.40, -0.02, 0.22), (0.44, -0.05, 0.49)))
            return turn_about(p, (0, 0, -0.1), y=-13)
        return p
    return pieces, moves


def manta():
    """Modelled standing up, belly to the front: that is where a manta keeps its smile."""
    span = 1.62

    def outline(p):
        s = np.clip(np.abs(p[..., 0]) / span, 0, 0.999)
        top = 0.46 - 0.26 * s - 0.68 * s ** 3
        low = -0.52 * (1 - s) ** 1.5 - 0.06 - 0.45 * s ** 2
        return s, (top + low) / 2, np.maximum((top - low) / 2, 0.012), 0.215 * (1 - s) ** 1.35 + 0.018

    def flat(p):
        s, middle, chord, deep = outline(p)
        d = (np.sqrt(((p[..., 2] - middle) / chord) ** 2 + (p[..., 1] / deep) ** 2) - 1) * np.minimum(chord, deep)
        return np.maximum(d, np.abs(p[..., 0]) - span)
    shape = union(flat, mirror(tube([(0.205, -0.02, 0.40), (0.262, -0.055, 0.60), (0.215, -0.120, 0.725)], [0.085, 0.062, 0.036], k=0.03)), k=0.07)
    freckles = np.random.default_rng(8).uniform((-1.1, -0.3), (1.1, 0.42), (60, 2))

    def color(p):
        s = np.abs(p[:, 0]) / span
        belly = mix("#fffdf6", "#b9c8f2", smooth(s, 0.42, 0.80) * 0.9)
        belly = mix(belly, "#5a6fc6", smooth(s, 0.76, 0.95))
        _, middle, chord, _ = outline(p)
        belly = mix(belly, "#7f95dc", smooth(np.abs(p[:, 2] - middle) / chord, 0.82, 0.96) * smooth(s, 0.20, 0.34))
        back = mix("#2c3f9c", "#18225f", smooth(s, 0.1, 0.9))
        patch = np.hypot((np.abs(p[:, 0]) - 0.34) / 0.24, (p[:, 2] - 0.20 + 0.3 * np.abs(p[:, 0])) / 0.10)
        back = mix(back, "#a9bdfb", (1 - smooth(patch, 0.80, 1.05)) * 0.9)
        near = np.min(np.stack([np.hypot(p[:, 0] - x, p[:, 2] - z) / (0.012 + 0.016 * (i % 3)) for i, (x, z) in enumerate(freckles)], 1), 1)
        back = mix(back, "#cfdbff", (1 - smooth(near, 0.7, 1.0)) * 0.8)
        tone = mix(belly, back, smooth(p[:, 1], -0.012, 0.010))
        tone = mix(tone, "#2c3f9c", smooth(p[:, 2], 0.58, 0.63))
        return blushing(tone, p, (0.400, 0.110), 0.085, "#ff8f9e", 0.65)
    face = Face(shape, (0, 0.265), 0.360)
    gills = [face.stroke([(s * (0.62 - 0.07 * i), -1.28 - 0.17 * i), (s * (0.42 - 0.04 * i), -1.35 - 0.17 * i), (s * (0.24 - 0.02 * i), -1.32 - 0.17 * i)], 0.030, "#93a4d8") for i in range(3) for s in (-1, 1)]
    pieces = [part("body", shape, ((-span - 0.03, -0.27, -0.62), (span + 0.03, 0.27, 0.80)), color, 1050, "body", cell=0.013, extra=[*face.mouth(wide=1.30, top=-0.36, tall=0.66, teeth=0.26), *gills])]
    pieces += [eye((s * 0.270, -0.125, 0.365), 0.128, (-s * 0.04, -1, -0.02), "body", iris="#2747b8", pupil=0.52) for s in (-1, 1)]
    tail = curve([(0, 0.03, -0.44), (0.0, 0.05, -0.80), (0.03, 0.06, -1.12), (-0.02, 0.10, -1.44)], 20)
    pieces.append((paint(sweep("tail", tail, np.linspace(0.042, 0.010, 20), sides=12), "#24338a", 0.3, "wild"), sweep("tail.low", tail[[0, 5, 10, 15, 19]], np.linspace(0.042, 0.010, 5), sides=5), "tail"))

    def moves(key, who, p):
        p = p.astype(float)
        if key == "beat":
            s = np.clip(np.abs(p[:, 0]) / span, 0, 1)
            p[:, 1] += 0.86 * s ** 1.7
            p[:, 0] *= 1 - 0.17 * s ** 2
            return p
        return curved(p * (1, 1, -1), 0.34, 0.20, 1.6, axis=2) * (1, 1, -1)
    return pieces, moves


def sailfish():
    """All sail and sword, and showing off both."""
    body = union(ellipsoid((0, -0.22, 0), (0.165, 0.600, 0.225)), cone((0, 0.20, 0.0), (0, 0.98, 0.0), 0.130, 0.034), k=0.14)
    bill = union(body, cone((0, -0.70, 0.045), (0, -1.60, 0.075), 0.070, 0.007), cone((0, -0.68, -0.045), (0, -0.985, -0.055), 0.070, 0.020), k=0.055)
    flank = lambda p: p[:, 2] + 0.018 * np.sin(p[:, 1] * 15)

    def color(p):
        tone = mix("#fdfcff", "#7fd0f4", smooth(flank(p), -0.105, -0.055))
        tone = mix(tone, "#2468e0", smooth(flank(p), -0.025, 0.055))
        tone = mix(tone, "#1a2f92", smooth(p[:, 2], 0.075, 0.170))
        bars = smooth(np.sin(p[:, 1] * 27), 0.55, 0.85) * smooth(p[:, 1], -0.42, -0.34) * (1 - smooth(p[:, 1], 0.55, 0.70))
        tone = mix(tone, "#a8ecff", bars * 0.55 * smooth(p[:, 2], -0.07, -0.02))
        tone = mix(tone, "#26306f", smooth(-p[:, 1], 1.00, 1.20) * 0.9)
        d = np.hypot((p[:, 1] + 0.525) / 0.055, (p[:, 2] + 0.060) / 0.045)
        return mix(tone, "#ff8f9c", np.exp(-d ** 2) * 0.6)
    smiles = []
    for s in (-1, 1):
        line = curve([(-0.955, -0.010), (-0.800, -0.022), (-0.655, -0.052), (-0.560, -0.030), (-0.505, 0.030)], 30)
        hits, normals = surface(bill, [(s, y, z) for y, z in line], (-s, 0, 0))
        smiles.append(paint(sweep("smile", hits, 0.0125 * np.sin(np.linspace(0.45, math.pi - 0.35, 30)) ** 0.6, sides=8, flat=0.6, normals=normals), "#231a45", 0.4, "wild"))
        lid = curve([(-0.715, 0.135), (-0.640, 0.172), (-0.545, 0.166)], 20)
        hits, normals = surface(bill, [(s, y, z) for y, z in lid], (-s, 0, 0))
        smiles.append(paint(sweep("brow", hits + normals * 0.006, 0.0165 * np.sin(np.linspace(0.45, math.pi - 0.45, 20)) ** 0.6, sides=8, flat=0.6, normals=normals), "#0f1a4f", 0.4, "wild"))
    pieces = [part("body", bill, ((-0.21, -1.64, -0.26), (0.21, 1.05, 0.26)), color, 760, "body", cell=0.009, extra=smiles)]
    pieces += [eye((s * 0.110, -0.620, 0.072), 0.092, (s * 1, -0.62, 0.03), "body", iris="#f0b429", pupil=0.50) for s in (-1, 1)]
    dots = np.random.default_rng(5).uniform((0.10, -0.9), (0.88, 0.9), (44, 2))

    def cloth(u, v):
        tone = rays(u, v, 17, "#3a55e6", "#8a5cf0", "#1c2a8f", 0.10)
        near = np.min(np.stack([np.hypot((u - a) * 0.8, (v - b) * 0.62) for a, b in dots], 1), 1)
        return mix(tone, "#141c63", (1 - smooth(near, 0.026, 0.040)) * 0.9)

    def sail(u, v):
        tall = 0.80 * np.clip(1 - np.abs((v + 0.30) / 1.32) ** 3.2, 0, 1) ** 0.7 * (1 + 0.022 * np.cos(v * 17 * math.pi / 2 * 2) * u) + 0.02
        y = -0.02 + v * 0.62 + 0.16 * u
        return np.stack([0.035 * np.sin(v * 5) * u, y, 0.225 * np.sqrt(np.clip(1 - ((y - 0.16 * u + 0.22) / 0.85) ** 2, 0, 1)) - 0.030 + tall * u], 1)
    pieces.append(fin(sail, cloth, 0.012, "sail", light=(4, 12), fine=(70, 150)))
    for up in (1, -1):
        lobe = lambda u, v, up=up: np.stack([0 * u, 0.93 + 0.30 * u ** 1.4 + v * 0.085 * np.sqrt(np.clip(1.01 - u ** 2, 0, 1)), up * (0.01 + 0.50 * u)], 1)
        pieces.append(fin(lobe, lambda u, v: rays(u, v, 4, "#2347c0", "#5e8df2", "#141f6b"), 0.017, "body", light=(5, 2)))
    for s in (-1, 1):
        flipper = lambda u, v, s=s: np.stack([s * (0.13 + 0.20 * u), -0.38 + 0.30 * u + v * 0.055 * np.sqrt(np.clip(1.01 - u ** 3, 0, 1)), -0.09 - 0.17 * u], 1)
        pieces.append(fin(flipper, lambda u, v: rays(u, v, 4, "#2347c0", "#5e8df2", "#141f6b"), 0.012, "body", light=(3, 2)))

    def moves(key, who, p):
        if key == "bend":
            return curved(p, 0.42, -0.35, 1.45)
        p = p.astype(float)
        p[:, 0] += 0.15 * np.sin((p[:, 1] + 0.5) * 2.6) * smooth(p[:, 1], -0.7, 0.3)
        return p
    return pieces, moves


# --- on the sand -------------------------------------------------------------------------------

CLAW = {1: ((0.33, -0.12, 0.27), (0.57, -0.24, 0.30), (0.62, -0.33, 0.47)), -1: ((0.33, -0.12, 0.27), (0.54, -0.25, 0.27), (0.56, -0.35, 0.40))}


def crab():
    """One claw much too big for the rest."""
    body = both(ellipsoid((0, 0, 0.300), (0.420, 0.300, 0.265)), plane((0, 0, 0.145), (0, 0, -1)), k=0.08)
    shell_ = union(body, mirror(tube([(0.115, -0.130, 0.460), (0.138, -0.175, 0.620)], [0.050, 0.038])), k=0.03)
    dots = np.array([(0.10, 0.12), (-0.14, 0.10), (0.24, 0.02), (-0.27, -0.01), (0.02, 0.20), (-0.05, -0.02), (0.30, 0.13), (-0.28, 0.14), (0.14, -0.06)])

    def color(p):
        tone = mix("#ffd9a0", "#ff6a3d", smooth(p[:, 2], 0.150, 0.235))
        tone = mix(tone, "#e63a2a", smooth(p[:, 2], 0.30, 0.48) * 0.85)
        near = np.min(np.stack([np.hypot(p[:, 0] - x, p[:, 1] - y) / (0.030 + 0.012 * (i % 3)) for i, (x, y) in enumerate(dots)], 1), 1)
        tone = mix(tone, "#ffc27a", (1 - smooth(near, 0.75, 1.0)) * smooth(p[:, 2], 0.33, 0.38) * (p[:, 2] < 0.52))
        return blushing(tone, p, (0.250, 0.285), 0.050, "#ff4f6a", 0.6)
    face = Face(body, (0, 0.375), 0.235)
    pieces = [part("body", shell_, ((-0.46, -0.34, 0.11), (0.46, 0.34, 0.70)), color, 440, "body", cell=0.008, extra=face.mouth(wide=1.25, top=-0.02, tall=0.62, teeth=0.30))]
    pieces += [eye((s * 0.140, -0.190, 0.705), 0.118, (-s * 0.10, -1, 0.04), "eyes") for s in (-1, 1)]
    red = lambda p: mix("#ffb58a", "#f2512f", smooth(p[:, 2], 0.02, 0.16))
    for s in (1, -1):
        for i, y in enumerate((-0.05, 0.08, 0.19)):
            joints = [(s * 0.32, y, 0.235), (s * 0.545, y * 1.45, 0.330), (s * 0.660, y * 1.9 - 0.02, 0.0)]
            q = np.array(joints)
            pieces.append(part("leg", tube(joints, [0.048, 0.040, 0.014], k=0.02), (q.min(0) - 0.06, q.max(0) + 0.06), red, 64, f"leg{'LR'[s < 0]}{i}"))
        big = 1.45 if s > 0 else 0.92
        shoulder, elbow, wrist = (np.array(j) * (s, 1, 1) for j in CLAW[s])
        limb = tube([shoulder, elbow, wrist], [0.050, 0.046, 0.044], k=0.02)
        way = frame(wrist - elbow).astype(np.float32)
        hand = lambda p: (p - wrist.astype(np.float32)) @ way / big
        fixed = union(ellipsoid((0, 0, 0.085), (0.098, 0.062, 0.098)), tube([(s * 0.055, 0, 0.120), (s * 0.085, 0, 0.215), (s * 0.030, 0, 0.295)], [0.052, 0.042, 0.012], k=0.02), k=0.04)
        finger = tube([(-s * 0.055, 0, 0.115), (-s * 0.105, 0, 0.205), (-s * 0.055, 0, 0.285)], [0.044, 0.034, 0.011], k=0.02)
        tips = lambda p, hand=hand: mix(mix("#ff6a3d", "#e63a2a", smooth(hand(p)[:, 2], 0.0, 0.14)), "#fff3dc", smooth(hand(p)[:, 2], 0.215, 0.255))
        middle = wrist + way[:, 2] * 0.15 * big
        room = 0.20 * big
        pieces.append(part("claw", lambda p, limb=limb, fixed=fixed, hand=hand, big=big: smin(limb(p), fixed(hand(p)) * big, 0.03), (np.minimum(middle - room, shoulder - 0.06), np.maximum(middle + room, shoulder + 0.06)), tips, 250, "clawL" if s > 0 else "clawR", rough=0.22))
        pieces.append(part("finger", lambda p, finger=finger, hand=hand, big=big: finger(hand(p)) * big, (middle - room, middle + room), tips, 90, "fingerL" if s > 0 else "fingerR", rough=0.22))

    def moves(key, who, p):
        p = p.astype(float)
        s = -1 if "R" in who else 1
        flip = np.array([s, 1, 1])
        if key == "step" and who.startswith("leg"):
            on = 1 if (int(who[-1]) + (s < 0)) % 2 else -1
            foot = np.clip((0.32 - p[:, 2]) / 0.32, 0, 1)
            p[:, 0] += 0.105 * on * foot
            p[:, 2] += 0.095 * max(on, 0) * foot
        if key == "step" and who == "eyes":
            p[:, 0] += 0.02
        if who[:-1] in ("claw", "finger"):
            shoulder, elbow, wrist = CLAW[s]
            to = {"wave": ((0.33, -0.10, 0.29), (0.60, -0.10, 0.44), (0.56, -0.12, 0.74)), "pinch": ((0.33, -0.12, 0.29), (0.47, -0.33, 0.42), (0.27, -0.50, 0.50))}.get(key)
            if key == "wave" and s < 0:
                to = None
            if key == "pinch" and who.startswith("finger"):
                big, way = 1.45 if s > 0 else 0.92, frame(np.array(wrist) - np.array(elbow))
                hinge = np.array(wrist) + way @ np.array([-0.055, 0, 0.115]) * big
                q = (p * flip - hinge) @ way
                q = q @ rotation(y=24).T
                p = (q @ way.T + hinge) * flip
            if to:
                p = reach(p * flip, CLAW[s], to) * flip
        if key == "pinch" and who == "eyes":
            p = (p - (0, -0.19, 0.705)) * (0.92, 1, 0.80) + (0, -0.22, 0.680)
        if key == "wave" and who == "eyes":
            p[:, 2] += 0.030
        return p
    return pieces, moves


ANIMALS = {"flying-fish": flying_fish, "salmon": salmon, "carp": carp, "frog": frog, "manta": manta, "sailfish": sailfish, "crab": crab}
KEYS = {"crab": ("step", "wave", "pinch")}


def animal(name, size=1024):
    pieces, moves = ANIMALS[name]()
    entries = []
    for i, (high, low, who) in enumerate(pieces):
        low = low if isinstance(low, bpy.types.Object) else reduce(high, low)
        for key in KEYS.get(name, ("beat", "bend")):
            keep(low, key, moves(key, who, points_of(low)))
        entries.append((high, low, f"{who}-{i}", (0, 0, 0), 0))
    everyone = bake_apart(name, entries, size, normal=2, reach=0.028)
    one = split(everyone, name, 0)
    bpy.data.objects.remove(everyone)
    skin_ = one.data.materials[0]
    skin_.name = f"gloss:{name}@{name}"
    one.data.polygons.foreach_set("material_index", np.zeros(len(one.data.polygons), dtype=np.int32))
    one.data.materials.clear()
    one.data.materials.append(skin_)
    for key in KEYS.get(name, ("beat", "bend")):
        spots = np.empty(len(one.data.vertices) * 3, dtype=np.float32)
        one.data.attributes[key].data.foreach_get("vector", spots)
        reshape(one, key, spots)
        one.data.attributes.remove(one.data.attributes[key])
    tidy(one)
    print(name, triangles(one), "triangles")
    return one


def preview_animal(out, name):
    """At rest and at each end of its shape keys, from the front and the side."""
    pieces, moves = ANIMALS[name]()
    bpy.data.objects["floor"].hide_render = True
    for obj in bpy.data.objects:
        if ".low" in obj.name:
            obj.hide_render = True
    keys = KEYS.get(name, ("beat", "bend"))
    wide = {"manta": 3.7, "sailfish": 3.0, "salmon": 1.8, "carp": 1.8, "flying-fish": 1.8, "crab": 1.9}.get(name, 1.75)
    rest = [points_of(high) for high, *_ in pieces]
    looks = [("rest", lambda who, p: p)] + [(key, lambda who, p, key=key: moves(key, who, p)) for key in keys]
    for label, move in looks:
        for (high, _, who), p in zip(pieces, rest):
            high.data.vertices.foreach_set("co", np.asarray(move(who, p), dtype=np.float32).ravel())
            high.data.update()
        for view, yaw, height in (("front", 24, 0.8), ("side", 80, 0.8), ("back", 200, 1.6)) if label == "rest" else (("front", 24, 0.8),):
            shoot(out / f"{name}-{label}-{view}.png", target=(0, 0, 0.4 if name == "crab" else 0), yaw=yaw, height=height, distance=9, size=(620, 620), samples=24, ortho=wide)


TARGETS = {name: (lambda name=name: export(f"life/{name}", [animal(name)])) for name in ANIMALS}
PREVIEWS = {name: (lambda out, name=name: preview_animal(out, name)) for name in ANIMALS}
