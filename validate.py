"""Compare the model with NASA's published results. Writes results/validation.json and results/VALIDATION.md.

    python validate.py
Runs about a dozen flights in parallel. The JSBSim comparison is separate (tools/jsbsim_compare.py); its
saved result is included in the report when present.
"""
import json
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

from f16 import aero
from f16.checkcases import CASES, run
from f16.scenarios import fly

HERE = Path(__file__).parent
OUT = HERE / "results"
CHECK = json.loads((HERE / "data" / "nasa_checkcases.json").read_text(encoding="utf8"))["cases"]
TRACES = json.loads((HERE / "web" / "data" / "tp1538_traces.json").read_text(encoding="utf8"))
# Figure 47, diamonds: Cm with flaps and speed brake deployed, full nose-down tail, read from the plot
FIG47 = {0: -.2255, 5: -.195, 10: -.2017, 15: -.1505, 20: -.1415, 25: -.1442, 30: -.122, 35: -.116, 40: -.1107,
         45: -.0903, 50: -.0536, 55: -.031, 60: -.059, 70: -.1716}
rows = []


def add(group, what, nasa, ours, tol, unit="", source=""):
    rows.append({"group": group, "what": what, "nasa": nasa, "model": round(ours, 4), "tolerance": tol, "unit": unit,
                 "source": source, "pass": abs(ours - nasa) <= tol})


def checkcase(c):
    """Largest amount by which each channel leaves the spread of NASA's simulators, relative to its size."""
    ours, ref = run(c), CHECK[str(c)]
    worst, channel = 0.0, "none"
    for k, x in ours.items():
        angle = k in ("phi", "theta", "psi")
        size = max(max(abs(v) for v in x), 1e-3)
        for i, v in enumerate(x):
            d = [s[k][i] - v for s in ref.values() if k in s]
            if angle:
                d = [(e + 180) % 360 - 180 for e in d]
            out = max(0.0, min(d), -max(d)) / size
            if out > worst:
                worst, channel = out, k
    return c, worst, channel


def flight(job):
    name, seconds, kw = job
    out, pilot = fly(name, seconds, **kw)
    return out, pilot.recovered


def mean(out, key, a, b):
    v = [o[key] for o in out if a <= o["t"] <= b]
    return sum(v) / len(v)


def bank_time(out, angle, start=1.7):
    total, last = 0.0, out[0]["phi"]
    for o in out:
        total += (o["phi"] - last + 180) % 360 - 180
        last = o["phi"]
        if total >= angle:
            return o["t"] - start
    return float("nan")


JOBS = {
    "stall": ("stall", 60, {}),
    "roll A": ("roll", 15, {"system": "A"}), "roll B": ("roll", 15, {"system": "B"}), "roll C": ("roll", 15, {"system": "C"}),
    "deep": ("deep", 90, {}), "deep asym": ("deep", 90, {"asym": True}),
    "deep aft": ("deep", 90, {"xcg": 0.375}), "deep aft asym": ("deep", 90, {"xcg": 0.375, "asym": True}),
    "brake": ("brake", 98, {"act": 78}), "brake asym": ("brake", 98, {"act": 78, "asym": True}),
    "brake aft asym": ("brake", 98, {"act": 78, "asym": True, "xcg": 0.375}),
    "rock asym": ("rock", 92, {"act": 71.3, "asym": True}), "rock aft asym": ("rock", 72, {"act": 52, "asym": True, "xcg": 0.375}),
}


