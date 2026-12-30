"""Render the original physical miniatures used on the game shelves in Blender 4.5."""

import bpy
import os
import sys
from math import sin, cos, pi, radians
from mathutils import Vector
from pathlib import Path

folder = Path(os.environ["ART_DIR"])
font_path = os.environ["ART_FONT"]
quality = int(os.getenv("SAMPLES", "10"))
width = int(os.getenv("WIDTH", "600"))


def color(c):
    return tuple((int(c[i : i + 2], 16) / 255) ** 2.2 for i in (0, 2, 4)) + (1,)


def mat(c, rough=0.32, metal=0, texture=None):
    m = bpy.data.materials.new(c)
    m.use_nodes = True
    tree = m.node_tree
    p = tree.nodes.get("Principled BSDF")
    p.inputs["Base Color"].default_value = color(c)
    p.inputs["Metallic"].default_value = metal
    if c in ("a70709", "201411", "ad120f", "035c46", "14294f"):
        p.inputs["Specular IOR Level"].default_value = 0.1
    p.inputs["Roughness"].default_value = rough
    if texture:
        obj = tree.nodes.new("ShaderNodeTexCoord")
        mapping = tree.nodes.new("ShaderNodeVectorMath")
        mapping.operation = "MULTIPLY"
        mapping.inputs[1].default_value = (
            (2.1, 32, 39) if texture == "wood" else (1, 1, 1)
        )
        tree.links.new(obj.outputs["Object"], mapping.inputs[0])
        noise = tree.nodes.new("ShaderNodeTexNoise")
        tree.links.new(mapping.outputs[0], noise.inputs[0])
        noise.inputs["Scale"].default_value = 2 if texture == "wood" else 65
        noise.inputs["Detail"].default_value = 3
        if texture == "wood":
            ramp = tree.nodes.new("ShaderNodeValToRGB")
            ramp.color_ramp.elements[0].position = 0.19
            ramp.color_ramp.elements[0].color = color("a06132")
            ramp.color_ramp.elements[1].position = 0.68
            ramp.color_ramp.elements[1].color = color(c)
            tree.links.new(noise.outputs[0], ramp.inputs[0])
            tree.links.new(ramp.outputs[0], p.inputs["Base Color"])
        bump = tree.nodes.new("ShaderNodeBump")
        bump.inputs["Strength"].default_value = 0.15 if texture == "wood" else 0.32
        bump.inputs["Distance"].default_value = 0.014
        tree.links.new(noise.outputs[0], bump.inputs["Height"])
        tree.links.new(bump.outputs[0], p.inputs["Normal"])
    return m


def attach(obj, material, root=None):
    obj.data.materials.append(material)
    obj.parent = root
    return obj


def group(x, y, z, angle):
    ob = bpy.data.objects.new("miniature", None)
    bpy.context.collection.objects.link(ob)
    ob.location = (x, y, z)
    ob.rotation_euler[2] = radians(angle)
    return ob


def round_edges(o, w):
    if w > 0:
        mod = o.modifiers.new("Rounded edges", "BEVEL")
        mod.width = w
        mod.segments = 6
        mod.harden_normals = True
        o.modifiers.new("Normals", "WEIGHTED_NORMAL")


def box(root, m, xyz, whd, edge=0.0):
    bpy.ops.mesh.primitive_cube_add(size=1, location=xyz)
    o = attach(bpy.context.object, m, root)
    for v in o.data.vertices:
        v.co.x *= whd[0]
        v.co.y *= whd[1]
        v.co.z *= whd[2]
    round_edges(o, edge)
    return o


def disk(root, m, xyz, r, h, edge=0):
    bpy.ops.mesh.primitive_cylinder_add(vertices=96, radius=r, depth=h, location=xyz)
    o = attach(bpy.context.object, m, root)
    round_edges(o, edge)
    return o


def ball(root, m, xyz, r, h):
    bpy.ops.mesh.primitive_uv_sphere_add(
        segments=96, ring_count=48, radius=r, location=xyz
    )
    o = attach(bpy.context.object, m, root)
    o.scale.z = h / r
    for p in o.data.polygons:
        p.use_smooth = True
    return o


def ring(root, m, z, r, t):
    bpy.ops.mesh.primitive_torus_add(
        major_radius=r,
        minor_radius=t,
        major_segments=100,
        minor_segments=12,
        location=(0, 0, z),
    )
    return attach(bpy.context.object, m, root)


