import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *

reset()
prof = [(0, 0), (0.30, 0), (0.30, 0.04), (0.27, 0.07), (0.2, 0.09), (0.09, 0.14), (0.075, 0.2), (0.095, 0.27), (0.075, 0.34),
        (0.07, 0.5), (0.07, 0.8), (0.09, 0.84), (0.075, 0.88), (0.12, 0.92), (0.12, 0.98), (0, 0.98)]
lathe("column", prof, (0, 0, 0), "DarkWood", 40, 0.004)
torus("ring_base", 0.27, 0.012, (0, 0, 0.075), "Brass", ns=40, nr=8)
torus("ring_mid", 0.085, 0.012, (0, 0, 0.265), "Brass", ns=32, nr=8)
torus("ring_top", 0.12, 0.012, (0, 0, 0.93), "Brass", ns=32, nr=8)
# desk assembly in desk-local space, tilted 22 degrees (back higher)
parts = []
parts.append(box("desk", (0.74, 0.5, 0.05), (0, 0, 0), "DarkWood", 0.008))
parts.append(box("ledge", (0.74, 0.04, 0.07), (0, -0.24, 0.045), "DarkWood", 0.008))
parts.append(box("ledge_brass", (0.742, 0.012, 0.012), (0, -0.262, 0.078), "Brass", 0.003))
parts.append(box("backrail", (0.74, 0.03, 0.05), (0, 0.235, 0.04), "DarkWood", 0.006))
parts.append(box("cover", (0.62, 0.4, 0.02), (0, 0.0, 0.035), "Leather", 0.004))
parts.append(box("pg_l", (0.28, 0.34, 0.03), (-0.145, 0.0, 0.06), "Paper", 0.003, rot=(0, 0.07, 0)))
parts.append(box("pg_r", (0.28, 0.34, 0.03), (0.145, 0.0, 0.06), "Paper", 0.003, rot=(0, -0.07, 0)))
for sx in (-1, 1):
    for sy in (-1, 1):
        parts.append(box("corner", (0.05, 0.05, 0.024), (sx * 0.305, sy * 0.195, 0.036), "Brass", 0.004))
DESK = Matrix.Translation((0, 0, 1.03)) @ Matrix.Rotation(radians(22), 4, "X")
group_xform(parts, DESK)
box("wedge", (0.2, 0.12, 0.1), (0, 0.0, 0.99), "DarkWood", 0.006)
o = build("prop_lectern")
bake_ao(o, "prop_lectern")
# page tops: own mesh + "Pages" material with UVs (left page u 0..0.5, right 0.5..1, v up = away from reader) for a JS canvas texture
bm = bmesh.new(); uvl = bm.loops.layers.uv.new("UVMap")
for sx in (-1, 1):
    T = Matrix.Translation((sx * 0.145, 0, 0.06)) @ Matrix.Rotation(radians(-4.0 * sx), 4, "Y")
    vs = [bm.verts.new(DESK @ T @ Vector((dx * 0.135, dy * 0.165, 0.0165))) for dx, dy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    f = bm.faces.new(vs)
    for l, (dx, dy) in zip(f.loops, ((-1, -1), (1, -1), (1, 1), (-1, 1))):
        l[uvl].uv = (0.5 * (dx + 1) / 2 + (0.5 if sx > 0 else 0), (dy + 1) / 2)
me = bpy.data.meshes.new("pages"); bm.to_mesh(me); bm.free()
pg = bpy.data.objects.new("pages", me); bpy.context.scene.collection.objects.link(pg)
me.materials.append(mat("Pages"))
export(o, "prop_lectern", extra=[pg])
tri, lo, hi = stats(o)
render(o, "prop_lectern", (0.65, -0.75, 0.25))
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(BLEND, "prop_lectern.blend"))
