"""Gloves, footwear, backpacks and things to hold.

Footwear and gloves are modelled once, on his left (+X), and mirrored: both sides share one set of
texels. Small parts (stitches, seams, patches) are baked onto a light shell instead of being exported.
"""
from dataclasses import dataclass

from kit import *
import deke
from craft import contour, lay, slice_outline, smooth, wedges

DRESS = deke.dress


@dataclass
class Piece:
    high: object
    low: object = None
    bones: tuple = ("chest",)
    limit: object = None
    falloff: float = 6.0
    sided: bool = False


# --- publishing ----------------------------------------------------------------------------------

def twin(obj):
    """The same mesh on the other side of the body, sharing its UVs."""
    other = obj.copy()
    other.data = obj.data.copy()
    bpy.context.collection.objects.link(other)
    count = len(other.data.vertices)
    p = np.empty(count * 3, dtype=np.float32)
    other.data.vertices.foreach_get("co", p)
    p[0::3] *= -1
    other.data.vertices.foreach_set("co", p)
    other.data.flip_normals()
    other.data.update()
    return other


def publish(name, pieces, size=512, view=(24, 14), posed=None):
    """deke.dress() for pieces that may exist on both sides. posed(obj) nudges a menu copy."""
    if deke.dress is not DRESS:  # preview.py swaps dress() to catch the pieces unpublished
        return deke.dress(name, [(o, (p.low,), p.bones) for p in pieces for o in ([p.high, twin(p.high)] if p.sided else [p.high])])
    shown = []
    for piece in pieces:
        model = piece.high.copy()
        model.data = piece.high.data.copy()
        bpy.context.collection.objects.link(model)
        if posed:
            posed(model)
        shown += [model, twin(model)] if piece.sided else [model]
    card(name, shown, *view)
    for model in shown:
        bpy.data.objects.remove(model)
    # Pieces are baked one after another: a margin wider than the gap would paint over the earlier ones.
    lows = bake(name, [(p.high, p.low) for p in pieces], size, samples=192, margin=size * 3 // 512, spacing=0.008)
    if size > 512:
        # Occlusion and roughness are soft; at full size their noise costs as much as the normals.
        bpy.data.images[name + "-orm"].scale(size // 2, size // 2)
    armature = rig("deke", deke.BONES)
    worn = []
    for low, piece in zip(lows, pieces):
        if piece.sided:
            other = twin(low)
            skin(other, armature, deke.BONES, [b[:-1] + "R" if b[-1] == "L" else b for b in piece.bones], piece.falloff, piece.limit)
            worn.append(other)
        worn.append(skin(low, armature, deke.BONES, list(piece.bones), piece.falloff, piece.limit))
    export(f"wear/{name}", [armature, join(name, worn)])


def fuse(name, parts, faces, shell=None):
    """One light mesh that carries many baked parts. The first part's material shades the result."""
    low = reduce(shell or parts[0], faces)
    if shell:
        bpy.data.objects.remove(shell)
    high = join(name, parts)
    low.name = name + ".low"
    # A spare UV layer would be exported ahead of the baked one.
    for layer in list(low.data.uv_layers):
        low.data.uv_layers.remove(layer)
    low.data.materials.clear()
    low.data.validate()
    for mat in high.data.materials:
        low.data.materials.append(mat)
    return high, low


def light(obj, faces):
    """reduce() for a mesh that is not kept: stray high meshes would darken the occlusion bake."""
    low = reduce(obj, faces)
    bpy.data.objects.remove(obj)
    return low


def move(obj, turn=0.0, at=(0, 0, 0), about=(0, 0, 0), rot=None):
    count = len(obj.data.vertices)
    p = np.empty(count * 3, dtype=np.float32)
    obj.data.vertices.foreach_get("co", p)
    p = (p.reshape(-1, 3) - vec(*about)) @ (rot if rot is not None else rotation(z=turn)).T + vec(*about) + vec(*at)
    obj.data.vertices.foreach_set("co", p.ravel())
    obj.data.update()
    return obj


# --- surfaces ------------------------------------------------------------------------------------
# Kept colours live in the baked map under a white tint, so one material can hold many of them.

def paint(name, dark, light=None, scale=8.0, rough=0.5, grain=None, coat=0.0, metal=0.0, detail=None):
    light = light or dark
    return material(name, "#ffffff", detail or (lambda n: n.ramp(n("ShaderNodeTexNoise", {"Vector": coords(n), "Scale": scale, "Detail": 4.0}).outputs[0], (0.32, srgb(dark)), (0.68, srgb(light)))),
                    rough=rough, bump=grain, coat=coat, metal=metal)


def hide_grain(scale=60, depth=0.0009):
    """Leather: soft creases over fine pores."""
    def build(n):
        where = coords(n)
        pores = n("ShaderNodeTexVoronoi", {"Vector": where, "Scale": scale * 2.2, "Smoothness": 0.5}, feature="SMOOTH_F1").outputs["Distance"]
        folds = n("ShaderNodeTexNoise", {"Vector": where, "Scale": scale * 0.5, "Detail": 4.0, "Distortion": 0.6}).outputs[0]
        return n.math("ADD", n.math("MULTIPLY", pores, 0.35), n.math("MULTIPLY", folds, 1.2)), depth
    return build


def leather(name, dark, light, rough=0.46, coat=0.12, scale=9.0):
    """Uneven tan with lighter rubbed streaks."""
    def tone(n):
        where = coords(n)
        broad = n("ShaderNodeTexNoise", {"Vector": where, "Scale": scale, "Detail": 3.0}).outputs[0]
        fine = n("ShaderNodeTexNoise", {"Vector": where, "Scale": scale * 7, "Detail": 3.0, "Distortion": 1.2}).outputs[0]
        return n.ramp(n.math("ADD", n.math("MULTIPLY", broad, 0.7), n.math("MULTIPLY", fine, 0.3)), (0.33, srgb(dark)), (0.67, srgb(light)))
    return paint(name, dark, rough=rough, coat=coat, detail=tone, grain=hide_grain())


# --- drawing on surfaces ---------------------------------------------------------------------------

def even(path, step):
    path = np.asarray(path, dtype=float)
    along = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))])
    count = max(3, int(along[-1] / step) + 1)
    want = np.linspace(0, along[-1], count)
    return np.stack([np.interp(want, along, path[:, i]) for i in range(3)], 1)


def around(field, angles, heights, axis=(0, 0), reach=0.42):
    """Points on a field at (angle from the toe toward +X in degrees, height), seen from its axis."""
    a = np.radians(np.asarray(angles, dtype=float))
    out = np.stack([np.sin(a), -np.cos(a), np.zeros_like(a)], 1)
    origins = out * reach + np.stack([np.full_like(a, axis[0]), np.full_like(a, axis[1]), np.broadcast_to(heights, a.shape)], 1)
    hits, normals = surface(field, origins, -out, reach)
    return hits, normals


def cord(name, field, path, radius, mat, sides=8, flat=1.0, lift=0.0, closed=False):
    normals = gradient(field, path)
    return sweep(name, np.asarray(path) + normals * lift, radius, mat, sides=sides, closed=closed, flat=flat, normals=normals)


