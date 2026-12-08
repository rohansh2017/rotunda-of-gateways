"""Coffered dome of the rotunda (matches DOME/H/R in src/rotunda/architecture.js): real recessed coffers with stepped
mouldings, stone ribs, gilded fillets, painted blue panels, a brass rosette per coffer, the oculus rings and a baked AO map.
Build in world coordinates (Blender Z up -> glTF Y up, dome springs at y = 8)."""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *
from common import _add

reset()

R, H, B, ROWS, COLS = 9.6, 8.0, 4.4, 5, 24
AO_W, AO_H = int(os.environ.get('AO_W', 4096)), int(os.environ.get('AO_W', 4096)) // 2
MATS["DomeStone"] = dict(c="#c2a47a", r=.85)
MATS["DomeBlue"] = dict(c="#2c3550", r=.8)
MATS["DomeGold"] = dict(c="#d1a84a", m=.7, r=.4)

dr = lambda t: 1 + (R - 1) * cos(t * pi / 2)
dy = lambda t: H + B * sin(t * pi / 2)


def dn(t):  # outward (away from the room) normal in the (r, y) plane
    a, b = -(R - 1) * sin(t * pi / 2), B * cos(t * pi / 2)
    l = math.hypot(a, b)
    return b / l, -a / l


def uv_of(u, t):
    return (u % 1.0 if u < 1 - 1e-9 else 1.0, .04 + .96 * t)  # v: bottom strip stays white for UV-less parts


# inset (fraction of the cell) -> depth (fraction of full recess) and material of the segment starting there
D = [0, .06, .09, .13, .17, .24, .5]
DEPTH = [0, 0, 0, .35, .35, 1, 1]
SEG = ["DomeStone", "DomeGold", "DomeStone", "DomeGold", "DomeBlue", "DomeBlue"]
LINES = sorted(set(D + [1 - x for x in D]))


def depth_at(d):
    for i in range(len(D) - 1):
        if d <= D[i + 1] + 1e-9:
            return DEPTH[i] + (DEPTH[i + 1] - DEPTH[i]) * (d - D[i]) / (D[i + 1] - D[i])
    return DEPTH[-1]


def seg_of(d):
    for i in range(len(D) - 1):
        if d < D[i + 1] - 1e-9:
            return SEG[i]
    return SEG[-1]


bms = {}
for m in ("DomeStone", "DomeGold", "DomeBlue"):
    b = bmesh.new(); b.loops.layers.uv.new("UVMap2"); bms[m] = b
AXIS = Vector((0, 0, H))


def vert(bm, cache, k, cu, t, d_frac, scale):
    key = (round(cu, 6), round(t, 6), round(d_frac, 6))
    if key in cache:
        return cache[key]
    u = (k + cu) / COLS; ang = 2 * pi * u
    n = dn(t); depth = .26 * scale * (1 - .45 * t) * depth_at(d_frac)
    r, y = dr(t) + n[0] * depth, dy(t) + n[1] * depth
    v = bm.verts.new((cos(ang) * r, sin(ang) * r, y))
    cache[key] = v; v.index = -1
    return v


def cell(k, t0, t1, cu_lines, cv_lines, band=None):
    """one grid of quads over cell k between t0..t1; band = material name for a flat ring strip, else a coffer."""
    caches = {m: {} for m in bms}
    for i in range(len(cu_lines) - 1):
        for j in range(len(cv_lines) - 1):
            cs = [(cu_lines[i], cv_lines[j]), (cu_lines[i + 1], cv_lines[j]), (cu_lines[i + 1], cv_lines[j + 1]), (cu_lines[i], cv_lines[j + 1])]
            if band:
                mname = band
            else:
                mu, mv = (cs[0][0] + cs[1][0]) / 2, (cs[0][1] + cs[2][1]) / 2
                mname = seg_of(min(mu, 1 - mu, mv, 1 - mv))
            bm = bms[mname]; vs = []; uvs = []
            for cu, cv in cs:
                d = 0 if band else min(cu, 1 - cu, cv, 1 - cv)
                t = t0 + (t1 - t0) * cv
                vs.append(vert(bm, caches[mname], k, cu, t, d, 1)); uvs.append(uv_of((k + cu) / COLS, t))
            f = bm.faces.new(vs)
            bm.normal_update()
            c = sum((v.co for v in vs), Vector()) / 4
            if f.normal.dot(AXIS - c) < 0:
                f.normal_flip()
            for lp in f.loops:
                lp[bm.loops.layers.uv["UVMap2"]].uv = uvs[vs.index(lp.vert)]


