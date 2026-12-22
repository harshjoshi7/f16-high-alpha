"""Replay the same control-surface movements through JSBSim and through this project's model.

JSBSim (LGPL, development-only) computes the aerodynamics from an aircraft file generated here from the NASA
tables, and the motion with its own equations. None of JSBSim's own aircraft files is used.
    python tools/jsbsim_compare.py
"""
import json
import sys
import tempfile
from math import cos, radians, sin
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent.parent))
from f16 import aero, sim
from f16.aero import D, FT, LB, SLUGFT2
from f16.scenarios import Pilot, start

A, B = "aero/alpha-deg", "aero/beta-deg"
NAMES = {"dh": "ext/dh", "a": "ext/a20", "rud": "ext/r30", "lef": "ext/lef", "sb": "ext/sb", "asym": "ext/asym", "X": "ext/x"}


def t1(name):
    rows = "\n".join(f"{a} {v!r}" for a, v in zip(D["alpha"], D[name] if isinstance(name, str) else name))
    return f'<table><independentVar lookup="row">{A}</independentVar><tableData>\n{rows}\n</tableData></table>'


def body2(t, cols):
    return " ".join(map(str, cols)) + "\n" + "\n".join(f"{a} " + " ".join(map(repr, r)) for a, r in zip(D["alpha"], t))


def t2(t, cols=None, var=B):
    return (f'<table><independentVar lookup="row">{A}</independentVar><independentVar lookup="column">{var}</independentVar>'
            f'<tableData>\n{body2(t, cols or D["beta"])}\n</tableData></table>')


def t3(t, breaks):
    data = "".join(f'<tableData breakPoint="{b}">\n{body2(x, D["beta"])}\n</tableData>' for b, x in zip(breaks, t))
    return (f'<table><independentVar lookup="row">{A}</independentVar><independentVar lookup="column">{B}</independentVar>'
            f'<independentVar lookup="table">{NAMES["dh"]}</independentVar>{data}</table>')


add = lambda *x: "<sum>" + "".join(x) + "</sum>"
mul = lambda *x: "<product>" + "".join(x) + "</product>"
sub = lambda *x: "<difference>" + "".join(x) + "</difference>"
prop = lambda p: f"<property>{p}</property>"
num = lambda v: f"<value>{v!r}</value>"
fn = lambda name, x: f'<function name="{name}">{x}</function>'
LEF = prop(NAMES["lef"])
QH, PH, RH = prop("ext/qh"), prop("ext/ph"), prop("ext/rh")


def longitudinal(c):
    x = [t3(D[c], D["dh5"]), mul(sub(t2(D[c + "_lef"]), t2(D[c][2])), LEF), mul(t1(f"d{c}_sb"), prop(NAMES["sb"])),
         mul(QH, add(t1(c + "q"), mul(t1(f"d{c}q_lef"), LEF)))]
    if c == "Cm":
        eta = "".join(f"{a} {e}\n" for a, e in zip(D["dh5"], D["eta_dh"]))
        x[0] = mul(x[0], f'<table><independentVar lookup="row">{NAMES["dh"]}</independentVar><tableData>\n{eta}</tableData></table>')
        x += [t1("dCm"), t2(D["dCm_ds"], D["dh7"], NAMES["dh"])]
    return add(*x)


def lateral(c):
    base = D[c] if c == "CY" else D[c][1]
    ail = sub(t2(D[c + "_da"]), t2(base))
    x = [t2(D[c]) if c == "CY" else t3(D[c], D["dh3"]), mul(sub(t2(D[c + "_lef"]), t2(base)), LEF),
         mul(prop(NAMES["a"]), add(ail, mul(LEF, sub(t2(D[c + "_da_lef"]), t2(D[c + "_lef"]), ail)))),
         mul(sub(t2(D[c + "_dr"]), t2(base)), prop(NAMES["rud"])),
         mul(RH, add(t1(c + "r"), mul(t1(f"d{c}r_lef"), LEF))), mul(PH, add(t1(c + "p"), mul(t1(f"d{c}p_lef"), LEF))),
         mul(t1(D["asym"][c]), prop(NAMES["asym"]))]
    if c != "CY":
        x.append(mul(t1(f"d{c}beta"), prop(B)))
    return add(*x)


