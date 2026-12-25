# F-16 High Alpha

How an early F-16 could get stuck in a deep stall, and how to get it out. A flight simulation built from NASA's published
wind-tunnel tables, with a 3D page you can fly in the browser.

In a deep stall the aircraft falls almost flat at about 60° angle of attack. Pushing the stick fully forward does not lower the nose,
because the tail has no nose-down moment left to give. NASA studied this in a ground simulator in 1979 (TP-1538). This project rebuilds
that study from the printed report and checks itself against the printed results.

**Live page: https://harshjoshi7.github.io/f16-high-alpha/**

![The page as a flight recorder strip: the F-16 climbs, falls into a deep stall marked in red, and stays there with the stick fully forward. NASA's 1979 angle-of-attack curve runs in grey behind the red one](docs/deep-stall.jpg)

## What you can do on the page

- Scroll to fly the aircraft into the deep stall, and drag to look around it.
- Watch five flights: climb into a deep stall, recover with flaps and speed brake, recover by rocking the nose, a fast 360° roll, and a normal stall.
- Take the stick at any moment of a flight by mouse, touch or keyboard, and try to rock the aircraft out yourself.
- Rescue the aircraft: it starts in the deep stall, and your score is the height you lose until it flies level again.
- Sit in the cockpit, with a head-up display whose pitch lines lie on the real horizon.
- Change the centre of gravity, the small asymmetry measured in the wind tunnel, the roll control law, the angle limiter, and the flaps and speed brake.
- See why it is stuck: pitching moment against angle of attack, with the aircraft's present point.
- Compare angle of attack with NASA's own plotted curve where one exists.

To run it on your computer, start a small web server in this folder and open http://localhost:8000:

```
python -m http.server 8000 --directory web
```

## How well it matches

58 of 61 comparisons are inside the tolerance. The main targets were set before the code was written (`docs/design.md`); some comparisons were added later.
Every line is in [results/VALIDATION.md](results/VALIDATION.md).

| Checked against | Result |
|---|---|
| Equations of motion: eight NASA check cases (falling sphere, tumbling brick, wind, cannonball) | Inside the spread of NASA's own simulators to far better than 0.1% |
| Deep stall, centre of gravity at 35% chord | 58.3° (NASA about 58°) |
| Same, with the wind-tunnel asymmetry | 3.2° higher (NASA about 4°), yawing 25°/s left (NASA about 20) |
| Recovery with flaps and speed brake | 4.5 s, and 6.7 s with asymmetry (NASA 4 s and 8 s) |
| Recovery by rocking the nose, with asymmetry | 6.6 s (NASA 6.7 s) |
| Angle limiter in a slow stall | 25.1° (NASA 25°) |
| Fast rolls, time to 90° and 180° of bank | Within 0.2 s for all three roll control laws |
| Loss of control in a fast roll with law A | Peaks at 40° angle of attack (NASA 42°); laws B and C stay below 26°, as NASA found |
| Same tables and surface movements run through JSBSim 1.3.3 | Angles within 0.02° over 10 s, in normal flight and in the deep stall |
| Browser version against Python | Within 1e-11 over 80 s |

### What does not match

- **Centre of gravity at 37.5% chord, no asymmetry.** The model settles at 64° with the nose 6° above the horizon. NASA's plot shows about 60° and
  13° below. Changing the throttle does not explain it. The cause is not known.
- **Late recovery at 37.5% chord with asymmetry.** NASA's attempt with flaps and speed brake failed. In the model it works at that moment, but fails at some other
  moments. NASA also found that success there depends on timing.

The JSBSim comparison checks the equations and the arithmetic. It says nothing about the tables, because both programs used the same ones.

## How it works

- **Aerodynamics** (`f16/aero.py`): all force and moment tables of TP-1538, about 13,700 numbers, with straight-line interpolation. They cover -20° to 90° angle of attack and ±30° sideslip.
- **Motion** (`f16/motion.py`): a rigid aircraft over a rotating, slightly flattened Earth, 1976 standard atmosphere, engine gyroscopic effect. Steps of 0.01 s.
- **Controls** (`f16/control.py`, `f16/sim.py`): the report's pitch, roll and yaw laws, actuator limits, engine thrust table and throttle lag.
- **Pilots** (`f16/scenarios.py`): simple scripted stick movements for each flight.
- **Page** (`web/`): the same model in JavaScript, drawn with three.js. The typeface is Barlow Semi Condensed (SIL Open Font License, `web/fonts/`).

## Assumptions and choices to know about

- **Tables were read from a scan.** Two independent readings agreed on more than 99.9% of the numbers, and every disagreement was looked up again. A few subtle misreadings could remain.
- **Curves were read from plots.** NASA's time histories and the wind-tunnel asymmetry (figure 45) were read off printed graphs, so they are approximate.
- **Entry flights were tuned.** NASA did not print the pilot's stick movements, and reported that the deep stall was not reached every time. The scripted pull and sideways tap
  were picked from a scan because they lead to it: with no asymmetry, only 22 of 90 combinations tried ended in a locked stall. Settled values and recoveries are fair tests; the entry itself is not a prediction.
- **Aileron in the spin-prevention mode.** The printed control diagram gives a sign and size that disagree with the report's own plots, and make the model oscillate wildly. The
  model uses what the plots show: aileron of -0.5 times yaw rate. This choice affects the asymmetric deep stall (0 gives 63° and 31°/s; -1.0 gives 59° and 17°/s).
- **Flaps and speed brake work together.** The table column labelled as speed brake matches the report's curve for flaps plus speed brake, so it is used as the combined setting. The
  separate effects quoted in the report could not be checked.
- **Leading-edge flaps** have no table above 45°, so their effect is faded to zero by 50°.
- **Left and right tail surfaces moving apart** have no table, so the rolling moment they make is left out.

## Limits

- Below about Mach 0.6 only. The tables have no speed effects, and the scripted entries start slightly above that, at Mach 0.7.
- A pre-production aircraft with early control laws, without weapons. **Not a model of an F-16 in service**, and not for training or flight.
- The 3D shape is a sketch. Only the surface angles come from the model.

## Running the checks

Python 3.12 and Node.js 20 were used in the automated checks. The model itself needs only the Python standard library.

```
python -m pip install -r requirements.txt
python -m pytest
python validate.py
node tests/js/check_extremes.mjs
```

`check_extremes.mjs` runs 180 flights, including random stick movements, to confirm nothing breaks. The JSBSim comparison needs
`requirements-dev.txt` and is run with `python tools/jsbsim_compare.py`.

## Sources

- L. T. Nguyen, M. E. Ogburn, W. P. Gilbert, K. S. Kibler, P. W. Brown and P. L. Deal, *Simulator Study of Stall/Post-Stall Characteristics of a Fighter Airplane With Relaxed Longitudinal
  Static Stability*, NASA TP-1538, 1979. All aerodynamic, engine and control data.
- E. B. Jackson, R. Shelton and others, *Check-Cases for Verification of 6-Degree-of-Freedom Flight Vehicle Simulations*, NASA/TM-2015-218675. Reference data in `data/nasa_checkcases.json`, sampled at 1 Hz from the
  data sets of the NASA Engineering and Safety Center.
- *U.S. Standard Atmosphere, 1976*, and WGS 84 Earth constants.
- [JSBSim](https://github.com/JSBSim-Team/jsbsim) (LGPL) is run only as an outside check. None of its code or aircraft files are used here.
- [three.js](https://threejs.org) r187 (MIT) draws the 3D view. Its licence is in `web/vendor/three/LICENSE`.

## Licence

MIT, see `LICENSE`. The NASA data are from public NASA reports, and three.js keeps its own MIT licence.
