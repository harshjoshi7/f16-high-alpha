// The page: scrolling flies the aircraft into the deep stall, then the reader can turn it, replay flights and fly it.
import { load, coefficients, DT, FORWARD, SIDE } from './model.js';
import { FLIGHTS, Flight, NASA, PULL, SAMPLE, fly } from './flight.js';
import { FlightScene } from './scene.js';

const $ = id => document.getElementById(id), calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), mix = (a, b, t) => a + (b - a) * t, ease = t => t * t * (3 - 2 * t);
const num = (v, d = 0) => { const s = v.toFixed(d); return (+s === 0 ? s.replace('-', '') : s.replace('-', '−')); };
const metres = h => Math.max(0, Math.round(h / 10) * 10).toLocaleString('en');
const READ = [['Angle of attack', o => num(o.alpha, 1) + '°'], ['Nose above horizon', o => num(o.theta) + '°'], ['Bank', o => num(o.phi) + '°'], ['Yaw rate', o => num(o.r) + '°/s'],
  ['Roll rate', o => num(o.p) + '°/s'], ['Mach', o => num(o.mach, 2)], ['Height', o => metres(o.h) + ' m'], ['Load factor', o => num(o.an, 1) + ' g']];
const LIVE = [['angle of attack', o => num(o.alpha) + '°'], ['speed', o => `${num(o.V)}<small>m/s</small>`], ['height', o => `${metres(o.h)}<small>m</small>`], ['sinking', o => `${num(Math.max(0, o.vNed[2]))}<small>m/s</small>`]];
const GAUGES = [...LIVE, ['load', o => `${num(o.an, 1)}<small>g</small>`]];
// what the chart can show: value, colour, range, marks
const SHOW = {
  'Angle of attack': { lines: [['alpha', '#ffd23f']], lo: -10, hi: 80, ticks: [0, 25, 60], unit: '°' }, 'Height, m': { lines: [['h', '#fff']], ticks: [] }, 'Stick (up is pull)': { lines: [['long', '#8fd0ff']], lo: -90, hi: 190, ticks: [0] },
  'Nose (yellow) and bank': { lines: [['phi', '#8fd0ff'], ['theta', '#ffd23f']], lo: -100, hi: 100, ticks: [-90, 0, 90], unit: '°' }, 'Roll (yellow) and yaw rate, °/s': { lines: [['r', '#8fd0ff'], ['p', '#ffd23f']], lo: -75, hi: 75, ticks: [-60, 0, 60] }, 'Tail angle': { lines: [['dh', '#ffd23f']], lo: -32, hi: 32, ticks: [-25, 0, 25], unit: '°' },
};
const scene = new FlightScene($('canvas'));
if (!scene.renderer) { $('no3d').hidden = false; document.body.classList.add('no3d'); }
$('flights').innerHTML = ['brake', 'rock', 'deep', 'roll', 'stall'].map((k, i) => `<label><input type="radio" name="flight" value="${k}"${i ? '' : ' checked'}>${FLIGHTS[k].name}</label>`).join('');
$('what').innerHTML = Object.keys(SHOW).map(k => `<option>${k}</option>`).join('');
const cellsOf = (id, list) => { $(id).innerHTML = list.map(([n]) => `<div><dt>${n}</dt><dd></dd></div>`).join(''); const c = [...$(id).querySelectorAll('dd')]; return o => list.forEach(([, f], i) => { const t = f(o); if (c[i].innerHTML !== t) c[i].innerHTML = t; }); };
const showLive = cellsOf('live', LIVE), showRead = cellsOf('readouts', READ), showGauges = cellsOf('gauges', GAUGES);
const checked = name => document.querySelector(`[name=${name}]:checked`).value;
const settings = () => ({ system: $('system').value, asym: $('asym').checked, xcg: +checked('xcg') });

let traces, deep = [], tape = [], at = 0, running = false, played = false, mine = null, last = null;

