// The flight drawn as flight-recorder paper: height with the aircraft on it, then one trace per band.
const INK = '#16202a', GREY = '#4d5f6b', FINE = '#d3e6eb', RULE = '#8fbfcb', RED = '#c81e27', BLUE = '#1c4bb0', PAPER = '#f6fafb', TINT = '#f4e3e5';
const JET = new Path2D('M50 1L30-4C24-10 14-11 8-6L-18-6L-36-27L-46-27L-38-5L-48-4V4L-30 6L-10 10H14L20 5L36 4Z');
const LOST = 29;                                       // degrees angle of attack; past this the aircraft is out of control
const num = v => String(Math.round(v)).replace('-', '−');

const BANDS = [
  { name: 'Height', weight: 2.3, key: 'h', ticks: [], colour: GREY },
  { name: 'Angle of attack', weight: 1.5, lines: [['alpha', RED]], ticks: [0, 30, 60], lo: -10, hi: 80, unit: '°' },
  { name: 'Stick', weight: 0.85, lines: [['long', BLUE]], ticks: [[180, 'pull'], [-80, 'push']], lo: -110, hi: 210 },
];
const EXTRA = [
  { name: 'Nose', and: ['bank', RED], weight: 1, lines: [['theta', BLUE], ['phi', RED]], ticks: [-90, 0, 90], lo: -100, hi: 100, unit: '°' },
  { name: 'Roll rate', and: ['yaw rate', RED], weight: 1, lines: [['p', BLUE], ['r', RED]], ticks: [-60, 0, 60], lo: -75, hi: 75, unit: '°/s' },
  { name: 'Tail angle', weight: 0.8, lines: [['dh', BLUE]], ticks: [[25, 'down'], [-25, 'up']], lo: -32, hi: 32 },
];

export class Strip {
  constructor(canvas) { this.canvas = canvas; }
  x(t) { return this.left + (this.right - this.left) * (t - this.from) / (this.to - this.from); }
  time(x) { return this.from + (this.to - this.from) * Math.min(1, Math.max(0, (x - this.left) / (this.right - this.left))); }

  // tape: samples in time order; nasa: { step, alpha } or undefined
  draw(tape, from, to, { nasa, all } = {}) {
    const c = this.canvas, W = c.clientWidth, H = c.clientHeight, k = Math.min(devicePixelRatio || 1, 2), g = c.getContext('2d');
    if (!W || !H || !tape.length) return;
    if (c.width !== Math.round(W * k) || c.height !== Math.round(H * k)) { c.width = Math.round(W * k); c.height = Math.round(H * k); }
    const small = W < 600, size = small ? 14 : 16, font = w => { g.font = `${w} ${size}px Barlow, "Arial Narrow", sans-serif`; };
    this.from = from; this.to = to; this.left = small ? 46 : 74; this.right = W - (small ? 14 : 30);
    g.setTransform(k, 0, 0, k, 0, 0);
    g.fillStyle = PAPER; g.fillRect(0, 0, W, H);
    const X = t => this.x(t), foot = H - 26, bands = all ? [...BANDS, ...EXTRA] : BANDS, total = bands.reduce((s, b) => s + b.weight, 0);

    // where the aircraft is out of control
    const runs = [];
    for (const s of tape) {
      const last = runs.at(-1);
      if (s.o.alpha <= LOST) { if (last?.open) last.open = false; continue; }
      if (last?.open) { last.b = s.o.t; last.deep ||= s.locked; }
      else if (last && s.o.t - last.b < 1.5) { last.b = s.o.t; last.open = true; last.deep ||= s.locked; }
      else runs.push({ a: s.o.t, b: s.o.t, deep: s.locked, open: true });
    }
    g.fillStyle = TINT;
    for (const r of runs) g.fillRect(X(r.a), 0, X(r.b) - X(r.a), foot);

    // the printed grid
    const step = to - from > 40 ? 10 : to - from > 18 ? 5 : 2, fine = step / 5;
    const vertical = (every, colour, width) => { g.fillStyle = colour; for (let t = Math.ceil(from / every - 1e-6) * every; t <= to + 1e-6; t += every) g.fillRect(Math.round(X(t)) - width / 2, 0, width, foot); };
    vertical(fine, FINE, 1);
    g.fillStyle = FINE;
    for (let y = 14; y < foot; y += 14) g.fillRect(this.left, y, this.right - this.left, 1);
    vertical(step, RULE, 1.5);
    font(400); g.fillStyle = INK; g.textBaseline = 'middle';
    for (let t = Math.ceil(from / step) * step; t <= to + 1e-6; t += step) { if (small && (t / step) % 2) continue; g.textAlign = t > to - step / 3 ? 'right' : 'center'; g.fillText(`${num(t)} s`, X(t) + (g.textAlign === 'right' ? 10 : 0), foot + 14); }

    const tag = (text, x, y, colour, align = 'left') => {
      font(700); const w = g.measureText(text).width, at = align === 'left' ? x : align === 'right' ? x - w : x - w / 2;
      g.fillStyle = PAPER; g.fillRect(at - 6, y - 12, w + 12, 24); g.fillStyle = colour; g.textAlign = 'left'; g.fillText(text, at, y); return at + w + 12;
    };
    const trace = (pts, colour, width) => { g.strokeStyle = colour; g.lineWidth = width; g.lineJoin = 'round'; g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke(); };
    let top = 0;
    for (const b of bands) {
      const high = foot * b.weight / total, bottom = top + high;
      g.save(); g.beginPath(); g.rect(0, top, W, high); g.clip();
      if (b.key) this.height(g, tape, X, top, bottom, small, font);
      else {
        let { lo, hi } = b;
        for (const [key] of b.lines) for (const s of tape) { const v = s[key] ?? s.o[key]; if (v < lo) lo = v * 1.05; if (v > hi) hi = v * 1.05; }
        const Y = v => bottom - 8 - (high - 16) * (v - lo) / (hi - lo);
        font(400); g.textAlign = 'right';
        for (const tick of b.ticks) {
          const [v, text] = Array.isArray(tick) ? tick : [tick, num(tick) + (b.unit === '°' ? '°' : '')];
          g.fillStyle = RULE; g.fillRect(this.left, Y(v), this.right - this.left, 1);
          g.fillStyle = INK; g.fillText(text, this.left - 8, Y(v));
        }
        if (b.lines[0][0] === 'alpha' && nasa) trace(nasa.alpha.map((v, i) => [i * nasa.step, v]).filter(q => q[0] >= from && q[0] <= to).map(([t, v]) => [X(t), Y(v)]), '#7f8f99', 4);
        for (const [key, colour] of b.lines) {
          let pts = [], last = null;
          for (const s of tape) {
            const v = s[key] ?? s.o[key];
            if (key === 'phi' && last !== null && Math.abs(v - last) > 180) { trace(pts, colour, 2.4); pts = []; }
            pts.push([X(s.o.t), Y(v)]); last = v;
          }
          trace(pts, colour, 2.4);
        }
        const next = tag(b.name, this.left + 12, top + 18, b.lines[0][1]);
        if (b.and) tag(b.and[0], next + 6, top + 18, b.and[1]);
        if (b.lines[0][0] === 'alpha' && nasa) tag(small ? 'grey: NASA 1979' : 'grey: NASA’s own curve, 1979', next + 6, top + 18, GREY);
      }
      g.restore();
      top = bottom;
      if (b !== bands.at(-1)) { g.fillStyle = INK; g.fillRect(0, Math.round(top) - 1, W, 2); }
    }
    for (const r of runs) if (X(r.b) - X(r.a) > 60) tag(r.deep ? 'Deep stall' : small ? 'Lost' : 'Out of control', X(r.a) + 12, 18, RED);
    const free = tape.find((s, i) => i && s.freed !== null && tape[i - 1].freed === null);
    if (free) { const x = X(free.o.t); if (x + 100 > W) tag('Recovered', W - 10, 18, INK, 'right'); else tag('Recovered', x + 10, 18, INK); }
    g.fillStyle = INK; g.fillRect(0, foot, W, 2);
  }

