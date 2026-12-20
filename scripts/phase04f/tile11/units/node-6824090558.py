"""Level B reconstruction of the frontage shown in photo t18."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from unit_kit import *

W, D = 6.93, 16.99
FACADE = 9.8

C.update({k: lin(v) for k, v in dict(
    baihaiWall="#d2bcb0",
    baihaiTrim="#e7d8c8",
    baihaiFascia="#b9756e",
    baihaiGlass="#678e9b",
    baihaiGlassShade="#527985",
    baihaiShutter="#688fa1",
    baihaiShutterLine="#94b5bd",
    baihaiDoor="#557b88",
    baihaiRoof="#978f85",
    baihaiPlinth="#a59a8f",
).items()})


def build(k):
    k.box((-W / 2, -D, 0.3), (W / 2, 0, FACADE), "baihaiWall", "wall", skip="Y")
    k.box((-W / 2, -D, 0), (W / 2, 0, 0.38), "baihaiPlinth", "block", skip="Y")
    k.box((-W / 2, -D, FACADE), (W / 2, 0, FACADE + 0.12), "baihaiRoof", "block", skip="Y")

    k.poly("wall", [
        (-W / 2, 0.025, 0.38),
        (W / 2, 0.025, 0.38),
        (W / 2, 0.025, FACADE),
        (-W / 2, 0.025, FACADE),
    ], "baihaiWall", Y)

    k.box((-W / 2, -0.12, 3.12), (W / 2, 0.18, 3.34), "baihaiTrim")
    k.box((-W / 2 + 0.45, -0.10, 3.52), (W / 2 - 0.45, 0.16, 3.96), "baihaiFascia")
    k.box((-W / 2, -0.12, 6.64), (W / 2, 0.16, 6.82), "baihaiTrim")
    k.box((-W / 2, -0.12, 9.42), (W / 2, 0.16, 9.62), "baihaiTrim")

    shutter = (-1.9, -0.1)
    k.poly("paint", [
        (shutter[0], 0.09, 0.55),
        (shutter[1], 0.09, 0.55),
        (shutter[1], 0.09, 2.82),
        (shutter[0], 0.09, 2.82),
    ], "baihaiShutter", Y)
    for z in (0.82, 1.12, 1.42, 1.72, 2.02, 2.32, 2.62):
        k.box((shutter[0], 0.10, z), (shutter[1], 0.16, z + 0.035), "baihaiShutterLine")
    k.box((shutter[0] - 0.1, -0.02, 0.46), (shutter[0] + 0.04, 0.17, 2.94), "baihaiTrim")
    k.box((shutter[1] - 0.04, -0.02, 0.46), (shutter[1] + 0.1, 0.17, 2.94), "baihaiTrim")
    k.box((shutter[0] - 0.1, -0.02, 2.84), (shutter[1] + 0.1, 0.17, 2.98), "baihaiTrim")

    door = (1.0, 2.25)
    k.poly("paint", [
        (door[0], 0.09, 0.42),
        (door[1], 0.09, 0.42),
        (door[1], 0.09, 2.8),
        (door[0], 0.09, 2.8),
    ], "baihaiDoor", Y)
    k.box((door[0] - 0.12, -0.02, 0.35), (door[0] + 0.02, 0.18, 2.92), "baihaiTrim")
    k.box((door[1] - 0.02, -0.02, 0.35), (door[1] + 0.12, 0.18, 2.92), "baihaiTrim")
    k.box((door[0] - 0.12, -0.02, 2.84), (door[1] + 0.12, 0.18, 2.98), "baihaiTrim")

    for z0, z1 in ((4.45, 5.95), (7.2, 8.7)):
        for x in (-1.55, 1.35):
            k.window(
                (x - 0.62, 0.025, 0),
                (x + 0.62, 0.025, 0),
                z0,
                z1,
                Y,
                region="lattice",
                frame="baihaiTrim",
                deep=0.16,
            )

    for z0, z1 in ((4.7, 5.95), (7.3, 8.55)):
        k.window(
            (W / 2, -4.6, 0),
            (W / 2, -3.4, 0),
            z0,
            z1,
            (1, 0, 0),
            region="lattice",
            frame="baihaiTrim",
            deep=0.12,
        )
        k.window(
            (-W / 2, -11.2, 0),
            (-W / 2, -10.0, 0),
            z0,
            z1,
            (-1, 0, 0),
            region="lattice",
            frame="baihaiTrim",
            deep=0.12,
        )

    parapet = FACADE + 0.12
    for lo, hi in (
        ((-W / 2, -D, parapet), (W / 2, -D + 0.22, parapet + 0.42)),
        ((-W / 2, -0.22, parapet), (W / 2, 0, parapet + 0.42)),
        ((-W / 2, -D, parapet), (-W / 2 + 0.22, 0, parapet + 0.42)),
        ((W / 2 - 0.22, -D, parapet), (W / 2, 0, parapet + 0.42)),
    ):
        k.box(lo, hi, "baihaiTrim")


run("node-6824090558", {"p04f-t11-node-6824090558": build})
