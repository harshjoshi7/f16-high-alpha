// Checks web/js/model.js against the Python answers in reference.json.   node tests/js/check_port.mjs
import { readFileSync } from "node:fs";
import * as M from "../../web/js/model.js";
const here = new URL(".", import.meta.url), read = p => JSON.parse(readFileSync(new URL(p, here)));
const R = read("reference.json");
M.load(read("../../web/data/tp1538.json"));
let failed = 0;
const check = (name, worst, limit) => { const ok = worst <= limit; failed += !ok; console.log(ok ? "ok  " : "FAIL", name, worst.toExponential(1), "limit", limit); };
const diff = (a, b) => Math.max(...a.map((x, i) => Math.abs(x - b[i]) / Math.max(1, Math.abs(b[i]))));

check("coefficients", Math.max(...R.coefficients.map(([a, c]) => diff(M.coefficients(...a), c))), 1e-9);
check("thrust", Math.max(...R.thrust.map(([a, c]) => diff([M.thrust(...a)], [c]))), 1e-9);
check("atmosphere", Math.max(...R.atmosphere.map(([h, c]) => diff(M.atmosphere(h), c))), 1e-9);
for (const [name, y] of R.trim) check("trim " + name, diff(M.start(name).y, y), 1e-9);
for (const f of R.flights) {
  const ac = M.start(f.name, { system: f.options.system, asym: f.options.asym, xcg: f.options.xcg });
  const pilot = new M.Pilot(f.name, f.options), n = Math.round(f.seconds / M.DT);
  let ten = 0, all = 0, k = 0;
  for (let i = 0; i <= n; i++) {
    if (i % M.LOOK === 0) {
      const o = ac.report();
      pilot.look(ac, o);
      if (i % (25 * M.LOOK) === 0) {
        const e = diff(f.keys.map(q => o[q]), f.rows[k++]);
        if (i * M.DT <= 10) ten = Math.max(ten, e);
        all = Math.max(all, e);
      }
    }
    ac.step(M.DT);
  }
  const label = `${f.name} ${JSON.stringify(f.options)}`;
  check(label + " first 10 s", ten, 1e-9);
  check(label + ` all ${f.seconds} s`, all, 1e-4);              // tiny rounding differences grow in unstable flight
  check(label + " recovery time", Math.abs((f.recovered ?? 0) - (pilot.recovered ?? 0)), 1e-9);
}
process.exit(failed ? 1 : 0);
