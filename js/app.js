import { load, start, Pilot, coefficients, DT, LOOK, FORWARD, SIDE, PEDAL_MAX } from './model.js';
import { FlightScene } from './scene.js';

const $ = id => document.getElementById(id);
const PULL = 180;                                      // N, stick fully back
// seconds: length of the scripted flight; act: when the recovery starts; from: where the replay begins
const FLIGHTS = {
  deep: { name: 'Climb into a deep stall', seconds: 90, from: 0,
    about: 'A steep climb runs out of speed. The nose drops too slowly, and from 30 s the stick is held fully forward.' },
  brake: { name: 'Recover with flaps and speed brake', seconds: 98, act: 78, from: 72,
    about: 'Joins the deep stall at 72 s. Flaps and speed brake come out at 78 s and add nose-down push.' },
  rock: { name: 'Recover by rocking the nose', seconds: 92, act: 71.3, from: 66,
    about: 'Joins the deep stall at 66 s. From 71 s the pilot switches the limiter off and swings the nose up and down in time with its own motion.' },
  roll: { name: 'Fast 360° roll', seconds: 15, from: 0,
    about: 'Full roll stick from 25° angle of attack. Roll control A loses control; B and C do not.' },
  stall: { name: 'Slow down to a normal stall', seconds: 60, from: 0,
    about: 'Idle engine, stick fully back. The angle limiter holds the aircraft near 25°.' },
};
// NASA's plotted angle of attack, for the settings it was flown with
const NASA = { 'roll A 0.35 false': 'fig22', 'deep A 0.35 false': 'fig44', 'deep A 0.35 true': 'fig46', 'rock A 0.35 true': 'fig50' };
const num = (v, d = 0) => { const s = v.toFixed(d); return (+s === 0 ? s.replace('-', '') : s.replace('-', '−')); };
const READ = [['Angle of attack', o => num(o.alpha, 1) + '°'], ['Nose above horizon', o => num(o.theta) + '°'], ['Bank', o => num(o.phi) + '°'], ['Yaw rate', o => num(o.r) + '°/s'],
  ['Mach', o => num(o.mach, 2)], ['Height', o => Math.max(0, Math.round(o.h / 10) * 10).toLocaleString('en') + ' m'], ['Load factor', o => num(o.an, 1) + ' g'], ['Time', o => num(o.t, 1) + ' s']];

const scene = new FlightScene($('canvas'));
$('no3d').hidden = !!scene.renderer;
$('readouts').innerHTML = READ.map(([n]) => `<div><dt>${n}</dt><dd></dd></div>`).join('');
const cells = [...$('readouts').querySelectorAll('dd')];
let traces, ac, pilot, o, steps, place, log, manual, running, over, highSince, locked, freed, shown = '', stick, keys = new Set(), dragging = false;

const checked = name => document.querySelector(`[name=${name}]:checked`).value;
const settings = () => ({ system: $('system').value, asym: $('asym').checked, xcg: +checked('xcg') });
const flight = () => FLIGHTS[$('flight').value];

function reset() {
  const f = flight(), s = settings();
  $('about').textContent = f.about;
  $('override').checked = $('brake').checked = false;
  manual = over = locked = false;
  highSince = freed = null;
  stick = { long: 0, lat: 0, pedal: 0 };
  ac = start($('flight').value, s);
  pilot = new Pilot($('flight').value, { ...s, act: f.act });
  steps = 0; place = [0, 0, 0]; log = [];
  scene.clear();
  document.body.classList.remove('manual');
  advance(Math.round(f.from / DT));
  o ??= ac.report();
  render();
}