function verdict({ o, long, locked, freed, override }) {
  if (o.h <= 0) return ['Sea level reached', 'Close this and start again.'];
  if (locked) return override ? ['Rocking the nose to break free', 'The stick now moves the tail directly. Pull as the nose rises, push as it falls.']
    : o.brake > 30 ? ['Flaps and speed brake push the nose down', ''] : long < -70 ? ['Stick fully forward, and the nose stays up', mine ? 'Try the flaps and speed brake, or switch the limiter off and rock the nose.' : ''] : ['Deep stall: the nose stays up', mine ? 'Push the stick forward.' : ''];
  if (o.alpha > 29) return ['Out of control, past the 25° limit', 'The roll stick no longer works.'];
  if (o.alpha < -10) return ['Nose pushed too far down', 'Ease the stick back toward the centre.'];
  if (freed !== null) return ['Recovered, and gaining speed', ''];
  if (o.alpha > 23) return ['At the limit: the computer holds the nose', ''];
  return ['Flying normally', ''];
}

// ---- charts ----
const value = (s, k) => s[k] ?? s.o[k];
function plot(svg, t, what, nasa, seconds) {
  const c = SHOW[what], W = svg.clientWidth || 600, H = svg.clientHeight || 100, small = W < 500;
  let { lo, hi } = c;
  if (lo === undefined) { lo = Infinity; hi = -Infinity; for (const s of t) { const v = value(s, c.lines[0][0]); lo = Math.min(lo, v); hi = Math.max(hi, v); } if (hi - lo < 200) { hi += 100; lo -= 100; } }
  for (const [k] of c.lines) for (const s of t) { const v = value(s, k); lo = Math.min(lo, v); hi = Math.max(hi, v); }
  const X = v => v / seconds * W, Y = v => H - 4 - (H - 8) * (v - lo) / (hi - lo), out = [];
  const ticks = c.ticks.length ? c.ticks : [Math.ceil(lo / 1000) * 1000, Math.floor(hi / 1000) * 1000].filter((v, i, a) => v >= lo && v <= hi && a.indexOf(v) === i);
  for (const v of ticks) out.push(`<path d="M0 ${Y(v)}H${W}" stroke="#ffffff3a"/><text x="${W}" y="${Y(v) - 4}" text-anchor="end">${v.toLocaleString('en').replace('-', '−')}${c.unit ?? ''}</text>`);
  if (nasa && c.lines[0][0] === 'alpha') out.push(`<path d="M${nasa.alpha.map((v, i) => `${X(i * nasa.step).toFixed(1)} ${Y(v).toFixed(1)}`).slice(0, Math.floor(seconds / nasa.step) + 1).join('L')}" fill="none" stroke="#b9bfd6" stroke-width="5" opacity=".6"/>`);
  for (const [k, colour] of c.lines) { let d = '', before = null; t.forEach((s, i) => { if (i % 5 && i < t.length - 1) return; const v = value(s, k); d += `${before === null || k === 'phi' && Math.abs(v - before) > 180 ? 'M' : 'L'}${X(s.o.t).toFixed(1)} ${Y(v).toFixed(1)}`; before = v; }); out.push(`<path d="${d}" fill="none" stroke="${colour}" stroke-width="${small ? 2.2 : 2.8}" stroke-linejoin="round"/>`); }
  out.push(`<g><path d="M0 0V${H}" stroke="#fff" stroke-width="2"/><circle r="6" fill="#fff"/></g>`);
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.innerHTML = out.join('');
  const mark = svg.lastChild, dot = mark.lastChild, first = c.lines.at(-1)[0];
  return s => { mark.setAttribute('transform', `translate(${X(s.o.t).toFixed(1)} 0)`); dot.setAttribute('cy', Y(value(s, first)).toFixed(1)); };
}
let markFall = () => {}, markOut = () => {};
function charts() {
  if (!deep.length) return;
  markFall = plot($('trace'), deep, 'Angle of attack', traces[NASA['deep A 0.35 false']], 90);
  const s = settings(), k = checked('flight');
  markOut = plot($('chart'), tape, $('what').value, traces[NASA[`${k} ${s.system} ${s.xcg} ${s.asym}`]], FLIGHTS[k].seconds);
  momentKey = ''; markOut(tape[at]);
}

