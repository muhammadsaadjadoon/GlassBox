<div align="center">

<img src="frontend/public/logo.svg" alt="GlassBox logo" width="116">

# GlassBox

### See why your model says yes or no.

**A full-stack machine learning workspace that opens a black-box model with SHAP and permutation importance, replaces it with a model people can read, and measures what that costs.**

[![CI](https://github.com/muhammadsaadjadoon/GlassBox/actions/workflows/ci.yml/badge.svg)](https://github.com/muhammadsaadjadoon/GlassBox/actions/workflows/ci.yml)
![Python](https://img.shields.io/badge/Python-3.11%2B-3776AB?style=flat-square&logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-Backend-009688?style=flat-square&logo=fastapi&logoColor=white)
![scikit-learn](https://img.shields.io/badge/scikit--learn-ML-F7931E?style=flat-square&logo=scikitlearn&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=111)
![TypeScript](https://img.shields.io/badge/TypeScript-Web%20app-3178C6?style=flat-square&logo=typescript&logoColor=white)
![SQLite](https://img.shields.io/badge/SQLite-Storage-003B57?style=flat-square&logo=sqlite&logoColor=white)

[Quick start](#quick-start) · [Product tour](#product-tour) · [How it works](#how-it-works) · [Results](#results) · [Accuracy](#accuracy) · [API](#api)

<img src="docs/screenshots/readme-feature.png" alt="GlassBox: see why your model says yes or no" width="100%">

</div>

## Overview

The most accurate models are often the hardest to follow. In a bank, a clinic or a public office that is a problem, because somebody will ask why.

Upload one table. GlassBox tells you:

1. **What the black box looks at**, with two independent methods next to each other.
2. **Why it gave one answer**, as a stack of glass plates. Each plate is a feature, and its thickness is how hard it pushed.
3. **If a readable model can do the same job**, with the exact loss, its range, and the gain in clarity.

It works for yes/no targets, one class out of several, and numbers, and reads CSV, Excel and Parquet files.

## Features

| Area | What it does |
|---|---|
| **Verdict** | Five models on one chart of accuracy and clarity. Set how much accuracy you would give up, and the advice follows |
| **What it looks at** | SHAP and permutation importance side by side, every row as a dot, and features that tell the same story |
| **How each feature works** | The black box as dots, the readable curve as a line, and the pairs of features that work together |
| **One decision** | Open any answer in 3D. Change a value and ask “what if”. See what would change the answer most |
| **Readable models** | Scorecard, curves, decision tree and linear model, shown completely |
| **Your own scorecard** | Type other points and see at once what your rule costs |
| **Can you trust it?** | Predicted against real results, weak spots, and how steady the explanations are |
| **Export** | Each readable model as one Python file without any packages, the importance table, and a report to print |
| **Guide** | Every number and word in plain language |
| **Accounts** | Sign up, sign in, profile with picture, password change, guest mode that can become an account |
| **Look** | Light and dark themes, ray-traced glass in WebGL, and layouts for desktop and phone |

## Quick start

**You need** [Python 3.11 or newer](https://www.python.org/downloads/) and [Node.js LTS](https://nodejs.org) (22.22 or newer).

```bash
git clone https://github.com/muhammadsaadjadoon/GlassBox.git
cd GlassBox
python run.py
```

On Windows you can also double-click `start_windows.bat`. In VS Code, press `Ctrl+Shift+B`.

The first start creates its own environment, installs the packages and builds the web app. That takes a few minutes. After that it starts in seconds at **http://localhost:8000**.

No dataset at hand? Open one of the four ready tables. You do not need an account.

| Command | Purpose |
|---|---|
| `python run.py` | Start the app |
| `python run.py --port 8001` | Use another port |
| `python run.py --no-browser` | Start without opening the browser |
| `docker build -t glassbox .` then `docker run -p 8000:8000 -v glassbox:/data glassbox` | Run it in Docker |

## Product tour

### Your models

![Models home with the bank complaints result and four ready tables](docs/screenshots/readme-models.png)

**Open your first model.** Bring a file, or take one of the ready tables: loan defaults, bank complaints, breast tumours or bike rentals.

### New model

![Drop your table here: CSV, Excel or Parquet, up to 100 MB](docs/screenshots/readme-new-model.png)

**One row per case.** GlassBox trains a strong black box on your table, opens it, and builds four models people can read.

### The box opens

![Opening a model: building four models people can read](docs/screenshots/readme-opening.png)

**You can leave this page.** The work goes on in the background while the four readable models are built.

### Verdict: what clarity costs

![Five models compared on AUC, look-ups, agreement and clarity](docs/screenshots/readme-verdict.jpg)

**222 look-ups become 1.** The readable models keep the score and gain clarity, and the table shows the exact cost of each one.

<details>
<summary><b>More screens</b></summary>

| | |
|---|---|
| **Try it** ![Try it](docs/screenshots/02-try-it.png) | **Models** ![Models](docs/screenshots/04-models.png) |
| **New model** ![New model](docs/screenshots/05-new-model.png) | **The box opens** ![Opening](docs/screenshots/06-opening.png) |
| **What it looks at** ![Features](docs/screenshots/08-features.png) | **Can you trust it?** ![Trust](docs/screenshots/11-trust.png) |
| **Report** ![Report](docs/screenshots/12-report.png) | **Case study** ![Case study](docs/screenshots/13-case-study.png) |
| **Guide** ![Guide](docs/screenshots/14-guide.png) | **Settings** ![Settings](docs/screenshots/15-settings.png) |
| **Create account** ![Create account](docs/screenshots/03-create-account.png) | **Dark theme** ![Dark theme](docs/screenshots/16-dark.png) |

</details>

## How it works

```mermaid
flowchart LR
  A[Table] --> B[Train the black box]
  A --> C[Train four readable models]
  B --> D[SHAP and permutation importance]
  B --> E[Compare on unseen rows]
  C --> E
  D --> F[Clarity]
  C --> F
  E --> G[Advice]
  F --> G
  G --> H[Python file, report]
```

| Question | Method |
|---|---|
| What did each feature do to this answer? | Exact SHAP values for boosted trees, own code in NumPy |
| What can the model not do without? | Permutation importance on unseen rows, also for groups of related features |
| Which features work together? | SHAP interaction values |
| Can people read it? | Curves (boosted trees with one feature each), a scorecard with whole points, a tree with at most four questions, a linear model |
| Is the loss real? | 200 bootstrap samples of the test rows, the same ones for every model |
| Do the explanations hold? | Everything is trained again on five new samples, and the order of the features is compared |

### Clarity

Clarity is the plain average of three numbers from 0 to 100:

- **Short:** how few values you look up to follow one answer, on a log scale from the black box (0) to a single look-up (100).
- **Exact:** how much of the answer one push per feature covers. For readable models this is always 100, because the explanation is the model.
- **Steady:** how well the order of the features survives a new sample.

There is no official unit for clarity. This is our definition, and the app always shows the three parts.

## Results

The app includes a study of **150,000 real complaints to US banks**: does the customer get money back?

| Model | AUC | Change (95% range) | Look-ups per answer | Clarity |
|---|---|---|---|---|
| Black box | 0.818 |  | 899 | 61 |
| Curves | 0.817 | -0.001 (-0.003 to +0.003) | 10 | 87 |
| **Scorecard** | 0.813 | -0.005 (-0.008 to -0.001) | 6 | 90 |
| Decision tree | 0.801 | -0.017 (-0.022 to -0.012) | 4 | 86 |
| Linear model | 0.816 | -0.002 (-0.004 to +0.002) | 11 | 85 |

A card with six questions replaces about 899 small questions, for 0.005 AUC.

On the newest quarter of the rows the order turns around: the black box reaches 0.775, the linear model 0.798. Full write-up: [docs/REPORT.md](docs/REPORT.md). Data: [data/README.md](data/README.md).

It is not always that easy:

| Table | Rows | Black box | Curves | Scorecard | Tree | Linear | Verdict |
|---|---|---|---|---|---|---|---|
| Loan defaults (invented) | 16,000 | 0.892 AUC | -0.011 | -0.013 | -0.010 | -0.044 | Use the decision tree |
| Breast tumours | 569 | 0.997 AUC | -0.001 | 0.000 | -0.029 | +0.003 | Use the scorecard |
| Bike rentals | 728 | 0.923 R² | -0.017 | -0.064 | -0.105 | -0.093 | Use the curves |

## Accuracy

- The SHAP values match the `shap` library to more than ten decimals, and so do the interaction values.
- All pushes add up to the answer of the model.
- Every downloaded Python file gives the same answers as the app.
- On invented tables with eight columns, of which three matter:

| Rows in the table | SHAP put the right three on top | Permutation importance did |
|---|---|---|
| 600 | 19 of 20 | 17 of 20 |
| 2,000 | 20 of 20 | 20 of 20 |
| 6,000 | 20 of 20 | 20 of 20 |

## Project structure

```text
glassbox/
├── run.py                     start everything with one command
├── start_windows.bat          the same, with a double-click
├── backend/
│   ├── glassbox/
│   │   ├── engine/
│   │   │   ├── data.py        read files, choose columns, split rows
│   │   │   ├── shapley.py     exact SHAP values and interactions
│   │   │   ├── glass.py       the four readable models
│   │   │   ├── measure.py     scores, ranges, permutation importance
│   │   │   ├── study.py       one study from start to advice
│   │   │   └── codegen.py     writes the Python files
│   │   ├── case_study/        the bank complaints study
│   │   ├── api.py             FastAPI routes
│   │   ├── db.py              SQLAlchemy tables
│   │   ├── jobs.py            background studies and files
│   │   └── security.py        passwords and sessions
│   ├── samples/               three sample tables
│   └── tests/
├── frontend/
│   └── src/
│       ├── pieces/            glass, charts, model arithmetic
│       ├── rooms/             one file per screen
│       └── look/              styles
├── data/                      case study dataset
├── docs/                      report and screenshots
└── scripts/                   how the datasets were made
```

## API

Interactive documentation runs at http://localhost:8000/docs.

| Method and path | Purpose |
|---|---|
| `POST /api/auth/register`, `/login`, `/guest`, `/logout` | Accounts |
| `POST /api/datasets` | Upload a file |
| `POST /api/studies` | Train and open a model |
| `GET /api/studies/{id}` | Progress and result |
| `POST /api/studies/{id}/explain` | Explain a test row, or values you send |
| `POST /api/studies/{id}/points` | Try or save other scorecard points |
| `GET /api/studies/{id}/scorecard.py` | Python file, also `curves.py`, `tree.py`, `linear.py` |
| `GET /api/studies/{id}/importance.csv` | Importance table |

Requests that change something need the header `X-GlassBox: 1`.

## Develop

```bash
# Terminal 1: backend with auto reload
cd backend
python -m venv .venv
.venv\Scripts\activate            # macOS and Linux: source .venv/bin/activate
pip install -r requirements-dev.txt
uvicorn glassbox.api:app --reload

# Terminal 2: web app with auto reload at http://localhost:5173
cd frontend
npm ci
npm run dev
```

## Tests

```bash
cd backend && python -m pytest     # SHAP, readable models, advice, API, security, Python files
cd frontend && npm test            # screens, user flows, same answers as Python
```

The tests compare the SHAP values with the `shap` library and with Shapley's own definition, check that the curves give the same answers as the trees they come from, plant a rule and look if it is found, and run every downloaded Python file. GitHub Actions runs them on Windows and Linux.

## Privacy and limits

- Files, accounts and models stay in `backend/storage` on your computer. Nothing is sent anywhere.
- A table needs at least 200 rows. At most 40,000 rows train the models and 15,000 test them, so large files stay fast.
- The black box is a gradient boosted tree with standard settings. It is a strong baseline, not a tuned record.
- The advice is chosen on the same test rows that the scores come from, so a very close winner can be luck.
- Explanations show how a model works. They do not prove causes.
- There is no email check and no password reset. Read [SECURITY.md](SECURITY.md) before you put it online.

## Author

**Muhammad Saad Jadoon**, AI Engineer
[GitHub](https://github.com/muhammadsaadjadoon) · [LinkedIn](https://www.linkedin.com/in/muhammad-saad-jadoon/) · [Portfolio](https://muhammadsaadjadoon.netlify.app)

## Rights

© 2027 Muhammad Saad Jadoon. All rights reserved. This project is not open source. The complaint data comes from the US Consumer Financial Protection Bureau. The bike data is by H. Fanaee-T and J. Gama, and the tumour data by W. Wolberg, O. Mangasarian, N. Street and W. Street, both CC BY 4.0.
