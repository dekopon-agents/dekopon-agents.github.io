"""Sunny Side Up's own set: a pleasure pier on iron legs, what stands on it, the huts along the front, and kites."""
from propkit import *

BAY, WIDE, DECK = 10.0, 6.4, 5.6


def iron(name="gloss:iron", color="#f7f3ea", shade="#cfd8de", weed=False):
    layers = [over(cloud(1.2, 0.45, 0.68, (1, 1, 0.3), amount=0.35), shade), over(edge(0.515, 0.57, 0.6), "#ffffff"), over(edge(0.488, 0.44, 0.75), "#93a7b4")]
    if weed:
        layers += [over(both_masks(rising(1.45, 0.75), cloud(3.0, 0.30, 0.52, (1, 1, 0.35), warp=0.5)), "#5f7a2c"), over(both_masks(rising(0.95, 0.35), cloud(5.0, 0.36, 0.56, (1, 1, 0.3), warp=0.5)), "#3c5520"), over(both_masks(rising(1.55, 1.1), cloud(11, 0.56, 0.62)), "#e8dcc0")]
    return paint(name, color, *layers, rough=0.36, coat=0.4)


def ring(path, radius, mat, fine, low, sides=4):
    """A bent iron bar as a (high, low) pair; both follow the same function of 0..1."""
    points = lambda count: np.array([path(t) for t in np.linspace(0, 1, count)], dtype=float)
    return sweep("bar", points(fine), radius, mat, sides=12), sweep("bar.low", points(low), radius * 1.06, mat, sides=sides)


def bars(atlas):
    """Leg, bracket, baluster and rail, from which the pier's bays are put together."""
    white = iron()
    leg = rounded([(0.0, -3.4), (0.40, -3.4), (0.40, 0.3), (0.36, 0.6), (0.33, 3.9), (0.42, 4.0), (0.42, 4.12), (0.34, 4.2), (0.40, 4.75), (0.56, 5.0), (0.56, 5.16), (0.0, 5.18)], 0.05)
    fluted = lathe("leg", leg, iron("gloss:leg", weed=True), 96)
    atlas.part("leg", fluted, lathe("leg.low", thin(leg, 0.02), fluted.data.materials[0], 10), 1.6)
    rng = np.random.default_rng(4)
    shells = [moved(sculpt("shell", ellipsoid((0, 0, 0), (0.07, 0.07, 0.06)), ((-0.1,) * 3, (0.1,) * 3), 0.02, paint("stone:shell", "#efe4cc", over(facing(0.6, 0.95), "#8a7a5c"), rough=0.8)),
                    at(math.cos(a) * 0.40, math.sin(a) * 0.40, z, scale=s)) for a, z, s in zip(rng.uniform(0, 6.28, 40), rng.uniform(0.25, 1.5, 40), rng.uniform(0.6, 1.35, 40))]
    key, high, low, weight = atlas.pairs.pop()
    atlas.part(key, [high, *shells], low, weight)
    quarter = lambda t: (1.75 * (1 - math.cos(t * math.pi / 2)) + 0.34, 0, 3.75 + 1.60 * math.sin(t * math.pi / 2))
    atlas.part("bracket", *ring(quarter, 0.085, white, 40, 6), 0.5)
    for x, z, r in ((0.72, 5.02, 0.29), (1.30, 5.26, 0.15), (0.50, 4.52, 0.13)):
        atlas.part("bracket", *ring(lambda t, x=x, z=z, r=r: (x + r * math.cos(t * 2 * math.pi), 0, z + r * math.sin(t * 2 * math.pi)), 0.042, white, 40, 9, 3), 0.35)
    post = rounded([(0.0, 0.0), (0.13, 0.0), (0.13, 0.16), (0.075, 0.22), (0.075, 0.92), (0.12, 0.98), (0.12, 1.06), (0.05, 1.10), (0.13, 1.20), (0.14, 1.28), (0.10, 1.38), (0.0, 1.42)], 0.03)
    atlas.part("rail-post", *spun("rail-post", post, white, 8, 0.012), 0.6)
    # A bay of railing is 2.5 m along y with three hoops in it.
    for i in range(3):
        y = (i + 0.5) * 2.5 / 3
        atlas.part("railing", *ring(lambda t, y=y: (0, y + 0.36 * math.cos(t * 2 * math.pi), 0.52 + 0.36 * math.sin(t * 2 * math.pi)), 0.030, white, 48, 11, 3), 0.35)
    for z, r in ((0.12, 0.035), (0.98, 0.060)):
        line = [(0, 0, z), (0, 2.5, z)]
        atlas.part("railing", sweep("rail", line, r, white, sides=16), sweep("rail.low", line, r * 1.05, white, sides=4), 0.35)


