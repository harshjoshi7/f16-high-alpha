# Validation results

58 of 61 comparisons are inside their tolerance. Written by `validate.py`.


## Motion

| Comparison | Published | Model | Tolerance | Unit | Result | Source |
|---|---|---|---|---|---|---|
| Check case 1: worst excess over the spread of NASA's simulators (p) | 0 | 0.0001 | 0.1 | % | pass | NASA/TM-2015-218675 |
| Check case 2: worst excess over the spread of NASA's simulators (psi) | 0 | 0 | 0.1 | % | pass | NASA/TM-2015-218675 |
| Check case 3: worst excess over the spread of NASA's simulators (phi) | 0 | 0.0002 | 0.1 | % | pass | NASA/TM-2015-218675 |
| Check case 6: worst excess over the spread of NASA's simulators (p) | 0 | 0.0001 | 0.1 | % | pass | NASA/TM-2015-218675 |
| Check case 7: worst excess over the spread of NASA's simulators (p) | 0 | 0.0001 | 0.1 | % | pass | NASA/TM-2015-218675 |
| Check case 8: worst excess over the spread of NASA's simulators (p) | 0 | 0.0001 | 0.1 | % | pass | NASA/TM-2015-218675 |
| Check case 9: worst excess over the spread of NASA's simulators (h) | 0 | 0 | 0.1 | % | pass | NASA/TM-2015-218675 |
| Check case 10: worst excess over the spread of NASA's simulators (ve) | 0 | 0 | 0.1 | % | pass | NASA/TM-2015-218675 |

## Static moments

| Comparison | Published | Model | Tolerance | Unit | Result | Source |
|---|---|---|---|---|---|---|
| Cm at 0 deg, flaps and speed brake deployed, tail +25 deg | -0.2255 | -0.2245 | 0.005 |  | pass | fig. 47 |
| Cm at 5 deg, flaps and speed brake deployed, tail +25 deg | -0.195 | -0.1955 | 0.005 |  | pass | fig. 47 |
| Cm at 10 deg, flaps and speed brake deployed, tail +25 deg | -0.2017 | -0.2011 | 0.005 |  | pass | fig. 47 |
| Cm at 15 deg, flaps and speed brake deployed, tail +25 deg | -0.1505 | -0.1527 | 0.005 |  | pass | fig. 47 |
| Cm at 20 deg, flaps and speed brake deployed, tail +25 deg | -0.1415 | -0.1416 | 0.005 |  | pass | fig. 47 |
| Cm at 25 deg, flaps and speed brake deployed, tail +25 deg | -0.1442 | -0.1446 | 0.005 |  | pass | fig. 47 |
| Cm at 30 deg, flaps and speed brake deployed, tail +25 deg | -0.122 | -0.1216 | 0.005 |  | pass | fig. 47 |
| Cm at 35 deg, flaps and speed brake deployed, tail +25 deg | -0.116 | -0.1159 | 0.005 |  | pass | fig. 47 |
| Cm at 40 deg, flaps and speed brake deployed, tail +25 deg | -0.1107 | -0.1104 | 0.005 |  | pass | fig. 47 |
| Cm at 45 deg, flaps and speed brake deployed, tail +25 deg | -0.0903 | -0.0894 | 0.005 |  | pass | fig. 47 |
| Cm at 50 deg, flaps and speed brake deployed, tail +25 deg | -0.0536 | -0.0539 | 0.005 |  | pass | fig. 47 |
| Cm at 55 deg, flaps and speed brake deployed, tail +25 deg | -0.031 | -0.0303 | 0.005 |  | pass | fig. 47 |
| Cm at 60 deg, flaps and speed brake deployed, tail +25 deg | -0.059 | -0.057 | 0.005 |  | pass | fig. 47 |
| Cm at 70 deg, flaps and speed brake deployed, tail +25 deg | -0.1716 | -0.1698 | 0.005 |  | pass | fig. 47 |
| Flaps and speed brake, change in Cm at 55 to 60 deg | -0.05 | -0.0526 | 0.01 |  | pass | p. 27 |
| Cm from full nose-down to full nose-up tail at 60 deg | 0.1 | 0.102 | 0.02 |  | pass | p. 27 |

## Normal range

| Comparison | Published | Model | Tolerance | Unit | Result | Source |
|---|---|---|---|---|---|---|
| Angle of attack held by the limiter, 1 g stall, stick fully back | 25 | 25.09 | 2 | deg | pass | pp. 11 to 13 |

## Fast rolls

