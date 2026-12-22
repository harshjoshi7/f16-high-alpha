// JavaScript port of f16/aero.py, motion.py, control.py, sim.py and scenarios.py. Checked against the Python
// reference by tests/js/check_port.mjs. Call load(tables) once with data/tp1538.json before anything else.
const { sin, cos, sqrt, abs, max, min, exp, atan2, asin, pow, PI } = Math;
const LB = 4.4482216152605, FT = 0.3048, SLUGFT2 = 1.3558179483314, G0 = 9.80665, DEG = 180 / PI;
const S = 300 * FT ** 2, SPAN = 30 * FT, CHORD = 11.32 * FT, X_REF = 0.35;
export const clip = (x, lo, hi) => (x < lo ? lo : x > hi ? hi : x);
export const D = {};

// ---- tables -------------------------------------------------------------------------------------------------
let LI = 0, LF = 0;                       // result of the last locate(): index and fraction
function locate(grid, x) {
  const n = grid.length - 1;
  if (x <= grid[0]) { LI = 0; LF = 0; return; }
  if (x >= grid[n]) { LI = n - 1; LF = 1; return; }
  let i = 0;
  while (grid[i + 1] < x) i++;
  LI = i; LF = (x - grid[i]) / (grid[i + 1] - grid[i]);
}
const lerp = (t, i, f) => t[i] + (t[i + 1] - t[i]) * f;
export function interp(grid, t, x) { locate(grid, x); return lerp(t, LI, LF); }

export function load(tables) {
  Object.assign(D, structuredClone(tables));
  const n = D.alpha.length, m = D.CX_lef.length;
  for (const k of Object.keys(D)) if (k.endsWith("_lef") && k.startsWith("d")) D[k] = D[k].concat(Array(n - m).fill(0));
  const base = { CX_lef: D.CX[2], CZ_lef: D.CZ[2], Cm_lef: D.Cm[2], CY_lef: D.CY, Cn_lef: D.Cn[1], Cl_lef: D.Cl[1],
    CY_da_lef: D.CY_da, Cn_da_lef: D.Cn_da, Cl_da_lef: D.Cl_da };
  for (const k in base) D[k] = D[k].concat(base[k].slice(m));
}

export function coefficients(alpha, beta, dh, da, dr, dlef, dsb, p, q, r, V, xcg = X_REF, asym = false) {
  locate(D.alpha, alpha); const ia = LI, fa = LF;
  locate(D.beta, beta); const ib = LI, fb = LF;
  locate(D.dh5, dh); const i5 = LI, f5 = LF;
  locate(D.dh3, dh); const i3 = LI, f3 = LF;
  locate(D.dh7, dh); const i7 = LI, f7 = LF;
  const two = t => lerp(t[ia], ib, fb) * (1 - fa) + lerp(t[ia + 1], ib, fb) * fa;
  const one = k => lerp(D[k], ia, fa);
  const lef = 1 - dlef / 25, sb = dsb / 60, a = da / 20, rud = dr / 30;
  const qh = CHORD * q / (2 * V), ph = SPAN * p / (2 * V), rh = SPAN * r / (2 * V);

  const CX0 = two(D.CX[2]), CZ0 = two(D.CZ[2]), Cm0 = two(D.Cm[2]);
  const CX = two(D.CX[i5]) * (1 - f5) + two(D.CX[i5 + 1]) * f5 + (two(D.CX_lef) - CX0) * lef
    + one("dCX_sb") * sb + qh * (one("CXq") + one("dCXq_lef") * lef);
  const CZ = two(D.CZ[i5]) * (1 - f5) + two(D.CZ[i5 + 1]) * f5 + (two(D.CZ_lef) - CZ0) * lef
    + one("dCZ_sb") * sb + qh * (one("CZq") + one("dCZq_lef") * lef);
  const ds = lerp(D.dCm_ds[ia], i7, f7) * (1 - fa) + lerp(D.dCm_ds[ia + 1], i7, f7) * fa;
  const Cm = (two(D.Cm[i5]) * (1 - f5) + two(D.Cm[i5 + 1]) * f5) * lerp(D.eta_dh, i5, f5)
    + CZ * (X_REF - xcg) + (two(D.Cm_lef) - Cm0) * lef + one("dCm_sb") * sb
    + qh * (one("Cmq") + one("dCmq_lef") * lef) + one("dCm") + ds;
  const lateral = (total, base, k) => {
    const flap = two(D[k + "_lef"]), ail = two(D[k + "_da"]) - base;
    return total + (flap - base) * lef + (ail + (two(D[k + "_da_lef"]) - flap - ail) * lef) * a
      + (two(D[k + "_dr"]) - base) * rud
      + rh * (one(k + "r") + one("d" + k + "r_lef") * lef) + ph * (one(k + "p") + one("d" + k + "p_lef") * lef);
  };
  const CY0 = two(D.CY), Cn0 = two(D.Cn[1]), Cl0 = two(D.Cl[1]);
  let CY = lateral(CY0, CY0, "CY");
  let Cn = lateral(two(D.Cn[i3]) * (1 - f3) + two(D.Cn[i3 + 1]) * f3, Cn0, "Cn") + one("dCnbeta") * beta;
  let Cl = lateral(two(D.Cl[i3]) * (1 - f3) + two(D.Cl[i3 + 1]) * f3, Cl0, "Cl") + one("dClbeta") * beta;
  if (asym) { CY += lerp(D.asym.CY, ia, fa); Cn += lerp(D.asym.Cn, ia, fa); Cl += lerp(D.asym.Cl, ia, fa); }
  Cn -= CY * (X_REF - xcg) * CHORD / SPAN;
  return [CX, CY, CZ, Cl, Cm, Cn];
}

