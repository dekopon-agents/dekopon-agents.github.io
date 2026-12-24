"""Botanically these are all fruit: the other three rivals' stand-ins, a fourth to choose from, and their own fans.

Made the way cast.py makes its cast, on the same bones and with the same moves, so the game never has to know which
of the two is on the water.
"""
from cast import *


def around(p):
    """The angle round the upright axis, 0 at the front."""
    return np.arctan2(p[..., 0], -p[..., 1])


def before(p, middle, half):
    """1 over the face, where relief would spoil the drawing."""
    return np.exp(-(((p[..., 0] / half[0]) ** 2 + ((p[..., 2] - middle) / half[1]) ** 2) ** 2)) * (p[..., 1] < 0)


def ribbed(base, count, deep, middle, half, calm=0.85, sharp=0.5):
    """Grooves from pole to pole, softer over the face. Returns the shape and how far into a groove a point is."""
    groove = lambda p: 1 - np.abs(np.cos(around(p) * count / 2)) ** sharp
    held = lambda p: 1 - calm * before(p, middle, half)
    return (lambda p: base(p) + deep * groove(p) * held(p) * smooth(np.hypot(p[..., 0], p[..., 1]), 0.02, 0.14)), (lambda p: groove(p) * held(p))


def lobes(at, half, out, thick=0.60, k=0.030, taper=0.20):
    """A pepper: four fat cushions round a hollow, one of them to the front, square at the shoulders and narrower at the foot."""
    x, y, z = half
    middle = np.array(at)
    front = [ellipsoid(tuple(middle + (0, s * out[1], 0)), (x * 0.76, y * thick, z)) for s in (-1, 1)]
    side = mirror(ellipsoid(tuple(middle + (out[0], 0, 0.012)), (x * thick, y * 0.76, z * 0.96)))
    whole = union(*front, side, ellipsoid(tuple(middle), (x * 0.70, y * 0.70, z * 0.84)), k=k)

    def shaped(p):
        up = np.clip((p[..., 2] - middle[2]) / z, -1.2, 1.2)
        wide = 1 + taper * 0.5 * up - 0.10 * up ** 4
        return whole(np.stack([(p[..., 0] - middle[0]) / wide + middle[0], (p[..., 1] - middle[1]) / wide + middle[1], p[..., 2]], -1)) * 0.86
    return shaped


def stalk(line, thick, color="#5d9c2a", kind="leaf"):
    """A stout stem: its bake source and its light twin."""
    path = curve(line, 18)
    radii = np.interp(np.linspace(0, 1, 18), np.linspace(0, 1, len(thick)), thick)
    tone = np.repeat(mix(color, "#c3cf6c", smooth(np.linspace(0, 1, 18), 0.80, 0.94)), 16, 0)
    return paint(sweep("stem", path, radii, sides=16), tone, 0.42, kind=kind), sweep("stem.low", path[[0, 6, 11, 17]], radii[[0, 6, 11, 17]], sides=7)


def topped(root, specs, stem, stout, color="#5d9c2a", light=7, **look):
    """Leaves and a stout stem for a rival, swinging together."""
    high, low = leaves(specs, light=light, kind="leaf", **look)
    more, less = stalk(stem, stout, color)
    return ("body", join("leaves", [high, more]), join("leaves.low", [low, less]), "close", (0, 0, 0), sway(root))


def sprig(specs, stem, stout, color="#5d9c2a", light=4, **look):
    """The same for a fan."""
    high, low = leaves(specs, light=light, **look)
    more, less = stalk(stem, stout, color, "fruit")
    return join("leaves", [high, more]), join("leaves.low", [low, less]), "leaf"


GREEN = ("#2f7a1c", "#569f28", "#a9d24e")


# --- rivals ------------------------------------------------------------------------------------