// ---- the aircraft on a pivot: one axis, steady wind, the same pitching-moment tables ----
const WIND = 80, QBAR = 0.5 * 0.526 * WIND ** 2, TURN = QBAR * 27.87 * 3.45 / 75674;      // rad/s² for a moment coefficient of 1
const pivot = { a: 10, q: 0, held: false };
const cmAt = (a, dh, q = 0) => coefficients(a, 0, dh, 0, 0, clamp(1.38 * a + 1.1, 0, 25), 0, 0, q, 0, WIND, settings().xcg)[4];
let momentKey = '', pivotAt = 0;
function swing(dt) {
  const dh = +$('tail').value;
  if (pivot.held) { pivot.a += (+$('lift').value - pivot.a) * (1 - Math.exp(-dt * 12)); pivot.q = 0; }
  else for (let n = Math.ceil(dt / 0.01), h = dt / n; n > 0; n--) { pivot.q += (cmAt(pivot.a, dh, pivot.q) * TURN - 0.25 * pivot.q) * h; pivot.a += pivot.q * h * 180 / Math.PI; if (pivot.a > 88 || pivot.a < -9) { pivot.a = clamp(pivot.a, -9, 88); pivot.q = 0; } }
  if (!pivot.held) $('lift').value = pivot.a;
  $('lift_o').value = `${num(pivot.a)}°`; $('tail_o').value = Math.abs(dh) < 1 ? 'centre' : `${num(Math.abs(dh) * 4)}% ${dh > 0 ? 'push' : 'pull'}`;
  const cm = cmAt(pivot.a, dh), slow = Math.abs(pivot.q) < 0.02;
  const text = pivot.held ? 'Let go to see where the air takes it' : Math.abs(cm) < 0.012 && slow ? (pivot.a > 40 && dh > 15 ? 'Stick forward, and it is still stuck' : 'Balanced: the nose stays here') : cm > 0 ? 'The air pushes the nose up' : 'The air pushes the nose down';
  if ($('push').textContent !== text && (performance.now() - pivotAt > 350 || pivot.held)) { $('push').textContent = text; pivotAt = performance.now(); }
  moment(pivot.a, dh);
  const h = pivot.a * Math.PI / 360;
  return { o: { t: 0, alpha: pivot.a, theta: pivot.a, phi: 0, quat: [Math.cos(h), 0, Math.sin(h), 0], vNed: [WIND, 0, 0], V: WIND, h: 8000, mach: 0.26, an: 0, r: 0, p: 0, dh, dd: 0, da: 0, dr: 0, lef: clamp(1.38 * pivot.a + 1.1, 0, 25), brake: 0, power: 20 }, place: [0, 0, 0] };
}
function moment(now, dh) {
  const svg = $('moment'), W = svg.clientWidth || 340, H = svg.clientHeight || 200, R = W - 4, B = H - 24, key = [W, H, dh, settings().xcg].join();
  const X = a => 44 + (R - 44) * (a + 10) / 100, Y = c => 6 + (B - 6) * (0.33 - c) / 0.66;
  if (key !== momentKey) {
    momentKey = key; svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    const curve = (d, colour, w) => { const p = []; for (let a = -10; a <= 90; a += 2.5) p.push(`${X(a).toFixed(1)} ${Y(clamp(cmAt(a, d), -0.33, 0.33)).toFixed(1)}`); return `<path d="M${p.join('L')}" fill="none" stroke="${colour}" stroke-width="${w}"/>`; };
    svg.innerHTML = `<path d="M44 6H${R}V${Y(0)}H44z" fill="#ffffff1c"/><path d="M44 ${Y(0)}H${R}" stroke="#fff"/><text x="0" y="${Y(0.2)}">nose</text><text x="0" y="${Y(0.2) + 17}">up</text><text x="0" y="${Y(-0.16)}">nose</text><text x="0" y="${Y(-0.16) + 17}">down</text>${[0, 30, 60, 90].map(a => `<text x="${X(a)}" y="${H - 5}" text-anchor="${a === 90 ? 'end' : 'middle'}">${a}°</text>`).join('')}${curve(-25, '#ffffff90', 1.6)}${curve(25, '#ffffff90', 1.6)}${curve(dh, '#ffd23f', 3.4)}<text x="${R - 2}" y="${Y(0.25)}" text-anchor="end">fully back</text><text x="${X(2)}" y="${Y(-0.27)}">fully forward</text><circle r="8" fill="#ffd23f" stroke="#0d1738" stroke-width="2"/>`;
  }
  svg.lastChild.setAttribute('cx', X(now)); svg.lastChild.setAttribute('cy', Y(clamp(cmAt(now, dh), -0.33, 0.33)));
}
$('lift').onpointerdown = () => { pivot.held = true; }; $('lift').oninput = () => { pivot.held = true; clearTimeout(pivot.timer); pivot.timer = setTimeout(() => { if (!pivot.down) pivot.held = false; }, 900); };
for (const n of ['pointerup', 'pointercancel', 'change', 'blur']) $('lift').addEventListener(n, () => { if (n !== 'change') pivot.held = false; });

