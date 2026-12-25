# Model card: the Chakra models

Four models: intensity, forecast, detector and path. The first two are described together, the others below.

## Intensity and forecast

| | |
| --- | --- |
| **Task** | Current 1-minute sustained wind, central pressure and mean gale radius from satellite imagery. Wind change to +24 h and probability of rapid intensification. |
| **Input** | Four storm-centred frames, six hours apart, 128 × 128 pixels at 0.07°: infrared window (K), water vapour (K), visible reflectance, microwave rain rate (mm/h). Gaps as NaN. The forecast also takes the last 18 hours of best-track wind, pressure and position. |
| **Size** | About 850,000 parameters, 3.4 MB, a few milliseconds per pass on a laptop CPU |
| **Labels** | IBTrACS best tracks from NHC and JTWC |
| **Training data** | 31,123 fixes of 1,418 storms, 2005 to 2019, all basins |
| **Test data** | 8,503 fixes of 375 storms, 2022 to 2025 |

### Intended use

Research, teaching and demonstration. It is not validated for operational warning, and it must not be the basis for safety decisions.

### Performance on held-out seasons

| Measure | Chakra | Compared with |
| --- | ---: | ---: |
| Wind now, mean error | **6.18 kt** (5.93 to 6.43) | 9.21 kt from a single frame |
| Wind now, RMSE | **8.26 kt** (7.94 to 8.6) | 12.01 kt from a single frame, 27.04 kt always guessing the average |
| Truth inside the 90% interval | **91.5%** | 90% by design |
| Within one category | **99.3%** | 71.6% exact |
| Wind in 24 h, mean error | **11.6 kt** | 15.1 kt assuming no change, 11.77 kt without imagery |
| Rapid intensification, AUC | **0.836** | 0.823 without imagery, 0.5 is chance |

#### By observed category

| Category | Mean error | Bias | Fixes |
| --- | ---: | ---: | ---: |
| TD | 4.14 kt | +3.5 kt | 2,268 |
| TS | 6.59 kt | -0.4 kt | 3,997 |
| Cat 1 | 7.76 kt | -0.8 kt | 992 |
| Cat 2 | 8.01 kt | -0.9 kt | 462 |
| Cat 3 | 6.97 kt | +1.4 kt | 370 |
| Cat 4 | 6.52 kt | -1.7 kt | 359 |
| Cat 5 | 9.38 kt | -7.2 kt | 55 |

#### By basin

| Basin | Mean error | RMSE | Fixes |
| --- | ---: | ---: | ---: |
| Atlantic | 6.86 kt | 8.9 kt | 1,380 |
| Eastern Pacific | 5.79 kt | 7.37 kt | 1,367 |
| North Indian | 6.35 kt | 9.17 kt | 429 |
| South Indian | 6.05 kt | 8.21 kt | 2,216 |
| South Pacific | 6.47 kt | 8.55 kt | 801 |
| Western Pacific | 6.02 kt | 8.14 kt | 2,310 |

#### With sensors missing

| Sensors | RMSE | Truth inside interval | Interval width |
| --- | ---: | ---: | ---: |
| Infrared, water vapour, microwave | 8.25 kt | 91.8% | 26.6 kt |
| Infrared, water vapour, visible, microwave | 8.26 kt | 91.5% | 26.6 kt |
| Infrared, visible, microwave | 8.29 kt | 90.5% | 26.4 kt |
| Infrared, microwave | 8.29 kt | 91.4% | 26.4 kt |
| Infrared, water vapour | 8.58 kt | 92.0% | 27.2 kt |
| Infrared | 8.59 kt | 91.9% | 26.9 kt |
| Infrared, water vapour, visible | 8.64 kt | 91.5% | 27.1 kt |
| Infrared, visible | 8.65 kt | 90.5% | 26.5 kt |
| Water vapour, microwave | 10.63 kt | 89.5% | 30.6 kt |
| Water vapour, visible, microwave | 10.68 kt | 89.5% | 30.7 kt |
| Microwave | 12.72 kt | 91.3% | 37.7 kt |
| Visible, microwave | 12.79 kt | 91.1% | 37.1 kt |
| Water vapour, visible | 17.82 kt | 90.6% | 55.4 kt |
| Water vapour | 19.54 kt | 92.6% | 61.5 kt |
| Visible | 24.77 kt | 91.3% | 95.7 kt |

#### Forecast

| Lead | Chakra | Track only, no imagery | Persistence | Better than persistence | Truth inside 90% interval |
| --- | ---: | ---: | ---: | ---: | ---: |
| +6 h | 3.82 kt | 3.86 kt | 4.63 kt | 17.5% (15.36 to 19.91) | 90.9% |
| +12 h | 6.59 kt | 6.73 kt | 8.58 kt | 23.2% (21.03 to 25.44) | 90.1% |
| +18 h | 9.25 kt | 9.41 kt | 12.06 kt | 23.3% (20.96 to 25.72) | 90.3% |
| +24 h | 11.6 kt | 11.77 kt | 15.1 kt | 23.2% (20.55 to 25.75) | 90.2% |

#### Rapid intensification

| Measure | Chakra | Track only, no imagery |
| --- | ---: | ---: |
| AUC | 0.836 | 0.823 |
| Brier skill against the usual rate | 15.4% | 14.4% |