def sweatband(field, color="#fff3de", stripes=("#19a79c",)):
    """Terry cloth round the forehead."""
    high_ = lambda p: (p[..., 2] - 1.238 + 0.15 * p[..., 1])
    band = lambda p, more=0.0: np.maximum(np.maximum(np.abs(high_(p)) - 0.036, field(p) - 0.012 - more + 9 * np.maximum(np.abs(high_(p)) - 0.018, 0) ** 2 * 6), -field(p) - 0.02)
    bounds = ((-0.48, -0.44, 1.08), (0.48, 0.44, 1.40))

    def tone(p):
        return mix(color, stripes[0], smooth(0.0135 - np.abs(high_(p)), -0.0015, 0.0015))
    high = paint(sculpt("band", band, bounds, 0.0045), tone, 0.85, "cloth", weave(160, 0.0022), "cloth")
    source = sculpt("band.low", band, bounds, 0.007)
    low = reduce(source, 560)
    bpy.data.objects.remove(source)
    return ("body", high, low, "close", (0, 0, 0), follow(["head"]))


def roma():
    """The tomato: squat, shiny, never lets up and never quite steers."""
    plain = cut(ellipsoid((0, 0, 1.095), (0.408, 0.356, 0.286)), sphere((0, 0, 1.475), 0.125), k=0.10)
    shape, groove = ribbed(plain, 6, 0.030, 1.09, (0.27, 0.19), sharp=0.9)

    def color(p):
        tone = mix("#c9170f", "#ee2f1a", smooth(p[:, 2], 0.82, 1.08))
        tone = mix(tone, "#ff6a30", 0.75 * smooth(p[:, 2], 1.24, 1.37))
        return mix(tone, "#b3130f", 0.55 * groove(p))
    top = (0, 0, 1.352)
    specs = [ring(14 + k * 60, 0.050, (0.015, 0.0), (0.100, 0.040), (0.200, 0.022), (0.290 + 0.02 * (k % 2), 0.035 + 0.045 * (k % 2)), at=top, bend=0.8 * (-1) ** k) for k in range(6)]

    def grin(face):
        look = dict(wide=0.98, top=-0.42, tall=0.50)
        parts = face.mouth(lips=0.026, teeth=0.44, **look)
        # Room for a straw.
        parts.append(face.fill(np.array([(-0.045, -0.478), (0.045, -0.478), (0.040, -0.712), (-0.040, -0.712)]), 0.0052, "#571411", 0.5, rings=3))
        return join("smile", parts), face.cover(face.jaw(**look, count=30) * [1.05, 1.0])
    pieces = [head_piece(shape, ((-0.44, -0.40, 0.77), (0.44, 0.40, 1.44)), color, plain, rough=0.17)]
    pieces += skin_pieces("#e32a18") + [jersey("#19a79c", "#fff3de"), shorts("#f0b429", "#fff3de"), *shoes("#fff3de", "#19a79c"), sweatband(plain)]
    pieces.append(topped(top, specs, [(0, 0, 1.33), (0.004, 0, 1.400), (0.020, 0, 1.450), (0.055, 0, 1.485)], [0.030, 0.022, 0.024, 0.029], colors=GREEN))
    pieces += mouths(plain, grin, dict(wide=1.0, top=-0.38, tall=0.62))
    brows = [("browR", [(-0.040, 1.196), (-0.108, 1.222), (-0.186, 1.206)], 0.0150, [(0.040, 1.212), (0.112, 1.236), (0.190, 1.216)]), ("browL", [(0.040, 1.196), (0.108, 1.222), (0.186, 1.206)], 0.0150, [(0.040, 1.212), (0.112, 1.236), (0.190, 1.216)])]
    return plain, pieces, brows


def moustache(field):
    """Waxed, thin and very sure of itself."""
    parts, light = [], []
    for s in (-1, 1):
        line = curve([(s * 0.004, 1.016), (s * 0.055, 0.996), (s * 0.118, 0.994), (s * 0.166, 1.016), (s * 0.176, 1.044), (s * 0.154, 1.050)], 40)
        hits, normals = surface(field, np.stack([line[:, 0], np.full(40, -1.0), line[:, 1]], 1), (0, 1, 0))
        thick = 0.0165 * np.interp(np.linspace(0, 1, 40), [0, 0.15, 0.45, 0.8, 1], [0.75, 1.0, 0.75, 0.42, 0.24])
        parts.append(paint(sweep("moustache", hits + normals * 0.008, thick, sides=12, flat=0.8, normals=normals), "#22092f", 0.30, kind="hair"))
        pick = np.linspace(0, 39, 10).astype(int)
        light.append(sweep("moustache.low", (hits + normals * 0.008)[pick], thick[pick] * 1.1, sides=5, flat=0.8, normals=normals[pick]))
    return ("body", join("moustache", parts), join("moustache.low", light), "close", (0, 0, 0), follow(["head"]))