def boards(atlas):
    """Two metres of board in each colour of the front, laid along z like the ones at the camp."""
    from camp import painted
    looks = {"deck": wood("wood:deck", "#c79a66", "#8a6440", "#ecc794", scale=5, depth=0.010), "white": painted("prom-white", "#fbf6ea", "#d5cdb9", "#ffffff"), "pink": painted("prom-pink", "#f77fb0", "#cf5688", "#ffb0cf"),
             "blue": painted("prom-blue", "#4fb4e6", "#2f86bb", "#93d6f6"), "sun": painted("prom-sun", "#ffcf45", "#dba01f", "#ffe58c")}
    for name, mat in looks.items():
        shape = warp(box((0, 0, 1.0), (0.100, 0.022, 1.0), 0.012), 0.004, 5, len(name))
        high = sculpt(f"board-{name}", shape, ((-0.12, -0.04, -0.02), (0.12, 0.04, 2.02)), 0.011, mat)
        low = add(f"board-{name}.low", [(x, y, z) for z in (0, 2.0) for x, y in ((-0.1, -0.022), (0.1, -0.022), (0.1, 0.022), (-0.1, 0.022))], [(0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7), (4, 5, 6, 7), (3, 2, 1, 0)], mat)
        atlas.part(f"board-{name}", high, low, 0.6)


def pier_bay(atlas):
    """Ten metres of pier along y from the origin, 6.4 m wide, its deck 5.6 m above the waterline. The legs stand at its near end."""
    from camp import stick

    def together():
        half = WIDE / 2 - 0.55
        pieces = []
        for side in (1, -1):
            pieces.append(("leg", at(side * half, 0, 0)))
            for turn in (90, -90):
                pieces.append(("bracket", at(side * half, 0, 0, rot=(0, 0, turn))))
            pieces.append(("bracket", at(side * half, 0, 0, rot=(0, 0, 180 if side > 0 else 0))))
            for i in range(4):
                pieces += [("railing", at(side * (WIDE / 2 - 0.12), i * 2.5, DECK)), ("rail-post", at(side * (WIDE / 2 - 0.12), i * 2.5, DECK))]
            pieces.append(stick((side * (WIDE / 2 - 0.02), 0, DECK - 0.24), (side * (WIDE / 2 - 0.02), BAY, DECK - 0.24), "board-white", 2.2, 3.0, (1, 0, 0)))
            pieces.append(stick((side * half, 0, DECK - 0.24), (side * half, BAY, DECK - 0.24), "board-deck", 1.4, 6.0))
        pieces += [stick((-WIDE / 2, y, DECK - 0.03), (WIDE / 2, y, DECK - 0.03), "board-deck", 3.05, 1.6) for y in np.arange(16) * BAY / 16 + BAY / 32]
        pieces += [stick((-half, y, DECK - 0.24), (half, y, DECK - 0.24), "board-deck", 1.4, 6.0) for y in (0.0, BAY / 2)]
        atlas.prop("pier-bay", *pieces)
        atlas.far("pier-bay", 420)
    atlas.after("pier-bay", together)


def angle_of(p):
    return np.arctan2(p[:, 1], p[:, 0])