function advance(n) {
  for (let i = 0; i < n && !over; i++) {
    if (steps % LOOK === 0) {
      o = ac.report();
      if (manual) {
        ac.pilot.long = stick.long * (stick.long < 0 ? FORWARD : PULL);
        ac.pilot.lat = stick.lat * SIDE;
        ac.pilot.pedal = stick.pedal * PEDAL_MAX;
      } else pilot.look(ac, o);
      judge();
      if (steps % (LOOK * 5) === 0) log.push(o);
      if (steps % (LOOK * 2) === 0) scene.mark(o, place.slice());
    }
    ac.step(DT);
    steps++;
    place[0] += o.vNed[0] * DT; place[1] -= o.vNed[2] * DT; place[2] += o.vNed[1] * DT;
    if (o.h <= 0 || (!manual && o.t >= flight().seconds)) over = true;
  }
}

// Which words describe the aircraft now
function judge() {
  if (o.alpha > 45) { highSince ??= o.t; if (o.t - highSince > 8) { locked = true; freed = null; } }
  else highSince = null;
  if (locked && o.alpha < 20) { locked = false; freed = o.t; }
}
function verdict() {
  if (o.h <= 0) return ['Sea level reached.', 'Restart the flight to try again.'];
  if (locked) return ['Deep stall.', ac.override ? 'The stick now moves the tail directly. Pull as the nose rises and push as it falls, to build up the swing.'
    : o.brake > 30 ? 'Flaps and speed brake are pushing the nose down.' : 'The tail is already at its nose-down limit, and the nose stays up.'];
  if (o.alpha > 29) return ['Out of control.', 'The angle of attack is past the 25° limit. The roll stick no longer works.'];
  if (o.alpha < -10) return ['Nose pushed too far down.', 'Ease the stick back toward the centre.'];
  if (freed !== null) return ['Recovered.', 'The angle of attack is back in the normal range and speed is building.'];
  if (o.alpha > 23) return ['At the angle limit.', 'The control system is holding the nose near 25°.'];
  return ['Flying normally.', 'The air is still attached enough for the controls to work.'];
}

function render() {
  const [head, more] = verdict();
  if (shown !== head + more) { shown = head + more; $('verdict').replaceChildren(head, Object.assign(document.createElement('small'), { textContent: more })); }
  READ.forEach(([, f], i) => { cells[i].textContent = f(o); });
  scene.show(o, place);
  const s = ac.pilot;
  $('knob').style.transform = `translate(${clamp(s.lat / SIDE) * 28}px, ${clamp(s.long / (s.long > 0 ? PULL : FORWARD)) * 28}px)`;
  if (!manual || document.activeElement !== $('throttle')) $('throttle').value = Math.round(s.throttle * 100);
  $('throttle_o').value = `${$('throttle').value}%`;
  $('brake').checked = s.brake > 0;
  $('override').checked = ac.override;
  $('play').textContent = over ? 'Replay' : running ? 'Pause' : 'Play';
  moment();
  history();
}
const clamp = v => Math.max(-1, Math.min(1, v));

function moment() {
  const X = a => 42 + 288 * (a + 10) / 100, Y = c => 100 - 88 * c / 0.3;
  const cm = (a, dh) => coefficients(a, 0, dh, 0, 0, o.lef, o.brake, 0, 0, 0, 100, ac.xcg)[4];
  const curve = (dh, colour) => {
    const pts = [];
    for (let a = -10; a <= 90; a += 2.5) pts.push(`${X(a).toFixed(1)} ${Y(cm(a, dh)).toFixed(1)}`);
    return `<path d="M${pts.join('L')}" fill="none" stroke="${colour}" stroke-width="2.2"/>`;
  };
  const out = ['<defs><clipPath id="box"><path d="M42 12H330V188H42z"/></clipPath></defs>'];
  for (const c of [-0.3, -0.15, 0, 0.15, 0.3]) out.push(`<path d="M42 ${Y(c)}H330" stroke="${c ? '#34414a' : '#a5b3bb'}"/><text x="36" y="${Y(c) + 4}" text-anchor="end">${num(c, 2)}</text>`);
  for (const a of [0, 30, 60, 90]) out.push(`<text x="${X(a)}" y="204" text-anchor="${a === 90 ? 'end' : 'middle'}">${a}°</text>`);
  const a = Math.max(-10, Math.min(90, o.alpha));
  out.push(`<g clip-path="url(#box)">${curve(-25, '#f2a541')}${curve(25, '#35c8e8')}<path d="M${X(a)} 12V188" stroke="#a5b3bb" stroke-dasharray="3 4"/></g>`);
  out.push(`<circle cx="${X(a)}" cy="${Math.max(12, Math.min(188, Y(cm(o.alpha, o.dh))))}" r="5.5" fill="#fff" stroke="#11171b" stroke-width="2"/>`);
  out.push('<text x="326" y="26" text-anchor="end" style="fill:#f2a541">stick fully back</text><text x="140" y="180" style="fill:#35c8e8">stick fully forward</text>');
  $('moment').innerHTML = out.join('');
}

