"""The eight simple-body NASA check cases (definitions: NASA/TM-2015-218675 Vol. II, appendices B and C)."""
from math import degrees, radians, sqrt

from .aero import FT, LB, SLUGFT2
from .motion import Body, Earth, atmosphere, launch, observe, rk4

SLUG = LB / FT
W_EARTH = -0.004178073                       # deg/s about north: at rest relative to the stars
SPHERE = dict(m=1.0, i=(3.6, 3.6, 3.6), s=0.1963495, cd=0.1, damp=0.0)
BRICK = dict(m=0.155404754, i=(0.001894220, 0.006211019, 0.007194665), s=0.22222, cd=0.0, damp=0.0,
             b=0.33333, c=0.66667)
CASES = {
    1: dict(SPHERE, cd=0.0),
    2: dict(BRICK, rates=(9.995821927, 20, 30)),
    3: dict(BRICK, rates=(9.995821927, 20, 30), damp=-1.0),
    6: SPHERE,
    7: dict(SPHERE, wind=lambda h: 20.0),
    8: dict(SPHERE, wind=lambda h: 0.003 * h - 20.0),
    9: dict(SPHERE, h=0.0, v=(0, 1000, -1000), psi=90.0, rates=(0, 0, 0)),
    10: dict(SPHERE, h=0.0, v=(1000, 0, -1000), rates=(0, 0, 0)),
}


def run(case, dt=0.01, t_end=30):
    """One row per second: height (ft), latitude, longitude, velocity (ft/s), Euler angles, inertial body rates."""
    c = CASES[case]
    earth = Earth()
    body = Body(c["m"] * SLUG, *(i * SLUGFT2 for i in c["i"]))
    wind = (lambda h: (0.0, c["wind"](h / FT) * FT, 0.0)) if "wind" in c else None
    y = launch(earth, 0.0, 0.0, c.get("h", 30000.0) * FT, [v * FT for v in c.get("v", (0, 0, 0))],
               psi=radians(c.get("psi", 0)), rates=[radians(w) for w in c.get("rates", (W_EARTH, 0, 0))])
    s = c["s"] * FT**2

    def f(t, y):
        o = observe(y, t, earth, wind)
        u, v, w = o["air"]
        V = sqrt(u * u + v * v + w * w)
        half = 0.5 * atmosphere(o["h"])[0] * V
        p, q, r = o["rates"]
        if c["damp"]:
            k = half * s * c["damp"] / 2
            m = (k * (c["b"] * FT)**2 * p, k * (c["c"] * FT)**2 * q, k * (c["b"] * FT)**2 * r)
        else:
            m = (0.0, 0.0, 0.0)
        d = -half * s * c["cd"]
        return body.derivative(y, (d * u, d * v, d * w), m, earth)

    out = {k: [] for k in ("h", "lat", "lon", "vn", "ve", "vd", "phi", "theta", "psi", "p", "q", "r")}
    n = round(1 / dt)
    for i in range(t_end * n + 1):
        t = i * dt
        if i % n == 0:
            o = observe(y, t, earth)
            row = [o["h"] / FT, degrees(o["lat"]), degrees(o["lon"]), *(v / FT for v in o["v_ned"]),
                   degrees(o["phi"]), degrees(o["theta"]), degrees(o["psi"]), *(degrees(w) for w in y[10:13])]
            for k, v in zip(out, row):
                out[k].append(v)
        y = rk4(f, t, y, dt)
    return out
