"""Rigid-body motion over a rotating ellipsoidal (or simple spherical) Earth.

State y: position (3) and velocity (3) in an Earth-centred non-rotating frame, attitude quaternion
(4, body to that frame) and body angular rate relative to it (3, body axes). SI units, radians.
"""
from math import atan2, cos, exp, sin, sqrt

G0 = 9.80665


class Earth:
    """WGS 84 ellipsoid with J2 gravity by default; radius=... gives a sphere with inverse-square gravity."""

    def __init__(self, radius=None, rotating=True):
        self.gm = 3.986004418e14
        self.a = 6378137.0 if radius is None else radius
        self.e2 = 0.0066943799901413165 if radius is None else 0.0
        self.j2 = 1.08262982e-3 if radius is None else 0.0
        self.w = 7.292115e-5 if rotating else 0.0

    def gravity(self, r):
        x, y, z = r
        r2 = x * x + y * y + z * z
        k = -self.gm / (r2 * sqrt(r2))
        j = 1.5 * self.j2 * self.a**2 / r2
        c = 5 * z * z / r2
        return k * x * (1 + j * (1 - c)), k * y * (1 + j * (1 - c)), k * z * (1 + j * (3 - c))

    def geodetic(self, r, t):
        """Latitude, longitude (rad) and height (m)."""
        x, y, z = r
        h = sqrt(x * x + y * y)
        lat = atan2(z, h * (1 - self.e2))
        for _ in range(4):
            s = sin(lat)
            lat = atan2(z + self.a / sqrt(1 - self.e2 * s * s) * self.e2 * s, h)
        s = sin(lat)
        n = self.a / sqrt(1 - self.e2 * s * s)
        lon = atan2(y, x) - self.w * t
        return lat, atan2(sin(lon), cos(lon)), h * cos(lat) + z * s - n * (1 - self.e2 * s * s)

    def position(self, lat, lon, h):
        """Position at time zero, when the two frames coincide."""
        n = self.a / sqrt(1 - self.e2 * sin(lat)**2)
        return [(n + h) * cos(lat) * cos(lon), (n + h) * cos(lat) * sin(lon), (n * (1 - self.e2) + h) * sin(lat)]


_LAYERS = [(0, 288.15, -0.0065), (11000, 216.65, 0.0), (20000, 216.65, 0.001), (32000, 228.65, 0.0028)]


def atmosphere(h):
    """U.S. Standard Atmosphere 1976 to 47 km: density, pressure, speed of sound at geometric height h."""
    H = 6356766.0 * h / (6356766.0 + h)
    R, p = 287.0528742, 101325.0
    for i, (H0, T0, L) in enumerate(_LAYERS):
        top = _LAYERS[i + 1][0] if i + 1 < len(_LAYERS) else 47000
        z = min(H, top) - H0
        T = T0 + L * z
        p *= exp(-G0 * z / (R * T0)) if L == 0 else (T / T0) ** (-G0 / (R * L))
        if H <= top:
            break
    return p / (R * T), p, sqrt(1.4 * R * T)


def body_to_frame(q, v):
    """Rotate body-axis vector v with quaternion q (scalar first)."""
    w, x, y, z = q
    a, b, c = v
    tx, ty, tz = 2 * (y * c - z * b), 2 * (z * a - x * c), 2 * (x * b - y * a)
    return a + w * tx + y * tz - z * ty, b + w * ty + z * tx - x * tz, c + w * tz + x * ty - y * tx


def frame_to_body(q, v):
    return body_to_frame((q[0], -q[1], -q[2], -q[3]), v)


def qmul(a, b):
    return [a[0] * b[0] - a[1] * b[1] - a[2] * b[2] - a[3] * b[3],
            a[0] * b[1] + a[1] * b[0] + a[2] * b[3] - a[3] * b[2],
            a[0] * b[2] - a[1] * b[3] + a[2] * b[0] + a[3] * b[1],
            a[0] * b[3] + a[1] * b[2] - a[2] * b[1] + a[3] * b[0]]


def euler_quaternion(phi, theta, psi):
    """Body to north-east-down."""
    c1, s1, c2, s2, c3, s3 = (cos(phi / 2), sin(phi / 2), cos(theta / 2), sin(theta / 2), cos(psi / 2), sin(psi / 2))
    return [c1 * c2 * c3 + s1 * s2 * s3, s1 * c2 * c3 - c1 * s2 * s3,
            c1 * s2 * c3 + s1 * c2 * s3, c1 * c2 * s3 - s1 * s2 * c3]