T_IN, T_OUT = .07, .93
for k in range(COLS):
    for row in range(ROWS):
        cell(k, T_IN + (T_OUT - T_IN) * row / ROWS, T_IN + (T_OUT - T_IN) * (row + 1) / ROWS, LINES, LINES)
    cell(k, 0, T_IN, LINES, [0, .5, 1], band="DomeGold")   # gilded springing band over the cornice
    cell(k, T_OUT, 1, LINES, [0, .5, 1], band="DomeStone")  # stone collar around the oculus
for m, b in bms.items():
    bmesh.ops.remove_doubles(b, verts=b.verts[:], dist=1e-5)
    _add("dome_" + m, b, m)

# brass rosette in the floor of every coffer: boss, bead ring, flat petal ring
prof = [(0, .055), (.028, .05), (.05, .03), (.058, .012), (.075, .012), (.1, .026), (.112, -.01)]
for row in range(ROWS):
    for k in range(COLS):
        t = T_IN + (T_OUT - T_IN) * (row + .5) / ROWS; a = 2 * pi * (k + .5) / COLS
        n = dn(t); depth = .26 * (1 - .45 * t); r, y = dr(t) + n[0] * depth, dy(t) + n[1] * depth
        o = lathe("rosette", prof, (cos(a) * r, sin(a) * r, y), "Brass", seg=10)
        o.rotation_euler = Vector((-cos(a) * n[0], -sin(a) * n[0], -n[1])).to_track_quat("Z", "Y").to_euler()
        o.scale = [1.15 - .6 * t] * 3

top = dy(1)
torus("oculus_ring", 1.02, .09, (0, 0, top - .02), "Brass", ns=48, nr=10)
torus("oculus_collar", 1.34, .12, (0, 0, top - .12), "DomeStone", ns=48, nr=10)

o = build("dome", smooth=35)

# ---- bake AO into one lightmap on the cylindrical UVs (rosettes and rings keep UV 0,0: untouched texels stay white)
sc = bpy.context.scene
img = bpy.data.images.new("dome_ao", AO_W, AO_H, alpha=False)
img.colorspace_settings.name = "Non-Color"; img.generated_color = (1, 1, 1, 1)
for m in o.data.materials:
    nt = m.node_tree
    im = nt.nodes.new("ShaderNodeTexImage"); im.image = img
    uvn = nt.nodes.new("ShaderNodeUVMap"); uvn.uv_map = "UVMap2"
    nt.links.new(uvn.outputs[0], im.inputs[0]); nt.nodes.active = im
w = bpy.data.worlds.new("ao"); sc.world = w; w.light_settings.distance = 1.5
sc.render.engine = "CYCLES"; sc.cycles.device = "CPU"; sc.cycles.samples = int(os.environ.get("AO_SAMPLES", 64)); sc.cycles.use_denoising = False
bpy.ops.object.select_all(action="DESELECT"); o.select_set(True); bpy.context.view_layer.objects.active = o
bpy.ops.object.bake(type="AO", margin=8, margin_type="EXTEND", use_clear=False)
g = bpy.data.node_groups.new("glTF Material Output", "ShaderNodeTree")
g.interface.new_socket("Occlusion", in_out="INPUT", socket_type="NodeSocketFloat")
for m in o.data.materials:
    nt = m.node_tree
    im = [n for n in nt.nodes if n.type == "TEX_IMAGE"][0]
    gn = nt.nodes.new("ShaderNodeGroup"); gn.node_tree = g
    nt.links.new(im.outputs["Color"], gn.inputs["Occlusion"])
img.pack()
sc.render.image_settings.file_format = "PNG"
export(o, "dome")
tri, lo, hi = stats(o)
print("STATS dome tris", tri, "min", [round(x, 3) for x in lo], "max", [round(x, 3) for x in hi])

# ---- preview: from the floor, looking up through the dome
cam = bpy.data.cameras.new("cam"); cam.lens = 16
co = bpy.data.objects.new("cam", cam); sc.collection.objects.link(co); sc.camera = co
co.location = (0, -2.5, 1.7); co.rotation_euler = (radians(150), 0, 0)
lt = bpy.data.lights.new('L', 'POINT'); lt.energy = 4000; lo_ = bpy.data.objects.new('L', lt); sc.collection.objects.link(lo_); lo_.location = (0, 0, 8.2)
w2 = bpy.data.worlds.new("w"); sc.world = w2; w2.use_nodes = True
w2.node_tree.nodes["Background"].inputs[1].default_value = 1.2
sc.render.resolution_x, sc.render.resolution_y = 1000, 700
sc.view_settings.view_transform = "Standard"
sc.render.engine = "BLENDER_EEVEE"; sc.eevee.taa_render_samples = 16
os.makedirs(DOCS, exist_ok=True)
sc.render.filepath = os.path.join(DOCS, "dome.png")
bpy.ops.render.render(write_still=True)
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(BLEND, "dome.blend"))