export function thrust(power, mach, alt) {
  locate(D.thrust_mach, mach); const im = LI, fm = LF;
  locate(D.thrust_alt_ft, alt / FT); const ih = LI, fh = LF;
  const t = k => { const T = D.thrust_lb[k]; return lerp(T[im], ih, fh) * (1 - fm) + lerp(T[im + 1], ih, fh) * fm; };
  return power < 50 ? LB * (t("idle") + (t("mil") - t("idle")) * power / 50)
    : LB * (t("mil") + (t("max") - t("mil")) * (power - 50) / 50);
}

// ---- Earth, atmosphere, rigid body -----------------------------------------------------------------------------
const GM = 3.986004418e14, RE = 6378137, E2 = 0.0066943799901413165, J2 = 1.08262982e-3, WE = 7.292115e-5;
function gravity(x, y, z) {
  const r2 = x * x + y * y + z * z, k = -GM / (r2 * sqrt(r2)), j = 1.5 * J2 * RE ** 2 / r2, c = 5 * z * z / r2;
  return [k * x * (1 + j * (1 - c)), k * y * (1 + j * (1 - c)), k * z * (1 + j * (3 - c))];
}
function geodetic(x, y, z, t) {
  const h = sqrt(x * x + y * y);
  let lat = atan2(z, h * (1 - E2));
  for (let i = 0; i < 4; i++) { const s = sin(lat); lat = atan2(z + RE / sqrt(1 - E2 * s * s) * E2 * s, h); }
  const s = sin(lat), n = RE / sqrt(1 - E2 * s * s), lon = atan2(y, x) - WE * t;
  return [lat, atan2(sin(lon), cos(lon)), h * cos(lat) + z * s - n * (1 - E2 * s * s)];
}
function position(lat, lon, h) {
  const n = RE / sqrt(1 - E2 * sin(lat) ** 2);
  return [(n + h) * cos(lat) * cos(lon), (n + h) * cos(lat) * sin(lon), (n * (1 - E2) + h) * sin(lat)];
}
const LAYERS = [[0, 288.15, -0.0065], [11000, 216.65, 0], [20000, 216.65, 0.001], [32000, 228.65, 0.0028]];
export function atmosphere(h) {
  const H = 6356766 * h / (6356766 + h), R = 287.0528742;
  let p = 101325, T;
  for (let i = 0; i < 4; i++) {
    const [H0, T0, L] = LAYERS[i], top = i < 3 ? LAYERS[i + 1][0] : 47000, z = min(H, top) - H0;
    T = T0 + L * z;
    p *= L === 0 ? exp(-G0 * z / (R * T0)) : pow(T / T0, -G0 / (R * L));
    if (H <= top) break;
  }
  return [p / (R * T), p, sqrt(1.4 * R * T)];
}
export function rotate(w, x, y, z, a, b, c) {
  const tx = 2 * (y * c - z * b), ty = 2 * (z * a - x * c), tz = 2 * (x * b - y * a);
  return [a + w * tx + y * tz - z * ty, b + w * ty + z * tx - x * tz, c + w * tz + x * ty - y * tx];
}
const qmul = (a, b) => [a[0] * b[0] - a[1] * b[1] - a[2] * b[2] - a[3] * b[3],
  a[0] * b[1] + a[1] * b[0] + a[2] * b[3] - a[3] * b[2],
  a[0] * b[2] - a[1] * b[3] + a[2] * b[0] + a[3] * b[1],
  a[0] * b[3] + a[1] * b[2] - a[2] * b[1] + a[3] * b[0]];
