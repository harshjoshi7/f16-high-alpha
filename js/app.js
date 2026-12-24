import { load, start, Pilot, coefficients, DT, LOOK, FORWARD, SIDE, PEDAL_MAX } from './model.js';
import { FlightScene } from './scene.js';
import { Strip } from './strip.js';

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
  ['Roll rate', o => num(o.p) + '°/s'],
  ['Mach', o => num(o.mach, 2)], ['Height', o => Math.max(0, Math.round(o.h / 10) * 10).toLocaleString('en') + ' m'], ['Load factor', o => num(o.an, 1) + ' g']];

const scene = new FlightScene($('canvas')), strip = new Strip($('strip'));
$('no3d').hidden = !!scene.renderer;
$('flights').innerHTML = Object.entries(FLIGHTS).map(([k, f], i) => `<label><input type="radio" name="flight" value="${k}"${i ? '' : ' checked'}><span>${f.name}</span></label>`).join('');
$('readouts').innerHTML = READ.map(([n]) => `<div><dt>${n}</dt><dd></dd></div>`).join('');
const cells = [...$('readouts').querySelectorAll('dd')];

// A flight is worked out in full first and kept on the tape, one sample every LOOK steps, so any moment can be looked at.
// Taking the stick flies it again up to the moment shown and goes on from there.
let traces, tape = [], at = 0, end = 90, flying = null, manual = false, running = false, stick = { long: 0, lat: 0, pedal: 0 }, dragging = false, stale = false;
const keys = new Set();

const clamp = v => Math.max(-1, Math.min(1, v));
const checked = name => document.querySelector(`[name=${name}]:checked`).value;
const settings = () => ({ system: $('system').value, asym: $('asym').checked, xcg: +checked('xcg') });
const flight = () => FLIGHTS[checked('flight')];
const SAMPLE = LOOK * DT;

class Flight {
  constructor() {
    const f = flight(), s = settings(), name = checked('flight');
    this.ac = start(name, s);
    this.pilot = new Pilot(name, { ...s, act: f.act });
    this.place = [0, 0, 0]; this.highSince = this.freed = null; this.locked = false; this.over = false;
  }
  // One sample: read the aircraft, let the pilot (or the person) move the controls, then fly LOOK steps
  sample(byHand) {
    const { ac } = this, o = ac.report(), p = ac.pilot;
    if (byHand) {
      p.long = stick.long * (stick.long < 0 ? FORWARD : PULL);
      p.lat = stick.lat * SIDE;
      p.pedal = stick.pedal * PEDAL_MAX;
    } else this.pilot.look(ac, o);
    if (o.alpha > 45) { this.highSince ??= o.t; if (o.t - this.highSince > 8) { this.locked = true; this.freed = null; } }
    else this.highSince = null;
    if (this.locked && o.alpha < 20) { this.locked = false; this.freed = o.t; }
    const s = { o, place: this.place.slice(), long: p.long, lat: p.lat, throttle: p.throttle, out: p.brake > 0, override: ac.override, locked: this.locked, freed: this.freed };
    for (let i = 0; i < LOOK; i++) {
      ac.step(DT);
      this.place[0] += o.vNed[0] * DT; this.place[1] -= o.vNed[2] * DT; this.place[2] += o.vNed[1] * DT;
    }
    if (o.h <= 0) this.over = true;
    return s;
  }
}

function reset() {
  const f = flight(), made = new Flight(), n = Math.round(f.seconds / SAMPLE);
  tape = []; flying = null; manual = false; stick = { long: 0, lat: 0, pedal: 0 };
  document.body.classList.remove('manual');
  for (let i = 0; i <= n && !made.over; i++) tape.push(made.sample(false));
  at = Math.round(f.from / SAMPLE);
  end = f.seconds;
  $('about').textContent = f.about;
  paint(); render();
}

function paint() {
  stale = false;
  const s = settings(), from = 0;
  const nasa = manual ? undefined : traces[NASA[`${checked('flight')} ${s.system} ${s.xcg} ${s.asym}`]];
  strip.draw(tape, from, end, { nasa, all: $('all').checked });
}

