// Every flight with every setting, and random stick movements by hand, must stay finite.   node tests/js/check_extremes.mjs
import { readFileSync } from "node:fs";
import * as M from "../../web/js/model.js";
M.load(JSON.parse(readFileSync(new URL("../../web/data/tp1538.json", import.meta.url))));
let seed = 1, runs = 0, bad = 0, grounded = 0, top = 0;
const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
const fine = o => Object.values(o).flat().every(Number.isFinite) && o.V < 700 && Math.abs(o.p) < 1000 && Math.abs(o.r) < 1000;
for (const name of ["stall", "roll", "deep", "brake", "rock"]) for (const system of "ABC") for (const xcg of [0.35, 0.375]) for (const asym of [false, true]) for (const hand of [false, true, true]) {
  const options = { system, xcg, asym }, ac = M.start(name, options), pilot = new M.Pilot(name, options);
  let o;
  for (let i = 0; i < 9000; i++) {
    if (i % M.LOOK === 0) {
      o = ac.report();
      if (!fine(o)) { bad++; console.log("FAIL", name, options, hand, o); break; }
      if (o.h <= 0) { grounded++; break; }
      top = Math.max(top, Math.abs(o.alpha));
      if (!hand || o.t < 1) pilot.look(ac, o);
      else if (i % 100 === 0) {
        const pick = (...v) => v[Math.floor(random() * v.length)];
        Object.assign(ac.pilot, { long: pick(-80, 0, 180), lat: pick(-75, 0, 75), pedal: pick(-489, 0, 0, 489), throttle: random(), brake: pick(0, 0, 60) });
        ac.override = pick(true, false);
      }
    }
    ac.step(M.DT);
  }
  runs++;
}
console.log(`${runs} flights, ${bad} failed, ${grounded} reached sea level, largest angle of attack ${top.toFixed(0)} deg`);
process.exit(bad ? 1 : 0);
