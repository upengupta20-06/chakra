# Chakra project guide

What the project is, what every screen does, how to run it, and how it works underneath. For a short overview see the [README](../README.md).

- [1. What Chakra is](#1-what-chakra-is)
- [2. Run the portal](#2-run-the-portal)
- [3. Tour of the portal](#3-tour-of-the-portal)
- [4. A five-minute demonstration](#4-a-five-minute-demonstration)
- [5. How it works](#5-how-it-works)
- [6. Results](#6-results)
- [7. API](#7-api)
- [8. Project layout](#8-project-layout)
- [9. Settings](#9-settings)
- [10. Retrain the model](#10-retrain-the-model)
- [11. Troubleshooting](#11-troubleshooting)
- [12. Limits](#12-limits)
- [13. Questions you may be asked](#13-questions-you-may-be-asked)
- [14. Glossary](#14-glossary)

## 1. What Chakra is

A tropical cyclone's wind speed decides who evacuates, but over most oceans nobody measures it directly. Forecasters judge it from the shape of the clouds. Chakra does the same with a neural network:

1. It reads the last 18 hours of satellite images from four sensors.
2. It estimates the storm's current wind, pressure and size, each wind estimate with a 90% interval.
3. It forecasts the wind up to 24 hours ahead and the chance of **rapid intensification**, the sudden strengthening that catches coasts unprepared.
4. It explains itself: which sensor and which part of the storm drove the answer, in knots.

The portal replays real storms from 2022 to 2025. The model never saw those seasons in training, so each replay is a fair test. It is a replay of the archive, not a live feed.

## 2. Run the portal

The trained model and a demo archive of 20 storms are in the repository. You do not need the training data or a GPU.

### Windows, one click

Install [Python 3.10 or newer](https://www.python.org/downloads/) (tick *Add Python to PATH*) and [Node.js 18 or newer](https://nodejs.org/), then double-click `start_platform.bat`. The first start installs dependencies and takes a few minutes. Open http://127.0.0.1:5173.

### Any system, two terminals

Terminal 1, the API:

```bash
pip install -r backend/requirements.txt
python backend/run_backend.py
```

Terminal 2, the web app:

```bash
cd frontend
npm install
npm run dev
```

| Address | What it is |
| --- | --- |
| http://127.0.0.1:5173 | The portal |
| http://127.0.0.1:8000/docs | Interactive API documentation |
| http://127.0.0.1:8000/api/status | What is loaded: model, storms, imagery |

### Docker, one container

```bash
docker build -t chakra .
```

```bash
docker run -p 8000:8000 chakra
```

Portal and API are then both on http://localhost:8000.

### Without the development server

Build the web app once and the API serves it on port 8000:

```bash
cd frontend && npm run build && cd .. && python backend/run_backend.py
```

## 3. Tour of the portal

### Storms

![Storm map and list](storms.png)

The starting page. A world map shows every storm in the archive, coloured by peak strength, with a searchable list beside it. Filter by basin or search by name, id or year. **Threshold crossings** lists the moments a storm first intensified rapidly, reached Category 3 or grew a very large gale field. Click one to jump to that moment.

### Replay

![Replay of Mocha at its peak](replay.png)

The main page, for one storm at one time.

| Part | What it shows |
| --- | --- |
| **Replay bar** | Step, drag or play through the storm. Red bars mark rapid intensification. Everything on the page uses only data available at that time. |
| **Headline numbers** | Wind from imagery with its 90% interval, next to the official best-track wind and the model's error. Pressure, gale radius, movement and trend. |
| **What the model sees** | The four sensors over the last 18 hours. Colours have fixed physical scales, so frames and storms are comparable. |
| **Track** | Path so far (solid), what came later (dashed) and the current gale radius. |
| **Next 24 hours** | Forecast wind with its interval, the chance of rapid intensification, and dots for what actually happened. |
| **Model against the best track** | The model run at every fix of the storm. Click the chart to jump there. |
| **Structure measured from the image** | Eye, coldest ring, symmetry, and temperature and rain by distance from the centre. Plain image measurement, no neural network. |
| **Lose a sensor** | Turn sensors off to simulate an outage. The estimate and its interval respond. |
| **Past storms that looked like this** | The nearest of 35,434 earlier storm states by the network's own features, and what they did over the next day. |
| **Why this estimate?** | Each sensor's effect in knots and a heat map of the influential region. |

The address bar always points at the storm and time on screen, so any moment can be shared as a link.

### Table

All storms with sorting and filters by category and minimum wind, plus CSV download.

### Accuracy

![Accuracy page](accuracy.png)

Results on the held-out seasons: errors, intervals, comparison with simpler models, forecast skill by lead time, rapid-intensification reliability, every sensor combination, and errors by category and basin.

### How it works

A one-page summary of the method, data and limits.

### Weather now

A live ECMWF map embedded from Windy.com. It needs internet access and has nothing to do with the Chakra model.

## 4. A five-minute demonstration

1. **Storms.** Filter to North Indian and open **Mocha (2023)**.
2. Drag the replay bar to **11 May 2023, 12:00 UTC**. Mocha is a 55 kt tropical storm. Chakra gives it a 44% chance of rapid intensification, about five times the usual rate. A day later it was at 95 kt.
3. Press **Play** and watch the eye form while the estimate follows the best track.
4. Press **Peak**. From imagery alone Chakra reads 148.5 kt. The best track says 145 kt. The closest look-alike it finds is Amphan (2020).
5. Open **Why this estimate?** Infrared, water vapour and microwave each add 24 to 36 kt, and hiding the inner core changes the answer by 47 kt.
6. In **Lose a sensor**, switch off infrared. The estimate hardly moves, because the other sensors cover for it. Now leave only visible: it is dawn, the image is nearly black, and the interval widens from 27 to 67 kt. The model knows that it does not know.
7. Finish on **Accuracy** and compare Chakra with the single-frame model and with persistence.

To show the limits, open **Otis (2023)** and press **24 h before RI**. Chakra gives a 21% chance, over twice the usual rate, but forecasts 58 kt with a top of 87 kt. Otis reached 100 kt a day later and 145 kt soon after. Operational forecasts missed it too.

## 5. How it works

### Data

| Source (all NOAA, all public) | Used for |
| --- | --- |
| GridSat-B1 | Infrared, water vapour and visible images on one 0.07° grid |
| CMORPH | Rain rate from passive microwave sensors |
| IBTrACS | Best-track position, wind, pressure and gale radius: the labels |

The full archive has 43,937 six-hourly fixes of 2,006 storms from 2005 to 2025. Each fix is a 128 × 128 pixel crop, about 900 km across, centred on the storm. Only the real six-hourly analyses are used, because the three-hourly points in between are interpolated. Southern storms are mirrored so that they spin the same way as northern ones.

| Seasons | Used for | Fixes |
| --- | --- | --- |
| 2005 to 2019 | Training | 31,123 |
| 2020 | Choosing when to stop training | 2,071 |
| 2021 | Calibrating the intervals | 2,240 |
| 2022 to 2025 | Testing, used once | 8,503 |

### Model

1. **Normalise.** Physical units go in. Missing pixels become an explicit "not seen" flag.
2. **Encode each frame.** A small residual CNN turns one frame into 128 numbers. The inner core is pooled separately from the whole scene, because peak wind is set close to the centre.
3. **Mix over time.** A two-layer transformer with four attention heads compares the four frames.
4. **Storm signature.** 64 numbers that summarise the storm.
5. **Outputs.** Low, middle and high wind estimates, central pressure and gale radius.
6. **Forecast head.** Combines the signature with the storm's recent wind change, motion, latitude, season and basin. It predicts the wind change at +6, +12, +18 and +24 h and the chance of rapid intensification.

The network has about 850,000 parameters. It was trained with random rotations, small position errors and random sensor outages, and extra weight on strong storms, which are rare but matter most. It is exported to ONNX, so the server needs neither TensorFlow nor a GPU.

### Intervals

The raw low and high outputs are corrected with **conformalised quantile regression**: on the 2021 season, measure how far the interval must be widened or narrowed to hold the truth 90% of the time, then apply that everywhere. Each of the 15 sensor combinations has its own correction.

### Explanations

- **Sensor effect.** The model is run with all 16 on and off combinations of the four sensors. Shapley values share out the difference exactly, so the effects add up to the estimate.
- **Heat map.** One 125 km patch is hidden at a time and the change in estimated wind recorded.

## 6. Results

| Measure | Chakra | Compared with |
| --- | ---: | ---: |
| Wind now, mean error | **6.18 kt** (5.93 to 6.43) | 9.21 kt from a single frame |
| Wind now, RMSE | **8.26 kt** (7.94 to 8.6) | 12.01 kt from a single frame, 27.04 kt always guessing the average |
| Truth inside the 90% interval | **91.5%** | 90% by design |
| Within one category | **99.3%** | 71.6% exact |
| Wind in 24 h, mean error | **11.6 kt** | 15.1 kt assuming no change, 11.77 kt without imagery |
| Rapid intensification, AUC | **0.836** | 0.823 without imagery, 0.5 is chance |

What stands out:

- **Looking back 18 hours is worth more than anything else.** Four frames cut the RMSE by about a third compared with one.
- **The intervals are honest.** They were set on 2021 and held 91.5% of the time in 2022 to 2025.
- **Infrared and microwave carry the estimate.** Adding water vapour and visible changes the RMSE by less than 0.1 kt.
- **Imagery helps the forecast only a little.** The track alone gives most of the forecast skill. Images take the 24-hour error from 11.8 to 11.6 kt.
- **The rapid-intensification chance means what it says.** When Chakra said about 14%, it happened 16% of the time. Above 45% it is somewhat overconfident.

Full tables are on the Accuracy page and in [`models/metrics.json`](../models/metrics.json). The [model card](MODEL_CARD.md) covers where the model does worse.

## 7. API

Every endpoint is under `/api`. Times are UTC. Where `at` is accepted, the latest fix at or before it is used, and leaving it out means the storm's peak.

| Method and path | Returns |
| --- | --- |
| `GET /health` | Whether the service is up |
| `GET /status` | Loaded model, number of storms, date range |
| `GET /cyclones?basin=&search=` | Storm list |
| `GET /cyclones/{id}?at=` | Storm state at a time, plus its full track |
| `GET /cyclones/{id}/satellite?at=` | The four frames as PNG images |
| `GET /cyclones/{id}/timeline` | Model against best track at every fix |
| `GET /cyclones/{id}/structure?at=` | Measured eye, ring, symmetry and rain |
| `POST /predict/intensity` | Wind now, with interval. `active_channels` simulates an outage |
| `POST /predict/forecast` | +6 to +24 h and rapid-intensification chance |
| `POST /explain` | Sensor effects and heat map |
| `POST /similar` | Look-alike storms and their outcomes |
| `GET /performance` | Test results |
| `GET /alerts` | Threshold crossings in the archive |

```bash
curl -X POST http://127.0.0.1:8000/api/predict/intensity \
  -H "Content-Type: application/json" \
  -d '{"cyclone_id": "IO012023", "at": "2023-05-14T00:00:00", "active_channels": ["IR1", "PMW"]}'
```

```json
{
  "ai_vmax": 148.1,
  "estimated_range": [132.8, 160.6],
  "coverage": 0.9,
  "intensity_class": "Category 5",
  "ai_mslp": 911.0,
  "ai_r34": 148.0,
  "channels_used": {"IR1": true, "WV": false, "VIS": false, "PMW": true},
  "reference_vmax": 145.0,
  "error_delta": 3.1
}
```

## 8. Project layout

```
chakra/
  backend/
    app/api/          HTTP endpoints
    app/services/     archive access, inference, forecast, explanations, look-alikes, structure
    app/utils/        meteorology formulas, image colouring
    tests/            unit and API tests
  frontend/src/
    pages/            one file per screen
    components/       panels used by the screens
    maps/             Leaflet map with an offline basemap
    lib/              formatting, chart colours, data loading
  ml/chakra_ml/
    tracks.py         labels from IBTrACS
    satellite.py      image crops from the NOAA archives
    build_dataset.py  builds the training archive
    model.py          both networks
    train.py          training and calibration
    evaluate.py       held-out test, writes models/metrics.json
    serving.py        inference code shared by evaluation and the API
  models/             trained graphs, calibration, metrics, look-alike library
  data/demo/          imagery and tracks for the bundled storms
```

## 9. Settings

Optional. Copy `.env.example` to `.env` and change what you need.

| Setting | Default | Purpose |
| --- | --- | --- |
| `DATA_ROOT` | `data/demo` | Folder with `Cyclone_Images.h5` and `cyclone_metadata.csv` |
| `MODEL_PATH` | `models` | Model folder, or a legacy `.keras` file |
| `ARCHIVE_UNITS` | empty | Set to `physical` if your own archive holds K, K, reflectance and mm/h but does not say so |
| `NOAA_DATA_PATH` | empty | Optional ADT-HURSAT CSV, shown beside the measured structure |
| `BACKEND_HOST`, `BACKEND_PORT` | `127.0.0.1`, `8000` | Where the API listens |
| `CORS_ORIGINS` | the two local dev addresses | Sites allowed to call the API from a browser |

**Using the earlier model.** The first version of this project used a ConvLSTM checkpoint on a TCIR export. To serve it, set `DATA_ROOT` to that data folder and `MODEL_PATH` to `best_cyclone_model.keras` inside it, then run `pip install -r backend/requirements-keras.txt`. Estimates, explanations and outage tests work. Intervals, forecasts and look-alikes need the new model.

## 10. Retrain the model

On a 4-core machine without a GPU, building the dataset took about an hour on a fast connection, training two hours and evaluation 35 minutes.

```bash
pip install -r ml/requirements.txt
```

```bash
cd ml
python -m chakra_ml.build_dataset --out ../data/full --first 2005 --last 2025
python -m chakra_ml.train --data ../data/full --out ../models
python -m chakra_ml.evaluate --data ../data/full --models ../models
python -m chakra_ml.package --data ../data/full --models ../models --demo ../data/demo
```

The dataset step streams about 1.2 TB and keeps 1.4 GB, so do not run it on a metered connection. It can be stopped and restarted: finished seasons are kept. `package` refreshes the look-alike library and the demo storms.

## 11. Troubleshooting

| What you see | What to do |
| --- | --- |
| "Cannot reach the Chakra API" | Start the backend, then reload. Check http://127.0.0.1:8000/api/health |
| `No module named 'fastapi'` or similar | Run `pip install -r backend/requirements.txt` with the same Python that starts the server |
| Port 8000 already in use | Set `BACKEND_PORT` in `.env`, and the same port in the `proxy` section of `frontend/vite.config.ts` |
| "No model found" | The `models` folder is missing or `MODEL_PATH` is wrong |
| "does not say what units its images are in" | You pointed `DATA_ROOT` at your own archive. See `ARCHIVE_UNITS` in [Settings](#9-settings) |
| Visible image says "Night" | Correct: there is no sunlight at that time |
| Water vapour missing in 2025 | Correct: NOAA's archive has gaps there. The model is built to cope |

Run the tests with:

```bash
pip install -r backend/requirements-dev.txt
cd backend && pytest && pytest ../ml/tests -c pytest.ini
```

## 12. Limits

- **It does not detect cyclones.** It needs to be told where the storm is. Every image is centred on a known position.
- **It forecasts strength, not track.**
- **It is not live.** The portal replays an archive.
- **Best-track wind is an estimate too**, usually good to 5 to 10 kt where no aircraft flew. Some of the measured error belongs to the label.
- **The forecast is blind to the ocean and the wider atmosphere.** Ocean heat, wind shear and approaching land are not inputs.
- **It is a research project.** For decisions, follow your national meteorological service.

## 13. Questions you may be asked

**Why four sensors?** Infrared shows how cold and organised the cloud tops are, but thin high cloud can hide the eyewall. Microwave sees the rain underneath. Water vapour shows dry air that weakens storms. Visible shows fine texture by day.

**Why a transformer over only four frames?** The change matters as much as the picture. A strengthening storm and a weakening one can look alike at one instant. On the test seasons one frame gives an RMSE of 12.0 kt and four give 8.3 kt. Counting only storms old enough to have all four frames, it is 12.4 against 8.7 kt, so the gain is not just from knowing that a storm is new.

**Why not split the images at random?** Two images six hours apart are nearly the same. A random split puts one in training and its twin in the test, and the score then measures memory. Chakra tests on whole seasons it has never seen.

**What is persistence, and why compare with it?** The forecast that nothing will change. It is hard to beat over a few hours, so a forecast is only useful if it does better.

**What does the 90% interval promise?** That over many storms like those it was calibrated on, the true wind falls inside about 90% of the time. On the test seasons it was 91.5%.

**Is the explanation proof of cause?** No. It shows what this network reacts to.

## 14. Glossary

| Term | Meaning |
| --- | --- |
| **Best track** | The agencies' final, reanalysed record of a storm's position and strength |
| **Fix** | One analysed position and strength, every six hours |
| **kt** | Knots. 1 kt is 1.852 km/h |
| **hPa** | Pressure unit. Lower central pressure means a stronger storm |
| **Rapid intensification** | Wind up by 30 kt or more in 24 hours |
| **Gale radius (R34)** | How far from the centre winds of 34 kt reach |
| **MAE, RMSE** | Average error size. RMSE punishes large misses more |
| **AUC** | How well a forecast ranks events above non-events. 0.5 is chance, 1 is perfect |
| **Brier skill** | Improvement of a probability forecast over always quoting the usual rate |
| **ATLN, EPAC, WPAC, NIO, SIO, SPAC** | Atlantic, Eastern Pacific, Western Pacific, North Indian, South Indian, South Pacific |
