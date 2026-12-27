"""Dekopon seeds: a plump pip that has just sprouted, to pick up along the way."""
from propkit import *


def seed(atlas):
    # Round below, drawn out to a point above, as a citrus pip is.
    t = np.linspace(0, 1, 60)
    profile = np.stack([0.31 * np.sin(math.pi * t ** 0.62) ** 0.85 * (1 - 0.42 * t ** 1.5), 0.84 * t], 1)
    profile[0, 0] = profile[-1, 0] = 0
    skin = paint("gloss:seed", "#fff0c2", over(cloud(5, 0.42, 0.68, (1, 1, 0.25), amount=0.35), "#ffe08c"), over(rising(0.46, 0.0, amount=0.95), "#ff8f10"), over(rising(0.62, 0.82, amount=0.9), "#b8741f"), rough=0.24, coat=0.8)
    atlas.part("seed", *spun("seed", profile, skin, 14, 0.010), 1.2)
    leaf_part(atlas, "sprout", 0.46, 0.13, "#6fc01c", "#a6e03c", "#3f8a18", "#d0f07a", weight=1.0, rows=5, veins=5.0, cup=0.35)
    leaves = [("sprout", arch(0.46, way, 62, 8, 1.0, base=(0, 0, 0.80))) for way in (15, 195)]
    atlas.after("dekopon-seed", lambda: atlas.prop("dekopon-seed", "seed", *leaves))


MAKERS = {"seed": (seed, None)}