function eulerQuaternion(phi, theta, psi) {
  const c1 = cos(phi / 2), s1 = sin(phi / 2), c2 = cos(theta / 2), s2 = sin(theta / 2), c3 = cos(psi / 2), s3 = sin(psi / 2);
  return [c1 * c2 * c3 + s1 * s2 * s3, s1 * c2 * c3 - c1 * s2 * s3, c1 * s2 * c3 + s1 * c2 * s3, c1 * c2 * s3 - s1 * s2 * c3];
}
function nedQuaternion(lat, lonI) {
  const a = lonI / 2, b = -(lat + 1.5707963267948966) / 2;
  return qmul([cos(a), 0, 0, sin(a)], [cos(b), 0, sin(b), 0]);
}
const MASS = 20500 * LB / G0, IX = 9496 * SLUGFT2, IY = 55814 * SLUGFT2, IZ = 63100 * SLUGFT2, IXZ = 982 * SLUGFT2, HX = 216.9;
const DET = IX * IZ - IXZ * IXZ, LAT0 = 35 * PI / 180;

function motion(y, F, M) {
  const q0 = y[6], q1 = y[7], q2 = y[8], q3 = y[9], p = y[10], q = y[11], r = y[12];
  const g = gravity(y[0], y[1], y[2]), a = rotate(q0, q1, q2, q3, F[0] / MASS, F[1] / MASS, F[2] / MASS);
  const hx = IX * p - IXZ * r + HX, hy = IY * q, hz = IZ * r - IXZ * p;
  const L = M[0] - (q * hz - r * hy), Mm = M[1] - (r * hx - p * hz), N = M[2] - (p * hy - q * hx);
  const k = 1 - (q0 ** 2 + q1 ** 2 + q2 ** 2 + q3 ** 2), qd = qmul([q0, q1, q2, q3], [0, p, q, r]);
  return [y[3], y[4], y[5], g[0] + a[0], g[1] + a[1], g[2] + a[2],
    0.5 * qd[0] + k * q0, 0.5 * qd[1] + k * q1, 0.5 * qd[2] + k * q2, 0.5 * qd[3] + k * q3,
    (IZ * L + IXZ * N) / DET, Mm / IY, (IXZ * L + IX * N) / DET];
}
function launch(lat, lon, h, v, phi, theta, psi) {
  const r = position(lat, lon, h), qn = nedQuaternion(lat, lon), q = qmul(qn, eulerQuaternion(phi, theta, psi));
  const u = rotate(...qn, ...v), we = rotate(q[0], -q[1], -q[2], -q[3], 0, 0, WE);
  return [...r, u[0] - WE * r[1], u[1] + WE * r[0], u[2], ...q, ...we];
}
function observe(y, t) {
  const [lat, lon, h] = geodetic(y[0], y[1], y[2], t), q = [y[6], y[7], y[8], y[9]];
  const qn = nedQuaternion(lat, lon + WE * t), qi = [qn[0], -qn[1], -qn[2], -qn[3]];
  const vNed = rotate(...qi, y[3] + WE * y[1], y[4] - WE * y[0], y[5]);
  const b = qmul(qi, q), we = rotate(q[0], -q[1], -q[2], -q[3], 0, 0, WE), [w0, x, yy, z] = b;
  const s = max(-1, min(1, 2 * (w0 * yy - x * z)));
  const air = rotate(w0, -x, -yy, -z, ...vNed), [u, v, w] = air, V = max(1, sqrt(u * u + v * v + w * w));
  const [rho, ps, sound] = atmosphere(h);
  return { lat, lon, h, vNed, b, rates: [y[10] - we[0], y[11] - we[1], y[12] - we[2]],
    phi: atan2(2 * (w0 * x + yy * z), 1 - 2 * (x * x + yy * yy)), theta: atan2(s, sqrt(max(0, 1 - s * s))),
    psi: atan2(2 * (w0 * z + x * yy), 1 - 2 * (yy * yy + z * z)),
    V, mach: V / sound, qbar: 0.5 * rho * V * V, ps, alpha: DEG * atan2(w, u), beta: DEG * asin(clip(v / V, -1, 1)) };
}