def main():
    with ProcessPoolExecutor(8) as pool:
        cases = list(pool.map(checkcase, CASES))
        F = dict(zip(JOBS, pool.map(flight, JOBS.values())))
    for c, worst, channel in cases:
        add("Motion", f"Check case {c}: worst excess over the spread of NASA's simulators ({channel})", 0.0, 100 * worst, 0.1, "%",
            "NASA/TM-2015-218675")

    normal = lambda a: aero.coefficients(a, 0, 25, 0, 0, 25, 0, 0, 0, 0, 100)[4]
    both = lambda a: aero.coefficients(a, 0, 25, 0, 0, 25, 60, 0, 0, 0, 100)[4]
    for a, v in FIG47.items():
        add("Static moments", f"Cm at {a} deg, flaps and speed brake deployed, tail +25 deg", v, both(a), 0.005, "", "fig. 47")
    add("Static moments", "Flaps and speed brake, change in Cm at 55 to 60 deg", -0.05,
        (both(55) + both(60) - normal(55) - normal(60)) / 2, 0.01, "", "p. 27")
    add("Static moments", "Cm from full nose-down to full nose-up tail at 60 deg", 0.1,
        aero.coefficients(60, 0, -25, 0, 0, 25, 0, 0, 0, 0, 100)[4] - normal(60), 0.02, "", "p. 27")

    add("Normal range", "Angle of attack held by the limiter, 1 g stall, stick fully back", 25.0, mean(F["stall"][0], "alpha", 50, 60), 2.0, "deg", "pp. 11 to 13")
    for s, t90, t180, da in (("A", 2.6, 3.8, -21.5), ("B", 3.0, 4.3, -16.1), ("C", 2.6, 3.9, -21.5)):
        o = F["roll " + s][0]
        add("Fast rolls", f"System {s}: time to 90 deg of bank", t90, bank_time(o, 90), 0.4, "s", "table V")
        add("Fast rolls", f"System {s}: time to 180 deg of bank", t180, bank_time(o, 180), 0.4, "s", "table V")
        add("Fast rolls", f"System {s}: largest aileron", da, min(x["da"] for x in o), 1.0, "deg", "table V")
    add("Fast rolls", "System A: peak angle of attack (departure)", max(TRACES["fig22"]["alpha"]), max(x["alpha"] for x in F["roll A"][0]), 5.0, "deg", "fig. 22")
    add("Fast rolls", "System B: peak angle of attack (no departure)", 26.0, max(x["alpha"] for x in F["roll B"][0]), 2.0, "deg", "fig. 30")
    add("Fast rolls", "System B: peak roll rate", 70.0, max(x["p"] for x in F["roll B"][0]), 10.0, "deg/s", "fig. 30")

    settle = lambda n, k: mean(F[n][0], k, 65, 90)
    src = "p. 25, fig. 44"
    add("Deep stall", "cg 0.35, symmetric: angle of attack", 58.0, settle("deep", "alpha"), 3.0, "deg", src)
    add("Deep stall", "cg 0.35, symmetric: nose angle", 6.0, settle("deep", "theta"), 5.0, "deg", src)
    add("Deep stall", "cg 0.35, symmetric: yaw rate", 0.0, settle("deep", "r"), 2.0, "deg/s", src)
    src = "p. 26, fig. 46"
    add("Deep stall", "cg 0.35, asymmetric: rise in angle of attack", 4.0, settle("deep asym", "alpha") - settle("deep", "alpha"), 3.0, "deg", src)
    add("Deep stall", "cg 0.35, asymmetric: yaw rate", -20.0, settle("deep asym", "r"), 8.0, "deg/s", src)
    add("Deep stall", "cg 0.35, asymmetric: nose angle", -23.0, settle("deep asym", "theta"), 5.0, "deg", src)
    add("Deep stall", "cg 0.35, asymmetric: bank angle", -16.0, settle("deep asym", "phi"), 5.0, "deg", src)
    src = "p. 28, fig. 51"
    add("Deep stall", "cg 0.375, symmetric: angle of attack", 60.0, settle("deep aft", "alpha"), 3.0, "deg", src)
    add("Deep stall", "cg 0.375, symmetric: nose angle", -13.0, settle("deep aft", "theta"), 5.0, "deg", src)
    src = "p. 28, fig. 52"
    add("Deep stall", "cg 0.375, asymmetric: angle of attack", 65.0, settle("deep aft asym", "alpha"), 3.0, "deg", src)
    add("Deep stall", "cg 0.375, asymmetric: yaw rate", -16.0, settle("deep aft asym", "r"), 8.0, "deg/s", src)

    took = lambda n: (F[n][1] - JOBS[n][2]["act"]) if F[n][1] else float("inf")
    add("Recovery", "Flaps and speed brake, symmetric: time to recover", 4.0, took("brake"), 2.0, "s", "p. 27, fig. 48")
    add("Recovery", "Flaps and speed brake, asymmetric: time to recover", 8.0, took("brake asym"), 2.0, "s", "p. 27, fig. 49")
    add("Recovery", "Flaps and speed brake, cg 0.375, asymmetric, late: recovers (0 = no)", 0.0, float(took("brake aft asym") < 20), 0.0, "", "p. 28, fig. 52")
    add("Recovery", "Pitch rocking, asymmetric: time to recover", 6.7, took("rock asym"), 2.0, "s", "p. 28, fig. 50")
    add("Recovery", "Pitch rocking, cg 0.375, asymmetric: time to recover", 8.0, took("rock aft asym"), 4.0, "s", "p. 29, fig. 53")

    path = HERE / "results" / "jsbsim.json"
    if path.exists():
        for r in json.loads(path.read_text(encoding="utf8")):
            for k in ("alpha", "beta", "theta", "phi"):
                add("JSBSim", f"{r['case']}, {r['seconds']:.0f} s with the same surface movements: largest difference in {k}", 0.0, r["worst"][k], 0.5, "deg", "JSBSim 1.3.3")

    OUT.mkdir(exist_ok=True)
    ok = sum(r["pass"] for r in rows)
    keep = ("t", "alpha", "beta", "p", "q", "r", "phi", "theta", "mach", "dh")
    histories = {n: {k: [round(o[k], 2) for o in F[n][0][::12]] for k in keep} for n in ("roll A", "roll B", "deep", "deep asym", "rock asym")}
    (OUT / "validation.json").write_text(json.dumps({"passed": ok, "total": len(rows), "rows": rows, "histories": histories}, indent=0), encoding="utf8", newline="\n")
    md = [f"# Validation results\n\n{ok} of {len(rows)} comparisons are inside their tolerance. Written by `validate.py`.\n"]
    for g in dict.fromkeys(r["group"] for r in rows):
        md.append(f"\n## {g}\n\n| Comparison | Published | Model | Tolerance | Unit | Result | Source |\n|---|---|---|---|---|---|---|")
        md += [f"| {r['what']} | {r['nasa']:g} | {r['model']:.4g} | {r['tolerance']:g} | {r['unit']} | {'pass' if r['pass'] else '**MISS**'} | {r['source']} |" for r in rows if r["group"] == g]
    (OUT / "VALIDATION.md").write_text("\n".join(md) + "\n", encoding="utf8", newline="\n")
    print(f"{ok} of {len(rows)}")
    for r in rows:
        if not r["pass"]:
            print("MISS", r["what"], "published", r["nasa"], "model", r["model"], "tolerance", r["tolerance"])


if __name__ == "__main__":
    main()
