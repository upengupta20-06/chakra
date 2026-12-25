# CYCLONE AI project guide

What the project is, what every screen does, how to run it, and how it works underneath. For a short overview see the [README](../README.md).

- [1. What it is](#1-what-it-is)
- [2. Run the portal](#2-run-the-portal)
- [3. Tour of the portal](#3-tour-of-the-portal)
- [4. A five-minute demonstration](#4-a-five-minute-demonstration)
- [5. What is real and what is replay](#5-what-is-real-and-what-is-replay)
- [6. How it works](#6-how-it-works)
- [7. Results](#7-results)
- [8. API](#8-api)
- [9. Project layout](#9-project-layout)
- [10. Settings](#10-settings)
- [11. Retrain the models](#11-retrain-the-models)
- [12. Troubleshooting](#12-troubleshooting)
- [13. Limits](#13-limits)
- [14. Questions you may be asked](#14-questions-you-may-be-asked)
- [15. Glossary](#15-glossary)

## 1. What it is

A tropical cyclone's wind speed decides who evacuates, but over most oceans nobody measures it directly. Forecasters judge it from the shape of the clouds. CYCLONE AI does the same with neural networks. It answers five questions:

| Question | Where in the portal |
| --- | --- |
| Is there a cyclone anywhere right now? | Live Monitoring |
| Does this picture show a cyclone? | Cyclone Detection |
| What kind of storm is it, and how strong? | Cyclone Identification |
| Where is it going, and will it strengthen? | Prediction & Tracking |
| What have past storms done? | Historical Analysis |

**CYCLONE AI** is the portal. **Chakra** is the family of models behind it, and the name of this repository.

## 2. Run the portal

The trained models and a demo archive of 20 storms are in the repository. You do not need the training data, a GPU or an account. Only live scanning and the first install use the internet.

### Windows, one click

Install [Python 3.10 or newer](https://www.python.org/downloads/) (tick *Add Python to PATH*) and [Node.js 18 or newer](https://nodejs.org/), then double-click `start_platform.bat`. The first start installs dependencies and takes a few minutes. Open http://127.0.0.1:5173.

### Any system, two terminals

Terminal 1, the analysis server:

```bash
pip install -r backend/requirements.txt
python backend/run_backend.py
```

Terminal 2, the portal:

```bash
cd frontend
npm install
npm run dev
```

| Address | What it is |
| --- | --- |
| http://127.0.0.1:5173 | The portal |
| http://127.0.0.1:8000/docs | Interactive API documentation |
| http://127.0.0.1:8000/api/status | What is loaded |

### Docker, one container

```bash
docker build -t cyclone-ai .
```

```bash
docker run -p 8000:8000 cyclone-ai
```

Portal and API are then both on http://localhost:8000.

### Without the development server

Build the portal once and the analysis server serves it on port 8000:

```bash
cd frontend && npm run build && cd .. && python backend/run_backend.py
```

## 3. Tour of the portal

The sidebar moves between sections. The header has a search box covering every storm since 2005, the Live Monitoring button, a clock, notifications and your local profile. The storm you are looking at follows you from page to page, and the address bar always points at the exact storm and moment, so any view can be shared as a link.

Everywhere in the portal, **gold is observed, dashed white is projected by a model, and dotted blue is what happened afterwards.**

**All times are Indian Standard Time (IST, UTC+5:30).** Settings can switch the whole portal to UTC or to your device's time. Agencies fix storm positions every six hours in UTC, so in IST they fall at 5:30 and 11:30, morning and evening. Links and the API stay in UTC, so a shared link means the same moment everywhere.

### Overview

![Overview](overview.jpg)

- **The storm in view:** the wind the model reads from imagery alone, the ends of its 90% interval as *High* and *Low*, and the agencies' best track beside it. Click the storm's name to change storm.
- **The row of cards:** the storm's whole life, one card per recorded position, with best-track winds. Click any card to jump to that moment.
- **Wind Trend:** wind with its 24-hour forecast, or pressure.
- **Storm Details:** active cyclones, detection confidence, maximum wind, pressure, monitored regions and active alerts, with the change over the last day where there is one.
- **Notable Storms:** six famous ones, each pictured in infrared at its peak.
- **The storm map:** real infrared cloud over the coastline, moving wind circulation, the track so far, the projected path with its cone, the gale radius and the hurricane-force core. Zoom, drag, and switch layers on and off.
- **Storm replay or Global scan:** switch between a past storm and the latest live scan of the whole planet.
- **Replay bar:** step or play through the storm's life. Everything on the page is recalculated for that moment, using only what was known by then.
- **Regional alerts:** green, yellow, orange or red for each ocean basin.
- **Charts:** cyclones per year, strength, month of formation and the detector's confidence.

The two photographs are real: Hurricane Melissa at sunrise on 28 October 2025, and Hurricane Milton at sunset on 7 October 2024, made from NOAA GOES satellite data and colour-graded to suit the portal.

### Live Monitoring

![Live Monitoring](live.jpg)

Press **Scan the world now**. The portal downloads NOAA's newest global infrared mosaic, taken within about the last hour and a half, plus three earlier ones, and searches every ocean at once. It downloads about 30 MB and takes about ten seconds on a fast connection. Each system found gets a box, a confidence, an estimated wind with its range, its movement and a projected path. Systems below 50% confidence are shown dashed as *possible*, never as detections.

**On a quiet day**, pick one of the famous storms, or any hour since July 2021, and the same scanner runs on that moment. A table then compares what it found with the best track, which it never sees.

A saved scan ships with the project so the page works offline. It is labelled **Saved scan** with its time. Only a scan less than three hours old is labelled **Live**.

### Cyclone Detection

![Cyclone Detection](detection.jpg)

Drop in a satellite picture, press **Analyze image**, and get an answer: cyclone or no cyclone, how sure, where (boxed on the image), and what the cloud pattern looks like: eye, symmetry, dense cloud. **Show response map** reveals what the network reacted to. Eight real scenes are there to try. They were chosen before looking at what the detector says about them, and one fools it: a North Atlantic winter storm comes back as a cyclone at 52%, marked *uncertain*.

Greyscale infrared works best. Wind speed is not given here, because a picture does not say how warm the cloud is or how big the area is.

### Cyclone Identification

![Cyclone Identification](identification.jpg)

For any storm in the archive: its class on the intensity scale with the 90% interval, the four satellite sensors, pressure and size read from the imagery beside the official values, measured structure, and the most similar past storms. **Why this estimate?** shows how many knots each sensor contributed and which part of the storm mattered. **Lose a sensor** switches sensors off to see how the answer changes.

### Historical Analysis

![Historical Analysis](history.jpg)

All 2,006 storms since 2005. Filter by years, region, strength, country affected or name, and every number, chart and map dot follows. Click a storm for its track, duration, place of formation and the countries it reached. The table can be sorted and downloaded as CSV.

### Prediction & Tracking

![Prediction and Tracking](tracking.jpg)

Position, direction and speed, projected positions to 72 hours with their error radius, and how far off each one turned out to be. Wind and pressure charts, the 24-hour forecast, the chance of rapid intensification, every recorded position, and the model against the best track for the whole storm.

### Reports

A printable situation report for any storm and moment, saved as PDF from the print dialog, or as JSON and CSV. The other two tabs hold the full test results of every model and a plain explanation of the method.

### Settings

Display name, wind unit (knots, km/h, mph or m/s), time zone (IST, UTC or this device), animations, hourly live scanning, narrow sidebar, and the state of each model.

## 4. A five-minute demonstration

1. **Overview** opens on Cyclone Mocha, 13 May 2023, in the Bay of Bengal. Press **Play** and watch it cross to Myanmar. The projected path is dashed white, what really happened is dotted blue.
2. **Live Monitoring.** Press **Scan the world now**. This is today's real satellite image, analysed in front of the audience in about ten seconds. If the oceans are quiet, press **Milton at its peak**.
3. **Cyclone Detection.** Analyse the **Milton** sample: 98% sure. Then **Winter storm**: 52% and marked uncertain. It is not a tropical cyclone, so this is a false alarm, and a good moment to explain why confidence matters. About one cyclone-free scene in twenty fools the detector.
4. **Cyclone Identification.** Press **Go to peak**. From imagery alone the model reads 149 kt. The best track says 145 kt. Open **Why this estimate?**
5. **Lose a sensor.** Leave only Visible on. It is dawn, the image is nearly black, and the interval widens from 27 to 67 kt: the model knows that it does not know.
6. **Historical Analysis.** Set *Country affected* to India.
7. **Reports.** Print the situation report, then show **Model accuracy**.

To show the limits, open **Otis (2023)** in Prediction & Tracking at 23 October, 11:30 PM IST. The model gives a 21% chance of rapid intensification, over twice the usual rate, but forecasts 58 kt with a top of 87. Otis reached 100 kt a day later and 145 soon after. Operational forecasts missed it too.

## 5. What is real and what is replay

Nothing in the portal is made up. Every figure carries a label:

| Label | Meaning |
| --- | --- |
| **Live** | A scan of today's satellite image, less than three hours old |
| **Saved scan** | The same, but older. Its time is always shown |
| **Replay** | A real past storm, analysed with only the data available at that moment |
| **Historical record** | The agencies' final best track |

Alert colours come from fixed wind thresholds: yellow below 34 kt or for an uncertain live signal, orange from 34 kt, red from 64 kt. They are not official warnings.

## 6. How it works

### Four models

| Model | Input | Output |
| --- | --- | --- |
| **Detector** | Any infrared scene, any zoom | Where cyclones are, and how sure |
| **Intensity** | Four frames over 18 hours, up to four sensors | Wind with interval, pressure, gale radius |
| **Forecast** | The storm's 64-number signature and recent track | Wind to +24 h, chance of rapid intensification |
| **Path** | Recent motion, position, season, basin, strength | Position to +72 h with error radius |

All are small enough to run on a laptop processor in milliseconds. They are stored as ONNX files, so the server needs neither TensorFlow nor a GPU.

### Data, all public and from NOAA

| Source | Used for |
| --- | --- |
| GridSat-B1 | Infrared, water vapour and visible images |
| CMORPH | Rain rate from microwave sensors |
| GMGSI | The hourly global mosaic for live scans |
| IBTrACS | Best-track position, wind, pressure and size: the labels |

The intensity archive has 43,937 six-hourly fixes of 2,006 storms. The detector learned from 6,569 global images.

| Seasons | Used for |
| --- | --- |
| 2005 to 2019 | Training (31,123 fixes for intensity) |
| 2020 | Choosing when to stop training |
| 2021 | Calibrating confidence and intervals |
| 2022 to 2025 | Testing |

### Ideas worth explaining

- **Split by season, not by image.** Images six hours apart are nearly identical. A random split would put one in training and its twin in the test.
- **Missing data stays missing.** Gaps are passed to the network as gaps, and whole sensors are dropped at random in training.
- **Calibrated intervals.** The network's low and high values are corrected on a separate season, so that the truth falls inside about 90% of the time. There is one correction for each of the 15 sensor combinations.
- **Measured explanations.** Sensor effects are exact Shapley values from running the model with all 16 on and off combinations. The heat map hides one patch at a time.
- **The live chain was tested as a whole.** The scanner was run on 260 past mosaics from the live feed, so its error includes finding the storm, centring on it and reading its wind from infrared alone.
- **Wind animation.** Particles follow a standard wind profile (Holland, 1980) fitted to the storm's analysed peak wind and size. It illustrates structure. It is not a measurement at each point.

## 7. Results

| Task | Result | For comparison |
| --- | ---: | ---: |
| **Detection:** right answer, cyclone or not | **94.9%** of 3,966 scenes | 50% by guessing |
| Category 3 to 5 storms found | **100%** | 91.4% of tropical storms |
| **Live scan:** hurricane-force storms found | **86.0%** of storms on 260 past scans | 67.4% of all cyclones, 0.18 false per scan |
| Live wind estimate, mean error | **8.5 kt**, infrared only | 6.18 kt with all sensors and a known centre |
| **Identification:** wind, mean error | **6.18 kt** (5.93 to 6.43) | 9.21 kt from a single image |
| Within one storm category | **99.3%** | 71.6% exact |
| Truth inside the 90% interval | **91.5%** | 90% by design |
| **Forecast:** wind in 24 h, mean error | **11.6 kt** | 15.1 kt assuming no change |
| **Path:** position in 24 h, mean error | **165 km** | 191 km assuming steady motion |

What stands out:

- **Strong storms are hard to miss.** In single scenes the detector found every Category 3 to 5 storm in the test. Across whole-globe scans it finds most hurricane-force storms, with a false alarm about once in five scans. Weak and young storms are missed much more often.
- **Looking back 18 hours is worth more than anything else** for wind. Four frames cut the RMSE by about a third compared with one.
- **The intervals are honest.** They were set on 2021 and hold close to 90% of the time in 2022 to 2025, live scans included.
- **Infrared and microwave carry the estimate.** Adding water vapour and visible changes the RMSE by less than 0.1 kt.
- **Imagery helps the wind forecast only a little.** The recent track gives most of the skill. Images take the 24-hour error from 11.8 to 11.6 kt.
- **The rapid-intensification chance means what it says.** When it said about 14%, it happened 16% of the time. Above 45% it is somewhat overconfident.

Everything is on the **Reports, Model accuracy** page and in the [`models`](../models) folder, written by the evaluation scripts. The [model card](MODEL_CARD.md) lists where the models do worse.

## 8. API

Every endpoint is under `/api`. Times are UTC; the portal converts them for display. Where `at` is accepted, the latest fix at or before it is used, and leaving it out means the storm's peak.

| Method and path | Returns |
| --- | --- |
| `GET /live` | The last global scan and the state of a running one |
| `POST /live/scan` | Starts a scan |
| `POST /detect` | Cyclone or not, for the image sent as the request body |
| `GET /cyclones`, `GET /cyclones/{id}?at=` | Storms with imagery, and one storm at a time |
| `GET /cyclones/{id}/satellite`, `/cloud.png`, `/structure`, `/detection`, `/timeline` | Frames, map layer, measured structure, detector result, model at every fix |
| `POST /predict/intensity` | Wind now, with interval. `active_channels` simulates an outage |
| `POST /predict/forecast` | +6 to +24 h and rapid-intensification chance |
| `POST /predict/path` | +12 to +72 h positions |
| `POST /explain`, `POST /similar` | Sensor effects and heat map, look-alike storms |
| `GET /history`, `GET /history/{id}` | Every storm since 2005, and one with its track |
| `GET /regions?at=` | Alert level of every basin at a past moment |
| `GET /performance`, `GET /status`, `GET /health` | Test results, what is loaded, service health |

Analyse a picture from the command line:

```bash
curl --data-binary @frontend/public/samples/milton.jpg http://127.0.0.1:8000/api/detect
```

Estimate a storm's wind with only two sensors:

```bash
curl -X POST http://127.0.0.1:8000/api/predict/intensity \
  -H "Content-Type: application/json" \
  -d '{"cyclone_id": "IO012023", "at": "2023-05-14T00:00:00", "active_channels": ["IR1", "PMW"]}'
```

## 9. Project layout

```
backend/
  app/api/            HTTP endpoints
  app/services/       archive, inference, detection, live scans, paths, history, explanations
  tests/              unit and API tests
frontend/src/
  pages/              one file per section
  components/layout/  sidebar and header
  components/map/     storm map, wind animation, offline basemap
  components/charts/  shared charts
  components/storm/   storm panels, replay bar, alerts
  lib/                settings, formatting, colours, data loading
ml/chakra_ml/
  build_dataset.py, scenes.py       build the training data
  model.py, train.py, evaluate.py   intensity and forecast
  detector.py, detect.py            detector: training and use
  live.py, live_eval.py             live scanner and its test
  path.py, history.py               path model, historical records
models/               trained models, calibration and test results
data/demo/            imagery and tracks of the bundled storms
data/history.json     every storm since 2005
data/live/            the saved scan
```

## 10. Settings

Preferences are in the portal itself. Server options are optional: copy `.env.example` to `.env` and change what you need.

| Setting | Default | Purpose |
| --- | --- | --- |
| `DATA_ROOT` | `data/demo` | Folder with `Cyclone_Images.h5` and `cyclone_metadata.csv` |
| `MODEL_PATH` | `models` | Model folder, or a legacy `.keras` file |
| `ARCHIVE_UNITS` | empty | Set to `physical` if your own archive holds K, K, reflectance and mm/h but does not say so |
| `NOAA_DATA_PATH` | empty | Optional ADT-HURSAT CSV, shown beside the measured structure |
| `BACKEND_HOST`, `BACKEND_PORT` | `127.0.0.1`, `8000` | Where the server listens |
| `CORS_ORIGINS` | the two local dev addresses | Sites allowed to call the API from a browser |

**Using the earlier model.** The first version of this project used a ConvLSTM checkpoint on a TCIR export. To serve it, set `DATA_ROOT` to that data folder and `MODEL_PATH` to `best_cyclone_model.keras` inside it, then run `pip install -r backend/requirements-keras.txt`. Wind estimates and explanations work. Intervals, wind forecasts and live scans need the new models.

## 11. Retrain the models

On a 4-core machine without a GPU the whole sequence took about five hours. It streams about 1.3 TB, so do not run it on a metered connection.

```bash
pip install -r ml/requirements.txt
```

```bash
cd ml
python -m chakra_ml.build_dataset --out ../data/full --first 2005 --last 2025
python -m chakra_ml.train --data ../data/full --out ../models
python -m chakra_ml.evaluate --data ../data/full --models ../models
python -m chakra_ml.package --data ../data/full --models ../models --demo ../data/demo
python -m chakra_ml.path --data ../data/full --out ../models
python -m chakra_ml.scenes --out ../data/full --tracks ../data/full/ibtracs.csv
python -m chakra_ml.detector --data ../data/full --out ../models
python -m chakra_ml.live_eval --tracks ../data/full/ibtracs.csv --models ../models
```

Downloads can be stopped and restarted.

## 12. Troubleshooting

| What you see | What to do |
| --- | --- |
| "Cannot reach the analysis server" | Start the backend, then reload. Check http://127.0.0.1:8000/api/health |
| `No module named 'fastapi'` or similar | Run `pip install -r backend/requirements.txt` with the same Python that starts the server |
| Port 8000 already in use | Set `BACKEND_PORT` in `.env`, and the same port in `frontend/vite.config.ts` |
| "The scan did not finish" | Check the internet connection. A firewall must allow `noaa-gmgsi-pds.s3.amazonaws.com` |
| "Saved scan" instead of "Live" | Press **Scan the world now** |
| An upload gives a wrong answer | Use greyscale infrared, with the storm filling at least a tenth of the picture's width |
| Visible image says "Night" | Correct: there is no sunlight at that time |
| Water vapour missing in 2025 | Correct: NOAA's archive has gaps there. The model is built to cope |
| The map animation is heavy on an old laptop | Turn off **Animations** in Settings |

Run the tests with:

```bash
pip install -r backend/requirements-dev.txt
cd backend && pytest && pytest ../ml/tests -c pytest.ini
```

## 13. Limits

- **It is a research project.** For decisions, follow your national meteorological service.
- **The projected path is a baseline.** It extends recent motion using what storms usually do there. It cannot see steering winds, so weather agencies do better.
- **The forecast is blind to the ocean and the wider atmosphere.** Ocean heat, wind shear and approaching land are not inputs.
- **Weak storms are harder.** The detector finds strong cyclones far more reliably than young or sheared ones.
- **Best-track wind is an estimate too**, usually good to 5 to 10 kt where no aircraft flew. Some of the measured error belongs to the label.
- **Peaks are read low.** At the peaks of the 20 bundled storms the estimate averages 9 kt under the best track, and the 90% interval holds the truth for 15 of them. Biparjoy is the worst: 64 kt against 105. Over all moments of all test storms the mean error is 6.18 kt.
- **"Affected" means close, not damaged.** A country is listed when the storm's centre passed within 110 km at tropical-storm strength.

## 14. Questions you may be asked

**Is it really live?** Yes, on Live Monitoring. NOAA publishes the global mosaic about 35 minutes after each hour. The storm replays are archived, and say so.

**How is detection different from identification?** Detection asks *is there a cyclone, and where?* and works on one picture. Identification asks *how strong is it?* and needs calibrated temperatures over 18 hours.

**Why four sensors?** Infrared shows how cold and organised the cloud tops are, but thin high cloud can hide the eyewall. Microwave sees the rain underneath. Water vapour shows dry air that weakens storms. Visible shows fine texture by day.

**Why a transformer over only four frames?** A strengthening storm and a weakening one can look alike at one instant. On the test seasons one frame gives an RMSE of 12.0 kt and four give 8.3 kt. Counting only storms old enough to have all four frames, it is 12.4 against 8.7 kt, so the gain is not just from knowing that a storm is new.

**Why not split the images at random?** The score would then measure memory. These models are tested on whole seasons they have never seen.

**What does the 90% interval promise?** That over many storms like those it was calibrated on, the true wind falls inside about 90% of the time. On the test seasons it was 91.5%.

**What is persistence, and why compare with it?** The forecast that nothing will change, or that the storm keeps moving as it is. It is hard to beat over a few hours, so a forecast is only useful if it does better.

**Is the explanation proof of cause?** No. It shows what this network reacts to.

## 15. Glossary

| Term | Meaning |
| --- | --- |
| **Best track** | The agencies' final, reanalysed record of a storm's position and strength |
| **Fix** | One analysed position and strength, every six hours |
| **kt** | Knots. 1 kt is 1.852 km/h |
| **hPa** | Pressure unit. Lower central pressure means a stronger storm |
| **Rapid intensification** | Wind up by 30 kt or more in 24 hours |
| **Gale radius (R34)** | How far from the centre winds of 34 kt reach |
| **Cone** | The area that holds the storm's centre two times in three |
| **MAE, RMSE** | Average error size. RMSE punishes large misses more |
| **AUC** | How well a forecast ranks events above non-events. 0.5 is chance, 1 is perfect |
| **Infrared mosaic** | One picture of the whole planet stitched from several satellites |