// ---- control system ------------------------------------------------------------------------------------------
const STICK_G = [[-80, -31, -8, 8, 34, 180], [-3.85, -0.8, 0, 0, 0.45, 10.8]];
const NEG_G = [[1600, 8800], [1, 4]], RATE_GAIN = [[5000, 15200], [1, 0.34]], LOOP_GAIN = [[12500, 43000], [1, 0.45]];
const STICK_ROLL = [[-75, -49, -27, -5, 5, 27, 49, 75], [-308, -80, -20, 0, 0, 20, 80, 308]];
const PEDAL = [[-489, -70, 70, 489], [30, 0, 0, -30]];
export const AFT = 145, FORWARD = 80, SIDE = 75, PEDAL_MAX = 489;
const SPIN_ALPHA = 29, SPIN_AILERON = -0.5, SPIN_RUDDER = 0.75;
const F_LONG = 0, G_CMD = 1, ALPHA = 2, Q_WASH = 3, AN = 4, LEAD = 5, INTEG = 6, LEF_LEAD = 7, F_LAT = 8, ROLL = 9, ROLL_POS = 10,
  ROLL_NEG = 11, P_LAG = 12, NOTCH1 = 13, NOTCH2 = 14, F_PED = 15, R_LAG = 16, YAW_LEAD = 17, YAW_WASH = 18, P_SLOW = 19, NC = 20;

