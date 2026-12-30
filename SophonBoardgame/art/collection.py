"""Procedural still lifes for the extended collection."""

import sys, os

sys.path.insert(0, os.path.dirname(__file__))
import render as r
from render import group, box, disk, mat, ball, print_text, ring, bpy, grid
from math import pi, sin, cos

floors = "1e4255 286346 2a535d a34b22 217060 75313b 244c88 8c2833 116158 5d4979 674530 872e25 2b6471 803632 574439 395868 80512a 4c4866 286760 376252 232f58 942c45 075440 443462 185078 544738 315472 a3512b 74314a 277373".split()
names = "gomoku reversi chinese-checkers ludo jungle checkers connect4 doudizhu guandan sudoku four-army banqi klotski backgammon shogi janggi mancala morris hex tractor bridge hearts solitaire spider freecell minesweeper tangram sokoban hanoi tictactoe".split()


def draw(n):
    name = names[n]
    r.studio(name, 39, floors[n], 0.45)
    white, black, gold, red, blue, green = (
        r.ivory,
        r.black,
        r.brass,
        r.scarlet,
        r.midnight,
        r.jade,
    )
    wood = mat("eabb78", 0.34, 0, "wood")
    orange = mat("ee9124")
    teal = mat("119795")

    def label(root, s, m, z, size):
        print_text(root, m, (0, 0, z), s, size)

    def tile(x, y, a, s, m, c, w=1.65, h=1.65):
        o = group(x, y, 0, a)
        box(o, m, (0, 0, 0.28), (w, h, 0.56), 0.09)
        label(o, s, c, 0.575, 1.17 if len(s) == 1 else 0.91)

    if n in [7, 8, 19, 20, 21, 22, 23, 24]:
        for i, s in enumerate(
            ["A♠", "2♥", "5♦", "K♣", "Q♥", "A♦", "7♠", "J♣"][
                [7, 8, 19, 20, 21, 22, 23, 24].index(n)
            ]
            + ("K♦" if n % 2 == 0 else "A♠")
        ):
            if i % 2:
                continue
            pair = (
                ["A♠", "2♥", "5♦", "K♣", "Q♥", "A♦", "7♠", "J♣"][
                    [7, 8, 19, 20, 21, 22, 23, 24].index(n)
                ]
                if i == 0
                else ("K♦" if n % 2 == 0 else "A♠")
            )
            c = red if pair[1] in "♥♦" else black
            o = group(2.58 - i * 0.69, 1 - i * 1.03, 0.01 + i * 0.105, -15 + i * 16)
            box(o, white, (0, 0, 0.085), (2.1, 3.05, 0.17), 0.075)
            for k in [-1, 1]:
                a = print_text(o, c, (k * 0.75, -k * 1.14, 0.185), pair[0], 0.48)
                a.rotation_euler.z = (k + 1) * pi / 2
            label(o, pair[1], c, 0.18, 1.25)
    elif n in [0, 1, 5, 17, 18]:
        base = group(1.71, 0.07, 0, 16 if n % 2 else -21)
        if n == 17:
            for j in [2, 3.2, 4.4]:
                for k in [-1, 1]:
                    box(base, gold, (k * j, 0, 0.01), (0.04, 2 * j, 0.01))
                    box(base, gold, (0, k * j, 0.01), (2 * j, 0.04, 0.01))
            for x, y, m in [
                (2, 0, white),
                (0, 2, black),
                (2, 2, white),
                (0, -2, black),
                (-1.1, -0.3, white),
            ]:
                disk(base, m, (x, y, 0.24), 0.81, 0.49, 0.16)
        elif n == 18:
            for i in range(-4, 4):
                for j in range(-4, 4):
                    x = i * 1.45 + 0.725 * j
                    y = j * 1.26
                    bpy.ops.mesh.primitive_cylinder_add(
                        vertices=6, radius=0.814, depth=0.16, location=(x, y, 0.06)
                    )
                    r.attach(bpy.context.object, teal, base)
                    if (i, j) in [(0, 0), (1, 0), (0, 1), (-1, 1), (0, -1), (1, -1)]:
                        disk(
                            base,
                            red if i == 0 else blue,
                            (x, y, 0.27),
                            0.62,
                            0.25,
                            0.085,
                        )
        else:
            step = 1.36
            if n == 5:
                for x in range(-6, 6):
                    for y in range(-4, 5):
                        if (x + y) % 2 == 0:
                            box(
                                base,
                                wood,
                                (x * step, y * step, 0.001),
                                (step, step, 0.012),
                            )
            grid(base, step, gold)
            for i, j, c in [
                (0, 0, 1),
                (1, 0, 0),
                (0, 1, 0),
                (-1, 1, 1),
                (0, -1, 1),
                (1, -1, 1),
                (2, 1, 0),
                (1, 2, 0),
                (-1, 2, 1),
                (-1, 0, 0),
            ]:
                m = white if c else black
                x = i * step
                y = j * step
                if n == 0:
                    ball(base, m, (x, y, 0.31), 0.635, 0.304)
                elif n == 5:
                    if (i + j) % 2 == 0:
                        disk(base, red if c else black, (x, y, 0.23), 0.61, 0.44, 0.052)
                        disk(base, gold, (x, y, 0.444), 0.48, 0.023)
                        disk(base, red if c else black, (x, y, 0.468), 0.405, 0.032)
                else:
                    disk(base, m, (x + 0.58, y - 0.65, 0.165), 0.61, 0.33, 0.055)
                    disk(
                        base,
                        white if not c else black,
                        (x + 0.58, y - 0.65, 0.09),
                        0.615,
                        0.17,
                        0.034,
                    )
    elif n in [2, 3, 6, 16]:
        root = group(1.81, 0, 0.01, 18)
        colors = [red, teal, orange, white, green]
        if n == 6:
            box(root, blue, (0, 0, 0.06), (10, 12, 0.15), 0.05)
        for i in range(-4, 5):
            for j in range(-3, 4):
                x = i * 1.41 + (0.7 * (j % 2) if n == 2 else 0)
                y = j * 1.42
                if n == 3:
                    box(
                        root,
                        colors[(i + j) % 5],
                        (x, y, 0.01),
                        (1.39, 1.39, 0.045),
                        0.04,
                    )
                    if (i, j) in [(0, -1), (1, 0), (0, 1)]:
                        m = colors[(i + j + 4) % 5]
                        disk(root, m, (x, y, 0.2), 0.58, 0.34, 0.11)
                        bpy.ops.mesh.primitive_cone_add(
                            vertices=64,
                            radius1=0.49,
                            radius2=0.21,
                            depth=1,
                            location=(x, y, 0.7),
                        )
                        r.attach(bpy.context.object, m, root)
                        ball(root, m, (x, y, 1.39), 0.422, 0.422)
                elif n == 6:
                    disk(root, black, (x, y, 0.15), 0.61, 0.04)
                    if i >= -1 and j < 2 and abs(i + j) < 3:
                        disk(
                            root,
                            red if (i + j) % 3 else orange,
                            (x, y, 0.24),
                            0.551,
                            0.22,
                            0.063,
                        )
                elif n == 16:
                    disk(root, wood, (x, y, 0.14), 0.69, 0.28, 0.06)
                    disk(root, black, (x, y, 0.287), 0.55, 0.02)
                    for k in range(3):
                        ball(
                            root,
                            colors[(i + j + k) % 5],
                            (
                                x + 0.29 * cos(k * 2.094),
                                y + 0.29 * sin(k * 2.094),
                                0.43,
                            ),
                            0.205,
                            0.2,
                        )
                else:
                    disk(root, gold, (x, y, 0.04), 0.21, 0.06)
                    if abs(i + j) < 2 and i >= -1:
                        ball(root, colors[(i + j * 2) % 5], (x, y, 0.61), 0.62, 0.62)
    elif n == 28:
        o = group(1.86, 0, 0, 0)
        disk(o, wood, (0, 0, 1.45), 0.174, 2.94)
        for k, m in enumerate([blue, teal, orange, red]):
            ring(o, m, 0.28 + k * 0.55, 1.45 - 0.287 * k, 0.28)
    elif n == 25:
        for x, y in [(1.15, 0), (3.47, 1.4), (3.28, -1.43)]:
            o = group(x, y, 0.9, 0)
            ball(o, black, (0, 0, 0), 0.86, 0.86)
            for k in range(12):
                a = k * pi / 6
                ball(o, gold, (0.835 * cos(a), 0.835 * sin(a), 0), 0.118, 0.118)
            disk(o, red, (0, 0, 0.86), 0.28, 0.18, 0.04)
    elif n == 26:
        for i, (x, y) in enumerate(
            [(1.6, 1.25), (1.6, -0.55), (3.3, 0.1), (0.1, -1.35), (3, -1.81)]
        ):
            bpy.ops.mesh.primitive_cylinder_add(
                vertices=3, radius=1.14, depth=0.38, location=(x, y, 0.2)
            )
            o = r.attach(bpy.context.object, [teal, orange, red, white, green][i])
            o.rotation_euler.z = i * pi
            r.round_edges(o, 0.04)
    elif n in [4, 11, 15]:
        for i, (x, y) in enumerate(
            [(1, -1.07), (2.8, 1.16), (3.55, -1.44), (0.21, 1.53)]
        ):
            o = group(x, y, 0, (-1) ** i * 16)
            disk(o, wood if n != 4 else white, (0, 0, 0.34), 1.11, 0.68, 0.098)
            ring(o, red if i % 2 == 0 else black, 0.68, 0.934, 0.039)
            label(
                o,
                {4: "虎獅象鼠", 11: "炮帥車兵", 15: "漢楚車馬"}[n][i],
                red if i % 2 == 0 else black,
                0.69,
                1.41,
            )
    elif n == 10:
        for i, s in enumerate(["司令", "军长", "工兵"]):
            tile(
                2.33 if i != 1 else 1.35,
                1.96 - 2 * i,
                -12 if i != 1 else 12,
                s,
                [green, red, blue][i],
                white,
                2.8,
                1.52,
            )
    elif n == 14:
        for i, (x, y) in enumerate(
            [(1.4, -1), (2.73, 1.49), (3.63, -1.33), (0.42, 1.74)]
        ):
            o = group(x, y, 0, (-1) ** i * 10)
            bpy.ops.mesh.primitive_cylinder_add(
                vertices=5, radius=1.27, depth=0.48, location=(0, 0, 0.24)
            )
            ob = r.attach(bpy.context.object, wood, o)
            r.round_edges(ob, 0.06)
            label(o, "王飛歩角"[i], black, 0.494, 1.48)
    else:
        grid(group(1.72, 0, 0, 0), 1.83, gold)
        for i, (x, y) in enumerate([(1, -1.15), (3, 1.06), (3, -1.15), (1, 1.06)]):
            if n == 27:
                o = group(x, y, 0, -7)
                box(o, wood, (0, 0, 0.8), (1.7, 1.7, 1.6), 0.07)
                for sign in [-1, 1]:
                    ob = box(
                        o,
                        gold,
                        (0, 0, 1.63),
                        (0.17, 2, 0.095),
                        0.01,
                    )
                    ob.rotation_euler.z = sign * 0.785
            else:
                tile(
                    x,
                    y,
                    -7 if i % 2 else 8,
                    {9: "9752", 12: "曹关张赵", 13: "⚄⚂⚅⚀", 29: "XOXX"}[n][i],
                    (red if i == 0 else wood) if n == 12 else white,
                    red if i in [1, 2] else blue,
                )
    bpy.ops.render.render(write_still=True)


for key in sys.argv[sys.argv.index("--") + 1 :]:
    draw(names.index(key))
