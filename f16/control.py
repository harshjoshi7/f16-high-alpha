"""Fly-by-wire control systems A, B and C of NASA TP-1538 (figures 26 to 29, 35 and 62 to 65).

Forces on the stick in newtons (positive aft, positive right), pedals positive right, angles in degrees,
rates in deg/s, dynamic and static pressure in Pa. Positive stabilator is nose down; positive aileron
rolls left; positive rudder yaws left.
"""
from .aero import interp

# Drawn curves, read from the figures
STICK_G = ([-80, -31, -8, 8, 34, 180], [-3.85, -0.8, 0, 0, 0.45, 10.8])                  # 62(e)
NEG_G = ([1600, 8800], [1.0, 4.0])                                                       # 62(b)
RATE_GAIN = ([5000, 15200], [1.0, 0.34])                                                 # 62(c)
LOOP_GAIN = ([12500, 43000], [1.0, 0.45])                                                # 62(d)
STICK_ROLL = ([-75, -49, -27, -5, 5, 27, 49, 75], [-308, -80, -20, 0, 0, 20, 80, 308])   # 64(b)
PEDAL = ([-489, -70, 70, 489], [30, 0, 0, -30])                                          # 65(b)

AFT, FORWARD, SIDE, PEDAL_MAX = 145.0, 80.0, 75.0, 489.0     # forces that reach the largest commands
SPIN_ALPHA = 29.0
SPIN_AILERON = -0.5      # deg of aileron per deg/s of yaw above SPIN_ALPHA, from the plots (see README)
SPIN_RUDDER = 0.75

# Position of each state inside the control vector
(F_LONG, G_CMD, ALPHA, Q_WASH, AN, LEAD, INTEG, LEF_LEAD, F_LAT, ROLL, ROLL_POS, ROLL_NEG, P_LAG, NOTCH1, NOTCH2,
 F_PED, R_LAG, YAW_LEAD, YAW_WASH, P_SLOW) = range(20)
N = 20


def clip(x, lo, hi):
    return lo if x < lo else hi if x > hi else x


def g_command(force, qbar):
    g = interp(*STICK_G, force)
    return clip(g, 0.0, 8.0) + clip(g, -interp(*NEG_G, qbar), 0.0)