// ---- replaying a flight ----
function choose() {
  const k = checked('flight'), f = FLIGHTS[k];
  tape = fly(k, settings()); at = Math.min(tape.length - 1, Math.round(f.from / SAMPLE)); source = '';
  $('about').textContent = f.about; $('outT').textContent = k === 'brake' || k === 'rock' ? 'Two ways out' : f.name;
  $('seek').max = f.seconds; charts();
}
$('play').onclick = () => { if (!running && at >= tape.length - 1) at = Math.round(FLIGHTS[checked('flight')].from / SAMPLE); running = !running; played = true; };
$('seek').oninput = e => { running = false; played = true; at = clamp(Math.round(e.target.value / SAMPLE), 0, tape.length - 1); };
$('what').onchange = charts;
for (const e of document.querySelectorAll('[name=flight]')) e.onchange = () => { choose(); running = true; };
for (const e of [$('system'), $('asym'), ...document.querySelectorAll('[name=xcg]')]) e.onchange = () => { choose(); running = true; };

// ---- flying it ----
const stick = { long: 0, lat: 0, pedal: 0 }, keys = new Set();
let dragging = false, back = null;
function takeOver(name, until, set = settings()) {
  $('result').hidden = true; $('goOn').hidden = false; $('score').textContent = '';
  const f = new Flight(name, set); let s;
  mine = { f, tape: [] };
  for (let i = 0; i <= until && !f.over; i++) mine.tape.push(s = f.sample());
  s = mine.tape.at(-1); mine.now = s; running = false; source = '';
  $('throttle').value = Math.round(s.throttle * 100); $('brake').checked = s.out; $('override').checked = s.override;
  Object.assign(stick, { long: 0, lat: 0, pedal: 0 }); Object.assign(hand, { az: 0, el: 0 });
  if (!document.body.classList.contains('flying')) back = document.activeElement; document.body.classList.add('flying'); $('pit').hidden = false; $('pad').focus({ preventScroll: true });
}
function leave() { if (!mine) return; mine = null; source = ''; keys.clear(); document.body.classList.remove('flying'); $('pit').hidden = true; sit(false); back?.focus?.({ preventScroll: true }); }
$('level').onclick = () => takeOver('deep', 0);
$('take').onclick = () => { if (tape[at].o.h > 0) takeOver(checked('flight'), at); }; $('close').onclick = leave;
function fromKeys() { const on = (...k) => +k.some(c => keys.has(c)); stick.long = on('KeyS', 'ArrowDown') - on('KeyW', 'ArrowUp'); stick.lat = on('KeyD', 'ArrowRight') - on('KeyA', 'ArrowLeft'); stick.pedal = on('KeyE') - on('KeyQ'); }
addEventListener('keydown', e => {
  if (!mine) return;
  if (e.key === 'Escape') return leave();
  if (e.code === 'KeyV' && scene.renderer && !e.ctrlKey && !e.metaKey && !e.altKey) return sit(!seat);
  if (e.ctrlKey || e.metaKey || e.altKey || !/^(Key[WASDQE]|Arrow\w+)$/.test(e.code) || e.code.startsWith('Arrow') && e.target === $('throttle')) return;
  e.preventDefault(); keys.add(e.code); fromKeys();
});
addEventListener('keyup', e => { if (keys.delete(e.code)) fromKeys(); });
addEventListener('blur', () => { keys.clear(); fromKeys(); });
const pad = $('pad'), pull = e => { const b = pad.getBoundingClientRect(), r = b.width / 3; stick.lat = clamp((e.clientX - b.left - b.width / 2) / r, -1, 1); stick.long = clamp((e.clientY - b.top - b.height / 2) / r, -1, 1); };
pad.onpointerdown = e => { pad.setPointerCapture(e.pointerId); dragging = true; pull(e); }; pad.onpointermove = e => { if (dragging) pull(e); }; pad.onpointerup = pad.onpointercancel = () => { dragging = false; stick.lat = stick.long = 0; };
$('throttle').oninput = () => { mine.f.ac.pilot.throttle = $('throttle').value / 100; };
$('brake').onchange = () => { mine.f.ac.pilot.brake = $('brake').checked ? 60 : 0; };
$('override').onchange = () => { mine.f.ac.override = $('override').checked; };

