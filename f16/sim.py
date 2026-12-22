"""The whole aeroplane: motion, engine, surfaces and control system, stepped with fourth-order Runge-Kutta."""
from math import atan2, asin, cos, degrees, radians, sin, sqrt

from . import aero, control
from .aero import CHORD, S, SLUGFT2, SPAN, LB, interp
from .control import clip
from .motion import G0, Body, Earth, atmosphere, launch, observe, rk4

EARTH = Earth()
MASS = 20500 * LB / G0
BODY = Body(MASS, 9496 * SLUGFT2, 55814 * SLUGFT2, 63100 * SLUGFT2, 982 * SLUGFT2, 216.9)
LAT0 = radians(35)

# State vector: 13 motion, engine power, two stabilators, aileron, rudder, flap, speed brake, control states
POWER, STAB_R, STAB_L, AIL, RUD, LEF, BRAKE, CTRL = 13, 14, 15, 16, 17, 18, 19, 20


def engine(throttle, power):
    """Rate of change of power (figure 66). Throttle 0 to 1; military power at 0.77."""
    p1 = 50 * throttle / 0.77 if throttle <= 0.77 else 50 + 50 * (throttle - 0.77) / 0.23
    if p1 >= 50:
        p2, slow = (p1, False) if power >= 50 else (60.0, True)
    else:
        p2, slow = (40.0, False) if power >= 50 else (p1, True)
    k = interp([25, 50], [1.0, 0.1], p2 - power) if slow else 5.0
    return k * (p2 - power)


def throttle_for(power):
    return 0.77 * power / 50 if power <= 50 else 0.77 + 0.23 * (power - 50) / 50


class Aircraft:
    """options: system 'A', 'B' or 'C'; override (stick moves the tail directly); asym (measured asymmetries);
    xcg (fraction of chord); fixed (hold all surfaces and the engine, used for the JSBSim comparison)."""

    def __init__(self, y, system="A", override=False, asym=False, xcg=0.35, fixed=False):
        self.y, self.t = y, 0.0
        self.options = {"system": system, "override": override}
        self.asym, self.xcg, self.fixed = asym, xcg, fixed
        self.pilot = {"long": 0.0, "lat": 0.0, "pedal": 0.0, "throttle": 0.5, "brake": 0.0}

    def air(self, y, t):
        o = observe(y, t, EARTH)
        u, v, w = o["air"]
        V = max(1.0, sqrt(u * u + v * v + w * w))
        rho, ps, sound = atmosphere(o["h"])
        o.update(V=V, mach=V / sound, qbar=0.5 * rho * V * V, ps=ps, alpha=degrees(atan2(w, u)),
                 beta=degrees(asin(clip(v / V, -1.0, 1.0))))
        return o

    def forces(self, y, o):
        p, q, r = o["rates"]
        dh = 0.5 * (y[STAB_R] + y[STAB_L])
        CX, CY, CZ, Cl, Cm, Cn = aero.coefficients(o["alpha"], o["beta"], dh, y[AIL], y[RUD], y[LEF], y[BRAKE],
                                                   p, q, r, o["V"], self.xcg, self.asym)
        # differential tail: the report gives no table, so it is not turned into a moment (see README)
        k = o["qbar"] * S
        F = (k * CX + aero.thrust(y[POWER], o["mach"], o["h"]), k * CY, k * CZ)
        return F, (k * SPAN * Cl, k * CHORD * Cm, k * SPAN * Cn)

    def derivative(self, t, y):
        o = self.air(y, t)
        F, M = self.forces(y, o)
        d = BODY.derivative(y, F, M, EARTH)
        if self.fixed:
            return d + [0.0] * (len(y) - 13)
        sensors = (o["alpha"], *(degrees(w) for w in o["rates"]), -F[2] / (MASS * G0), F[1] / (MASS * G0), o["qbar"], o["ps"])
        dc, (sr, sl, ail, rud, lef) = control.derivative(y[CTRL:], self.pilot, sensors, self.options)
        d.append(engine(self.pilot["throttle"], y[POWER]))
        d.append(clip(20.2 * (sr - y[STAB_R]), -60.0, 60.0))
        d.append(clip(20.2 * (sl - y[STAB_L]), -60.0, 60.0))
        d.append(clip(20.2 * (ail - y[AIL]), -80.0, 80.0))
        d.append(clip(20.2 * (rud - y[RUD]), -120.0, 120.0))
        d.append(clip((lef - y[LEF]) / 0.136, -25.0, 25.0))
        d.append(clip(20.2 * (self.pilot["brake"] - y[BRAKE]), -60.0, 60.0))
        return d + dc

    def step(self, dt=0.01):
        self.y = rk4(self.derivative, self.t, self.y, dt)
        self.t += dt

    def report(self):
        """The quantities that are plotted and compared."""
        y = self.y
        o = self.air(y, self.t)
        F, _ = self.forces(y, o)
        p, q, r = (degrees(w) for w in o["rates"])
        return {"t": self.t, "alpha": o["alpha"], "beta": o["beta"], "p": p, "q": q, "r": r, "phi": degrees(o["phi"]),
                "theta": degrees(o["theta"]), "psi": degrees(o["psi"]), "lat": degrees(o["lat"]), "mach": o["mach"], "V": o["V"], "h": o["h"],
                "qbar": o["qbar"], "an": -F[2] / (MASS * G0), "ay": F[1] / (MASS * G0),
                "dh": 0.5 * (y[STAB_R] + y[STAB_L]), "dd": 0.5 * (y[STAB_R] - y[STAB_L]), "da": y[AIL], "dr": y[RUD],
                "lef": y[LEF], "brake": y[BRAKE], "power": y[POWER]}