def stitches(name, field, path, mat, dash=0.0095, gap=0.0055, radius=0.0021, lift=0.0008):
    """A dashed seam."""
    path = even(path, 0.0012)
    step, long = max(1, round((dash + gap) / 0.0012)), max(3, round(dash / 0.0012))
    out = []
    for i in range(0, len(path) - long, step):
        out.append(cord(name, field, path[i:i + long:max(1, long // 5)], radius, mat, sides=6, lift=lift))
    return join(name, out)


def wall(center, size, axis=(0, 0), reach=0.42):
    """Places 2D art on the side of something standing: center is (angle, height)."""
    angle, height = center
    a = math.radians(angle)
    out, right = np.array([math.sin(a), -math.cos(a), 0]), np.array([math.cos(a), math.sin(a), 0])

    def place(points):
        points = np.asarray(points)
        origins = out * reach + right * points[:, :1] * size + np.array([axis[0], axis[1], height]) + np.array([0, 0, 1.0]) * points[:, 1:] * size
        return origins, -out
    return place


def spin(points, degrees, scale=1.0, shift=(0, 0)):
    a = math.radians(degrees)
    return np.asarray(points) @ np.array([[math.cos(a), math.sin(a)], [-math.sin(a), math.cos(a)]]) * scale + np.array(shift)


def leaf2d(base, tip, width, bend=0.12, count=40):
    """A pointed leaf outline from base to tip."""
    base, tip = np.array(base, dtype=float), np.array(tip, dtype=float)
    ahead = tip - base
    side = np.array([-ahead[1], ahead[0]])
    t = np.linspace(0, 1, count // 2 + 1)
    half = width * np.sin(math.pi * t ** 0.85) ** 0.9
    spine = base + ahead * t[:, None] + side * (bend * np.sin(math.pi * t))[:, None]
    normal = side / np.linalg.norm(side)
    line = np.concatenate([spine + normal * half[:, None], (spine - normal * half[:, None])[-2:0:-1]])
    area = np.sum(line[:, 0] * np.roll(line[:, 1], -1) - np.roll(line[:, 0], -1) * line[:, 1])
    return (line if area > 0 else line[::-1]), spine


def outline(name, line, place, field, mat, radius, lift=0.001):
    hits, normals = surface(field, *place(line))
    return sweep(name, hits + normals * lift, radius, mat, sides=8, closed=True, normals=normals)


def slice_paints():
    return (paint("gloss:slice-rind", "#f79a10", "#ffb22a", rough=0.3, coat=0.4),
            paint("gloss:slice-pith", "#ffe9b4", "#fff4d6", rough=0.4),
            paint("gloss:slice-pulp", "#ff9a08", "#ffc043", scale=60, rough=0.22, coat=0.6, grain=lambda n: (n("ShaderNodeTexNoise", {"Vector": coords(n), "Scale": 90.0, "Detail": 2.0}).outputs[0], 0.002)))


def slice_patch(name, place, field, lift=0.004, count=8, puff=0.003):
    """A round slice."""
    rind, pith, pulp = slice_paints()
    return [lay(name, slice_outline("round"), place, field, rind, lift, 0.0), lay(name, slice_outline("round", 0.10), place, field, pith, lift + 0.0012, 0.0)] + \
           [lay(name, w, place, field, pulp, lift + 0.002, puff, 4) for w in wedges("round", count)]


def wedge_patch(name, place, field, spread=74, count=3, lift=0.004, puff=0.003):
    """A pizza-cut slice, point down."""
    rind, pith, pulp = slice_paints()
    half = math.radians(spread / 2)

    def sector(a0, a1, inset, core=0.0, k=0.10):
        disc = lambda p: np.hypot(p[..., 0], p[..., 1] + 0.95) - (1.85 - inset)
        q = lambda p: (p[..., 0], p[..., 1] + 0.95)
        one = lambda p: q(p)[0] * math.cos(a0) - q(p)[1] * math.sin(a0)
        two = lambda p: -q(p)[0] * math.cos(a1) + q(p)[1] * math.sin(a1)
        return contour(both(disc, lambda p: -one(p) + inset * 0.9, lambda p: -two(p) + inset * 0.9, lambda p: core - np.hypot(*q(p)), k=k), 70)
    parts = [lay(name, sector(-half, half, 0.0), place, field, rind, lift, 0.0), lay(name, sector(-half, half, 0.13), place, field, pith, lift + 0.0014, 0.0)]
    for i in range(count):
        a0, a1 = -half + 2 * half * i / count, -half + 2 * half * (i + 1) / count
        edge = 0.10
        disc = lambda p: np.hypot(p[..., 0], p[..., 1] + 0.95) - (1.85 - 0.26)
        one = lambda p, a=a0: -(p[..., 0] * math.cos(a) - (p[..., 1] + 0.95) * math.sin(a)) + (0.17 if i == 0 else 0.035)
        two = lambda p, a=a1: (p[..., 0] * math.cos(a) - (p[..., 1] + 0.95) * math.sin(a)) + (0.17 if i == count - 1 else 0.035)
        core = lambda p: 0.42 - np.hypot(p[..., 0], p[..., 1] + 0.95)
        parts.append(lay(name, contour(both(disc, one, two, core, k=edge), 50), place, field, pulp, lift + 0.0024, puff, 4))
    return parts


# --- footwear ------------------------------------------------------------------------------------
# A left shoe is built around his ankle at the origin, toe toward -Y, then stood under the leg.

ANKLE = (0.168, 0.0, 0.0)


def stand(parts, turn):
    for part in parts:
        move(part, turn, ANKLE)
    return parts


def shaft_limit(low, high):
    """Below low a boot follows the foot, above high the shin."""
    def limit(bone, p):
        up = smooth(p[:, 2], low, high)
        return (up if bone.startswith("shin") else 1 - up) + 1e-4
    return limit


def boot(parts_low, sided=True, low=0.10, high=0.19):
    return [Piece(h, l, ("footL", "shinL"), shaft_limit(low, high), 1e-6, sided) for h, l in parts_low]


def shoe(parts_low):
    return [Piece(h, l, ("footL",), sided=True) for h, l in parts_low]


def splay(degrees, closer=0.045):
    """Menu pictures stand the pair together, each turned out further so its side shows."""
    return lambda obj: move(obj, degrees, (-closer, 0, 0), ANKLE)


def paired(closer):
    """Menu pictures bring the two hands together."""
    return lambda obj: move(obj, at=(-closer, 0, 0))


def footprint(toe=(0.004, -0.142, 0.102), heel=(0.0, 0.021, 0.089), waist=0.055):
    """Distance to a sole outline seen from above."""
    a, b = toe, heel

    def field(p, extra=0.0):
        x, y = p[..., 0], p[..., 1]
        one = np.hypot(x - a[0], (y - a[1])) - a[2]
        two = np.hypot(x - b[0], (y - b[1])) - b[2]
        ahead = (b[0] - a[0], b[1] - a[1])
        size = ahead[0] ** 2 + ahead[1] ** 2
        t = np.clip(((x - a[0]) * ahead[0] + (y - a[1]) * ahead[1]) / size, 0, 1)
        mid = np.hypot(x - a[0] - t * ahead[0], y - a[1] - t * ahead[1]) - (min(a[2], b[2]) - 0.008)
        return smin(smin(one, two, waist), mid, 0.02) - extra
    return field


def angle_of(p, axis=(0, 0)):
    return np.degrees(np.arctan2(p[..., 0] - axis[0], -(p[..., 1] - axis[1])))


def cowboy_boots():
    lean = lambda z: -0.012 * (z - 0.09) / 0.15
    width = lambda z: np.interp(z, (0.06, 0.11, 0.150, 0.190, 0.225, 0.255), (0.090, 0.0920, 0.0955, 0.1030, 0.1130, 0.123))

    def top(p):
        """Dips to a V over the toe, a shallower one at the heel, and swoops up at the sides."""
        a = np.abs(angle_of(p, (0, 0.004)))
        front = 0.184 + 0.061 * np.sin(np.radians(np.clip(a / 68, 0, 1) * 90)) ** 0.85
        back = 0.222 + 0.023 * np.sin(np.radians(np.clip((180 - a) / 60, 0, 1) * 90))
        return np.where(a < 100, front, back)

    foot = last(0.122, 0.088, 0.150)

    def shaft(p, extra=0.0):
        z = p[..., 2]
        return np.maximum((np.hypot(p[..., 0] - lean(z), p[..., 1] - 0.004) - width(z)) * 0.93 - extra, 0.085 - z)

    def whole(p):
        """Foot and shaft, with a few creases where the boot bends."""
        crease = 0.0022 * np.sin(p[..., 1] * 150 + p[..., 2] * 90 + noise(p * 14) * 1.6) * np.exp(-((p[..., 1] + 0.098) / 0.030) ** 2) * smooth(p[..., 2], 0.10, 0.13)
        return smin(foot(p), shaft(p), 0.048) - crease - 0.0014 * noise(p * 18 + 5)
    hollow = lambda p: np.maximum((np.hypot(p[..., 0] - lean(p[..., 2]), p[..., 1] - 0.004) - width(p[..., 2]) + 0.0105), 0.135 - p[..., 2])
    under = lambda p: sole_top(p[..., 1]) - 0.004 - p[..., 2]
    body = lambda p: np.maximum(np.maximum(-smin(-whole(p), hollow(p), 0.004), p[..., 2] - top(p)), under(p))

    # Sole: sprung at the toe, lifted at the arch, stacked at the heel.
    def sole_top(y):
        return np.interp(y, (-0.26, -0.20, -0.13, -0.06, -0.015, 0.03, 0.12), (0.046, 0.038, 0.034, 0.038, 0.052, 0.056, 0.056))
    print2d = lambda p, extra=0.0: footprint()(p, extra + 0.0035) + 0.011 * np.clip((0.016 - p[..., 2]) / 0.016, 0, 1) ** 2
    sheet = lambda p: np.maximum(np.maximum(print2d(p, 0.006), p[..., 2] - sole_top(p[..., 1])), sole_top(p[..., 1]) - 0.030 - p[..., 2])
    block = lambda p: np.maximum(np.maximum(print2d(p, 0.004 - 0.05 * np.clip(0.05 - p[..., 2], 0, 1)), np.abs(p[..., 2] - 0.022) - 0.022), 0.004 + 0.05 * (0.05 - p[..., 2]) - p[..., 1])
    sole = lambda p: np.maximum(smin(sheet(p), block(p), 0.004), 0.0008 - p[..., 2]) - 0.0
    welt = lambda p: np.maximum(np.maximum(print2d(p, 0.0085), p[..., 2] - sole_top(p[..., 1]) - 0.0045), sole_top(p[..., 1]) - 0.0055 - p[..., 2])

    hide = leather("rubber:boot", "#553219", "#80502c")
    toe_hide = leather("rubber:boot-toe", "#694021", "#986136", rough=0.40, coat=0.25)
    trim = leather("rubber:boot-trim", "#8a5327", "#b57a40", scale=20)
    piping = paint("rubber:boot-piping", "#a9713a", "#c8904e", scale=40, rough=0.5)
    thread = paint("rubber:boot-thread", "#f3d8a2", "#ffeac0", scale=40, rough=0.6)
    gold = paint("rubber:boot-gold", "#dd9a3c", "#f2b95c", scale=60, rough=0.42, grain=lambda n: (n("ShaderNodeTexWave", {"Vector": coords(n), "Scale": 160.0, "Distortion": 2.0}, bands_direction="DIAGONAL").outputs[1], 0.0007))
    fill = paint("rubber:boot-fill", "#94602a", "#b07a3a", scale=30, rough=0.5)
    stack = leather("rubber:boot-sole", "#38241a", "#533626", rough=0.6, coat=0.0, scale=16)
    green, vein = paint("leaf:boot-leaf", "#6aa31a", "#93c82e", scale=30, rough=0.4, coat=0.2), paint("leaf:boot-vein", "#c3e06a", rough=0.45)

    bounds = ((-0.135, -0.275, -0.004), (0.135, 0.145, 0.262))
    vamp_line = lambda a: np.interp(np.abs(a), (0, 18, 32, 46, 60, 74, 88, 104), (0.150, 0.148, 0.138, 0.117, 0.097, 0.086, 0.087, 0.098))
    raised = lambda p: np.maximum(whole(p) - 0.0028, np.maximum(under(p), np.maximum(p[..., 2] - vamp_line(angle_of(p)), np.abs(angle_of(p)) * 0.0016 - 0.0016 * 88)))
    counter_line = lambda a: 0.150 - 0.060 * smooth(np.abs(180 - np.abs(a)), 0, 92)
    outer = lambda p: np.minimum(whole(p), raised(p))
    parts = [sculpt("boot", body, bounds, 0.0024, hide), sculpt("vamp", lambda p: np.maximum(raised(p), hollow(p) * -1), bounds, 0.0024, toe_hide),
             sculpt("sole", sole, bounds, 0.0026, stack), sculpt("welt", welt, bounds, 0.0022, trim)]
    skinned = lambda p: whole(p)
    lows = []

    # Rolled rim with a stitched band below it.
    turn = np.concatenate([np.linspace(0, 360, 181)[:-1]])
    ring = np.stack([np.sin(np.radians(turn)) * 0.1, -np.cos(np.radians(turn)) * 0.1 + 0.004, turn * 0], 1)
    lip = top(ring)
    hits, _ = around(shaft, turn, lip - 0.003, (0, 0.004))
    facing = np.stack([np.sin(np.radians(turn)), -np.cos(np.radians(turn)), turn * 0], 1)
    rim = hits - facing * 0.004
    parts.append(sweep("rim", rim, 0.0098, trim, sides=12, closed=True, normals=facing))
    hits, _ = around(shaft, turn, lip - 0.0225, (0, 0.004))
    parts.append(stitches("rim-thread", skinned, np.concatenate([hits, hits[:1]]), thread))

    # Seams: over the instep, down both sides, round the heel.
    sweep_a = np.linspace(-88, 88, 120)
    path, _ = around(outer, sweep_a, vamp_line(sweep_a) - 0.001)
    parts.append(cord("vamp-seam", outer, path, 0.0036, piping, lift=0.0010))
    path, _ = around(outer, sweep_a[10:-10], vamp_line(sweep_a[10:-10]) - 0.0125)
    parts.append(stitches("vamp-thread", outer, path, thread, dash=0.007, gap=0.005, radius=0.0016))
    for side in (-1, 1):
        for offset in (-6.5, 6.5):
            heights = np.linspace(0.062, 0.236, 40)
            path, _ = around(outer, np.full(40, side * 88 + offset), heights)
            parts.append(cord("side-seam", outer, path, 0.0032, piping, lift=0.0008))
        # Pull strap folded over the rim.
        heights = np.linspace(0.198, 0.2525, 14)
        path, _ = around(shaft, np.full(14, side * 88.0), heights)
        out = np.array([math.sin(math.radians(side * 88)), -math.cos(math.radians(side * 88)), 0])
        loop = np.concatenate([path + out * 0.007, [path[-1] + out * 0.002 + np.array([0, 0, 0.0075]), path[-1] - out * 0.012 + np.array([0, 0, 0.008]), path[-1] - out * 0.0195 + np.array([0, 0, -0.001])], (path - out * 0.0195)[-2:-7:-1]])
        across = np.array([-out[1], out[0], 0])
        leans = np.cross(np.gradient(loop, axis=0), across)
        parts.append(sweep("tab", loop, 0.0165, trim, sides=14, flat=0.24, normals=leans))
        pick = [0, 7, 13, 14, 15, 16, 18]
        lows.append(sweep("tab.low", loop[pick], 0.0165, trim, sides=6, flat=0.24, normals=leans[pick]))
        for offset in (-8.5, 8.5):
            path, _ = around(shaft, np.full(14, side * 88.0 + offset * 0.72), heights)
            parts.append(stitches("tab-thread", shaft, path[1:-2], thread, dash=0.006, gap=0.0045, radius=0.0014, lift=0.0108))

    # Heel strap with a slice for a button.
    strap = np.linspace(95, 265, 90)
    path, _ = around(outer, strap, 0.112 + 0.010 * np.cos(np.radians(strap - 180)) ** 2)
    parts.append(cord("strap", outer, path, 0.0165, toe_hide, sides=14, flat=0.30, lift=0.001))
    for offset in (-0.0105, 0.0105):
        parts.append(stitches("strap-thread", outer, path + np.array([0, 0, offset]), thread, dash=0.007, gap=0.005, radius=0.0016, lift=0.0046))

    # Gold leaves either side of the V.
    for side in (-1, 1):
        place = wall((side * 46, 0.162), 0.037, (0, 0.004))
        for base, tip, wide in (((0.02, -0.25), (0.62, 1.0), 0.185), ((-0.08, -0.25), (-0.40, 0.58), 0.165), ((0.06, -0.62), (0.70, 0.02), 0.145), ((-0.04, -0.66), (-0.46, -0.16), 0.13), ((0.02, -1.08), (0.44, -0.66), 0.115)):
            line, spine = leaf2d((base[0] * side, base[1]), (tip[0] * side, tip[1]), wide, -0.10 * side)
            parts.append(lay("sprig", line, place, whole, fill, 0.0012, 0.0012, 4))
            parts.append(outline("sprig-edge", line, place, whole, gold, 0.0030))
            hits, normals = surface(whole, *place(spine[2:-5]))
            parts.append(sweep("sprig-vein", hits + normals * 0.0022, 0.0013, gold, sides=6, normals=normals))
        stem = curve([(-0.10 * side, -1.22), (0.0, -0.75), (-0.02 * side, -0.2)], 14)
        hits, normals = surface(whole, *place(stem))
        parts.append(sweep("sprig-stem", hits + normals * 0.001, 0.0024, gold, sides=6, normals=normals))

    # The props sheet's slice and leaves, outside and to the rear where the chase camera sees them.
    place = wall((134, 0.186), 0.032, (0, 0.004))
    parts += wedge_patch("slice", place, whole)
    for tip, wide in (((-0.92, 0.16), 0.27), ((0.86, 0.42), 0.27)):
        line, spine = leaf2d((0.0, -0.72), tip, wide, 0.12 * (1 if tip[0] < 0 else -1))
        spot = wall((134, 0.142), 0.031, (0, 0.004))
        parts.append(lay("leaf", line, spot, whole, green, 0.0046, 0.0022, 5))
        hits, normals = surface(whole, *spot(spine[1:-3]))
        parts.append(sweep("leaf-vein", hits + normals * 0.0066, 0.0011, vein, sides=6, normals=normals))
    button = wall((134, 0.113), 0.0235, (0, 0.004))
    parts += slice_patch("button", button, whole, lift=0.0085, count=6, puff=0.002)
    lows.append(lay("button.low", slice_outline("round", count=12), button, whole, trim, 0.0110, 0.0015, 1))

    # Welt stitches.
    a = np.linspace(-150, 150, 260)
    edge = np.stack([np.sin(np.radians(a)), -np.cos(np.radians(a)), a * 0], 1)
    from_mid = np.array([0.002, -0.06, 0])
    reach = np.zeros(len(a))
    for _ in range(40):
        reach -= print2d(from_mid + edge * reach[:, None], 0.0035) * 0.8
    path = from_mid + edge * reach[:, None]
    path[:, 2] = sole_top(path[:, 1]) + 0.0045
    parts.append(stitches("welt-thread", welt, path, thread, dash=0.010, gap=0.006, radius=0.0021, lift=0.0004))

    shape = lambda p: np.minimum(np.minimum(body(p), np.maximum(raised(p), -hollow(p))), np.minimum(sole(p), welt(p)))
    shell = join("shell", [sculpt("shell", shape, bounds, 0.0034, hide), sweep("rim", rim[::6], 0.0098, hide, sides=6, closed=True, normals=facing[::6])] + lows)
    return boot([fuse("cowboy-boot", stand(parts, 24), 2850, stand([shell], 24)[0])])



def last(toe=0.130, heel=0.088, instep=0.150):
    """The solid shape a shoe is pulled over, widest where it meets the sole; toe and instep are heights."""
    return union(ellipsoid((0.004, -0.142, 0.050), (0.100, 0.113, toe - 0.050)), ellipsoid((0.0, -0.058, 0.060), (0.088, 0.100, instep - 0.060)), ellipsoid((0, 0.020, 0.074), (heel, heel, 0.096)), k=0.05)


def soles(tops, thick, heel=None, grow=0.006, sketch=None):
    """A sprung sole whose top follows tops = (ys, zs); heel is where a heel block starts, if any."""
    sketch = sketch or footprint()
    top = lambda y: np.interp(y, *tops)

    def field(p):
        y, z = p[..., 1], p[..., 2]
        # Edges tuck in toward the ground, like moulded rubber.
        tuck = 0.012 * np.clip((0.018 - z) / 0.018, 0, 1) ** 2 + 0.004 * np.clip((z - top(y) + 0.006) / 0.006, 0, 1) ** 2
        d = np.maximum(np.maximum(sketch(p, grow) + tuck, z - top(y)), top(y) - thick - z)
        if heel is not None:
            d = np.minimum(d, np.maximum(np.maximum(sketch(p, grow - 0.003) + tuck * 0.6, z - top(y) + 0.004), np.maximum(-z, heel - y)))
        return np.maximum(d, 0.0008 - z)
    return field, top, sketch


def rim_path(sketch, top, extra=0.0, count=260, span=360):
    """The sole's edge seen from above, at the height of its top."""
    a = np.radians(np.linspace(-span / 2, span / 2, count, endpoint=span < 360))
    ahead = np.stack([np.sin(a), -np.cos(a), a * 0], 1)
    middle, reach = np.array([0.002, -0.06, 0]), np.zeros(count)
    for _ in range(40):
        reach -= sketch(middle + ahead * reach[:, None], extra) * 0.8
    path = middle + ahead * reach[:, None]
    path[:, 2] = top(path[:, 1])
    return path


def on_top(field, points, height=0.4, lean=0.35):
    """Drop plan-view (x, y) points onto the instep."""
    points = np.asarray(points, dtype=float)
    ahead = np.array([0, lean, -1.0])
    ahead /= np.linalg.norm(ahead)
    origins = np.stack([points[:, 0], points[:, 1] - lean * height, np.full(len(points), height)], 1)
    return surface(field, origins, ahead, 0.6)


def girdle(field, edge, middle=0.045, span=84, count=60):
    """A seam over the toe: edge(x) is how far forward it runs."""
    a = np.radians(np.linspace(-span, span, count))
    out = np.stack([np.sin(a), a * 0, np.cos(a)], 1)
    hits = out * 0.10
    for _ in range(3):
        origins = out * 0.25 + np.stack([a * 0, edge(hits[:, 0]), a * 0 + middle], 1)
        hits, _ = surface(field, origins, -out, 0.25)
    return hits


def lace_up(field, rows, mat, eyelet, radius=0.0052, lift=0.004):
    """Crossed laces: rows are (angle either side, height) from the top down. Returns them and light copies."""
    parts, lows, left, right = [], [], [], []
    for spread, height in rows:
        hits, normals = around(field, [-spread, spread], height, (0, 0.004))
        for hit, normal, keep in zip(hits, normals, (left, right)):
            keep.append(hit)
            u = np.cross(normal, [0, 0, 1.0])
            u /= np.linalg.norm(u)
            w = np.cross(normal, u)
            ring = [hit + normal * 0.0016 + 0.0085 * (math.cos(a) * u + math.sin(a) * w) for a in np.linspace(0, 2 * math.pi, 18, endpoint=False)]
            parts.append(sweep("eyelet", ring, 0.0030, eyelet, sides=8, closed=True))
    def run(a, b, extra):
        t = np.linspace(0, 1, 16)[:, None]
        path = snap(field, a + (b - a) * t)
        over = gradient(field, path)
        path = path + over * (lift + extra * np.sin(np.pi * t))
        parts.append(sweep("lace", path, radius, mat, sides=8))
        lows.append(sweep("lace.low", path[[0, 2, 5, 8, 11, 13, 15]], radius * 1.05, mat, sides=5))
    for i in range(len(rows) - 1):
        run(left[i], right[i + 1], 0.005)
        run(right[i], left[i + 1], 0.0095)
    run(left[0], right[0], 0.004)
    return parts, lows


def hiking_boots():
    shape = last(0.122, 0.091, 0.150)
    shaft = lambda p: np.maximum(np.hypot(p[..., 0] + 0.004, p[..., 1] - 0.004) - np.interp(p[..., 2], (0.06, 0.13, 0.22), (0.091, 0.0950, 0.103)), 0.08 - p[..., 2])
    whole = lambda p: smin(shape(p), shaft(p), 0.05) - 0.0014 * noise(p * 17 + 2)
    top = lambda p: 0.197 + 0.010 * smooth(np.abs(angle_of(p, (0, 0.004))), 20, 70)
    hollow = lambda p: np.maximum(np.hypot(p[..., 0] + 0.004, p[..., 1] - 0.004) - 0.0865, 0.125 - p[..., 2])
    sole, sole_top, sketch = soles(((-0.26, -0.18, -0.06, 0.0, 0.12), (0.050, 0.042, 0.044, 0.050, 0.052)), 0.037, 0.012, 0.010)
    lugs = lambda p: sole(p) + 0.007 * (np.sin(np.arctan2(p[..., 0], -p[..., 1] - 0.06) * 21) > 0.62) * (p[..., 2] < 0.021)
    under = lambda p: sole_top(p[..., 1]) - 0.004 - p[..., 2]
    body = lambda p: np.maximum(np.maximum(-smin(-whole(p), hollow(p), 0.004), p[..., 2] - top(p)), under(p))
    outer = lambda p: whole(p)
    bounds = ((-0.135, -0.275, -0.004), (0.135, 0.145, 0.232))
    hide = leather("rubber:hiking", "#533820", "#7a5733", rough=0.62, coat=0.0)
    dark = leather("rubber:hiking-toe", "#433125", "#5f4635", rough=0.55, coat=0.05)
    sand = leather("rubber:hiking-sole", "#704825", "#97653a", rough=0.7, coat=0.0)
    seam = paint("rubber:hiking-seam", "#a8773f", "#c08f55", scale=40, rough=0.6)
    rope = paint("cloth:hiking-lace", "#d9a748", "#f2cd78", scale=80, rough=0.6, grain=lambda n: (n("ShaderNodeTexWave", {"Vector": coords(n), "Scale": 120.0}, bands_direction="DIAGONAL").outputs[1], 0.0008))
    brass = paint("metal:hiking-eyelet", "#5a4024", "#8a6433", rough=0.35)
    cap_edge = lambda x: -0.152 + 0.034 * np.clip(np.abs(x) / 0.09, 0, 1.2) ** 2
    cap = lambda p: np.maximum(np.maximum(whole(p) - 0.0035, under(p)), p[..., 1] - cap_edge(p[..., 0]))
    collar = lambda p: np.maximum(np.maximum(np.abs(whole(p) - 0.002) - 0.0075, np.abs(p[..., 2] - top(p) + 0.016) - 0.021), 43 * 0.0016 - np.abs(angle_of(p, (0, 0.004))) * 0.0016)
    half = lambda z: np.interp(z, (0.120, 0.150, 0.200, 0.222), (0.028, 0.040, 0.052, 0.046))
    tongue = lambda p: np.maximum(np.maximum(np.abs(whole(p) + 0.001) - 0.0060, np.abs(p[..., 0]) - half(p[..., 2])), np.maximum(p[..., 2] - 0.217 + 6 * p[..., 0] ** 2, np.maximum(0.122 - p[..., 2], np.maximum(p[..., 1] + 0.03, -0.138 - p[..., 1]))))
    parts = [sculpt("hiker", body, bounds, 0.0024, hide), sculpt("cap", cap, bounds, 0.0024, dark), sculpt("collar", lambda p: -smin(-collar(p), -collar(p) + 0.0, 0.0), bounds, 0.0024, dark),
             sculpt("tongue", lambda p: tongue(p) - 0.001, bounds, 0.0024, dark), sculpt("sole", lugs, bounds, 0.0024, sand)]
    laces, lace_lows = lace_up(outer, ((37, 0.187), (35, 0.162), (29, 0.139)), rope, brass, 0.0043, 0.0075)
    parts += laces
    parts.append(cord("cap-seam", outer, girdle(outer, cap_edge), 0.0034, seam, lift=0.0026))
    for side in (-1, 1):
        a = side * np.linspace(38, 74, 30)
        path, _ = around(outer, a, np.linspace(0.168, 0.066, 30))
        parts.append(cord("quarter", outer, path, 0.0030, seam, lift=0.0008))
        path, _ = around(outer, side * np.linspace(128, 112, 24), np.linspace(0.145, 0.060, 24))
        parts.append(cord("heel-seam", outer, path, 0.0030, seam, lift=0.0008))
    shell = sculpt("shell", lambda p: np.minimum(np.minimum(np.minimum(body(p), cap(p)), sole(p)), np.minimum(collar(p), tongue(p) - 0.001)), bounds, 0.0034, hide)
    shell = join("shell", [light(shell, 2600)] + lace_lows)
    return boot([fuse("hiking-boot", stand(parts, 18), 9000, stand([shell], 18)[0])], high=0.17)


def pirate_boots():
    shape = last(0.128, 0.090, 0.148)
    axis = (-0.004, 0.004)
    radial = lambda p: np.hypot(p[..., 0] - axis[0], p[..., 1] - axis[1])
    shaft = lambda p: np.maximum(radial(p) - np.interp(p[..., 2], (0.06, 0.13, 0.21), (0.090, 0.094, 0.104)), 0.08 - p[..., 2])

    def whole(p):
        crease = 0.0030 * np.sin(p[..., 2] * 120 + noise(p * 11) * 2.4 + p[..., 1] * 40) * smooth(p[..., 2], 0.09, 0.115) * smooth(p[..., 2], 0.17, 0.14)
        return smin(shape(p), shaft(p), 0.05) - crease - 0.0018 * noise(p * 15 + 4)
    hollow = lambda p: np.maximum(radial(p) - 0.0875, 0.130 - p[..., 2])
    sole, sole_top, sketch = soles(((-0.26, -0.18, -0.06, 0.0, 0.12), (0.040, 0.032, 0.036, 0.046, 0.048)), 0.026, 0.012, 0.007)
    under = lambda p: sole_top(p[..., 1]) - 0.004 - p[..., 2]
    body = lambda p: np.maximum(np.maximum(-smin(-whole(p), hollow(p), 0.004), p[..., 2] - 0.215), under(p))

    def cuff(p):
        """Turned down and a little uneven."""
        a = np.radians(angle_of(p, axis))
        low = 0.153 + 0.007 * np.sin(a * 2 + 0.7) + 0.004 * np.sin(a * 5)
        z = p[..., 2]
        r = np.interp(z, (0.14, 0.165, 0.20, 0.226), (0.124, 0.121, 0.118, 0.110)) + 0.0025 * np.sin(a * 6 + 1) + 0.002 * noise(p * 16)
        solid = np.maximum(np.maximum(radial(p) - r, z - 0.226), low - z)
        return -smin(-smin(solid, solid, 0), radial(p) - 0.0885, 0.010)
    hide = leather("rubber:pirate", "#3f2a1e", "#654633", rough=0.55, coat=0.08)
    fold = leather("rubber:pirate-cuff", "#4b3324", "#75533c", rough=0.62, coat=0.04)
    dark = leather("rubber:pirate-sole", "#2b1d15", "#46301f", rough=0.65, coat=0.0)
    seam = paint("rubber:pirate-seam", "#6b4a30", "#80603f", scale=40, rough=0.6)
    bounds = ((-0.135, -0.275, -0.004), (0.135, 0.145, 0.24))
    parts = [sculpt("pirate", body, bounds, 0.0024, hide), sculpt("cuff", lambda p: cuff(p) - 0.002, bounds, 0.0024, fold), sculpt("sole", sole, bounds, 0.0024, dark)]
    path = rim_path(sketch, lambda y: sole_top(y) + 0.003, 0.004)
    parts.append(sweep("welt", path, 0.0042, seam, sides=8, closed=True))
    a = np.linspace(-92, 92, 100)
    path, _ = around(whole, a, np.interp(np.abs(a), (0, 20, 40, 62, 92), (0.128, 0.126, 0.110, 0.080, 0.056)))
    parts.append(cord("vamp", whole, path, 0.0032, seam, lift=0.0006))
    ring, _ = around(lambda p: cuff(p) - 0.002, np.linspace(0, 360, 160), 0.166 + 0.007 * np.sin(np.radians(np.linspace(0, 360, 160)) * 2 + 0.7), axis)
    parts.append(stitches("cuff-thread", lambda p: cuff(p) - 0.002, ring, seam, dash=0.008, gap=0.006, radius=0.0017))
    shell = sculpt("shell", lambda p: np.minimum(np.minimum(body(p), sole(p) - 0.001), cuff(p) - 0.002), bounds, 0.0034, hide)
    return boot([fuse("pirate-boot", stand(parts, 20), 2850, stand([shell], 20)[0])], high=0.17)


def low_upper(shape, mouth, line, floor, thick=0.0085):
    """A slip-on: mouth is the ankle hole's radius, line(p) its height."""
    hollow = lambda p: np.maximum(np.hypot(p[..., 0], (p[..., 1] - 0.004) * 0.97) - mouth, 0.095 - p[..., 2])
    return lambda p: np.maximum(np.maximum(-smin(-shape(p), hollow(p), 0.010), p[..., 2] - line(p)), floor(p))


def disco_shoes():
    shape = last(0.128, 0.093, 0.156)
    sole, sole_top, sketch = soles(((-0.26, -0.18, -0.07, -0.01, 0.12), (0.044, 0.036, 0.040, 0.056, 0.058)), 0.030, 0.010, 0.008)
    under = lambda p: sole_top(p[..., 1]) - 0.004 - p[..., 2]
    line = lambda p: 0.146 + 0.012 * smooth(p[..., 1], -0.02, 0.09)
    upper = low_upper(shape, 0.0835, line, under)
    patent = paint("gloss:disco-white", "#ece6dc", "#fffdf6", scale=7, rough=0.14, coat=1.0)
    thread = paint("gloss:disco-seam", "#c9bfae", "#d8cfbf", scale=40, rough=0.4)
    burnish = lambda n: n.ramp(n("ShaderNodeTexNoise", {"Vector": coords(n), "Scale": 34.0, "Detail": 4.0}).outputs[0], (0.32, (0.86, 0.77, 0.58)), (0.62, (1, 1, 1)))
    gold = material("metal:gold", "#f2b632", burnish, rough=0.26, metal=0.7, bump=lambda n: (n("ShaderNodeTexNoise", {"Vector": coords(n), "Scale": 50.0, "Detail": 2.0}).outputs[0], 0.0010))
    bounds = ((-0.135, -0.275, -0.004), (0.135, 0.145, 0.18))
    parts = [sculpt("disco", upper, bounds, 0.0024, patent)]
    for side in (-1, 1):
        path, _ = around(shape, side * np.linspace(24, 66, 30), np.linspace(0.142, 0.058, 30))
        parts.append(cord("wing", shape, path, 0.0020, thread))
    parts.append(cord("toe-seam", shape, girdle(shape, lambda x: -0.158 + 0.05 * np.clip(np.abs(x) / 0.09, 0, 1.2) ** 2), 0.0020, thread))
    path, _ = around(shape, np.linspace(-24, 24, 30), 0.142 - 0.014 * np.cos(np.linspace(-math.pi / 2, math.pi / 2, 30)))
    parts.append(cord("tongue", shape, path, 0.0020, thread))
    ring = np.linspace(0, 360, 120, endpoint=False)
    circle = np.stack([np.sin(np.radians(ring)), -np.cos(np.radians(ring)), ring * 0], 1)
    mouth, _ = around(shape, ring, line(circle * 0.09) - 0.004, (0, 0.004))
    mouth -= circle * 0.004
    parts.append(sweep("mouth", mouth, 0.0066, patent, sides=10, closed=True))
    shell = join("shell", [sculpt("shell", upper, bounds, 0.0034, patent), sweep("mouth.low", mouth[::6], 0.0066, patent, sides=6, closed=True)])
    heel = sculpt("gold-sole", sole, bounds, 0.0024, gold)
    # Decimating the fine grid eats the front of so flat a shape; a coarser one survives.
    heel_low = light(sculpt("sole.shell", sole, bounds, 0.0040, gold), 950)
    pieces = [fuse("disco-shoe", stand(parts, 20), 1750, stand([shell], 20)[0]), fuse("disco-sole", stand([heel], 20), 9000, stand([heel_low], 20)[0])]
    return shoe(pieces)


def clogs():
    neck = lambda p: np.maximum(np.hypot(p[..., 0], p[..., 1] - 0.004) - np.interp(p[..., 2], (0.08, 0.13, 0.18), (0.098, 0.0960, 0.096)), 0.07 - p[..., 2])
    solid = last(0.132, 0.098, 0.158)
    shape = lambda p: smin(solid(p), neck(p), 0.07)
    sole, sole_top, sketch = soles(((-0.26, -0.18, -0.07, 0.0, 0.12), (0.056, 0.044, 0.046, 0.058, 0.062)), 0.044, 0.0, 0.010)
    ridged = lambda p: sole(p) + 0.0035 * smooth(np.sin(np.arctan2(p[..., 0], -p[..., 1] - 0.06) * 20), 0.2, 0.9) * smooth(p[..., 2], 0.034, 0.020)
    under = lambda p: sole_top(p[..., 1]) - 0.006 - p[..., 2]
    line = lambda p: np.interp(p[..., 1], (-0.10, -0.065, -0.010, 0.04, 0.10), (0.164, 0.152, 0.120, 0.118, 0.134))
    upper = low_upper(shape, 0.088, line, under, 0.010)
    white = paint("rubber:clog", "#ece7e3", "#fcfaf8", scale=6, rough=0.42, coat=0.15)
    inside = paint("rubber:clog-hole", "#3b1d0c", "#5c300f", rough=0.8)
    bounds = ((-0.135, -0.275, -0.004), (0.135, 0.145, 0.19))
    ring = np.linspace(0, 360, 160, endpoint=False)
    circle = np.stack([np.sin(np.radians(ring)), -np.cos(np.radians(ring)), ring * 0], 1)
    mouth = circle * 0.096 + np.array([0, 0.004, 0])
    mouth[:, 2] = line(mouth) - 0.004
    lip = lambda p: np.hypot((np.hypot(p[..., 0], p[..., 1] - 0.004) - 0.0965) * 0.9, (p[..., 2] - line(p) + 0.012) * 0.60) - 0.0110
    foam = lambda p: smin(upper(p), np.maximum(lip(p), 0.02 - p[..., 2]), 0.004)
    parts = [sculpt("clog", foam, bounds, 0.0024, white), sculpt("sole", ridged, bounds, 0.0024, white)]
    dot = lambda r, s=1.0: np.stack([np.cos(np.linspace(0, 2 * math.pi, 28, endpoint=False)) * r * s, np.sin(np.linspace(0, 2 * math.pi, 28, endpoint=False)) * r], 1)

    def hole(place, line2d):
        parts.append(lay("hole", line2d * 0.86, place, shape, inside, 0.0010, 0.0, 3))
        hits, normals = surface(shape, *place(line2d))
        parts.append(sweep("hole-rim", hits + normals * 0.0002, 0.0026, white, sides=8, closed=True, normals=normals))
    for a in (-74, -46, -16, 16, 46, 74):
        hole(wall((a, 0.076), 1.0, (0.004, -0.140)), dot(0.0125))

    def topside(x, y):
        ahead = np.array([0, 0.35, -1.0]) / math.hypot(0.35, 1)
        return lambda points: (np.stack([x + points[:, 0], np.full(len(points), y) + points[:, 1] - 0.14, np.full(len(points), 0.4)], 1), ahead)
    for x, y, turn in ((-0.050, -0.138, 35), (0.0, -0.146, 0), (0.050, -0.138, -35), (-0.028, -0.176, 20), (0.028, -0.176, -20), (-0.030, -0.108, 25), (0.030, -0.108, -25)):
        hole(topside(x, y), spin(dot(0.0068, 1.55), turn))
    seam = rim_path(sketch, lambda y: sole_top(y) - 0.002, 0.008)
    parts.append(sweep("band", seam, 0.0050, white, sides=8, closed=True))
    for side in (-1, 1):
        a = side * np.linspace(98, 176, 40)
        path, _ = around(lambda p: foam(p), a, np.interp(np.abs(a), (98, 176), (0.098, 0.105)))
        parts.append(cord("strap-line", foam, path, 0.0022, white))
    shell = sculpt("shell", lambda p: np.minimum(foam(p), sole(p)), bounds, 0.0034, white)
    return shoe([fuse("clog", stand(parts, 18), 2900, stand([shell], 18)[0])])


def bare_foot():
    """A round citrus foot: one big toe inside, three small ones outside."""
    big = ellipsoid((-0.046, -0.178, 0.045), (0.043, 0.056, 0.040))
    small = [ellipsoid((x, y, z), (0.0235, 0.044, r)) for x, y, z, r in ((0.014, -0.186, 0.042, 0.036), (0.050, -0.176, 0.038, 0.033), (0.079, -0.156, 0.034, 0.029))]
    ball = union(ellipsoid((0.004, -0.120, 0.052), (0.090, 0.082, 0.050)), ellipsoid((0.0, -0.050, 0.066), (0.082, 0.095, 0.066)), ellipsoid((0, 0.018, 0.060), (0.080, 0.080, 0.062)), k=0.05)
    ankle = cone((0, 0, 0.075), (-0.006, 0, 0.150), 0.0815, 0.0775)
    solid = union(union(ball, ankle, k=0.05), union(big, *small, k=0.005), k=0.012)
    return lambda p: np.maximum(warp(solid, 0.0022, 9)(p), 0.0 - p[..., 2])


def bare_citrus():
    field = bare_foot()
    lifted = lambda p: field(p + vec(0, 0, 0))
    foot = sculpt("foot", lifted, ((-0.12, -0.25, -0.004), (0.12, 0.12, 0.24)), 0.0028, deke.peel())
    return shoe([fuse("bare-foot", stand([foot], 16), 2600)])


def sandals():
    field = bare_foot()
    raised = lambda p: field(p - vec(0, 0, 0.036))
    sketch = footprint((0.004, -0.128, 0.110), (0.0, 0.016, 0.092), 0.07)
    bed_top = lambda p: 0.040 + 0.010 * smooth(np.abs(sketch(p)), 0.012, 0.0) * (sketch(p) < 0.012)
    slab = lambda low, high, grow, r: (lambda p: length(np.maximum(np.stack([sketch(p, grow - r), np.abs(p[..., 2] - (low + high) / 2) - (high - low) / 2 + r], -1), 0)) + np.minimum(np.maximum(sketch(p, grow - r), np.abs(p[..., 2] - (low + high) / 2) - (high - low) / 2 + r), 0) - r)
    sole, bed = slab(0.0005, 0.028, 0.004, 0.007), slab(0.024, 0.0455, 0.004, 0.009)
    dished = lambda p: np.maximum(bed(p), -np.maximum(sketch(p, -0.010), 0.0385 - p[..., 2]))
    teal = material("rubber:primary", "#0f9f95", mottled(0.92, 7), rough=0.45)
    white = paint("rubber:sandal", "#ece6de", "#fbf8f3", scale=7, rough=0.42, coat=0.1)
    foot = sculpt("foot", raised, ((-0.12, -0.25, 0.030), (0.12, 0.12, 0.28)), 0.0028, deke.peel())
    bounds = ((-0.135, -0.27, -0.004), (0.135, 0.135, 0.06))
    parts = [sculpt("bed", dished, bounds, 0.0024, white)]
    both_feet = lambda p: raised(p)
    post = np.array([-0.010, -0.176, 0.052])
    straps = []
    for side in (-1, 1):
        # An arch from the toe post over the instep to the edge of the bed.
        path = curve([(-0.010, -0.176, 0.088), (-0.006 + side * 0.022, -0.150, 0.108), (0.002 + side * 0.052, -0.112, 0.110), (0.002 + side * 0.080, -0.076, 0.086), (0.002 + side * 0.093, -0.050, 0.028)], 44)
        gap = both_feet(path.astype(np.float32))
        normals = gradient(both_feet, path)
        push = np.convolve(np.pad(0.0045 - gap, 4, "edge"), np.ones(9) / 9, "valid") * np.interp(np.linspace(0, 1, 44), (0, 0.75, 1), (1, 1, 0.2))
        path = path + normals * push[:, None]
        for _ in range(4):
            path[1:-1] = (path[:-2] + path[1:-1] * 2 + path[2:]) / 4
            normals[1:-1] = (normals[:-2] + normals[1:-1] * 2 + normals[2:]) / 4
        wide = np.interp(np.linspace(0, 1, 44), (0, 0.18, 0.5, 1), (0.0100, 0.0170, 0.0235, 0.0210))
        straps.append((path, wide, normals))
    for path, wide, normals in straps:
        parts.append(sweep("strap", path, wide, white, sides=16, flat=0.42, normals=normals))
    peg = straps[0][0][0]
    parts.append(sweep("peg", [peg + np.array([0, 0.002, 0.003]), peg + np.array([0, -0.006, -0.03]), peg + np.array([0, -0.004, -0.055])], 0.0075, white, sides=10))
    lows = [light(sculpt("bed.shell", dished, bounds, 0.0040, white), 900)] + [sweep("strap.low", path[::4], wide[::4] * 1.08, white, sides=8, flat=0.46, normals=normals[::4]) for path, wide, normals in straps] + [sweep("peg.low", [peg, peg + np.array([0, -0.004, -0.04])], 0.0075, white, sides=5)]
    shell = join("shell", lows)
    base = sculpt("sandal-sole", sole, bounds, 0.0024, teal)
    return shoe([fuse("sandal-foot", stand([foot], 18), 1350), fuse("sandal-bed", stand(parts, 18), 5000, stand([shell], 18)[0]), fuse("sandal-sole", stand([base], 18), 330)])


def flippers():
    shape = last(0.122, 0.092, 0.148)
    half = lambda y: np.interp(y, (-0.480, -0.44, -0.32, -0.20, -0.10, 0.02), (0.128, 0.130, 0.122, 0.106, 0.095, 0.080))
    height = lambda y: np.interp(y, (-0.48, -0.40, -0.30, -0.20, -0.10, 0.0), (0.050, 0.030, 0.019, 0.022, 0.034, 0.030))

    def blade(p):
        x, y, z = p[..., 0] - 0.004, p[..., 1], p[..., 2]
        tip = -0.436 - 0.011 * np.cos(np.clip(x / 0.128, -1, 1) * math.pi * 2)
        channel = 0.0016 * np.cos(x / 0.128 * math.pi * 6) * smooth(y, -0.22, -0.30)
        flat = np.abs(z - height(y)) - 0.0070 - channel
        edge = np.maximum(np.abs(x) - half(y), np.maximum(tip - y, y + 0.05))
        return -smin(-flat, -edge, 0.010) * 0.8
    rows = np.linspace(-0.05, -0.430, 14)
    ribs = mirror(tube([(half(y) - 0.002, y, height(y) + 0.003) for y in rows], np.linspace(0.0165, 0.0095, 14), k=0))
    spine = tube([(0.004, -0.20, 0.052), (0.004, -0.29, 0.022), (0.004, -0.42, 0.032)], [0.030, 0.012, 0.0055], k=0.03)
    line = lambda p: np.interp(p[..., 1], (-0.09, -0.03, 0.03, 0.10), (0.150, 0.128, 0.118, 0.132))
    floor = lambda p: 0.004 - p[..., 2]
    slab = lambda p: np.maximum(footprint()(p, 0.002), np.abs(p[..., 2] - 0.020) - 0.0195)
    pocket = lambda p: np.minimum(low_upper(lambda q: smin(shape(q), slab(q), 0.03), 0.0825, line, floor)(p), slab(p))
    lip = lambda p: np.hypot(np.hypot(p[..., 0], p[..., 1] - 0.004) - 0.0935, p[..., 2] - line(p) + 0.006) - 0.0082
    rubber = lambda p: np.maximum(smin(smin(pocket(p), lip(p), 0.012), union(ribs, spine, k=0.02)(p), 0.018), 0.0008 - p[..., 2])
    grooves = lambda p: rubber(p) + 0.0022 * smooth(np.sin(p[..., 1] * 260), 0.3, 0.9) * smooth(p[..., 2], 0.085, 0.105) * smooth(np.abs(p[..., 0]), 0.055, 0.035) * smooth(p[..., 1], -0.09, -0.11)
    dark = paint("rubber:fin", "#123f4a", "#1c5a66", scale=7, rough=0.5, coat=0.1)
    pale = paint("rubber:fin-trim", "#f6ead0", "#fff6e2", rough=0.45)
    bright = material("gloss:primary", "#0fb0ae", mottled(0.90, 6), rough=0.30, coat=0.5)
    bounds = ((-0.165, -0.495, -0.004), (0.172, 0.145, 0.175))
    parts = [sculpt("pocket", grooves, bounds, 0.0028, dark)]
    lows = [light(sculpt("shell", rubber, bounds, 0.0050, dark), 1900)]
    place = wall((104, 0.064), 0.026)
    parts += slice_patch("badge", place, shape, lift=0.004, count=7)
    fin = sculpt("blade", blade, bounds, 0.0026, bright)
    path = np.array([(0.004 + half(y) * 0.60 * s, y, height(y) + 0.0085) for s in (-1, 1) for y in np.linspace(-0.300, -0.420, 12)])
    for row in (path[:12], path[12:]):
        parts.append(sweep("stripe", row, 0.0055, pale, sides=8, flat=0.5))
        lows.append(sweep("stripe.low", row[[0, 4, 8, 11]], 0.0058, pale, sides=6, flat=0.55))
    # Nearly straight ahead, or the tips would poke through the sides of a craft.
    return shoe([fuse("fin-pocket", stand(parts, 3), 9000, stand([join("shell", lows)], 3)[0]), fuse("fin-blade", stand([fin], 3), 950)])


def roller_skates():
    lift = 0.034
    shape0 = last(0.126, 0.090, 0.150)
    shape = lambda p: shape0(p - vec(0, 0, lift))
    axis = (-0.003, 0.004)
    radial = lambda p: np.hypot(p[..., 0] - axis[0], p[..., 1] - axis[1])
    shaft = lambda p: np.maximum(radial(p) - np.interp(p[..., 2], (0.08, 0.15, 0.24), (0.091, 0.094, 0.103)), 0.10 - p[..., 2])
    whole = lambda p: smin(shape(p), shaft(p), 0.05) - 0.001 * noise(p * 15)
    top = lambda p: 0.208 + 0.024 * smooth(np.abs(angle_of(p, axis)), 25, 80)
    hollow = lambda p: np.maximum(radial(p) - 0.0875, 0.14 - p[..., 2])
    sketch = footprint()
    under = lambda p: 0.062 - p[..., 2]
    body = lambda p: np.maximum(np.maximum(-smin(-whole(p), hollow(p), 0.004), p[..., 2] - top(p)), under(p))
    plate = lambda p: np.maximum(sketch(p, 0.004), np.abs(p[..., 2] - 0.057) - 0.0085)
    truck = lambda p: np.minimum(box((0, -0.150, 0.040), (0.050, 0.026, 0.016), 0.008)(p), np.minimum(box((0, 0.045, 0.040), (0.050, 0.026, 0.016), 0.008)(p), cone((0, -0.002, 0.040), (0, -0.002, 0.060), 0.062, 0.074)(p)))
    chassis = lambda p: np.maximum(np.minimum(plate(p), truck(p)), 0.013 - p[..., 2])
    white = paint("rubber:skate", "#ece5d8", "#fdfaf2", scale=6, rough=0.36, coat=0.35)
    coral = paint("rubber:skate-stripe", "#ee5a3c", "#ff7a55", scale=8, rough=0.4, coat=0.2)
    teal = paint("rubber:skate-teal", "#0d9aa0", "#16b3b4", scale=8, rough=0.4, coat=0.2)
    steel = paint("rubber:skate-plate", "#51606a", "#75868f", scale=10, rough=0.35)
    lace = paint("rubber:skate-lace", "#f7bd3a", "#ffd766", rough=0.6)
    lime = material("gloss:accent", "#a5d03c", mottled(0.9, 9), rough=0.25, coat=0.7)
    bounds = ((-0.135, -0.275, 0.0), (0.135, 0.145, 0.25))
    band = lambda inner, outer: (lambda p: np.maximum(np.maximum(np.abs(whole(p) - 0.0010) - 0.0024, np.maximum(inner(p), outer(p))), under(p)))
    parts = [sculpt("skate", body, bounds, 0.0024, white), sculpt("plate", chassis, bounds, 0.0024, steel)]
    for shift, paint_ in ((0.0, coral), (0.026, teal)):
        # Two sporty stripes sweep from the instep down to the heel.
        for side in (-1, 1):
            a = side * np.linspace(38, 150, 60)
            path, _ = around(whole, a, 0.176 - shift - 0.072 * smooth(np.abs(a), 40, 150))
            parts.append(cord("stripe", whole, path, 0.0098 * np.sin(np.linspace(0.25, math.pi - 0.25, 60)) ** 0.4, paint_, sides=10, flat=0.26))
    ring = np.linspace(0, 360, 120, endpoint=False)
    circle = np.stack([np.sin(np.radians(ring)), -np.cos(np.radians(ring)), ring * 0], 1) * 0.1
    rim, _ = around(shaft, ring, top(circle) - 0.004, axis)
    parts.append(sweep("rim", rim - circle * 0.045, 0.0095, coral, sides=10, closed=True))
    laces, lace_lows = lace_up(whole, ((32, 0.200), (28, 0.181), (22, 0.164)), lace, steel)
    parts += laces
    path = rim_path(sketch, lambda y: 0.066 + 0 * y, 0.004)
    parts.append(sweep("welt", path, 0.0055, coral, sides=8, closed=True))
    shell = sculpt("shell", lambda p: np.minimum(np.minimum(body(p), chassis(p)), length(np.stack([radial(p) - 0.1005, p[..., 2] - top(p) + 0.004], -1)) - 0.0095), bounds, 0.0034, white)
    wheels, lows = [], []
    for x in (-0.078, 0.078):
        for y in (-0.150, 0.045):
            wheels.append(sculpt("wheel", union(cylinder((x, y, 0.034), 0.034, 0.021, 0.010, (0, 90, 0)), k=0), ((x - 0.026, y - 0.038, -0.002), (x + 0.026, y + 0.038, 0.072)), 0.002, lime))
            t = np.linspace(-1, 1, 6)
            lows.append(sweep("wheel.low", np.array([(x + 0.021 * v, y, 0.034) for v in (-1, -0.62, 0.62, 1)]), np.array([0.026, 0.034, 0.034, 0.026]), lime, sides=12))
            hub = 1 if x > 0 else -1
            parts.append(sculpt("hub", cylinder((x + hub * 0.018, y, 0.034), 0.013, 0.006, 0.003, (0, 90, 0)), ((x - 0.03, y - 0.016, 0.016), (x + 0.03, y + 0.016, 0.052)), 0.0016, lace))
    hubs = [sweep("hub.low", np.array([(x + (0.012 if x > 0 else -0.012), y, 0.034), (x + (0.024 if x > 0 else -0.024), y, 0.034)]), 0.013, white, sides=8) for x in (-0.078, 0.078) for y in (-0.150, 0.045)]
    stop = sculpt("stop", cone((0, -0.238, 0.040), (0, -0.226, 0.058), 0.023, 0.018), ((-0.03, -0.27, 0.01), (0.03, -0.19, 0.085)), 0.0024, coral)
    stop_low = reduce(stop, 180)
    parts.append(stop)
    shell = join("shell", [light(shell, 1800)] + hubs + [stop_low] + lace_lows)
    pieces = [fuse("skate", stand(parts, 16), 9000, stand([shell], 16)[0]), fuse("wheels", stand(wheels, 16), 9000, stand([join("wheels.shell", lows)], 16)[0])]
    return boot(pieces, low=0.13, high=0.21)


# --- cardboard ---------------------------------------------------------------------------------------

def card_paint(name="wood:cardboard", dark="#b98549", light="#d9a86c", grain=(0, 0, 1)):
    """Kraft board: faint flutes under the liner and a few fibres."""
    def tone(n):
        where = coords(n)
        broad = n("ShaderNodeTexNoise", {"Vector": where, "Scale": 7.0, "Detail": 3.0}).outputs[0]
        fibre = n("ShaderNodeTexNoise", {"Vector": where, "Scale": 120.0, "Detail": 2.0}).outputs[0]
        flute = n("ShaderNodeTexWave", {"Vector": where, "Scale": 34.0, "Distortion": 0.5}, bands_direction="X").outputs[1]
        return n.ramp(n.math("ADD", n.math("ADD", n.math("MULTIPLY", broad, 0.62), n.math("MULTIPLY", fibre, 0.22)), n.math("MULTIPLY", flute, 0.08)), (0.28, srgb(dark)), (0.68, srgb(light)))
    return paint(name, dark, rough=0.82, detail=tone, grain=lambda n: (n("ShaderNodeTexWave", {"Vector": coords(n), "Scale": 34.0, "Distortion": 0.5}, bands_direction="X").outputs[1], 0.0006))


def flutes(name, path, normals, mat, dark, radius=0.0042, pitch=0.0095):
    """The corrugated edge of a cut sheet: a zigzag between two liners."""
    normals = np.asarray(normals, dtype=float)
    given = len(path)
    path = even(path, pitch / 6)
    count = len(path)
    if normals.ndim == 1:
        normals = np.broadcast_to(normals, path.shape)
    else:
        normals = np.stack([np.interp(np.linspace(0, 1, count), np.linspace(0, 1, given), normals[:, i]) for i in range(3)], 1)
    ahead = np.gradient(path, axis=0)
    ahead /= np.linalg.norm(ahead, axis=1, keepdims=True)
    across = np.cross(ahead, normals)
    wave = np.sin(np.arange(count) * 2 * math.pi / 6)[:, None]
    return [sweep(name + "-gap", path + normals * 0.0004, radius, dark, sides=8, flat=0.25, normals=normals), sweep(name, path + normals * 0.0012 + across * wave * radius * 0.62, max(0.0012, radius * 0.17), mat, sides=5),
            sweep(name, path + normals * 0.0010 + across * radius, max(0.0013, radius * 0.17), mat, sides=5), sweep(name, path + normals * 0.0010 - across * radius, max(0.0013, radius * 0.17), mat, sides=5)]


def tape_paint():
    return paint("wood:tape", "#8d9196", "#b9bcc0", scale=10, rough=0.34, grain=lambda n: (n("ShaderNodeTexNoise", {"Vector": coords(n), "Scale": 46.0, "Detail": 3.0, "Distortion": 1.2}).outputs[0], 0.0022))


def robot_boxes():
    """Two boxes per foot, taped together."""
    board, edge, hole, tape = card_paint(), paint("wood:card-edge", "#e0b57d", "#eac795", scale=40, rough=0.85), paint("wood:card-hole", "#5d3c1c", "#754c25", rough=0.9), tape_paint()
    wobble = lambda p: 0.0016 * noise(p * 13)

    def foot(p):
        """A wedge: tall by the shin, low at the toe."""
        y = p[..., 1]
        half = np.interp(y, (-0.235, 0.105), (0.118, 0.106))
        roof = np.interp(y, (-0.235, -0.088, -0.07, 0.105), (0.088, 0.118, 0.120, 0.120))
        d = np.stack([np.abs(p[..., 0]) - half + 0.004, np.abs(y + 0.065) - 0.170 + 0.004, np.abs(p[..., 2] - roof / 2 - 0.001) - roof / 2 + 0.004], -1)
        return length(np.maximum(d, 0)) + np.minimum(d.max(-1), 0) - 0.004 - wobble(p)

    def leg(p, extra=0.0):
        z = p[..., 2]
        grow = np.interp(z, (0.10, 0.235), (0.0, 0.010)) + extra
        d = np.stack([np.abs(p[..., 0] + 0.004) - 0.098 - grow + 0.004, np.abs(p[..., 1] - 0.004) - 0.096 - grow + 0.004], -1)
        return length(np.maximum(d, 0)) + np.minimum(d.max(-1), 0) - 0.004
    tall = lambda p: 0.226 + 0.006 * np.sin(p[..., 0] * 31 + 1) + 0.05 * p[..., 1]
    tube_ = lambda p: np.maximum(np.maximum(np.maximum(leg(p) - wobble(p), -leg(p, -0.0085)), p[..., 2] - tall(p)), 0.10 - p[..., 2])
    bounds = ((-0.135, -0.245, -0.004), (0.135, 0.125, 0.25))
    parts = [sculpt("box", lambda p: np.minimum(foot(p), tube_(p)), bounds, 0.0022, board)]
    square = [(-1, -1), (1, -1), (1, 1), (-1, 1), (-1, -1)]
    rim = np.concatenate([even([(-0.004 + a[0] * 0.1035, 0.004 + a[1] * 0.1015, 0), (-0.004 + b[0] * 0.1035, 0.004 + b[1] * 0.1015, 0)], 0.004)[:-1] for a, b in zip(square, square[1:])])
    rim[:, 2] = tall(rim)
    parts += flutes("rim", rim, (0, 0, 1), edge, hole)
    whole = lambda p: np.minimum(foot(p), leg(p) + 10 * (p[..., 2] < 0.10))
    front = np.array([(x, -0.235, 0.0885) for x in np.linspace(-0.112, 0.112, 60)])
    parts += flutes("toe-edge", front + np.array([0, 0.0015, -0.0015]), np.array([0, -0.75, 0.66]), edge, hole)
    for side in (-1, 1):
        run = np.stack([np.interp(np.linspace(-0.23, -0.10, 40), (-0.235, 0.105), (0.118, 0.106)) * side, np.linspace(-0.23, -0.10, 40), np.interp(np.linspace(-0.23, -0.10, 40), (-0.235, -0.088), (0.088, 0.118))], 1)
        parts += flutes("side-edge", run - np.array([side * 0.0012, 0, 0.0012]), np.array([side * 0.7, 0, 0.7]), edge, hole, radius=0.0034)

    def band(points, normals, width=0.022):
        return sweep("tape", np.asarray(points) + np.asarray(normals) * 0.0012, width, tape, sides=10, flat=0.075, normals=normals)
    # Round the ankle, then one strip down over the toe.
    loop = np.concatenate([even([(-0.004 + a[0] * 0.1035, 0.004 + a[1] * 0.1015, 0.162), (-0.004 + b[0] * 0.1035, 0.004 + b[1] * 0.1015, 0.162)], 0.006)[:-1] for a, b in zip(square, square[1:])])
    loop[:, 2] += 0.006 * np.sin(loop[:, 0] * 22)
    loop = snap(lambda p: leg(p), loop, 4)
    parts.append(sweep("tape", loop + gradient(leg, loop) * 0.0014, 0.021, tape, sides=10, flat=0.075, closed=True, normals=gradient(leg, loop)))
    drop = [(0.012, -0.0985, 0.156), (0.012, -0.0990, 0.126), (0.012, -0.112, 0.1165), (0.012, -0.17, 0.1035), (0.012, -0.230, 0.0915), (0.012, -0.2385, 0.082), (0.012, -0.2385, 0.045), (0.012, -0.2385, 0.004)]
    # Following the filleted corner keeps the strip within reach of the bake.
    hug = lambda p: smin(foot(p), leg(p), 0.016)
    drop = snap(hug, even(drop, 0.004), 4)
    parts.append(band(drop, gradient(hug, drop)))
    shell = sculpt("shell", lambda p: np.minimum(foot(p), tube_(p)), bounds, 0.0034, board)
    return boot([fuse("robot-box", stand(parts, 16), 1500, stand([shell], 16)[0])], low=0.11, high=0.17)


# --- hands -------------------------------------------------------------------------------------------

ARM = ("armL", "foreL", "handL")
ELBOW, WRIST = np.array(deke.BONES["foreL"][0]), np.array(deke.BONES["handL"][0])
FORE = (WRIST - ELBOW) / np.linalg.norm(WRIST - ELBOW)


def along(p):
    """Distance down the left forearm from the elbow, and from its axis."""
    q = p - ELBOW.astype(np.float32)
    s = q @ FORE.astype(np.float32)
    return s, length(q - s[..., None] * FORE.astype(np.float32))


OUT = np.array([-FORE[2], 0, FORE[0]]) / math.hypot(FORE[0], FORE[2])


def arm_ring(s, radius, count=72, wave=lambda a: 0 * a):
    a = np.linspace(0, 2 * math.pi, count, endpoint=False)
    side = np.cross(FORE, OUT)
    facing = np.cos(a)[:, None] * OUT + np.sin(a)[:, None] * side
    return ELBOW + FORE * (s + wave(a))[:, None] + facing * radius, facing


HAND_BOX = ((0.29, -0.14, 0.32), (0.55, 0.12, 0.66))
SPAN = float(np.linalg.norm(WRIST - ELBOW))


def mitt(extra, start):
    """The whole hand, grown a little, from start metres down the forearm."""
    limb = deke.limb_field("L")
    return lambda p: np.maximum(limb(p) - extra, start - along(p)[0])


def foil_gloves():
    crumple = lambda p: 0.0050 * np.abs(noise(p * 19 + 3)) + 0.0032 * np.abs(noise(p * 41 + 8))
    hand = mitt(0.0135, 0.075)
    glove = lambda p: hand(p) + crumple(p) * 1.1 - 0.002

    def cuff(p):
        s, r = along(p)
        a = np.abs(s - 0.052) - 0.034
        edge = np.maximum(np.abs(r - 0.094 - 0.10 * (0.052 - s) - 0.004 * noise(p * 11)) - 0.0115, a)
        return edge + crumple(p) * 1.2 - 0.004

    def crinkle(n):
        """Big smoothed facets broken by finer wrinkles."""
        bend = n("ShaderNodeTexNoise", {"Vector": coords(n), "Scale": 16.0, "Detail": 2.0}).outputs["Color"]
        where = n("ShaderNodeVectorMath", {0: coords(n), 1: n("ShaderNodeVectorMath", {0: bend, 1: (0.05,) * 3}, operation="MULTIPLY").outputs[0]}, operation="ADD").outputs[0]
        wide = n("ShaderNodeTexVoronoi", {"Vector": where, "Scale": 34.0}, feature="DISTANCE_TO_EDGE").outputs[0]
        fine = n("ShaderNodeTexVoronoi", {"Vector": where, "Scale": 90.0}, feature="DISTANCE_TO_EDGE").outputs[0]
        return n.math("ADD", n.math("MINIMUM", wide, 0.32), n.math("MULTIPLY", fine, 0.22)), 0.009
    tint = lambda n: n.ramp(n("ShaderNodeTexNoise", {"Vector": coords(n), "Scale": 24.0, "Detail": 5.0, "Distortion": 1.4}).outputs[0], (0.32, (0.66, 0.68, 0.72)), (0.62, (1, 1, 1)))
    foil = material("metal:foil", "#dfe3e8", tint, rough=lambda n: n.math("ADD", 0.20, n.math("MULTIPLY", n("ShaderNodeTexNoise", {"Vector": coords(n), "Scale": 30.0}).outputs[0], 0.22)), metal=0.85,
                    bump=crinkle)
    field = lambda p: np.minimum(glove(p), cuff(p))
    obj = sculpt("foil", field, HAND_BOX, 0.0024, foil)
    return [Piece(*fuse("foil-glove", [obj], 2900), ARM, sided=True)]


def rubber_gloves():
    hand = mitt(0.0105, 0.030)

    def glove(p):
        s, r = along(p)
        flare = 0.0035 * np.cos(s * 230) * smooth(s, 0.115, 0.095)
        sleeve = np.maximum(r - np.interp(s, (0.0, 0.03, 0.12), (0.098, 0.093, 0.086)) - flare, np.maximum(0.010 - s, s - 0.13))
        lip = np.hypot(r - 0.1005, s - 0.013) - 0.0100
        return smin(smin(hand(p), sleeve, 0.02), lip, 0.008)
    grip = lambda p: glove(p) - 0.0020 * smooth(noise(p * 95), 0.05, 0.35) * smooth(-(p[..., 0] - 0.432), 0.012, 0.035) * smooth(along(p)[0], 0.13, 0.15)
    yellow = paint("gloss:rubber-glove", "#f7cc22", "#ffe45e", scale=8, rough=0.34, coat=0.45)
    obj = sculpt("rubber", grip, HAND_BOX, 0.0024, yellow)
    return [Piece(*fuse("rubber-glove", [obj], 2800), ARM, sided=True)]


def mint_wristbands():
    """Towelling bands, rolled at both edges."""
    def band(p):
        s, r = along(p)
        t = (s - 0.090) / 0.030
        bulge = 0.0955 + 0.0055 * np.sqrt(np.clip(1 - t * t, 0, 1)) + 0.0022 * noise(p * 13)
        ring = -smin(smin(r - 0.074, 0.030 - np.abs(s - 0.090), 0.014), bulge - r, 0.022)
        return ring
    loops = lambda n: (n("ShaderNodeTexVoronoi", {"Vector": coords(n), "Scale": 210.0}).outputs["Distance"], 0.0035)
    mint = material("cloth:mint", "#54cbb4", mottled(0.86, 24), rough=0.85, bump=loops)
    pale = paint("cloth:mint-stripe", "#d8f3e6", "#f2fff8", scale=60, rough=0.85, grain=loops)
    obj = sculpt("band", band, HAND_BOX, 0.0020, mint)
    low = reduce(obj, 620)
    return [Piece(obj, low, ARM, sided=True)]


def cedar_bracers():
    """Carved cedar slats laced round the forearm."""
    slats = 9

    def wood(p):
        s, r = along(p)
        q = p - ELBOW.astype(np.float32) - s[..., None] * FORE.astype(np.float32)
        a = np.arctan2(q @ np.cross(FORE, OUT).astype(np.float32), q @ OUT.astype(np.float32))
        slot = np.abs(np.mod(a * slats / (2 * math.pi) + 0.5, 1) - 0.5) * 2
        skin_ = np.interp(s, (0.0, 0.06, 0.125), (0.103, 0.0955, 0.0985)) - 0.0065 * smooth(slot, 0.80, 1.0) + 0.0016 * (1 - slot ** 2)
        ends = np.abs(s - 0.062) - 0.060 - 0.0035 * np.cos(np.floor(a * slats / (2 * math.pi) + 0.5) * 2.4)
        return -smin(-np.maximum(r - skin_, 0.080 - r), -ends, 0.006)

    def rings(n):
        where = n("ShaderNodeMapping", {"Vector": n("ShaderNodeTexCoord").outputs["Object"], "Rotation": (0, math.radians(37), 0), "Scale": (1.0, 1.0, 0.10)}).outputs[0]
        grain = n("ShaderNodeTexNoise", {"Vector": where, "Scale": 95.0, "Detail": 4.0, "Distortion": 0.7}).outputs[0]
        return n.ramp(grain, (0.32, srgb("#8a4a24")), (0.52, srgb("#b9713c")), (0.72, srgb("#d08f55")))
    cedar = paint("wood:cedar", "#a5622f", detail=rings, rough=0.6, grain=lambda n: (n("ShaderNodeTexNoise", {"Vector": coords(n), "Scale": 70.0, "Detail": 3.0}).outputs[0], 0.0018))
    hide = leather("wood:bracer-lace", "#4a2d1a", "#6d4427", rough=0.6, scale=20)
    pale = paint("wood:bracer-carving", "#efc78c", "#f8dcaa", scale=30, rough=0.65)
    parts = [sculpt("bracer", wood, HAND_BOX, 0.0020, cedar)]
    lows = [reduce(parts[0], 1100)]
    for s, radius in ((0.026, 0.1020), (0.100, 0.0985)):
        for shift in (-0.0052, 0.0052):
            ring, facing = arm_ring(s + shift, radius)
            parts.append(sweep("lace", ring, 0.0052, hide, sides=8, closed=True))
        ring, facing = arm_ring(s, radius + 0.0005, 16)
        lows.append(sweep("lace.low", ring, 0.0098, hide, sides=6, closed=True, flat=0.55, normals=facing))
    # A little cedar carved on the outside.
    side = np.cross(FORE, OUT)

    def place(points):
        points = np.asarray(points)
        look = OUT * 0.80 - side * 0.60
        across = np.cross(FORE, look)
        return ELBOW + FORE * 0.063 + look * 0.25 - FORE * points[:, 1:] * 0.023 - across * points[:, :1] * 0.023, -look
    parts.append(lay("tree", tree2d(), place, wood, pale, 0.0028, 0.001, 4))
    low = join("bracer.shell", lows)
    return [Piece(*fuse("cedar-bracer", parts, 9000, low), ARM, sided=True)]


def tree2d():
    """A cedar in outline: three skirts and a trunk, unit tall."""
    half = [(0.0, 1.0), (0.30, 0.52), (0.17, 0.52), (0.46, 0.02), (0.27, 0.02), (0.62, -0.58), (0.13, -0.58), (0.13, -0.95)]
    line = np.array(half + [(-x, y) for x, y in half[:0:-1]])
    dense = np.concatenate([np.linspace(a, b, 10, endpoint=False) for a, b in zip(line, np.roll(line, -1, 0))])
    for _ in range(2):
        dense = (np.roll(dense, 1, 0) + dense * 2 + np.roll(dense, -1, 0)) / 4
    return dense[::-1]


# --- on his back ---------------------------------------------------------------------------------------

def coat(extra):
    """The peel jacket's surface: everything on his back stays outside it."""
    import wardrobe
    return lambda p: wardrobe.coat_shape(p, extra)


def bands(points, width, thick, mat, middle=(0.10, 0.03, 0.62), count=60, low=14):
    """A flat strap along control points, facing away from the body; returns it and a light copy."""
    path = curve(points, count)
    normals = path - np.array(middle)
    ahead = np.gradient(path, axis=0)
    ahead /= np.linalg.norm(ahead, axis=1, keepdims=True)
    normals -= ahead * np.einsum("ij,ij->i", normals, ahead)[:, None]
    normals /= np.linalg.norm(normals, axis=1, keepdims=True)
    pick = np.linspace(0, count - 1, low).astype(int)
    return (sweep("strap", path, width, mat, sides=16, flat=thick / width, normals=normals), sweep("strap.low", path[pick], width, mat, sides=6, flat=thick / width, normals=normals[pick]), path, normals)


LOOP = [(0.150, 0.300, 0.800), (0.180, 0.185, 0.858), (0.200, 0.060, 0.872), (0.203, -0.060, 0.852), (0.196, -0.165, 0.780), (0.194, -0.192, 0.690), (0.212, -0.182, 0.600), (0.243, -0.120, 0.520), (0.256, 0.000, 0.476), (0.240, 0.130, 0.470), (0.190, 0.290, 0.490)]


def cedar_tree():
    """A tiny cedar, base at the origin: five skirts whose lobes droop at the tips."""
    tiers = ((0.052, 0.104, 0.100, 8), (0.100, 0.088, 0.092, 7), (0.146, 0.072, 0.084, 7), (0.189, 0.055, 0.074, 6), (0.229, 0.037, 0.070, 5))

    def field(p):
        r, a = np.hypot(p[..., 0], p[..., 1]), np.arctan2(p[..., 1], p[..., 0])
        out = np.full(r.shape, 1.0, dtype=np.float32)
        for i, (base, wide, tall, count) in enumerate(tiers):
            tips = 1 - np.abs(np.sin(a * count / 2 + i * 1.3)) ** 0.8
            edge = wide * (0.80 + 0.24 * tips + 0.04 * np.sin(a * 2 + i * 2))
            z = p[..., 2] - base
            t = np.clip(z / tall, -0.35, 1)
            cone_ = (r - edge * (1 - t) ** 0.92) * 0.66
            near = np.clip(r / wide, 0, 1.1)
            under = 0.020 * (1 - near) - 0.020 * tips * near ** 2 + 0.006 * (1 - tips) * near
            twigs = 0.0016 * np.abs(np.sin(a * count * 2.5 + near * 2)) * near
            out = smin(out, -smin(-cone_ - twigs, -(under - z) * 0.85, 0.004), 0.002)
        return out
    return field


def cedar_tree_backpack():
    clear = coat(0.014)
    bag = box((0, 0.385, 0.660), (0.200, 0.120, 0.195), 0.075)
    lid = lambda p: box((0, 0.392, 0.842), (0.208, 0.140, 0.056), 0.050, (-7, 0, 0))(p)
    pocket = box((0, 0.505, 0.580), (0.128, 0.052, 0.090), 0.036)
    pocket_flap = box((0, 0.513, 0.652), (0.136, 0.054, 0.030), 0.022, (-4, 0, 0))
    sides = mirror(box((0.214, 0.392, 0.578), (0.048, 0.078, 0.085), 0.034))
    side_flaps = mirror(box((0.217, 0.392, 0.650), (0.055, 0.086, 0.028), 0.020))
    puff = lambda p: 0.0050 * noise(p * 8 + 2) + 0.0018 * noise(p * 21)
    inside = lambda f: (lambda p: np.maximum(f(p) - puff(p), -clear(p)))
    main = inside(lambda p: smin(bag(p), box((0, 0.36, 0.52), (0.206, 0.10, 0.06), 0.05)(p), 0.03))
    low_parts = [main, inside(lid), inside(pocket), inside(pocket_flap), inside(sides), inside(side_flaps)]
    bounds = ((-0.31, 0.14, 0.42), (0.31, 0.60, 0.93))

    canvas = paint("cloth:pack", "#66772c", "#90a046", scale=6, rough=0.75, grain=weave(240, 0.0007))
    darker = paint("cloth:pack-dark", "#596a25", "#7f9039", scale=6, rough=0.75, grain=weave(240, 0.0007))
    webbing = paint("cloth:pack-web", "#66762c", "#849542", scale=20, rough=0.8, grain=weave(400, 0.0008))
    piping = paint("cloth:pack-piping", "#8f9c49", "#a6b25f", scale=30, rough=0.7)
    thread = paint("cloth:pack-thread", "#c9c98a", "#dcdca6", rough=0.7)
    tan = leather("cloth:pack-tan", "#8d5a2c", "#b67d42", scale=22)
    brass = paint("cloth:pack-brass", "#d79a35", "#f0c065", rough=0.3, coat=0.5)
    bark = paint("cloth:pack-bark", "#5b3a20", "#7f5631", scale=60, rough=0.85)
    parts = [sculpt("pack", low_parts[0], bounds, 0.0036, canvas), sculpt("lid", low_parts[1], bounds, 0.0036, darker), sculpt("pocket", low_parts[2], bounds, 0.0036, canvas),
             sculpt("pocket-flap", low_parts[3], bounds, 0.0036, darker), sculpt("sides", low_parts[4], bounds, 0.0036, canvas), sculpt("side-flaps", low_parts[5], bounds, 0.0036, darker)]
    everything = lambda p: np.minimum(np.minimum(np.minimum(low_parts[0](p), low_parts[1](p)), np.minimum(low_parts[2](p), low_parts[3](p))), np.minimum(low_parts[4](p), low_parts[5](p)))

    def rear(points, reach=0.75):
        """Front-view (x, z) points seen from behind."""
        points = np.asarray(points, dtype=float)
        return surface(everything, np.stack([points[:, 0], np.full(len(points), reach), points[:, 1]], 1), (0, -1, 0), 0.9)
    # Edge piping on each flap, then stitches just inside it.
    for half, bottom, corner, spot in ((0.196, 0.794, 0.02, 0), (0.126, 0.6285, 0.015, 0)):
        line = np.array([(x, bottom + corner * max(0, abs(x) / half - 0.82) ** 2 * 18) for x in np.linspace(-half, half, 80)])
        hits, normals = rear(line)
        parts.append(sweep("piping", hits + normals * 0.001, 0.0046, piping, sides=8, normals=normals))
        hits, normals = rear(line + np.array([0, 0.013]))
        parts.append(stitches("thread", everything, hits, thread, dash=0.009, gap=0.006, radius=0.0016))
    # Two leather closures with buckles.
    for x in (-0.088, 0.088):
        line = np.array([(x, z) for z in np.linspace(0.872, 0.716, 40)])
        hits, normals = rear(line)
        hits = np.stack([np.convolve(np.pad(hits[:, i], 4, "edge"), np.ones(9) / 9, "valid") for i in range(3)], 1)
        parts.append(sweep("closure", hits + normals * 0.004, 0.0155, tan, sides=12, flat=0.24, normals=normals))
        spot, face = hits[27] + normals[27] * 0.0085, normals[27]
        up = np.array([0, 0, 1.0]) - face * face[2]
        up /= np.linalg.norm(up)
        across = np.cross(up, face)
        frame = [spot + across * u * 0.0225 + up * v * 0.0175 for u, v in ((-1, -0.7), (-0.7, -1), (0.7, -1), (1, -0.7), (1, 0.7), (0.7, 1), (-0.7, 1), (-1, 0.7))]
        parts.append(sweep("buckle", frame, 0.0040, brass, sides=8, closed=True))
        parts.append(sweep("tongue", [spot - up * 0.017 + face * 0.001, spot + up * 0.018 + face * 0.002], 0.0026, brass, sides=6))
    hits, normals = rear([(0, 0.632)])
    parts.append(sculpt("snap", ellipsoid(tuple(hits[0] + normals[0] * 0.002), (0.010, 0.006, 0.010)), (tuple(hits[0] - 0.014), tuple(hits[0] + 0.014)), 0.0016, brass))
    crest = lambda points: (np.stack([-np.asarray(points)[:, 0] * 0.052, np.full(len(points), 0.75), 0.562 + np.asarray(points)[:, 1] * 0.050], 1), (0, -1, 0))
    parts.append(lay("crest", tree2d(), crest, everything, paint("cloth:pack-crest", "#dfb878", "#efcf98", scale=30, rough=0.7), 0.0030, 0.0012, 5))
    parts.append(outline("crest-edge", tree2d(), crest, everything, tan, 0.0018, 0.0026))
    # Carry loop.
    grab = curve([(-0.050, 0.375, 0.893), (-0.036, 0.378, 0.922), (0.0, 0.380, 0.930), (0.036, 0.378, 0.922), (0.050, 0.375, 0.893)], 20)
    parts.append(sweep("grab", grab, 0.0095, webbing, sides=10, flat=0.5, normals=np.broadcast_to([0, 1.0, 0], grab.shape)))
    shell = [light(sculpt("shell", everything, bounds, 0.0050, canvas), 2700), sweep("grab.low", grab[::4], 0.0095, canvas, sides=5, flat=0.5, normals=np.broadcast_to([0, 1.0, 0], grab[::4].shape))]
    for sign in (1, -1):
        high, low, path, normals = bands([(x * sign, y, z) for x, y, z in LOOP], 0.034, 0.013, canvas, (0.10 * sign, 0.03, 0.62))
        parts.append(high)
        shell.append(low)
        across = np.cross(np.gradient(path, axis=0), normals)
        across /= np.linalg.norm(across, axis=1, keepdims=True)
        for offset in (-0.026, 0.026):
            parts.append(stitches("strap-thread", clear, path[3:-3] + across[3:-3] * offset + normals[3:-3] * 0.0088, thread, dash=0.009, gap=0.006, radius=0.0016))
        clip = path[29] + normals[29] * 0.0125
        turn = np.gradient(path, axis=0)[29]
        turn /= np.linalg.norm(turn)
        parts.append(sweep("slider", [clip - across[29] * 0.030, clip + across[29] * 0.030], 0.0105, tan, sides=8, flat=0.35, normals=[normals[29]] * 2))
    # The cedar leans out past his cheek, so it shows from the front too.
    root, lean = (0.212, 0.425, 0.850), rotation(x=-3, y=22)
    trunk = sculpt("trunk", tube([(0, 0, -0.02), (0, 0, 0.12)], [0.020, 0.012]), ((-0.03, -0.03, -0.05), (0.03, 0.03, 0.15)), 0.0022, bark)
    collar = sculpt("collar", torus((0, 0, 0.022), 0.024, 0.010), ((-0.04, -0.04, 0.0), (0.04, 0.04, 0.045)), 0.002, tan)
    for part in (trunk, collar):
        move(part, at=root, rot=lean)
    parts += [trunk, collar]
    shell += [reduce(trunk, 90), reduce(collar, 90)]
    needles = lambda n: n.ramp(n("ShaderNodeTexNoise", {"Vector": coords(n), "Scale": 40.0, "Detail": 4.0}).outputs[0], (0.30, srgb("#1d5a1f")), (0.55, srgb("#37862c")), (0.78, srgb("#62ab3c")))
    foliage = paint("leaf:cedar", "#37862c", rough=0.6, detail=needles, grain=lambda n: (n("ShaderNodeTexNoise", {"Vector": coords(n), "Scale": 120.0, "Detail": 3.0}).outputs[0], 0.004))
    tree = sculpt("cedar", cedar_tree(), ((-0.12, -0.12, 0.0), (0.12, 0.12, 0.31)), 0.0024, foliage)
    move(tree, at=root, rot=lean)
    return [Piece(*fuse("pack", parts, 9000, join("pack.shell", shell))), Piece(*fuse("cedar", [tree], 1300))]


# --- surfboard -------------------------------------------------------------------------------------------

BOARD, BEAM = 0.590, 0.163


def board_half(v):
    """Half-width along the board: pointed nose at 1, rounder tail at -1."""
    v = np.asarray(v, dtype=float)
    nose = np.clip(1 - np.clip(v + 0.04, 0, 1.04) ** 2.0 / 1.04 ** 2, 0, 1) ** 0.80
    tail = np.clip(1 - np.clip(-0.04 - v, 0, 0.96) ** 2.4 / 0.96 ** 2.4, 0, 1) ** 0.62
    return BEAM * np.where(v > -0.04, nose, tail)


def board_art(width=640, height=2304):
    """Teal swells and a hibiscus on cream, drawn in the board's own plane."""
    from skimage.draw import polygon2mask
    from skimage.filters import gaussian
    if "board-art" in bpy.data.images:
        return bpy.data.images["board-art"]
    to_pixels = lambda pts: np.stack([(1 - (np.asarray(pts)[:, 1] / 831 * -1 + 890 / 831 * 1)) * 0, np.asarray(pts)[:, 0]], 1)

    def mask(points):
        """points are traced (x, y down) with the board's middle at (250, 890) and its half length 831."""
        points = np.asarray(points, dtype=float)
        u, v = (points[:, 0] - 250) / 831 * BOARD, (890 - points[:, 1]) / 831
        rows, cols = (1 - (v * 0.5 + 0.5)) * (height - 1), (u / (BEAM * 1.06) * 0.5 + 0.5) * (width - 1)
        return gaussian(polygon2mask((height, width), np.stack([rows, cols], 1)).astype(float), 1.0)

    def shape(*strokes):
        return np.concatenate([curve(s, 12 * len(s)) for s in strokes])
    crest = shape([(256, 160), (300, 235), (340, 330), (362, 410), (372, 470)], [(372, 470), (350, 428), (320, 400), (290, 386), (255, 382), (210, 390), (165, 418), (125, 460), (95, 510), (70, 588)], [(70, 588), (80, 510), (102, 420), (142, 325), (192, 235), (225, 192), (256, 160)])
    swell = shape([(98, 1245), (70, 1130), (50, 1000), (43, 880), (50, 760), (65, 660), (90, 590), (130, 530), (180, 492), (250, 479), (300, 490), (335, 525), (352, 580), (345, 640), (315, 675), (270, 690), (240, 680), (226, 655), (232, 628), (246, 612)],
                  [(246, 612), (225, 606), (190, 615), (155, 645), (133, 700), (129, 760), (140, 825), (168, 870)], [(168, 870), (140, 895), (118, 950), (108, 1020), (105, 1100), (98, 1245)])
    wave = shape([(250, 1668), (212, 1610), (172, 1520), (145, 1430), (128, 1330), (126, 1250), (140, 1180), (190, 1115), (245, 1096), (290, 1105), (322, 1140), (334, 1190), (325, 1240), (300, 1270), (270, 1279), (248, 1265), (246, 1248), (257, 1235)],
                 [(257, 1235), (238, 1225), (215, 1240), (200, 1265), (200, 1300), (220, 1335), (262, 1357), (305, 1345), (345, 1305), (370, 1240), (375, 1170), (364, 1106)], [(364, 1106), (382, 1118), (400, 1090), (416, 1056)], [(416, 1056), (411, 1150), (396, 1280), (370, 1400), (335, 1520), (295, 1610), (250, 1668)])
    teal = np.clip(mask(crest) + mask(swell) + mask(wave), 0, 1)
    flower, veins = np.zeros((height, width)), np.zeros((height, width))
    middle = np.array([309.0, 905.0])
    for turn, long, wide in ((-116, 142, 58), (-52, 146, 54), (16, 122, 54), (96, 142, 56), (166, 136, 56)):
        t = np.linspace(0, 1, 26)
        half = np.minimum(wide * np.sin(math.pi * np.clip(t, 0, 1) ** 0.95 * 0.95) ** 0.55, (t * long + 9) * 0.70 - 7).clip(0.5)
        ruffle = 2.2 * np.sin(t * 26) * t
        side = np.concatenate([np.stack([t * long, half + ruffle], 1), np.stack([[long * 0.955], [0.0]], 1), np.stack([t * long, -half - ruffle * 0.7], 1)[::-1]])
        a = math.radians(turn)
        spin_ = np.array([[math.cos(a), -math.sin(a)], [math.sin(a), math.cos(a)]])
        flower = np.maximum(flower, mask(middle + (side + np.array([9, 0])) @ spin_.T))
        for tilt, reach, thick in ((0, 0.62, 3.4), (17, 0.46, 2.6), (-17, 0.46, 2.6)):
            b = math.radians(tilt)
            ray = np.array([[4, -thick], [long * reach, -0.6], [long * reach, 0.6], [4, thick]]) @ np.array([[math.cos(b), math.sin(b)], [-math.sin(b), math.cos(b)]])
            veins = np.maximum(veins, mask(middle + ray @ spin_.T))
    v, u = np.mgrid[1:-1:height * 1j, -1.06:1.06:width * 1j]
    grain = noise(np.stack([u * 34, v * 3.0, u * 0 + 1], -1).astype(np.float32)) * 0.5 + noise(np.stack([u * 90, v * 7, u * 0 + 4], -1).astype(np.float32)) * 0.3
    blotch = noise(np.stack([u * 2.4, v * 7, u * 0 + 9], -1).astype(np.float32))
    inside = np.clip(board_half(v) / BEAM - np.abs(u), -1, 1)
    cream = np.array(srgb("#f4d8a2")) * (1 - 0.055 * np.clip(grain, -1, 1) - 0.05 * blotch)[..., None]
    rail = np.clip((0.105 - inside) / 0.02, 0, 1)[..., None]
    cream = cream * (1 - rail) + cream * np.array([0.93, 0.86, 0.72]) * rail
    line = np.exp(-((inside - 0.112) / 0.010) ** 2)[..., None] * 0.45
    cream = cream * (1 - line) + np.array(srgb("#a8743a")) * line
    ink = np.array(srgb("#149a8b")) * (1 + 0.10 * blotch - 0.05 * grain)[..., None]
    coral = np.array(srgb("#ff5a3c")) * (1 + 0.05 * blotch)[..., None]
    color = cream * (1 - teal[..., None]) + ink * teal[..., None]
    halo = np.clip(gaussian(flower, 4) * 3.0, 0, 1)[..., None]
    color = color * (1 - halo) + cream * halo
    color = color * (1 - flower[..., None]) + coral * flower[..., None]
    color = color * (1 - veins[..., None]) + np.array(srgb("#ffe6b8")) * veins[..., None]
    stringer = np.exp(-(u / 0.012) ** 2)[..., None] * 0.50
    color = color * (1 - stringer) + np.array(srgb("#5c4a2c")) * stringer
    image = bpy.data.images.new("board-art", width, height, alpha=False, float_buffer=True)
    image.colorspace_settings.name = "Non-Color"
    image.pixels.foreach_set(np.concatenate([np.clip(color, 0, 1), np.ones((height, width, 1))], -1)[::-1].astype(np.float32).ravel())
    image.update()
    image.pack()
    return image


def plank(name, rows, sides, mat):
    """The board lying in its own plane: x across, z along, y through, with a little nose rocker."""
    v = np.sin(np.linspace(-1, 1, rows) * math.pi / 2)
    a = np.linspace(0, 2 * math.pi, sides, endpoint=False)
    half = np.maximum(board_half(v), 0.0016)
    deep = 0.0225 * np.clip(half / BEAM, 0, 1) ** 0.55
    verts, uvs = [], []
    for i in range(rows):
        across = np.sign(np.cos(a)) * np.abs(np.cos(a)) ** 0.75 * half[i]
        through = np.sign(np.sin(a)) * np.abs(np.sin(a)) ** 0.85 * deep[i]
        rocker = 0.050 * max(0, v[i] - 0.1) ** 2 + 0.020 * max(0, -v[i] - 0.3) ** 2
        verts += [(x, y - rocker, v[i] * BOARD) for x, y in zip(across, through)]
        uvs += [(x / (BEAM * 1.06) * 0.5 + 0.5, v[i] * 0.5 + 0.5) for x in across]
    faces = [(i * sides + s, i * sides + (s + 1) % sides, (i + 1) * sides + (s + 1) % sides, (i + 1) * sides + s) for i in range(rows - 1) for s in range(sides)]
    faces += [tuple(range(sides))[::-1], tuple((rows - 1) * sides + s for s in range(sides))]
    obj = add(name, verts, faces, mat)
    layer = obj.data.uv_layers.new(name="art")
    for loop in obj.data.loops:
        layer.data[loop.index].uv = uvs[loop.vertex_index]
    return obj


def surfboard():
    """Slung upright at his left side, both faces painted, so it reads from ahead and from behind."""
    art = lambda n: n("ShaderNodeTexImage", {"Vector": n("ShaderNodeUVMap", uv_map="art").outputs[0]}, image=board_art()).outputs[0]
    lacquer = paint("gloss:board", "#ffffff", detail=art, rough=0.22, coat=0.7)
    fins = paint("gloss:board-fin", "#0d6f6a", "#138b83", rough=0.25, coat=0.6)
    webbing = paint("cloth:sling", "#ec5b3e", "#ff7a58", scale=20, rough=0.75, grain=weave(700, 0.0012))
    steel = paint("cloth:sling-ring", "#d9a640", "#f3c968", rough=0.3)
    parts = [plank("board", 220, 72, lacquer)]
    lows = [plank("board.low", 26, 14, lacquer)]
    for x, tilt, size in ((0.0, 0, 1.0), (0.058, 7, 0.72), (-0.058, -7, 0.72)):
        # Swept fins on the outward face, near the tail.
        for target, rows in ((parts, 14), (lows, 5)):
            t = np.linspace(0, 1, rows)
            path = np.stack([x + math.sin(math.radians(tilt)) * t * 0.05, 0.014 + t * 0.070 * size, -0.440 - 0.045 * t ** 1.6 * size + (0.040 if x else 0)], 1)
            chord = 0.040 * size * np.clip(1 - t ** 2.2, 0.02, 1) ** 0.6
            target.append(sweep("fin", path, chord, fins, sides=16 if rows > 5 else 6, flat=0.13, normals=np.broadcast_to([math.cos(math.radians(tilt)), 0, 0], path.shape)))
    spot, turn = (0.405, 0.270, 0.735), rotation(z=-16) @ rotation(y=9)
    for part in parts + lows:
        move(part, at=spot, rot=turn)
    slings, sling_lows = [], []
    for level in (0.40, -0.36):
        ring, facing = [], []
        half = float(board_half(level)) + 0.004
        for a in np.linspace(0, 2 * math.pi, 48, endpoint=False):
            c, s = math.cos(a), math.sin(a)
            ring.append((math.copysign(abs(c) ** 0.72, c) * half, math.copysign(abs(s) ** 0.85, s) * 0.0262, level * BOARD))
            facing.append((c * 0.3, s, 0))
        ring, facing = np.array(ring) @ turn.T + np.array(spot), np.array(facing) @ turn.T
        slings.append(sweep("sling", ring, 0.0085, webbing, sides=12, closed=True, flat=0.26, normals=facing))
        sling_lows.append(sweep("sling.low", ring[::3], 0.0085, webbing, sides=4, closed=True, flat=0.26, normals=facing[::3]))
    route = [(0.290, 0.262, 0.862), (0.235, 0.170, 0.866)] + LOOP[2:9] + [(0.262, 0.130, 0.500), (0.275, 0.262, 0.590)]
    high, low, path, normals = bands(route, 0.021, 0.0065, webbing)
    slings.append(high)
    sling_lows.append(low)
    across = np.cross(np.gradient(path, axis=0), normals)
    across /= np.linalg.norm(across, axis=1, keepdims=True)
    slings.append(sweep("slider", [path[30] + normals[30] * 0.007 - across[30] * 0.026, path[30] + normals[30] * 0.007 + across[30] * 0.026], 0.013, steel, sides=10, flat=0.3, normals=[normals[30]] * 2))
    return [Piece(*fuse("board", parts, 9000, join("board.shell", lows))), Piece(*fuse("sling", slings, 9000, join("sling.shell", sling_lows)))]


# --- scrolls and jets ----------------------------------------------------------------------------------------

def lettering(text, size, mat, depth=0.0014, bold=0.0012):
    """Text as a mesh in the xy plane, centred on the origin."""
    data = bpy.data.curves.new(text, "FONT")
    data.body, data.size, data.extrude, data.offset = text, size, depth, bold
    data.align_x, data.align_y = "CENTER", "CENTER"
    data.space_character = 1.08
    source = bpy.data.objects.new(text, data)
    bpy.context.collection.objects.link(source)
    bpy.context.view_layer.update()
    mesh = bpy.data.meshes.new_from_object(source.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    bpy.data.objects.remove(source)
    obj = bpy.data.objects.new(text, mesh)
    bpy.context.collection.objects.link(obj)
    mesh.materials.clear()
    mesh.materials.append(mat)
    for _ in range(3):
        modify(obj, "TRIANGULATE")
        modify(obj, "SUBSURF", subdivision_type="SIMPLE", levels=1, render_levels=1)
    return obj


def policy_scroll_tube():
    """A map tube of rolled policies slung across his back."""
    radius = 0.073
    lacquer = paint("gloss:tube", "#0b7f86", "#12979a", scale=7, rough=0.32, coat=0.5)
    brass = paint("gloss:tube-brass", "#c88a2a", "#f0bd5a", scale=12, rough=0.26, coat=0.7)
    paper = paint("gloss:tube-paper", "#ecd9ad", "#fbefd0", scale=14, rough=0.8)
    label = paint("gloss:tube-label", "#f6e7c4", "#fff6de", scale=9, rough=0.7)
    ink = paint("gloss:tube-ink", "#5a3413", "#6b4019", rough=0.7)
    ribbon_ = paint("gloss:tube-ribbon", "#e84d33", "#fb6a45", rough=0.5)
    hide = leather("rubber:tube-strap", "#6a4222", "#94602f")
    around_axis = lambda p: np.hypot(p[..., 0], p[..., 1])
    barrel = lambda p: np.maximum(np.maximum(around_axis(p) - radius, radius - 0.007 - around_axis(p)), np.abs(p[..., 2]) - 0.235)
    foot = lambda p: cylinder((0, 0, -0.232), radius + 0.006, 0.026, 0.010)(p)
    mouth = lambda p: np.hypot(around_axis(p) - radius, (p[..., 2] - 0.226) * 0.45) - 0.0085
    hoop = lambda p: np.hypot((around_axis(p) - radius) * 1.0, (np.abs(p[..., 2] + 0.004) - 0.152) * 0.6) - 0.0050
    bounds = ((-0.088, -0.088, -0.27), (0.088, 0.088, 0.34))
    parts = [sculpt("barrel", barrel, bounds, 0.0024, lacquer), sculpt("brass", lambda p: np.minimum(np.minimum(foot(p), mouth(p)), hoop(p)), bounds, 0.0024, brass)]
    rolls = ((0.026, 0.014, 0.031, 0.322, 4, 6), (-0.029, 0.021, 0.026, 0.290, -7, -4), (-0.002, -0.032, 0.028, 0.305, 2, -8))
    solids = []
    for x, y, r, top, tx, ty in rolls:
        def roll(p, x=x, y=y, r=r, top=top):
            q = np.hypot(p[..., 0] - x, p[..., 1] - y)
            a = np.arctan2(p[..., 1] - y, p[..., 0] - x)
            wound = 0.0055 * smooth(np.sin(q / 0.0052 * math.pi - a), 0.1, 0.8)
            return np.maximum(np.maximum(q - r, p[..., 2] - top + wound), 0.10 - p[..., 2]) * 0.8
        solids.append(turned(roll, (x, y, 0.20), (tx, ty, 0)))
        parts.append(sculpt("roll", solids[-1], ((-0.09, -0.09, 0.10), (0.09, 0.09, 0.34)), 0.0020, paper))
        parts.append(sculpt("ribbon", turned(torus((x, y, 0.262), r, 0.0042), (x, y, 0.20), (tx, ty, 0)), ((-0.09, -0.09, 0.22), (0.09, 0.09, 0.31)), 0.0020, ribbon_))
    # Label, lettering and seal face the camera that follows him.
    plate = lambda p: np.maximum(np.maximum(np.abs(around_axis(p) - radius) - 0.0022, np.abs(p[..., 2] + 0.004) - 0.128), np.abs(np.arctan2(p[..., 0], p[..., 1])) * radius - 0.047)
    parts.append(sculpt("label", plate, ((-0.08, 0.0, -0.14), (0.08, 0.08, 0.14)), 0.0020, label))
    text = lettering("POLICY", 0.064, ink)
    count = len(text.data.vertices)
    p = np.empty(count * 3, dtype=np.float32)
    text.data.vertices.foreach_get("co", p)
    p = p.reshape(-1, 3)
    wrap, lift = p[:, 1] / radius, radius + 0.0030 + p[:, 2]
    text.data.vertices.foreach_set("co", np.stack([-np.sin(wrap) * lift, np.cos(wrap) * lift, -p[:, 0] + 0.012], 1).astype(np.float32).ravel())
    text.data.update()
    parts.append(text)
    shape = lambda p: np.minimum(np.minimum(np.maximum(around_axis(p) - radius, np.abs(p[..., 2]) - 0.235), foot(p)), np.minimum(mouth(p), hoop(p)))
    seal = lambda points: (np.stack([np.asarray(points)[:, 0] * -0.019, np.full(len(points), 0.3), -0.103 + np.asarray(points)[:, 1] * 0.019], 1), (0, -1, 0))
    parts += slice_patch("seal", seal, lambda p: around_axis(p) - radius, lift=0.0046, count=6, puff=0.002)
    hollowed = lambda p: np.minimum(np.minimum(barrel(p), foot(p)), np.minimum(mouth(p), hoop(p)))
    low = join("tube.shell", [light(sculpt("shell", lambda p: np.minimum(hollowed(p), np.minimum(np.minimum(solids[0](p), solids[1](p)), solids[2](p))), bounds, 0.0034, lacquer), 2300)])
    spot, turn = (-0.015, 0.430, 0.690), rotation(y=46)
    for part in parts + [low]:
        move(part, at=spot, rot=turn)
    route = [(0.135, 0.365, 0.850), (0.175, 0.200, 0.868), (0.195, 0.060, 0.872), (0.185, -0.070, 0.850), (0.120, -0.190, 0.775), (0.020, -0.232, 0.680), (-0.100, -0.228, 0.590), (-0.215, -0.160, 0.505), (-0.268, -0.010, 0.462), (-0.262, 0.170, 0.486), (-0.150, 0.390, 0.565)]
    high, slim, path, normals = bands(route, 0.019, 0.0065, hide, (0, 0.03, 0.62), low=18)
    straps = [high]
    for index in (24, 34):
        across = np.cross(np.gradient(path, axis=0)[index], normals[index])
        across /= np.linalg.norm(across)
        straps.append(sweep("keeper", [path[index] + normals[index] * 0.006 - across * 0.023, path[index] + normals[index] * 0.006 + across * 0.023], 0.0085, paint("rubber:tube-buckle", "#d79a35", "#f0c065", rough=0.3), sides=8, flat=0.4, normals=[normals[index]] * 2))
    return [Piece(*fuse("tube", parts, 9000, low)), Piece(*fuse("tube-strap", straps, 9000, slim))]


def blade(name, spine, half, face, mat, across=17, cup=0.25, vein=0.0028, thick=0.0045):
    """A leaf along a spine: cupped, with side veins; face is the way its top looks."""
    spine = np.asarray(spine, dtype=float)
    count = len(spine)
    ahead = np.gradient(spine, axis=0)
    ahead /= np.linalg.norm(ahead, axis=1, keepdims=True)
    verts, faces = [], []
    lanes = np.linspace(-1, 1, across)
    for layer in (1, -1):
        for i in range(count):
            up = np.asarray(face, dtype=float) - ahead[i] * (np.asarray(face) @ ahead[i])
            up /= np.linalg.norm(up)
            side = np.cross(ahead[i], up)
            for v in lanes:
                ridge = vein * math.cos((i / count * 6.5 - abs(v) * 1.0) * 2 * math.pi) * min(1, abs(v) * 4) * (1 - abs(v)) * 2
                verts.append(spine[i] + side * v * half[i] + up * (cup * abs(v) ** 1.6 * half[i] + ridge + layer * thick * (1 - abs(v) ** 5)))
    for layer in range(2):
        base = layer * count * across
        for i in range(count - 1):
            for j in range(across - 1):
                quad = (base + i * across + j, base + (i + 1) * across + j, base + (i + 1) * across + j + 1, base + i * across + j + 1)
                faces.append(quad if layer else quad[::-1])
    for i in range(count - 1):
        for j in (0, across - 1):
            a, b, deep = i * across + j, (i + 1) * across + j, count * across
            faces.append((a, a + deep, b + deep, b) if j else (b, b + deep, a + deep, a))
    for i in (0, count - 1):
        for j in range(across - 1):
            a, b, deep = i * across + j, i * across + j + 1, count * across
            faces.append((a, a + deep, b + deep, b) if i == 0 else (b, b + deep, a + deep, a))
    obj = add(name, verts, faces, mat)
    if np.array(obj.data.polygons[(count // 2) * (across - 1)].normal) @ np.asarray(face) < 0:
        obj.data.flip_normals()
    return obj


def leaf_jetpack():
    """Two juice canisters with leaf wings. Strictly ornamental."""
    clear = coat(0.014)
    can = lambda p: mirror(cylinder((0.098, 0.420, 0.668), 0.082, 0.150, 0.045))(p)
    bandsf = lambda p: mirror(lambda q: np.hypot(np.hypot(q[..., 0] - 0.098, q[..., 1] - 0.420) - 0.081, (np.abs(q[..., 2] - 0.668) - 0.082) * 0.55) - 0.0068)(p)
    caps = lambda p: mirror(union(cylinder((0.098, 0.420, 0.812), 0.040, 0.018, 0.010), cylinder((0.098, 0.420, 0.838), 0.021, 0.016, 0.007), k=0.012))(p)
    bell = lambda q: np.maximum(np.abs(np.hypot(q[..., 0] - 0.098, q[..., 1] - 0.420) - np.interp(q[..., 2], (0.440, 0.470, 0.505, 0.525), (0.062, 0.050, 0.034, 0.040))) - 0.006, np.maximum(0.440 - q[..., 2], q[..., 2] - 0.525))
    nozzle = lambda p: mirror(bell)(p)
    plate = lambda p: np.maximum(box((0, 0.375, 0.668), (0.110, 0.075, 0.118), 0.035)(p), -clear(p))
    hub = lambda p: cylinder((0, 0.470, 0.690), 0.060, 0.034, 0.012, (90, 0, 0))(p)
    teal = material("gloss:primary", "#0fa9ab", mottled(0.92, 6), rough=0.26, coat=0.7)
    cream = paint("gloss:jet-cream", "#f8e6c0", "#fff4da", scale=7, rough=0.34, coat=0.4)
    brass = paint("gloss:jet-brass", "#c98d2e", "#f2c15e", scale=12, rough=0.25, coat=0.7)
    dark = paint("gloss:jet-dark", "#2f3a42", "#4b5962", scale=10, rough=0.4)
    bounds = ((-0.20, 0.20, 0.42), (0.20, 0.56, 0.87))
    tanks = sculpt("cans", lambda p: np.maximum(can(p), -clear(p)), bounds, 0.0030, teal)
    parts = [sculpt("plate", lambda p: np.minimum(plate(p), hub(p)), bounds, 0.0028, cream), sculpt("bands", bandsf, bounds, 0.0026, cream), sculpt("caps", caps, bounds, 0.0026, brass), sculpt("nozzles", nozzle, bounds, 0.0026, brass),
             sculpt("throat", mirror(cylinder((0.098, 0.420, 0.505), 0.030, 0.012, 0.004)), bounds, 0.0026, dark)]
    dial = lambda points: (np.stack([np.asarray(points)[:, 0] * -0.049, np.full(len(points), 0.8), 0.690 + np.asarray(points)[:, 1] * 0.049], 1), (0, -1, 0))
    parts += slice_patch("dial", dial, hub, lift=0.003, count=8, puff=0.003)
    fittings = lambda p: np.minimum(np.minimum(np.minimum(plate(p), hub(p)), np.minimum(bandsf(p), caps(p))), nozzle(p))
    shell = [light(sculpt("shell", fittings, bounds, 0.0040, cream), 1900)]
    for sign in (1, -1):
        high, low, path, normals = bands([(x * sign, y, z) for x, y, z in LOOP[:-1] + [(0.165, 0.235, 0.520)]], 0.026, 0.010, dark, (0.10 * sign, 0.03, 0.62))
        parts.append(high)
        shell.append(low)

    def green(node):
        value = node("ShaderNodeTexNoise", {"Vector": coords(node), "Scale": 9.0, "Detail": 3.0}).outputs[0]
        return node.ramp(value, (0.3, (0.62, 0.80, 0.45)), (0.7, (1.0, 1.0, 1.0)))
    leafy, rib = material("leaf:leaf", "#76a90c", green, rough=0.42, coat=0.2), material("leaf:rib", "#a9d14b", rough=0.45)
    wings = []
    for sign in (1, -1):
        for route, wide in (([(0.150, 0.440, 0.700), (0.235, 0.480, 0.790), (0.330, 0.500, 0.880), (0.440, 0.485, 0.925)], 0.076), ([(0.150, 0.440, 0.640), (0.235, 0.480, 0.655), (0.320, 0.490, 0.640), (0.400, 0.470, 0.585)], 0.054)):
            pair = []
            for rows, lanes in ((44, 21), (9, 5)):
                spine = curve([(x * sign, y, z) for x, y, z in route], rows)
                t = np.linspace(0, 1, rows)
                pair.append(blade("wing", spine, np.maximum(wide * np.sin(math.pi * t ** 0.80) ** 0.85, 0.0012), (0, 1, 0.12), leafy, lanes, vein=0.0032 if rows > 9 else 0.0))
            spine = curve([(x * sign, y, z) for x, y, z in route], 40)
            pair[0] = join("wing", [pair[0], sweep("rib", spine + np.array([0, 0.0045, 0.001]), np.linspace(0.0058, 0.0012, 40), rib, sides=8)])
            wings.append(pair)
    fire = material("glow:jet", "#ffc53a", lambda n: n.ramp(n.math("MULTIPLY", n.math("SUBTRACT", n("ShaderNodeSeparateXYZ", {0: n("ShaderNodeTexCoord").outputs["Object"]}).outputs[2], 0.345), 7.5), (0.0, (1.0, 0.30, 0.10)), (0.45, (1.0, 0.62, 0.20)), (0.9, (1, 1, 0.80))), rough=0.4, glow=0.8)
    flame = lambda p: mirror(lambda q: (np.hypot(q[..., 0] - 0.098, q[..., 1] - 0.420) - np.interp(q[..., 2], (0.345, 0.365, 0.400, 0.435, 0.470), (0.0, 0.014, 0.034, 0.040, 0.028)) * (1 + 0.12 * np.cos(np.arctan2(q[..., 1] - 0.42, q[..., 0] - 0.098) * 5))) * 0.8)(p)
    jets = sculpt("flame", lambda p: np.maximum(flame(p), np.maximum(p[..., 2] - 0.470, 0.345 - p[..., 2])), ((-0.16, 0.36, 0.335), (0.16, 0.48, 0.48)), 0.0024, fire)
    leaves = join("wings.shell", [low for _, low in wings])
    return [Piece(*fuse("cans", [tanks], 800)), Piece(*fuse("fittings", parts, 9000, join("fittings.shell", shell))), Piece(*fuse("wings", [high for high, _ in wings], 9000, leaves)), Piece(*fuse("jets", [jets], 300))]


# --- in his hand --------------------------------------------------------------------------------------------------
# Built around the grip at the origin, then set between thumb and fingers of his right mitt. In the rest
# pose the fingers point down; on the handlebar they point ahead, which swings "ahead" up. A tilt outward
# keeps the item clear of his body in the chase view.

PALM = (-0.404, -0.036, 0.430)


def aimed(ahead, outward):
    """Where +Z of a held item goes: ahead 0 follows the fingers down, 90 points straight forward."""
    aim = rotation(x=180 - ahead)
    a, axis = math.radians(-outward), aim[:, 1]
    k = np.array([[0, -axis[2], axis[1]], [axis[2], 0, -axis[0]], [-axis[1], axis[0], 0]])
    return (np.eye(3) + math.sin(a) * k + (1 - math.cos(a)) * k @ k) @ aim


def held(parts, ahead, outward):
    for part in parts:
        move(part, at=PALM, rot=aimed(ahead, outward))
    return parts


def upright(ahead, outward, lean):
    """Menu pictures undo the aim, which would foreshorten a long item."""
    def pose(obj):
        move(obj, at=[-v for v in PALM])
        return move(obj, rot=rotation(y=lean) @ aimed(ahead, outward).T)
    return pose


def red_shovel():
    """A beach scoop hung from its ring."""
    ring = lambda p: np.hypot((np.hypot(p[..., 0], p[..., 2] - 0.040) - 0.036), p[..., 1]) - 0.0125
    stick = lambda p: box((0, 0, 0.130), (0.0145, 0.0105, 0.065), 0.007)(p)
    ridge = lambda p: box((0, 0.010, 0.150), (0.0055, 0.006, 0.050), 0.004)(p)

    def scoop(p, inset=0.0):
        x, y, z = p[..., 0], -p[..., 1], p[..., 2] - 0.290
        half = np.interp(z, (-0.09, 0.10), (0.083, 0.057)) - inset
        deep = np.interp(z, (-0.09, -0.02, 0.10), (0.046, 0.040, 0.010))
        back = 0.012 + 0.10 * np.clip(z, -0.1, 0.1) ** 2 - inset
        a = np.stack([np.abs(x) - half + 0.020, np.abs(z) - 0.095 + inset + 0.020], -1)
        side = length(np.maximum(a, 0)) + np.minimum(a.max(-1), 0) - 0.020
        return np.maximum(np.maximum(side, y - back), -deep - y - (0.05 if inset else 0.0)), side
    outer = lambda p: scoop(p)[0]
    inner = lambda p: np.maximum(scoop(p, 0.0085)[0], -10)
    bowl = lambda p: -smin(-outer(p), inner(p), 0.006)
    whole = lambda p: smin(smin(bowl(p), smin(stick(p), ridge(p), 0.006), 0.016), ring(p), 0.012)
    red = paint("gloss:shovel", "#e23b2a", "#ff5a42", scale=9, rough=0.32, coat=0.45, grain=lambda n: (n("ShaderNodeTexNoise", {"Vector": coords(n), "Scale": 60.0, "Detail": 2.0}).outputs[0], 0.0008))
    obj = sculpt("shovel", whole, ((-0.095, -0.03, -0.02), (0.095, 0.06, 0.40)), 0.0022, red)
    held([obj], 42, 22)
    return [Piece(*fuse("shovel", [obj], 2600), ("handR",))]


SWORD_AIM = (96, 40)


def cardboard_sword():
    board, edge, hole = card_paint(), paint("wood:card-edge", "#e0b57d", "#eac795", scale=40, rough=0.85), paint("wood:card-hole", "#5d3c1c", "#754c25", rough=0.9)
    hilt = card_paint("wood:card-hilt", "#6b4522", "#8f6236")
    half = lambda z: np.interp(z, (0.09, 0.40, 0.505), (0.060, 0.069, 0.0))
    skew = lambda z: np.interp(z, (0.40, 0.505), (0.0, 0.018))
    thick = 0.0135

    def blade_(p):
        z = p[..., 2]
        side = (np.abs(p[..., 0] - skew(z)) - half(z)) * 0.72
        return np.maximum(np.maximum(side, np.abs(p[..., 1] + 0.0012 * noise(p * 14)) - thick), np.maximum(0.085 - z, z - 0.503))
    guard = lambda p: box((0, 0, 0.086), (0.114, 0.026, 0.0225), 0.003, (0, -3, 0))(p) - 0.0012 * noise(p * 16)
    grip = lambda p: box((0, 0, -0.005), (0.0195, 0.0145, 0.080), 0.007)(p) - 0.0010 * np.sin(p[..., 2] * 210)
    pommel = lambda p: box((0, 0, -0.088), (0.026, 0.0185, 0.012), 0.005)(p)
    bounds = ((-0.13, -0.04, -0.11), (0.13, 0.04, 0.52))
    parts = [sculpt("blade", blade_, bounds, 0.0022, board), sculpt("guard", guard, bounds, 0.0022, board), sculpt("grip", lambda p: np.minimum(grip(p), pommel(p)), bounds, 0.0022, hilt)]
    for sign in (1, -1):
        for low, high, out in ((0.112, 0.400, (sign, 0, 0)), (0.400, 0.500, (sign * 0.82, 0, 0.57))):
            heights = np.linspace(low, high, 80)
            run = np.stack([skew(heights) + sign * half(heights), heights * 0, heights], 1)
            parts += flutes("edge", run, np.array(out, dtype=float), edge, hole, radius=0.0112, pitch=0.0125)
    for z, sign in ((0.1085, 1), (0.0635, -1)):
        run = np.array([(x, 0, z + math.sin(math.radians(3)) * x) for x in np.linspace(-0.112, 0.112, 80)])
        parts += flutes("guard-edge", run, np.array([0, 0, float(sign)]), edge, hole, radius=0.021, pitch=0.0105)
    for y in (-1, 1):
        fold = np.array([(0.004, y * (thick + 0.0002), z) for z in np.linspace(0.112, 0.49, 30)])
        parts.append(sweep("fold", fold, 0.0011, paint("wood:card-fold", "#9a6a35", "#ad7b43", rough=0.9), sides=6))
    shell = sculpt("shell", lambda p: np.minimum(np.minimum(blade_(p), guard(p)), np.minimum(grip(p), pommel(p))), bounds, 0.0032, board)
    held(parts + [shell], *SWORD_AIM)
    return [Piece(*fuse("sword", parts, 1500, shell), ("handR",))]


TARGETS = {
    "foil-gloves": lambda: publish("foil-gloves", foil_gloves(), 512, (0, 8), paired(0.29)),
    "mint-wristbands": lambda: publish("mint-wristbands", mint_wristbands(), 512, (0, 18), paired(0.265)),
    "cedar-bracers": lambda: publish("cedar-bracers", cedar_bracers(), 512, (24, 12), paired(0.255)),
    "rubber-gloves": lambda: publish("rubber-gloves", rubber_gloves(), 512, (0, 8), paired(0.285)),
    "cowboy-boots": lambda: publish("cowboy-boots", cowboy_boots(), 1024, (0, 16), splay(20)),
    "flippers": lambda: publish("flippers", flippers(), 512, (0, 38), splay(18, 0.02)),
    "roller-skates": lambda: publish("roller-skates", roller_skates(), 512, (0, 14), splay(34, 0.03)),
    "sandals": lambda: publish("sandals", sandals(), 512, (0, 30), splay(8)),
    "robot-boxes": lambda: publish("robot-boxes", robot_boxes(), 512, (0, 20), splay(12, -0.01)),
    "bare-citrus": lambda: publish("bare-citrus", bare_citrus(), 512, (0, 26), splay(8)),
    "hiking-boots": lambda: publish("hiking-boots", hiking_boots(), 512, (0, 16), splay(20)),
    "pirate-boots": lambda: publish("pirate-boots", pirate_boots(), 512, (0, 14), splay(20)),
    "disco-shoes": lambda: publish("disco-shoes", disco_shoes(), 512, (0, 16), splay(24)),
    "clogs": lambda: publish("clogs", clogs(), 512, (0, 20), splay(16, 0.035)),
    "cedar-tree-backpack": lambda: publish("cedar-tree-backpack", cedar_tree_backpack(), 832, (152, 14)),
    "surfboard": lambda: publish("surfboard", surfboard(), 1024, (196, 6)),
    "policy-scroll-tube": lambda: publish("policy-scroll-tube", policy_scroll_tube(), 512, (180, 10)),
    "leaf-jetpack": lambda: publish("leaf-jetpack", leaf_jetpack(), 512, (168, 10)),
    "red-shovel": lambda: publish("red-shovel", red_shovel(), 512, (-24, 10)),
    "cardboard-sword": lambda: publish("cardboard-sword", cardboard_sword(), 512, (-24, 10), upright(*SWORD_AIM, 32)),
}