// ---- the rescue: out of the deep stall and back to level flight, for as little height as possible ----
const kept = v => { try { if (v !== undefined) localStorage.setItem('f16-rescue', v); return +localStorage.getItem('f16-rescue') || 0; } catch { return 0; } };
const lost = h => `${(Math.round(h / 10) * 10).toLocaleString('en')} m`;
function rescue(now) {
  const r = mine.rescue, o = now.o; if (!r) return;
  const height = r.h - o.h, seconds = o.t - r.t;
  if (!r.done) {
    if (now.freed !== null && !r.freed) r.freed = seconds;
    r.level = now.freed !== null && !now.locked && o.alpha < 25 && o.vNed[2] < 5;                  // sinking no more than 5 m/s
    if (r.level || o.h <= 0) {
      r.done = true; const best = kept(), first = r.level && (!best || height < best); if (first) kept(Math.round(height));
      $('resultHead').textContent = r.level ? `Saved, for ${lost(height)} of height` : 'You ran out of height';
      $('resultText').textContent = r.level ? `The stall broke after ${num(r.freed)} seconds and you were level again after ${num(seconds)}. ${first ? 'That is your best rescue.' : `Your best is ${lost(best)}.`}` : 'Two things push the nose down: the flaps and speed brake together, or rocking the nose with the limiter off. After that, wait for speed before you pull.';
      $('result').hidden = false; if (mine.f.over) $('goOn').hidden = true; $('retry').focus({ preventScroll: true });
    }
  }
  say('score', r.done ? '' : `${num(seconds)} s, ${lost(Math.max(0, height))} lost${kept() ? `, best ${lost(kept())}` : ''}`);
}
function stuck() { takeOver('deep', Math.round(56 / SAMPLE)); mine.rescue = { t: mine.now.o.t, h: mine.now.o.h }; }
$('stuck').onclick = $('retry').onclick = stuck;
$('goOn').onclick = () => { $('result').hidden = true; mine.rescue = null; $('pad').focus({ preventScroll: true }); };

// ---- the pilot's seat, with the head-up display ----
let seat = false;
function sit(on) { seat = on; $('seat').textContent = on ? 'Outside view' : 'Cockpit view'; $('pit').classList.toggle('inside', on); Object.assign(hand, { az: 0, el: 0, va: 0 }); if (!on) $('hud').innerHTML = ''; }
$('seat').onclick = () => sit(!seat);
function drawHud(o) {
  const R = Math.min(0.35 * H, 0.44 * W), out = [], dir = (p, h) => new (scene.v.constructor)(Math.cos(p) * Math.cos(h), Math.sin(p), Math.cos(p) * Math.sin(h)), rad = Math.PI / 180;
  const nose = new (scene.v.constructor)(1, 0, 0).applyQuaternion(scene.attitude(o)), head = Math.atan2(nose.z, nose.x), f = v => v.toFixed(1);
  for (let p = -80; p <= 80; p += 10) for (const s of [-1, 1]) {                     // the pitch ladder lies on the real horizon
    const a = scene.toScreen(dir(p * rad, head + s * 2.2 * rad / Math.cos(p * rad))), b = scene.toScreen(dir(p * rad, head + s * (p ? 7 : 14) * rad / Math.cos(p * rad)));
    if (!a.ahead || !b.ahead || Math.hypot(a.x, a.y) > 1.6 * R) continue;
    out.push(`<path d="M${f(a.x)} ${f(a.y)}L${f(b.x)} ${f(b.y)}"${p < 0 ? ' stroke-dasharray="8 6"' : ''}/>`); if (p && s > 0) out.push(`<text x="${f(b.x + 6)}" y="${f(b.y + 5)}">${num(p)}</text>`);
  }
  const n = scene.toScreen(nose), v = scene.toScreen(scene.v.clone().normalize()), far = Math.hypot(v.x, v.y), off = !v.ahead || far > 0.92 * R, k = off ? 0.92 * R / (far || 1) : 1, x = v.x * k, y = v.y * k;
  $('hud').setAttribute('viewBox', `${-W / 2} ${-H / 2} ${W} ${H}`);
  $('hud').innerHTML = `<clipPath id="glass"><circle r="${f(R)}"/></clipPath><g clip-path="url(#glass)">${out.join('')}</g><path d="M${f(n.x - 22)} ${f(n.y)}h12l5 8 5-8 5 8 5-8h12"/><g transform="translate(${f(x)} ${f(y)})"${off ? ' stroke-dasharray="4 3"' : ''}><circle r="9"/><path d="M-9 0h-13M9 0h13M0-9v-9"/></g>`
    + `<g class="big"><text x="${f(-R)}" y="6">${num(o.V)}</text><text x="${f(-R)}" y="26" class="unit">m/s</text><text x="${f(R)}" y="6" text-anchor="end">${metres(o.h)}</text><text x="${f(R)}" y="26" class="unit" text-anchor="end">m</text><text x="${f(-R * 0.86)}" y="${f(R * 0.62)}">${num(o.alpha)}°</text><text x="${f(-R * 0.86)}" y="${f(R * 0.62 + 20)}" class="unit">angle of attack</text><text x="${f(R * 0.86)}" y="${f(R * 0.62)}" text-anchor="end">${num(o.an, 1)}</text><text x="${f(R * 0.86)}" y="${f(R * 0.62 + 20)}" class="unit" text-anchor="end">g</text></g>`;
}