def trim(h, alpha=None, mach=None, force=0.0, **options):
    """Straight and level flight at height h (m) for a given angle of attack or Mach number, wings level."""
    xcg = options.get("xcg", 0.35)
    rho, ps, sound = atmosphere(h)
    r = EARTH.position(LAT0, 0.0, h)
    g = -sum(a * b for a, b in zip(EARTH.gravity(r), (cos(LAT0), 0.0, sin(LAT0)))) - EARTH.w**2 * r[0] * cos(LAT0)

    def residual(v):
        a, V = (alpha, v[0]) if alpha is not None else (v[0], mach * sound)
        qbar = 0.5 * rho * V * V
        lef = clip(1.38 * a - 9.05 * qbar / ps + 1.45, 0.0, 25.0)
        c = aero.coefficients(a, 0.0, v[1], 0.0, 0.0, lef, 0.0, 0.0, 0.0, 0.0, V, xcg)
        X = qbar * S * c[0] + v[2] - MASS * g * sin(radians(a))
        Z = qbar * S * c[2] + MASS * g * cos(radians(a))
        return [X / (MASS * g), Z / (MASS * g), c[4]], (a, V, qbar, lef, -qbar * S * c[2] / (MASS * G0))

    v = [150.0 if alpha is not None else 4.0, 0.0, 3e4]
    step = [0.1 if alpha is not None else 0.01, 0.01, 10.0]
    for _ in range(60):
        f, _x = residual(v)
        J = []
        for i in range(3):
            w = list(v)
            w[i] += step[i]
            J.append([(b - a) / step[i] for a, b in zip(f, residual(w)[0])])
        det = lambda A: (A[0][0] * (A[1][1] * A[2][2] - A[1][2] * A[2][1]) - A[0][1] * (A[1][0] * A[2][2] - A[1][2] * A[2][0])
                         + A[0][2] * (A[1][0] * A[2][1] - A[1][1] * A[2][0]))
        D = det(J)
        dv = [-det([f if j == i else J[j] for j in range(3)]) / D for i in range(3)]
        big = [20.0 if alpha is not None else 2.0, 5.0, 2e4]
        v = [a + clip(b, -m, m) for a, b, m in zip(v, dv, big)]
        if max(abs(b) for b in dv) < 1e-9:
            break
    (a, V, qbar, lef, an) = residual(v)[1]
    T0, T50, T100 = (aero.thrust(k, V / sound, h) for k in (0, 50, 100))
    power = 50 * (v[2] - T0) / (T50 - T0) if v[2] < T50 else 50 + 50 * (v[2] - T50) / (T100 - T50)
    y = launch(EARTH, LAT0, 0.0, h, [V, 0.0, 0.0], theta=radians(a))
    y += [clip(power, 0.0, 100.0), v[1], v[1], 0.0, 0.0, lef, 0.0] + control.initial(a, v[1], an, force, qbar)
    ac = Aircraft(y, **options)
    ac.pilot.update(long=force, throttle=throttle_for(y[POWER]))
    ac.residual = max(abs(x) for x in residual(v)[0])
    return ac