def print_text(root, m, xyz, txt, size):
    bpy.ops.object.text_add(location=xyz)
    o = attach(bpy.context.object, m, root)
    d = o.data
    d.font = font
    d.body = txt
    d.align_x = "CENTER"
    d.align_y = "CENTER"
    d.size = size * 2.26
    d.extrude = 0.006
    d.bevel_depth = 0.002
    bpy.context.view_layer.update()
    a, b = Vector(o.bound_box[0]), Vector(o.bound_box[6])
    o.location -= (a + b) / 2
    return o


def light(pos, energy, size, c, target=(1, 0, 0.3), ratio=1):
    bpy.ops.object.light_add(type="AREA", location=pos)
    a = bpy.context.object
    a.rotation_euler = (Vector(target) - a.location).to_track_quat("-Z", "Y").to_euler()
    a.data.shape = "RECTANGLE"
    a.data.size = size
    a.data.size_y = size * ratio
    a.data.energy = energy
    a.data.color = color(c)[:3]


def studio(name, angle, floor, focus=0.5):
    global font, ivory, black, brass, scarlet, jade, midnight
    bpy.ops.wm.read_factory_settings(use_empty=True)
    font = bpy.data.fonts.load(font_path)
    s = bpy.context.scene
    s.render.engine = "CYCLES"
    s.cycles.samples = quality
    s.cycles.use_denoising = True
    s.cycles.max_bounces = 5
    s.render.resolution_x = width
    s.render.resolution_y = round(width * 0.625)
    s.render.resolution_percentage = 100
    s.render.image_settings.file_format = "WEBP" if width >= 1000 else "PNG"
    s.render.image_settings.color_mode = "RGB"
    s.render.image_settings.quality = 91
    s.render.filepath = str(folder / name)
    s.view_settings.look = "AgX - Medium High Contrast"
    s.world = bpy.data.worlds.new("Sky")
    s.world.color = (0.27, 0.3, 0.35)
    a = radians(angle)
    bpy.ops.object.camera_add(
        location=(0, -12 * sin(a), focus + 12 * cos(a)), rotation=(a, 0, 0)
    )
    s.camera = bpy.context.object
    s.camera.data.type = "ORTHO"
    s.camera.data.ortho_scale = 8
    light((-3, -4, 7), 780, 5.5, "ffeacf", ratio=0.65)
    light((4, 4.5, 4.5), 445, 4, "fff1d5", ratio=0.45)
    light((5, -3, 2), 110, 3, "e4f1ff")
    box(None, mat(floor, 0.72, 0, "cloth"), (0, 0, -0.055), (35, 35, 0.1))
    ivory = mat("fff1d2", 0.24)
    black = mat("10171d", 0.235)
    brass = mat("eab664", 0.24, 0.65)
    scarlet = mat("ad120f")
    jade = mat("035c46")
    midnight = mat("14294f")


def grid(root, step, m, wide=0.027):
    for i in range(-7, 8):
        box(root, m, (i * step, 0, 0), (wide, 23, 0.005))
        box(root, m, (0, i * step, 0), (23, wide, 0.005))


def go():
    studio("go", 47, "165151", 0.42)
    base = group(1.47, -0.28, 0, -25)
    grid(base, 1.48, mat("caab69", 0.45, 0.35), 0.023)
    white = mat("fff8e8", 0.21)
    for i, j, is_white in [
        (0, 0, 0),
        (0, 1, 1),
        (1, 0, 0),
        (1, -1, 1),
        (2, 0, 1),
        (-1, 1, 1),
        (2, 1, 0),
        (-1, 3, 0),
        (0, 2, 0),
        (-1, -1, 1),
        (1, -2, 0),
    ]:
        ball(
            base,
            white if is_white else black,
            (1.48 * i, 1.48 * j, 0.314),
            0.703,
            0.318,
        )
    for i, j in [(-2, 0), (1, 2), (-2, -3), (1, -3)]:
        disk(base, brass, (1.48 * i, 1.48 * j, 0.005), 0.077, 0.009)


