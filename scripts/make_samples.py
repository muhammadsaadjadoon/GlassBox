"""Create the small sample tables in backend/samples. The bank sample is data/complaints.parquet itself.

Usage: python scripts/make_samples.py path/to/bike.csv
bike.csv is the cleaned daily version of the UCI Bike Sharing data, by Fanaee-T and Gama, CC BY 4.0.
"""

import sys
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.datasets import load_breast_cancer

OUT = Path(__file__).resolve().parents[1] / "backend" / "samples"


def bikes(path: str) -> pd.DataFrame:
    """Daily bike rentals in Washington, D.C., 2011 and 2012."""
    names = {
        "dteday": "date",
        "hum": "humidity",
        "windspeed": "wind_speed",
        "temp": "temperature_c",
        "workday": "working_day",
        "cnt": "rentals",
    }
    d = pd.read_csv(path).rename(columns=names)
    d["season"], d["weather"] = d.season.str.capitalize(), d.weather.str.capitalize()
    keep = ["date", "season", "weekday", "holiday", "working_day", "weather", "temperature_c", "humidity", "wind_speed"]
    return d[[*keep, "days_since_2011", "rentals"]].round(2)


def tumours() -> pd.DataFrame:
    """Measurements of cell nuclei from 569 breast tumours (Wolberg, Street and Mangasarian, UCI, CC BY 4.0)."""
    b = load_breast_cancer(as_frame=True)
    d = b.data.rename(columns=lambda c: c.replace(" ", "_"))
    d = d[[c for c in d if c.startswith("mean_") or c.startswith("worst_")]].round(5)
    d["diagnosis"] = np.where(b.target == 0, "Malignant", "Benign")
    return d


def loans(n: int = 16000) -> pd.DataFrame:
    """Invented loans. The rule behind them is known:

    - income, late payments and years in the job count on their own, step by step
    - debt is only dangerous for people without savings: this needs two features at once, so no curve can show it
    - age, region and channel mean nothing
    """
    r = np.random.default_rng(21)
    income = np.round(np.exp(r.normal(7.9, 0.45, n)), -1)
    savings = np.round(np.where(r.random(n) < 0.45, r.exponential(300, n), r.exponential(9000, n)), -1)
    debt = np.round(r.beta(2, 3, n), 2)
    late = r.poisson(0.6, n)
    job = np.round(r.gamma(2, 3, n), 1)
    z = -3.1 - 0.9 * np.log(income / 2700) + 0.55 * late - 0.10 * np.minimum(job, 10)
    z += np.where(savings < 1000, 9.0 * (debt - 0.15), -1.0 * (debt - 0.4))
    no_answer = r.random(n) < 0.06
    return pd.DataFrame(
        {
            "customer_id": np.arange(n) + 10_001,
            "monthly_income": income,
            "savings": savings,
            "debt_ratio": debt,
            "late_payments": late,
            "years_in_job": np.where(no_answer, np.nan, job),
            "age": np.clip(r.normal(41, 12, n), 19, 80).round(),
            "region": r.choice(["North", "South", "East", "West"], n),
            "channel": r.choice(["Branch", "Website", "Partner"], n, p=[0.4, 0.45, 0.15]),
            "defaulted": np.where(r.random(n) < 1 / (1 + np.exp(-z)), "Yes", "No"),
        }
    )


if __name__ == "__main__":
    OUT.mkdir(exist_ok=True)
    made = {"loans": loans(), "tumours": tumours()}
    if len(sys.argv) > 1:
        made["bikes"] = bikes(sys.argv[1])
    for name, d in made.items():
        d.to_csv(OUT / f"{name}.csv", index=False)
        print(f"{name}: {d.shape[0]:,} rows, {d.shape[1]} columns")