def pavilion(atlas):
    """A round hall under a blue dome, 11 m across. Its foot is the origin."""
    count = 14
    wall_line = rounded([(5.5, 0.0), (5.5, 0.5), (5.25, 0.6), (5.25, 4.2), (5.7, 4.45), (5.7, 4.75), (5.15, 4.9)], 0.05)
    fine = lambda line, sides: lathe("hall", curve(np.array([(r, 0, z) for r, z in line]), 150)[:, [0, 2]], None, sides)

    def windows(p):
        a = (angle_of(p) / (2 * math.pi) * count) % 1 - 0.5
        x, z = a * 2 * math.pi / count * 5.25, p[:, 2]
        arch_ = np.where(z > 2.7, np.hypot(x, z - 2.7), np.abs(x)) - 0.62
        inside = (arch_ < 0) & (z > 1.0)
        frame = (np.abs(arch_) < 0.10) & (z > 0.9) | inside & ((np.abs(x) < 0.05) | (np.abs(z - 1.9) < 0.05) | (np.abs(z - 2.7) < 0.05)) | (np.abs(z - 0.95) < 0.09) & (np.abs(x) < 0.74)
        column = np.abs(np.abs(a) - 0.5) * 2 * math.pi / count * 5.25 < 0.16
        return inside & ~frame, frame | column | (z > 4.1) | (z < 0.55)
    cream = paint("gloss:hall", "#ffe9bd", over(tone(1, 0.4, 0.6), "#fffdf5"), over(tone(0, 0.4, 0.6), "#2f8fc4"), over(both_masks(tone(0, 0.4, 0.6), cloud(1.3, 0.45, 0.6)), "#8fd3ee"), over(edge(0.488, 0.44, 0.6), "#c9a86a"), rough=0.4, coat=0.3)
    high = fine(wall_line, 700)
    high.data.materials.append(cream)
    toned(high, *[m.astype(np.float32) for m in windows(points_of(high))])
    atlas.part("pavilion", high, lathe("hall.low", thin(wall_line, 0.05), cream, 28), 1.6)
    dome_line = [(5.2, 4.85), (5.25, 5.3), (4.95, 6.4), (4.2, 7.5), (3.0, 8.35), (1.6, 8.85), (0.75, 9.0)]
    blue = paint("gloss:dome", "#2fa3c9", over(tone(0, 0.4, 0.6), "#fff6dc"), over(cloud(0.9, 0.45, 0.7, amount=0.35), "#58c3dd"), over(facing(0.6, 1.0, amount=0.3), "#8adbe8"), rough=0.28, coat=0.6)
    high = fine(dome_line, 560)
    high.data.materials.append(blue)
    toned(high, (np.abs((angle_of(points_of(high)) / (2 * math.pi) * count) % 1 - 0.5) * 2 * math.pi / count * np.hypot(*points_of(high)[:, :2].T) < 0.12).astype(np.float32))
    atlas.part("pavilion", high, lathe("dome.low", dome_line, blue, 28), 1.3)
    gold = paint("gloss:finial", "#ffc22e", over(edge(0.515, 0.57, 0.5), "#ffeaa0"), over(edge(0.488, 0.44, 0.8), "#b5790c"), rough=0.25, coat=0.6)
    white = iron("gloss:cupola")
    atlas.part("pavilion", *spun("cupola", rounded([(0.95, 8.9), (0.95, 9.1), (0.7, 9.2), (0.7, 10.2), (1.0, 10.35), (1.0, 10.5), (0.55, 10.6)], 0.04), white, 12, 0.02), 0.6)
    atlas.part("pavilion", *spun("finial", rounded([(0.8, 10.5), (0.85, 10.8), (0.45, 11.4), (0.12, 11.8), (0.12, 12.0), (0.28, 12.2), (0.28, 12.35), (0.06, 12.6), (0.0, 13.6)], 0.05), gold, 10, 0.02), 0.5)
    atlas.after("pavilion", lambda: (atlas.prop("pavilion", "pavilion"), atlas.far("pavilion", 420)))