def aircraft_xml():
    qs = prop("aero/qbar-psf") + prop("metrics/Sw-sqft")
    half = lambda rate, length: mul(prop(rate), num(length / 2), f"<quotient>{num(1.0)}{prop('velocities/vt-fps')}</quotient>")
    he = 216.9 / SLUGFT2
    fns = [fn("ext/qh", half("velocities/q-aero-rad_sec", 11.32)), fn("ext/ph", half("velocities/p-aero-rad_sec", 30.0)),
           fn("ext/rh", half("velocities/r-aero-rad_sec", 30.0))]
    fns += [fn(f"aero/coefficient/{c}", longitudinal(c)) for c in ("CX", "CZ", "Cm")]
    fns += [fn(f"aero/coefficient/{c}", lateral(c)) for c in ("CY", "Cl", "Cn")]
    axis = lambda n, *f: f'<axis name="{n}">{"".join(f)}</axis>'
    k = lambda c: prop(f"aero/coefficient/{c}")
    return f"""<?xml version="1.0"?>
<fdm_config name="tp1538" version="2.0" release="ALPHA">
<metrics><wingarea unit="FT2">300</wingarea><wingspan unit="FT">30</wingspan><chord unit="FT">11.32</chord>
<location name="AERORP" unit="IN"><x>0</x><y>0</y><z>0</z></location></metrics>
<mass_balance negated_crossproduct_inertia="false"><ixx unit="SLUG*FT2">9496</ixx><iyy unit="SLUG*FT2">55814</iyy><izz unit="SLUG*FT2">63100</izz>
<ixz unit="SLUG*FT2">982</ixz><emptywt unit="LBS">20500</emptywt>
<location name="CG" unit="IN"><x>0</x><y>0</y><z>0</z></location></mass_balance>
<ground_reactions/><propulsion/>
<flight_control name="ext">{"".join(f'<property value="0">{p}</property>' for p in NAMES.values())}</flight_control>
<aerodynamics>{"".join(fns)}
{axis("X", fn("aero/force/X", add(mul(qs, k("CX")), prop(NAMES["X"]))))}
{axis("Y", fn("aero/force/Y", mul(qs, k("CY"))))}
{axis("Z", fn("aero/force/Z", mul(qs, k("CZ"))))}
{axis("ROLL", fn("aero/moment/L", mul(qs, num(30.0), k("Cl"))))}
{axis("PITCH", fn("aero/moment/M", mul(qs, num(11.32), k("Cm"))), fn("aero/moment/HM", mul(num(-he), prop("velocities/r-rad_sec"))))}
{axis("YAW", fn("aero/moment/N", mul(qs, num(30.0), k("Cn"))), fn("aero/moment/HN", mul(num(he), prop("velocities/q-rad_sec"))))}
</aerodynamics></fdm_config>"""


def fly_ours(case, seconds, dt):
    """Closed-loop flight of this model; returns one report per step."""
    if case == "normal":                              # 1 g flight at Mach 0.6 with a pull and a roll
        ac = start("deep")
        ac.y = sim.trim(9144, mach=0.6).y
    else:                                             # settled in the deep stall, measured asymmetries on
        ac = start("deep", asym=True)
        pilot = Pilot("deep", True)
        for i in range(6000):
            if i % 4 == 0:
                pilot.look(ac, ac.report())
            ac.step()
    reports = []
    for i in range(round(seconds / dt) + 1):
        t = i * dt
        if case == "normal":
            ac.pilot["long"] = 60.0 if 1 <= t < 4 else 0.0
            ac.pilot["lat"] = 40.0 if 5 <= t < 6.5 else 0.0
        else:
            ac.pilot["brake"] = 60.0 if t >= 5 else 0.0
        o = ac.report()
        reports.append(o)
        o["thrust"] = aero.thrust(o["power"], o["mach"], o["h"]) / LB
        ac.step(dt)
    return reports