function gCommand(force, qbar) {
  const g = interp(...STICK_G, force);
  return clip(g, 0, 8) + clip(g, -interp(...NEG_G, qbar), 0);
}
function control(x, pilot, alpha, p, q, r, an, ay, qbar, ps, system, override) {
  const d = new Array(NC).fill(0), af = x[ALPHA], rf = x[R_LAG];
  d[F_LONG] = 60 * (pilot.long - x[F_LONG]);
  d[G_CMD] = 8.3 * (gCommand(x[F_LONG], qbar) - x[G_CMD]);
  d[ALPHA] = 10 * (clip(alpha, -5, 30) - af);
  d[Q_WASH] = q - x[Q_WASH];
  d[AN] = 50 * (an - 1 - x[AN]);
  const qw = q - x[Q_WASH], ql = 0.7 * interp(...RATE_GAIN, qbar) * qw;
  const al = system === "A" ? af : af + clip(0.15 * x[P_SLOW] - 3, 0, 5.4);
  const u = max(0, 0.322 * (al + ql - 15)) + 0.334 * qw + x[AN];
  d[LEAD] = 12 * (u - x[LEAD]);
  const e = 1.5 * interp(...LOOP_GAIN, qbar) * (max(0, al + ql - 20.4) - x[G_CMD] + 3 * u - 2 * x[LEAD]);
  let stab = e + x[INTEG] + 0.5 * af;
  d[INTEG] = 5 * (e - 5 * (stab - clip(stab, -25, 25)));
  if ((x[INTEG] >= 25 && d[INTEG] > 0) || (x[INTEG] <= -25 && d[INTEG] < 0)) d[INTEG] = 0;
  if (override) {
    const s = x[F_LONG];
    stab = clip(-25 * s / (s > 0 ? AFT : FORWARD), -25, 25);
    d[INTEG] = 5 * (clip(0.5 * alpha, -5, 15) - x[INTEG]);
  }
  stab = clip(stab, -25, 25);

  d[LEF_LEAD] = 7.25 * (alpha - x[LEF_LEAD]);
  const lef = clip(1.38 * (2 * alpha - x[LEF_LEAD]) - 9.05 * qbar / ps + 1.45, 0, 25);

  d[F_LAT] = 60 * (pilot.lat - x[F_LAT]);
  d[P_SLOW] = 0.67 * (abs(p) - x[P_SLOW]);
  let command = interp(...STICK_ROLL, x[F_LAT]);
  if (system !== "A") {
    let cut = 0.0115 * max(0, 10500 - qbar) + 4 * max(0, af - 15) + 4 * max(0, stab - 5);
    if (system === "C") cut *= clip((abs(p) - 30) / 20, 0, 1);
    const top = 308 - min(cut, 228);
    command = clip(command, -top, top);
  }
  const y = x[ROLL], pos = max(0, y), neg = min(0, y);
  d[ROLL_POS] = 20 * (pos - x[ROLL_POS]);
  d[ROLL_NEG] = 20 * (neg - x[ROLL_NEG]);
  d[ROLL] = 10 * (command - max(0, 6 * (pos - x[ROLL_POS])) - min(0, 6 * (neg - x[ROLL_NEG])) - y);
  d[P_LAG] = 50 * (p - x[P_LAG]);
  d[NOTCH1] = x[NOTCH2];
  d[NOTCH2] = 6400 * (x[P_LAG] - x[NOTCH1]) - 80 * x[NOTCH2];
  const pf = x[NOTCH1] + 0.01 * x[NOTCH2] + d[NOTCH2] / 1600, spin = af >= SPIN_ALPHA;
  let ail = spin ? 0 : clip(0.12 * (pf - y), -21.5, 21.5);
  const diff = 0.25 * ail;

  d[F_PED] = 60 * (pilot.pedal - x[F_PED]);
  let ped = interp(...PEDAL, x[F_PED]) * clip((30 - af) / 10, 0, 1);
  if (system === "C") ped *= clip((40 - abs(p)) / 20, 0, 1);
  d[R_LAG] = 50 * (r - rf);
  const w = rf - p * af / 57.3;
  d[YAW_LEAD] = 15 * (w - x[YAW_LEAD]);
  const lead = 3 * w - 2 * x[YAW_LEAD];
  d[YAW_WASH] = lead - x[YAW_WASH];
  const ari = 0.075 * af - max(0, 1 - abs(af) / 10) * clip((qbar / ps - 0.187) / 0.942, 0, 1);
  let rud = ped + 0.5 * (1.5 * (lead - x[YAW_WASH]) + 19.32 * ay) + ail * ari;
  if (spin) { ail = SPIN_AILERON * rf; rud += SPIN_RUDDER * rf; }
  return [d, clip(stab + diff, -25, 25), clip(stab - diff, -25, 25), clip(ail, -21.5, 21.5), clip(rud, -30, 30), lef];
}
function controlStart(alpha, stab, an, force, qbar) {
  const x = new Array(NC).fill(0);
  x[F_LONG] = force; x[G_CMD] = gCommand(force, qbar); x[ALPHA] = clip(alpha, -5, 30); x[AN] = an - 1; x[LEF_LEAD] = alpha;
  const u = max(0, 0.322 * (x[ALPHA] - 15)) + x[AN];
  x[LEAD] = u;
  const e = 1.5 * interp(...LOOP_GAIN, qbar) * (max(0, x[ALPHA] - 20.4) - x[G_CMD] + u);
  x[INTEG] = clip(stab - e - 0.5 * x[ALPHA], -25, 25);
  return x;
}

// ---- the whole aeroplane -----------------------------------------------------------------------------------------
const POWER = 13, STAB_R = 14, STAB_L = 15, AIL = 16, RUD = 17, LEF = 18, BRAKE = 19, CTRL = 20;
function engine(throttle, power) {
  const p1 = throttle <= 0.77 ? 50 * throttle / 0.77 : 50 + 50 * (throttle - 0.77) / 0.23;
  let p2, slow;
  if (p1 >= 50) { slow = power < 50; p2 = slow ? 60 : p1; } else { slow = power < 50; p2 = slow ? p1 : 40; }
  return (slow ? interp([25, 50], [1, 0.1], p2 - power) : 5) * (p2 - power);
}
const throttleFor = power => (power <= 50 ? 0.77 * power / 50 : 0.77 + 0.23 * (power - 50) / 50);

