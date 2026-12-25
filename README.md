# CYCLONE AI

**Finds tropical cyclones in satellite images, measures how strong they are, and projects where they are heading. Live, for every ocean, on a laptop.**

[![CI](https://github.com/upengupta20-06/chakra/actions/workflows/ci.yml/badge.svg)](https://github.com/upengupta20-06/chakra/actions/workflows/ci.yml)

![The CYCLONE AI overview, replaying Cyclone Mocha](docs/overview.jpg)

Most cyclones never meet a reconnaissance aircraft, so their winds are judged from cloud patterns. CYCLONE AI does that with a set of small neural networks called **Chakra**, trained from scratch on NOAA's public satellite archives. The full walk-through, with a demo script, is in the [project guide](docs/PROJECT_GUIDE.md).

## What it does

- **Live Monitoring.** Downloads the latest global infrared image, taken within about the last hour and a half, and searches every ocean for cyclones at once.
- **Cyclone Detection.** Drop in a satellite picture: cyclone or not, where, and how sure.
- **Cyclone Identification.** Class, wind, pressure and size from four sensors, with a 90% interval and an explanation in knots.
- **Prediction & Tracking.** Wind to 24 hours, position to 72 hours, and the chance of rapid intensification, all checked against what really happened.
- **Historical Analysis.** 2,006 storms since 2005 and the countries they reached.
- **Reports.** A printable situation report for any storm and moment.

Times are shown in IST, with UTC or device time a setting away.

![Live Monitoring](docs/live.jpg)

## Results

Every figure is from 2022 or later, seasons no model saw in training, tuning or calibration.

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

The evaluation scripts write these numbers to [`models`](models), and the portal shows them on its Reports page. The [model card](docs/MODEL_CARD.md) says where the models do worse.

## Run it

The trained models and a demo archive are included.

```bash
docker build -t cyclone-ai . && docker run -p 8000:8000 cyclone-ai
```

Then open http://localhost:8000. Without Docker you need Python 3.10+ and Node 18+:

```bash
pip install -r backend/requirements.txt
python backend/run_backend.py
```

```bash
cd frontend && npm install && npm run dev
```

The portal is then on http://localhost:5173. On Windows, `start_platform.bat` does all of this.

## How it works

```mermaid
flowchart LR
  G["Live global mosaic<br/>or uploaded image"] --> D["Detector<br/>centre-point CNN"]
  D --> H["Follow the storm<br/>back 18 hours"]
  A["Archive: 4 frames<br/>IR, vapour, visible, rain"] --> N
  H --> N["Intensity network<br/>shared CNN + transformer"]
  N --> W["Wind, pressure, size<br/>+ 90% interval"]
  N --> S["64-number signature"]
  S --> F["Forecast to +24 h<br/>+ rapid intensification"]
  S --> L["Look-alike storms"]
  T["Recent track"] --> F
  T --> P["Path to +72 h"]
```

- **Split by season, not by image.** Frames six hours apart are near-duplicates, and a random split would leak the test set into training.
- **Missing data stays missing.** Whole sensors are dropped at random in training, so an outage widens the interval instead of breaking the estimate.
- **Calibrated, then checked.** Intervals and confidences are set on 2021 alone and hold up on 2022 to 2025.
- **The live chain is tested end to end** on 260 past scans, including the error of finding the storm in the first place.
- **One serving path.** Evaluation and the API run the same ONNX files through the same code. The server needs no TensorFlow and no GPU.

| Folder | What is in it |
| --- | --- |
| `frontend/src` | React, TypeScript, Tailwind, Recharts and Leaflet, with an offline basemap |
| `backend/app` | FastAPI service on ONNX Runtime |
| `ml/chakra_ml` | Dataset builders, networks, training, calibration and tests |
| `models` | Trained models and their test results |
| `data` | Demo imagery, storm history and a saved live scan |

Retraining is covered in [section 11 of the guide](docs/PROJECT_GUIDE.md#11-retrain-the-models).

## Data

[GridSat-B1](https://www.ncei.noaa.gov/products/gridded-geostationary-brightness-temperature), [CMORPH](https://www.ncei.noaa.gov/products/climate-data-records/precipitation-cmorph), [GMGSI](https://registry.opendata.aws/noaa-gmgsi/) and [IBTrACS](https://www.ncei.noaa.gov/products/international-best-track-archive), all from NOAA. Coastlines are from Natural Earth. The four-sensor framing follows the [TCIR](https://www.csie.ntu.edu.tw/~htlin/program/TCIR/) dataset.

This is a research project, not a warning service. For decisions, follow your national meteorological service.

Released under the [MIT licence](LICENSE).
