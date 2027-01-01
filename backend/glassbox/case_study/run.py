"""The bank complaints study, the same study on newer rows, and a test of the explanations. Takes a few minutes.

python -m glassbox.case_study.run
"""

from __future__ import annotations

import json
import time

import numpy as np
import pandas as pd

from ..config import CASE_STUDY_FILE, ROOT, SAMPLES
from ..engine.data import describe, read_table
from ..engine.study import plain, run_study

DATA = ROOT / "data" / "complaints.parquet"


def planted(repeats: int = 20) -> list[dict]:
    """Invented tables with three features that matter and five that do not. Do the explanations find the right ones?"""
    r, out = np.random.default_rng(3), []
    for n in (600, 2000, 6000):
        hits = {"shap": 0, "permutation": 0, "order": 0}
        for _ in range(repeats):
            X = pd.DataFrame(r.normal(size=(n, 8)), columns=[f"x{i}" for i in range(8)])
            z = 1.6 * X.x0 + 1.0 * np.abs(X.x1) + 0.7 * X.x2
            d = X.assign(y=np.where(z + r.logistic(size=n) > z.median(), "Yes", "No"))
            report, _ = run_study(d, "y", list(X))
            top = [x["name"] for x in report["looks"]]
            lost = [x["name"] for x in sorted(report["looks"], key=lambda x: x["lost_rank"])]
            hits["shap"] += set(top[:3]) == {"x0", "x1", "x2"}
            hits["permutation"] += set(lost[:3]) == {"x0", "x1", "x2"}
            hits["order"] += top[0] == "x0"
        out.append({"rows": n, "tables": repeats, **hits})
        print("  ", out[-1])
    return out


def short(name: str, report: dict) -> dict:
    return {
        "name": name,
        "metric": report["metric"],
        "rows": report["rows"],
        "advice": report["advice"],
        "models": report["models"],
    }


def main() -> None:
    start = time.time()
    d = read_table(DATA.name, DATA.read_bytes())
    features = [c["name"] for c in describe(d)["columns"] if c["use"] and c["name"] != "got_money_back"]
    report, _ = run_study(d, "got_money_back", features)
    print(report["advice"])
    later, _ = run_study(d, "got_money_back", features, time="date_received")
    print("newest quarter:", {m["id"]: m["score"] for m in later["models"]})
    others = []
    for name, target in (("loans", "defaulted"), ("tumours", "diagnosis"), ("bikes", "rentals")):
        t = read_table(f"{name}.csv", (SAMPLES / f"{name}.csv").read_bytes())
        use = [c["name"] for c in describe(t)["columns"] if c["use"] and c["name"] != target]
        others.append(short(name, run_study(t, target, use)[0]))
        print(name, others[-1]["advice"]["title"], {m["id"]: m["score"] for m in others[-1]["models"]})
    out = {
        "result": report,
        "later": {**short("later", later), "split": later["split"]},
        "others": others,
        "planted": planted(),
    }
    CASE_STUDY_FILE.write_text(json.dumps(plain(out), allow_nan=False, separators=(",", ":")), encoding="utf-8")
    print(f"Saved in {time.time() - start:.0f} seconds")


if __name__ == "__main__":
    main()