// ---- the scroll: where the camera stands along the page ----
const CAPS = [
  [0, 'Nose up', 'It starts level at Mach 0.70. The pilot pulls, and the climb gets steeper.'], [14, 'The speed drains away', 'Climbing at 70° costs more speed than the engine gives back.'],
  [27.5, 'Too slow to fly', 'The nose should drop now and pick up speed.'], [36, 'The nose stops at level', 'The aircraft is not flying level, though. It is falling, and the air comes from below.'],
  [54, 'Stick fully forward', 'It has been there since 30 seconds in. The tail sits in dead air and cannot bring the nose down.'], [78, 'And it stays there', 'It falls flat, all the way down, unless something else pushes the nose over.'],
];
const VIEWS = [[0, 112, 5, 34, 0.34, 0.08, 0], [9, 128, 2, 36, 0.36, 0.05, 0.3], [20, 150, -8, 38, 0.32, 0.05, 1], [28, 95, 3, 38, 0.34, 0.1, 1], [38, 88, 8, 40, 0.3, 0.12, 1], [58, 62, -16, 38, 0.32, 0.1, 1], [80, 118, 30, 42, 0.3, 0.1, 1], [90, 100, 14, 40, 0.3, 0.1, 1]];
$('caps').innerHTML = CAPS.map(([, h, p]) => `<div class="cap">${h}<p>${p}</p></div>`).join('');
const caps = [...$('caps').children], hand = { az: 0, el: 0, va: 0, on: false };
let W = 1, H = 1, wide = true, spot = {}, views = [];
const T0 = 0.1, T1 = 0.94;                                          // share of the section between which the flight runs
const timeAt = y => 90 * clamp(((y - spot.fall[0]) / (spot.fall[1] - spot.fall[0]) - T0) / (T1 - T0)), yAt = t => mix(...spot.fall, T0 + (T1 - T0) * t / 90);
function measure() {
  W = $('stage').clientWidth; H = $('stage').clientHeight; wide = W > 760; scene.size(W, H);
  for (const s of document.querySelectorAll('main > section')) spot[s.id] = [s.offsetTop, s.offsetTop + s.offsetHeight - innerHeight];
  const V = (y, az, el, dist, ox, oy, marks, air = 1) => ({ y, az, el, dist, ox: wide ? ox : 0, oy: wide ? oy : -0.02, marks, air });
  views = [V(0, 126, 2, 36, 0.48, 0.02, 0, 0.5), V(spot.hero[1], 108, 6, 38, 0.42, 0.05, 0), ...VIEWS.map(([t, ...v]) => V(yAt(t), ...v)),
    V(spot.why[0] + 0.1 * H, 90, 3, 44, 0.48, 0.05, 1), V(spot.why[1], 80, 6, 44, 0.48, 0.05, 1), V(spot.out[0] + 0.1 * H, 70, 8, 42, 0.36, 0.42, 1), V(spot.out[1], 70, 8, 42, 0.36, 0.42, 1), V(spot.fly[0] + 0.1 * H, 152, 7, 28, 0.36, 0, 0), V(spot.fly[1], 164, 9, 28, 0.36, 0, 0)];
  if (!wide) for (const v of views) { if (v.y >= spot.why[0] && v.y <= spot.why[1]) v.oy = 0.58; if (v.y >= spot.out[0] && v.y <= spot.out[1]) v.oy = 0.3; if (v.y < spot.hero[1] || v.y > spot.fly[0]) v.oy = -0.35; }
  charts();
}
function viewAt(y) {
  if (y <= views[0].y) return { ...views[0] };
  for (let i = 1; i < views.length; i++) if (y <= views[i].y) { const a = views[i - 1], b = views[i], t = ease((y - a.y) / Math.max(1, b.y - a.y)), v = {}; for (const k in a) v[k] = mix(a[k], b[k], t); return v; }
  return { ...views.at(-1) };
}
const c = $('canvas');
c.onpointerdown = e => { hand.on = true; hand.x = e.clientX; hand.y = e.clientY; c.setPointerCapture(e.pointerId); };
c.onpointermove = e => { if (!hand.on) return; hand.va = (e.clientX - hand.x) * 0.3; hand.az += hand.va; hand.el = clamp(hand.el + (e.clientY - hand.y) * 0.2, -60, 60); hand.x = e.clientX; hand.y = e.clientY; };
c.onpointerup = c.onpointercancel = () => { hand.on = false; };

