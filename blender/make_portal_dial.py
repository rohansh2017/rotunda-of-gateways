import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *

# Waist-high pedestal with a tilted rotary realm dial. "dial_disc" is a separate node (pivot at the disc centre, axis = its local up)
# that JS turns; its three gems (materials Gem0..2) are tinted per realm at runtime.
MATS.update({f"Gem{k}": dict(c="#ffffff", r=.2, e=2.0) for k in range(3)})
reset()
prof = [(0, 0), (0.27, 0), (0.27, 0.035), (0.24, 0.065), (0.17, 0.09), (0.085, 0.14), (0.07, 0.2), (0.095, 0.27), (0.075, 0.34),
        (0.065, 0.5), (0.065, 0.8), (0.085, 0.84), (0.07, 0.88), (0.1, 0.92), (0.1, 0.95), (0, 0.95)]
lathe("column", prof, (0, 0, 0), "DarkWood", 40, 0.004)
torus("ring_base", 0.245, 0.011, (0, 0, 0.065), "Brass", ns=40, nr=8)
torus("ring_mid", 0.08, 0.011, (0, 0, 0.265), "Brass", ns=32, nr=8)
torus("ring_top", 0.1, 0.011, (0, 0, 0.945), "Brass", ns=32, nr=8)
T = Matrix.Translation((0, 0, 1.0)) @ Matrix.Rotation(radians(38), 4, "X")
fixed = []
fixed.append(cyl("drum", 0.34, 0.12, (0, 0, -0.03), "DarkWood", 48, bev=0.006))
fixed.append(torus("bezel", 0.315, 0.016, (0, 0, 0.032), "Brass", ns=48, nr=8))
fixed.append(box("pointer", (0.035, 0.075, 0.022), (0, 0.292, 0.045), "Brass", 0.004))
fixed.append(sphere("pointer_gem", 0.014, (0, 0.33, 0.045), "Glow", 8))
for k in range(3):  # fixed tick pins at the detent angles
    a = radians(90 + 120 * k)
    fixed.append(sphere("tick", 0.012, (0.325 * cos(a), 0.325 * sin(a), 0.04), "Brass", 8))
group_xform(fixed, T)
sphere("yoke", 0.07, (0, 0, 0.93), "Brass", 12)
o1 = build("portal_dial"); bake_ao(o1, "portal_dial")
d = []
d.append(cyl("disc", 0.27, 0.045, (0, 0, 0.045), "DarkWood", 48, bev=0.005))
d.append(torus("rim", 0.268, 0.011, (0, 0, 0.068), "Brass", ns=48, nr=8))
d.append(torus("inner", 0.15, 0.008, (0, 0, 0.068), "Brass", ns=40, nr=6))
for k in range(24):  # grip teeth round the edge
    a = 2 * pi * k / 24
    d.append(box("tooth", (0.03, 0.016, 0.04), (0.275 * cos(a), 0.275 * sin(a), 0.048), "Brass", 0.003, rot=(0, 0, a)))
for k in range(3):
    a = radians(90 + 120 * k)
    d.append(between("spoke", (0.05 * cos(a), 0.05 * sin(a), 0.072), (0.17 * cos(a), 0.17 * sin(a), 0.072), 0.011, 0.011, "Brass", 8))
    d.append(sphere("gem", 0.048, (0.21 * cos(a), 0.21 * sin(a), 0.072), f"Gem{k}", 16, scale=(1, 1, .55)))
    d.append(torus("gem_ring", 0.05, 0.007, (0.21 * cos(a), 0.21 * sin(a), 0.07), "Brass", ns=20, nr=6))
d.append(cyl("hub", 0.06, 0.05, (0, 0, 0.09), "Brass", 24, r2=0.045, bev=0.004))
d.append(sphere("knob", 0.03, (0, 0, 0.125), "Brass", 12))
group_xform(d, T)
o2 = build("dial_disc")
for i, m in enumerate(list(o2.data.materials)):
    o2.data.materials[i] = m.copy()
bake_ao(o2, "dial_disc")
o2.data.transform(T.inverted()); o2.matrix_basis = T
export(o1, "portal_dial", extra=[o2])
render(o1, "portal_dial", (0.0, -1.0, 0.35), dist_mul=1.1)
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(BLEND, "portal_dial.blend"))
