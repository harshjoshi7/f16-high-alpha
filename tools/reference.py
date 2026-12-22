"""Write tests/js/reference.json, the Python answers that the JavaScript port is checked against."""
import json
import random
import sys
from pathlib import Path

ROOT = Path(__file__).parent.parent
sys.path.insert(0, str(ROOT))
from f16 import aero, motion
from f16.scenarios import fly, start

random.seed(1)
out = {"coefficients": [], "thrust": [], "atmosphere": [], "trim": [], "flights": []}
for _ in range(400):
    a = [random.uniform(*r) for r in ((-25, 95), (-35, 35), (-25, 25), (-21.5, 21.5), (-30, 30), (0, 25), (0, 60),
                                      (-3, 3), (-1, 1), (-1, 1), (30, 250), (0.25, 0.4))] + [random.random() < 0.5]
    out["coefficients"].append([a, aero.coefficients(*a)])
for _ in range(100):
    a = [random.uniform(0, 100), random.uniform(0, 1.1), random.uniform(-100, 16000)]
    out["thrust"].append([a, aero.thrust(*a)])
    h = random.uniform(-500, 45000)
    out["atmosphere"].append([h, motion.atmosphere(h)])
for name in ("stall", "roll", "deep"):
    out["trim"].append([name, start(name).y])
for name, seconds, kw in (("stall", 10, {}), ("roll", 10, {"system": "A"}), ("roll", 10, {"system": "B"}), ("roll", 10, {"system": "C"}),
                          ("deep", 45, {"asym": True}), ("rock", 80, {"act": 70, "asym": True}), ("brake", 80, {"act": 70, "xcg": 0.35})):
    reports, pilot = fly(name, seconds, **kw)
    keys = ("alpha", "beta", "p", "q", "r", "phi", "theta", "mach", "h", "dh", "da", "dr")
    out["flights"].append({"name": name, "seconds": seconds, "options": kw, "recovered": pilot.recovered,
                           "rows": [[o[k] for k in keys] for o in reports[::25]], "keys": keys})
(ROOT / "tests" / "js" / "reference.json").write_text(json.dumps(out), encoding="utf8", newline="\n")
