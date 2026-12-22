"""Render a model against the concept sheet framing: preview.py <what> <output folder>"""
import sys
from pathlib import Path

from kit import *
import craft
import deke
import wardrobe

what, out = sys.argv[1], Path(sys.argv[2])
reset()
stage()
if what == "deke":
    deke.body_parts()
    deke.leaf_parts()
    deke.face_parts()
    deke.smile()
    deke.rash_guard()
    deke.shorts()
    deke.shoe("L")
    deke.shoe("R")
    for name, yaw, shift in (("front", 0, -0.055), ("side", 90, 0), ("back", 180, 0.055), ("three", 32, -0.055)):
        shoot(out / f"deke-{name}.png", target=(shift, 0, 0.793), yaw=yaw, height=0.45, size=(444, 887), samples=40, ortho=1.971)
if what.startswith("wear:"):
    worn = what[5:].split(",")
    [obj.name for obj in [*deke.body_parts().values(), *deke.leaf_parts(), *deke.face_parts().values()]]
    deke.laugh()
    deke.rash_guard()
    deke.shorts()
    deke.shoe("L")
    deke.shoe("R")
    for name in worn:
        for _, budget, _ in wardrobe.WEAR[name][0]():
            for low in budget if isinstance(budget, tuple) else ():
                low.hide_render = True
    for name, yaw, shift in (("front", 0, 0), ("three", 38, 0), ("back", 180, 0)):
        shoot(out / f"wear-{name}.png", target=(shift, 0, 0.793), yaw=yaw, height=0.45, size=(560, 887), samples=40, ortho=1.971)
if what in craft.CRAFT:
    craft.CRAFT[what]()
    bpy.data.objects["floor"].hide_render = True
    shoot(out / f"{what}.png", target=(0.0, 0.03, 0.56), yaw=47, height=1.6, distance=3.35, size=(700, 700), samples=48, lens=61)