def xiangqi():
    studio("xiangqi", 37, "872927", 0.55)
    base = group(1.25, 0.0, 0, 19)
    grid(base, 2.26, mat("df9c55", 0.39, 0.45), 0.035)
    wood = mat("f4c07b", 0.36, 0, "wood")
    red = mat("a70709", 0.36)
    ink = mat("201411", 0.25)

    def piece(x, y, z, a, txt, p):
        root = group(x, y, z, a)
        disk(root, wood, (0, 0, 0.312), 1.14, 0.624, 0.108)
        ring(root, ink, 0.177, 1.136, 0.012)
        ring(root, ink, 0.23, 1.136, 0.01)
        ring(root, p, 0.622, 0.973, 0.023)
        ring(root, p, 0.623, 0.911, 0.012)
        print_text(root, p, (0, 0, 0.632), txt, 1.44)

    piece(1.15, -0.8, 0, -17, "帥", red)
    piece(3.25, 0.7, 0, 17, "將", ink)
    piece(0.82, 1.62, 0, -6, "馬", ink)
    piece(3.72, -1.78, 0, 24, "炮", red)


def mahjong():
    studio("mahjong", 36, "05604e", 0.56)

    def tile(x, y, z, a, kind):
        root = group(x, y, z, a)
        box(root, jade, (0, 0, 0.193), (1.49, 2.05, 0.393), 0.121)
        box(root, ivory, (0, 0, 0.64), (1.49, 2.05, 0.755), 0.113)
        ink = mat("0d2536")
        if kind == "dot":
            for i, j, m in [
                (-1, 1, jade),
                (1, 1, midnight),
                (-1, -1, midnight),
                (1, -1, jade),
                (0, 0, scarlet),
            ]:
                for radius, material, z0 in [
                    (0.244, m, 1.019),
                    (0.158, ivory, 1.022),
                    (0.102, m, 1.024),
                ]:
                    disk(root, material, (i * 0.363, j * 0.636, z0), radius, 0.004)
        if kind == "wan":
            print_text(root, ink, (0, 0.52, 1.025), "一", 1.12)
            print_text(root, scarlet, (0, -0.273, 1.025), "萬", 1.04)
        if kind == "zhong":
            print_text(root, scarlet, (0, 0, 1.025), "中", 1.4)
        if kind == "fa":
            print_text(root, jade, (0, 0, 1.025), "發", 1.37)

    tile(1.16, 1.52, 0, 12, "fa")
    tile(3.09, 1.65, 0, -9, "dot")
    tile(1.05, -1.11, 0, 14, "zhong")
    tile(3.09, -0.87, 0, -15, "wan")


def army():
    studio("army-chess", 34, "ae642d", 0.5)
    root = group(2.2, -0.45, 0, 21)
    line = mat("efd498", 0.55, 0.15)
    for i in [-2.6, 0, 2.6]:
        box(root, line, (i, 0, 0), (0.025, 19, 0.002))
    for i in [-3.6, -1.8, 0, 1.8, 3.6]:
        box(root, line, (0, i, 0), (17, 0.026, 0.003))
    for j in (-0.052, 0.052):
        box(root, line, (0, 1.8 + j, 0.004), (17, 0.035, 0.003))
    for i in range(-21, 26):
        box(root, line, (i * 0.166, 1.8, 0.004), (0.035, 0.22, 0.005))

    def block(x, y, z, a, txt, m):
        root = group(x, y, z, a)
        box(root, m, (0, 0, 0.34), (2.71, 1.526, 0.67), 0.107)
        box(root, brass, (0, 0, 0.678), (2.48, 1.315, 0.014), 0.006)
        box(root, m, (0, 0, 0.687), (2.424, 1.255, 0.009))
        if txt:
            print_text(root, ivory, (0, 0, 0.707), txt, 0.94)
        else:
            p = [
                (
                    0.55 * cos(i * pi / 5 + pi / 2) * (0.5 if i % 2 else 1),
                    0.55 * sin(i * pi / 5 + pi / 2) * (0.5 if i % 2 else 1),
                    0.719,
                )
                for i in range(10)
            ]
            data = bpy.data.meshes.new("star")
            data.from_pydata(p, [], [list(range(10))])
            star = bpy.data.objects.new("badge", data)
            bpy.context.collection.objects.link(star)
            attach(star, brass, root)
            for s in [-1, 1]:
                for i in range(2):
                    box(
                        root,
                        brass,
                        (s * (0.83 + 0.045 * i), 0.12 - i * 0.2, 0.71),
                        (0.45 - i * 0.09, 0.094, 0.015),
                    ).rotation_euler.z = s * 0.26

    blue = mat("152e4a", 0.29)
    red = mat("ac2319", 0.26)
    block(2.52, 1.94, 0, -14, "", blue)
    block(1.43, -0.21, 0, 16, "司令", red)
    block(2.6, -2.15, 0, 6, "军旗", blue)


