"""Compose the repeating beach prints from painted cutouts.

uv run --no-project --with numpy --with pillow python game/zest/models/prints/compose.py <folders of painted art>
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

OUT = Path(__file__).resolve().parent
ART = [Path(folder) for folder in sys.argv[1:]]


def element(name, size, turn, tint=None, strength=1.0):
    if name == "disc":
        image = Image.new("RGBA", (1024, 1024))
        ImageDraw.Draw(image).ellipse((0, 0, 1023, 1023), fill=(*tint, 255))
        return image.resize((size, size), Image.LANCZOS)
    image = Image.open(next(folder / f"{name}.png" for folder in ART if (folder / f"{name}.png").exists())).convert("RGBA")
    if tint:
        data = np.asarray(image).astype(float)
        light = data[..., :3].mean(-1, keepdims=True) / 255
        data[..., :3] = np.array(tint) * (0.75 + 0.5 * light)
        data[..., 3] *= strength
        image = Image.fromarray(data.clip(0, 255).astype(np.uint8))
    turned = image.rotate(turn, Image.BICUBIC, expand=True)
    return turned.resize((round(size * turned.width / image.width),) * 2, Image.LANCZOS)


def tile(name, size, ground, items):
    """items: (element, x, y, size, turn, tint, strength) in fractions of the tile, y up, wrapping round."""
    sheet = Image.new("RGBA", (size, size), (*ground, 255))
    for art, x, y, wide, turn, *more in items:
        image = element(art, round(wide * size), turn, *more)
        for dx in (-1, 0, 1):
            for dy in (-1, 0, 1):
                layer = Image.new("RGBA", sheet.size)
                layer.paste(image, (round((x + dx) * size - image.width / 2), round((1 - y + dy) * size - image.height / 2)))
                sheet = Image.alpha_composite(sheet, layer)
    path = OUT / f"{name}.webp"
    sheet.convert("RGB").save(path, quality=86, method=6)
    print(path.name, path.stat().st_size // 1024, "KB")


SEA, DEEP = (52, 176, 156), (34, 143, 130)
tile("floral-shorts", 768, SEA, [
    ("leaf-palm", 0.26, 0.42, 0.34, 40, DEEP, 0.75), ("leaf-palm", 0.77, 0.40, 0.34, -50, DEEP, 0.75), ("leaf-sprig", 0.05, 0.16, 0.24, 20, DEEP, 0.8),
    ("leaf-sprig", 0.94, 0.44, 0.22, 160, DEEP, 0.8), ("leaf-palm", 0.10, 0.74, 0.32, 120, DEEP, 0.75), ("leaf-sprig", 0.60, 0.62, 0.24, -30, DEEP, 0.8),
    ("leaf-sprig", 0.27, 0.10, 0.19, 60), ("leaf-sprig", 0.74, 0.12, 0.19, -80),
    ("plumeria-yellow", 0.30, 0.105, 0.165, 15), ("plumeria-yellow", 0.725, 0.085, 0.175, 50), ("plumeria-yellow", 0.66, 0.045, 0.12, 5),
    ("hibiscus-coral", 0.50, 0.265, 0.385, 8),
    ("hibiscus-cream", 0.98, 0.26, 0.26, -20), ("plumeria-yellow", 0.88, 0.62, 0.15, 30), ("hibiscus-coral", 0.36, 0.80, 0.33, 60), ("plumeria-yellow", 0.62, 0.86, 0.16, 10)])

NIGHT, SHADE = (18, 104, 140), (12, 80, 116)
tile("floral-shirt", 768, NIGHT, [
    ("leaf-palm", 0.14, 0.20, 0.46, 25, SHADE, 0.85), ("leaf-palm", 0.66, 0.70, 0.46, -140, SHADE, 0.85), ("leaf-palm", 0.90, 0.32, 0.38, 100, SHADE, 0.85),
    ("leaf-palm", 0.42, 0.44, 0.36, -38), ("leaf-palm", 0.93, 0.86, 0.36, 60), ("leaf-sprig", 0.10, 0.52, 0.24, 70), ("leaf-sprig", 0.62, 0.16, 0.26, -60),
    ("leaf-sprig", 0.42, 0.93, 0.24, 150), ("leaf-sprig", 0.86, 0.50, 0.22, -20),
    ("hibiscus-coral", 0.24, 0.30, 0.37, 10), ("hibiscus-cream", 0.74, 0.76, 0.37, -30), ("plumeria-yellow", 0.55, 0.36, 0.20, 20), ("plumeria-yellow", 0.44, 0.80, 0.18, 50),
    ("plumeria-pink", 0.80, 0.24, 0.23, -12), ("plumeria-pink", 0.14, 0.76, 0.24, 35), ("plumeria-yellow", 0.985, 0.55, 0.17, 0)])
PINK, ROSE = (255, 58, 138), (255, 120, 174)
tile("fruit-bikini", 768, PINK, [
    ("disc", 0.44, 0.12, 0.07, 0, ROSE), ("disc", 0.96, 0.44, 0.07, 0, ROSE), ("disc", 0.30, 0.47, 0.06, 0, ROSE), ("disc", 0.62, 0.62, 0.06, 0, ROSE), ("disc", 0.96, 0.94, 0.06, 0, ROSE), ("disc", 0.20, 0.93, 0.06, 0, ROSE),
    ("watermelon", 0.20, 0.24, 0.40, 18), ("pineapple", 0.70, 0.27, 0.46, -14), ("lemon", 0.12, 0.70, 0.36, 10), ("kiwi", 0.84, 0.68, 0.32, 0), ("cherries", 0.45, 0.52, 0.34, -8), ("watermelon", 0.52, 0.85, 0.34, -150)])

NAVY, SUN, GLOW = (14, 34, 88), (255, 206, 40), (255, 140, 60)
tile("wave-shorts", 768, NAVY, [
    ("disc", 0.68, 0.45, 0.36, 0, GLOW), ("disc", 0.68, 0.45, 0.29, 0, SUN), ("disc", 0.17, 0.45, 0.36, 0, GLOW), ("disc", 0.17, 0.45, 0.29, 0, SUN),
    ("wave", 0.0, 0.15, 0.56, 0), ("wave", 0.5, 0.15, 0.56, 0)])
