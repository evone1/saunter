"""Harbour terminal shell and canopy, based on cleared tile 11 photos t05/t06 and OSM footprint."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from unit_kit import *

W, D = 46.72, 26.22
SPRING, RISE = 4.45, 4.0
RIB_COLOURS = (
    'terminalRed',
    'terminalOrange',
    'terminalYellow',
    'terminalGreen',
    'terminalCyan',
    'terminalBlue',
    'terminalViolet',
)

C.update({k: lin(v) for k, v in dict(
    terminalViolet='#8b7890',
    terminalBlue='#668ca6',
    terminalCyan='#649b9a',
    terminalGreen='#78976c',
    terminalYellow='#b4a05f',
    terminalOrange='#bd8155',
    terminalRed='#a95d59',
    terminalRoof='#e7e2d6',
    terminalRoofShade='#d4d0c8',
    terminalWall='#aaa79f',
    terminalGlass='#779398',
    terminalGlassAlt='#66848b',
    terminalMullion='#777872',
    terminalPlinth='#8e887e',
).items()})


def arch_point(x, y):
    mid = -D / 2
    half = D / 2 - 0.7
    t = (y - mid) / half
    return x, y, SPRING + RISE * max(0.0, 1.0 - t * t)


def build(k):
    rib_count = 7 if k.near else 5
    profile_segments = 12 if k.near else 6
    pane_count = 20 if k.near else 10
    x_min, x_max = -W / 2 + 0.75, W / 2 - 0.75
    y_front, y_back = 0.35, -D + 0.35
    floor_z, wall_top = 0.45, 4.35

    k.box((-W / 2, -D, -0.45), (W / 2, 0, 0), 'terminalPlinth', 'block', skip='Z')
    k.box((-W / 2, -D, 0), (W / 2, 0, wall_top), 'terminalWall', 'wall', skip='zY')

    pane_width = W / pane_count
    for i in range(pane_count):
        x0 = -W / 2 + i * pane_width + 0.12
        x1 = -W / 2 + (i + 1) * pane_width - 0.12
        colour = 'terminalGlass' if i % 3 else 'terminalGlassAlt'
        k.poly('paint', [
            (x0, 0.08, floor_z),
            (x1, 0.08, floor_z),
            (x1, 0.08, wall_top - 0.16),
            (x0, 0.08, wall_top - 0.16),
        ], colour, Y, shade=[0.88, 0.94, 1.0, 0.94])
        k.box((x0 - 0.06, 0.0, floor_z), (x0 + 0.06, 0.18, wall_top), 'terminalMullion', skip='zZ')

    k.box((-W / 2, 0.0, floor_z - 0.08), (W / 2, 0.18, floor_z + 0.12), 'terminalMullion', skip='zyZ')
    k.box((-W / 2, 0.0, wall_top - 0.18), (W / 2, 0.18, wall_top + 0.04), 'terminalMullion', skip='zyZ')
    door_half = 1.65
    for x0, x1 in ((-door_half, -0.08), (0.08, door_half)):
        k.poly('paint', [
            (x0, 0.11, floor_z + 0.08),
            (x1, 0.11, floor_z + 0.08),
            (x1, 0.11, wall_top - 0.24),
            (x0, 0.11, wall_top - 0.24),
        ], 'terminalGlassAlt', Y, shade=[0.82, 0.9, 1.0, 0.9])
    k.box((-door_half, -0.02, floor_z + 0.02), (-door_half + 0.09, 0.2, wall_top - 0.16), 'terminalMullion', skip='zZ')
    k.box((door_half - 0.09, -0.02, floor_z + 0.02), (door_half, 0.2, wall_top - 0.16), 'terminalMullion', skip='zZ')

    ribs = np.linspace(x_min, x_max, rib_count)
    ys = np.linspace(y_back, y_front, profile_segments + 1)
    profiles = [[arch_point(float(x), float(y)) for y in ys] for x in ribs]

    for i, x in enumerate(ribs):
        colour = RIB_COLOURS[round(i * (len(RIB_COLOURS) - 1) / (rib_count - 1))]
        k.tube(profiles[i], 0.3, [colour], 8)
        for y in (y_front, y_back):
            k.box((x - 0.28, y - 0.3, 0.12), (x + 0.28, y + 0.3, SPRING),
                  colour, skip='zZ')

    for i in range(rib_count - 1):
        x0, x1 = ribs[i] + 0.32, ribs[i + 1] - 0.32
        for j in range(profile_segments):
            a0, a1 = arch_point(x0, float(ys[j])), arch_point(x0, float(ys[j + 1]))
            b0, b1 = arch_point(x1, float(ys[j])), arch_point(x1, float(ys[j + 1]))
            k.poly('paint', [a0, b0, b1, a1], 'terminalRoof', (0, 0, 1),
                   shade=[0.93, 1.0, 1.0, 0.93])
            k.poly('paint', [(a0[0], a0[1], a0[2] - 0.12),
                             (b0[0], b0[1], b0[2] - 0.12),
                             (b1[0], b1[1], b1[2] - 0.12),
                             (a1[0], a1[1], a1[2] - 0.12)],
                   'terminalRoofShade', (0, 0, -1), shade=[0.9, 0.94, 0.94, 0.9])

    for x in (-W / 2 + 0.4, W / 2 - 0.4):
        k.box((x - 0.16, -D + 0.4, 0), (x + 0.16, -D + 0.58, wall_top), 'terminalMullion', skip='zZ')


run('harbour-terminal', {'p04f-t11-harbour-terminal': build})