| Comparison | Published | Model | Tolerance | Unit | Result | Source |
|---|---|---|---|---|---|---|
| System A: time to 90 deg of bank | 2.6 | 2.54 | 0.4 | s | pass | table V |
| System A: time to 180 deg of bank | 3.8 | 3.78 | 0.4 | s | pass | table V |
| System A: largest aileron | -21.5 | -21.5 | 1 | deg | pass | table V |
| System B: time to 90 deg of bank | 3 | 2.98 | 0.4 | s | pass | table V |
| System B: time to 180 deg of bank | 4.3 | 4.46 | 0.4 | s | pass | table V |
| System B: largest aileron | -16.1 | -15.79 | 1 | deg | pass | table V |
| System C: time to 90 deg of bank | 2.6 | 2.58 | 0.4 | s | pass | table V |
| System C: time to 180 deg of bank | 3.9 | 4.1 | 0.4 | s | pass | table V |
| System C: largest aileron | -21.5 | -21.5 | 1 | deg | pass | table V |
| System A: peak angle of attack (departure) | 42 | 39.98 | 5 | deg | pass | fig. 22 |
| System B: peak angle of attack (no departure) | 26 | 25.71 | 2 | deg | pass | fig. 30 |
| System B: peak roll rate | 70 | 65.98 | 10 | deg/s | pass | fig. 30 |

## Deep stall

| Comparison | Published | Model | Tolerance | Unit | Result | Source |
|---|---|---|---|---|---|---|
| cg 0.35, symmetric: angle of attack | 58 | 58.3 | 3 | deg | pass | p. 25, fig. 44 |
| cg 0.35, symmetric: nose angle | 6 | 8.611 | 5 | deg | pass | p. 25, fig. 44 |
| cg 0.35, symmetric: yaw rate | 0 | 0.6151 | 2 | deg/s | pass | p. 25, fig. 44 |
| cg 0.35, asymmetric: rise in angle of attack | 4 | 3.166 | 3 | deg | pass | p. 26, fig. 46 |
| cg 0.35, asymmetric: yaw rate | -20 | -25.3 | 8 | deg/s | pass | p. 26, fig. 46 |
| cg 0.35, asymmetric: nose angle | -23 | -24.4 | 5 | deg | pass | p. 26, fig. 46 |
| cg 0.35, asymmetric: bank angle | -16 | -14.53 | 5 | deg | pass | p. 26, fig. 46 |
| cg 0.375, symmetric: angle of attack | 60 | 64.19 | 3 | deg | **MISS** | p. 28, fig. 51 |
| cg 0.375, symmetric: nose angle | -13 | 6.303 | 5 | deg | **MISS** | p. 28, fig. 51 |
| cg 0.375, asymmetric: angle of attack | 65 | 62.07 | 3 | deg | pass | p. 28, fig. 52 |
| cg 0.375, asymmetric: yaw rate | -16 | -12.57 | 8 | deg/s | pass | p. 28, fig. 52 |

## Recovery

| Comparison | Published | Model | Tolerance | Unit | Result | Source |
|---|---|---|---|---|---|---|
| Flaps and speed brake, symmetric: time to recover | 4 | 4.48 | 2 | s | pass | p. 27, fig. 48 |
| Flaps and speed brake, asymmetric: time to recover | 8 | 6.72 | 2 | s | pass | p. 27, fig. 49 |
| Flaps and speed brake, cg 0.375, asymmetric, late: recovers (0 = no) | 0 | 1 | 0 |  | **MISS** | p. 28, fig. 52 |
| Pitch rocking, asymmetric: time to recover | 6.7 | 6.62 | 2 | s | pass | p. 28, fig. 50 |
| Pitch rocking, cg 0.375, asymmetric: time to recover | 8 | 11.48 | 4 | s | pass | p. 29, fig. 53 |

## JSBSim

| Comparison | Published | Model | Tolerance | Unit | Result | Source |
|---|---|---|---|---|---|---|
| normal, 10 s with the same surface movements: largest difference in alpha | 0 | 0.0127 | 0.5 | deg | pass | JSBSim 1.3.3 |
| normal, 10 s with the same surface movements: largest difference in beta | 0 | 0.0004 | 0.5 | deg | pass | JSBSim 1.3.3 |
| normal, 10 s with the same surface movements: largest difference in theta | 0 | 0.0161 | 0.5 | deg | pass | JSBSim 1.3.3 |
| normal, 10 s with the same surface movements: largest difference in phi | 0 | 0.0052 | 0.5 | deg | pass | JSBSim 1.3.3 |
| deep stall, 10 s with the same surface movements: largest difference in alpha | 0 | 0.0009 | 0.5 | deg | pass | JSBSim 1.3.3 |
| deep stall, 10 s with the same surface movements: largest difference in beta | 0 | 0.0006 | 0.5 | deg | pass | JSBSim 1.3.3 |
| deep stall, 10 s with the same surface movements: largest difference in theta | 0 | 0.0008 | 0.5 | deg | pass | JSBSim 1.3.3 |
| deep stall, 10 s with the same surface movements: largest difference in phi | 0 | 0.002 | 0.5 | deg | pass | JSBSim 1.3.3 |
