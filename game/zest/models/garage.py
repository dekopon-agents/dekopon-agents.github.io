"""The turntable Deke tries clothes on."""
from propkit import *


def planked(axis, pitch, light="#dfae74", dark="#8a5630", amount=0.55):
    """Give every board of a floor its own shade."""
    def pick(n):
        value = n("ShaderNodeSeparateXYZ", {0: n("ShaderNodeTexCoord").outputs["Object"]}).outputs[axis]
        return n("ShaderNodeTexWhiteNoise", {"W": n.math("FLOOR", n.math("DIVIDE", value, pitch))}, noise_dimensions="1D").outputs[0]
    return [over(lambda n: n.math("MULTIPLY", remap(n, pick(n), 0.45, 1.0), amount), light), over(lambda n: n.math("MULTIPLY", remap(n, pick(n), 0.55, 0.0), amount), dark)]


def turntable(atlas):
    pitch, inner, outer, deep = 0.190, 0.892, 0.950, 0.165
    boards = [box((0, (i + 0.5) * pitch, -0.020), (1.0, pitch / 2 - 0.0035, 0.020), 0.007) for i in range(-6, 6)]
    floor = both(union(*boards, box((0, 0, -0.030), (1, 1, 0.022))), cylinder((0, 0, 0), inner, 0.2), k=0.0)
    grain = dict(stretch=(0.10, 1, 1))
    timber = paint("wood:boards", "#c47d44", *planked(1, pitch, "#dc9c5c", "#a4622f", 0.45), over(cloud(9, 0.42, 0.68, detail=3.0, warp=1.0, amount=0.50, **grain), "#a05f2f"), over(cloud(24, 0.52, 0.70, amount=0.45, **grain), "#e0a263"),
                   over(cloud(40, 0.56, 0.70, amount=0.40, **grain), "#7d4a24"), over(edge(0.488, 0.43, 0.95), "#3a1f0f"), over(edge(0.515, 0.57, 0.55), "#eabd84"), rough=0.42, bump=fibres(0, 16, 0.006, 0.08))
    high = sculpt("boards", floor, ((-0.88, -0.88, -0.05), (0.88, 0.88, 0.012)), 0.0052, timber)
    ring = np.arange(56) * 2 * math.pi / 56
    top = add("boards.low", [(0, 0, 0), *[(math.cos(a) * inner * 1.002, math.sin(a) * inner * 1.002, 0) for a in ring]], [(0, i + 1, (i + 1) % 56 + 1) for i in range(56)], timber)
    atlas.part("turntable", high, top, 1.3)
    rim = paint("gloss:rim", "#23837d", over(cloud(3, 0.42, 0.68, amount=0.45), "#2f958d"), over(rising(-0.06, -0.165, amount=0.60), "#145955"), over(edge(0.512, 0.55, 0.6), "#74c2b4"), over(rising(-0.012, 0.012, amount=0.45), "#4aa79c"), over(edge(0.488, 0.44, 0.7), "#074a52"), rough=0.26, coat=0.7, bump=grit(60, 0.0016, 2.0))
    profile = rounded([(0.0, -deep), (outer - 0.030, -deep), (outer - 0.006, -0.140), (outer, -0.105), (outer, -0.002), (outer - 0.018, 0.012), (inner + 0.008, 0.012), (inner - 0.004, 0.002), (inner - 0.004, -0.03)], [0, 0.02, 0.012, 0.02, 0.016, 0.010, 0.010, 0.004, 0], 7)
    lights = 6
    half = math.radians(12.5)

    body = lathe("rim", profile, rim, 360)
    low = lathe("rim.low", thin(profile[1:], 0.004), rim, 56)
    glow = paint("glow:bars", "#ffc65a", over(lambda n: remap(n, n.math("ABSOLUTE", n.math("ADD", n("ShaderNodeSeparateXYZ", {0: n("ShaderNodeTexCoord").outputs["Object"]}).outputs[2], 0.068)), 0.025, 0.008), "#fff0b8"), rough=0.2, glow=2.0)
    bezel = paint("gloss:bezel", "#0c6b70", over(edge(0.515, 0.57, 0.5), "#3fb5b0"), rough=0.3)
    frames = []
    for i in range(lights):
        middle = math.radians(30 + i * 360 / lights)

        def strip(name, wide, tall, lift, bulge, mat, columns, rows):
            a, z = np.meshgrid(np.linspace(-wide, wide, columns), np.linspace(-1, 1, rows))
            soft = (1 - np.abs(z) ** 6) * (1 - np.abs(a / wide) ** 12)
            r = outer + lift + bulge * soft
            return sheet(name, np.stack([np.cos(a + middle) * r, np.sin(a + middle) * r, -0.066 + z * tall], -1), mat)
        frames.append(strip("bezel", half * 1.10, 0.035, -0.002, 0.008, bezel, 60, 16))
        atlas.part("turntable", strip("bar", half * 0.98, 0.0245, 0.0045, 0.009, glow, 60, 20), strip("bar.low", half * 0.96, 0.0235, 0.0095, 0.0035, glow, 7, 3), 1.0)
    atlas.part("turntable", [body, *frames], low, 0.9)
    atlas.after("turntable", lambda: atlas.prop("turntable", "turntable"))


MAKERS = {"turntable": (turntable, None)}
