"""The Sunset Zest set: lighthouse, launch ramp and strings of bulbs."""
from propkit import *


def bands(edges, axis=2):
    """1 inside each (low, high) span."""
    def mask(n):
        z = n("ShaderNodeSeparateXYZ", {0: n("ShaderNodeTexCoord").outputs["Object"]}).outputs[axis]
        total = None
        for low, high in edges:
            inside = n.math("LESS_THAN", n.math("ABSOLUTE", n.math("SUBTRACT", z, (low + high) / 2)), (high - low) / 2)
            total = inside if total is None else n.math("ADD", total, inside)
        return total
    return mask


def lighthouse(atlas):
    """10.6 m to the top of the lamp, which is a slice of citrus facing -y and +y."""
    red = "#cf3a2a"
    wall = paint("stone:tower", "#f6e8d6", over(bands([(-0.2, 1.65), (3.05, 4.45), (5.85, 7.0)]), red), over(cloud(1.6, 0.40, 0.66, (1, 1, 0.4), warp=0.7, amount=0.35), "#b98f78"), over(cloud(7, 0.54, 0.70, (1, 1, 0.5), amount=0.30), "#8d5f4e"),
                 over(edge(0.488, 0.44, 0.7), "#6d3a2c"), over(rising(0.9, 0.0, amount=0.40), "#7b4638"), rough=0.62, bump=grit(5, 0.03, 5.0))
    trim = paint("stone:trim", "#d65432", over(cloud(3, 0.42, 0.68, amount=0.5), "#b93c24"), over(edge(0.515, 0.57, 0.6), "#f49a68"), over(edge(0.488, 0.44, 0.8), "#5e2015"), rough=0.5, bump=grit(8, 0.02, 4.0))
    girth = lambda z: np.interp(z, [0, 0.5, 7.0], [2.10, 1.98, 1.30])
    rings = np.concatenate([[-0.6], np.linspace(0, 7.0, 90)])
    seam = lambda z: sum(0.045 * math.exp(-((z - s) / 0.030) ** 2) for s in (1.65, 3.05, 4.45, 5.85))
    high = [lathe("tower", [(girth(max(z, 0)) - seam(z), z) for z in rings], wall, 200)]
    dark = paint("stone:window", "#3a2a2c", rough=0.3)
    # Flat joinery has to follow the taper or its top stands clear of the wall.
    leaning = lambda level: lambda p: p + np.stack([0 * p[:, 0], 0.104 * (p[:, 2] - level), 0 * p[:, 0]], 1)
    for turn, z in ((-90, 5.10), (-62, 2.35), (90, 5.10), (120, 2.35), (0, 3.7), (180, 3.7)):
        r = girth(z)
        for grow_by, mat, lift in ((0.10, trim, 0.05), (0.0, dark, 0.07)):
            arch_line = [(math.cos(a) * (0.24 + grow_by), z + 0.22 + math.sin(a) * (0.24 + grow_by)) for a in np.linspace(0, math.pi, 16)] + [(-0.24 - grow_by, z - 0.34 - grow_by), (0.24 + grow_by, z - 0.34 - grow_by)]
            pane = sculpt("window", plate(drawn(arch_line, 90, 0.2, 160), 0.05, 0.02), ((-0.42, -0.08, z - 0.55), (0.42, 0.08, z + 0.65)), 0.02, mat)
            high.append(moved(pane, then(at(y=-lift), leaning(z), around(r, turn))))
    door = drawn([(0.50, 0.0), (0.50, 1.25), (0.35, 1.62), (0.0, 1.80), (-0.35, 1.62), (-0.50, 1.25), (-0.50, 0.0), (0.0, -0.02)], 90, 0.3, 160)
    timber = wood("stone:door", "#8d5630", "#54301a", "#c08a56", scale=4, depth=0.02)
    high.append(moved(sculpt("frame", plate(lambda q: door(q) - 0.14, 0.09, 0.03), ((-0.75, -0.12, -0.2), (0.75, 0.12, 2.05)), 0.024, trim), then(leaning(0.35), around(2.0))))
    high.append(moved(sculpt("door", plate(door, 0.05, 0.02), ((-0.6, -0.08, -0.1), (0.6, 0.08, 1.9)), 0.02, timber), then(at(y=-0.05), leaning(0.35), around(2.0))))
    atlas.part("lighthouse", high, lathe("tower.low", [(girth(max(z, 0)), z) for z in (-0.6, 0.0, 0.5, 2.4, 4.7, 7.0)], wall, 26), 0.62)
    crown = rounded([(1.28, 6.85), (1.50, 7.00), (1.74, 7.10), (1.76, 7.45), (1.60, 7.52), (1.10, 7.54), (1.02, 7.60), (1.02, 7.86), (0.0, 7.88)], [0, 0.05, 0.08, 0.08, 0.05, 0.04, 0.03, 0.06, 0], 6)
    atlas.part("lighthouse", *spun("gallery", crown, trim, 26, 0.03), 0.55)
    # The lamp: a wheel of citrus standing on its rim.
    body = lambda p: plate(lambda q: np.hypot(q[..., 0], q[..., 1]) - 1.42, 0.27, 0.16)(p)
    rind = paint("glow:lamp-rind", "#ff9a12", over(cloud(3, 0.42, 0.68, amount=0.45), "#ffb52e"), rough=0.3, glow=0.9)
    white = paint("glow:lamp-pith", "#ffe79a", rough=0.3, glow=0.9)
    middle = lambda n: remap(n, n("ShaderNodeVectorMath", {0: n("ShaderNodeTexCoord").outputs["Object"]}, operation="LENGTH").outputs["Value"], 1.25, 0.15)
    pulp = paint("glow:lamp-juice", "#ffad1a", over(cloud(5, 0.42, 0.62, warp=0.8, amount=0.55), "#ffc940"), over(middle, "#ffe07a"), rough=0.2, glow=0.9)
    high = []
    for toward in ((0, 1, 0), (0, -1, 0)):
        high += slices("round", flat_place((0, 0, 0), 1.42, toward, back=1.0), body, 10, 1.2, 0.10, juicy=pulp, white=white)
    solid(atlas, "lamp", body, ((-1.5, -0.35, -1.5), (1.5, 0.35, 1.5)), 0.022, rind, 460, *high, weight=1.0)
    atlas.after("lighthouse", lambda: atlas.prop("lighthouse", "lighthouse", ("lamp", at(z=9.16))))


