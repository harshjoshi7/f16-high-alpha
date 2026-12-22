"""F-16 aerodynamics and thrust from the tables of NASA TP-1538 (1979).

Angles in degrees, rates in rad/s, lengths in metres, forces in newtons.
Coefficient build-up: Appendix B of the report. Tables: web/data/tp1538.json.
"""
import json
from pathlib import Path

D = json.loads((Path(__file__).parent.parent / "web" / "data" / "tp1538.json").read_text(encoding="utf8"))
LB, FT, SLUGFT2 = 4.4482216152605, 0.3048, 1.3558179483314

S = 300 * FT**2          # wing area
SPAN = 30 * FT
CHORD = 11.32 * FT
X_REF = 0.35             # moment reference, fraction of chord


def locate(grid, x):
    """Index and fraction for linear interpolation; values outside the grid are held at its edge."""
    n = len(grid) - 1
    if x <= grid[0]:
        return 0, 0.0
    if x >= grid[n]:
        return n - 1, 1.0
    i = 0
    while grid[i + 1] < x:
        i += 1
    return i, (x - grid[i]) / (grid[i + 1] - grid[i])


def lerp(t, i, f):
    return t[i] + (t[i + 1] - t[i]) * f


def interp(grid, t, x):
    i, f = locate(grid, x)
    return lerp(t, i, f)


def _lef_tables():
    """Leading-edge-flap tables stop at 45 deg, where the rate terms have halved on their way to zero.
    Every flap increment is therefore taken to zero at 50 deg and above."""
    n = len(D["alpha"])
    m = len(D["CX_lef"])
    for name in list(D):
        if name.endswith("_lef") and name.startswith("d"):
            D[name] = D[name] + [0.0] * (n - m)
    zero = {"CX_lef": D["CX"][2], "CZ_lef": D["CZ"][2], "Cm_lef": D["Cm"][2], "CY_lef": D["CY"],
            "Cn_lef": D["Cn"][1], "Cl_lef": D["Cl"][1], "CY_da_lef": D["CY_da"],
            "Cn_da_lef": D["Cn_da"], "Cl_da_lef": D["Cl_da"]}
    for name, base in zero.items():
        D[name] = D[name] + base[m:]


_lef_tables()


def coefficients(alpha, beta, dh, da, dr, dlef, dsb, p, q, r, V, xcg=X_REF, asym=False):
    """Total body-axis coefficients CX, CY, CZ, Cl, Cm, Cn about the centre of gravity."""
    ia, fa = locate(D["alpha"], alpha)
    ib, fb = locate(D["beta"], beta)
    i5, f5 = locate(D["dh5"], dh)
    i3, f3 = locate(D["dh3"], dh)
    i7, f7 = locate(D["dh7"], dh)

    def two(t):
        return lerp(t[ia], ib, fb) * (1 - fa) + lerp(t[ia + 1], ib, fb) * fa

    def one(name):
        return lerp(D[name], ia, fa)

    lef = 1 - dlef / 25
    sb = dsb / 60
    a = da / 20
    rud = dr / 30
    qh = CHORD * q / (2 * V)
    ph = SPAN * p / (2 * V)
    rh = SPAN * r / (2 * V)

    CX0, CZ0, Cm0 = two(D["CX"][2]), two(D["CZ"][2]), two(D["Cm"][2])
    CX = (two(D["CX"][i5]) * (1 - f5) + two(D["CX"][i5 + 1]) * f5 + (two(D["CX_lef"]) - CX0) * lef
          + one("dCX_sb") * sb + qh * (one("CXq") + one("dCXq_lef") * lef))
    CZ = (two(D["CZ"][i5]) * (1 - f5) + two(D["CZ"][i5 + 1]) * f5 + (two(D["CZ_lef"]) - CZ0) * lef
          + one("dCZ_sb") * sb + qh * (one("CZq") + one("dCZq_lef") * lef))
    ds = lerp(D["dCm_ds"][ia], i7, f7) * (1 - fa) + lerp(D["dCm_ds"][ia + 1], i7, f7) * fa
    Cm = ((two(D["Cm"][i5]) * (1 - f5) + two(D["Cm"][i5 + 1]) * f5) * lerp(D["eta_dh"], i5, f5)
          + CZ * (X_REF - xcg) + (two(D["Cm_lef"]) - Cm0) * lef + one("dCm_sb") * sb
          + qh * (one("Cmq") + one("dCmq_lef") * lef) + one("dCm") + ds)

    def lateral(total, base, name):
        """Common form of the side-force, yawing- and rolling-moment equations."""
        flap = two(D[name + "_lef"])
        ail = two(D[name + "_da"]) - base
        return (total + (flap - base) * lef + (ail + (two(D[name + "_da_lef"]) - flap - ail) * lef) * a
                + (two(D[name + "_dr"]) - base) * rud
                + rh * (one(name + "r") + one("d" + name + "r_lef") * lef)
                + ph * (one(name + "p") + one("d" + name + "p_lef") * lef))

    CY0, Cn0, Cl0 = two(D["CY"]), two(D["Cn"][1]), two(D["Cl"][1])
    CY = lateral(CY0, CY0, "CY")
    Cn = lateral(two(D["Cn"][i3]) * (1 - f3) + two(D["Cn"][i3 + 1]) * f3, Cn0, "Cn") + one("dCnbeta") * beta
    Cl = lateral(two(D["Cl"][i3]) * (1 - f3) + two(D["Cl"][i3 + 1]) * f3, Cl0, "Cl") + one("dClbeta") * beta
    if asym:
        CY += lerp(D["asym"]["CY"], ia, fa)
        Cn += lerp(D["asym"]["Cn"], ia, fa)
        Cl += lerp(D["asym"]["Cl"], ia, fa)
    Cn -= CY * (X_REF - xcg) * CHORD / SPAN
    return CX, CY, CZ, Cl, Cm, Cn


def thrust(power, mach, alt):
    """Thrust in newtons for engine power 0 (idle), 50 (military), 100 (maximum)."""
    im, fm = locate(D["thrust_mach"], mach)
    ih, fh = locate(D["thrust_alt_ft"], alt / FT)

    def t(name):
        T = D["thrust_lb"][name]
        return lerp(T[im], ih, fh) * (1 - fm) + lerp(T[im + 1], ih, fh) * fm

    if power < 50:
        return LB * (t("idle") + (t("mil") - t("idle")) * power / 50)
    return LB * (t("mil") + (t("max") - t("mil")) * (power - 50) / 50)