function verdict({ o, locked, freed, override }) {
  if (o.h <= 0) return ['Sea level reached', 'Restart the flight to try again.'];
  if (locked) return override ? ['Rocking the nose to break free', 'The stick now moves the tail directly. Pull as the nose rises, push as it falls.']
    : o.brake > 30 ? ['Flaps and speed brake push the nose down', ''] : tape[at].long < -70 ? ['Stick fully forward, and the nose stays up', ''] : ['Deep stall: the nose stays up', ''];
  if (o.alpha > 29) return ['Out of control, past the 25° limit', 'The roll stick no longer works.'];
  if (o.alpha < -10) return ['Nose pushed too far down', 'Ease the stick back toward the centre.'];
  if (freed !== null) return ['Recovered, and gaining speed', ''];
  if (o.alpha > 23) return ['At the limit: the computer holds the nose', ''];
  return ['Flying normally', ''];
}

let shown = '';
function render() {
  const s = tape[at], { o } = s, [head, more] = verdict(s), climb = -o.vNed[2];
  if (shown !== head) { shown = head; $('verdict').textContent = head; }
  $('now').textContent = `${num(o.t)} ${num(o.t) === "1" ? "second" : "seconds"} in: angle of attack ${num(o.alpha)}°, ${Math.abs(climb) < 3 ? 'level' : `${climb < 0 ? 'losing' : 'gaining'} ${num(Math.abs(climb))} m of height every second`}. ${more}`;
  READ.forEach(([, f], i) => { cells[i].textContent = f(o); });
  const m = $('marker');
  m.style.transform = `translateX(${strip.x(o.t)}px)`;
  m.setAttribute('aria-valuemax', num(tape.at(-1).o.t)); m.setAttribute('aria-valuenow', num(o.t)); m.setAttribute('aria-valuetext', `${num(o.t)} seconds, ${head}`);
  scene.path(tape.filter((_, i) => i <= at && i > at - 320 && i % 2 === 0));
  scene.show(o, s.place);
  $('knob').style.transform = `translate(${clamp(s.lat / SIDE) * 28}px, ${clamp(s.long / (s.long > 0 ? PULL : FORWARD)) * 28}px)`;
  if (!manual || document.activeElement !== $('throttle')) $('throttle').value = Math.round(s.throttle * 100);
  $('throttle_o').value = `${$('throttle').value}%`;
  $('brake').checked = s.out;
  $('override').checked = s.override;
  $('play').textContent = running ? 'Pause' : !manual && at >= tape.length - 1 ? 'Replay' : 'Play';
  moment(s);
}

// Pitching moment for a stick held fully back and fully forward, with the aircraft's own point on it
function moment({ o }) {
  const svg = $('moment'), W = svg.clientWidth || 340, H = svg.clientHeight || 250, R = W - 6, B = H - 26;
  const X = a => 48 + (R - 48) * (a + 10) / 100, Y = c => 8 + (B - 8) * (0.33 - c) / 0.66;
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  const cm = (a, dh) => coefficients(a, 0, dh, 0, 0, o.lef, o.brake, 0, 0, 0, 100, settings().xcg)[4];
  const curve = (dh, colour) => {
    const pts = [];
    for (let a = -10; a <= 90; a += 2.5) pts.push(`${X(a).toFixed(1)} ${Y(cm(a, dh)).toFixed(1)}`);
    return `<path d="M${pts.join('L')}" fill="none" stroke="${colour}" stroke-width="2.6"/>`;
  };
  const out = [`<defs><clipPath id="box"><path d="M48 8H${R}V${B}H48z"/></clipPath></defs>`];
  for (const c of [-0.3, -0.15, 0, 0.15, 0.3]) out.push(`<path d="M48 ${Y(c)}H${R}" stroke="${c ? '#d3e6eb' : '#16202a'}"/><text x="42" y="${Y(c) + 5}" text-anchor="end">${num(c, 2)}</text>`);
  for (const a of [0, 30, 60, 90]) out.push(`<text x="${X(a)}" y="${H - 6}" text-anchor="${a === 90 ? 'end' : 'middle'}">${a}°</text>`);
  const a = Math.max(-10, Math.min(90, o.alpha));
  out.push(`<g clip-path="url(#box)">${curve(-25, '#4d5f6b')}${curve(25, '#1c4bb0')}<path d="M${X(a)} 8V${B}" stroke="#c81e27" stroke-width="1.5"/></g>`);
  out.push(`<circle cx="${X(a)}" cy="${Math.max(8, Math.min(B, Y(cm(o.alpha, o.dh))))}" r="7" fill="#c81e27" stroke="#f6fafb" stroke-width="2"/>`);
  out.push(`<text x="${R - 4}" y="${Y(0.27)}" text-anchor="end" style="fill:#16202a;font-weight:600">stick fully back</text><text x="${X(4)}" y="${Y(-0.27)}" style="fill:#1c4bb0;font-weight:600">stick fully forward</text>`);
  svg.innerHTML = out.join('');
}