def aubie():
    """The eggplant: long, smooth, and looks down on everybody's line but its own."""
    base = union(ellipsoid((0, 0, 1.055), (0.352, 0.326, 0.262)), ellipsoid((0.010, 0, 1.300), (0.226, 0.214, 0.215)), k=0.22)

    def color(p):
        tone = mix("#2c0c49", "#5a2190", smooth(p[:, 2], 0.80, 1.30))
        tone = mix(tone, "#8746bd", 0.55 * smooth(p[:, 2], 1.24, 1.44))
        return mix(tone, "#a874d6", 0.92 * smooth(before(p, 1.085, (0.262, 0.215)), 0.30, 0.62))
    top = (0.012, 0, 1.500)
    specs = [ring(8 + k * 72, 0.074, (0.010, 0.012), (0.090, 0.012), (0.175, -0.055), (0.232, -0.155 + 0.02 * (k % 2)), at=top) for k in range(5)]

    def smirk(face):
        high = face.stroke([(-0.26, -0.555), (-0.10, -0.610), (0.10, -0.585), (0.26, -0.480), (0.310, -0.410)], 0.034, "#3b0f3d")
        return high, reduce(high, 110)
    cream = lambda p: mix("#fff5e2", "#3f8f3a", smooth(0.030 - np.abs(np.abs(p[:, 0]) - 0.120), -0.004, 0.004))
    pieces = [head_piece(base, ((-0.40, -0.37, 0.77), (0.40, 0.37, 1.55)), color, base, rough=0.13)]
    pieces += skin_pieces("#5a2190") + [jersey(cream, "#3f8f3a"), shorts("#46246e", "#fff5e2"), *shoes("#3f8f3a", "#fff5e2"), moustache(base)]
    pieces.append(topped(top, specs, [(0.012, 0, 1.480), (0.014, 0, 1.560), (0.040, 0, 1.625), (0.092, 0, 1.655)], [0.044, 0.032, 0.031, 0.038], "#4d8c2b", light=8, colors=("#2b6a22", "#4f942c", "#9cc84c"), cup=0.55, thick=0.14))
    pieces += mouths(base, smirk, dict(wide=0.72, top=-0.46, tall=0.44), oh=((0, -0.70), (0.13, 0.16)))
    lifted = [(0.050, 1.262), (0.118, 1.300), (0.186, 1.282)]
    brows = [("browR", [(-0.048, 1.222), (-0.112, 1.238), (-0.180, 1.222)], 0.0115, lifted), ("browL", [(0.050, 1.248), (0.112, 1.288), (0.182, 1.276)], 0.0115, lifted)]
    return base, pieces, brows


