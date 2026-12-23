"""What Deke wears on his head, face, eyes, neck and round his middle.

Pieces are (mesh, light mesh in a tuple or a triangle budget, bones). A sheet is one function sampled
twice, so the light mesh has clean rows and the fine one carries the folds into the bake.
"""
from pathlib import Path

import bmesh
from scipy.interpolate import CubicSpline
from scipy.ndimage import map_coordinates

from kit import *
import deke
from deke import settled
from propkit import lofted

# Paintings are stored square whatever they show: the unwrap in bake takes its proportions from them.
PAINT = Path(__file__).resolve().parent / "paint"
HEAD = deke.head_field()
TAU = 2 * math.pi


def smooth(x, a, b):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def bump(x, width):
    return np.exp(-(x / width) ** 2)


# --- shapes ------------------------------------------------------------------------------------

def tag(obj, values, name="tone"):
    """A number per vertex for materials to read: 1 on ridges, 0 in creases."""
    obj.data.attributes.new(name, "FLOAT", "POINT").data.foreach_set("value", np.asarray(values, dtype=np.float32).ravel())
    return obj


def lattice(name, points, mat, loop_u=False, loop_v=False, paint=None, caps=False):
    """Quads over an n by m grid of points; paint is a grid of (u, v) for the fine mesh's own map."""
    n, m = points.shape[:2]
    rows, cols = n if loop_u else n - 1, m if loop_v else m - 1
    i, j = (g.ravel() for g in np.meshgrid(np.arange(rows), np.arange(cols), indexing="ij"))
    a, b = (i + 1) % n, (j + 1) % m
    faces = np.stack([i * m + j, a * m + j, a * m + b, i * m + b], 1).tolist()
    if caps:
        faces += [list(range(m)), list(range((n - 1) * m, n * m))[::-1]]
    obj = add(name, points.reshape(-1, 3), faces, mat)
    if paint is not None:
        flat = np.asarray(paint, dtype=np.float32).reshape(-1, 2)
        index = np.empty(len(obj.data.loops), dtype=np.int32)
        obj.data.loops.foreach_get("vertex_index", index)
        uv = flat[index]
        # Quads that close the ring run past 1 instead of back to 0.
        if loop_u:
            size = len(faces) * 4 if not caps else (len(faces) - 2) * 4
            quads = uv[:size].reshape(-1, 4, 2)
            wrap = (quads[..., 0].max(1) - quads[..., 0].min(1)) > 0.5
            quads[wrap, :, 0] += (quads[wrap, :, 0] < 0.5)
            uv[:size] = quads.reshape(-1, 2)
        obj.data.uv_layers.new(name="paint").data.foreach_set("uv", uv.ravel())
    return obj


def sheet(name, shape, across, along, thick, mat, around=True, pole=False, rim=3, fine=True, inside=True, tone=None, relief=None):
    """A thin shell with rounded edges. shape(u, v) gives points for u and v in 0..1; pole means the
    v = 0 row is a single point. Positive thickness grows both ways from the shape."""
    u = np.linspace(0, 1, across, endpoint=not around)
    v = np.linspace(0, 1, along)
    u, v = np.meshgrid(u, v, indexing="ij")
    p = np.asarray(shape(u, v), dtype=float)
    du = np.roll(p, -1, 0) - np.roll(p, 1, 0) if around else np.gradient(p, axis=0)
    dv = np.gradient(p, axis=1)
    n = np.cross(du, dv)
    size = np.linalg.norm(n, axis=-1, keepdims=True)
    n = n / np.maximum(size, 1e-12)
    if pole:
        n[:, 0] = n[:, 1].mean(0) / np.linalg.norm(n[:, 1].mean(0))
    if relief is not None and fine:
        p = p + n * relief(u, v)[..., None]
    half = np.broadcast_to((thick(u, v) if callable(thick) else thick) / 2, u.shape)[..., None]
    out = lambda j, s: s * dv[:, j] / np.maximum(np.linalg.norm(dv[:, j], axis=-1, keepdims=True), 1e-12)
    turns = np.linspace(math.pi / 2, -math.pi / 2, rim + 2)[1:-1]
    rows, uvs = [p + n * half], [np.stack([u, v], -1)]
    edge = lambda j, s, order: (np.stack([p[:, j] + half[:, j] * (n[:, j] * math.sin(a) + out(j, s) * math.cos(a)) for a in order], 1), np.stack([np.stack([u[:, j], v[:, j]], -1)] * rim, 1))
    if rim and inside:
        for part, uv in (edge(-1, 1, turns),):
            rows.append(part)
            uvs.append(uv)
    if inside:
        rows.append((p - n * half)[:, ::-1])
        uvs.append(np.stack([u, v], -1)[:, ::-1])
        if rim and not pole:
            part, uv = edge(0, -1, turns[::-1])
            rows.append(part)
            uvs.append(uv)
    points, uvs = np.concatenate(rows, 1), np.concatenate(uvs, 1)
    obj = lattice(name, points, mat, around, inside and not pole, uvs if fine else None)
    if inside and not around:
        close_ends(obj, points, pole)
    if tone is not None:
        extra = tone(uvs[..., 0], uvs[..., 1])
        tag(obj, extra)
    if pole:
        modify(obj, "WELD", merge_threshold=0.00002)
    return outward(obj) if inside else obj


def outward(obj):
    """Face a closed mesh's normals out."""
    mesh = bmesh.new()
    mesh.from_mesh(obj.data)
    bmesh.ops.recalc_face_normals(mesh, faces=mesh.faces)
    mesh.to_mesh(obj.data)
    mesh.free()
    return obj


def close_ends(obj, points, pole):
    """Zip the two sides of a strip's cross-section together at both ends."""
    n, m = points.shape[:2]
    mesh = bmesh.new()
    mesh.from_mesh(obj.data)
    mesh.verts.ensure_lookup_table()
    layer = mesh.loops.layers.uv.active
    for row, flip in ((0, False), (n - 1, True)):
        ring = [mesh.verts[row * m + j] for j in range(m)]
        a, b = 0, m - 1
        while b - a > 1:
            face = [ring[a], ring[a + 1], ring[b - 1], ring[b]] if b - a > 2 else [ring[a], ring[a + 1], ring[b]]
            made = mesh.faces.new(face if not flip else face[::-1])
            made.smooth = True
            if layer:
                for loop in made.loops:
                    loop[layer].uv = loop.vert.link_loops[0][layer].uv
            a, b = a + 1, b - 1
    mesh.to_mesh(obj.data)
    mesh.free()


def cover(name, shape, high, low, thick, mat, bones, **more):
    """A sheet as a finished piece: (fine mesh, (light mesh,), bones)."""
    tone = more.pop("tone", None)
    rim = more.pop("low_rim", 1)
    fine = sheet(name, shape, *high, thick, mat, tone=tone, rim=3 if rim else 0, **more)
    light = sheet(name + ".low", shape, *low, thick, mat, fine=False, rim=rim, **more)
    return fine, (light,), bones


def clear(points, gap, field=None, steps=10):
    """Push points out until they stand gap off the head."""
    field = field or HEAD
    p = np.array(points, dtype=np.float32)
    flat, gap = p.reshape(-1, 3), np.broadcast_to(gap, p.shape[:-1]).ravel()
    for _ in range(steps):
        d = field(flat)
        near = d < gap
        if not near.any():
            break
        flat[near] += gradient(field, flat[near]) * (gap - d)[near][:, None]
    return flat.reshape(p.shape)


def ring_spline(table):
    """Points by angle in degrees from the front, given for his left side and mirrored to the right."""
    table = sorted(table)
    angles = [math.radians(a) for a, *_ in table]
    points = [p for _, *p in table]
    flip = [[-x, y, z] for x, y, z in points[-2:0:-1]]
    return CubicSpline(angles + [TAU - a for a in angles[-2:0:-1]] + [TAU], points + flip + [points[0]], bc_type="periodic")


def onto(obj):
    """Cast points at a mesh along a direction; gives hits and normals facing back."""
    from mathutils import Vector
    from mathutils.bvhtree import BVHTree
    tree = BVHTree.FromObject(obj, bpy.context.evaluated_depsgraph_get())

    def cast(origins, direction):
        origins = np.asarray(origins, dtype=float).reshape(-1, 3)
        direction = np.broadcast_to(np.asarray(direction, dtype=float), origins.shape)
        hits, normals = np.empty_like(origins), np.empty_like(origins)
        for i, (o, d) in enumerate(zip(origins, direction)):
            d = Vector(d).normalized()
            hit, normal, _, _ = tree.ray_cast(Vector(o), d)
            if hit is None:
                hit, normal, _, _ = tree.find_nearest(Vector(o) + d * 0.3)
            hits[i], normals[i] = hit, normal if normal.dot(d) < 0 else -normal
        return hits, normals
    return cast


def badge(name, outline, place, cast, thick, mat, bones, lift=0.0, rings=(6, 1), count=(0, 0), puff=0.0):
    """A closed outline laid on a mesh like a sewn patch. place(points) gives ray origins and a direction."""
    outline = np.asarray(outline, dtype=float)

    def build(path, rings, fine):
        middle = path.mean(0)
        flat = np.concatenate([[middle]] + [middle + (path - middle) * r / rings for r in range(1, rings + 1)] + [path])
        hits, normals = cast(*place(flat))
        n = len(path)
        rise = np.concatenate([[1 + puff]] + [np.full(n, 1 + puff * (1 - (r / rings) ** 2)) for r in range(1, rings + 1)] + [np.full(n, -0.6)])
        verts = hits + normals * (lift + thick * rise)[:, None]
        faces = [(0, 1 + s, 1 + (s + 1) % n) for s in range(n)]
        for r in range(rings):
            for s in range(n):
                a, b = 1 + r * n + s, 1 + r * n + (s + 1) % n
                faces.append((a, a + n, b + n, b))
        obj = add(name, verts, faces, mat, smooth=True)
        if sum(np.dot(p.normal, normals[0]) * p.area for p in obj.data.polygons) < 0:
            obj.data.flip_normals()
        if fine:
            index = np.empty(len(obj.data.loops), dtype=np.int32)
            obj.data.loops.foreach_get("vertex_index", index)
            obj.data.uv_layers.new(name="paint").data.foreach_set("uv", flat[index].astype(np.float32).ravel())
        return obj
    fine = curve(outline, count[0], closed=True) if count[0] else outline
    light = fine[::max(1, count[1])] if count[1] else outline
    return build(fine, rings[0], True), (build(light, rings[1], False),), bones


def repaint(obj, project):
    """Lay the fine mesh's own map flat: project(points) gives (u, v) in metres."""
    index = np.empty(len(obj.data.loops), dtype=np.int32)
    obj.data.loops.foreach_get("vertex_index", index)
    p = np.empty(len(obj.data.vertices) * 3, dtype=np.float32)
    obj.data.vertices.foreach_get("co", p)
    layer = obj.data.uv_layers.get("paint") or obj.data.uv_layers.new(name="paint")
    layer.data.foreach_set("uv", np.asarray(project(p.reshape(-1, 3)), dtype=np.float32)[index].ravel())
    return obj


def bend(objects, move):
    """Push every vertex of finished pieces through one function, so joints stay shut."""
    for obj in objects:
        p = np.empty(len(obj.data.vertices) * 3, dtype=np.float32)
        obj.data.vertices.foreach_get("co", p)
        obj.data.vertices.foreach_set("co", np.asarray(move(p.reshape(-1, 3)), dtype=np.float32).ravel())
        obj.data.update()


class Outline:
    """Signed distance to a closed 2D outline, looked up from a grid."""

    def __init__(self, points, count=0, step=0.0012, margin=0.05):
        path = curve(points, count, closed=True) if count else np.asarray(points, dtype=float)
        self.path = path
        self.low, self.step = path.min(0) - margin, step
        size = np.ceil((path.max(0) + margin - self.low) / step).astype(int) + 1
        x, y = np.meshgrid(*(self.low[i] + np.arange(size[i]) * step for i in (0, 1)), indexing="ij")
        best, inside = np.full(x.shape, 1e9), np.zeros(x.shape, dtype=bool)
        for a, b in zip(path, np.roll(path, -1, 0)):
            ex, ey = b - a
            px, py = x - a[0], y - a[1]
            t = np.clip((px * ex + py * ey) / max(ex * ex + ey * ey, 1e-12), 0, 1)
            best = np.minimum(best, (px - t * ex) ** 2 + (py - t * ey) ** 2)
            crosses = (a[1] > y) != (b[1] > y)
            inside ^= crosses & (px < py * ex / (ey if abs(ey) > 1e-12 else 1e-12))
        self.grid = np.where(inside, -1, 1) * np.sqrt(best)

    def __call__(self, u, w):
        at = np.stack([(np.asarray(u) - self.low[0]) / self.step, (np.asarray(w) - self.low[1]) / self.step])
        over = np.maximum(np.maximum(-at, at - np.array(self.grid.shape).reshape((2,) + (1,) * (at.ndim - 1)) + 1), 0)
        return map_coordinates(self.grid, at, order=1, mode="nearest") + np.hypot(*over) * self.step


# --- materials ---------------------------------------------------------------------------------

def attribute(n, name="tone"):
    return n("ShaderNodeAttribute", attribute_name=name).outputs["Fac"]


def painted(path, across, up):
    """A picture laid flat over the front view: across and up are (low, high) in metres."""
    def detail(n):
        image = bpy.data.images.load(str(PAINT / path), check_existing=True)
        x, _, z = n("ShaderNodeSeparateXYZ", {0: n("ShaderNodeTexCoord").outputs["Object"]}).outputs
        u = n.math("DIVIDE", n.math("SUBTRACT", x, across[0]), across[1] - across[0])
        w = n.math("DIVIDE", n.math("SUBTRACT", z, up[0]), up[1] - up[0])
        return n("ShaderNodeTexImage", {"Vector": n("ShaderNodeCombineXYZ", {0: u, 1: w}).outputs[0]}, image=image, extension="EXTEND").outputs[0]
    return detail


def multiply(n, a, b):
    return n("ShaderNodeMix", {6: a, 7: b, 0: 1.0}, data_type="RGBA", blend_type="MULTIPLY").outputs[2]


def grey(value):
    return (value, value, value)


def glass(name, tint, alpha, **more):
    """See-through: the exporter reads the alpha that finish() puts on the baked copy."""
    mat = material(name, tint, **more)
    mat.node_tree.nodes["shader"].inputs["Alpha"].default_value = alpha
    mat["alpha"] = alpha
    return mat


# --- publishing --------------------------------------------------------------------------------

def finish(name, pairs, size):
    """bake, then the parts of a finished item that bake leaves out."""
    # Pieces are baked one after another, so a wide margin would paint over a neighbour already done.
    lows = bake(name, pairs, size, margin=2, spacing=0.012)
    # Occlusion and roughness are soft; at full size their grain costs more bytes than the colour.
    bpy.data.images[name + "-orm"].scale(min(size, 512), min(size, 512))
    for mat in {m for low in lows for m in low.data.materials if m}:
        alpha = bpy.data.materials[mat.name.split("@")[0]].get("alpha")
        if alpha:
            next(node for node in mat.node_tree.nodes if node.type == "BSDF_PRINCIPLED").inputs["Alpha"].default_value = alpha
    return lows


def publish(name, pieces, size=512, view=(24, 14), finish=finish):
    # Going through deke.dress lets preview.py catch the pieces.
    kept, deke.bake = deke.bake, finish
    deke.dress(name, pieces, size, view=view)
    deke.bake = kept


def on_his_face(finish):
    """Marks on the skin say nothing alone, so their card shows the face they sit on."""
    def pictured(name, pairs, size):
        before = set(bpy.data.objects)
        sculpt("skin", HEAD, ((-0.42, -0.38, 0.77), (0.42, 0.38, 1.54)), 0.0060, deke.peel())
        deke.face_parts()
        deke.smile()
        face = [o for o in bpy.data.objects if o not in before]
        card(name, face + [high for high, _ in pairs], 0, 4)
        for part in face:
            bpy.data.objects.remove(part)
        return finish(name, pairs, size)
    return pictured


# --- mustaches ---------------------------------------------------------------------------------

def hair(n):
    """Dark between the locks, warm where they catch light."""
    tone = attribute(n)
    streak = n("ShaderNodeTexNoise", {"Vector": coords(n), "Scale": 40.0, "Detail": 2.0}).outputs[0]
    value = n.math("ADD", n.math("MULTIPLY", tone, 0.86), n.math("MULTIPLY", streak, 0.16))
    return n.ramp(value, (0.05, (0.20, 0.15, 0.13)), (0.45, (0.58, 0.52, 0.48)), (0.95, (1.0, 1.0, 1.0)))


def lock(name, center, radius, out, mat, depth, twist, around, fine, locks=6.5, strands=31, root=0.0):
    """A tapering lock of hair along center; its broad side faces out."""
    along = len(center)
    t = np.linspace(0, 1, along)
    radius = radius * np.sqrt(np.clip(1 - (1 - np.clip(t / 0.035, 0, 1)) ** 2, 0.02, 1)) * np.sqrt(np.clip(1 - (1 - np.clip((1 - t) / 0.03, 0, 1)) ** 2, 0.02, 1))
    ahead = np.gradient(center, axis=0)
    ahead /= np.linalg.norm(ahead, axis=1, keepdims=True)
    out = out - ahead * np.sum(out * ahead, 1, keepdims=True)
    out /= np.linalg.norm(out, axis=1, keepdims=True)
    side = np.cross(ahead, out)
    a, s = np.meshgrid(np.linspace(0, TAU, around, endpoint=False), t)
    tone, grow = np.ones_like(a), np.ones_like(a)
    if fine:
        turn = a + twist * s ** 0.8
        jitter = sum(w * np.sin(k * turn + p) for k, w, p in ((2, 0.16, 0.4), (3, 0.12, 2.1), (5, 0.06, 4.0)))
        wander = 0.10 * np.sin(s * 9 + 3 * turn) * (1 - s)
        tress = np.abs(np.sin((turn + jitter + wander) * locks)) ** 0.55
        strand = np.abs(np.sin((turn + 0.7 * jitter + 0.05 * np.sin(s * 23 + turn * 7)) * strands)) ** 0.7
        fade = smooth(s, 0.0, 0.06) * (1 - 0.6 * smooth(s, 0.8, 1.0))
        grow = 1 + fade * (0.13 * (tress - 0.75) + 0.055 * (strand - 0.6))
        tone = np.clip(0.10 + 0.48 * tress + 0.46 * strand * tress, 0, 1) * (1 - root * (1 - smooth(s, 0.0, 0.10)))
    r = radius[:, None] * grow
    points = center[:, None] + (np.cos(a) * r)[..., None] * side[:, None] + (np.sin(a) * r * depth)[..., None] * out[:, None]
    obj = lattice(name + ("" if fine else ".low"), points, mat, loop_v=True, caps=True)
    return outward(tag(obj, tone) if fine else obj)


def tache(name, spine, tint, twist, depth=0.72, stand=0.55, lift=0.010):
    """Two halves, each a swept lock of hair that hugs the face. spine: (x, z, radius) from the middle out."""
    mat = material("hair:tache", tint, hair, rough=0.42, coat=0.15)
    table = np.array(spine)

    def half(sign, along, around, fine):
        t = np.linspace(0, 1, along)
        path = curve(table, along)
        steps = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(path[:, :2], axis=0), axis=1))])
        path = np.stack([np.interp(t * steps[-1], steps, path[:, i]) for i in range(3)], 1)
        hits, normals = surface(HEAD, np.stack([path[:, 0], np.full(along, -0.6), path[:, 1]], 1), (0, 1, 0))
        for _ in range(3):
            normals[1:-1] = (normals[:-2] + 2 * normals[1:-1] + normals[2:]) / 4
        out = normals * vec(0.75, 1, 0.35)
        out /= np.linalg.norm(out, axis=1, keepdims=True)
        center = hits + out * (path[:, 2:3] * stand + lift * smooth(t, 0.45, 0.9)[:, None])
        flip = vec(sign, 1, 1)
        return lock(name, center * flip, path[:, 2], out * flip, mat, depth, twist * sign, around, fine, root=0.55)
    return [(half(s, 300, 220, True), (half(s, 60, 18, False),), [f"tache{side}"]) for side, s in (("L", 1), ("R", -1))]


def curly_mustache():
    spine = [(0.004, 0.992, 0.036), (0.040, 0.996, 0.049), (0.085, 0.975, 0.0545), (0.135, 0.945, 0.049), (0.185, 0.928, 0.040),
             (0.228, 0.934, 0.031), (0.256, 0.960, 0.0235), (0.258, 0.990, 0.0175), (0.239, 1.008, 0.0135), (0.220, 1.001, 0.0115), (0.214, 0.987, 0.0110)]
    return tache("curly", spine, "#6e3f20", 1.1)