def helter(atlas):
    """A striped tower with a slide wound round it, 15 m high."""
    count = 14
    line = [(2.7, 0.0), (2.55, 1.0), (1.75, 9.6), (1.75, 9.9)]
    candy = paint("gloss:candy", "#fff4ea", over(tone(0, 0.4, 0.6), "#f0567f"), over(cloud(1.2, 0.45, 0.7, amount=0.25), "#ffd0d8", "MULTIPLY"), over(edge(0.488, 0.44, 0.6), "#b8506a"), rough=0.38, coat=0.4)
    high = lathe("helter", curve(np.array([(r, 0, z) for r, z in line]), 60)[:, [0, 2]], candy, 560)
    toned(high, ((angle_of(points_of(high)) / (2 * math.pi) * count) % 1 < 0.5).astype(np.float32))
    atlas.part("helter-skelter", high, lathe("helter.low", line, candy, 16), 1.3)
    white = iron("gloss:helter-trim")
    atlas.part("helter-skelter", *spun("gallery", rounded([(1.75, 9.8), (2.35, 10.0), (2.35, 10.25), (1.55, 10.3), (1.55, 11.7), (2.3, 11.8), (2.3, 11.95), (1.7, 12.0)], 0.04), white, 14, 0.02), 0.7)
    cone_line = [(2.2, 11.9), (2.05, 12.3), (0.9, 14.0), (0.14, 15.0), (0.0, 15.1)]
    high = lathe("cap", curve(np.array([(r, 0, z) for r, z in cone_line]), 60)[:, [0, 2]].clip([0, 0], None), candy, 560)
    toned(high, ((angle_of(points_of(high)) / (2 * math.pi) * count) % 1 < 0.5).astype(np.float32))
    atlas.part("helter-skelter", high, lathe("cap.low", cone_line, candy, 14), 0.7)
    gold = paint("gloss:helter-ball", "#ffc22e", over(edge(0.515, 0.57, 0.5), "#ffeaa0"), rough=0.25, coat=0.6)
    atlas.part("helter-skelter", *spun("ball", [(0.0, 14.9), (0.3, 15.1), (0.36, 15.35), (0.25, 15.6), (0.0, 15.75)], gold, 9, 0.01), 0.4)
    slide = paint("gloss:slide", "#ffd24a", over(facing(0.2, 0.9, amount=0.6), "#ffe998"), over(edge(0.488, 0.44, 0.6), "#c98e1c"), rough=0.25, coat=0.6)

    def chute(steps, across):
        """The slide's section, from its inner lip over the bed to under its outer lip, wound two and a half times."""
        section = np.array([(0.0, 0.32), (0.10, 0.02), (0.55, -0.06), (1.05, 0.02), (1.18, 0.40), (1.30, 0.40), (1.20, -0.10), (0.6, -0.24), (0.0, -0.20)])
        section = curve(np.array([(a, 0, b) for a, b in section]), across)[:, [0, 2]]
        t = np.linspace(0, 1, steps)
        a, z = t * 2.5 * 2 * math.pi, 10.1 - t * 9.4
        base = np.interp(z, [0, 1.0, 9.6], [2.7, 2.55, 1.75]) - 0.05
        r = base[:, None] + section[None, :, 0]
        return np.stack([np.cos(a)[:, None] * r, np.sin(a)[:, None] * r, z[:, None] + section[None, :, 1]], -1)
    high, low = sheet("chute", chute(220, 50), slide), sheet("chute.low", chute(41, 9), slide)
    for obj in (high, low):
        outward(obj, lambda c: c * (1, 1, 0))
    atlas.part("helter-skelter", high, low, 1.2)
    atlas.after("helter-skelter", lambda: (atlas.prop("helter-skelter", "helter-skelter"), atlas.far("helter-skelter", 420)))


RIM, CARS = 11.0, 12


