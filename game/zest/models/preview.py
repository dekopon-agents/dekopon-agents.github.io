"""Render sources against the concept sheet framings, without baking.

preview.py deke <folder>                      the four turnaround views
preview.py wear:sunglasses,peel-jacket <folder>   an outfit, front, three-quarter and back
preview.py zest-runner <folder>               a craft at the craft sheet's angle
preview.py <name in a module's PREVIEWS> <folder>
"""
import importlib
import sys
from pathlib import Path

from kit import *
import craft
import deke

what, out = sys.argv[1], Path(sys.argv[2])
out.mkdir(parents=True, exist_ok=True)


def undressed(laughing=False):
    deke.body_parts()
    deke.leaf_parts()
    deke.face_parts(deke.SOCKET)
    deke.laugh() if laughing else deke.smile()


def turnaround(prefix, views, size=(444, 887)):
    for name, yaw, shift in views:
        shoot(out / f"{prefix}-{name}.png", target=(shift, 0, 0.793), yaw=yaw, height=0.45, size=size, samples=40, ortho=1.971)


reset()
stage()
if what == "deke":
    undressed()
    deke.rash_guard()
    deke.shorts()
    deke.shoes()
    turnaround("deke", (("front", 0, -0.055), ("side", 90, 0), ("back", 180, 0.055), ("three", 32, -0.055)))
elif what.startswith("wear:"):
    undressed()
    # Catch what each garment would publish, without publishing it.
    worn = []
    deke.dress = lambda name, pieces, *_, **__: worn.extend(pieces)
    targets = deke.TARGETS | importlib.import_module("wardrobe").TARGETS | importlib.import_module("outfits").TARGETS | importlib.import_module("headwear").TARGETS | importlib.import_module("gear").TARGETS
    for name in what[5:].split(","):
        targets[name]()
    for _, budget, _ in worn:
        for low in budget if isinstance(budget, tuple) else ():
            low.hide_render = True
    turnaround("wear", (("front", 0, 0), ("three", 38, 0), ("back", 180, 0)), (560, 887))
elif what in craft.CRAFT:
    craft.CRAFT[what]()
    bpy.data.objects["floor"].hide_render = True
    shoot(out / f"{what}.png", target=(0.0, 0.03, 0.56), yaw=47, height=1.6, distance=3.35, size=(700, 700), samples=48, lens=61)
else:
    previews = importlib.import_module("props").PREVIEWS | importlib.import_module("cast").PREVIEWS | importlib.import_module("animals").PREVIEWS | importlib.import_module("patch").PREVIEWS
    previews[what](out)