def handlebar_mustache():
    # Wide enough at the middle to hide the whole smile, corners included.
    spine = [(-0.004, 0.988, 0.040), (0.034, 0.992, 0.056), (0.080, 0.975, 0.067), (0.130, 0.946, 0.060), (0.174, 0.930, 0.047),
             (0.214, 0.935, 0.035), (0.246, 0.959, 0.0245), (0.257, 0.992, 0.0175), (0.243, 1.014, 0.0125), (0.225, 1.008, 0.0100), (0.221, 0.995, 0.0090)]
    return tache("handlebar", spine, "#6b3a1e", 0.9, lift=0.014)


# --- eyewear -----------------------------------------------------------------------------------

def plate(outline, front, half, soft=0.006):
    """An outline cut from a curved sheet that wraps the face; front(p) is its y."""
    def field(p):
        d = np.stack([outline(np.abs(p[..., 0]), p[..., 2]) + soft, np.abs(p[..., 1] - front(p)) - half + soft], -1)
        return length(np.maximum(d, 0)) + np.minimum(d.max(-1), 0) - soft
    return field


def temples(path, tall, thin, mat, faces=5):
    """Arms from the hinge back along the head: flat cords, slimmer where they tuck in."""
    line = clear(curve(path, 60), 0.0015).astype(float)
    pieces = []
    for sign in (1, -1):
        side = line * vec(sign, 1, 1)
        grow = np.linspace(1, 0.86, 60) * np.sqrt(np.clip(1 - (1 - np.clip((1 - np.linspace(0, 1, 60)) / 0.08, 0, 1)) ** 2, 0.05, 1))
        make = lambda sides, name, picks: outward(sweep(name, side[picks], tall * grow[picks], mat, sides=sides, flat=thin / tall, normals=np.broadcast_to([1.0 * sign, 0.25, 0], (len(picks), 3))))
        pieces.append((make(20, "temple", np.arange(60)), (make(8, "temple.low", np.linspace(0, 59, faces + 1).round().astype(int)),), ["head"]))
    return pieces


def sunglasses():
    """Tapered wayfarers, worn close: nearly black, with a glint and an evening on the beach far down in the lenses."""
    front = lambda p: -0.363 + 0.95 * p[..., 0] ** 2 + 0.05 * (p[..., 2] - 1.115)
    rim = Outline([(0.000, 1.182), (0.035, 1.184), (0.072, 1.197), (0.120, 1.209), (0.180, 1.214), (0.240, 1.209), (0.290, 1.198), (0.312, 1.192),
                   (0.317, 1.180), (0.314, 1.158), (0.304, 1.146), (0.294, 1.128), (0.284, 1.090), (0.262, 1.050), (0.226, 1.026), (0.170, 1.018), (0.112, 1.026),
                   (0.074, 1.050), (0.054, 1.086), (0.040, 1.124), (0.022, 1.144), (0.000, 1.149),
                   (-0.022, 1.144), (-0.040, 1.124), (-0.040, 1.184)], 260)
    hole = Outline([(0.066, 1.160), (0.092, 1.179), (0.150, 1.190), (0.210, 1.188), (0.252, 1.177), (0.266, 1.157), (0.262, 1.118), (0.245, 1.072), (0.212, 1.046),
                    (0.165, 1.040), (0.118, 1.046), (0.088, 1.068), (0.070, 1.106), (0.061, 1.138)], 200)
    solid = plate(rim, front, 0.0135, 0.007)

    def frame_field(p):
        u, w = np.abs(p[..., 0]), p[..., 2]
        # From below or across the nose his eyes would show behind the rim, so it runs back to the peel there.
        wall = np.stack([np.abs(hole(u, w) - 0.0125) - 0.0055, front(p) - p[..., 1], -HEAD(p) - 0.006, u - 0.215, w - 1.150]).max(0)
        return smin(-smin(-solid(p), hole(u, w), 0.008), wall, 0.003)
    plastic = material("gloss:frame", "#130f0d", rough=0.26, coat=0.7)
    pieces = [(sculpt("frame", frame_field, ((-0.345, -0.405, 1.00), (0.345, -0.22, 1.23)), 0.0028, plastic), 3500, ["head"])]
    pieces += temples([(0.306, -0.276, 1.176), (0.330, -0.185, 1.173), (0.366, -0.065, 1.160), (0.371, 0.030, 1.134)], 0.0150, 0.0075, plastic)

    def dusk(n):
        """The painting, dimmed, under a slanted pane of sky in the same corner of each lens."""
        far = multiply(n, painted("sunset.webp", (-0.285, 0.285), (1.005, 1.215))(n), (*grey(0.12), 1))
        x, _, z = n("ShaderNodeSeparateXYZ", {0: n("ShaderNodeTexCoord").outputs["Object"]}).outputs
        across = n.math("SUBTRACT", x, n.math("MULTIPLY", n.math("SIGN", x), 0.164))
        slant = n.math("SUBTRACT", across, n.math("MULTIPLY", n.math("SUBTRACT", z, 1.115), 0.55))
        pane = n.ramp(n.math("ADD", n.math("MULTIPLY", slant, 5.0), 0.5), (0.020, grey(0.0)), (0.030, grey(1.0)), (0.19, grey(0.7)), (0.20, grey(0.0)), (0.235, grey(0.0)), (0.243, grey(0.4)), (0.275, grey(0.4)), (0.283, grey(0.0)))
        fall = n.ramp(n.math("DIVIDE", n.math("SUBTRACT", z, 1.04), 0.15), (0.40, grey(0.0)), (0.95, grey(0.80)))
        return n("ShaderNodeMix", {6: far, 7: multiply(n, pane, fall), 0: 1.0}, data_type="RGBA", blend_type="SCREEN").outputs[2]
    view = material("lens:lens", "#ffffff", dusk, rough=0.05, coat=1.0)

    def lens(p):
        inside = hole(np.abs(p[..., 0]), p[..., 2])
        return np.maximum(inside - 0.002, np.abs(p[..., 1] - front(p) - 0.001 + 0.12 * np.clip(-inside, 0, 0.055)) - 0.004)
    pieces.append((sculpt("lens", lens, ((-0.29, -0.40, 1.02), (0.29, -0.26, 1.21)), 0.0032, view), 800, ["head"]))
    brass = material("metal:rivet", "#e6d3a8", rough=0.25, metal=1.0)
    for sign in (1, -1):
        x, z = sign * 0.287, 1.177
        y = float(front(vec(x, 0, z))) - 0.0135
        pieces.append((sculpt("rivet", ellipsoid((x, y, z), (0.0080, 0.0042, 0.0055)), ((x - 0.012, y - 0.007, z - 0.012), (x + 0.012, y + 0.007, z + 0.012)), 0.0011, brass), 70, ["head"]))
    return pieces


def goldrim(name, outline, x, z, rim, front, half, frame, lens, hinge, bridge, cell=0.0030, budget=2200):
    """Novelty glasses: a flat outline repeated for both eyes, a bar between them and arms behind."""
    shape = lambda p: outline(np.abs(p[..., 0]) - x, p[..., 2] - z)

    def face(p):
        s = shape(p)
        bar = np.maximum(np.abs(p[..., 2] - bridge[0]) - bridge[1], np.abs(p[..., 0]) - x * 0.75)
        arm = np.maximum(np.abs(p[..., 2] - hinge[1]) - 0.010, np.abs(np.abs(p[..., 0]) - hinge[0]) - 0.030)
        flat = smin(smin(s - rim, bar, 0.012), arm, 0.010)
        flat = -smin(-flat, s, 0.004)
        d = np.stack([flat + 0.008, np.abs(p[..., 1] - front(p)) - half + 0.008], -1)
        return length(np.maximum(d, 0)) + np.minimum(d.max(-1), 0) - 0.008
    box = ((-0.36, -0.42, 0.95), (0.36, -0.22, 1.33))
    pane = lambda p: np.maximum(shape(p) - 0.003, np.abs(p[..., 1] - front(p) - 0.002 + 0.10 * np.clip(-shape(p), 0, 0.05)) - 0.004)
    a = front(np.array([hinge[0], 0, hinge[1]]))
    pieces = [(sculpt(name, face, box, cell, frame), budget, ["head"]), (sculpt("lens", pane, box, 0.0035, lens), 700, ["head"])]
    return pieces + temples([(hinge[0], a + 0.004, hinge[1]), (hinge[0] + 0.024, a + 0.105, hinge[1] - 0.002), (0.362, -0.075, hinge[1] - 0.014), (0.368, 0.030, hinge[1] - 0.044)], 0.0110, 0.0075, frame)


def dusky(low, high):
    """A lens that is darker at the top, with a soft pane of reflected window."""
    def detail(n):
        x, _, z = n("ShaderNodeSeparateXYZ", {0: n("ShaderNodeTexCoord").outputs["Object"]}).outputs
        fall = n.ramp(n.math("DIVIDE", n.math("SUBTRACT", z, 1.02), 0.24), (0.0, high), (1.0, low))
        slant = n.math("FRACT", n.math("MULTIPLY", n.math("ADD", n.math("ADD", x, n.math("MULTIPLY", z, -0.5)), 0.62), 3.4))
        pane = n.ramp(slant, (0.0, grey(1.0)), (0.36, grey(1.0)), (0.38, grey(1.55)), (0.52, grey(1.45)), (0.54, grey(1.0)), (0.60, grey(1.0)), (0.62, grey(1.4)), (0.66, grey(1.0)))
        return multiply(n, fall, pane)
    return detail


def star_shades():
    turns = [math.radians(90 + 36 * i) for i in range(10)]
    # Fat enough between the points to cover his eyes.
    star = Outline([(math.cos(a - 0.06) * r, math.sin(a - 0.06) * r) for a, r in zip(turns, [0.118, 0.0700] * 5)], margin=0.12)
    front = lambda p: -0.376 + 0.80 * p[..., 0] ** 2
    gold = material("gloss:gold", "#ffc52e", rough=0.22, coat=0.8)
    night = material("lens:night", "#ffffff", dusky((0.030, 0.014, 0.010), (0.085, 0.036, 0.022)), rough=0.08, coat=1.0)
    return goldrim("stars", star, 0.143, 1.116, 0.029, front, 0.014, gold, night, (0.290, 1.158), (1.164, 0.0100))


def heart_shades():
    t = np.linspace(0, TAU, 90, endpoint=False)
    heart = Outline(np.stack([16 * np.sin(t) ** 3 * 0.0060, (13 * np.cos(t) - 5 * np.cos(2 * t) - 2 * np.cos(3 * t) - np.cos(4 * t)) * 0.0058 + 0.012], 1), margin=0.12)
    front = lambda p: -0.376 + 0.80 * p[..., 0] ** 2
    pink = material("gloss:heart", "#f2385f", rough=0.22, coat=0.8)
    rose = material("lens:rose", "#ffffff", dusky((0.16, 0.012, 0.045), (0.62, 0.10, 0.17)), rough=0.08, coat=1.0)
    return goldrim("hearts", heart, 0.146, 1.112, 0.022, front, 0.014, pink, rose, (0.262, 1.172), (1.158, 0.0095))


def loop_round_head(center, across, gap, count=240):
    """Where a tilted plane through center meets the head. across is the plane's second axis; the first is front to back."""
    a = np.linspace(0, TAU, count, endpoint=False)
    across = np.asarray(across, dtype=float) / np.linalg.norm(across)
    rays_ = np.sin(a)[:, None] * across + np.cos(a)[:, None] * np.array([0, -1.0, 0])
    low, high = np.zeros(count), np.full(count, 0.9)
    for _ in range(40):
        middle = (low + high) / 2
        inside = HEAD((np.asarray(center) + rays_ * middle[:, None]).astype(np.float32)) < gap
        low, high = np.where(inside, middle, low), np.where(inside, high, middle)
    points = np.asarray(center) + rays_ * high[:, None]
    return points, gradient(HEAD, points.astype(np.float32)).astype(float)


def eyepatch():
    hide = material("cloth:patch-black", "#2b2624", canvas(0.72, 20.0), rough=0.62, bump=nap(90.0, 0.0014))
    cord = material("cloth:strap", "#2b2624", mottled(0.8, 40), rough=0.7)
    shape = np.array([(-0.092, 0.058), (-0.070, 0.078), (0.000, 0.082), (0.070, 0.070), (0.094, 0.040), (0.088, -0.018), (0.056, -0.070), (0.004, -0.090), (-0.052, -0.074), (-0.086, -0.022)])
    front, _ = deke.on_face([(0.130, 1.120)])
    nrm = np.array([0.20, -1.0, 0.02])
    nrm /= np.linalg.norm(nrm)
    right = np.array([-nrm[1], nrm[0], 0]) / math.hypot(nrm[0], nrm[1])
    up = np.cross(nrm, right)
    middle = front[0].astype(float) + nrm * 0.030

    closed = np.concatenate([shape, shape[:1]]) * 1.05
    rim = CubicSpline(np.linspace(0, TAU, len(closed)), closed, bc_type="periodic")

    def cup(u, v):
        q = rim(u * TAU) * v[..., None]
        puff = 0.020 * (1 - v ** 2) - 0.012 * v ** 2 - 0.10 * (q[..., 0]) ** 2
        return middle + q[..., :1] * right + q[..., 1:] * up + puff[..., None] * nrm
    tone = lambda u, v: 1 - 0.55 * stitches(v - 0.86, u, 0.016, 260) - 0.5 * bump(v - 0.80, 0.012)
    relief = lambda u, v: 0.0022 * bump(v - 0.93, 0.05) - 0.0012 * bump(v - 0.80, 0.015)
    patch = cover("patch", cup, (240, 50), (26, 5), 0.009, hide, ["head"], pole=True, tone=tone, relief=relief)
    points, out = loop_round_head((0.02, 0.02, 1.196), (1.0, 0, -0.44), 0.004)
    # The cord runs out to the back of the patch instead of through the eye.
    near = smooth(np.abs(points[:, 0] - 0.140), 0.125, 0.075) * (points[:, 1] < 0)
    behind = middle + np.stack([(points[:, 0] - middle[0]) * 1.0, 0 * near, points[:, 2] - middle[2]], 1) + nrm * 0.006
    behind[:, 1] = middle[1] + 0.010 + (points[:, 0] - middle[0]) * 0.20
    points = points * (1 - near[:, None]) + behind * near[:, None]
    for _ in range(4):
        points = (np.roll(points, 1, 0) + 2 * points + np.roll(points, -1, 0)) / 4
    strap = (sweep("strap", points, 0.0092, cord, sides=12, closed=True, flat=0.42, normals=out), (sweep("strap.low", points[::6], 0.0092, cord, sides=5, closed=True, flat=0.42, normals=out[::6]),), ["head"])
    return [patch, strap]


def goggles():
    """Swim goggles: soft teal cups, pale rims, watery glass, a strap round the back."""
    cup = Outline([(0.052, 1.130), (0.062, 1.168), (0.100, 1.196), (0.165, 1.204), (0.228, 1.194), (0.262, 1.162), (0.264, 1.115), (0.240, 1.066), (0.190, 1.040), (0.130, 1.044), (0.086, 1.068), (0.060, 1.098)], 220, margin=0.09)
    front = lambda p: -0.378 + 0.80 * p[..., 0] ** 2
    shape = lambda p: cup(np.abs(p[..., 0]), p[..., 2])
    teal = material("rubber:primary", "#0da5b4", mottled(0.88, 9), rough=0.42, coat=0.25)
    pale = material("gloss:rim", "#eef1f0", mottled(0.92, 20), rough=0.35, coat=0.3)
    water = glass("lens:clear", "#a9dbe2", 0.27, detail=glint, rough=0.05, coat=1.0)

    def skirt(p):
        s = shape(p)
        depth = p[..., 1] - front(p)
        flare = 0.034 + 0.22 * np.clip(depth, 0, 0.06)
        bridge = np.maximum(np.abs(p[..., 2] - 1.150) - 0.022 + 0.5 * np.abs(p[..., 0]) ** 1.5, np.abs(p[..., 0]) - 0.09)
        lug = np.maximum(np.abs(p[..., 2] - 1.128) - 0.024, np.abs(np.abs(p[..., 0]) - 0.292) - 0.030)
        flat = smin(smin(s - flare, bridge, 0.02), lug, 0.012)
        d = np.stack([flat + 0.010, np.abs(depth - 0.030) - 0.034 + 0.010], -1)
        solid = length(np.maximum(d, 0)) + np.minimum(d.max(-1), 0) - 0.010
        return np.maximum(-smin(-solid, s - 0.004, 0.006), 0.004 - HEAD(p))
    box = ((-0.36, -0.42, 0.96), (0.36, -0.18, 1.28))
    pieces = [(sculpt("cups", skirt, box, 0.0036, teal), 2600, ["head"])]

    def bezel(p):
        d = np.stack([np.abs(shape(p) - 0.010) - 0.009, np.abs(p[..., 1] - front(p) + 0.005) - 0.008], -1)
        return length(np.maximum(d + 0.005, 0)) + np.minimum(d.max(-1) + 0.005, 0) - 0.005
    pieces.append((sculpt("bezel", bezel, box, 0.0028, pale), 1500, ["head"]))
    pieces.append((sculpt("glass", lambda p: np.maximum(shape(p) - 0.004, np.abs(p[..., 1] - front(p) + 0.001 + 0.12 * np.clip(-shape(p), 0, 0.05)) - 0.003), box, 0.0036, water), 500, ["head"]))
    pieces += strap_behind(0.300, 1.128, teal, 0.0165)
    return pieces


def glint(n):
    """Two slanted panes of light on clear glass."""
    x, _, z = n("ShaderNodeSeparateXYZ", {0: n("ShaderNodeTexCoord").outputs["Object"]}).outputs
    slant = n.math("FRACT", n.math("MULTIPLY", n.math("ADD", n.math("ADD", x, n.math("MULTIPLY", z, -0.5)), 0.62), 3.4))
    return n.ramp(slant, (0.0, grey(0.72)), (0.34, grey(0.72)), (0.37, grey(1.0)), (0.54, grey(1.0)), (0.57, grey(0.72)), (0.62, grey(0.72)), (0.64, grey(1.0)), (0.70, grey(1.0)), (0.72, grey(0.72)))


def strap_behind(x, z, mat, tall, back=1.105, thin=0.0055):
    """An elastic band from hinge to hinge round the back of the head."""
    points, out = loop_round_head((0, 0.0, z), (1.0, 0, 0), thin * 0.8, 300)
    a = np.linspace(0, TAU, 300, endpoint=False)
    keep = (a > math.radians(66)) & (a < math.radians(294))
    points, out = points[keep], out[keep]
    drop = (back - z) * np.sin((a[keep] - math.radians(66)) / math.radians(228) * math.pi)
    points[:, 2] += drop
    points = clear(points, thin * 0.8).astype(float)
    side = np.sign(points[:, 0:1])
    lead = np.array([[x, -0.285, z]]), np.array([[-x, -0.285, z]])
    points = np.concatenate([lead[0], points, lead[1]])
    out = np.concatenate([out[:1], out, out[-1:]])
    out[:, 2] *= 0.3
    make = lambda picks, sides, name: outward(sweep(name, points[picks], tall, mat, sides=sides, flat=thin / tall, normals=out[picks]))
    every, few = np.arange(len(points)), np.linspace(0, len(points) - 1, 23).round().astype(int)
    return [(make(every, 16, "band"), (make(few, 6, "band.low"),), ["head"])]


def snorkel_mask():
    """One wide window, black skirt, nose pocket."""
    pane = Outline([(0.0, 1.196), (0.080, 1.206), (0.170, 1.206), (0.240, 1.188), (0.272, 1.140), (0.262, 1.082), (0.215, 1.044), (0.150, 1.034), (0.098, 1.046), (0.062, 1.078), (0.034, 1.102), (0.0, 1.108),
                    (-0.034, 1.102), (-0.062, 1.078), (-0.062, 1.150), (-0.030, 1.194)], 260, margin=0.09)
    front = lambda p: -0.392 + 0.72 * p[..., 0] ** 2
    shape = lambda p: pane(np.abs(p[..., 0]), p[..., 2])
    frame = material("gloss:primary", "#0da5b4", rough=0.3, coat=0.5)
    black = material("rubber:skirt", "#2a3036", mottled(0.85, 9), rough=0.6)
    clear_ = glass("lens:clear", "#bfe6ee", 0.22, detail=glint, rough=0.05, coat=1.0)
    box = ((-0.37, -0.45, 0.94), (0.37, -0.16, 1.28))

    def rim(p):
        flat = np.abs(shape(p) - 0.012) - 0.014
        lug = np.maximum(np.abs(p[..., 2] - 1.135) - 0.020, np.abs(np.abs(p[..., 0]) - 0.304) - 0.018)
        d = np.stack([np.minimum(flat, lug) + 0.007, np.abs(p[..., 1] - front(p)) - 0.013 + 0.007], -1)
        return length(np.maximum(d, 0)) + np.minimum(d.max(-1), 0) - 0.007

    def skirt(p):
        depth = p[..., 1] - front(p)
        s = shape(p)
        wall = np.abs(s - 0.012 - 0.30 * np.clip(depth, 0, 0.08)) - 0.009
        d = np.maximum(wall, np.abs(depth - 0.055) - 0.050)
        nose = ellipsoid((0, -0.372, 1.055), (0.052, 0.050, 0.058))(p)
        return np.maximum(smin(d, nose, 0.022), 0.003 - HEAD(p))
    pieces = [(sculpt("rim", rim, box, 0.0032, frame), 2000, ["head"]), (sculpt("skirt", skirt, box, 0.0042, black), 1900, ["head"])]
    pieces.append((sculpt("glass", lambda p: np.maximum(shape(p) - 0.004, np.abs(p[..., 1] - front(p) + 0.003) - 0.003), box, 0.0036, clear_), 420, ["head"]))
    return pieces + strap_behind(0.312, 1.135, black, 0.0165)