RAMP = (5.0, 8.0, 1.9)


def slice_ramp(atlas):
    """Rides up from +y to the lip at -y. The deck is a flat slope from z -0.15 to 1.9."""
    wide, long, tall = RAMP
    low_end, high_end = np.array([long / 2, -0.15]), np.array([-long / 2, tall])
    slope = lambda y: np.interp(-y, [-long / 2, long / 2], [low_end[1], high_end[1]])
    drop = math.atan2(tall + 0.15, long)
    up = np.array([0, math.sin(drop), math.cos(drop)])
    deck = lambda p: (p - vec(0, high_end[0], high_end[1])) @ up.astype(np.float32)
    cream = paint("gloss:deck", "#fff0d0", over(cloud(1.5, 0.42, 0.68, amount=0.35), "#f0d7a4"), over(edge(0.488, 0.44, 0.6), "#c69a5c"), over(edge(0.515, 0.57, 0.5), "#fffbf0"), rough=0.24, coat=0.7)
    slab = both(box((0, 0, 0.6), (wide / 2, long / 2, 3.0), 0.05), deck, lambda p: -deck(p) - 0.16, k=0.05)
    white, wet = pith("ramp-pith", "#fffaea"), juice(3.2, "ramp-juice")
    # The fan opens down the ramp from a core below an orange panel that fills the way to the lip.
    along_deck = np.array([0, math.cos(drop), -math.sin(drop)])

    def place(points):
        centre = np.array([0, high_end[0] + 2.65, 0]) + np.array([0, 0, slope(high_end[0] + 2.65)])
        origins = centre + points[:, :1] * np.array([2.18, 0, 0]) - (points[:, 1:2] + 0.12) * -along_deck * 4.5 + up * 1.0
        return origins, -up

    def panel(points):
        """Points across the deck and down from the lip."""
        y = high_end[0] + points[:, 1]
        return np.stack([points[:, 0], y, slope(y)], 1) + up * 1.0, -up
    corners = ((1.98, 2.10, 0), (-1.98, 2.10, 90), (-1.98, 0.55, 180), (1.98, 0.55, 270))
    patch = np.array([(x + 0.20 * math.cos(math.radians(a)), y + 0.20 * math.sin(math.radians(a))) for x, y, start in corners for a in np.linspace(start, start + 90, 8)])
    patch = np.concatenate([np.linspace(a, b, 12, endpoint=False) for a, b in zip(patch, np.roll(patch, -1, 0))])
    high = slices("half", place, slab, 4, 1.1, 0.045, rind=wet, juicy=wet, white=white, lift=1.0) + [lay("panel", patch, panel, slab, wet, 0.030, 0.012)]
    solid(atlas, "ramp-deck", slab, ((-wide / 2 - 0.1, -long / 2 - 0.1, -0.5), (wide / 2 + 0.1, long / 2 + 0.1, 2.1)), 0.038, cream, 420, *high, weight=0.62)
    teal = paint("gloss:hull", "#12a09c", over(cloud(1.6, 0.42, 0.68, (1, 1, 0.3), amount=0.5), "#26bdb4"), over(cloud(5, 0.54, 0.70, (1.5, 1.5, 0.12), amount=0.45), "#0a7478"), over(edge(0.488, 0.44, 0.9), "#054a50"), over(edge(0.515, 0.57, 0.5), "#66dcd0"), over(rising(0.15, -0.35, amount=0.5), "#075a62"), rough=0.32, coat=0.5, bump=fibres(2, 3.0, 0.02))
    planks = lambda p: 0.022 * np.exp(-(((p[..., 1] / 0.62 + 0.5) % 1.0 - 0.5) / 0.035) ** 2)
    planks_back = lambda p: 0.022 * np.exp(-(((p[..., 0] / 0.62 + 0.5) % 1.0 - 0.5) / 0.035) ** 2)
    body = both(box((0, 0.05, 0.6), (wide / 2 - 0.10, long / 2 - 0.12, 3.0), 0.03), lambda p: deck(p) + 0.10, plane((0, 0, -0.55), (0, 0, -1)), k=0.02)
    hull = lambda p: body(p) + np.where(np.abs(p[..., 0]) > wide / 2 - 0.25, planks(p), planks_back(p))
    solid(atlas, "ramp-hull", hull, ((-wide / 2 - 0.1, -long / 2 - 0.1, -0.65), (wide / 2 + 0.1, long / 2 + 0.1, 2.0)), 0.036, teal, 160, weight=0.5)
    # A round bumper runs along the lip and down both edges.
    lip = curve([(-wide / 2, long / 2 - 0.3, slope(long / 2 - 0.3)), (-wide / 2, 0, slope(0)), (-wide / 2, -long / 2 + 0.12, slope(-long / 2 + 0.12)), (-wide / 2 + 0.12, -long / 2, tall),
                 (0, -long / 2, tall), (wide / 2 - 0.12, -long / 2, tall), (wide / 2, -long / 2 + 0.12, slope(-long / 2 + 0.12)), (wide / 2, 0, slope(0)), (wide / 2, long / 2 - 0.3, slope(long / 2 - 0.3))], 160)
    rail = paint("gloss:bumper", "#1bb3ab", over(cloud(2, 0.42, 0.68, amount=0.4), "#3fcfc2"), rough=0.26, coat=0.7)
    lip[:, 2] -= 0.075
    atlas.part("ramp-hull", sweep("bumper", lip, 0.105, rail, sides=20), sweep("bumper.low", thin(lip, 0.02), 0.108, rail, sides=6), 0.4)
    atlas.after("slice-ramp", lambda: atlas.prop("slice-ramp", "ramp-deck", "ramp-hull"))