def ned_quaternion(lat, lon_inertial):
    """North-east-down to the Earth-centred frame."""
    a, b = lon_inertial / 2, -(lat + 1.5707963267948966) / 2
    return qmul([cos(a), 0, 0, sin(a)], [cos(b), 0, sin(b), 0])


class Body:
    """Mass properties; h_x is spinning-rotor angular momentum along the body x axis."""

    def __init__(self, m, ix, iy, iz, ixz=0.0, h_x=0.0):
        self.m, self.ix, self.iy, self.iz, self.ixz, self.h_x = m, ix, iy, iz, ixz, h_x
        self.det = ix * iz - ixz * ixz

    def derivative(self, y, force, moment, earth):
        """Time derivative of the 13 motion states for body-axis force and moment."""
        q = y[6:10]
        p, qq, r = y[10:13]
        g = earth.gravity(y[0:3])
        a = body_to_frame(q, [f / self.m for f in force])
        hx = self.ix * p - self.ixz * r + self.h_x
        hy = self.iy * qq
        hz = self.iz * r - self.ixz * p
        L = moment[0] - (qq * hz - r * hy)
        M = moment[1] - (r * hx - p * hz)
        N = moment[2] - (p * hy - qq * hx)
        k = 1 - (q[0]**2 + q[1]**2 + q[2]**2 + q[3]**2)       # pulls the quaternion back to unit length
        qd = qmul(q, [0, p, qq, r])
        return [y[3], y[4], y[5], g[0] + a[0], g[1] + a[1], g[2] + a[2],
                0.5 * qd[0] + k * q[0], 0.5 * qd[1] + k * q[1], 0.5 * qd[2] + k * q[2], 0.5 * qd[3] + k * q[3],
                (self.iz * L + self.ixz * N) / self.det, M / self.iy, (self.ixz * L + self.ix * N) / self.det]


def launch(earth, lat, lon, h, v_ned, phi=0.0, theta=0.0, psi=0.0, rates=(0, 0, 0)):
    """Motion state at time zero from quantities relative to the turning Earth."""
    r = earth.position(lat, lon, h)
    qn = ned_quaternion(lat, lon)
    q = qmul(qn, euler_quaternion(phi, theta, psi))
    v = body_to_frame(qn, v_ned)
    we = frame_to_body(q, [0, 0, earth.w])
    return (r + [v[0] - earth.w * r[1], v[1] + earth.w * r[0], v[2]] + q + [rates[i] + we[i] for i in range(3)])


def observe(y, t, earth, wind_ned=None):
    """Quantities relative to the Earth and the air."""
    lat, lon, h = earth.geodetic(y[0:3], t)
    q = y[6:10]
    qn = ned_quaternion(lat, lon + earth.w * t)
    qn_inv = [qn[0], -qn[1], -qn[2], -qn[3]]
    v = [y[3] + earth.w * y[1], y[4] - earth.w * y[0], y[5]]
    v_ned = body_to_frame(qn_inv, v)
    if wind_ned:
        w = wind_ned(h)
        air = [v_ned[i] - w[i] for i in range(3)]
    else:
        air = v_ned
    b = qmul(qn_inv, q)
    we = frame_to_body(q, [0, 0, earth.w])
    w0, x, yy, z = b
    s = max(-1.0, min(1.0, 2 * (w0 * yy - x * z)))
    return {"lat": lat, "lon": lon, "h": h, "v_ned": v_ned, "q_ned": b, "air": frame_to_body(b, air),
            "rates": [y[10 + i] - we[i] for i in range(3)],
            "phi": atan2(2 * (w0 * x + yy * z), 1 - 2 * (x * x + yy * yy)),
            "theta": atan2(s, sqrt(max(0.0, 1 - s * s))),
            "psi": atan2(2 * (w0 * z + x * yy), 1 - 2 * (yy * yy + z * z))}


def rk4(f, t, y, dt):
    k1 = f(t, y)
    k2 = f(t + dt / 2, [a + dt / 2 * b for a, b in zip(y, k1)])
    k3 = f(t + dt / 2, [a + dt / 2 * b for a, b in zip(y, k2)])
    k4 = f(t + dt, [a + dt * b for a, b in zip(y, k3)])
    return [a + dt / 6 * (b + 2 * c + 2 * d + e) for a, b, c, d, e in zip(y, k1, k2, k3, k4)]