def wheel(atlas):
    """The big wheel in three pieces: its stand (foot at the origin, axle at z 13.5), its rim, which turns about y, and one car, hung from its own origin."""
    white, gold = iron("gloss:wheel"), paint("gloss:wheel-gold", "#ffc22e", over(edge(0.515, 0.57, 0.5), "#fff0b0"), over(edge(0.488, 0.44, 0.8), "#b5790c"), rough=0.25, coat=0.6)
    for y in (-0.8, 0.8):
        for r, thick in ((RIM, 0.15), (RIM * 0.78, 0.08)):
            around_ = lambda t, r=r, y=y: (r * math.cos(t * 2 * math.pi), y, r * math.sin(t * 2 * math.pi))
            atlas.part("rim", *ring(around_, thick, white, 160, 37), 0.7)
    atlas.part("spoke", sweep("spoke", [(0, 0, 0.6), (0, 0.55, RIM)], 0.055, white, sides=10), sweep("spoke.low", [(0, 0, 0.6), (0, 0.55, RIM)], 0.06, white, sides=3), 0.3)
    atlas.part("tie", sweep("tie", [(RIM, -0.8, 0), (RIM, 0.8, 0)], 0.07, white, sides=10), sweep("tie.low", [(RIM, -0.8, 0), (RIM, 0.8, 0)], 0.075, white, sides=4), 0.2)
    star = [(math.cos(a) * r, math.sin(a) * r) for a, r in ((i * math.pi / 5 + math.pi / 2, 1.9 if i % 2 == 0 else 0.85) for i in range(10))]
    flat = drawn([p for p in star], 200, 0.5)
    for y in (-1.05, 1.05):
        solid(atlas, "star", plate(flat, 0.16, 0.06, middle=y), ((-2.2, y - 0.3, -2.2), (2.2, y + 0.3, 2.2)), 0.05, gold, 120, weight=0.8)
    turn = at(rot=(90, 0, 0))
    hub = rounded([(0.0, -1.3), (0.5, -1.3), (0.5, 1.3), (0.0, 1.3)], 0.08)
    atlas.part("star", moved(lathe("hub", hub, white, 40), turn), moved(lathe("hub.low", thin(hub, 0.02), white, 10), turn), 0.3)
    tall = 13.5
    for y in (-1.7, 1.7):
        for x in (-5.4, 5.4):
            leg = [(x, y * 1.25, 0), (0, y, tall)]
            atlas.part("stand", sweep("stand", leg, 0.24, white, sides=14), sweep("stand.low", leg, 0.25, white, sides=5), 0.5)
        brace = [(-3.0, y * 1.14, 6.0), (3.0, y * 1.14, 6.0)]
        atlas.part("stand", sweep("brace", brace, 0.13, white, sides=12), sweep("brace.low", brace, 0.14, white, sides=4), 0.3)
    car = paint("gloss:car", "#ff7a4a", over(tone(0, 0.4, 0.6), "#fff4e4"), over(tone(1, 0.4, 0.6), "#2fa7c4"), over(edge(0.515, 0.57, 0.4), "#ffffff"), rough=0.3, coat=0.6)
    basket = rounded([(0.0, -2.35), (0.75, -2.3), (1.0, -1.95), (1.05, -1.35), (0.98, -1.30), (0.0, -1.32)], 0.08)
    roof = rounded([(1.25, -0.55), (1.2, -0.42), (0.6, -0.08), (0.12, 0.05), (0.0, 0.06)], 0.04)
    for line, band in ((basket, lambda p: (p[:, 2] > -1.62)), (roof, lambda p: (angle_of(p) / (2 * math.pi) * 8) % 1 < 0.5)):
        high = lathe("car", curve(np.array([(r, 0, z) for r, z in line]), 60)[:, [0, 2]].clip([0, -9], None), car, 240)
        p = points_of(high)
        toned(high, band(p).astype(np.float32), (line is basket) * (p[:, 2] < -2.1).astype(np.float32))
        atlas.part("wheel-car", high, lathe("car.low", thin(line, 0.03), car, 10), 0.8)
    for a in np.arange(4) * math.pi / 2 + 0.4:
        bar = [(math.cos(a) * 0.95, math.sin(a) * 0.95, -1.4), (math.cos(a) * 0.95, math.sin(a) * 0.95, -0.45)]
        atlas.part("wheel-car", sweep("bar", bar, 0.045, white, sides=8), sweep("bar.low", bar, 0.05, white, sides=3), 0.2)

    def together():
        pieces = ["rim", "star"]
        for i in range(CARS):
            a = i * 360 / CARS
            pieces += [("tie", at(rot=(0, a, 0))), ("spoke", at(rot=(0, a, 0))), ("spoke", then(at(scale=(1, -1, 1)), at(rot=(0, a + 15, 0))))]
        atlas.prop("wheel-rim", *pieces)
        atlas.prop("wheel-stand", "stand")
        atlas.prop("wheel-car", "wheel-car")
    atlas.after("wheel", together)


