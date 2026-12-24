"""What is thrown when the vegetables race: a tomato, naturally."""
from food import spread
from propkit import *


def item_tomato(atlas):
    """A fat ripe tomato under a star of green; the star also comes off alone, to be worn with what is left of it."""
    wide, tall, middle = 0.315, 0.262, -0.02
    ball = ellipsoid((0, 0, middle), (wide, wide, tall))

    def grooves(p):
        out = np.hypot(p[..., 0], p[..., 1]) / wide
        # Deep beside the stalk, gone by the waist, and back a little underneath.
        return np.abs(np.cos(np.arctan2(p[..., 1], p[..., 0]) * 2.5)) ** 5 * np.clip(out * 3, 0, 1) * np.clip(1.15 - out, 0, 1)
    whole = lambda p: (ball(p) + 0.075 * grooves(p)) * 0.8
    field = cut(whole, ellipsoid((0, 0, middle + tall + 0.015), (0.10, 0.10, 0.055)), k=0.05)
    skin = paint("gloss:tomato", "#e01f14", over(cloud(5, 0.40, 0.68, amount=0.45), "#f23a1c"), over(facing(0.35, 0.95, amount=0.45), "#ff5a2e"), over(spread(1.0, 0.45, (0, 0, middle + tall), (0.20, 0.20, 0.12), 0.75), "#ffa033"),
                 over(facing(-0.2, -0.95, amount=0.5), "#a80f14"), rough=0.13, coat=1.0)
    solid(atlas, "tomato", field, ((-0.36, -0.36, -0.33), (0.36, 0.36, 0.29)), 0.0055, skin, 900, weight=1.5)
    leaf_part(atlas, "sepal", 0.27, 0.052, "#3f9a2a", "#86c83a", "#1f6a26", "#b5de62", 0.7, 6, 3.0, 0.5)
    stalk = paint("leaf:stalk", "#5c9a2c", over(facing(0.2, 0.9, amount=0.6), "#a9cf58"), rough=0.5, coat=0.2)
    solid(atlas, "stalk", tube([(0, 0, -0.03), (0.004, 0, 0.05), (0.035, 0, 0.115)], [0.026, 0.020, 0.030], 0.01), ((-0.05, -0.05, -0.07), (0.09, 0.05, 0.16)), 0.004, stalk, 60, weight=0.3)
    star = lambda z: [("stalk", at(z=z)), *[("sepal", arch(0.27, i * 60 + turn, start, end, scale, 0, 0, (0, 0, z))) for turn, start, end, scale in ((0, 30, -52, 1.0), (30, 52, -14, 0.74)) for i in range(6)]]
    atlas.after("item-tomato", lambda: atlas.prop("item-tomato", "tomato", *star(0.215)))
    atlas.after("worn-tomato", lambda: atlas.prop("worn-tomato", *star(0.0)))


MAKERS = {"item-tomato": (item_tomato, None)}
CARDS = ("item-tomato",)
CARD_TURNS = {}
