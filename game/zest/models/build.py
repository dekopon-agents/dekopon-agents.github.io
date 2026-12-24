"""Rebuild game assets from their Blender sources.

uv run --no-project --python 3.13 --with bpy==5.3.1 --with scikit-image python game/zest/models/build.py deke
"""
import importlib
import sys

from kit import *

# Each module offers TARGETS: name -> function that writes that asset.
MODULES = ("deke", "craft", "wardrobe", "outfits", "headwear", "gear", "props", "cast", "animals", "patch")
TARGETS = {}
for module in MODULES:
    TARGETS |= importlib.import_module(module).TARGETS

if __name__ == "__main__":
    for target in sys.argv[1:] or TARGETS:
        reset()
        TARGETS[target]()