def monocle():
    gold = material("metal:gold", "#f3b83c", rough=0.22, metal=1.0)
    clear_ = glass("lens:clear", "#dff1f2", 0.17, detail=glint, rough=0.04, coat=1.0)
    center, nrm = deke.on_face([deke.EYE])
    nrm = nrm[0].astype(float)
    center = center[0].astype(float) + nrm * 0.030
    right = np.cross([0, 0, 1.0], nrm)
    right /= np.linalg.norm(right)
    up = np.cross(nrm, right)
    ring = lambda count, r, lift=0.0: np.array([center + (right * math.cos(a) + up * math.sin(a)) * r + nrm * lift for a in np.linspace(0, TAU, count, endpoint=False)])
    pieces = [(sweep("ring", ring(160, 0.105), 0.0105, gold, sides=16, closed=True, normals=np.tile(nrm, (160, 1))), (sweep("ring.low", ring(36, 0.105), 0.0105, gold, sides=7, closed=True, normals=np.tile(nrm, (36, 1))),), ["head"])]
    glass_ = lambda u, v: center + (np.cos(u * TAU) * v * 0.103)[..., None] * right + (np.sin(u * TAU) * v * 0.103)[..., None] * up + (0.012 * (1 - v ** 2))[..., None] * nrm
    pieces.append(cover("glass", glass_, (96, 12), (24, 3), 0.004, clear_, ["head"], pole=True))
    start = center + (right * math.cos(-0.72) + up * math.sin(-0.72)) * 0.114
    hang = curve([start, start + (0.020, 0.004, -0.030), (0.262, -0.262, 0.990), (0.296, -0.205, 0.925), (0.318, -0.110, 0.905), (0.318, -0.020, 0.930)], 330)
    beads = 0.0046 + 0.0030 * np.abs(np.sin(np.linspace(0, 34 * math.pi, 330)))
    hang = clear(hang, 0.006).astype(float)
    pieces.append((sweep("chain", hang, beads, gold, sides=8), (sweep("chain.low", hang[::11], 0.0068, gold, sides=5),), ["head"]))
    pieces.append((sculpt("loop", torus(tuple(start), 0.010, 0.0036, (90, 0, 30)), (tuple(start - 0.018), tuple(start + 0.018)), 0.0013, gold), 160, ["head"]))
    return pieces


def grain(scale=9.0):
    """Cedar: long wavering rings, warm and dark."""
    def detail(n):
        where = n("ShaderNodeVectorMath", {0: n("ShaderNodeTexCoord").outputs["Object"], 1: (1.0, 1.0, 3.4)}, operation="MULTIPLY").outputs[0]
        rings_ = n("ShaderNodeTexWave", {"Vector": where, "Scale": scale, "Distortion": 7.0, "Detail": 3.0, "Detail Scale": 1.4}, bands_direction="Z").outputs[1]
        fleck = n("ShaderNodeTexNoise", {"Vector": where, "Scale": 70.0, "Detail": 2.0}).outputs[0]
        value = n.math("ADD", n.math("MULTIPLY", rings_, 0.75), n.math("MULTIPLY", fleck, 0.25))
        return n.ramp(value, (0.15, (0.52, 0.40, 0.32)), (0.55, (0.88, 0.80, 0.72)), (0.85, (1.0, 1.0, 1.0)))
    return detail


def safety_glasses():
    """Shop glasses with cedar rims, clear side shields and brass screws."""
    hole = Outline([(0.040, 1.150), (0.056, 1.186), (0.110, 1.200), (0.200, 1.200), (0.262, 1.188), (0.274, 1.150), (0.268, 1.090), (0.240, 1.046), (0.180, 1.032), (0.110, 1.034), (0.066, 1.058), (0.044, 1.104)], 220, margin=0.09)
    front = lambda p: -0.380 + 0.82 * p[..., 0] ** 2
    shape = lambda p: hole(np.abs(p[..., 0]), p[..., 2])
    cedar = material("wood:cedar", "#c07a42", grain(), rough=0.45, coat=0.35)
    clear_ = glass("lens:clear", "#d9eef0", 0.19, detail=glint, rough=0.04, coat=1.0)
    brass = material("metal:rivet", "#f0b23a", rough=0.25, metal=1.0)

    def rim(p):
        s = shape(p)
        bar = np.maximum(np.abs(p[..., 2] - 1.168) - 0.017, np.abs(p[..., 0]) - 0.06)
        lug = np.maximum(np.abs(p[..., 2] - 1.168) - 0.021, np.abs(np.abs(p[..., 0]) - 0.300) - 0.016)
        flat = -smin(-smin(smin(s - 0.0235, bar, 0.018), lug, 0.012), s, 0.004)
        d = np.stack([flat + 0.007, np.abs(p[..., 1] - front(p)) - 0.014 + 0.007], -1)
        return length(np.maximum(d, 0)) + np.minimum(d.max(-1), 0) - 0.007
    box = ((-0.36, -0.42, 0.97), (0.36, -0.22, 1.25))
    pieces = [(sculpt("rims", rim, box, 0.0030, cedar), 2700, ["head"])]
    pieces.append((sculpt("glass", lambda p: np.maximum(shape(p) - 0.004, np.abs(p[..., 1] - front(p) + 0.002) - 0.003), box, 0.0036, clear_), 460, ["head"]))
    pieces += temples([(0.305, -0.296, 1.168), (0.328, -0.195, 1.166), (0.366, -0.070, 1.152), (0.372, 0.035, 1.122)], 0.0185, 0.0085, cedar)
    for sign in (1, -1):
        shield = lambda u, v, sign=sign: np.stack([sign * (0.300 + 0.052 * u ** 1.0 + 0.012 * np.sin(v * math.pi)), -0.300 + 0.135 * u, 1.158 - (0.104 - 0.050 * u) * v], -1)
        pieces.append(cover("shield", shield, (24, 24), (4, 4), 0.004, clear_, ["head"], around=False))
        x, z = sign * 0.300, 1.168
        y = -0.380 + 0.82 * x * x - 0.0135
        pieces.append((sculpt("screw", ellipsoid((x, y, z), (0.0085, 0.0045, 0.0085)), ((x - 0.012, y - 0.007, z - 0.012), (x + 0.012, y + 0.007, z + 0.012)), 0.0011, brass), 60, ["head"]))
    return pieces


def freckles():
    """Citrus pips across both cheeks."""
    pip = material("gloss:pip", "#8d4313", mottled(0.72, 90), rough=0.42, coat=0.35)
    spots = [(0.196, 1.018, 20, 1.0), (0.232, 1.040, -35, 0.86), (0.226, 0.994, 55, 0.92), (0.262, 1.012, 5, 1.0), (0.288, 1.042, -20, 0.78), (0.176, 0.982, -50, 0.74)]
    fine, light = [], []
    for sign in (1, -1):
        for k, (x, z, lean, size) in enumerate(spots):
            if sign < 0:
                x, z, lean = x + 0.006 * math.sin(k * 2.0), z + 0.007 * math.cos(k * 3.0), lean + 25
            hit, nrm = deke.on_face([(sign * x, z)])
            right, up, out = basis(nrm[0], math.radians(lean) * sign)
            t = np.linspace(-1, 1, 15)
            line = hit[0] + out * (0.0010 - 0.0020 * t[:, None] ** 2) + up * (t * 0.0185 * size)[:, None]
            r = 0.0100 * size * np.sqrt(np.clip(1 - np.abs(t) ** 2.2, 0.004, 1)) * (1 - 0.34 * t)
            fine.append(sweep("pip", line, r, pip, sides=14, flat=0.62, normals=np.tile(out, (15, 1))))
            light.append(sweep("pip.low", line[[0, 3, 8, 12, 14]], r[[0, 3, 8, 12, 14]], pip, sides=6, flat=0.62, normals=np.tile(out, (5, 1))))
    return [(join("pips", fine), (join("pips.low", light),), ["head"])]


def blush():
    """Rosy cheeks: soft-edged colour lying on the skin, so it blends with any peel."""
    size = 256
    y, x = np.mgrid[0:size, 0:size] / (size - 1) * 2 - 1
    d = np.hypot(x, y)
    cells = noise(np.stack([x * 7, y * 5, 0 * x], -1).astype(np.float32)) * 0.05
    alpha = np.clip(1 - smooth(d + cells, 0.10, 0.95), 0, 1) * 0.62
    image = bpy.data.images.new("blush", size, size, alpha=True)
    color = np.stack([0 * x + 1.0, 0 * x + 0.30, 0 * x + 0.27, alpha], -1)
    image.pixels.foreach_set(color.astype(np.float32).ravel())
    image.update()
    image.pack()
    mat = bpy.data.materials.new("cloth:blush")
    n = Nodes(mat)
    picture = n("ShaderNodeTexImage", {"Vector": n("ShaderNodeUVMap", uv_map="uv").outputs[0]}, image=image)
    shader = n("ShaderNodeBsdfPrincipled", {"Base Color": picture.outputs[0], "Alpha": picture.outputs[1], "Roughness": 0.55})
    n("ShaderNodeOutputMaterial", {"Surface": shader.outputs[0]})
    mat.surface_render_method = "BLENDED"
    cheeks = []
    for sign in (1, -1):
        u, v = np.meshgrid(np.linspace(-1, 1, 13), np.linspace(-1, 1, 11), indexing="ij")
        spots = np.stack([sign * 0.243 + u * 0.078, 1.004 + v * 0.052], -1)
        hits, normals = deke.on_face(spots.reshape(-1, 2), 0.0035)
        obj = lattice("cheek", hits.reshape(13, 11, 3), mat, paint=np.stack([u * 0.5 + 0.5, v * 0.5 + 0.5], -1))
        if obj.data.polygons[0].normal[1] > 0:
            obj.data.flip_normals()
        obj.data.uv_layers["paint"].name = "uv"
        light = obj.copy()
        light.data = obj.data.copy()
        bpy.context.collection.objects.link(light)
        cheeks.append((obj, (light,), ["head"]))
    return cheeks


def peel_goatee():
    """A pointed chin of combed rind with a waxed curl at the tip, to go with the mustaches."""
    rind = deke.peel()
    pieces = []
    middle = [(0, -0.296, 0.930, 0.030), (0, -0.306, 0.900, 0.046), (0, -0.312, 0.860, 0.046), (0.002, -0.318, 0.820, 0.036), (0.006, -0.330, 0.782, 0.025),
              (0.014, -0.352, 0.752, 0.0165), (0.026, -0.382, 0.744, 0.0115), (0.032, -0.398, 0.764, 0.0085), (0.026, -0.390, 0.780, 0.0070)]
    left = [(0.030, -0.288, 0.926, 0.020), (0.046, -0.292, 0.898, 0.029), (0.048, -0.294, 0.864, 0.026), (0.040, -0.300, 0.828, 0.017), (0.032, -0.312, 0.796, 0.008), (0.028, -0.320, 0.778, 0.003)]
    for name, spine, twist in (("chin", middle, 0.8), ("left", left, 0.8), ("right", [(-x, y, z, r) for x, y, z, r in left], -0.8)):
        def make(along, around, fine):
            path = even(curve(np.array(spine), 240), along, closed=False)
            return lock(name, path[:, :3], path[:, 3], np.tile([0.0, -1.0, 0.25], (along, 1)), rind, 0.78, twist, around, fine, locks=5.5, strands=22, root=0.3)
        pieces.append((make(220, 180, True), (make(26 if name == "chin" else 14, 12, False),), ["head"]))
    return pieces


# --- neck and middle ---------------------------------------------------------------------------

CHEST = union(deke.torso_field(0.018), mirror(tube([(0.10, 0, 0.735), (0.235, 0, 0.700), (0.350, 0, 0.590)], [0.117, 0.114, 0.106], k=0.03)), k=0.055)


def necklace(table, gap, count=400):
    """A closed path round the neck that lies on the shirt. Points by angle from the front."""
    a = np.linspace(0, TAU, count, endpoint=False)
    path = clear(ring_spline(table)(a), gap, CHEST).astype(float)
    return path, gradient(CHEST, path.astype(np.float32)).astype(float)


def even(path, count, closed=True):
    """The same path in equal steps."""
    p = np.concatenate([path, path[:1]]) if closed else path
    steps = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))])
    at = np.linspace(0, steps[-1], count, endpoint=not closed)
    return np.stack([np.interp(at, steps, p[:, i]) for i in range(p.shape[1])], 1)


def basis(normal, spin=0.0):
    """right, up, normal for something pinned flat on a surface."""
    normal = np.asarray(normal, dtype=float) / np.linalg.norm(normal)
    right = np.cross([0, 0, 1.0], normal)
    right = right / np.linalg.norm(right) if np.linalg.norm(right) > 0.05 else np.array([1.0, 0, 0])
    up = np.cross(normal, right)
    c, s = math.cos(spin), math.sin(spin)
    return right * c + up * s, up * c - right * s, normal


def petal_tint(n):
    """Pale rim, deeper heart, fine veins."""
    return n.ramp(attribute(n), (0.0, (0.72, 0.30, 0.26)), (0.35, (0.92, 0.70, 0.66)), (1.0, (1.0, 1.0, 1.0)))


def blossom(center, normal, size, spin, mat, heart, low=(5, 5)):
    """Five overlapping petals, cupped and twisted like a pinwheel, round a small yellow heart."""
    right, up, out = basis(normal, spin)

    def petals(across, along, fine):
        s, t = np.meshgrid(np.linspace(-1, 1, across), np.linspace(0, 1, along), indexing="ij")
        made = []
        for k in range(5):
            a = k * TAU / 5
            wide = np.where(t < 0.58, 0.09 + 0.33 * smooth(t, 0.0, 0.58), 0.42 * np.sqrt(np.clip(1 - ((t - 0.58) / 0.425) ** 2, 0, 1)))
            x, y = s * wide, 0.05 + t * 0.98
            z = 0.10 + 0.22 * np.sin(t * 2.2) - 0.10 * t ** 3 + 0.13 * s * wide + 0.10 * s ** 2 * (1 - 0.5 * t)
            if fine:
                z = z + 0.014 * np.cos(s * 9) * np.sin(t * math.pi) - 0.03 * bump(s, 0.10) * t * (1 - t) * 3
            X, Y = x * math.cos(a) - y * math.sin(a), x * math.sin(a) + y * math.cos(a)
            points = center + size * (X[..., None] * right + Y[..., None] * up + z[..., None] * out)
            obj = lattice("petal", points, mat)
            if fine:
                tag(obj, np.clip(smooth(t, 0.05, 0.62) + 0.05 * np.cos(s * 14) * (1 - t) - 0.10 * bump(s, 0.06) * (1 - t), 0, 1))
            made.append(obj)
        return join("petals" + ("" if fine else ".low"), made)
    ball = lambda count, rows, name: sheet(name, lambda u, v: center + size * ((np.cos(u * TAU) * np.sin(v * 1.9) * 0.125)[..., None] * right + (np.sin(u * TAU) * np.sin(v * 1.9) * 0.125)[..., None] * up + (0.10 + 0.17 * np.cos(v * 1.9))[..., None] * out),
                                           count, rows, 0.0, heart, pole=True, inside=False)
    return [(petals(17, 25, True), (petals(low[0], low[1], False),), ["chest"]), (ball(24, 10, "heart"), (ball(7, 3, "heart.low"),), ["chest"])]


def flower_lei():
    pink = material("cloth:pink", "#ff74ab", petal_tint, rough=0.55)
    sun = material("cloth:sun", "#ffd12e", petal_tint, rough=0.55)
    coral = material("cloth:coral", "#ff8a78", petal_tint, rough=0.55)
    heart = material("cloth:pollen", "#ffb21c", rough=0.6)
    path, normals = necklace([(0, 0, -0.245, 0.540), (30, 0.120, -0.238, 0.565), (60, 0.190, -0.205, 0.680), (88, 0.238, -0.120, 0.795), (125, 0.205, 0.080, 0.850), (180, 0, 0.180, 0.795)], 0.030)
    both_ = even(np.concatenate([path, normals], 1), 16)
    colors = [sun, coral, sun, pink, sun, pink, coral, sun, pink, sun, coral, pink, sun, pink, sun, pink]
    pieces = []
    for i, row in enumerate(both_):
        nrm = row[3:] / np.linalg.norm(row[3:])
        front = row[1] < 0.05
        # Every other bloom rides above its neighbours, so petals lap instead of cutting through.
        center = row[:3] + nrm * (0.020 if i % 2 else -0.004)
        pieces += blossom(center, nrm + np.array([0, -0.12 if row[1] < 0 else 0.1, 0.10]), 0.074 if i % 2 else 0.078, i * 0.9 + 0.3, colors[i], heart, (5, 6) if front else (4, 4))
    leafy = material("cloth:lei-leaf", "#5fa52a", petal_tint, rough=0.5)
    cord = even(path, 90)
    pieces.append((sweep("vine", cord, 0.011, leafy, sides=8, closed=True), (sweep("vine.low", cord[::5], 0.011, leafy, sides=4, closed=True),), ["chest"]))
    tag(pieces[-1][0], np.full(len(pieces[-1][0].data.vertices), 0.8))
    return pieces + shell_necklace()


def shell_necklace():
    """Cut-shell beads and one big scallop."""
    bone = material("gloss:shell", "#fff6e6", canvas(0.86, 14.0), rough=0.35, coat=0.35)
    bead = material("gloss:bead", "#f7e6bd", mottled(0.80, 60), rough=0.4, coat=0.3)
    path, normals = necklace([(0, 0, -0.215, 0.742), (30, 0.090, -0.205, 0.770), (65, 0.148, -0.150, 0.822), (110, 0.160, 0.060, 0.850), (180, 0, 0.158, 0.840)], 0.013)
    row = even(np.concatenate([path, normals], 1), 46)
    ahead = np.roll(row[:, :3], -1, 0) - np.roll(row[:, :3], 1, 0)
    fine, light = [], []
    for i in range(46):
        if i in (0,):
            continue
        t = ahead[i] / np.linalg.norm(ahead[i])
        r = 0.0128 if i % 2 else 0.0112
        half = 0.0098 if i % 2 else 0.0068
        ends = lambda inset: np.array([row[i, :3] + t * k * half for k in ((-1, -0.75, 0.75, 1) if inset else (-1, 1))])
        fine.append(sweep("bead", ends(True), np.array([0.72, 1, 1, 0.72]) * r, bead, sides=14))
        if row[i, 1] < 0.12:
            light.append(sweep("bead.low", ends(False), r * 0.97, bead, sides=5))
    pieces = [(join("beads", fine), (join("beads.low", light),), ["chest"])]
    middle, nrm = row[0, :3] + np.array([0, -0.010, -0.050]), row[0, 3:]
    right, up, out = basis(nrm + np.array([0, 0, 0.10]))

    def scallop(u, v):
        a = (u - 0.5) * math.radians(212)
        ribs = np.abs(np.cos((u - 0.5) * math.pi * 7))
        reach = 0.078 * (1 - 0.10 * (1 - ribs) * v ** 3) * (0.90 + 0.10 * np.cos(a))
        r = v * reach
        x, y = np.sin(a) * r * 1.02, 0.040 - np.cos(a) * r * 1.12
        z = 0.030 * np.sin(np.clip(v, 0, 1) * math.pi * 0.86) ** 0.8 * (0.55 + 0.45 * np.cos(a * 0.8)) + 0.0062 * ribs * v
        return middle + x[..., None] * right + y[..., None] * up + z[..., None] * out
    tone = lambda u, v: 0.45 + 0.55 * np.abs(np.cos((u - 0.5) * math.pi * 7)) ** 0.6
    pieces.append(cover("scallop", scallop, (200, 50), (29, 6), 0.007, bone, ["chest"], around=False, tone=tone))
    hinge = union(box(tuple(middle + up * 0.043 + out * 0.007), (0.026, 0.009, 0.011), 0.005), torus(tuple(middle + up * 0.056 + out * 0.004), 0.008, 0.0034, (90, 0, 0)), k=0.006)
    c = middle + up * 0.045
    top = sculpt("hinge", hinge, (tuple(c - 0.045), tuple(c + 0.045)), 0.0018, bone)
    pieces.append((tag(top, np.ones(len(top.data.vertices))), 200, ["chest"]))
    return pieces