def bell():
    """The pepper: all corners and no brakes."""
    plain = cut(lobes((0, 0, 1.135), (0.325, 0.305, 0.338), (0.178, 0.142)), sphere((0, 0, 1.535), 0.110), k=0.08)

    def color(p):
        tone = mix("#1d7a22", "#45b52c", smooth(p[:, 2], 0.82, 1.20))
        tone = mix(tone, "#86d63c", 0.60 * smooth(p[:, 2], 1.32, 1.48))
        crease = np.abs(np.cos(around(p) * 2))
        return mix(tone, "#12591b", 0.80 * (1 - smooth(crease, 0.0, 0.42)) * (1 - before(p, 1.10, (0.27, 0.22))))
    top = (0, 0, 1.425)
    specs = [ring(40 + k * 72, 0.050, (0.010, 0.0), (0.070, 0.030), (0.140, 0.062), (0.200, 0.045), at=top) for k in range(5)]

    def grin(face):
        look = dict(wide=1.18, top=-0.36, tall=0.60)
        return join("smile", face.mouth(lips=0.028, teeth=0.40, **look)), face.cover(face.jaw(**look, count=30) * [1.04, 1.0])
    pink = lambda p: mix("#ff4f93", "#ffd23f", smooth(np.sin((p[:, 2] + np.abs(p[:, 0]) * 0.7) * 46), 0.62, 0.74) * smooth(p[:, 2], 0.52, 0.55))
    pieces = [head_piece(plain, ((-0.47, -0.43, 0.76), (0.47, 0.43, 1.52)), color, plain, rough=0.14)]
    pieces += skin_pieces("#3aa52a") + [jersey(pink, "#ffd23f"), shorts("#27336b", "#ff4f93"), *shoes("#ffd23f", "#ff4f93")]
    pieces.append(topped(top, specs, [(0, 0, 1.395), (0.0, 0, 1.490), (-0.018, 0, 1.560), (-0.080, 0, 1.620)], [0.060, 0.036, 0.034, 0.045], "#6aa030", colors=("#3f8f22", "#64ad2e", "#b9dd62")))
    pieces += mouths(plain, grin, dict(wide=1.20, top=-0.34, tall=0.72))
    lifted = [(0.050, 1.268), (0.120, 1.312), (0.196, 1.296)]
    brows = [("browR", [(-0.050, 1.246), (-0.118, 1.292), (-0.194, 1.284)], 0.0165, lifted), ("browL", [(0.050, 1.212), (0.118, 1.222), (0.190, 1.250)], 0.0165, lifted)]
    return plain, pieces, brows


def gourdon():
    """The pumpkin: as wide as the channel and in no hurry to move over."""
    plain = cut(ellipsoid((0, 0, 1.080), (0.432, 0.374, 0.272)), sphere((0, 0, 1.450), 0.125), k=0.10)
    shape, groove = ribbed(plain, 11, 0.046, 1.08, (0.28, 0.19), calm=0.72, sharp=0.55)

    def color(p):
        tone = mix("#e4670c", "#ff9420", smooth(p[:, 2], 0.82, 1.10))
        tone = mix(tone, "#ffb440", 0.55 * smooth(p[:, 2], 1.22, 1.35))
        return mix(tone, "#c44c08", 0.85 * smooth(groove(p), 0.10, 0.75))
    top = (0, 0, 1.335)
    specs = [ring(72, 0.110, (0.020, 0.020), (0.120, 0.085), (0.235, 0.080), (0.345, -0.010), at=top, bend=0.5), ring(-128, 0.070, (0.020, 0.010), (0.080, 0.050), (0.150, 0.045), (0.220, -0.005), at=top)]

    def grin(face):
        look = dict(wide=1.12, top=-0.42, tall=0.44)
        parts = face.mouth(lips=0.026, teeth=0, **look)
        # Carved with two teeth, one up and one down.
        parts.append(face.fill(np.array([(-0.245, -0.468), (-0.065, -0.484), (-0.075, -0.640), (-0.225, -0.625)]), 0.0050, "#fff6e8", 0.25, rings=3))
        parts.append(face.fill(np.array([(0.085, -0.840), (0.250, -0.800), (0.235, -0.655), (0.100, -0.672)]), 0.0050, "#fff6e8", 0.25, rings=3))
        return join("smile", parts), face.cover(face.jaw(**look, count=30) * [1.04, 1.0])
    rugby = lambda p: mix("#2f7d46", "#fff3de", smooth(np.sin(p[:, 2] * 52 + 0.6), -0.06, 0.06))
    pieces = [head_piece(shape, ((-0.47, -0.42, 0.77), (0.47, 0.42, 1.42)), color, plain, rough=0.26)]
    pieces += skin_pieces("#f58316") + [jersey(rugby, "#fff3de"), shorts("#8a5a34", "#fff3de"), *shoes("#6b4327", "#fff3de")]
    pieces.append(topped(top, specs, [(0, 0, 1.295), (0.006, 0, 1.380), (-0.022, 0.01, 1.455), (0.030, 0.02, 1.525), (0.090, 0.02, 1.545)], [0.076, 0.048, 0.040, 0.038, 0.046], "#7f8d34", light=8, colors=GREEN))
    pieces += mouths(plain, grin, dict(wide=1.05, top=-0.38, tall=0.60))
    lifted = [(0.045, 1.238), (0.118, 1.276), (0.200, 1.256)]
    brows = [("browR", [(-0.045, 1.214), (-0.118, 1.232), (-0.200, 1.206)], 0.0185, lifted), ("browL", [(0.045, 1.214), (0.118, 1.232), (0.200, 1.206)], 0.0185, lifted)]
    return plain, pieces, brows


