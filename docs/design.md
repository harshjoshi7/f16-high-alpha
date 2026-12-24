# F-16 High Angle of Attack: design

Status: approved and built, December 2026. Results are in `results/VALIDATION.md`; the README lists the targets that were missed.

## Purpose

The F-16 is unstable by design and relies on its computer to keep the nose from pitching up too far. If the limit is beaten, the
aircraft can settle at about 60° angle of attack, falling flat, with the stick no longer able to push the nose down. This is the **deep stall**.
NASA found it in a simulator study and published the wind-tunnel tables, engine data, control laws and results. This project
rebuilds that simulation from the report and lets the user enter the deep stall, see why the aircraft is stuck, and rock it free.

## How it differs from `aircraft-6dof-sim`

| | Navion simulator | This project |
|---|---|---|
| Aerodynamics | Straight-line derivatives, valid for small angles | Wind-tunnel tables, -20° to 90° angle of attack, ±30° sideslip |
| Subject | Normal flight, autopilot, landing | Departure, deep stall and recovery |
| Control | Classical autopilot on a stable aircraft | Fly-by-wire on an unstable one, with angle-of-attack limiter |
| Earth | Flat, not rotating | Rotating ellipsoid, so that NASA's check cases apply |

## What the user sees

A browser page laid out like flight recorder paper: height, angle of attack and stick against time, with the time out of control in red. Beside it, the aircraft in 3D, its path trailing behind it, and flight-condition arrows (velocity, nose direction).

- **Scenarios:** 1g stall, fast 360° roll, deep-stall entry from a steep climb, and recovery.
- **Take over:** move the stick in the deep stall by keyboard, mouse or touch and try to rock the aircraft out.
- **Switches:** angle-of-attack limiter, roll-rate limiting, centre of gravity, wind-tunnel asymmetry, speed brake and flaps.
- **Why it is stuck:** live chart of pitching moment against angle of attack for full nose-up and full nose-down tail, with the
  aircraft's present point moving on it.
- **Time histories:** angle of attack, sideslip, rates, controls, height, with NASA's plotted curve behind them where one exists.

No scenery, runways or landing: those belong to the other simulator.

## Method

- **Aerodynamics:** the full set of tables in NASA TP-1538, copied by hand from the scan, with linear interpolation.
- **Motion:** rigid-body equations with quaternion attitude, including engine gyroscopic effect. One set of equations everywhere.
- **Engine:** the report's thrust table and throttle lag.
- **Controls:** pitch, roll and yaw laws of the report's basic system (A), actuator limits, plus the roll-rate limiting of its later system
  and the "pitch rocker" that gives the pilot direct tail control.
- **Structure:** Python reference, JavaScript port, three.js page, as in the first two projects.

## Validation targets, set now

| Check | Reference | Target |
|---|---|---|
| Table copying | Smoothness of every table, left-right symmetry where the report states it, curves in the report's figures | Every flagged value re-read from the scan |
| Equations of motion | NASA check cases 1 to 3 and 6 to 10 (dropped sphere, tumbling brick, wind, cannonball) | Inside the spread of NASA's own simulators, or within 0.1% where they agree more closely |
| Deep-stall angle, centre of gravity at 0.35 chord | TP-1538: about 60° | Within 3° |
| Same, centre of gravity at 0.375 chord | TP-1538: 60°, nose 13° below horizon | Within 3° and 5° |
| Effect of asymmetry | TP-1538: about 4° higher angle, yaw rate about 20°/s to the left | Within 3° and 8°/s |
| Nose-down help from flaps, speed brake and both | TP-1538: -0.018, -0.025, about -0.05 | Within 0.005 (0.01 for both) |
| Recovery with flaps and speed brake, no asymmetry | TP-1538: within 4 s | 2 to 6 s |
| Pitch rocking | TP-1538: recovery within one cycle when timed well | Recovers within one cycle |
| Angle-of-attack limiter | TP-1538: limit 25° | Holds 25° ± 2° in a 1g stall |
| Whole model against JSBSim | The same tables loaded into JSBSim | Angles within 0.5° over 10 s, starting in normal flight and in the deep stall |
| JavaScript against Python | Same inputs | 1e-9 over 10 s |

Misses will be reported, as they were for the hydrogen aircraft.

## Limits and risks

- **Low speed only.** The tables have no Mach effect. NASA calls its results valid below about Mach 0.6.
- **Pre-production aircraft and early control laws**, clean, without weapons. Not a model of an F-16 in service.
- **NASA's F-16 check cases (11 to 16) are not used.** They define a different, simplified F-16, so matching them would say
  nothing about high-angle behaviour. The cases above test the equations of motion only.
- **Time histories depend on pilot inputs** that can only be read off plots, so full curves are compared by eye. Only the
  numbers above are scored.
- **Copying the tables is the largest job and the main risk:** about 50 scanned pages, some printed upside down. Values cannot be checked by
  adding up, as in the hydrogen project, so subtle misreads could remain. If a control-law detail is unreadable, the README will say what was assumed.

## Sources

- L. T. Nguyen and others, *Simulator Study of Stall/Post-Stall Characteristics of a Fighter Airplane With Relaxed Longitudinal
  Static Stability*, NASA TP-1538, 1979. Public NASA report; tables credited in the README and the page.
- *Check-Cases for Verification of 6-Degree-of-Freedom Flight Vehicle Simulations*, NASA/TM-2015-218675, with data sets from the
  NASA Engineering and Safety Center.

JSBSim (LGPL) is run only as a named outside check and is a development-only dependency. None of its code or aircraft data is used.

## Delivery

Own folder, isolated Python environment, automated tests, `results/validation.md`, plain README, and public repository
`harshjoshi7/f16-high-alpha`, pushed once the checks have run. Licence and GitHub Pages are asked about at the end.