// ---- taking over ----
function takeOver() {
  if (manual) { at = tape.length - 1; running = !flying.over; return; }
  if (tape[at].o.h <= 0) return;
  flying = new Flight();
  for (let i = 0; i < at; i++) flying.sample(false);
  tape.length = at + 1;
  tape[at] = flying.sample(false);
  manual = true; running = true;
  document.body.classList.add('manual');
  stale = true;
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
  if (keys.has(e.code) || !tape.length) return;
  keys.add(e.code);
  takeOver(); fromKeys();
});
addEventListener('keyup', e => { if (keys.delete(e.code)) fromKeys(); });
addEventListener('blur', () => { keys.clear(); fromKeys(); });
const pad = $('pad');
const drag = e => {
  const b = pad.getBoundingClientRect();
  stick.lat = clamp((e.clientX - b.left - b.width / 2) / 28);
  stick.long = clamp((e.clientY - b.top - b.height / 2) / 28);
};
pad.onpointerdown = e => { if (!tape.length) return; pad.setPointerCapture(e.pointerId); dragging = true; takeOver(); drag(e); };
pad.onpointermove = e => { if (dragging) drag(e); };
pad.onpointerup = pad.onpointercancel = () => { dragging = false; stick.lat = stick.long = 0; };

$('throttle').oninput = () => { takeOver(); if (flying) flying.ac.pilot.throttle = $('throttle').value / 100; };
$('brake').onchange = () => { const v = $('brake').checked; takeOver(); if (flying) flying.ac.pilot.brake = v ? 60 : 0; };
$('override').onchange = () => { const v = $('override').checked; takeOver(); if (flying) flying.ac.override = v; };

// ---- the marker ----
function seek(t) { running = false; at = Math.max(0, Math.min(tape.length - 1, Math.round(t / SAMPLE))); render(); }
let pulling = false;
for (const el of [$('strip'), $('marker')]) {
  const go = e => seek(strip.time(e.clientX - $('strip').getBoundingClientRect().left));
  el.onpointerdown = e => { if (!tape.length) return; el.setPointerCapture(e.pointerId); pulling = true; go(e); };
  el.onpointermove = e => { if (pulling) go(e); };
  el.onpointerup = el.onpointercancel = () => { pulling = false; };
}
$('marker').onkeydown = e => {
  const by = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, PageDown: -10, PageUp: 10, Home: -1e4, End: 1e4 }[e.key];
  if (by) { e.preventDefault(); seek(tape[at].o.t + by); }
};

// ---- playback ----
function restart() { reset(); running = true; render(); }
$('play').onclick = () => { if (!running && !manual && at >= tape.length - 1) return restart(); if (manual && flying.over && at >= tape.length - 1) return restart(); running = !running; render(); };
$('restart').onclick = restart;
$('home').onclick = () => scene.home();
$('all').onchange = () => { document.body.classList.toggle('all', $('all').checked); };
for (const e of [$('system'), $('asym'), ...document.querySelectorAll('[name=xcg], [name=flight]')]) e.onchange = restart;
new ResizeObserver(() => requestAnimationFrame(() => { if (tape.length) { paint(); render(); } })).observe($('paper'));

let before = 0, owed = 0;
function frame(now) {
  const dt = Math.min(0.1, (now - before) / 1000);
  before = now;
  if (running) {
    owed += dt * checked('speed') / SAMPLE;
    let n = Math.floor(owed);
    owed -= n;
    for (; n > 0; n--) {
      if (at < tape.length - 1) at++;
      else if (manual && !flying.over) { tape.push(flying.sample(true)); at++; stale = true; }
      else { running = false; break; }
    }
    const t = tape.at(-1).o.t;
    if (t > end + SAMPLE) { end = t + 10; stale = true; }
    if (stale) paint();
    render();
  }
  requestAnimationFrame(frame);
}

try {
  const [tables, t] = await Promise.all(['data/tp1538.json', 'data/tp1538_traces.json'].map(async u => {
    const r = await fetch(u);
    if (!r.ok) throw new Error(u);
    return r.json();
  }));
  await Promise.allSettled([400, 700].map(w => document.fonts.load(`${w} 16px Barlow`)));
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