def ribbon(name, path, normals, wide, thick, mat, low, bones, closed=False, tone=None):
    """A flat strap along a path; normals point away from the body."""
    path, normals = np.asarray(path), np.asarray(normals)
    n = len(path)
    pick = lambda table, u: np.stack([np.interp(u * (n if closed else n - 1), np.arange(n + 1), np.append(table[:, i], table[0, i])) for i in range(3)], -1)
    ahead = np.roll(path, -1, 0) - np.roll(path, 1, 0)
    if not closed:
        ahead[0], ahead[-1] = path[1] - path[0], path[-1] - path[-2]
    side = np.cross(ahead, normals)
    side /= np.linalg.norm(side, axis=1, keepdims=True)
    shape = lambda u, v: pick(path, u) + pick(side, u) * ((v - 0.5) * wide)[..., None]
    return cover(name, shape, (min(400, n), 12), low, thick, mat, bones, around=closed, tone=tone)


def lanyard():
    """The weekend's only credential."""
    strap = material("cloth:strap", "#ffcf24", canvas(0.88), rough=0.7, bump=weave(600, 0.0004))
    clip = material("gloss:clip", "#ffc414", rough=0.3, coat=0.5)
    steel = material("metal:ring", "#c9cdd0", rough=0.3, metal=1.0)
    tip = np.array([0, -0.250, 0.728])
    half = curve([tip, (0.045, -0.236, 0.772), (0.098, -0.196, 0.822), (0.146, -0.110, 0.862), (0.160, 0.010, 0.872), (0.110, 0.130, 0.862), (0.0, 0.170, 0.850)], 120)
    pieces = []
    whole = np.concatenate([half, (half * vec(-1, 1, 1))[::-1][1:]])
    whole = clear(whole, 0.007, CHEST).astype(float)
    out = gradient(CHEST, whole.astype(np.float32)).astype(float)
    out = (out + np.array([0, -0.6, 0]) * (whole[:, 1:2] < 0)) 
    out /= np.linalg.norm(out, axis=1, keepdims=True)
    lines = lambda u, v: 1 - 0.45 * (bump(v - 0.14, 0.05) + bump(v - 0.86, 0.05))
    pieces.append(ribbon("ribbon", whole, out, 0.029, 0.0045, strap, (41, 2), ["chest"], tone=lines))
    y = tip[1] - 0.006
    buckle = union(box((0, y, 0.716), (0.0165, 0.008, 0.017), 0.004), box((0, y - 0.002, 0.690), (0.0125, 0.0075, 0.015), 0.003), k=0.004)
    pieces.append((sculpt("clip", buckle, ((-0.022, y - 0.014, 0.670), (0.022, y + 0.012, 0.738)), 0.0014, clip), 180, ["chest"]))
    face, back = y - 0.004, y + 0.006
    pieces.append((sculpt("ring", torus((0, y - 0.001, 0.672), 0.010, 0.0028, (90, 0, 0)), ((-0.016, y - 0.007, 0.656), (0.016, y + 0.005, 0.688)), 0.0011, steel), 140, ["chest"]))
    white = material("gloss:badge", "#ffffff", painted("badge.webp", (-0.092, 0.092), (0.537, 0.661)), rough=0.22, coat=0.7)
    plate_ = box((0, y - 0.001, 0.599), (0.092, 0.0050, 0.062), 0.0045)
    corner = lambda p: np.maximum(plate_(p), np.hypot(np.maximum(np.abs(p[..., 0]) - 0.078, 0), np.maximum(np.abs(p[..., 2] - 0.599) - 0.048, 0)) - 0.014)
    slot = box((0, y, 0.6525), (0.0165, 0.02, 0.0035), 0.003)
    pieces.append((sculpt("badge", cut(corner, slot, k=0.002), ((-0.10, y - 0.012, 0.530), (0.10, y + 0.010, 0.668)), 0.0021, white), 560, ["chest"]))
    return pieces


def red_bandana():
    """A paisley square folded to a point, rolled round the neck, knotted behind."""
    def print_(n):
        image = bpy.data.images.load(str(PAINT / "paisley.webp"), check_existing=True)
        return multiply(n, n("ShaderNodeTexImage", {"Vector": n("ShaderNodeUVMap", uv_map="paint").outputs[0]}, image=image, extension="EXTEND").outputs[0], n.ramp(attribute(n), (0.0, grey(0.45)), (1.0, grey(1.0))))
    cloth_ = material("cloth:paisley", "#ffffff", print_, rough=0.75, bump=weave(500, 0.0005))
    lower = CubicSpline(np.radians([-150, -112, -80, -48, -20, 0, 20, 48, 80, 112, 150]), [(-0.10, 0.180, 0.848), (-0.205, 0.105, 0.840), (-0.246, -0.050, 0.820), (-0.186, -0.190, 0.760), (-0.076, -0.250, 0.660), (0, -0.262, 0.598),
                                                                          (0.076, -0.250, 0.660), (0.186, -0.190, 0.760), (0.246, -0.050, 0.820), (0.205, 0.105, 0.840), (0.10, 0.180, 0.848)])
    limit = math.radians(150)

    def bib(u, v):
        a = (u * 2 - 1) * limit
        top = np.stack([0.178 * np.sin(a), 0.004 - 0.176 * np.cos(a), 0.858 - 0.016 * np.cos(a)], -1)
        low = lower(a)
        w = v[..., None]
        p = top * (1 - w) + low * w
        out = np.stack([np.sin(a), -np.cos(a), 0 * a + 0.4], -1)
        p = p + out * (0.022 * np.sin(np.pi * v ** 0.7))[..., None]
        return clear(p, 0.016, CHEST)
    folds = lambda u, v: np.sin((u - 0.5) * 34 / (0.55 + v) + 1.2 * np.sin(v * 5)) * np.exp(-v * 1.5)
    relief = lambda u, v: 0.0058 * folds(u, v) - 0.0015 * bump(v - 0.955, 0.012)
    tone = lambda u, v: np.clip(0.80 + 0.24 * folds(u, v), 0, 1) - 0.25 * bump(v - 0.955, 0.010)
    bib_ = cover("bib", bib, (320, 110), (36, 8), 0.009, cloth_, ["chest"], around=False, tone=tone, relief=relief)
    # The point of the bib is one corner of the printed square.
    def flat(p):
        x, down = p[:, 0] / 0.52, (0.862 - p[:, 2]) / 0.275
        down = np.clip(down, 0, 1.05)
        return np.stack([0.965 - ((1 - down) - x * 1.0) * 0.52, 0.035 + ((1 - down) + x * 1.0) * 0.52], 1)
    repaint(bib_[0], flat)
    a = np.linspace(0, TAU, 260, endpoint=False)
    roll = np.stack([0.186 * np.sin(a), 0.004 - 0.186 * np.cos(a), 0.852 - 0.018 * np.cos(a)], -1)
    roll = clear(roll, 0.012, CHEST).astype(float)
    red = material("cloth:roll", "#c62330", canvas(0.80, 16.0), rough=0.75, bump=weave(500, 0.0005))
    twist = lambda u, v: 1 + 0.13 * np.sin(3 * v * TAU + u * TAU * 6)

    def rope(across, along, fine):
        u, v = np.meshgrid(np.linspace(0, 1, across, endpoint=False), np.linspace(0, 1, along, endpoint=False), indexing="ij")
        at = u * 260
        center = np.stack([np.interp(at, np.arange(261), np.append(roll[:, i], roll[0, i])) for i in range(3)], -1)
        out = np.stack([np.sin(u * TAU), -np.cos(u * TAU), 0 * u], -1)
        r = 0.0265 * (twist(u, v) if fine else 1)
        obj = lattice("roll" + ("" if fine else ".low"), center + (np.cos(v * TAU) * r)[..., None] * out + (np.sin(v * TAU) * r * 0.9)[..., None] * np.array([0, 0, 1.0]), red, True, True)
        return outward(tag(obj, 0.45 + 0.55 * smooth(twist(u, v), 0.90, 1.08)) if fine else obj)
    pieces = [bib_, (rope(300, 48, True), (rope(26, 7, False),), ["chest"])]
    knot = roll[130] + np.array([0, 0.020, -0.004])
    lump = lambda p: ellipsoid(tuple(knot), (0.036, 0.028, 0.030))(p) + 0.003 * np.abs(np.sin(np.arctan2(p[..., 2] - knot[2], p[..., 0] - knot[0]) * 3)) ** 0.6
    ball = sculpt("knot", lump, (tuple(knot - 0.05), tuple(knot + 0.05)), 0.0024, red)
    pieces.append((tag(ball, np.full(len(ball.data.vertices), 0.9)), 200, ["chest"]))
    for sign in (1, -1):
        def tail(u, v, sign=sign):
            s = v * 2 - 1
            w = 0.034 * np.sin(np.pi * np.clip(0.10 + u * 0.88, 0, 1)) ** 0.7
            return knot + np.stack([sign * (0.012 + 0.085 * u) + s * w * 0.75, 0.010 + 0.030 * np.sin(u * 2.4) + 0.006 * np.cos(s * 4), -0.012 - 0.110 * u + sign * s * w * 0.65], -1)
        pieces.append(cover("tail", tail, (60, 24), (6, 3), 0.007, red, ["chest"], around=False, tone=lambda u, v: 1 - 0.5 * bump(v - 0.5, 0.06)))
    return pieces


def bow_tie():
    """Big, soft and slightly crooked."""
    def dots(n):
        where = n("ShaderNodeMapping", {"Vector": n("ShaderNodeTexCoord").outputs["Object"], "Scale": (1.0, 0.0, 1.0)}).outputs[0]
        spot = n("ShaderNodeTexVoronoi", {"Vector": where, "Scale": 30.0, "Randomness": 0.0}, feature="F1").outputs["Distance"]
        shade = n.ramp(attribute(n), (0.0, grey(0.40)), (1.0, grey(1.0)))
        tint = n.ramp(spot, (0.0, (1.0, 0.95, 0.86)), (0.27, (1.0, 0.95, 0.86)), (0.31, srgb("#e8474f")))
        return multiply(n, tint, shade)
    silk = material("cloth:bow", "#ffffff", dots, rough=0.5, bump=weave(700, 0.0003))
    middle = np.array([0, -0.236, 0.738])
    turn = rotation(y=-5).astype(float)
    place = lambda p: middle + p @ turn.T

    def wing(sign):
        def shape(u, v):
            a = v * TAU
            wide = 0.026 + 0.056 * smooth(u, 0.0, 0.85) - 0.012 * smooth(u, 0.90, 1.0)
            deep = 0.018 + 0.024 * np.sin(np.clip(u, 0, 1) * math.pi * 0.86) ** 0.8 - 0.010 * smooth(u, 0.9, 1.0)
            x = sign * (0.012 + 0.140 * u + 0.012 * np.cos(a * 2) * u)
            return place(np.stack([x, -0.012 - np.cos(a) * deep + 0.055 * u ** 2, np.sin(a) * wide], -1))
        pleat = lambda u, v: np.sin(v * TAU * 9 + 0.6) * np.exp(-u * 3.4)

        def build(n, m, fine):
            u, v = np.meshgrid(np.linspace(0, 1, n), np.linspace(0, 1, m, endpoint=False), indexing="ij")
            p = shape(u, v)
            if fine:
                p = p + (0.0055 * pleat(u, v))[..., None] * np.array([0, -1.0, 0]) * np.sign(np.cos(v * TAU))[..., None]
            obj = lattice("wing" + ("" if fine else ".low"), p, silk, loop_v=True, caps=True)
            return outward(tag(obj, 0.55 + 0.45 * (1 - np.exp(-u * 3.4) * (0.5 - 0.5 * pleat(u, v)))) if fine else obj)
        return build(90, 120, True), (build(9, 14, False),), ["chest"]
    knot = lambda p: box((0, 0, 0), (0.026, 0.026, 0.034), 0.016)(p) + 0.0022 * np.sin(p[..., 0] * 330)
    ball = sculpt("knot", lambda p: knot((p - middle.astype(np.float32)) @ turn.astype(np.float32) + vec(0, 0.014, 0)), (tuple(middle - (0.05, 0.06, 0.05)), tuple(middle + 0.05)), 0.0022, silk)
    collar, normals = necklace([(0, 0, -0.215, 0.765), (45, 0.125, -0.170, 0.798), (90, 0.180, -0.010, 0.822), (180, 0, 0.180, 0.800)], 0.008)
    band = ribbon("collar", collar, normals, 0.026, 0.006, silk, (28, 2), ["chest"], closed=True)
    tag(band[0], np.full(len(band[0].data.vertices), 0.9))
    return [wing(1), wing(-1), (tag(ball, np.full(len(ball.data.vertices), 0.95)), 260, ["chest"]), band]


# --- hats --------------------------------------------------------------------------------------

def felt(n):
    where = coords(n)
    broad = n("ShaderNodeTexNoise", {"Vector": where, "Scale": 7.0, "Detail": 3.0}).outputs[0]
    fibre = n("ShaderNodeTexNoise", {"Vector": where, "Scale": 130.0, "Detail": 2.0}).outputs[0]
    value = n.math("ADD", n.math("MULTIPLY", broad, 0.55), n.math("MULTIPLY", fibre, 0.45))
    worn = n.ramp(value, (0.36, (0.74, 0.66, 0.56)), (0.62, (1.0, 1.0, 1.0)))
    return multiply(n, worn, n.ramp(attribute(n), (0.0, (0.42, 0.34, 0.26)), (1.0, (1.0, 1.0, 1.0))))


def nap(scale=150.0, depth=0.0012):
    def build(n):
        return n("ShaderNodeTexNoise", {"Vector": coords(n), "Scale": scale, "Detail": 2.0}).outputs[0], depth
    return build


def braid(name, path, mat, sides, turns, reach=0.012, deep=0.006, thick=0.0098, bones=("head",)):
    """Three strands plaited along a closed path."""
    path = np.asarray(path)
    count = len(path)
    ahead = np.roll(path, -1, 0) - np.roll(path, 1, 0)
    ahead /= np.linalg.norm(ahead, axis=1, keepdims=True)
    side = np.asarray(sides)
    side = side - ahead * np.sum(side * ahead, 1, keepdims=True)
    side /= np.linalg.norm(side, axis=1, keepdims=True)
    up = np.cross(side, ahead)
    up *= np.sign(up[:, 2:3])
    strands = []
    for k in range(3):
        a = np.arange(count) / count * TAU * turns + k * TAU / 3
        line = path + up * (reach * np.sin(a))[:, None] + side * (deep * np.sin(2 * a))[:, None]
        strands.append(sweep(name, line, thick, mat, sides=10, closed=True, flat=0.62, normals=side))
    return join(name, strands)


def cowboy_hat():
    """Pushed back so his face shows: the front dips, the sides curl up, the back hangs low."""
    edge = ring_spline([(0, 0, -0.455, 1.316), (22, 0.172, -0.428, 1.338), (40, 0.262, -0.350, 1.386), (62, 0.372, -0.200, 1.418), (84, 0.460, -0.020, 1.352),
                        (104, 0.484, 0.130, 1.248), (128, 0.440, 0.290, 1.130), (152, 0.310, 0.410, 1.070), (180, 0, 0.465, 1.050)])
    band = lambda a: np.stack([0.226 * np.sin(a), 0.010 - 0.232 * np.cos(a), 1.338 + 0.020 * np.cos(a)], -1)
    height, split = 0.222, 9 / 20

    def crown(a, w):
        """w runs 0 at the band to 1 at the middle of the top."""
        side, top = np.clip(w / 0.55, 0, 1), np.clip((w - 0.55) / 0.45, 0, 1)
        r = np.where(w < 0.55, 1 - 0.15 * side ** 1.2, 0.85 * np.cos(top * math.pi / 2) ** 0.62)
        t = np.where(w < 0.55, side * 0.70, 0.70 + 0.30 * np.sin(top * math.pi / 2) ** 0.8)
        base = band(a)
        x, y = base[..., 0] * r, 0.010 + (base[..., 1] - 0.010) * r
        z = base[..., 2] * (1 - t) + 1.322 * t + height * t
        forward = np.cos(a)
        x = x * (1 - 0.20 * t ** 2 * smooth(forward, -0.4, 0.9))
        crease = bump(x, 0.075) * smooth(t, 0.72, 1.0)
        z = z + 0.016 * smooth(t, 0.55, 1.0) * (1 - crease) - 0.012 * crease
        dent = bump(np.abs(a if a.ndim == 0 else np.angle(np.exp(1j * a))) - math.radians(43), 0.34) * bump(t - 0.78, 0.22)
        x, y = x - np.sin(a) * 0.046 * dent, y + np.cos(a) * 0.046 * dent
        return np.stack([x, y, z], -1)

    def shape(u, v):
        a = u * TAU
        up = crown(a, np.clip(1 - v / split, 0, 1))
        s = np.clip((v - split) / (1 - split), 0, 1)[..., None]
        start, stop = band(a), edge(a)
        low = np.minimum(start[..., 2], stop[..., 2])
        middle = np.concatenate([start[..., :2] + (stop[..., :2] - start[..., :2]) * 0.62, (np.where(stop[..., 2] > start[..., 2], low - 0.02, start[..., 2] - 0.03 - 0.02 * smooth(-np.cos(a), 0, 1)))[..., None]], -1)
        brim = start * (1 - s) ** 2 + middle * 2 * s * (1 - s) + stop * s ** 2
        p = np.where((v < split)[..., None], up, brim)
        return clear(p, 0.014)

    def tone(u, v):
        s = (v - split) / (1 - split)
        return 1 - 0.55 * bump(s - 0.925, 0.012) - 0.35 * bump(s, 0.05)
    mat = material("cloth:felt", "#e6c08a", felt, rough=0.85, bump=nap())
    hat = cover("felt", shape, (260, 190), (58, 21), 0.015, mat, ["head"], pole=True, tone=tone)
    a = np.linspace(0, TAU, 520, endpoint=False)
    around = crown(a, np.full_like(a, 0.10)) + np.stack([np.sin(a), -np.cos(a), 0 * a], -1) * 0.011
    outs = np.stack([np.sin(a), -np.cos(a), 0 * a], -1)
    leather = material("cloth:braid", "#8a4d26", hair_like, rough=0.5)
    plait = braid("braid", around, leather, outs, 10, 0.0135, 0.007, 0.0118)
    light = sweep("braid.low", around[::10], 0.0245, leather, sides=7, closed=True, flat=0.62, normals=outs[::10])
    return [hat, (plait, (light,), ["head"])]


def hair_like(n):
    """Leather and rope: worn light on top, dark in the cracks."""
    where = coords(n)
    value = n("ShaderNodeTexNoise", {"Vector": where, "Scale": 60.0, "Detail": 3.0}).outputs[0]
    return n.ramp(value, (0.3, (0.62, 0.55, 0.50)), (0.7, (1.0, 1.0, 1.0)))


def canvas(low=0.80, scale=9.0):
    """Woven cloth that darkens where the tone attribute says a seam runs."""
    def detail(n):
        where = coords(n)
        broad = n("ShaderNodeTexNoise", {"Vector": where, "Scale": scale, "Detail": 4.0}).outputs[0]
        fibre = n("ShaderNodeTexNoise", {"Vector": where, "Scale": 160.0, "Detail": 1.0}).outputs[0]
        value = n.math("ADD", n.math("MULTIPLY", broad, 0.6), n.math("MULTIPLY", fibre, 0.4))
        return multiply(n, n.ramp(value, (0.36, grey(low)), (0.62, grey(1.0))), n.ramp(attribute(n), (0.0, grey(0.35)), (1.0, grey(1.0))))
    return detail


def stitches(across, along, width=0.10, rate=60):
    """Dashes on a line where across is 0; along counts stitches."""
    return bump(across, width) * smooth(np.sin(along * rate), -0.2, 0.3)


def dome(ring, top, square=0.80, lean=(0.0, 0.0), gap=0.014):
    """Points from the middle of the top (v = 0) down to a ring round the head (v = 1)."""
    def shape(u, v):
        a = u * TAU
        base = ring(a)
        s = np.sin(v * math.pi / 2) ** square
        c = np.cos(v * math.pi / 2) ** square
        middle = np.array([lean[0], lean[1], top])
        p = np.stack([middle[0] + (base[..., 0] - middle[0]) * s, middle[1] + (base[..., 1] - middle[1]) * s, base[..., 2] + (top - base[..., 2]) * c], -1)
        return clear(p, gap)
    return shape