def derivative(x, pilot, sensors, options):
    """Rates of the control states and the surface commands (right and left stabilator, aileron, rudder, flap)."""
    alpha, p, q, r, an, ay, qbar, ps = sensors
    system = options["system"]
    d = [0.0] * N
    af, rf = x[ALPHA], x[R_LAG]

    # Pitch
    d[F_LONG] = 60 * (pilot["long"] - x[F_LONG])
    d[G_CMD] = 8.3 * (g_command(x[F_LONG], qbar) - x[G_CMD])
    d[ALPHA] = 10 * (clip(alpha, -5.0, 30.0) - af)
    d[Q_WASH] = q - x[Q_WASH]
    d[AN] = 50 * (an - 1 - x[AN])
    qw = q - x[Q_WASH]
    ql = 0.7 * interp(*RATE_GAIN, qbar) * qw
    al = af if system == "A" else af + clip(0.15 * x[P_SLOW] - 3.0, 0.0, 5.4)
    u = max(0.0, 0.322 * (al + ql - 15)) + 0.334 * qw + x[AN]
    d[LEAD] = 12 * (u - x[LEAD])
    e = 1.5 * interp(*LOOP_GAIN, qbar) * (max(0.0, al + ql - 20.4) - x[G_CMD] + 3 * u - 2 * x[LEAD])
    stab = e + x[INTEG] + 0.5 * af
    d[INTEG] = 5 * (e - 5 * (stab - clip(stab, -25.0, 25.0)))
    if (x[INTEG] >= 25 and d[INTEG] > 0) or (x[INTEG] <= -25 and d[INTEG] < 0):
        d[INTEG] = 0.0
    if options["override"]:            # "pitch rocker": stick moves the tail directly, all feedback off
        s = x[F_LONG]
        stab = clip(-25 * s / (AFT if s > 0 else FORWARD), -25.0, 25.0)
        d[INTEG] = 5 * (clip(0.5 * alpha, -5.0, 15.0) - x[INTEG])
    stab = clip(stab, -25.0, 25.0)

    # Leading-edge flap
    d[LEF_LEAD] = 7.25 * (alpha - x[LEF_LEAD])
    lef = clip(1.38 * (2 * alpha - x[LEF_LEAD]) - 9.05 * qbar / ps + 1.45, 0.0, 25.0)

    # Roll
    d[F_LAT] = 60 * (pilot["lat"] - x[F_LAT])
    d[P_SLOW] = 0.67 * (abs(p) - x[P_SLOW])
    command = interp(*STICK_ROLL, x[F_LAT])
    if system != "A":
        cut = 0.0115 * max(0.0, 10500 - qbar) + 4 * max(0.0, af - 15) + 4 * max(0.0, stab - 5)
        if system == "C":
            cut *= clip((abs(p) - 30) / 20, 0.0, 1.0)
        top = 308 - min(cut, 228.0)
        command = clip(command, -top, top)
    y = x[ROLL]
    pos, neg = max(0.0, y), min(0.0, y)
    d[ROLL_POS] = 20 * (pos - x[ROLL_POS])
    d[ROLL_NEG] = 20 * (neg - x[ROLL_NEG])
    d[ROLL] = 10 * (command - max(0.0, 6 * (pos - x[ROLL_POS])) - min(0.0, 6 * (neg - x[ROLL_NEG])) - y)
    d[P_LAG] = 50 * (p - x[P_LAG])
    # (4s^2 + 64s + 6400)/(s^2 + 80s + 6400) as two states
    d[NOTCH1] = x[NOTCH2]
    d[NOTCH2] = 6400 * (x[P_LAG] - x[NOTCH1]) - 80 * x[NOTCH2]
    pf = x[NOTCH1] + 0.01 * x[NOTCH2] + d[NOTCH2] / 1600
    spin = af >= SPIN_ALPHA
    ail = 0.0 if spin else clip(0.12 * (pf - y), -21.5, 21.5)
    diff = 0.25 * ail

    # Yaw
    d[F_PED] = 60 * (pilot["pedal"] - x[F_PED])
    ped = interp(*PEDAL, x[F_PED]) * clip((30 - af) / 10, 0.0, 1.0)
    if system == "C":
        ped *= clip((40 - abs(p)) / 20, 0.0, 1.0)
    d[R_LAG] = 50 * (r - rf)
    w = rf - p * af / 57.3
    d[YAW_LEAD] = 15 * (w - x[YAW_LEAD])
    lead = 3 * w - 2 * x[YAW_LEAD]
    d[YAW_WASH] = lead - x[YAW_WASH]
    ari = 0.075 * af - max(0.0, 1 - abs(af) / 10) * clip((qbar / ps - 0.187) / 0.942, 0.0, 1.0)
    rud = ped + 0.5 * (1.5 * (lead - x[YAW_WASH]) + 19.32 * ay) + ail * ari
    if spin:
        ail = SPIN_AILERON * rf
        rud += SPIN_RUDDER * rf
    return d, (clip(stab + diff, -25.0, 25.0), clip(stab - diff, -25.0, 25.0), clip(ail, -21.5, 21.5),
               clip(rud, -30.0, 30.0), lef)


def initial(alpha, stab, an, force, qbar):
    """Steady control states at a trimmed condition with the stick held at `force`."""
    x = [0.0] * N
    x[F_LONG], x[G_CMD], x[ALPHA], x[AN], x[LEF_LEAD] = force, g_command(force, qbar), clip(alpha, -5.0, 30.0), an - 1, alpha
    u = max(0.0, 0.322 * (x[ALPHA] - 15)) + x[AN]
    x[LEAD] = u
    e = 1.5 * interp(*LOOP_GAIN, qbar) * (max(0.0, x[ALPHA] - 20.4) - x[G_CMD] + u)
    x[INTEG] = clip(stab - e - 0.5 * x[ALPHA], -25.0, 25.0)
    return x