const PANELS = [
  { title: 'Angle of attack, °', lines: [['alpha', '#e6ecef', '']], lo: 0, hi: 90 },
  { title: 'Nose', lines: [['theta', '#f2a541', 'nose'], ['phi', '#35c8e8', 'bank']], label: 'Nose and bank angle, °', lo: -90, hi: 90 },
  { title: 'Rates', lines: [['p', '#35c8e8', 'roll'], ['r', '#f2a541', 'yaw']], label: 'Roll and yaw rate, °/s', lo: -60, hi: 60 },
  { title: 'Tail', lines: [['dh', '#e6ecef', '']], label: 'Tail angle, ° (+ pushes the nose down)', lo: -30, hi: 30 },
  { title: 'Height', lines: [['h', '#e6ecef', '']], label: 'Height, km', lo: 0, hi: 12000, unit: 1000 },
];
function history() {
  const c = $('history'), W = c.clientWidth, H = c.clientHeight, k = Math.min(devicePixelRatio, 2), g = c.getContext('2d');
  if (c.width !== Math.round(W * k) || c.height !== Math.round(H * k)) { c.width = Math.round(W * k); c.height = Math.round(H * k); }
  g.setTransform(k, 0, 0, k, 0, 0);
  g.clearRect(0, 0, W, H);
  g.font = '12px "Segoe UI", system-ui, sans-serif';
  const s = settings(), end = Math.max(flight().seconds, o.t), X = t => 40 + (W - 50) * t / end, each = (H - 18) / PANELS.length;
  const trace = !manual && traces[NASA[`${$('flight').value} ${s.system} ${s.xcg} ${s.asym}`]];
  PANELS.forEach((p, i) => {
    const top = i * each + 26, bottom = (i + 1) * each - 6;
    let { lo, hi } = p;
    for (const [key] of p.lines) for (const q of log) { if (q[key] > hi) hi = q[key]; if (q[key] < lo) lo = q[key]; }
    const Y = v => bottom - (bottom - top) * (v - lo) / (hi - lo);
    g.fillStyle = '#e6ecef'; g.textAlign = 'left';
    g.fillText(p.label ?? p.title, 0, top - 11);
    g.fillStyle = '#a5b3bb'; g.textAlign = 'right';
    for (const v of new Set([p.lo, (p.lo + p.hi) / 2, p.hi])) {
      g.fillText(num(v / (p.unit ?? 1)), 34, Y(v) + 4);
      g.fillStyle = '#34414a'; g.fillRect(40, Y(v), W - 50, 1); g.fillStyle = '#a5b3bb';
    }
    const draw = (pts, colour, width) => { g.strokeStyle = colour; g.lineWidth = width; g.beginPath(); pts.forEach(([t, v], j) => (j ? g.lineTo(X(t), Y(v)) : g.moveTo(X(t), Y(v)))); g.stroke(); };
    if (i === 0 && trace) {
      draw(trace.alpha.map((v, j) => [j * trace.step, v]).filter(q => q[0] <= end), '#14d6a4', 3);
      g.fillStyle = '#14d6a4'; g.fillText('NASA, 1979', W - 10, top - 11);
    }
    let at = W - 10;
    for (const [key, colour, name] of p.lines) {
      const pts = []; let last = null;
      for (const q of log) { if (key === 'phi' && last !== null && Math.abs(q.phi - last) > 180) { draw(pts, colour, 1.6); pts.length = 0; } pts.push([q.t, q[key]]); last = q[key]; }
      if (pts.length) draw(pts, colour, 1.6);
      if (name) { g.fillStyle = colour; g.fillText(name, at, top - 11); at -= g.measureText(name).width + 10; }
    }
  });
  g.fillStyle = '#a5b3bb'; g.textAlign = 'right';
  g.fillText(`${Math.round(end)} s`, W - 10, H - 3);
}

