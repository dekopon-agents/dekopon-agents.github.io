# Packs three painted cards into one picture, furthest on top, each cropped to what is painted. Prints how high each stands for its width.
# uv run --no-project --with pillow --with numpy --with scipy python3 pack.py out.webp width quality far.png middle.png near.png
import sys
from PIL import Image
import numpy as np
from scipy.ndimage import uniform_filter
out, width, quality, names = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]), sys.argv[4:]
row = round(width * 0.21)
sheet = Image.new("RGBA", (width, row * 3))
for i, name in enumerate(names):
    im = Image.open(name).convert("RGBA"); a = np.array(im)[:, :, 3]
    solid = (a > 200).mean(axis=1)
    top = int(np.argmax((a > 40).any(axis=1))); bottom = len(solid) - 1 - int(np.argmax(solid[::-1] > 0.97))
    if name.endswith('boats.png'): bottom = len(solid) - 1 - int(np.argmax((a[::-1] > 200).any(axis=1))); 
    columns = (a[bottom - 30:bottom] > 200).all(axis=0); left = int(np.argmax(columns)); right = len(columns) - int(np.argmax(columns[::-1]))
    if name.endswith('boats.png'): left, right = 0, a.shape[1]
    im = im.crop((left, max(0, top - 4), right, bottom - 2))
    print(name, im.size, "high for its width", round(im.height / im.width, 3))
    im = im.resize((width, row), Image.LANCZOS)
    # Spread the paint under the clear part, or the edges go dark when the picture is made smaller.
    px = np.array(im).astype(float); known = px[:, :, 3:] / 255; paint = px[:, :, :3] * known; weight = known.copy()
    fill, have = paint.copy(), weight.copy()
    for r in (2, 6, 18, 60):
        blur = lambda x: uniform_filter(x, (2 * r + 1, 2 * r + 1, 1))
        p, w = blur(paint), blur(weight)
        new = np.where(have > 0.02, fill / np.maximum(have, 1e-4), p / np.maximum(w, 1e-4))
        ok = (have > 0.02) | (w > 0.004)
        fill = np.where(ok, new, 0); have = np.where(ok, 1.0, 0)
    px[:, :, :3] = np.where(known > 0.98, px[:, :, :3], np.clip(fill, 0, 255))
    sheet.paste(Image.fromarray(px.astype(np.uint8), "RGBA"), (0, row * i))
sheet.save(out, quality=quality, alpha_quality=80, method=6, exact=True)