  height(g, tape, X, top, bottom, small, font) {
    let lo = Infinity, hi = -Infinity;
    for (const { o } of tape) { if (o.h < lo) lo = o.h; if (o.h > hi) hi = o.h; }
    const mid = (lo + hi) / 2, half = Math.max(400, (hi - lo) / 2), scale = small ? 0.52 : 0.8, room = 62 * scale;
    const Y = v => top + room + 26 + (bottom - top - 2 * room - 34) * (mid + half - v) / (2 * half), step = half > 1600 ? 2000 : half > 800 ? 1000 : 500;
    font(400); g.textAlign = 'right'; g.textBaseline = 'middle';
    for (let v = Math.ceil((mid - 1.4 * half) / step) * step; v <= mid + 1.4 * half; v += step) {
      const y = Y(v); if (v < 0 || y < top + 12 || y > bottom - 10) continue;
      g.fillStyle = INK; g.fillText(`${v / 1000} km`, this.left - 6, y);
      g.fillStyle = RULE; g.fillRect(this.left, y, this.right - this.left, 1);
    }
    g.strokeStyle = GREY; g.lineWidth = 1.6; g.beginPath();
    tape.forEach(({ o }, i) => (i ? g.lineTo(X(o.t), Y(o.h)) : g.moveTo(X(o.t), Y(o.h)))); g.stroke();
    const apart = 122 * scale;
    let next = this.left + 34 * scale;
    for (const s of tape) {
      const x = X(s.o.t);
      if (x < next || x > this.right - 34 * scale) continue;
      next = x + apart;
      g.save(); g.translate(x, Y(s.o.h)); g.rotate(-s.o.theta * Math.PI / 180);
      const over = Math.cos(s.o.phi * Math.PI / 180); g.scale(scale, scale * (Math.abs(over) < 0.25 ? 0.25 * (Math.sign(over) || 1) : over));
      g.strokeStyle = PAPER; g.lineWidth = 6; g.lineJoin = 'round'; g.stroke(JET);
      g.fillStyle = s.o.alpha > LOST ? RED : INK; g.fill(JET); g.restore();
    }
    font(700); g.textAlign = 'left'; g.fillStyle = PAPER; const w = g.measureText('Height').width; g.fillRect(this.left + 6, bottom - 30, w + 12, 24);
    g.fillStyle = GREY; g.fillText('Height', this.left + 12, bottom - 18);
  }
}