PATCH = {"roma": roma, "aubie": aubie, "bell": bell, "gourdon": gourdon}


# --- fans --------------------------------------------------------------------------------------

def tomato():
    plain = cut(ellipsoid((0, 0, 0.545), (0.385, 0.340, 0.282)), sphere((0, 0, 0.920), 0.120), k=0.10)
    shape, groove = ribbed(plain, 6, 0.028, 0.58, (0.24, 0.20), sharp=0.9)
    color = lambda p: mix(mix(mix("#cf1a11", "#f0331d", smooth(p[:, 2], 0.30, 0.55)), "#ff7034", 0.7 * smooth(p[:, 2], 0.70, 0.82)), "#b3130f", 0.5 * groove(p))
    face = Face(plain, (0, 0.625), 0.195).happy(thick=0.064, brows=0.42, wide=0.94, top=-0.34, tall=0.66)
    pieces = [body_piece(shape, ((-0.43, -0.39, 0.22), (0.43, 0.39, 0.86)), color, face, 760, rough=0.18, plain=plain)]
    specs = [ring(14 + k * 60, 0.046, (0.015, 0.0), (0.095, 0.036), (0.185, 0.020), (0.265, 0.035 + 0.04 * (k % 2)), at=(0, 0, 0.800)) for k in range(6)]
    pieces.append(sprig(specs, [(0, 0, 0.785), (0.004, 0, 0.850), (0.030, 0, 0.920)], [0.027, 0.021, 0.027], colors=GREEN))
    return limbs(pieces, 0.352, 0.500, 0.24, "#e32a18", "#b3130f", thick=0.050, spread=0.115, sink=0.06)


def eggplant():
    base = union(ellipsoid((0, 0, 0.500), (0.300, 0.276, 0.292)), ellipsoid((0.014, 0, 0.815), (0.198, 0.186, 0.222)), k=0.24)

    def color(p):
        tone = mix(mix("#2c0c49", "#5c2293", smooth(p[:, 2], 0.22, 0.80)), "#8746bd", 0.55 * smooth(p[:, 2], 0.80, 1.00))
        return mix(tone, "#ab79d8", 0.92 * smooth(before(p, 0.600, (0.225, 0.215)), 0.30, 0.62))
    face = Face(base, (0.004, 0.690), 0.175).happy(thick=0.070, brows=0.48, wide=0.92, top=-0.36, tall=0.68)
    pieces = [body_piece(base, ((-0.35, -0.32, 0.18), (0.35, 0.32, 1.07)), color, face, 760, rough=0.15)]
    specs = [ring(8 + k * 72, 0.064, (0.010, 0.012), (0.080, 0.010), (0.152, -0.050), (0.200, -0.135), at=(0.016, 0, 1.022)) for k in range(5)]
    pieces.append(sprig(specs, [(0.016, 0, 1.00), (0.018, 0, 1.075), (0.060, 0, 1.140)], [0.040, 0.030, 0.036], "#4d8c2b", colors=("#2b6a22", "#4f942c", "#9cc84c"), cup=0.55, thick=0.14))
    return limbs(pieces, 0.272, 0.545, 0.24, "#5c2293", "#33105a", thick=0.049, spread=0.100, sink=0.05)