def ranger_cap():
    """Olive cap with a pine patch, bill turned a little to his right."""
    ring = ring_spline([(0, 0, -0.236, 1.366), (30, 0.140, -0.208, 1.348), (62, 0.282, -0.105, 1.268), (90, 0.352, 0.02, 1.196), (135, 0.255, 0.250, 1.130), (180, 0, 0.350, 1.105)])
    turn = math.radians(-17)
    around = lambda a: ring(np.mod(a, TAU))
    cotton = material("cloth:cap", "#66743f", canvas(0.78), rough=0.8, bump=weave(520, 0.0005))
    shape = dome(around, 1.548, 0.82, (0.0, 0.012))
    seam = lambda u: np.abs((u * 6 - turn / TAU * 6 + 0.5) % 1 - 0.5) / 6 * TAU

    def tone(u, v):
        d = seam(u) * np.maximum(np.sin(v * math.pi / 2), 0.05) * 0.33
        return 1 - 0.75 * bump(d, 0.0028) - 0.35 * bump(d - 0.011, 0.0018) - 0.6 * bump(v - 0.93, 0.008)

    def relief(u, v):
        d = seam(u) * np.maximum(np.sin(v * math.pi / 2), 0.05) * 0.33
        return -0.0032 * bump(d, 0.004) + 0.0010 * bump(d - 0.007, 0.006) - 0.0015 * bump(v - 0.93, 0.010) + 0.0015 * np.sin(u * 40 + v * 9) * smooth(v, 0.5, 1.0) * 0.5
    crown = cover("crown", shape, (300, 120), (36, 11), 0.012, cotton, ["head"], pole=True, tone=tone, relief=relief)

    def bill(u, v):
        s = u * 2 - 1
        a = turn + s * math.radians(64)
        tuck = np.abs(s) ** 8
        start = around(a) * (1 - 0.045 * tuck)[..., None] + np.stack([0 * a, 0 * a, 0.004 + 0.075 * tuck], -1)
        round_ = np.clip(1 - np.abs(s) ** 2.3, 0, 1) ** 0.75
        reach = 0.212 * round_
        out = np.stack([np.sin(turn + s * 0.75), -np.cos(turn + s * 0.75)], -1)
        x = start[..., 0] + out[..., 0] * reach * v
        y = start[..., 1] + out[..., 1] * reach * v
        z = start[..., 2] - 0.004 + 0.018 * np.sin(v * math.pi / 2) * (1 - s ** 2) - (0.030 * v ** 1.6 + 0.052 * s ** 2 * v) * round_ ** 0.5
        return clear(np.stack([x, y, z], -1), 0.012)

    def rows(u, v):
        lines = sum(bump(v - k, 0.010) for k in (0.30, 0.46, 0.62, 0.78, 0.93))
        return 1 - 0.42 * lines
    brim = cover("bill", bill, (200, 60), (22, 5), 0.015, cotton, ["head"], around=False, tone=rows, relief=lambda u, v: -0.0010 * (1 - rows(u, v)))
    cast = onto(crown[0])
    look = np.array([math.sin(turn), -math.cos(turn), 0.42])
    look /= np.linalg.norm(look)
    right = np.array([math.cos(turn), math.sin(turn), 0])
    up = np.cross(look, right)
    center = np.array([0, 0, 1.412])
    place = lambda q: (center + look * 0.6 + q[:, :1] * right + q[:, 1:] * up, -look)
    felt_ = material("cloth:patch", "#dcb277", canvas(0.86), rough=0.8, bump=nap())
    pine = material("cloth:pine", "#24592f", canvas(0.80), rough=0.8, bump=nap())
    tan = 1.28 * np.array([(0, 0.070), (0.028, 0.050), (0.050, 0.018), (0.056, -0.020), (0.050, -0.052), (0.020, -0.056), (0.013, -0.064), (-0.013, -0.064), (-0.020, -0.056), (-0.050, -0.052), (-0.056, -0.020), (-0.050, 0.018), (-0.028, 0.050)])
    half = [(0.018, 0.026), (0.012, 0.016), (0.029, 0.0), (0.018, -0.002), (0.040, -0.030), (0.037, -0.034), (0.008, -0.032), (0.008, -0.047)]
    tree = 1.28 * np.array([(0, 0.052)] + half + [(-x, y) for x, y in reversed(half)])
    patch = badge("patch", tan, place, cast, 0.0055, felt_, ["head"], lift=0.007, count=(130, 6), rings=(6, 2))
    sewn = badge("pine", tree, place, cast, 0.0035, pine, ["head"], lift=0.0140, rings=(5, 2))
    for obj in (patch[0], sewn[0]):
        tag(obj, np.ones(len(obj.data.vertices)))
    return [crown, brim, patch, sewn]


def visor():
    """White band, sunny see-through brim, crown out in the open."""
    top = ring_spline([(0, 0, -0.172, 1.424), (45, 0.128, -0.118, 1.418), (90, 0.182, 0.015, 1.392), (135, 0.140, 0.150, 1.352), (180, 0, 0.200, 1.335)])
    low = ring_spline([(0, 0, -0.246, 1.372), (45, 0.196, -0.172, 1.352), (90, 0.300, 0.02, 1.290), (135, 0.225, 0.205, 1.238), (180, 0, 0.292, 1.215)])
    towel = material("cloth:band", "#fbfaf8", canvas(0.90), rough=0.85, bump=weave(500, 0.0007))

    def band(u, v):
        a = u * TAU
        p = top(a) * (1 - v[..., None]) + low(a) * v[..., None]
        out = np.stack([np.sin(a), -np.cos(a), 0 * a + 0.6], -1)
        return clear(p + out * (0.010 * np.sin(v * math.pi))[..., None], 0.013)
    tone = lambda u, v: 1 - 0.4 * (bump(v - 0.10, 0.02) + bump(v - 0.90, 0.02))
    strap = cover("band", band, (240, 40), (36, 4), 0.013, towel, ["head"], tone=tone)
    sun = glass("gloss:brim", "#ffc60f", 0.92, detail=rays, rough=0.12, coat=1.0)
    edge = ring_spline([(0, 0, -0.470, 1.284), (30, 0.215, -0.430, 1.262), (60, 0.362, -0.265, 1.196), (90, 0.420, -0.050, 1.118), (110, 0.372, 0.080, 1.110), (180, 0, 0.30, 1.2)])
    limit = math.radians(104)

    def brim(u, v):
        s = u * 2 - 1
        a = s * limit
        start, stop = low(np.mod(a, TAU)), edge(np.mod(a, TAU))
        reach = np.clip(1 - np.abs(s) ** 6, 0, 1)[..., None] ** 0.5
        w = v[..., None] * reach
        p = start * (1 - w) + stop * w
        p[..., 2] += 0.016 * np.sin(np.clip(w[..., 0], 0, 1) * math.pi)
        return clear(p + np.array([0, 0, -0.004]), 0.012)
    flap = cover("brim", brim, (200, 30), (30, 4), 0.0065, sun, ["head"], around=False)
    s = np.linspace(-1, 1, 160)
    lip = brim((s + 1) / 2, np.ones_like(s))
    solid = material("gloss:lip", "#ffcf3a", rough=0.15, coat=1.0)
    bead = (sweep("lip", lip, 0.0085, solid, sides=10), (sweep("lip.low", lip[::4], 0.0085, solid, sides=5),), ["head"])
    return [strap, flap, bead]


def rays(n):
    """Light streaks through tinted plastic, fanning from the middle of his head."""
    x, y, _ = n("ShaderNodeSeparateXYZ", {0: n("ShaderNodeTexCoord").outputs["Object"]}).outputs
    a = n.math("ARCTAN2", x, y)
    streak = n("ShaderNodeTexNoise", {"Vector": n("ShaderNodeCombineXYZ", {0: a}).outputs[0], "Scale": 5.0, "Detail": 1.0}).outputs[0]
    return n.ramp(streak, (0.42, (0.96, 0.80, 0.55)), (0.56, (1.0, 1.0, 1.0)))


def bucket_hat():
    """Beach-day canvas, brim falling away behind."""
    ring = ring_spline([(0, 0, -0.262, 1.368), (45, 0.228, -0.170, 1.330), (90, 0.352, 0.025, 1.232), (135, 0.255, 0.248, 1.150), (180, 0, 0.345, 1.115)])
    edge = ring_spline([(0, 0, -0.465, 1.300), (35, 0.262, -0.398, 1.262), (65, 0.432, -0.200, 1.160), (90, 0.492, 0.020, 1.050), (120, 0.440, 0.260, 0.945), (150, 0.262, 0.425, 0.905), (180, 0, 0.482, 0.905)])
    # The fold lies on a row of the light mesh; between rows the bake would tear.
    split = 11 / 19
    top = dome(ring, 1.532, 0.86, (0, 0.01))
    linen = material("cloth:bucket", "#ead0a6", canvas(0.80, 12.0), rough=0.88, bump=weave(300, 0.0016))

    def shape(u, v):
        up = top(u, np.clip(v / split, 0, 1))
        s = np.clip((v - split) / (1 - split), 0, 1)[..., None]
        start, stop = ring(u * TAU), edge(u * TAU)
        flare = start * (1 - s) + stop * s
        flare[..., 2] += 0.014 * np.sin(s[..., 0] * math.pi) + 0.006 * np.sin(u * TAU * 5 + 1) * s[..., 0]
        return clear(np.where((v < split)[..., None], up, flare), 0.013)

    def tone(u, v):
        s = (v - split) / (1 - split)
        rows = sum(bump(s - k, 0.009) for k in (0.16, 0.30, 0.44, 0.58, 0.72, 0.86))
        gores = np.abs((u * 4 + 0.5) % 1 - 0.5) / 4 * TAU * 0.33 * np.clip(v / split, 0.05, 1)
        return 1 - 0.42 * rows - 0.62 * bump(v - split, 0.0045) - 0.35 * bump(v - split * 0.40, 0.0035) - 0.4 * bump(gores, 0.0025) * (v < split)
    relief = lambda u, v: 0.0035 * bump(v - split + 0.034, 0.012) - 0.0030 * bump(v - split * 0.40, 0.006)
    hat = cover("bucket", shape, (300, 220), (40, 20), 0.013, linen, ["head"], pole=True, tone=tone, relief=relief)
    cast = onto(hat[0])
    steel = material("metal:eyelet", "#3b3a3a", rough=0.35, metal=0.9)
    hole = material("ink:hole", "#15110f", rough=0.8)
    pieces = [hat]
    for degrees in (-62, -32, 32, 62, 148, -148):
        a = math.radians(degrees)
        spot = top(np.array([[a / TAU % 1]]), np.array([[0.66]]))[0, 0]
        out = np.array([math.sin(a), -math.cos(a), 0.35])
        hits, normals = cast([spot + out * 0.2], -out)
        c, nrm = hits[0], normals[0] / np.linalg.norm(normals[0])
        side = np.cross([0, 0, 1.0], nrm)
        side /= np.linalg.norm(side)
        up = np.cross(nrm, side)
        turns = np.linspace(0, TAU, 48, endpoint=False)
        ringed = np.array([c + (side * math.cos(t) + up * math.sin(t)) * 0.0175 + nrm * 0.0015 for t in turns])
        pieces.append((sweep("eyelet", ringed, 0.0060, steel, sides=10, closed=True), (sweep("eyelet.low", ringed[::4], 0.0060, steel, sides=5, closed=True),), ["head"]))
        disc = np.array([c + (side * math.cos(t) + up * math.sin(t)) * 0.0165 + nrm * 0.0012 for t in turns])
        fill = lambda pts, tag_: add(tag_, pts, [tuple(range(len(pts)))], hole)
        pieces.append((fill(disc, "hole"), (fill(disc[::6], "hole.low"),), ["head"]))
    return pieces


def pirate_bandana():
    """Red cloth wound in soft folds under the crown, knotted over his left ear."""
    top = ring_spline([(0, 0, -0.158, 1.440), (45, 0.120, -0.112, 1.436), (90, 0.172, 0.012, 1.418), (135, 0.130, 0.138, 1.395), (180, 0, 0.186, 1.385)])
    low = ring_spline([(0, 0, -0.302, 1.296), (45, 0.255, -0.215, 1.242), (90, 0.380, 0.010, 1.108), (135, 0.270, 0.240, 1.060), (180, 0, 0.352, 1.045)])
    red = material("cloth:bandana", "#c92b38", canvas(0.80, 14.0), rough=0.78, bump=weave(420, 0.0008))

    def wrap(u, v):
        a = u * TAU
        out = np.stack([np.sin(a), -np.cos(a), 0 * a + 0.5], -1)
        p = top(a) * (1 - v[..., None]) + low(a) * v[..., None] + out * (0.050 * np.sin(v ** 0.8 * math.pi))[..., None]
        return clear(p, 0.014 + 0.012 * np.sin(np.clip(v * 1.02, 0, 1) * math.pi) ** 0.6)
    phase = lambda u, v: v * 3.4 + 0.42 * np.sin(u * TAU + 0.9) * v + 0.16 * np.sin(u * TAU * 3)
    fold = lambda u, v: np.abs(np.sin(phase(u, v) * math.pi)) ** 0.8
    gather = lambda u: 1 + 1.6 * bump((u - 0.285 + 0.5) % 1 - 0.5, 0.05)
    relief = lambda u, v: (0.0066 * (fold(u, v) - 0.7) + 0.0008 * np.sin(phase(u, v) * TAU * 1.5 + 2 * np.sin(u * TAU))) * gather(u) * smooth(v, 0, 0.06) * smooth(1 - v, 0, 0.05)
    tone = lambda u, v: np.clip(0.35 + 0.75 * fold(u, v), 0, 1)
    cloth_ = cover("wrap", wrap, (320, 150), (44, 9), 0.012, red, ["head"], tone=tone, relief=relief)
    pieces = [cloth_]
    knot = wrap(np.array([[0.285]]), np.array([[0.90]]))[0, 0] + np.array([0.018, 0.0, 0.004])
    lump = union(ellipsoid(tuple(knot), (0.034, 0.040, 0.046)), ellipsoid(tuple(knot + (0.020, -0.012, -0.006)), (0.026, 0.030, 0.034)), k=0.02)
    creased = lambda p: lump(p) + 0.004 * np.abs(np.sin(np.arctan2(p[..., 2] - knot[2], p[..., 1] - knot[1]) * 3.5 + 1)) ** 0.6
    ball = sculpt("knot", creased, (tuple(knot - 0.07), tuple(knot + 0.07)), 0.0026, red)
    pieces.append((tag(ball, np.full(len(ball.data.vertices), 0.9)), 260, ["head"]))
    for spine, wide, seed in (([(0, 0, 0), (0.050, -0.006, 0.020), (0.110, -0.016, 0.022), (0.165, -0.020, -0.004), (0.212, -0.018, -0.052)], 0.060, 0.0),
                              ([(0, 0, -0.004), (0.022, -0.012, -0.060), (0.056, -0.022, -0.130), (0.090, -0.022, -0.200), (0.106, -0.012, -0.300)], 0.066, 2.0)):
        middle = knot + np.array([0.012, -0.004, 0]) + curve(spine, 60)
        ahead = np.gradient(middle, axis=0)
        ahead /= np.linalg.norm(ahead, axis=1, keepdims=True)
        flat = np.cross(ahead, [0.15, -1.0, 0.12])
        flat /= np.linalg.norm(flat, axis=1, keepdims=True)
        face = np.cross(flat, ahead)

        def tail(u, v, middle=middle, flat=flat, face=face, wide=wide, seed=seed):
            at = u * 59
            pick = lambda table: np.stack([np.interp(at, np.arange(60), table[:, i]) for i in range(3)], -1)
            s = v * 2 - 1
            w = wide * np.sin(np.pi * np.clip(u, 0, 1) ** 0.80) ** 0.75 + 0.010 * (1 - u)
            cup = 0.016 * np.abs(s) ** 1.4 * np.sin(np.pi * u) + 0.006 * np.sin(u * 7 + s * 2.4 + seed)
            return pick(middle) + pick(flat) * (w * s)[..., None] + pick(face) * (cup - 0.004)[..., None]
        crease = lambda u, v: 1 - 0.55 * bump(v - 0.5, 0.03) * (1 - 0.6 * u) - 0.35 * bump(np.abs(v - 0.5) - 0.17 * (1 - u * 0.4), 0.03) * (1 - u) - 0.25 * bump(np.abs(v - 0.5) - 0.44, 0.02)
        pieces.append(cover("tail", tail, (90, 40), (9, 4), 0.010, red, ["head"], around=False, tone=crease, relief=lambda u, v, crease=crease: -0.006 * (1 - crease(u, v))))
    return pieces


def traffic_cone():
    """Borrowed from the harbour, worn at an angle."""
    def stripes(n):
        v = n("ShaderNodeSeparateXYZ", {0: n("ShaderNodeUVMap", uv_map="paint").outputs[0]}).outputs[1]
        scuff = n("ShaderNodeTexNoise", {"Vector": coords(n), "Scale": 24.0, "Detail": 4.0}).outputs[0]
        orange, white = (0.95, 0.165, 0.008), (0.93, 0.92, 0.90)
        bands = n.ramp(v, (0.0, orange), (0.120, white), (0.385, orange), (0.590, white), (0.800, orange))
        bands.node.color_ramp.interpolation = "CONSTANT"
        return multiply(n, bands, n.ramp(scuff, (0.3, grey(0.86)), (0.6, grey(1.0))))
    vinyl = material("gloss:cone", "#ffffff", stripes, rough=0.38, coat=0.3)
    turn, pivot = rotation(x=4, y=7), vec(0, 0.012, 1.372)
    tall, wide = 0.352, 0.212

    def field(p):
        q = (p - pivot) @ turn
        x, y, z = q[..., 0], q[..., 1], q[..., 2]
        slope = (wide - 0.040) / tall
        wall = (np.hypot(x, y) - (wide - slope * z)) / math.hypot(1, slope)
        body = np.maximum(-smin(-wall, -(z - tall), 0.020), -z)
        # The base has gone soft: it sags all round, and rests on his temples.
        x, y = p[..., 0], p[..., 1]
        r = np.hypot(x, y)
        sag = 1.398 - 0.66 * r ** 2 - 0.12 * x + 0.05 * y - 1.6 * np.maximum(np.abs(x) - 0.17, 0) ** 2
        rest = 1.095 + 0.300 * np.sqrt(np.clip(1 - (x / 0.385) ** 2 - (y / 0.342) ** 2, 0, 1)) + 0.036
        middle = -smin(-sag, -rest, 0.02)
        lip = np.stack([r * np.where(y < 0, 1.0 + 0.10 * (y / np.maximum(r, 1e-4)) ** 2, 1.0) - 0.350 + 0.024, np.abs(p[..., 2] - middle) * 0.92 - 0.030 + 0.024], -1)
        base = length(np.maximum(lip, 0)) + np.minimum(lip.max(-1), 0) - 0.024
        solid = smin(body, base, 0.010)
        solid = np.maximum(solid, -np.maximum(np.maximum(wall + 0.020, z - tall + 0.03), -0.06 - z))
        # Where a knob of the crown leans on the vinyl, the vinyl gives.
        knob = np.maximum(HEAD(p) - 0.014, np.maximum(-(wall + 0.022), 0.05 - z))
        return np.maximum(smin(solid, knob, 0.024), 0.004 - HEAD(p))
    cone_ = sculpt("cone", field, ((-0.40, -0.40, 1.10), (0.42, 0.40, 1.78)), 0.0050, vinyl)
    repaint(cone_, lambda p: np.stack([p[:, 0], np.clip(((p - pivot) @ turn)[:, 2] / tall, 0, 1)], 1))
    low = reduce(cone_, 2600)
    for layer in list(low.data.uv_layers):
        low.data.uv_layers.remove(layer)
    return [(cone_, (low,), ["head"])]


def kraft(n):
    """Cardboard: faint flutes under the paper, flecks and scuffs."""
    where = n("ShaderNodeUVMap", uv_map="paint").outputs[0]
    fleck = n("ShaderNodeTexNoise", {"Vector": where, "Scale": 95.0, "Detail": 3.0}).outputs[0]
    stain = n("ShaderNodeTexNoise", {"Vector": where, "Scale": 6.0, "Detail": 4.0}).outputs[0]
    flutes = n("ShaderNodeTexWave", {"Vector": where, "Scale": 26.0, "Distortion": 1.2, "Detail": 2.0, "Detail Scale": 1.5}, bands_direction="X").outputs[1]
    value = n.math("ADD", n.math("ADD", n.math("MULTIPLY", stain, 0.72), n.math("MULTIPLY", fleck, 0.28)), n.math("MULTIPLY", flutes, 0.055))
    return n.ramp(value, (0.36, (0.80, 0.72, 0.62)), (0.62, (1.0, 1.0, 1.0)))