610 events in 6,923 test fixes.

### Known weaknesses

- **The very strongest storms are underestimated**, by 7 kt on average in Category 5. Depressions are overestimated by 3.5 kt. At the peaks of the 20 bundled storms, the hardest moment to read, estimates average 9 kt low and the 90% interval holds the truth for 15 of the 20.
- **Imagery adds little to the forecast** beyond what the track already says: 11.6 against 11.8 kt at 24 h. The value of the images is in the current estimate.
- **Rapid intensification is still often missed.** The day before Otis exploded, the chance given was 21%: twice the usual rate, but not a warning.
- **Sudden weakening lags.** Across the demo storms, estimates ran about 15 kt too high after a storm lost 20 kt or more in six hours (26 fixes), and were unbiased otherwise. The 18-hour window remembers the stronger storm, mostly around landfall.
- **Label noise.** Best-track wind is itself an estimate, typically good to 5 to 10 kt without aircraft data. The agencies also look at satellite imagery, so labels and inputs are not fully independent.
- **Centring.** Crops use the final best-track position. A real-time position would be less exact. Training includes position errors of about 12 km, not more.
- **Survivorship.** Forecasts are scored only while the storm still has a tropical fix, so sudden decay over land is under-represented.
- **Missing predictors.** No ocean heat, wind shear, humidity profile or land mask.
- **Forecast start.** The forecast begins from the best-track wind, as if the current analysis were known. In real time that analysis is less certain.

### Method notes

- Split by season: train to 2019, early stopping on 2020, interval calibration on 2021, test from 2022. No storm appears in two splits.
- Loss: pinball at 5, 50 and 95% for wind, Huber for pressure and gale radius where a label exists. Samples weighted by the inverse square root of their category's frequency.
- Augmentation: random rotation, position jitter, random loss of whole sensors and of past frames. Southern storms are mirrored.
- Inference averages four 90° rotations.
- Intervals: conformalised quantile regression ([Romano et al., 2019](https://arxiv.org/abs/1905.03222)), one margin per sensor combination and per lead time.
- Confidence intervals on the scores: 1,000 bootstrap resamples of whole storms.

## Detector

| | |
| --- | --- |
| **Task** | Mark the centres of cyclones of tropical-storm strength or more in one infrared scene, with a confidence |
| **Input** | Any greyscale infrared image with cold cloud bright. Scale does not need to be known |
| **Training** | Random scenes, 900 to 5,500 km wide, cut from 6,569 global GridSat-B1 frames. Half are placed on a cyclone. Depressions, remnants and extratropical stages are neither rewarded nor punished |
| **Size** | About 710,000 parameters |

| Scenes | Result |
| --- | ---: |
| Right answer | 94.9% |
| Cyclones found | 94.4% |
| False alarms, share of cyclone-free scenes | 4.6% |
| AUC | 0.9863 |
| Position error, median | 50 km |
| Tropical storm, found | 91.4% |
| Category 1 to 2, found | 99.2% |
| Category 3 to 5, found | 100.0% |
| Close-up, under 1,650 km, right answer | 95.2% |
| Regional, to 3,100 km, right answer | 96.5% |
| Basin, to 5,500 km, right answer | 92.9% |

- Weak storms are missed more often, and mid-latitude lows can fool it. One of the sample scenes in the portal is such a false alarm.
- The test uses clean GridSat scenes. Real uploads with colour enhancement, logos or compression will do somewhat worse, although training imitates all three.
- The figures assume half of all scenes hold a cyclone. For a random picture of the tropics the true chance is lower than the confidence suggests.

### Live scanning

The detector is swept over NOAA's global mosaic at two scales. Each find is followed back 18 hours and its wind read from infrared alone. Confidence and range were set on July to December 2021 and tested on later scans.

| Live scan, end to end | Result |
| --- | ---: |
| Scans, cyclones | 260, 267 |
| Cyclones found (34 kt or more) | 67.4% |
| Hurricane-force storms found (64 kt or more) | 86.0% |
| Detections that were real | 78.9% |
| False detections per scan | 0.18 |
| Position error, median | 37 km |
| Wind error, mean and RMSE | 8.5 kt, 11.6 kt |
| Truth inside the 90% range | 89.4% |

Finds near a depression or remnant are left out of the precision figure, since neither answer would be right.

## Path

| | |
| --- | --- |
| **Task** | Position at +12 to +72 h |
| **Input** | Motion over the last 18 hours, position, season, basin and strength |
| **Method** | A small network that corrects steady motion. In the tradition of climatology-and-persistence baselines |

| Lead | Error | Steady motion | Cone radius | Inside cone |
| --- | ---: | ---: | ---: | ---: |
| +12 h | 74 km | 82 km | 84 km | 68.5% |
| +24 h | 165 km | 191 km | 185 km | 66.7% |
| +36 h | 266 km | 319 km | 295 km | 65.8% |
| +48 h | 374 km | 462 km | 415 km | 66.0% |
| +72 h | 578 km | 759 km | 650 km | 65.9% |

The cone radius is the distance that held two thirds of storms in 2021. The model has no steering winds, ocean or land, so it cannot foresee a turn caused by them.
