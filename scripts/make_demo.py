"""Save the few numbers that the front page shows, so it works at once and never shows invented ones.

Run it after the case study: python scripts/make_demo.py
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))

from glassbox.config import CASE_STUDY_FILE, SAMPLES  # noqa: E402
from glassbox.engine.data import describe, read_table  # noqa: E402
from glassbox.engine.study import explain, plain, run_study  # noqa: E402

OUT = ROOT / "frontend" / "src" / "pieces" / "demo.json"


def mixed(bundle: dict) -> dict:
    """A test row that the black box got right, with good reasons on both sides."""
    best, found = -1.0, None
    for row in np.flatnonzero((bundle["said"]["black"] > 0.55) & (bundle["said"]["black"] < 0.85))[:150]:
        if bundle["yb"][row] != 1:
            continue
        e = explain(bundle, row=int(row))
        v = np.array(list(e["black"]["parts"].values()))
        balance = min(v[v > 0].sum(), -v[v < 0].sum()) + 0.5 * np.sort(np.abs(v))[-4]
        if balance > best:
            best, found = balance, e
    return found


def main() -> None:
    bank = json.loads(CASE_STUDY_FILE.read_text(encoding="utf-8"))["result"]
    d = read_table("loans.csv", (SAMPLES / "loans.csv").read_bytes())
    use = [c["name"] for c in describe(d)["columns"] if c["use"] and c["name"] != "defaulted"]
    loans, bundle = run_study(d, "defaulted", use)
    keys = ("features", "models", "recipes", "advice", "task", "answer", "target", "rows", "level", "base")
    out = {
        "bank": {k: bank[k] for k in ("models", "advice", "rows", "metric", "answer", "looks")},
        "card": bank["recipes"]["scorecard"],
        "loans": {k: loans[k] for k in keys},
        "example": mixed(bundle),
    }
    OUT.write_text(json.dumps(plain(out), separators=(",", ":"), allow_nan=False) + "\n", encoding="utf-8")
    print(f"{OUT.name}: {OUT.stat().st_size / 1000:.0f} kB", out["example"]["black"], out["example"]["values"])


if __name__ == "__main__":
    main()