// between two samples, or from one flight to another
function blend(a, b, t) {
  const o = {}, s = a.o.quat.reduce((x, v, i) => x + v * b.o.quat[i], 0) < 0 ? -1 : 1;
  for (const k in b.o) { const p = a.o[k], q = b.o[k]; o[k] = k === 'quat' ? q.map((v, i) => mix(p[i] * s, v, t)) : Array.isArray(q) ? q.map((v, i) => mix(p[i], v, t)) : mix(p, q, t); }
  const n = Math.hypot(...o.quat); o.quat = o.quat.map(v => v / n);
  return { ...b, o, place: b.place.map((v, i) => mix(a.place[i], v, t)) };
}
const moment2 = (list, x) => { const i = Math.min(list.length - 1, Math.floor(x)); return i + 1 < list.length ? blend(list[i], list[i + 1], x - i) : list[i]; };

let pos = scrollY, before = performance.now(), source = '', old = null, since = 9, owed = 0;
const say = (id, t) => { if ($(id).textContent !== t) $(id).textContent = t; };
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - before) / 1000); before = now;
  pos = calm ? scrollY : pos + (scrollY - pos) * (1 - Math.exp(-dt * 8)); if (Math.abs(scrollY - pos) < 0.3) pos = scrollY;
  if (!hand.on) { hand.az += hand.va; hand.va *= Math.exp(-dt * 4); if (!mine) hand.el *= Math.exp(-dt * 0.4); }
  let s, from, list = null, index = 0;
  if (mine) {
    from = 'mine'; owed += dt / SAMPLE;
    for (; owed >= 1; owed--) if (!mine.f.over) { mine.tape.push(mine.now = mine.f.sample(stick)); if (mine.tape.length > 900) mine.tape.splice(0, 300); }
    list = mine.tape; index = list.length - 1; s = index && !mine.f.over ? blend(list[index - 1], list[index], owed) : mine.now;
    const [h, m] = verdict(mine.now); say('mine', h); say('tip', m); showGauges(mine.now.o); rescue(mine.now);
    $('knob').style.transform = `translate(${clamp(mine.now.lat / SIDE, -1, 1) * 48}px, ${clamp(mine.now.long / (mine.now.long > 0 ? PULL : FORWARD), -1, 1) * 48}px)`; $('throttle_o').value = `${$('throttle').value}%`;
  } else if (pos > spot.fly[0] - 0.4 * H) { from = 'level'; s = deep[0]; }
  else if (pos > spot.out[0] - 0.4 * H) {
    from = 'out';
    if (!played && !calm && pos > spot.out[0] - 2) { played = true; running = true; }
    if (running) { owed += dt * checked('speed') / SAMPLE; const n = Math.floor(owed); owed -= n; at = Math.min(tape.length - 1, at + n); if (at === tape.length - 1) running = false; }
    s = running ? moment2(tape, at + owed) : tape[at]; list = tape; index = at;
    const { o } = tape[at], [h] = verdict(tape[at]), climb = -o.vNed[2];
    say('verdict', h); say('now', `${num(o.t)} s, angle of attack ${num(o.alpha)}°, ${Math.abs(climb) < 3 ? 'level' : `${climb < 0 ? 'losing' : 'gaining'} ${num(Math.abs(climb))} m of height every second`}`); say('play', running ? 'Pause' : at >= tape.length - 1 ? 'Replay' : 'Play');
    if (document.activeElement !== $('seek') || running) $('seek').value = o.t; markOut(tape[at]);
  } else if (pos > spot.why[0] - 0.4 * H) { from = 'pivot'; s = swing(dt); }
  else { from = 'deep'; const x = timeAt(pos) / SAMPLE; s = moment2(deep, x); list = deep; index = Math.floor(x); showLive(s.o); markFall(s); }
  if (from !== source) { if (source && last) { old = last; since = 0; } source = from; }
  since += dt; if (since < 0.9 && old) { const t = ease(since / 0.9), p = s.place; s = blend({ ...old, place: p }, s, t); }
  last = s;
  caps.forEach((e, i) => { const t = pos < spot.fall[0] ? -9 : timeAt(pos) + (pos > yAt(90) ? (pos - yAt(90)) / H * 30 : 0), a = CAPS[i][0], b = CAPS[i + 1]?.[0] ?? 112; e.style.opacity = i === 0 && t < 0 ? clamp((pos - spot.fall[0] + 0.1 * H) / (0.1 * H)) : clamp(Math.min((t - a) / 1.6 + (i ? 0 : 1), (b - t) / 1.6)); });
  showRead((from === 'pivot' ? deep[0] : from === 'out' ? tape[at] : s).o);
  if (!scene.renderer) return;
  const v = mine && seat ? { pilot: true, az: 0, el: -4, marks: 0, air: 1 } : mine ? { az: wide ? 150 : 150, el: 12, dist: 40, ox: 0, oy: wide ? 0.12 : 0.1, marks: s.o.alpha > 12 ? clamp((s.o.alpha - 12) / 10) : 0, air: 1 } : viewAt(pos);
  v.az += hand.az; v.el = clamp(v.el + hand.el, -75, 75);
  if (!mine && pos > spot.more[0] + 4) return;                                             // the white section covers the picture
  scene.path(list && since > 0.9 ? list.filter((_, i) => i <= index && i > index - 400 && (index - i) % 2 === 0) : []);
  if (v.pilot) v.az = clamp(hand.az, -140, 140);
  scene.show(s.o, s.place, v, calm ? 0 : dt); if (v.pilot) drawHud(s.o);
  const g = $('ang'); g.style.opacity = v.marks > 0.05 && s.o.alpha > 8 ? v.marks : 0;
  if (v.marks > 0.05) { const [x, y] = scene.label(); g.textContent = `${num(s.o.alpha)}°`; g.style.transform = `translate(${clamp(x + 6, 8, W - 70).toFixed(1)}px, ${(y - 18).toFixed(1)}px)`; }
}

try {
  const [tables, t] = await Promise.all(['data/tp1538.json', 'data/tp1538_traces.json'].map(async u => {
    const r = await fetch(u);
    if (!r.ok) throw new Error(u);
    return r.json();
  }));
  traces = t; load(tables);
  deep = fly('deep', { system: 'A', asym: false, xcg: 0.35 });
  $('title').textContent = `Stuck at ${num(deep.at(-1).o.alpha)} degrees`;
  $('intro').textContent = 'In a NASA study from 1979, an early F-16 could end up falling flat with its nose level, and the stick fully forward did nothing. Fly it there yourself.';
  choose(); measure(); addEventListener('resize', measure); document.fonts?.ready.then(measure);
  requestAnimationFrame(frame);
  window.__app = { at: spot, yAt, takeOver, step(n) { for (let i = 0; i < n; i++) mine.tape.push(mine.now = mine.f.sample(stick)); } };
} catch (e) {
  $('intro').textContent = 'The flight data failed to load. Reload the page.';
  throw e;
}
