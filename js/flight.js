// One flight, sampled every LOOK steps. The scripted pilot flies unless a stick position is given.
import { start, Pilot, DT, LOOK, FORWARD, SIDE, PEDAL_MAX } from './model.js';

export const PULL = 180;                                      // N, stick fully back
// seconds: length of the scripted flight; act: when the recovery starts; from: where the replay begins
export const FLIGHTS = {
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
export const NASA = { 'roll A 0.35 false': 'fig22', 'deep A 0.35 false': 'fig44', 'deep A 0.35 true': 'fig46', 'rock A 0.35 true': 'fig50' };
export const SAMPLE = LOOK * DT;

export class Flight {
  constructor(name, s) {
    const f = FLIGHTS[name];
    this.ac = start(name, s);
    this.pilot = new Pilot(name, { ...s, act: f.act });
    this.place = [0, 0, 0]; this.highSince = this.freed = null; this.locked = false; this.over = false;
  }
  // One sample: read the aircraft, let the pilot (or the person) move the controls, then fly LOOK steps
  sample(stick) {
    const { ac } = this, o = ac.report(), p = ac.pilot;
    if (stick) {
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

// The whole scripted flight, worked out at once
export function fly(name, settings) {
  const made = new Flight(name, settings), tape = [];
  for (let i = 0; i <= Math.round(FLIGHTS[name].seconds / SAMPLE) && !made.over; i++) tape.push(made.sample());
  return tape;
}