export class Aircraft {
  constructor(y, { system = "A", override = false, asym = false, xcg = 0.35 } = {}) {
    Object.assign(this, { y, t: 0, system, override, asym, xcg, pilot: { long: 0, lat: 0, pedal: 0, throttle: 0.5, brake: 0 } });
  }
  forces(y, o) {
    const [p, q, r] = o.rates, k = o.qbar * S;
    const c = coefficients(o.alpha, o.beta, 0.5 * (y[STAB_R] + y[STAB_L]), y[AIL], y[RUD], y[LEF], y[BRAKE], p, q, r, o.V, this.xcg, this.asym);
    return [[k * c[0] + thrust(y[POWER], o.mach, o.h), k * c[1], k * c[2]], [k * SPAN * c[3], k * CHORD * c[4], k * SPAN * c[5]]];
  }
  derivative(t, y) {
    const o = observe(y, t), [F, M] = this.forces(y, o), d = motion(y, F, M);
    const [dc, sr, sl, ail, rud, lef] = control(y.slice(CTRL), this.pilot, o.alpha, DEG * o.rates[0], DEG * o.rates[1], DEG * o.rates[2],
      -F[2] / (MASS * G0), F[1] / (MASS * G0), o.qbar, o.ps, this.system, this.override);
    d.push(engine(this.pilot.throttle, y[POWER]), clip(20.2 * (sr - y[STAB_R]), -60, 60), clip(20.2 * (sl - y[STAB_L]), -60, 60),
      clip(20.2 * (ail - y[AIL]), -80, 80), clip(20.2 * (rud - y[RUD]), -120, 120), clip((lef - y[LEF]) / 0.136, -25, 25),
      clip(20.2 * (this.pilot.brake - y[BRAKE]), -60, 60), ...dc);
    return d;
  }
  step(dt = 0.01) {
    const y = this.y, t = this.t, n = y.length, z = new Array(n);
    const k1 = this.derivative(t, y);
    for (let i = 0; i < n; i++) z[i] = y[i] + dt / 2 * k1[i];
    const k2 = this.derivative(t + dt / 2, z.slice());
    for (let i = 0; i < n; i++) z[i] = y[i] + dt / 2 * k2[i];
    const k3 = this.derivative(t + dt / 2, z.slice());
    for (let i = 0; i < n; i++) z[i] = y[i] + dt * k3[i];
    const k4 = this.derivative(t + dt, z);
    this.y = y.map((v, i) => v + dt / 6 * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]));
    this.t += dt;
  }
  report() {
    const y = this.y, o = observe(y, this.t), [F] = this.forces(y, o);
    return { t: this.t, alpha: o.alpha, beta: o.beta, p: DEG * o.rates[0], q: DEG * o.rates[1], r: DEG * o.rates[2],
      phi: DEG * o.phi, theta: DEG * o.theta, psi: DEG * o.psi, lat: DEG * o.lat, mach: o.mach, V: o.V, h: o.h, qbar: o.qbar,
      an: -F[2] / (MASS * G0), ay: F[1] / (MASS * G0), dh: 0.5 * (y[STAB_R] + y[STAB_L]), dd: 0.5 * (y[STAB_R] - y[STAB_L]),
      da: y[AIL], dr: y[RUD], lef: y[LEF], brake: y[BRAKE], power: y[POWER], quat: o.b, vNed: o.vNed };
  }
}

export function trim(h, { alpha, mach, force = 0, ...options }) {
  const xcg = options.xcg ?? 0.35, [rho, ps, sound] = atmosphere(h), r = position(LAT0, 0, h), gv = gravity(...r);
  const g = -(gv[0] * cos(LAT0) + gv[2] * sin(LAT0)) - WE ** 2 * r[0] * cos(LAT0), byAlpha = alpha !== undefined;
  const residual = v => {
    const [a, V] = byAlpha ? [alpha, v[0]] : [v[0], mach * sound], qbar = 0.5 * rho * V * V;
    const lef = clip(1.38 * a - 9.05 * qbar / ps + 1.45, 0, 25), c = coefficients(a, 0, v[1], 0, 0, lef, 0, 0, 0, 0, V, xcg), ar = a * PI / 180;
    return [[(qbar * S * c[0] + v[2] - MASS * g * sin(ar)) / (MASS * g), (qbar * S * c[2] + MASS * g * cos(ar)) / (MASS * g), c[4]],
      [a, V, qbar, lef, -qbar * S * c[2] / (MASS * G0)]];
  };
  let v = [byAlpha ? 150 : 4, 0, 3e4];
  const step = [byAlpha ? 0.1 : 0.01, 0.01, 10], big = [byAlpha ? 20 : 2, 5, 2e4];
  const det = A => A[0][0] * (A[1][1] * A[2][2] - A[1][2] * A[2][1]) - A[0][1] * (A[1][0] * A[2][2] - A[1][2] * A[2][0])
    + A[0][2] * (A[1][0] * A[2][1] - A[1][1] * A[2][0]);
  for (let n = 0; n < 60; n++) {
    const f = residual(v)[0];
    const J = step.map((s, i) => { const w = v.slice(); w[i] += s; return residual(w)[0].map((b, k) => (b - f[k]) / s); });
    const D0 = det(J), dv = [0, 1, 2].map(i => -det([0, 1, 2].map(j => (j === i ? f : J[j]))) / D0);
    v = v.map((a, i) => a + clip(dv[i], -big[i], big[i]));
    if (max(...dv.map(abs)) < 1e-9) break;
  }
  const [a, V, qbar, lef, an] = residual(v)[1], [T0, T50, T100] = [0, 50, 100].map(k => thrust(k, V / sound, h));
  const power = v[2] < T50 ? 50 * (v[2] - T0) / (T50 - T0) : 50 + 50 * (v[2] - T50) / (T100 - T50);
  const y = [...launch(LAT0, 0, h, [V, 0, 0], 0, a * PI / 180, 0), clip(power, 0, 100), v[1], v[1], 0, 0, lef, 0, ...controlStart(a, v[1], an, force, qbar)];
  const ac = new Aircraft(y, options);
  ac.pilot.long = force; ac.pilot.throttle = throttleFor(y[POWER]);
  return ac;
}