def flutes(n):
    """A cut edge: paper, dark holes behind a wave, paper."""
    u, w, _ = n("ShaderNodeSeparateXYZ", {0: n("ShaderNodeUVMap", uv_map="paint").outputs[0]}).outputs
    wave = n.math("ADD", n.math("MULTIPLY", n.math("SINE", n.math("MULTIPLY", u, TAU / 0.0165)), 0.30), 0.5)
    ridge = n.math("LESS_THAN", n.math("ABSOLUTE", n.math("SUBTRACT", w, wave)), 0.13)
    paper = n.math("GREATER_THAN", n.math("ABSOLUTE", n.math("SUBTRACT", w, 0.5)), 0.36)
    return n.ramp(n.math("MAXIMUM", ridge, paper), (0.0, (0.10, 0.055, 0.03)), (1.0, (0.95, 0.90, 0.82)))


def slab(name, corners, thick, mat, rows=(24, 24), low=(4, 3), warp=0.004, seed=0.0, turn=False, bones=("head",)):
    """A hand-cut panel. Corners go round the outer face; its map is in metres, along the flutes."""
    a, b, c, d = (np.asarray(p, dtype=float) for p in corners)
    normal = np.cross(b - a, d - a)
    normal /= np.linalg.norm(normal)
    wide, tall = np.linalg.norm(b - a), np.linalg.norm(d - a)

    def build(cells, fine):
        u, v = np.meshgrid(np.linspace(0, 1, cells[0] + 1), np.linspace(0, 1, cells[1] + 1), indexing="ij")
        face = (a * ((1 - u) * (1 - v))[..., None] + b * (u * (1 - v))[..., None] + c * (u * v)[..., None] + d * ((1 - u) * v)[..., None])
        wave = noise(np.stack([u * 2.1 + seed, v * 2.1 + seed, np.full_like(u, seed)], -1).astype(np.float32)) * warp
        face = face + normal * wave[..., None]
        ends = lambda grid: np.concatenate([grid, (grid - normal * thick)[:, ::-1]], 1)
        paint = np.stack([v * tall, u * wide] if turn else [u * wide, v * tall], -1)
        obj = lattice(name, ends(face), mat, loop_v=True, paint=np.concatenate([paint, paint[:, ::-1]], 1) if fine else None)
        close_ends(obj, ends(face), False)
        obj.data.shade_flat()
        return outward(obj)
    return build(rows, True), (build(low, False),), list(bones)


