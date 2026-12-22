"""Scripted pilots for the manoeuvres of NASA TP-1538. A pilot looks at the aeroplane 25 times a second."""
from .aero import interp
from .control import AFT, FORWARD, SIDE, STICK_G, clip
from .sim import trim

ALTITUDE = 9144.0
DT = 0.01
LOOK = 4            # steps between looks
RECOVERED = 20.0    # deg; NASA's normal range ends at the 25 deg limiter

# Entry technique by (asymmetries, centre of gravity): pull (g), sideways tap (N), wings held level until (s)
ENTRY = {(False, 0.35): (1.7, 46, 10), (True, 0.35): (1.6, 0, 18), (False, 0.375): (1.4, 42, 10), (True, 0.375): (1.6, 20, 18)}


def stick_for(g):
    """Stick force that commands g (incremental)."""
    if g == 0:
        return 0.0
    if g > 0:
        return interp([0, 0.45, 10.8], [8, 34, 180], g)
    return interp([-3.85, -0.8, 0], [-80, -31, -8], g)


class Pilot:
    """name: 'stall', 'roll', 'deep', 'brake' or 'rock'; act: time of the recovery action or of the roll."""

    def __init__(self, name, asym=False, xcg=0.35, act=None):
        self.name, self.asym = name, asym
        self.pull, self.tap, self.level = ENTRY[(asym, xcg)]
        self.act = act if act is not None else {"roll": 1.7}.get(name, 70.0)
        self.recovered = None
        self.turned, self.last_phi, self.last_alpha, self.aft = 0.0, None, 0.0, True

    def look(self, ac, o):
        t, s = o["t"], ac.pilot
        if self.name == "stall":
            s["throttle"] = 0.0
            climb = o["V"] * 0.01745 * (o["theta"] - o["alpha"])
            s["long"] = AFT if o["alpha"] > 20 else clip(stick_for(clip(-0.15 * climb, -0.5, 2.0)), -FORWARD, AFT)
            s["lat"] = clip(-1.2 * o["phi"] - o["p"], -30.0, 30.0)
            return
        if self.name == "roll":
            s["long"] = 180.0
            if self.last_phi is not None:
                self.turned += (o["phi"] - self.last_phi + 180) % 360 - 180
            self.last_phi = o["phi"]
            s["lat"] = SIDE if self.act <= t < self.act + 4.5 and self.turned < 330 else 0.0
            return
        # Steep decelerating climb, then stick fully forward
        g = 0.0 if t < 2 else self.pull * min(1.0, (t - 2) / 4) if t < 30 else -4.0
        s["long"] = stick_for(clip(g, -3.85, 8.0))
        s["lat"] = self.tap if self.level <= t < self.level + 0.5 else (
            clip(-1.5 * o["phi"] - o["p"], -40.0, 40.0) if self.asym and t < self.level else 0.0)
        if self.name != "deep" and t >= self.act and self.recovered is None:
            if o["alpha"] < RECOVERED:
                self.recovered = t
            elif self.name == "brake":
                s["brake"] = 60.0
            else:
                # Rock the nose: stick back while alpha rises, forward while it falls
                ac.options["override"] = True
                if t > self.act + 1.0:
                    self.aft = o["alpha"] > self.last_alpha
                s["long"] = AFT if self.aft else -FORWARD
        if self.recovered is not None:
            ac.options["override"] = False
            s["brake"], s["throttle"] = 0.0, 0.77
            s["long"] = stick_for(1.0) if o["theta"] < 0 and o["mach"] > 0.35 else 0.0
            s["lat"] = clip(-1.2 * o["phi"] - o["p"], -40.0, 40.0) if o["alpha"] < 25 else 0.0
        self.last_alpha = o["alpha"]


def start(name, system="A", asym=False, xcg=0.35):
    if name == "stall":
        return trim(ALTITUDE, alpha=12, system=system, asym=asym, xcg=xcg)
    if name == "roll":
        return trim(ALTITUDE, alpha=25, force=180.0, system=system, asym=asym, xcg=xcg)
    return trim(ALTITUDE, mach=0.7, system=system, asym=asym, xcg=xcg)


def fly(name, seconds, system="A", asym=False, xcg=0.35, act=None, dt=DT):
    """Run a scenario; one report every LOOK steps."""
    ac = start(name, system, asym, xcg)
    pilot = Pilot(name, asym, xcg, act)
    look = round(LOOK * DT / dt)
    out = []
    for i in range(round(seconds / dt) + 1):
        if i % look == 0:
            o = ac.report()
            pilot.look(ac, o)
            out.append(o)
        ac.step(dt)
    return out, pilot