def capsicum(low, high, light, dark):
    plain = cut(lobes((0, 0, 0.575), (0.305, 0.285, 0.335), (0.166, 0.132)), sphere((0, 0, 0.965), 0.100), k=0.07)

    def color(p):
        tone = mix(mix(low, high, smooth(p[:, 2], 0.28, 0.62)), light, 0.60 * smooth(p[:, 2], 0.76, 0.90))
        return mix(tone, dark, 0.75 * (1 - smooth(np.abs(np.cos(around(p) * 2)), 0.0, 0.42)) * (1 - before(p, 0.60, (0.24, 0.23))))
    face = Face(plain, (0, 0.650), 0.190).happy(thick=0.066, brows=0.44, wide=1.02, top=-0.32, tall=0.70)
    pieces = [body_piece(plain, ((-0.44, -0.40, 0.20), (0.44, 0.40, 0.96)), color, face, 760, rough=0.16)]
    specs = [ring(40 + k * 72, 0.044, (0.010, 0.0), (0.060, 0.026), (0.120, 0.052), (0.172, 0.036), at=(0, 0, 0.862)) for k in range(5)]
    pieces.append(sprig(specs, [(0, 0, 0.840), (0.0, 0, 0.935), (-0.052, 0, 1.025)], [0.044, 0.027, 0.036], "#6aa030", colors=("#3f8f22", "#64ad2e", "#b9dd62")))
    return limbs(pieces, 0.342, 0.545, 0.24, high, dark, thick=0.050, spread=0.110, sink=0.07)


def pumpkin():
    plain = cut(ellipsoid((0, 0, 0.525), (0.420, 0.365, 0.272)), sphere((0, 0, 0.895), 0.120), k=0.10)
    shape, groove = ribbed(plain, 11, 0.042, 0.56, (0.25, 0.20), calm=0.72, sharp=0.55)
    color = lambda p: mix(mix(mix("#e4670c", "#ff9420", smooth(p[:, 2], 0.28, 0.55)), "#ffb440", 0.5 * smooth(p[:, 2], 0.68, 0.80)), "#c44c08", 0.85 * smooth(groove(p), 0.10, 0.75))
    drawn = Face(plain, (0, 0.605), 0.200)
    face = drawn.happy(thick=0.064, brows=0.40, wide=1.02, top=-0.32, tall=0.62, teeth=0)
    face.append(drawn.fill(np.array([(-0.215, -0.375), (-0.050, -0.390), (-0.058, -0.545), (-0.198, -0.530)]), 0.0046, "#fff6e8", 0.25, rings=3))
    pieces = [body_piece(shape, ((-0.47, -0.41, 0.22), (0.47, 0.41, 0.84)), color, face, 820, rough=0.27, plain=plain)]
    specs = [ring(76, 0.090, (0.015, 0.015), (0.095, 0.065), (0.185, 0.060), (0.275, -0.005), at=(0, 0, 0.782)), ring(-120, 0.055, (0.015, 0.010), (0.060, 0.040), (0.120, 0.036), (0.175, 0.0), at=(0, 0, 0.782))]
    pieces.append(sprig(specs, [(0, 0, 0.750), (0.004, 0, 0.830), (-0.012, 0.01, 0.890), (0.050, 0.01, 0.945)], [0.066, 0.043, 0.036, 0.042], "#7f8d34", colors=GREEN))
    return limbs(pieces, 0.385, 0.490, 0.24, "#f58316", "#c95a0c", thick=0.050, spread=0.120, sink=0.06)


CROWD = {"tomato": tomato, "eggplant": eggplant, "bell-pepper": lambda: capsicum("#1f7f24", "#45b52c", "#86d63c", "#176a20"), "pumpkin": pumpkin,
         "yellow-pepper": lambda: capsicum("#e89a08", "#ffc81f", "#ffe45c", "#d98806")}

def publish(name):
    armature, whole = rival(name, makers=PATCH)
    # Peel glows orange when the light is behind it. These don't.
    for material in bpy.data.materials:
        material.name = material.name.replace("peel:", "rind:")
    export(f"cast/{name}", [armature, *whole])


TARGETS = {"patch": lambda: export("cast/patch", fans(CROWD, 1536, "patch"))} | {name: (lambda name=name: publish(name)) for name in PATCH}
PREVIEWS = {"patch": lambda out: preview_fans(out, tuple(CROWD), makers=CROWD)} | {name: (lambda out, name=name: preview_rival(out, name, PATCH)) for name in PATCH}