// ---- scripted pilots -----------------------------------------------------------------------------------------------
export const ALTITUDE = 9144, DT = 0.01, LOOK = 4, RECOVERED = 20;
const ENTRY = { "false0.35": [1.7, 46, 10], "true0.35": [1.6, 0, 18], "false0.375": [1.4, 42, 10], "true0.375": [1.6, 20, 18] };
export function stickFor(g) {
  if (g === 0) return 0;
  return g > 0 ? interp([0, 0.45, 10.8], [8, 34, 180], g) : interp([-3.85, -0.8, 0], [-80, -31, -8], g);
}
export class Pilot {
  constructor(name, { asym = false, xcg = 0.35, act } = {}) {
    this.name = name; this.asym = asym;
    [this.pull, this.tap, this.level] = ENTRY[`${asym}${xcg}`];
    this.act = act ?? (name === "roll" ? 1.7 : 70);
    this.recovered = null; this.turned = 0; this.lastPhi = null; this.lastAlpha = 0; this.aft = true;
  }
  look(ac, o) {
    const t = o.t, s = ac.pilot;
    if (this.name === "stall") {
      s.throttle = 0;
      const climb = o.V * 0.01745 * (o.theta - o.alpha);
      s.long = o.alpha > 20 ? AFT : clip(stickFor(clip(-0.15 * climb, -0.5, 2)), -FORWARD, AFT);
      s.lat = clip(-1.2 * o.phi - o.p, -30, 30);
      return;
    }
    if (this.name === "roll") {
      s.long = 180;
      if (this.lastPhi !== null) this.turned += ((o.phi - this.lastPhi + 180) % 360 + 360) % 360 - 180;
      this.lastPhi = o.phi;
      s.lat = this.act <= t && t < this.act + 4.5 && this.turned < 330 ? SIDE : 0;
      return;
    }
    const g = t < 2 ? 0 : t < 30 ? this.pull * min(1, (t - 2) / 4) : -4;
    s.long = stickFor(clip(g, -3.85, 8));
    s.lat = this.level <= t && t < this.level + 0.5 ? this.tap : this.asym && t < this.level ? clip(-1.5 * o.phi - o.p, -40, 40) : 0;
    if (this.name !== "deep" && t >= this.act && this.recovered === null) {
      if (o.alpha < RECOVERED) this.recovered = t;
      else if (this.name === "brake") s.brake = 60;
      else {
        ac.override = true;
        if (t > this.act + 1) this.aft = o.alpha > this.lastAlpha;
        s.long = this.aft ? AFT : -FORWARD;
      }
    }
    if (this.recovered !== null) {
      ac.override = false; s.brake = 0; s.throttle = 0.77;
      s.long = o.theta < 0 && o.mach > 0.35 ? stickFor(1) : 0;
      s.lat = o.alpha < 25 ? clip(-1.2 * o.phi - o.p, -40, 40) : 0;
    }
    this.lastAlpha = o.alpha;
  }
}
export function start(name, options = {}) {
  if (name === "stall") return trim(ALTITUDE, { alpha: 12, ...options });
  if (name === "roll") return trim(ALTITUDE, { alpha: 25, force: 180, ...options });
  return trim(ALTITUDE, { mach: 0.7, ...options });
}