def huts(atlas):
    """Three changing huts for the front, each 2.2 m wide under a gable; doors face -y."""
    from camp import stick

    def hut(name, color):
        wide, deep, tall, peak = 1.1, 1.2, 2.3, 3.35
        pieces = []
        for i in range(8):
            x = -wide + (i + 0.5) * 2 * wide / 8
            top = tall + (peak - tall) * (1 - abs(x) / wide)
            for y in (-deep, deep):
                pieces.append(stick((x, y, 0), (x, y, top), "board-" + (color if i % 2 else "white"), 1.375, 1.0, (0, math.copysign(1, y), 0)))
        for i in range(8):
            y = -deep + (i + 0.5) * 2 * deep / 8
            pieces += [stick((s * wide, y, 0), (s * wide, y, tall), "board-" + (color if i % 2 else "white"), 1.5, 1.0, (s, 0, 0)) for s in (-1, 1)]
        slope = math.hypot(wide + 0.25, peak - tall + 0.24)
        for s in (-1, 1):
            for i in range(5):
                a, b = i / 5, (i + 1) / 5
                x, z = s * (wide + 0.25) * (1 - (a + b) / 2), tall - 0.18 + (peak - tall + 0.24) * (a + b) / 2
                pieces.append(stick((x, -deep - 0.25, z + 0.04), (x, deep + 0.25, z + 0.04), "board-" + color, slope / 5 / 0.19, 1.3, (s * (peak - tall), 0, wide)))
        pieces += [stick((-0.45, -deep - 0.03, 0.25), (-0.45, -deep - 0.03, 2.05), "board-white", 0.5, 1.2, (0, -1, 0)), stick((0.45, -deep - 0.03, 0.25), (0.45, -deep - 0.03, 2.05), "board-white", 0.5, 1.2, (0, -1, 0)), stick((-0.5, -deep - 0.03, 2.08), (0.5, -deep - 0.03, 2.08), "board-white", 0.6, 1.2, (0, -1, 0))]
        pieces += [stick((x, -deep - 0.02, 0.25), (x, -deep - 0.02, 2.02), "board-" + color, 1.0, 1.0, (0, -1, 0)) for x in (-0.30, -0.10, 0.10, 0.30)]
        pieces += [stick((-wide - 0.1, y, -0.1), (wide + 0.1, y, -0.1), "board-deck", 2.6, 1.6) for y in (-1.45, -0.9, 0, 0.9)]
        atlas.prop(name, *pieces)
    atlas.after("huts", lambda: [hut("prom-hut-" + color, color) for color in ("pink", "blue", "sun")])


def kites(atlas):
    """Kites on the wind, a metre and a half across: nose along +z, belly toward -y, tail below."""
    ribbon = curve([(0, 0, -1.25), (0.22, 0, -1.9), (-0.20, 0, -2.6), (0.16, 0, -3.3), (-0.08, 0, -3.9)], 40)
    for name, (first, second) in {"pink": ("#ff4f8b", "#ffd23f"), "blue": ("#2a8fe0", "#ffffff"), "sun": ("#ffb51f", "#ff5a3c")}.items():
        cloth = paint(f"cloth:kite-{name}", first, over(tone(0, 0.4, 0.6), second), rough=0.7)
        def panel(count, y):
            """Both halves of the diamond as rows from the tail to the nose."""
            z = np.linspace(-1.25, 1.0, count)
            half = np.interp(z, [-1.25, 0.25, 1.0], [0.004, 0.72, 0.004])
            return np.stack([np.stack([np.linspace(-1, 1, count) * h, np.full(count, y) - 0.10 * (1 - np.abs(np.linspace(-1, 1, count))) * h, np.full(count, k)], 1) for k, h in zip(z, half)])
        for y, way in ((-0.012, (0, -1, 0)), (0.012, (0, 1, 0))):
            high, low = outward(sheet("kite", panel(61, y), cloth), way), outward(sheet("kite.low", panel(7, y)[:, ::3], cloth), way)
            p = points_of(high)
            toned(high, ((p[:, 0] > 0) ^ (p[:, 2] > 0.25)).astype(np.float32))
            low["reach"] = 0.02
            atlas.part("kite-" + name, high, low, 0.6)
        atlas.part("kite-" + name, sweep("tail", ribbon, 0.05, cloth, sides=8, flat=0.3), sweep("tail.low", ribbon[::6], 0.055, cloth, sides=3), 0.2)
        atlas.after("kite-" + name, lambda name=name: atlas.prop("kite-" + name, "kite-" + name))


MAKERS = {"bay": (pier_bay, None), "pavilion": (pavilion, None), "helter": (helter, None), "wheel": (wheel, None), "huts": (huts, None), "kites": (kites, None)}
ALWAYS = [bars, boards]