def compare(case, seconds=10.0, dt=0.002):
    import jsbsim
    ours = fly_ours(case, seconds, dt)
    o = ours[0]
    with tempfile.TemporaryDirectory() as tmp:
        folder = Path(tmp) / "aircraft" / "tp1538"
        folder.mkdir(parents=True)
        (folder / "tp1538.xml").write_text(aircraft_xml())
        fdm = jsbsim.FGFDMExec(tmp, None)
        fdm.set_debug_level(0)
        fdm.set_aircraft_path("aircraft")
        assert fdm.load_model("tp1538")
    fdm.set_dt(dt)
    for part in ("rate/rotational", "rate/translational", "position/rotational", "position/translational"):
        fdm["simulation/integrator/" + part] = 3         # Adams-Bashforth 2 everywhere
    u, v, w = body_velocity(o)
    init = {"lat-geod-deg": o["lat"], "long-gc-deg": 0.0, "h-sl-ft": o["h"] / FT, "phi-deg": o["phi"], "theta-deg": o["theta"],
            "psi-true-deg": o["psi"], "u-fps": u, "v-fps": v, "w-fps": w,
            "p-rad_sec": o["p"] / 57.29577951308232, "q-rad_sec": o["q"] / 57.29577951308232, "r-rad_sec": o["r"] / 57.29577951308232}
    for k, x in init.items():
        fdm["ic/" + k] = x

    def controls(c):
        fdm["ext/dh"], fdm["ext/a20"], fdm["ext/r30"] = c["dh"], c["da"] / 20, c["dr"] / 30
        fdm["ext/lef"], fdm["ext/sb"], fdm["ext/x"] = 1 - c["lef"] / 25, c["brake"] / 60, c["thrust"]
        fdm["ext/asym"] = 1.0 if case == "deep stall" else 0.0

    controls(o)
    fdm.run_ic()
    read = {"alpha": "aero/alpha-deg", "beta": "aero/beta-deg", "phi": "attitude/phi-deg", "theta": "attitude/theta-deg",
            "psi": "attitude/psi-deg", "p": "velocities/p-rad_sec", "q": "velocities/q-rad_sec", "r": "velocities/r-rad_sec",
            "h": "position/h-sl-ft", "V": "velocities/vt-fps"}
    scale = {"p": 57.29577951308232, "q": 57.29577951308232, "r": 57.29577951308232, "h": FT, "V": FT}
    worst = dict.fromkeys(read, 0.0)
    largest = dict.fromkeys(read, 0.0)
    for i, a in enumerate(ours):
        for k, p in read.items():
            d = fdm[p] * scale.get(k, 1.0) - a[k]
            if k in ("phi", "psi", "theta"):
                d = (d + 180) % 360 - 180
            worst[k] = max(worst[k], abs(d))
            largest[k] = max(largest[k], abs(a[k] - ours[0][k]))
        if i + 1 < len(ours):                         # JSBSim moves first, then evaluates forces with these
            controls(ours[i + 1])
            fdm.run()
    return {"case": case, "seconds": seconds, "worst": worst, "excursion": largest}


def body_velocity(o):
    a, b, V = radians(o["alpha"]), radians(o["beta"]), o["V"] / FT
    return V * cos(a) * cos(b), V * sin(b), V * sin(a) * cos(b)


if __name__ == "__main__":
    out = [compare(c) for c in ("normal", "deep stall")]
    for r in out:
        print(r["case"], " ".join(f"{k}: {v:.3g} (moved {r['excursion'][k]:.3g})" for k, v in r["worst"].items()))
    path = Path(__file__).parent.parent / "results" / "jsbsim.json"
    path.parent.mkdir(exist_ok=True)
    path.write_text(json.dumps(out, indent=1), encoding="utf8")
