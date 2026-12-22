"""Halve roughness-and-occlusion maps: soft shapes that cost as much to download as the detail does.

uv run --no-project --python 3.13 --with pillow python game/zest/models/thin.py assets/deke.glb ...
"""
import io
import json
import struct
import sys

from PIL import Image


def thin(path, suffix="-orm", share=0.5, floor=512, quality=88):
    raw = open(path, "rb").read()
    length = struct.unpack("<I", raw[12:16])[0]
    doc, data = json.loads(raw[20:20 + length]), raw[28 + length:]
    views = doc["bufferViews"]
    largest = max((picture(doc, data, i)[1].width for i in doc.get("images", []) if i["name"].endswith("-normal")), default=0)
    fresh = {}
    for image in doc.get("images", []):
        if not image["name"].endswith(suffix):
            continue
        view, now = picture(doc, data, image)
        size = max(floor, round(largest * share))
        if now.width <= size:
            continue
        out = io.BytesIO()
        now.convert("RGB").resize((size, size), Image.LANCZOS).save(out, "WEBP", quality=quality, method=6)
        fresh[view] = out.getvalue()
    if not fresh:
        return False
    packed = bytearray()
    for i, view in enumerate(views):
        # Compressed views keep their bytes behind an extension; the plain fields describe the unpacked size.
        at = next((e for name, e in view.get("extensions", {}).items() if "meshopt" in name), view)
        if at.get("buffer", 0) != 0:
            continue
        start = at.get("byteOffset", 0)
        chunk = fresh.get(i) or data[start:start + at["byteLength"]]
        packed += b"\0" * (-len(packed) % 4)
        at["byteOffset"], at["byteLength"] = len(packed), len(chunk)
        packed += chunk
    packed += b"\0" * (-len(packed) % 4)
    doc["buffers"][0]["byteLength"] = len(packed)
    text = json.dumps(doc, separators=(",", ":")).encode()
    text += b" " * (-len(text) % 4)
    with open(path, "wb") as file:
        file.write(struct.pack("<4sII", b"glTF", 2, 28 + len(text) + len(packed)))
        file.write(struct.pack("<I4s", len(text), b"JSON") + text)
        file.write(struct.pack("<I4s", len(packed), b"BIN\0") + packed)
    return True


def picture(doc, data, image):
    view = doc["bufferViews"][image["bufferView"]]
    start = view.get("byteOffset", 0)
    return image["bufferView"], Image.open(io.BytesIO(data[start:start + view["byteLength"]]))


if __name__ == "__main__":
    for path in sys.argv[1:]:
        print(path, "thinned" if thin(path) else "already thin")