def tapeline(name, path, width, out, mat, thick=0.003, bones=("head",), along=4, low=1):
    """A flat strip along a path of points, lying on a surface whose normals are out; mapped in metres by across."""
    path = np.asarray(path, dtype=float)
    out = np.broadcast_to(np.asarray(out, dtype=float), path.shape)
    ahead = np.gradient(path, axis=0)
    side = np.cross(ahead, out)
    side /= np.linalg.norm(side, axis=1, keepdims=True)
    steps = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))])

    def build(rows, fine):
        p = np.stack([path + side * width / 2 + out * thick, path - side * width / 2 + out * thick, path - side * width / 2 - out * thick, path + side * width / 2 - out * thick], 1)[rows]
        uv = np.stack([np.repeat(steps[:, None], 4, 1), np.broadcast_to([0.0, 1.0, 1.0, 0.0], (len(path), 4))], -1)[rows]
        obj = lattice(name, p, mat, loop_v=True, paint=uv if fine else None, caps=True)
        obj.data.shade_flat()
        return outward(obj)
    rows = np.unique(np.linspace(0, len(path) - 1, max(2, (len(path) - 1) // low + 1)).astype(int))
    return build(np.arange(len(path)), True), (build(rows, False),), list(bones)


def line(a, b, count=2):
    return np.linspace(np.asarray(a, dtype=float), np.asarray(b, dtype=float), count)


def robot_helmet():
    """A cardboard television: sloped bezel, drum ears, foil ball on a spring, duct tape."""
    card_ = material("wood:card", "#e0b27a", kraft, rough=0.82)
    cut_ = material("wood:edge", "#e0b27a", flutes, rough=0.85)
    foil = material("metal:foil", "#e2e4e6", rough=0.24, metal=1.0, bump=crumple())
    steel = material("metal:spring", "#8e9196", rough=0.32, metal=1.0)
    tape = material("metal:tape", "#b9b4ab", mottled(0.80, 60), rough=0.5, metal=0.35)
    fy, by = -0.478, -0.392                       # the opening's plane and the bezel's back edge
    ix, lo, hi = 0.306, 0.895, 1.305              # the opening
    ox, ob, ot = 0.396, 0.806, 1.400              # the box's front edge
    rx, back = 0.428, 0.372
    I = [(ix, fy, lo), (-ix, fy, lo), (-ix, fy, hi + 0.004), (ix, fy, hi + 0.004)]
    O = [(ox, by, ob), (-ox, by, ob), (-ox + 0.012, by, ot), (ox - 0.012, by, ot)]
    B = [(rx, back, ob + 0.010), (-rx, back, ob + 0.010), (-rx + 0.018, back, ot + 0.006), (rx - 0.018, back, ot + 0.006)]
    t = 0.013
    pieces = [
        slab("bezel-low", [O[1], O[0], I[0], I[1]], t, card_, seed=1.3, turn=True, warp=0.003),
        slab("bezel-top", [I[2], I[3], O[3], O[2]], t, card_, seed=2.7, turn=True, warp=0.004),
        slab("bezel-left", [I[0], O[0], O[3], I[3]], t, card_, seed=3.9, warp=0.003),
        slab("bezel-right", [O[1], I[1], I[2], O[2]], t, card_, seed=5.2, warp=0.003),
        slab("side-left", [O[0], B[0], B[3], O[3]], t, card_, seed=6.1),
        slab("side-right", [B[1], O[1], O[2], B[2]], t, card_, seed=7.7),
        slab("rear", [B[0], B[1], B[2], B[3]], t, card_, seed=8.8, warp=0.006),
    ]
    # The lid is a ring so the crown can come through.
    corners = np.array([O[2], O[3], B[3], B[2]], dtype=float)

    def lid(u, v):
        a = u * TAU
        square = np.stack([np.sin(a), -np.cos(a)], -1)
        square = square / np.abs(square).max(-1, keepdims=True)
        outer = np.stack([(square[..., 0] + 1) / 2, (square[..., 1] + 1) / 2], -1)
        s, w = outer[..., 0:1], outer[..., 1:2]
        rim = corners[0] * (1 - s) * (1 - w) + corners[1] * s * (1 - w) + corners[2] * s * w + corners[3] * (1 - s) * w
        hole = np.stack([0.176 * np.sin(a) * (1 + 0.03 * np.sin(5 * a)), -0.170 * np.cos(a) * (1 + 0.03 * np.sin(7 * a)), np.full_like(a, 1.408)], -1)
        return hole * (1 - v[..., None]) + rim * v[..., None]
    top = cover("lid", lid, (160, 14), (32, 2), t, card_, ["head"], low_rim=0)
    repaint(top[0], lambda p: p[:, :2] * 1.0)
    pieces.append(top)
    # Cut edges: round the opening, up the mitres, along the corners.
    e = 0.0145
    for i in range(4):
        a, b = np.array(I[i]), np.array(I[(i + 1) % 4])
        pieces.append(tapeline("lip", line(a, b), e, (0, -1, 0), cut_, 0.0035))
        middle = np.array([0, fy, (lo + hi) / 2])
        inward = np.cross(b - a, [0, 1, 0])
        inward = inward / np.linalg.norm(inward) * np.sign(inward @ (middle - a))
        depth = np.array([0, 0.020, 0])
        pieces.append(slab("reveal", [a - inward * 0.002, b - inward * 0.002, b + depth * 2.2 - inward * 0.002, a + depth * 2.2 - inward * 0.002], 0.004, card_, rows=(8, 2), low=(1, 1), warp=0))
        outer = np.array(O[i])
        face = np.array([np.sign(a[0]) * 0.45, -0.80, np.sign(a[2] - 1.1) * 0.45])
        pieces.append(tapeline("mitre", line(a, outer), e * 0.9, face / np.linalg.norm(face), cut_, 0.0035))
    # Ears
    for sign in (1, -1):
        sides, r, x0, x1 = 16, 0.136, 0.400, 0.522
        turns = np.linspace(0, TAU, sides, endpoint=False) + 0.1
        middle = np.array([0, -0.045, 1.072])

        def drum(rows, fine):
            grid = []
            for x, radius in rows:
                grid.append([[sign * x, middle[1] + radius * math.cos(a), middle[2] + radius * math.sin(a)] for a in turns])
            grid = np.array(grid)
            uv = np.stack(np.meshgrid(np.array([x for x, _ in rows]), np.append(turns[:-1], turns[-1]) * r, indexing="ij"), -1)
            obj = lattice("ear", grid, card_, loop_v=True, paint=uv if fine else None, caps=True)
            obj.data.shade_flat()
            return outward(obj)
        pieces.append((drum([(x0, r - 0.004), (x1 - 0.002, r), (x1, r - 0.004)], True), (drum([(x0, r - 0.004), (x1, r)], False),), ["head"]))
        rim = np.array([[sign * (x1 - 0.012), middle[1] + (r + 0.001) * math.cos(a), middle[2] + (r + 0.001) * math.sin(a)] for a in np.append(turns, turns[:1] + TAU)])
        out = np.array([[0, math.cos(a), math.sin(a)] for a in np.append(turns, turns[:1] + TAU)])
        pieces.append(tapeline("ear-edge", rim, 0.0145, out, cut_, 0.003))
    # Tape over the lower bezel
    slope = np.array(O[0]) - np.array(I[0])
    for x, lean in ((-0.158, 0.004), (0.150, -0.005)):
        a, b = np.array([x, fy - 0.004, lo + 0.002]), np.array([x + lean, by, ob])
        out = np.array([0, slope[2], -slope[1]]) * -1
        out = out / np.linalg.norm(out) * -np.sign(out[1])
        path = np.array([a + (0, 0.040, 0.004), a + (0, 0.002, 0.004), a + (0, 0, -0.004), *(a + (b - a) * k for k in (0.3, 0.6, 0.97)), b + (0, 0.004, -0.004), b + (0, 0.045, -0.005)])
        outs = np.array([[0, 0, 1], [0, -0.7, 0.7], out, out, out, out, [0, -0.5, -0.8], [0, 0, -1]])
        pieces.append(tapeline("tape", path, 0.056, outs, tape, 0.0045))
    # Hand-cut boxes bow: the lid and walls swell, nothing is quite square.
    def bow(p):
        x, y, z = p.T
        high, wide = smooth(z, 1.10, 1.40), np.clip(np.abs(x) / 0.40, 0, 1.2)
        q = p.copy()
        q[:, 2] += 0.013 * high * (1 - wide ** 2) - 0.006 * smooth(z, 1.10, 0.80) * (1 - wide ** 2) + 0.004 * np.sin(x * 9 + y * 4) * high
        q[:, 0] += np.sign(x) * 0.011 * smooth(np.abs(x), 0.25, 0.40) * (1 - ((z - 1.10) / 0.30) ** 2)
        return q
    bend([o for high, light, _ in pieces for o in (high, *light)], bow)
    # Antenna
    foot, ball = np.array([-0.196, -0.060, 1.405]), np.array([-0.238, -0.060, 1.602])
    lean = (ball - foot) / np.linalg.norm(ball - foot)
    across = np.cross(lean, [0, 1, 0])
    s = np.linspace(0, 1, 260)
    coil = foot + lean * (s * 0.150)[:, None] + (np.cos(s * TAU * 5.0) * 0.0225)[:, None] * across + (np.sin(s * TAU * 5.0) * 0.0225)[:, None] * np.array([0, 1.0, 0])
    pieces.append((sweep("spring", coil, 0.0068, steel, sides=10), (sweep("spring.low", coil[::7], 0.0072, steel, sides=5),), ["top"]))
    pieces.append((sculpt("ball", warp(sphere(tuple(ball), 0.064), 0.0035, 34), (tuple(ball - 0.075), tuple(ball + 0.075)), 0.0022, foil), 520, ["top"]))
    patch = lambda u, v: np.stack([foot[0] + 0.052 * v * np.sin(u * TAU) * (1 + 0.12 * np.sin(u * TAU * 4 + 1)), foot[1] + 0.052 * v * np.cos(u * TAU) * (1 + 0.12 * np.sin(u * TAU * 3)), 1.414 + 0.010 * (1 - v) + 0.002 * np.sin(u * TAU * 5)], -1)
    pieces.append(cover("patch", patch, (48, 8), (12, 2), 0.004, foil, ["head"], pole=True, inside=False))
    return pieces


def crumple(scale=26.0, depth=0.010):
    def build(n):
        where = coords(n)
        wobble = n("ShaderNodeTexNoise", {"Vector": where, "Scale": scale * 1.2, "Detail": 3.0}).outputs["Color"]
        where = n("ShaderNodeVectorMath", {0: where, 1: n("ShaderNodeVectorMath", {0: wobble, 1: (0.045,) * 3}, operation="MULTIPLY").outputs[0]}, operation="ADD").outputs[0]
        a = n("ShaderNodeTexVoronoi", {"Vector": where, "Scale": scale, "Smoothness": 0.25}, feature="SMOOTH_F1").outputs["Distance"]
        b = n("ShaderNodeTexVoronoi", {"Vector": where, "Scale": scale * 2.9, "Smoothness": 0.2}, feature="SMOOTH_F1").outputs["Distance"]
        return n.math("ADD", a, n.math("MULTIPLY", b, 0.35)), depth
    return build


def leaf_cap():
    """Two rows of leaves round the crown, like the green end of the fruit."""
    def green(n):
        where = coords(n)
        value = n("ShaderNodeTexNoise", {"Vector": where, "Scale": 9.0, "Detail": 3.0}).outputs[0]
        base = n.ramp(value, (0.3, (0.62, 0.80, 0.45)), (0.7, (1.0, 1.0, 1.0)))
        return multiply(n, base, n.ramp(attribute(n), (0.0, (0.40, 0.52, 0.30)), (0.8, (1.0, 1.0, 1.0)), (1.0, (1.55, 1.30, 1.35))))
    leafy = material("leaf:leaf", "#76a90c", green, rough=0.42, coat=0.2)
    pieces = []
    rows = [(8, 0.0, 0.62, 0.118, 0.012, 1.0), (8, 0.5, 0.40, 0.096, 0.030, 0.72)]
    for count, offset, _, wide, lift, size in rows:
        for k in range(count):
            a = (k + offset) * TAU / count
            out = np.array([math.sin(a), -math.cos(a), 0])
            side = np.array([math.cos(a), math.sin(a), 0])
            drop = (0.255 + 0.055 * math.sin(a) ** 2 + 0.085 * smooth(-math.cos(a), -0.2, 1.0) - 0.075 * smooth(math.cos(a), 0.5, 1.0)) * size

            def blade(u, v, out=out, side=side, wide=wide, lift=lift, drop=drop, k=k):
                s = v * 2 - 1
                w = wide * np.sin(np.pi * np.clip(0.10 + u * 0.90, 0, 1) ** 0.92) ** 0.80
                r = 0.128 + (0.62 * u - 0.10 * u ** 2) * drop * 1.35
                z = 1.452 - drop * u ** 1.25
                p = out * r[..., None] + side * (s * w)[..., None] + z[..., None] * np.array([0, 0, 1.0])
                p = clear(p, lift).astype(float)
                rise = 0.020 * np.abs(s) ** 1.6 * np.sin(np.pi * u) + 0.055 * smooth(u, 0.70, 1.0) ** 1.5 * (0.7 + 0.3 * math.sin(k * 2.4))
                return p + rise[..., None] * (out * 0.8 + np.array([0, 0, 0.6]))
            veins = lambda u, v: np.abs((u * 6.5 - np.abs(v - 0.5) * 2.4) % 1 - 0.5) * 2
            rib = lambda v: bump(v - 0.5, 0.028)
            tone = lambda u, v: np.clip(0.80 - 0.42 * smooth(veins(u, v), 0.80, 1.0) * (np.abs(v - 0.5) < 0.46) - 0.25 * bump(np.abs(v - 0.5) - 0.045, 0.02) + 0.30 * rib(v), 0, 1)
            relief = lambda u, v: 0.0042 * rib(v) - 0.0016 * smooth(veins(u, v), 0.72, 1.0) + 0.0010 * (1 - veins(u, v))
            pieces.append(cover("leaf", blade, (90, 60), (8, 5), 0.0, leafy, ["head"], around=False, inside=False, tone=tone, relief=relief))
    for high, (light,), _ in pieces:
        for obj in (high, light):
            up = sum(p.normal[2] * p.area for p in obj.data.polygons)
            if up < 0:
                obj.data.flip_normals()
    return pieces


def propeller_beanie():
    """Six bright gores and a propeller on a long pin, clear of the leaf."""
    ring = ring_spline([(0, 0, -0.262, 1.338), (45, 0.218, -0.178, 1.314), (90, 0.330, 0.015, 1.250), (135, 0.240, 0.235, 1.188), (180, 0, 0.330, 1.170)])
    colors = [srgb(c) for c in ("#ff5f45", "#ffcb2b", "#0fb0bf", "#ff8f1f", "#8fc93a", "#2f86d6")]

    def gores(n):
        u, v, _ = n("ShaderNodeSeparateXYZ", {0: n("ShaderNodeUVMap", uv_map="paint").outputs[0]}).outputs
        pick = n.ramp(n.math("FRACT", n.math("ADD", u, 1 / 12)), *[(k / 6, c) for k, c in enumerate(colors)])
        pick.node.color_ramp.interpolation = "CONSTANT"
        hem = n("ShaderNodeMix", {0: n.math("GREATER_THAN", v, 0.905), 6: pick, 7: (*srgb("#0b8b98"), 1)}, data_type="RGBA").outputs[2]
        return multiply(n, hem, canvas(0.84)(n))
    cotton = material("cloth:beanie", "#ffffff", gores, rough=0.78, bump=weave(520, 0.0005))
    seam = lambda u, v: (0.5 - np.abs((u * 6 + 0.5) % 1 - 0.5)) / 6 * TAU * np.maximum(np.sin(v * math.pi / 2), 0.05) * 0.33
    tone = lambda u, v: 1 - 0.6 * bump(seam(u, v), 0.003) - 0.6 * bump(v - 0.905, 0.006)
    relief = lambda u, v: -0.004 * bump(seam(u, v), 0.006) + 0.005 * smooth(v, 0.895, 0.915) - 0.003 * bump(v - 0.905, 0.008)
    pieces = [cover("beanie", dome(ring, 1.535, 0.88), (300, 120), (36, 10), 0.012, cotton, ["head"], pole=True, tone=tone, relief=relief)]
    red = material("gloss:hub", "#ff5f45", rough=0.28, coat=0.6)
    steel = material("metal:pin", "#d8dbde", rough=0.25, metal=1.0)
    hub = union(cylinder((0, 0, 1.545), 0.058, 0.018, 0.010), cone((0, 0, 1.55), (0, 0, 1.612), 0.052, 0.040), k=0.012)
    pieces.append((sculpt("hub", hub, ((-0.075, -0.075, 1.515), (0.075, 0.075, 1.665)), 0.0030, red), 320, ["head"]))
    pin = np.array([[0, 0, z] for z in np.linspace(1.63, 1.725, 6)])
    pieces.append((sweep("pin", pin, 0.0095, steel, sides=14), (sweep("pin.low", pin[[0, 5]], 0.0095, steel, sides=6),), ["top"]))
    pieces.append((sculpt("cap", union(sphere((0, 0, 1.735), 0.021), cylinder((0, 0, 1.712), 0.024, 0.008, 0.004), k=0.006), ((-0.03, -0.03, 1.70), (0.03, 0.03, 1.765)), 0.0018, red), 180, ["top"]))
    yellow, blue = material("gloss:blade-a", "#ffcb2b", rough=0.28, coat=0.6), material("gloss:blade-b", "#0fb0bf", rough=0.28, coat=0.6)
    for spin, mat in ((25, yellow), (205, blue)):
        turn = rotation(z=spin).astype(float)

        def blade(u, v, turn=turn):
            s = v * 2 - 1
            wide = 0.016 + 0.030 * np.sin(np.pi * np.clip(u * 0.80 + 0.12, 0, 1)) ** 1.2
            wide = wide * np.sqrt(np.clip(1 - (1 - np.clip((1 - u) / 0.22, 0, 1)) ** 2, 0.01, 1))
            pitch = 0.62 - 0.25 * u
            p = np.stack([0.010 + 0.185 * u, s * wide * math.cos(0.5), 1.722 + s * wide * np.sin(pitch) + 0.012 * u], -1)
            return p @ turn.T
        pieces.append(cover("blade", blade, (60, 30), (10, 3), 0.009, mat, ["top"], around=False))
    return pieces


def snorkel():
    """A bent tube clipped to a strap, mouthpiece swung clear of the mustache."""
    tube_ = material("gloss:secondary", "#fb6a45", mottled(0.92, 12), rough=0.3, coat=0.6)
    white = material("gloss:cuff", "#fbf7ef", rough=0.35, coat=0.4)
    rubber = material("rubber:strap", "#263238", mottled(0.85, 12), rough=0.6)
    path = curve([(0.285, -0.318, 0.930), (0.325, -0.288, 0.905), (0.375, -0.225, 0.905), (0.418, -0.140, 0.960), (0.434, -0.085, 1.060), (0.436, -0.055, 1.200), (0.425, -0.030, 1.350), (0.405, 0.0, 1.500), (0.378, 0.030, 1.640)], 200) * vec(-1, 1, 1)
    pieces = [(sweep("tube", path, 0.0275, tube_, sides=24), (sweep("tube.low", path[::9], 0.0275, tube_, sides=9),), ["head"])]
    rib = path[18:62]
    ribs = 0.0305 + 0.0042 * np.sin(np.linspace(0, 11 * TAU, 44 * 6))
    fine = np.stack([np.interp(np.linspace(0, 43, 44 * 6), np.arange(44), rib[:, i]) for i in range(3)], 1)
    pieces.append((sweep("bellows", fine, ribs, rubber, sides=24), (sweep("bellows.low", rib[::7], 0.0325, rubber, sides=9),), ["head"]))
    ahead = path[-1] - path[-4]
    ahead /= np.linalg.norm(ahead)
    for start, length_, radius, mat in ((0.0, 0.050, 0.0375, white), (-0.075, 0.016, 0.0315, white), (-0.115, 0.016, 0.0315, white)):
        a, b = path[-1] + ahead * start, path[-1] + ahead * (start + length_)
        ends = np.linspace(a, b, 7)
        r = radius * np.array([0.90, 0.98, 1, 1, 1, 0.98, 0.90])
        pieces.append((sweep("cuff", ends, r, mat, sides=24), (sweep("cuff.low", ends[[0, 1, 5, 6]] if length_ > 0.03 else ends[[0, 6]], radius, mat, sides=9),), ["head"]))
    tip = path[-1] + ahead * 0.047
    pieces.append((sculpt("cap", union(ellipsoid(tuple(tip + ahead * 0.012), (0.034, 0.034, 0.020)), k=0.0), (tuple(tip - 0.045), tuple(tip + 0.055)), 0.0024, tube_), 160, ["head"]))
    bite = path[0]
    toward = (path[0] - path[6]) / np.linalg.norm(path[0] - path[6])
    mouth = union(ellipsoid(tuple(bite + toward * 0.012), (0.044, 0.018, 0.030)), box(tuple(bite + toward * 0.030), (0.030, 0.012, 0.012), 0.006), k=0.012)
    pieces.append((sculpt("bite", turned(mouth, tuple(bite), (0, 0, 40)), (tuple(bite - 0.065), tuple(bite + 0.065)), 0.0026, rubber), 260, ["head"]))
    points, out = loop_round_head((0, 0.02, 1.235), (1.0, 0, 0), 0.004, 260)
    lift = 0.070 * np.clip(-points[:, 1] / 0.30, -1, 1)
    points[:, 2] += lift
    points = snap(HEAD, points, 10) + 0
    out = gradient(HEAD, points.astype(np.float32)).astype(float)
    points = points + out * 0.004
    pieces.append((sweep("strap", points, 0.0165, rubber, sides=14, closed=True, flat=0.30, normals=out), (sweep("strap.low", points[::7], 0.0165, rubber, sides=5, closed=True, flat=0.30, normals=out[::7]),), ["head"]))
    near = points[np.argmin(np.linalg.norm(points - (-0.40, -0.05, 1.235), axis=1))]
    clip = union(box(tuple((near + (-0.432, -0.053, 1.228)) / 2), (0.036, 0.022, 0.026), 0.008), cylinder((-0.4355, -0.054, 1.228), 0.0365, 0.022, 0.006), k=0.008)
    pieces.append((sculpt("clip", clip, ((-0.49, -0.12, 1.18), (-0.33, 0.01, 1.28)), 0.0028, white), 260, ["head"]))
    return pieces


def palm_tree_hat():
    """A desert island, one palm, two coconuts."""
    sandy = material("sand:island", "#f3d49a", mottled(0.80, 70), rough=0.95, bump=nap(260.0, 0.0022))
    bark = material("wood:trunk", "#b98350", canvas(0.72, 22.0), rough=0.8)
    leafy = material("leaf:frond", "#6db324", petal_green, rough=0.45, coat=0.15)
    nut = material("wood:coconut", "#7a4a26", mottled(0.62, 60), rough=0.75, bump=nap(120.0, 0.0018))
    ring = ring_spline([(0, 0, -0.238, 1.356), (45, 0.172, -0.158, 1.352), (90, 0.245, 0.012, 1.330), (135, 0.178, 0.178, 1.322), (180, 0, 0.246, 1.318)])
    top = dome(ring, 1.560, 0.92)

    def mound(u, v):
        p = top(u, v)
        wobble = 0.010 * np.sin(u * TAU * 5 + 0.6) * smooth(v, 0.6, 1.0) + 0.006 * np.sin(u * TAU * 9) * smooth(v, 0.75, 1.0)
        p[..., 0] += np.sin(u * TAU) * wobble
        p[..., 1] -= np.cos(u * TAU) * wobble
        return p
    ripple = lambda u, v: 0.0026 * np.sin(v * 34 + 1.6 * np.sin(u * TAU * 3) + 0.8 * np.sin(u * TAU * 7)) * smooth(v, 0.15, 0.4)
    pieces = [cover("island", mound, (240, 110), (32, 8), 0.018, sandy, ["head"], pole=True, relief=ripple)]
    trunk = curve([(0.012, 0, 1.530), (0.006, -0.004, 1.600), (-0.018, -0.008, 1.690), (-0.052, -0.008, 1.780), (-0.080, -0.004, 1.850)], 180)
    t = np.linspace(0, 1, 180)
    steps = (t * 11) % 1
    r = (0.036 - 0.015 * t) * (1 + 0.16 * (1 - steps) ** 1.5) + 0.010 * bump(t, 0.10)
    stick = sweep("trunk", trunk, r, bark, sides=24)
    tag(stick, np.repeat(np.clip(0.30 + 0.75 * steps, 0, 1), 24))
    pieces.append((stick, (sweep("trunk.low", trunk[::14], (0.040 - 0.015 * t[::14]) + 0.008 * bump(t[::14], 0.10), bark, sides=8),), ["top"]))
    crown = trunk[-1]
    for k in range(8):
        a = k * TAU / 8 + 0.25
        out, side = np.array([math.sin(a), -math.cos(a), 0]), np.array([math.cos(a), math.sin(a), 0])
        reach, sag = 0.205 + 0.025 * math.sin(k * 2.3), 0.115 + 0.035 * math.sin(k * 1.7 + 1)

        def frond(u, v, out=out, side=side, reach=reach, sag=sag):
            s = v * 2 - 1
            wide = 0.054 * np.sin(np.pi * np.clip(0.06 + u * 0.92, 0, 1) ** 0.8) ** 0.7
            x = reach * np.sin(u * 1.45) / math.sin(1.45)
            z = 0.075 * np.sin(u * 2.4) - sag * u ** 2.2 - 0.30 * np.abs(s) ** 1.3 * wide
            return crown + out * x[..., None] + side * (s * wide * 0.95)[..., None] + z[..., None] * np.array([0, 0, 1.0])
        comb = lambda u, v: np.abs(np.sin((u * 9 - np.abs(v - 0.5) * 1.8) * math.pi))
        pieces.append(cover("frond", frond, (120, 40), (10, 5), 0.006, leafy, ["top"], around=False, low_rim=0, tone=lambda u, v: np.clip(0.30 + 0.62 * comb(u, v) ** 0.6 + 0.30 * bump(v - 0.5, 0.04), 0, 1), relief=lambda u, v: 0.0040 * comb(u, v) ** 0.6))
    for x, y, z in ((0.026, -0.026, -0.030), (-0.028, -0.024, -0.034), (0.004, 0.030, -0.032)):
        c = crown + np.array([x, y, z])
        pieces.append((sculpt("coconut", ellipsoid(tuple(c), (0.028, 0.027, 0.030)), (tuple(c - 0.036), tuple(c + 0.036)), 0.0026, nut), 90, ["top"]))
    star = Outline([(math.cos(math.radians(90 + 36 * i)) * r_, math.sin(math.radians(90 + 36 * i)) * r_) for i, r_ in enumerate([0.034, 0.015] * 5)], margin=0.03, step=0.0008)
    spot = mound(np.array([[0.09]]), np.array([[0.62]]))[0, 0]
    nrm = gradient(HEAD, spot[None].astype(np.float32))[0] + np.array([0, 0, 0.2])
    right, up, out = basis(nrm, 0.4)

    def starfish(p):
        q = p - vec(*(spot + out * 0.010))
        x, y, z = q @ vec(*right), q @ vec(*up), q @ vec(*out)
        flat = star(x, y) - 0.007
        return np.maximum(flat, np.abs(z) - 0.009 * np.clip(1.2 - np.hypot(x, y) / 0.05, 0.25, 1)) * 0.8
    pieces.append((sculpt("starfish", starfish, (tuple(spot - 0.055), tuple(spot + 0.065)), 0.0018, material("cloth:starfish", "#ff7a55", mottled(0.78, 160), rough=0.7)), 220, ["head"]))
    return pieces


def petal_green(n):
    return n.ramp(attribute(n), (0.0, (0.36, 0.50, 0.24)), (0.7, (0.92, 0.96, 0.86)), (1.0, (1.0, 1.0, 1.0)))


# --- swim rings --------------------------------------------------------------------------------

def ring_line(a, lift=0.0):
    """Middle of the tube by angle from the front, and its radius: slim at the sides, where his hands hang."""
    side, front = np.abs(np.sin(a)) ** 2.6, np.clip(np.cos(a), 0, 1)
    minor = 0.108 - 0.049 * side
    return np.stack([0.283 * np.sin(a), 0.004 - (0.318 + 0.012 * front) * np.cos(a), 0.384 + 0.050 * (1 - side) + 0.016 * front + lift], -1), minor


def swim_ring(mat, relief=None, tone=None, high=(420, 96), low=(34, 10)):
    def build(n, m, fine):
        u, v = np.meshgrid(np.linspace(0, 1, n, endpoint=False), np.linspace(0, 1, m, endpoint=False), indexing="ij")
        middle, r = ring_line(u * TAU)
        if fine and relief:
            r = r + relief(u, v)
        out = np.stack([np.sin(u * TAU), -np.cos(u * TAU), 0 * u], -1)
        points = middle + (np.cos(v * TAU) * r)[..., None] * out + (np.sin(v * TAU) * r * 0.96)[..., None] * np.array([0, 0, 1.0])
        # v runs from the outer edge over the top; the map keeps it whole for the painted panels.
        obj = lattice("ring" + ("" if fine else ".low"), points, mat, True, True, np.stack([u, v], -1) if fine else None)
        if fine:
            wrap_v(obj, m)
            if tone:
                tag(obj, tone(u, v))
        return outward(obj)
    return build(*high, True), (build(*low, False),), ["hips"]


def wrap_v(obj, m):
    """The last row of quads runs to v = 1, not back to 0."""
    layer = obj.data.uv_layers["paint"]
    uv = np.empty(len(obj.data.loops) * 2, dtype=np.float32)
    layer.data.foreach_get("uv", uv)
    quads = uv.reshape(-1, 4, 2)
    low = quads[..., 1].max(1) - quads[..., 1].min(1) > 0.5
    quads[low, :, 1] += quads[low, :, 1] < 0.5
    layer.data.foreach_set("uv", quads.ravel())


def laughing_bill(center, r, axes, skull, orange, bones):
    """An open bill in one skin, from the cheeks out over the lips and back down the throat. In head radii."""
    right, up, face = axes

    def front(x, z):
        """How far forward the head comes there."""
        near, far = np.zeros(len(x)), np.full(len(x), 1.5)
        for _ in range(24):
            y = (near + far) / 2
            inside = skull((center + (np.outer(x, right) + np.outer(y, face) + np.outer(z, up)) * r).astype(np.float32)) < 0
            near, far = np.where(inside, y, near), np.where(inside, far, y)
        return near

    def mouth(turn):
        c, s = np.cos(turn), np.sin(turn)
        upper, a = s > 0, np.abs(s)
        wide = 0.76 * np.sign(c) * np.abs(c) ** 0.80
        reach = np.where(upper, 0.98, 0.74) * a ** 0.85
        lift = np.where(upper, 0.34 * a ** 1.3 + 0.066 * np.sin(2.6 * a), -0.40 * a ** 0.9)
        away = np.stack([0.45 * c, 0 * c, np.where(upper, 1.0, -1.0) * a ** 0.5], 1)
        away /= np.maximum(np.linalg.norm(away, axis=1, keepdims=True), 1e-6)
        lip = np.stack([wide, np.minimum(-0.70 - reach, -0.06 - front(wide, -0.18 + lift)), -0.18 + lift], 1)
        root = np.stack([wide * 0.75, np.full(len(c), -0.54), -0.18 + np.where(upper, 0.31, -0.27) * a], 1)
        ahead = np.array([0, -0.10, 0])

        def lining(k):
            """The back of the mouth, kept just in front of the head."""
            x, z = wide * k, -0.18 + lift * k
            return np.stack([x, -0.09 - front(x, z), z], 1)
        gum = np.stack([wide * 0.84, np.minimum(-0.70 - reach * 0.74, -0.09 - front(wide * 0.84, -0.18 + lift * 0.80)), -0.18 + lift * 0.80], 1)
        return np.array([root, (lip + root) / 2 + away * 0.057, lip + away * 0.115, lip + away * 0.080 + ahead, lip - away * 0.057 + ahead, gum, lining(0.72), lining(0.30)])

    throat = material("rubber:throat", "#7c1f22", mottled(0.88, 12), rough=0.6)

    def build(name, grid, first):
        """Rows from the first on are the inside of the mouth: no varnish, so its folds can't glitter."""
        out = lofted(name, grid, orange, lambda c: np.stack([c[:, 0], 0 * c[:, 1] - 0.9, (c[:, 2] + 0.18) * 3], 1), caps=(None, grid[-1].mean(0)))
        out.data.materials.append(throat)
        out.data.polygons.foreach_set("material_index", (np.arange(len(out.data.polygons)) >= first * grid.shape[1]).astype(np.int32))
        bend([out], lambda p: center + (np.outer(p[:, 0], right) - np.outer(p[:, 1], face) + np.outer(p[:, 2], up)) * r)
        return out
    rows = mouth(np.arange(200) * TAU / 200)
    fine = curve(rows.reshape(len(rows), -1), 14 * (len(rows) - 1) + 1).reshape(-1, *rows.shape[1:])
    high = build("bill", fine, 14 * 4)
    low = mouth(np.concatenate([np.linspace(0, math.pi, 13)[:-1], np.linspace(math.pi, TAU, 11)[:-1]]))
    return high, (build("bill.low", low, 4),), bones


def duck_face(center, r, face, yellow, orange, ink, bones, happy=True, budgets=(700, 620)):
    """Head, bill and eyes of a rubber duck looking along face: laughing, or with its bill shut."""
    right, up, out = basis(face)
    at = lambda x, y, z: center + (right * x + up * y + out * z) * r
    pieces = []
    skull = union(sphere(tuple(center), r), ellipsoid(tuple(at(0, -0.34, 0.22)), (r * 0.90, r * 0.90, r * 0.66)), k=r * 0.3)
    pieces.append((sculpt("head", skull, (tuple(center - r * 1.4), tuple(center + r * 1.4)), r / 26, yellow), budgets[0], bones))

    if happy:
        pieces.append(laughing_bill(center, r, (right, up, out), skull, orange, bones))
        lick = cut(ellipsoid((0, 1.06, -0.40), (0.40, 0.33, 0.125)), cone((0, 1.50, -0.24), (0, 0.85, -0.24), 0.05, 0.05), k=0.05)
        mouth = material("gloss:tongue", "#f0604c", rough=0.3, coat=0.4)
        local = lambda p: (p - center.astype(np.float32)) / r @ np.stack([right, out, up], 1).astype(np.float32)
        pieces.append((sculpt("tongue", lambda p: lick(local(p)) * r, (tuple(center - r * 1.9), tuple(center + r * 1.9)), r / 40, mouth), 90, bones))
    else:
        beak = lambda p: smin(ellipsoid((0, 0.98, -0.12), (0.44, 0.50, 0.15))(p), ellipsoid((0, 0.90, -0.29), (0.31, 0.36, 0.12))(p), 0.02)
        # The corners turn up, so it smiles.
        local = lambda p: (p - center.astype(np.float32)) / r @ np.stack([right, out, up], 1).astype(np.float32)
        smiling = lambda p: beak(local(p) - np.stack([0 * p[..., 0], 0 * p[..., 0], 0.55 * local(p)[..., 0] ** 2], -1)) * r * 0.8
        pieces.append((sculpt("bill", smiling, (tuple(center - r * 1.9), tuple(center + r * 1.9)), r / 40, orange), budgets[1], bones))
    for sign in (1, -1):
        if happy:
            a = np.linspace(math.radians(20), math.radians(160), 14)
            line = np.array([at(sign * 0.50 + 0.21 * math.cos(t), 0.26 + 0.24 * math.sin(t), 0.0) for t in a])
        else:
            line = np.array([at(sign * 0.46, 0.28, 0.0)])
        nrm = line - center
        nrm = nrm + out * (np.sqrt(np.clip(r ** 2 - np.sum(nrm ** 2, 1), 0, None)))[:, None]
        nrm /= np.linalg.norm(nrm, axis=1, keepdims=True)
        line = center + nrm * r * 1.005
        if happy:
            pieces.append((sweep("eye", line, r * 0.062 * np.sin(np.linspace(0.35, math.pi - 0.35, 14)) ** 0.5, ink, sides=8), (sweep("eye.low", line[[0, 3, 6, 10, 13]], r * 0.060, ink, sides=4),), bones))
        else:
            pieces.append((sculpt("eye", ellipsoid(tuple(line[0]), (r * 0.19,) * 3), (tuple(line[0] - r * 0.27), tuple(line[0] + r * 0.27)), r / 40, ink), 60, bones))
    return pieces


def duck_colors():
    return (material("gloss:duck", "#ffd21a", mottled(0.92, 9), rough=0.30, coat=0.6), material("gloss:bill", "#ff7a1c", mottled(0.88, 12), rough=0.32, coat=0.5), material("ink:eye", "#33201a", rough=0.25, coat=0.6))


def duck_ring():
    """Teal and cream swim ring with citrus panels; duck in front, tail behind."""
    def panels(n):
        image = bpy.data.images.load(str(PAINT / "ring.webp"), check_existing=True)
        return n("ShaderNodeTexImage", {"Vector": n("ShaderNodeUVMap", uv_map="paint").outputs[0]}, image=image, extension="REPEAT").outputs[0]
    vinyl = material("gloss:ring", "#ffffff", panels, rough=0.30, coat=0.6)
    seam = lambda u: np.abs((u * 10) % 1 - 0.5) * 2
    relief = lambda u, v: -0.0060 * smooth(seam(u), 0.90, 1.0) + 0.0025 * smooth(seam(u), 0.80, 0.90) + 0.0012 * np.sin(v * TAU * 11) * smooth(seam(u), 0.70, 0.95)
    pieces = [swim_ring(vinyl, relief)]
    yellow, orange, ink = duck_colors()
    middle, r = ring_line(np.array(0.0))
    neck = middle + np.array([0, -0.006, 0.086])
    head = neck + np.array([0, -0.026, 0.118])
    breast = union(ellipsoid(tuple(neck + (0, -0.006, 0.006)), (0.108, 0.078, 0.062)), sphere(tuple(head + (0, 0.010, -0.045)), 0.066), k=0.06)
    pieces.append((sculpt("breast", breast, (tuple(neck - 0.13), tuple(neck + (0.13, 0.12, 0.170))), 0.0042, yellow), 420, ["hips"]))
    pieces += duck_face(head, 0.090, (0, -1.0, 0.06), yellow, orange, ink, ["hips"])
    for sign in (1, -1):
        a = np.array(sign * 0.86)
        at, r = ring_line(a)
        out = np.array([math.sin(a), -math.cos(a), 0])
        c = at + out * (float(r) * 0.55) + np.array([0, 0, float(r) * 0.72])
        ahead = np.array([math.cos(a) * sign, math.sin(a) * sign, 0.0])
        wing = union(*[cone(tuple(c - ahead * 0.040 + (0, 0, 0.006)), tuple(c + ahead * (0.066 - 0.012 * k) + (0, 0, 0.044 - 0.026 * k)), 0.032, 0.016) for k in range(3)], k=0.020)
        pieces.append((sculpt("wing", wing, (tuple(c - 0.105), tuple(c + 0.125)), 0.0034, yellow), 300, ["hips"]))
    at, r = ring_line(np.array(math.pi))
    tail = union(cone(tuple(at + (0, -0.020, 0.060)), tuple(at + (0, 0.060, 0.128)), 0.074, 0.034), cone(tuple(at + (0, 0.055, 0.125)), tuple(at + (0, 0.078, 0.182)), 0.034, 0.014), k=0.04)
    pieces.append((sculpt("tail", tail, (tuple(at + (-0.10, -0.115, -0.03)), tuple(at + (0.10, 0.125, 0.21))), 0.0042, yellow), 260, ["hips"]))
    return pieces


def flamingo_ring():
    """Pink vinyl, a long neck off his right hip, and a duckling along for the ride."""
    def blushing(n):
        return n.ramp(attribute(n), (0.0, (1.0, 0.92, 0.94)), (0.02, (0.70, 0.45, 0.55)), (0.75, (1.0, 1.0, 1.0)))
    pink = material("gloss:flamingo", "#ff6f9c", blushing, rough=0.34, coat=0.5)
    # One straight weld round the outside, with even gathers running into it.
    weld = lambda v: np.abs((v + 0.5) % 1 - 0.5)
    pucker = lambda u, v: np.abs(np.sin(u * TAU * 17)) ** 0.6 * bump(weld(v), 0.085)
    pieces = [swim_ring(pink, lambda u, v: 0.0065 * pucker(u, v), lambda u, v: 0.95 - 0.30 * (1 - np.abs(np.sin(u * TAU * 17)) ** 0.5) * bump(weld(v), 0.070), high=(630, 160))]
    a = np.linspace(0, TAU, 170, endpoint=False)
    middle, minor = ring_line(a)
    out = np.stack([np.sin(a), -np.cos(a), 0 * a], -1)
    welt = middle + out * (minor + 0.0045)[:, None]
    pale = material("gloss:welt", "#ffb3c6", rough=0.4, coat=0.4)
    pieces.append((sweep("welt", welt, 0.0062, pale, sides=8, closed=True, flat=0.75, normals=out), (sweep("welt.low", middle[::5] + out[::5] * (minor[::5] + 0.0045)[:, None], 0.0062, pale, sides=4, closed=True, flat=0.75, normals=out[::5]),), ["hips"]))
    spine = curve([(-0.155, -0.271, 0.462), (-0.202, -0.304, 0.535), (-0.258, -0.332, 0.620), (-0.284, -0.344, 0.715), (-0.262, -0.352, 0.810), (-0.258, -0.356, 0.872), (-0.304, -0.358, 0.926)], 80)
    r = np.interp(np.linspace(0, 1, 80), [0, 0.08, 0.16, 0.4, 0.75, 1], [0.076, 0.084, 0.094, 0.084, 0.076, 0.084])
    head = np.array([-0.324, -0.360, 0.934])
    line = tube([tuple(p) for p in spine[::5]] + [tuple(spine[-1])], list(r[::5]) + [r[-1]], k=0.012)
    whole = union(line, ellipsoid(tuple(head), (0.100, 0.083, 0.090)), k=0.03)
    creased = lambda p: whole(p) + 0.0012 * np.sin(p[..., 2] * 150 + 2 * noise(p * 12)) * smooth(p[..., 2], 0.80, 0.55)
    neck = sculpt("neck", creased, ((-0.450, -0.470, 0.340), (-0.040, -0.140, 1.050)), 0.0044, pink)
    pieces.append((tag(neck, np.ones(len(neck.data.vertices))), 1050, ["hips"]))
    pale = material("gloss:beak", "#ffd9c0", mottled(0.92, 20), rough=0.35, coat=0.4)
    black = material("gloss:beak-tip", "#2b2526", rough=0.28, coat=0.6)
    white = material("gloss:eye-white", "#ffffff", rough=0.25, coat=0.6)
    ink = duck_colors()[2]
    root, mid, tip = head + (-0.070, -0.004, -0.018), head + (-0.134, -0.006, -0.058), head + (-0.146, -0.006, -0.150)
    beak = tube([tuple(p) for p in curve([root, head + (-0.105, -0.005, -0.030), mid, head + (-0.150, -0.006, -0.105), tip], 12)], list(np.interp(np.linspace(0, 1, 12), [0, 0.3, 0.6, 1], [0.050, 0.046, 0.036, 0.010])), k=0.012)
    split = plane(tuple(head + (-0.116, 0, -0.055)), (0.70, 0, 0.72))
    near = (tuple(head + (-0.215, -0.065, -0.185)), tuple(head + (0.0, 0.055, 0.045)))
    pieces.append((sculpt("beak", both(beak, lambda p: -split(p)), near, 0.0030, pale), 260, ["hips"]))
    pieces.append((sculpt("tip", both(grow(beak, 0.0012), split), near, 0.0030, black), 320, ["hips"]))
    for sign in (-1, 1):
        c = head + np.array([-0.012, sign * 0.074, 0.016])
        pieces.append((sculpt("white", ellipsoid(tuple(c), (0.028, 0.014, 0.030)), (tuple(c - 0.036), tuple(c + 0.036)), 0.0022, white), 90, ["hips"]))
        c = c + np.array([-0.004, sign * 0.011, 0.0])
        pieces.append((sculpt("pupil", ellipsoid(tuple(c), (0.0165, 0.008, 0.0195)), (tuple(c - 0.022), tuple(c + 0.022)), 0.0016, ink), 60, ["hips"]))
    # Duckling
    yellow, orange, ink = duck_colors()
    a = np.array(0.24)
    at, minor = ring_line(a)
    seat = at + np.array([0, -0.004, float(minor) + 0.042])
    side = np.array([1.0, 0.10, 0])
    body = union(ellipsoid(tuple(seat), (0.110, 0.076, 0.063)), cone(tuple(seat - side * 0.084 + (0, 0, 0.017)), tuple(seat - side * 0.136 + (0, 0, 0.070)), 0.036, 0.014), k=0.04)
    pieces.append((sculpt("body", body, (tuple(seat - (0.175, 0.10, 0.085)), tuple(seat + (0.135, 0.10, 0.11))), 0.0036, yellow), 420, ["hips"]))
    c = seat + np.array([-0.016, -0.072, 0.004])
    wing = union(*[cone(tuple(c + (0.034, 0, 0.002)), tuple(c + (-0.046 + 0.008 * k, -0.004, 0.026 - 0.018 * k)), 0.021, 0.011) for k in range(3)], k=0.014)
    pieces.append((sculpt("wing", wing, (tuple(c - 0.08), tuple(c + 0.08)), 0.0028, yellow), 160, ["hips"]))
    pieces += duck_face(seat + np.array([0.050, -0.016, 0.098]), 0.066, (0.42, -1.0, 0.05), yellow, orange, ink, ["hips"], happy=False, budgets=(300, 360))
    return pieces + neck_goggles()


def neck_goggles():
    """The swim goggles, pulled down to hang on his chest. Rings are worn unshaped, so this strap has
    to be made where the game settles the shirt."""
    size, middle = 0.58, vec(0, -0.236, 0.752)
    parts = goggles()[:3]

    def hang(p):
        depth = (p[:, 1] + 0.378 - 0.80 * p[:, 0] ** 2) * size
        x, z = p[:, 0] * size, (p[:, 2] - 1.122) * size
        # Bent round his chest, the top edge tipped back toward the neck.
        return np.stack([x, middle[1] + 2.7 * x ** 2 + depth + 0.22 * z, middle[2] + z], 1)
    bend([part for part, _, _ in parts], hang)
    pieces = [(part, budget, ["chest"]) for (part, _, _), budget in zip(parts, (820, 460, 120))]
    side = [(0.168, -0.130, 0.800), (0.186, -0.100, 0.822), (0.190, -0.045, 0.846), (0.172, 0.055, 0.858), (0.100, 0.140, 0.852), (0, 0.166, 0.842)]
    path = clear(curve(side + [(-x, y, z) for x, y, z in side[-2::-1]], 160), 0.005, CHEST)
    normals = gradient(CHEST, path).astype(float)
    teal = bpy.data.materials["rubber:primary"]
    pieces.append(ribbon("band", settled(path), normals, 0.030, 0.007, teal, (23, 2), ["chest"]))
    return pieces


def lab_goggles():
    """Splash goggles, pushed up: one wide window lying back on his forehead."""
    pane = Outline([(0.0, 0.044), (0.090, 0.050), (0.165, 0.042), (0.200, 0.004), (0.184, -0.042), (0.120, -0.058), (0.056, -0.050), (0.0, -0.034),
                    (-0.056, -0.050), (-0.120, -0.058), (-0.184, -0.042), (-0.200, 0.004), (-0.165, 0.042), (-0.090, 0.050)], 260, margin=0.09)
    seat = vec(0, 0, 1.318)
    hit, normal = surface(HEAD, [(0.0, -0.8, seat[2])], (0, 1, 0))
    out = normal[0].astype(float)
    up = np.cross(out, [1.0, 0, 0]) * -1
    up *= np.sign(up[2])
    turn = np.stack([np.array([1.0, 0, 0]), up, out]).astype(np.float32)
    middle = (hit[0] + out * 0.050).astype(np.float32)
    local = lambda p: (p - middle) @ turn.T
    # Bowed both ways: on a flat pane the varnish's hard highlight breaks up.
    front = lambda q: -1.05 * q[..., 0] ** 2 - 2.0 * q[..., 1] ** 2
    shape = lambda q: pane(q[..., 0], q[..., 1])
    frame = material("rubber:primary", "#35c3a4", mottled(0.88, 9), rough=0.42, coat=0.25)
    black = material("rubber:strap", "#2a3036", mottled(0.85, 9), rough=0.6)
    clear_ = glass("lens:clear", "#d4f0ee", 0.24, detail=glint, rough=0.05, coat=1.0)
    box = (tuple(middle - vec(0.30, 0.24, 0.20)), tuple(middle + vec(0.30, 0.28, 0.20)))

    def skirt(p):
        q = local(p)
        s, depth = shape(q), front(q) - q[..., 2]
        lip = np.stack([np.abs(s - 0.010) - 0.013 + 0.006, np.abs(depth) - 0.012 + 0.006], -1)
        lip = length(np.maximum(lip, 0)) + np.minimum(lip.max(-1), 0) - 0.006
        wall = both(lambda _: np.abs(s - 0.008 - 0.10 * np.clip(depth, 0, 0.10)) - 0.0070, lambda _: np.abs(depth - 0.055) - 0.060, k=0.004)(q)
        lug = both(lambda _: np.abs(q[..., 1]) - 0.026, lambda _: np.abs(np.abs(q[..., 0]) - 0.226) - 0.020, lambda _: np.abs(depth - 0.014) - 0.010, k=0.006)(q)
        return np.maximum(smin(smin(lip, wall, 0.008), lug, 0.010), 0.002 - HEAD(p))
    pieces = [(sculpt("frame", skirt, box, 0.0036, frame), 2600, ["head"])]
    window = sculpt("glass", lambda p: np.maximum(shape(local(p)) - 0.003, np.abs(front(local(p)) - local(p)[..., 2]) - 0.003), box, 0.0036, clear_)
    thin = reduce(window, 420)
    modify(thin, "WEIGHTED_NORMAL", weight=100)
    pieces.append((window, (thin,), ["head"]))
    vents = []
    for x in (-0.085, 0.0, 0.085):
        y = float(np.interp(abs(x), (0, 0.09), (0.044, 0.050))) + 0.020
        spot = np.array([x, y, front(np.array([[x, 0, 0]]))[0] - 0.040])
        vents.append(sculpt("vent", ellipsoid(tuple(middle + spot @ turn), (0.015, 0.010, 0.012)), (tuple(middle + spot @ turn - 0.02), tuple(middle + spot @ turn + 0.02)), 0.0018, black))
    pieces.append((join("vents", vents), 150, ["head"]))
    lug = [middle + np.array([s * 0.236, 0, front(np.array([[0.236, 0, 0]]))[0] - 0.014]) @ turn for s in (1, -1)]
    a = np.linspace(math.radians(74), math.radians(286), 200)
    low = 1.150
    path = np.stack([0.36 * np.sin(a), -0.32 * np.cos(a), low + (seat[2] - low) * (0.5 + 0.5 * np.cos(a)) ** 1.0], 1)
    path = clear(snap(HEAD, path.astype(np.float32), 10), 0.006).astype(float)
    normals = gradient(HEAD, path.astype(np.float32)).astype(float)
    path, normals = np.concatenate([lug[:1], path, lug[1:]]), np.concatenate([normals[:1], normals, normals[-1:]])
    make = lambda picks, sides, name: outward(sweep(name, path[picks], 0.0190, black, sides=sides, flat=0.32, normals=normals[picks]))
    pieces.append((make(np.arange(len(path)), 16, "band"), (make(np.linspace(0, len(path) - 1, 23).round().astype(int), 6, "band.low"),), ["head"]))
    return pieces


def bubble_helmet():
    """A fishbowl with a rubber collar on top, so his leaf gets some air."""
    middle, r = np.array([0, 0, 1.086]), 0.456
    ring_z, neck = 0.780, 0.072
    first, last = math.asin(neck / r), math.pi - math.acos((middle[2] - ring_z) / r)

    def bowl(u, v):
        a, t = u * TAU, first + (last - first) * v
        return np.stack([r * np.sin(t) * np.sin(a), -r * np.sin(t) * np.cos(a), r * np.cos(t)], -1) + middle
    clear_ = glass("lens:bowl", "#c4ebf3", 0.10, rough=0.04, coat=1.0)
    pieces = [cover("bowl", bowl, (120, 60), (36, 18), 0.001, clear_, ["head"], inside=False, low_rim=0)]
    base = material("gloss:primary", "#f4f5f1", mottled(0.93, 9), rough=0.30, coat=0.6)
    rubber = material("rubber:secondary", "#ff7a1c", mottled(0.88, 12), rough=0.5, coat=0.2)
    steel = material("metal:clamp", "#d8dbde", mottled(0.90, 14), rough=0.28, metal=0.7)
    a = np.linspace(0, TAU, 160, endpoint=False)
    hoop = lambda radius, z: np.stack([radius * np.sin(a), -radius * np.cos(a), np.full(160, z)], 1)
    foot = r * math.sin(last)

    def turned_ring(name, profile, mat, high=160, low=30):
        """A closed profile of (radius, height) swept round him."""
        def build(count, line, label):
            t = np.linspace(0, TAU, count, endpoint=False)
            grid = np.stack([np.stack([x * np.sin(t), -x * np.cos(t), np.full(count, z)], -1) for x, z in line])
            return outward(lattice(label, grid, mat, loop_u=True, loop_v=True))
        fine = curve(profile, 40, closed=True)
        return build(high, fine, name), (build(low, np.asarray(profile), name + ".low"),), ["head"]
    # Dished underneath, but open in the middle: collars, scarves and flowers come up through it.
    pieces.append(turned_ring("base", [(0.262, ring_z - 0.060), (foot - 0.050, ring_z - 0.056), (foot + 0.014, ring_z - 0.036), (foot + 0.032, ring_z - 0.010), (foot + 0.022, ring_z + 0.012), (foot - 0.004, ring_z + 0.022), (foot - 0.030, ring_z - 0.006), (0.262, ring_z - 0.046)], base))
    pieces.append(turned_ring("seal", [(foot + 0.008, ring_z + 0.010), (foot + 0.024, ring_z + 0.012), (foot + 0.022, ring_z + 0.030), (foot + 0.004, ring_z + 0.032)], rubber))
    top = middle[2] + r * math.cos(first)
    pieces.append(turned_ring("gasket", [(neck + 0.026, top - 0.014), (neck + 0.012, top + 0.004), (neck + 0.004, top + 0.026), (neck - 0.010, top + 0.028), (neck - 0.014, top + 0.004), (neck - 0.004, top - 0.016)], rubber, 120, 20))
    band = turned_ring("clamp", [(neck + 0.004, top + 0.006), (neck + 0.0155, top + 0.005), (neck + 0.0125, top + 0.018), (neck + 0.002, top + 0.018)], steel, 120, 20)
    screw = np.array([-(neck + 0.016) * math.sin(0.6), -(neck + 0.016) * math.cos(0.6), top + 0.012])
    pieces.append(band)
    pieces.append((sculpt("screw", union(ellipsoid(tuple(screw), (0.014, 0.010, 0.010)), cone(tuple(screw), tuple(screw + (-0.020, 0.010, 0)), 0.006, 0.006), k=0.003), (tuple(screw - 0.035), tuple(screw + 0.035)), 0.0020, steel), 70, ["head"]))
    # Two latches hold the ring to the suit.
    for sign in (1, -1):
        spot = np.array([sign * (foot + 0.026) * math.sin(0.95), -(foot + 0.026) * math.cos(0.95), ring_z - 0.006])
        pieces.append((sculpt("latch", box_round(spot, sign), (tuple(spot - 0.05), tuple(spot + 0.05)), 0.0026, rubber), 110, ["head"]))
    return pieces


def box_round(spot, sign):
    turn = rotation(z=sign * math.degrees(0.95)).astype(np.float32)
    shape = box((0, 0, 0), (0.024, 0.013, 0.020), 0.007)
    return lambda p: shape((p - spot.astype(np.float32)) @ turn)


TARGETS = {
    "bubble-helmet": lambda: publish("bubble-helmet", bubble_helmet(), 512, (24, 12)),
    "lab-goggles": lambda: publish("lab-goggles", lab_goggles(), 512, (20, 14)),
    "leaf-cap": lambda: publish("leaf-cap", leaf_cap(), 512, (24, 22)),
    "propeller-beanie": lambda: publish("propeller-beanie", propeller_beanie(), 512, (24, 14)),
    "snorkel": lambda: publish("snorkel", snorkel(), 512, (-30, 10)),
    "palm-tree-hat": lambda: publish("palm-tree-hat", palm_tree_hat(), 512, (24, 12)),
    "seed-freckles": lambda: publish("seed-freckles", freckles(), 256, finish=on_his_face(finish)),
    "blush": lambda: publish("blush", blush(), finish=on_his_face(lambda name, pairs, size: [low for _, low in pairs])),
    "peel-goatee": lambda: publish("peel-goatee", peel_goatee(), 512, (24, 4)),
    "flower-lei": lambda: publish("flower-lei", flower_lei(), 512, (0, 24)),
    "shell-necklace": lambda: publish("shell-necklace", shell_necklace(), 512, (0, 24)),
    "least-wake-lanyard": lambda: publish("least-wake-lanyard", lanyard(), 512, (10, 14)),
    "red-bandana": lambda: publish("red-bandana", red_bandana(), 512, (10, 14)),
    "bow-tie": lambda: publish("bow-tie", bow_tie(), 512, (10, 8)),
    "duck-ring": lambda: publish("duck-ring", duck_ring(), 512, (30, 24)),
    "flamingo-ring": lambda: publish("flamingo-ring", flamingo_ring(), 768, (-16, 14)),
    "star-shades": lambda: publish("star-shades", star_shades(), 512, (18, 8)),
    "heart-shades": lambda: publish("heart-shades", heart_shades(), 512, (18, 8)),
    "goggles": lambda: publish("goggles", goggles(), 512, (18, 10)),
    "snorkel-mask": lambda: publish("snorkel-mask", snorkel_mask(), 512, (18, 10)),
    "monocle": lambda: publish("monocle", monocle(), 512, (24, 6)),
    "safety-glasses": lambda: publish("safety-glasses", safety_glasses(), 512, (24, 10)),
    "eyepatch": lambda: publish("eyepatch", eyepatch(), 512, (20, 8)),
    "curly-mustache": lambda: publish("curly-mustache", curly_mustache(), 832, (0, 4)),
    "handlebar-mustache": lambda: publish("handlebar-mustache", handlebar_mustache(), 832, (0, 4)),
    "sunglasses": lambda: publish("sunglasses", sunglasses(), 512, (18, 8)),
    "cowboy-hat": lambda: publish("cowboy-hat", cowboy_hat(), 832, (24, 12)),
    "cedar-ranger-cap": lambda: publish("cedar-ranger-cap", ranger_cap(), 512, (-24, 12)),
    "visor": lambda: publish("visor", visor(), 512, (24, 16)),
    "bucket-hat": lambda: publish("bucket-hat", bucket_hat(), 512, (24, 14)),
    "pirate-bandana": lambda: publish("pirate-bandana", pirate_bandana(), 512, (14, 8)),
    "traffic-cone": lambda: publish("traffic-cone", traffic_cone(), 512, (20, 12)),
    "robot-helmet": lambda: publish("robot-helmet", robot_helmet(), 1024, (24, 12)),
}