def chess():
    studio("chess", 64, "1e3052", 1.72)
    board = group(1.04, -0.22, 0, -23)
    light_square = mat("516380", 0.38, 0.1)
    for i in range(-5, 6):
        for j in range(-5, 6):
            if not (i + j) % 2:
                box(board, light_square, (1.84 * i, 1.84 * j, 0), (1.839, 1.839, 0.01))

    def lathe(parent, m, profile):
        n = 96
        verts = [
            (r * cos(j * 2 * pi / n), r * sin(j * 2 * pi / n), z)
            for r, z in profile
            for j in range(n)
        ]
        faces = [
            (i * n + j, i * n + (j + 1) % n, (i + 1) * n + (j + 1) % n, (i + 1) * n + j)
            for i in range(len(profile) - 1)
            for j in range(n)
        ]
        data = bpy.data.meshes.new("turned")
        data.from_pydata(verts, [], faces)
        ob = bpy.data.objects.new("piece", data)
        bpy.context.collection.objects.link(ob)
        attach(ob, m, parent)
        for p in data.polygons:
            p.use_smooth = True

    king = group(1.11, -0.24, 0.01, -14)
    dark = mat("101622", 0.225)
    for g, m in [(king, ivory), (group(3.2, 0.66, 0.01, 4), dark)]:
        lathe(
            g,
            m,
            [
                (0, 0),
                (0.79, 0),
                (0.86, 0.05),
                (0.88, 0.12),
                (0.88, 0.17),
                (0.84, 0.22),
                (0.78, 0.24),
                (0.82, 0.31),
                (0.79, 0.4),
                (0.68, 0.53),
                (0.58, 0.57),
                (0.58, 0.61),
                (0.63, 0.65),
                (0.61, 0.71),
                (0.49, 0.74),
                (0.415, 0.89),
                (0.34, 1.16),
                (0.287, 1.51),
                (0.29, 1.7),
                (0.325, 1.88),
                (0.44, 2.01),
                (0.58, 2.06),
                (0.62, 2.12),
                (0.61, 2.17),
                (0.52, 2.22),
                (0.46, 2.22),
                (0.46, 2.27),
                (0.5, 2.31),
                (0.48, 2.35),
                (0.38, 2.37),
                (0.36, 2.48),
                (0.4, 2.62),
                (0.57, 2.95),
                (0.58, 3.01),
                (0.54, 3.035),
                (0, 3.04),
            ],
        )
        ring(g, brass, 0.24, 0.795, 0.026)
        ring(g, brass, 2.236, 0.475, 0.035)
        ring(g, brass, 2.95, 0.56, 0.022)
        if g == king:
            ball(g, m, (0, 0, 3.05), 0.41, 0.153)
            box(g, m, (0, 0, 3.53), (0.184, 0.178, 0.84), 0.037)
            box(g, m, (0, 0, 3.61), (0.643, 0.184, 0.176), 0.036)
        else:
            ball(g, m, (0, 0, 3.03), 0.42, 0.26)
            ball(g, brass, (0, 0, 3.33), 0.13, 0.13)
    pawn = group(2.86, -1.57, 0.01, -18)
    lathe(
        pawn,
        dark,
        [
            (0, 0),
            (0.64, 0),
            (0.68, 0.05),
            (0.69, 0.14),
            (0.66, 0.18),
            (0.59, 0.21),
            (0.65, 0.28),
            (0.6, 0.38),
            (0.46, 0.46),
            (0.445, 0.51),
            (0.385, 0.54),
            (0.29, 0.77),
            (0.265, 0.92),
            (0.26, 1.1),
            (0.34, 1.17),
            (0.413, 1.19),
            (0.43, 1.25),
            (0.365, 1.33),
            (0.305, 1.36),
            (0, 1.37),
        ],
    )
    ring(pawn, brass, 0.21, 0.6, 0.02)
    ball(pawn, dark, (0, 0, 1.69), 0.462, 0.47)


if __name__ == "__main__":
    for key in sys.argv[sys.argv.index("--") + 1 :]:
        globals()[key]()
        bpy.ops.render.render(write_still=True)