def string_lights(atlas):
    """One 5 m span of warm bulbs from the origin along +x, and a pole to hang it from."""
    wire = paint("rubber:wire", "#3b3029", rough=0.6)
    cap = paint("rubber:socket", "#4a3b30", over(edge(0.515, 0.57, 0.5), "#8b7460"), rough=0.5)
    bulb = paint("glow:bulb", "#ffa935", over(facing(-0.9, 0.3, amount=0.6), "#ffe28c"), rough=0.15, glow=0.9)
    cord = sag((0, 0, 0), (5.0, 0, 0), 0.45, 41)
    atlas.part("wire", sweep("wire", cord, 0.011, wire, sides=8), sweep("wire.low", cord[::4], 0.013, wire, sides=3), 0.4)
    atlas.part("bulb", *spun("socket", rounded([(0.0, 0.0), (0.026, 0.0), (0.030, -0.055), (0.0, -0.056)][::-1], 0.006), cap, 7, 0.003), 0.8)
    globe = [(0.0, -0.205), (0.030, -0.198), (0.056, -0.172), (0.064, -0.135), (0.050, -0.090), (0.028, -0.055), (0.0, -0.050)]
    atlas.part("bulb", lathe("bulb", curve(np.array([(r, 0, z) for r, z in globe]), 40)[:, [0, 2]].clip([0, -1], [1, 1]), bulb, 40), lathe("bulb.low", globe, bulb, 8), 1.0)
    timber = wood("wood:lamp-pole", "#8a5a36", "#4f2e1a", "#c08d5a", scale=6)
    atlas.part("string-pole", *spun("string-pole", rounded([(0.085, -0.35), (0.075, 0.5), (0.060, 3.55), (0.085, 3.58), (0.085, 3.66), (0.0, 3.72)], 0.02), timber, 8, 0.006), 0.6)

    def together():
        pieces = ["wire"]
        for i in range(10):
            t = (i + 0.5) / 10
            pieces.append(("bulb", at(t * 5.0, 0, -0.45 * 4 * t * (1 - t) + 0.008, rot=(5 * math.sin(i * 2.1), 6 * math.sin(i * 1.3), 0))))
        atlas.prop("string-lights", *pieces)
        atlas.prop("string-pole", "string-pole")
    atlas.after("string-lights", together)


MAKERS = {"lighthouse": (lighthouse, None), "ramp": (slice_ramp, None), "lights": (string_lights, None)}