// ---- taking over ----
function takeOver() {
  if (manual) return;
  manual = true;
  document.body.classList.add('manual');
  if (over && o.h > 0) over = false;
  running = true;
}
function fromKeys() {
  const on = (...k) => k.some(c => keys.has(c));
  stick.long = on('KeyS', 'ArrowDown') - on('KeyW', 'ArrowUp');
  stick.lat = on('KeyD', 'ArrowRight') - on('KeyA', 'ArrowLeft');
  stick.pedal = on('KeyE') - on('KeyQ');
}
addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey || e.target.tagName === 'SELECT') return;
  if (!/^Key[WASDQE]$/.test(e.code) && !(e.code.startsWith('Arrow') && e.target === $('pad'))) return;
  e.preventDefault();
  keys.add(e.code);
  if (ac) { takeOver(); fromKeys(); }
});
addEventListener('keyup', e => { if (keys.delete(e.code)) fromKeys(); });
addEventListener('blur', () => { keys.clear(); if (stick) fromKeys(); });
const pad = $('pad');
const drag = e => {
  const b = pad.getBoundingClientRect();
  stick.lat = clamp((e.clientX - b.left - b.width / 2) / 28);
  stick.long = clamp((e.clientY - b.top - b.height / 2) / 28);
};
pad.onpointerdown = e => { if (!ac) return; pad.setPointerCapture(e.pointerId); dragging = true; takeOver(); drag(e); };
pad.onpointermove = e => { if (dragging) drag(e); };
pad.onpointerup = pad.onpointercancel = () => { dragging = false; stick.lat = stick.long = 0; };

$('throttle').oninput = () => { takeOver(); ac.pilot.throttle = $('throttle').value / 100; };
$('brake').onchange = () => { takeOver(); ac.pilot.brake = $('brake').checked ? 60 : 0; };
$('override').onchange = () => { takeOver(); ac.override = $('override').checked; };

// ---- playback ----
function restart() { o = undefined; reset(); running = true; render(); }
$('play').onclick = () => { if (over) return restart(); running = !running; render(); };
$('restart').onclick = restart;
$('home').onclick = () => scene.home();
for (const e of [$('flight'), $('system'), $('asym'), ...document.querySelectorAll('[name=xcg]')]) e.onchange = restart;

let before = 0, owed = 0;
function frame(now) {
  const dt = Math.min(0.1, (now - before) / 1000);
  before = now;
  if (running && !over) {
    owed += dt * checked('speed') / DT;
    const n = Math.floor(owed);
    owed -= n;
    advance(n);
    render();
  }
  requestAnimationFrame(frame);
}

$('flight').innerHTML = Object.entries(FLIGHTS).map(([k, f]) => `<option value="${k}">${f.name}</option>`).join('');
try {
  const [tables, t] = await Promise.all(['data/tp1538.json', 'data/tp1538_traces.json'].map(async u => {
    const r = await fetch(u);
    if (!r.ok) throw new Error(u);
    return r.json();
  }));
  traces = t;
  load(tables);
  reset();
  running = !matchMedia('(prefers-reduced-motion: reduce)').matches;
  render();
  requestAnimationFrame(t0 => { before = t0; frame(t0); });
} catch (e) {
  $('verdict').textContent = 'The flight data failed to load. Reload the page.';
  throw e;
}
