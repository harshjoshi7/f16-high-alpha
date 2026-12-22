"""Checks of the tables, the equations and the port that do not need the full validation run."""
import json
import math
import shutil
import subprocess
import sys
from pathlib import Path

import pytest

from f16 import aero, motion
from f16.scenarios import fly, start
from f16.sim import trim

ROOT = Path(__file__).parent.parent
D = json.loads((ROOT / "web" / "data" / "tp1538.json").read_text(encoding="utf8"))


def test_table_shapes():
    n, m = len(D["alpha"]), len(D["beta"])
    assert (n, m) == (20, 19)
    for key in ("CX", "CZ", "Cm"):
        assert len(D[key]) == len(D["dh5"]) and all(len(t) == n and all(len(row) == m for row in t) for t in D[key])
    assert D["alpha"] == sorted(D["alpha"]) and D["beta"] == sorted(D["beta"])


def test_interpolation_returns_the_printed_points():
    for i, a in enumerate(D["alpha"]):
        j = D["beta"].index(0)
        cx = aero.coefficients(a, 0, 0, 0, 0, 25, 0, 0, 0, 0, 100)[0]
        assert cx == pytest.approx(D["CX"][D["dh5"].index(0)][i][j], abs=1e-12)


def test_moving_the_cg_aft_adds_nose_up_moment_when_lifting():
    forward = aero.coefficients(20, 0, 0, 0, 0, 25, 0, 0, 0, 0, 100, 0.35)
    aft = aero.coefficients(20, 0, 0, 0, 0, 25, 0, 0, 0, 0, 100, 0.375)
    assert aft[4] - forward[4] == pytest.approx(-forward[2] * 0.025)


def test_atmosphere_against_us_standard_1976():
    # Printed values at 0 and 11 km geopotential
    rho, p, a = motion.atmosphere(0)
    assert (rho, p, a) == (pytest.approx(1.2250, abs=1e-4), pytest.approx(101325), pytest.approx(340.294, abs=1e-3))
    rho, p, _ = motion.atmosphere(6356766 * 11000 / (6356766 - 11000))
    assert (rho, p) == (pytest.approx(0.36391, abs=1e-5), pytest.approx(22632, abs=1))


def test_trimmed_aircraft_stays_put():
    ac = trim(9144, mach=0.6)
    first = ac.report()
    for _ in range(300):
        ac.step()
    last = ac.report()
    # The control law holds exactly 1 g, but level flight nose-up needs slightly less, so the angle creeps up a little
    assert abs(last["alpha"] - first["alpha"]) < 0.1 and abs(last["h"] - first["h"]) < 0.5 and abs(last["phi"]) < 0.05


def test_smaller_steps_give_the_same_flight():
    a, _ = fly("roll", 6, system="B")
    b, _ = fly("roll", 6, system="B", dt=0.005)
    assert a[-1]["alpha"] == pytest.approx(b[-1]["alpha"], abs=0.3)


def test_quaternion_stays_unit_length():
    ac = start("roll")
    for _ in range(500):
        ac.step()
    assert math.hypot(*ac.y[6:10]) == pytest.approx(1, abs=1e-6)


@pytest.mark.skipif(shutil.which("node") is None, reason="needs Node.js")
def test_javascript_matches_python():
    subprocess.run([sys.executable, str(ROOT / "tools" / "reference.py")], check=True)
    out = subprocess.run(["node", str(ROOT / "tests" / "js" / "check_port.mjs")], capture_output=True, text=True)
    assert out.returncode == 0, out.stdout + out.stderr
