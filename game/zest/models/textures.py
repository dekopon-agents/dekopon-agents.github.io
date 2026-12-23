"""Tileable water, foam and caustic maps all computed; clouds and spray are packed from painted cutouts.

uv run --no-project --with numpy --with pillow python game/zest/models/textures.py <folder of painted art> [step ...]
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image

OUT = Path(__file__).resolve().parent.parent / "assets" / "tex"
OUT.mkdir(parents=True, exist_ok=True)
rng = np.random.default_rng(64)
N = 512


def save(name, pixels, quality=90):
    pixels = (np.clip(pixels, 0, 1) * 255 + 0.5).astype(np.uint8)
    Image.fromarray(pixels).save(OUT / f"{name}.webp", quality=quality, method=6)
    print(name, (OUT / f"{name}.webp").stat().st_size // 1024, "KB")


def spectrum(power, low=2, high=90, wind=None, spread=2.0):
    """Periodic noise with a power-law spectrum, optionally combed along a wind direction."""
    k = np.fft.fftfreq(N, 1 / N)
    kx, ky = np.meshgrid(k, k, indexing="ij")
    size = np.hypot(kx, ky)
    amp = np.where((size >= low) & (size <= high), np.maximum(size, 1) ** -power, 0)
    if wind is not None:
        along = np.abs(np.cos(np.arctan2(ky, kx) - wind))
        amp = amp * (0.15 + along ** spread)
    field = np.fft.ifft2(amp * np.exp(2j * np.pi * rng.random((N, N)))).real
    return (field - field.mean()) / field.std()


def slopes(h, scale):
    dx = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * scale
    dy = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * scale
    return dx, dy


def water():
    """Two slope maps in one image: long painterly streaks (RG) and crisp ripples (BA would cost alpha, so B)."""
    swell = spectrum(2.1, 2, 26, 0.5, 3)
    swell = np.sign(swell) * np.abs(swell) ** 0.85
    ripple = spectrum(1.7, 10, 120, 0.9, 1.2)
    h = swell + 0.32 * ripple
    dx, dy = slopes(h, 1.55)
    save("water", np.stack([dx * 0.5 + 0.5, dy * 0.5 + 0.5, (h - h.min()) / np.ptp(h)], -1), 93)


def tile(pixels, margin=0.16):
    """Hide the seams of a painted texture under a half-shifted copy of itself."""
    n = pixels.shape[0]
    ramp = np.clip(np.minimum(np.arange(n), np.arange(n)[::-1]) / (n * margin), 0, 1)
    ramp = ramp * ramp * (3 - 2 * ramp)
    keep = np.minimum.outer(ramp, ramp)
    return pixels * keep + np.roll(pixels, (n // 2, n // 2), (0, 1)) * (1 - keep)


def blur(pixels, radius):
    k = np.fft.fftfreq(N) * 2 * np.pi
    kx, ky = np.meshgrid(k, k, indexing="ij")
    return np.fft.ifft2(np.fft.fft2(pixels) * np.exp(-(kx ** 2 + ky ** 2) * radius ** 2 / 2)).real


def foam(folder):
    """R says how much foam a spot needs before it turns white; G is thin lace, B is churned foam."""
    read = lambda name: tile(np.asarray(Image.open(Path(folder) / f"{name}.png").convert("L").resize((N, N), Image.LANCZOS)) / 255)
    lace, thick = read("foam-lace"), read("foam-thick")
    value = blur(lace, 1.2) * 0.8 + blur(lace, 9) * 1.1 + blur(thick, 1.5) * 0.45 + spectrum(2.0, 1, 10) * 0.05
    order = np.argsort(np.argsort(value.ravel())).reshape(N, N) / (N * N)
    save("foam", np.stack([order, lace, thick], -1), 90)


def lip(folder):
    """The ragged edge of the breaker, repeating sideways."""
    image = Image.open(Path(folder) / "lip.png").convert("RGBA").resize((1024, 512), Image.LANCZOS)
    path = OUT / "lip.webp"
    bleed(image).save(path, quality=84, method=6, exact=True)
    print(path.name, path.stat().st_size // 1024, "KB")


def caustics():
    """Trace light through a rippled surface and count where it lands."""
    h = spectrum(2.4, 2, 18)
    image = np.zeros((N, N))
    over = 6
    axis = np.arange(N * over) / over
    x, y = np.meshgrid(axis, axis, indexing="ij")
    dx, dy = slopes(h, 1)
    from_grid = lambda f: f[x.astype(int) % N, y.astype(int) % N] * (1 - x % 1) + f[(x.astype(int) + 1) % N, y.astype(int) % N] * (x % 1)
    lx = (x - from_grid(dx) * 118) % N
    ly = (y - from_grid(dy) * 118) % N
    np.add.at(image, (lx.astype(int) % N, ly.astype(int) % N), 1)
    k = np.exp(-np.linspace(-2, 2, 7) ** 2)
    k /= k.sum()
    for axis_id in (0, 1):
        image = sum(np.roll(image, i - 3, axis_id) * k[i] for i in range(7))
    image = image / over ** 2
    save("caustics", np.clip((image - 0.55) * 0.26, 0, 1) ** 0.85, 88)


def bleed(sheet):
    """Spread colour under transparent edges so filtering never pulls in black."""
    data = np.asarray(sheet).astype(float)
    solid = data[..., 3:] / 255
    color = data[..., :3] * solid
    weight = solid.copy()
    for step in (1, 2, 4, 8, 16):
        color = sum(np.roll(color, s, a) for a in (0, 1) for s in (-step, step)) + color
        weight = sum(np.roll(weight, s, a) for a in (0, 1) for s in (-step, step)) + weight
    filled = np.where(solid > 0.99, data[..., :3], color / np.maximum(weight, 1e-6))
    return Image.fromarray(np.concatenate([filled, data[..., 3:]], -1).clip(0, 255).astype(np.uint8))


def spray(folder):
    """Eight painted splashes in a 4 by 2 sheet: two crowns, two fans, two clumps, two scatters."""
    sheet = Image.new("RGBA", (2048, 1024))
    for i, name in enumerate(("spray-1", "spray-2", "spray-3", "spray-4", "puff-1", "puff-2", "drops-1", "drops-2")):
        image = Image.open(Path(folder) / f"{name}.png").convert("RGBA").resize((512, 512), Image.LANCZOS)
        sheet.paste(image, (i % 4 * 512, i // 4 * 512))
    path = OUT / "spray.webp"
    bleed(sheet).save(path, quality=84, method=6, exact=True)
    print(path.name, path.stat().st_size // 1024, "KB")


def streaks(across, along, low, high, power=1.0):
    """Smooth noise repeating both ways, stretched by different amounts across and up."""
    k = np.fft.fftfreq(N, 1 / N)
    ky, kx = np.meshgrid(k, k, indexing="ij")
    size = np.hypot(kx / across, ky / along)
    amp = np.where((size >= low) & (size <= high), np.maximum(size, 0.2) ** -power, 0)
    field = np.fft.ifft2(amp * np.exp(2j * np.pi * rng.random((N, N)))).real
    return (field - field.mean()) / field.std()


def sheet():
    """
    A sheet of thrown water, torn at the top, repeating sideways. R is how long each spot lasts as the sheet thins:
    the shader keeps what is above a rising level, so it opens into holes, then strings, then drops. G is light and shade.
    """
    up = np.linspace(1, 0, N)[:, None]
    x, y = np.meshgrid(np.arange(N), np.arange(N))
    # Fingers lean a little and split toward the top.
    fingers = streaks(3.0, 0.35, 1, 9, 0.7)
    fine = streaks(5.0, 0.9, 2, 14, 0.6)
    lace = 1 - np.abs(streaks(2.2, 1.3, 1.5, 9, 0.8)) * 1.3
    lasting = 1.02 - 0.80 * up ** 1.15 + (0.20 * fingers + 0.10 * fine) * (0.25 + up) + 0.17 * (lace - 0.2) * (0.55 + 0.6 * up)
    light = 0.62 + 0.17 * fingers + 0.13 * fine + 0.10 * lace - 0.22 * (1 - up) ** 2
    # Drops torn off the fingers: whole beads, small ones everywhere and big ones few.
    for _ in range(900):
        r, high = 1.8 + 8.5 * rng.random() ** 5, 1 - 0.80 * rng.random() ** 1.5
        cx, cy = rng.random() * N, (1 - high) * N
        if cy < r + 3:
            continue
        rows = slice(max(0, int(cy - r * 1.4 - 2)), min(N, int(cy + r * 1.4 + 3)))
        dx, dy = (x[rows] - cx + N / 2) % N - N / 2, (y[rows] - cy) / 1.25
        away = np.hypot(dx, dy) / r
        bead = (0.42 + 0.55 * rng.random()) * np.clip((1.15 - away) / 0.35, 0, 1)
        light[rows] = np.where(bead > lasting[rows], 0.80 - 0.45 * np.clip((dx + dy) / r * 0.6, -0.5, 1), light[rows])
        lasting[rows] = np.maximum(lasting[rows], bead)
    lasting *= np.clip((1 - up) / 0.03, 0, 1)
    save("sheet", np.stack([lasting, light, np.zeros_like(light)], -1), 86)


def wall(folder):
    """Water drawn up the inside of the breaker, repeating both ways."""
    pixels = np.asarray(Image.open(Path(folder) / "wall.png").convert("RGB").resize((N, N), Image.LANCZOS)) / 255
    keep = np.clip(np.minimum(np.arange(N), np.arange(N)[::-1]) / (N * 0.12), 0, 1)
    keep = np.minimum.outer(np.ones(N), keep)[..., None]
    pixels = pixels * keep + np.roll(pixels, N // 2, 1) * (1 - keep)
    save("wall", pixels, 84)


def clouds(folder):
    """Trim each cutout and stack four per time of day into one sheet."""
    for time in ("day", "dusk"):
        sheet = Image.new("RGBA", (2048, 1024))
        for i in range(4):
            image = Image.open(Path(folder) / f"{time}-{i + 1}.png").convert("RGBA")
            alpha = np.asarray(image)[..., 3]
            rows, cols = np.nonzero(alpha.max(1) > 12)[0], np.nonzero(alpha.max(0) > 12)[0]
            image = image.crop((cols[0], rows[0], cols[-1] + 1, rows[-1] + 1))
            scale = min(1000 / image.width, 490 / image.height)
            image = image.resize((round(image.width * scale), round(image.height * scale)), Image.LANCZOS)
            left, top = (i % 2) * 1024, (i // 2) * 512
            sheet.paste(image, (left + (1024 - image.width) // 2, top + 502 - image.height))
        path = OUT / f"clouds-{time}.webp"
        bleed(sheet).save(path, quality=86, method=6, exact=True)
        print(path.name, path.stat().st_size // 1024, "KB")


def ground(folder):
    """Sand, seabed, grass, rock and leaf swatches: flattened so repeats don't show, then made to tile."""
    for name in ("sand", "seabed", "grass", "rock", "canopy"):
        pixels = np.asarray(Image.open(Path(folder) / f"{name}.png").convert("RGB").resize((N, N), Image.LANCZOS)) / 255
        soft = np.stack([blur(pixels[..., c], 60) for c in range(3)], -1)
        pixels = pixels - (soft - pixels.mean((0, 1))) * 0.85
        keep = np.clip(np.minimum(np.arange(N), np.arange(N)[::-1]) / (N * 0.16), 0, 1)
        keep = np.minimum.outer(keep, keep)[..., None]
        save(name, pixels * keep + np.roll(pixels, (N // 2, N // 2), (0, 1)) * (1 - keep), 82)


def pictures(art, out):
    """The logo and the painted opening panel."""
    logo = Image.open(art / "logo" / "zest-coast.png").convert("RGBA")
    logo = logo.crop(logo.getchannel("A").point(lambda a: 255 if a > 10 else 0).getbbox())
    logo.thumbnail((1000, 1000), Image.LANCZOS)
    out.mkdir(parents=True, exist_ok=True)
    logo.save(out / "logo.webp", quality=86, method=6)
    panel = Image.open(art / "story" / "panel-1.png").convert("RGB")
    panel.thumbnail((1280, 1280), Image.LANCZOS)
    panel.save(out / "story-1.webp", quality=78, method=6)
    poster = Image.open(art.parent / "concept" / "a2-keyart.png").convert("RGB")
    poster.save(out / "poster.webp", quality=82, method=6)
    garage = Image.open(art / "garage" / "garage.png").convert("RGB")
    garage.save(out / "garage.webp", quality=84, method=6)
    for path in sorted(out.glob("*.webp")):
        print(path.name, path.stat().st_size // 1024, "KB")


art = Path(sys.argv[1])
steps = {
    "water": water, "caustics": caustics, "foam": lambda: foam(art / "water"), "lip": lambda: lip(art / "water"), "spray": lambda: spray(art / "froth"), "sheet": sheet, "wall": lambda: wall(art / "froth"),
    "clouds": lambda: clouds(art / "clouds"), "ground": lambda: ground(art / "land"), "pictures": lambda: pictures(art, OUT.parent / "art")
}
for step in sys.argv[2:] or steps:
    steps[step]()
