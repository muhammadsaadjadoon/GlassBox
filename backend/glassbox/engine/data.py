"""Read the user's file and turn it into something every model can use in the same way."""

from __future__ import annotations

import io
import re
import warnings
from dataclasses import dataclass, field
from pathlib import Path

import numpy as np
import pandas as pd

from ..config import MAX_COLUMNS, SEED, TEST_ROWS, TRAIN_ROWS


class DataError(ValueError):
    """A problem the user can fix. The message is shown as it is."""


EMPTY = ["", "NA", "N/A", "n/a", "#N/A", "NaN", "nan", "null", "NULL", "<NA>", "#NA", "?"]
POSITIVE = {"1", "yes", "true", "y", "t", "positive", "fraud", "default", "churn", "malignant", "approved"}
TARGET_NAME = re.compile(
    r"target|label|^y$|churn|default|fraud|got_|^is_|left_|price|sales?$|rentals|diagnosis|approved|outcome|survived",
    re.I,
)
ID_NAME = re.compile(r"(^|[_ ])(id|uuid|guid|index|row|key|number|no)$", re.I)
OTHER = "All others"


def read_table(name: str, raw: bytes, least: int = 200) -> pd.DataFrame:
    """CSV, Excel or Parquet to a clean DataFrame: numbers, dates, or text with None for empty."""
    if not raw.strip():
        raise DataError("The file is empty.")
    ext = Path(name).suffix.lower()
    try:
        if ext in {".parquet", ".pq"}:
            df = pd.read_parquet(io.BytesIO(raw))
        elif ext in {".xlsx", ".xlsm"}:
            df = pd.read_excel(io.BytesIO(raw), keep_default_na=False, na_values=EMPTY)
        elif ext in {".csv", ".tsv", ".txt", ""}:
            df = _read_text(raw)
        else:
            raise DataError(f"Files of type {ext} are not supported. Use CSV, Excel (.xlsx) or Parquet.")
    except DataError:
        raise
    except Exception as e:
        raise DataError("This file could not be read. Open it, save it again and retry.") from e
    return _tidy(df, least)


def _read_text(raw: bytes) -> pd.DataFrame:
    if b"\x00" in raw[:4096]:
        raise DataError("This does not look like a CSV file. Export your table as CSV and try again.")
    try:
        text = raw.decode("utf-8-sig")
    except UnicodeDecodeError:
        text = raw.decode("cp1252", errors="replace")
    header = re.sub(r'"[^"]*"', "", text.split("\n", 1)[0])
    sep = max(",;\t|", key=header.count)
    try:
        return pd.read_csv(io.StringIO(text), sep=sep, low_memory=False, keep_default_na=False, na_values=EMPTY)
    except (pd.errors.ParserError, pd.errors.EmptyDataError) as e:
        raise DataError("The rows do not line up with the header. Check for missing quotes or commas.") from e


def _tidy(df: pd.DataFrame, least: int) -> pd.DataFrame:
    df = df.copy()
    df.columns = [str(c).strip() or f"column_{i + 1}" for i, c in enumerate(df.columns)]
    dup = df.columns[df.columns.duplicated()]
    if len(dup):
        raise DataError(f"Two columns have the same name: {dup[0]}. Rename one of them.")
    df = df.dropna(axis=1, how="all").dropna(axis=0, how="all").reset_index(drop=True)
    if df.shape[1] < 2:
        raise DataError("The file needs at least two columns.")
    if df.shape[1] > MAX_COLUMNS:
        raise DataError(f"The file has {df.shape[1]} columns. The limit is {MAX_COLUMNS}.")
    if len(df) < least:
        raise DataError(f"The file has {len(df)} row{'' if len(df) == 1 else 's'}. At least {least} are needed.")
    for c in df.columns:
        s = df[c]
        if isinstance(s.dtype, pd.DatetimeTZDtype):
            df[c] = s.dt.tz_convert("UTC").dt.tz_localize(None)
        elif pd.api.types.is_bool_dtype(s):
            df[c] = s.map({True: "True", False: "False"}).astype(object).where(s.notna(), None)
        elif pd.api.types.is_numeric_dtype(s):
            df[c] = pd.to_numeric(s).astype("float64").replace([np.inf, -np.inf], np.nan)
        elif not pd.api.types.is_datetime64_any_dtype(s):
            text = s.astype(object).where(s.notna(), None)
            df[c] = text.map(lambda x: x if x is None else str(x).strip() or None).astype(object)
    return df


def is_number(s: pd.Series) -> bool:
    return pd.api.types.is_numeric_dtype(s)


def to_time(s: pd.Series) -> pd.Series:
    if pd.api.types.is_datetime64_any_dtype(s):
        return s
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        return pd.to_datetime(s, errors="coerce", format="mixed", utc=True).dt.tz_localize(None)


def is_time(s: pd.Series) -> bool:
    if pd.api.types.is_datetime64_any_dtype(s):
        return True
    if is_number(s):
        return False
    v = s.dropna().head(300)
    shape = r"\d{1,4}[-/. ]\w{1,9}[-/. ]\d{1,4}"
    return (
        len(v) > 0 and bool(v.str.contains(shape, regex=True).mean() > 0.9) and bool(to_time(v).notna().mean() > 0.95)
    )


def describe(df: pd.DataFrame) -> dict:
    """Everything the setup screen needs."""
    cols = []
    for c in df.columns:
        s, n = df[c], int(df[c].nunique())
        when = is_time(s)
        kind = "date" if when else "number" if is_number(s) else "text"
        top = [show(v) for v in s.value_counts().index[:20]] if 2 <= n <= 20 and not when else []
        usable, why = _usable(c, s, n, when)
        cols.append(
            {
                "name": c,
                "kind": kind,
                "unique": n,
                "missing_pct": round(float(s.isna().mean() * 100), 1),
                "can_be_target": bool((2 <= n <= 20 and not when) or (kind == "number" and n > 20)),
                "values": top,
                "use": usable,
                "why": why,
            }
        )
    head = df.head(5).astype(object).where(df.head(5).notna(), None)
    preview = [[None if v is None else show(v)[:60] for v in row] for row in head.itertuples(index=False)]
    able = [c for c in cols if c["can_be_target"]]
    ranked = sorted(able, key=lambda c: (not TARGET_NAME.search(c["name"]), c["unique"] != 2, -cols.index(c)))
    found = ranked and TARGET_NAME.search(ranked[0]["name"])
    return {
        "rows": len(df),
        "columns": cols,
        "preview": preview,
        "suggested": {
            "target": ranked[0]["name"] if found else None,
            "time": next((c["name"] for c in cols if c["kind"] == "date"), None),
        },
    }


def _usable(name: str, s: pd.Series, n: int, when: bool) -> tuple[bool, str]:
    """Can people and models learn something from this column?"""
    filled = int(s.notna().sum())
    if n < 2:
        return False, "Only one value"
    if when:
        return False, "A date"
    if is_number(s):
        return (False, "Looks like a row number") if ID_NAME.search(name) and n > 0.95 * filled else (True, "")
    if n > 50 and (n > 0.5 * filled or s.dropna().str.len().mean() > 60):
        return False, "Looks like an ID or free text"
    return True, ""


def show(v: object) -> str:
    """A value the way a person would write it."""
    if isinstance(v, pd.Timestamp):
        return str(v.date())
    if isinstance(v, (int, float, np.number)):
        v = float(v)
        if v.is_integer() and abs(v) < 1e12:
            return f"{int(v):,}" if abs(v) >= 10_000 else str(int(v))
        if abs(v) >= 1000:
            return f"{v:,.0f}" if abs(v) >= 10_000 else f"{v:.0f}"
        return f"{v:.3g}" if v == 0 or abs(v) >= 0.001 else f"{v:.6f}".rstrip("0")
    return str(v)


class Encoder:
    """Numbers stay numbers. Text values are put in order, from the lowest average result to the highest.

    With that order, one question ("is it one of these?") can split a text column just like a number. The order is
    learned from the training rows only. Rare values share one place.
    """

    def __init__(self, most: int = 40):
        self.most = most
        self.levels: dict[str, list[str]] = {}
        self.names: list[str] = []
        self._place: dict[str, dict[str, int]] = {}

    def fit(self, X: pd.DataFrame, y: np.ndarray) -> Encoder:
        self.names = list(X)
        mean, pull = float(np.mean(y)), 20
        for c in X:
            if is_number(X[c]):
                continue
            count = X[c].value_counts()
            common = count[count >= max(10, 0.003 * len(X))].index[: self.most]
            v = X[c].where(X[c].isin(common) | X[c].isna(), OTHER)
            g = pd.Series(y, index=X.index).groupby(v.to_numpy(dtype=object)).agg(["sum", "size"])
            rate = (g["sum"] + pull * mean) / (g["size"] + pull)
            self.levels[c] = [str(k) for k in rate.sort_values(kind="stable").index]
            if OTHER not in self.levels[c]:
                # A value that was never seen gets the most ordinary place.
                spot = int((rate.sort_values() < mean).sum())
                self.levels[c].insert(spot, OTHER)
            self._place[c] = {k: i for i, k in enumerate(self.levels[c])}
        return self

    def transform(self, X: pd.DataFrame) -> np.ndarray:
        out = np.empty((len(X), len(self.names)))
        for j, c in enumerate(self.names):
            if c in self.levels:
                place = self._place[c]
                rest = place[OTHER]
                out[:, j] = [np.nan if v is None or v != v else place.get(v, rest) for v in X[c]]
            else:
                out[:, j] = X[c].to_numpy(dtype=float)
        return out


@dataclass
class Table:
    """Training and test rows, ready for every model."""

    task: str
    answer: str  # what a high score means
    X_train: pd.DataFrame
    X_test: pd.DataFrame
    y_train: np.ndarray
    y_test: np.ndarray
    split: str
    rows: int
    notes: list[str] = field(default_factory=list)


def build(df: pd.DataFrame, target: str, features: list[str], positive: str | None, time: str | None) -> Table:
    for c in [target, *features, *([time] if time else [])]:
        if c not in df.columns:
            raise DataError(f"The column '{c}' is not in this file.")
    features = [c for c in features if c not in {target, time}]
    if not features:
        raise DataError("Choose at least one feature.")
    notes = []
    y, task, answer = _target(df[target], positive)
    ok = y.notna()
    if (~ok).any():
        notes.append(f"{int((~ok).sum()):,} rows without a result were left out.")
    X, y = df.loc[ok, features], y[ok]
    r = np.random.default_rng(SEED)
    if time:
        t = to_time(df.loc[ok, time])
        keep = t.notna()
        X, y, t = X[keep], y[keep], t[keep]
        order = t.sort_values(kind="stable").index
        cut = int(len(order) * 0.75)
        train, test = order[:cut], order[cut:]
        split = f"The test uses the newest quarter of the rows, from {t[test[0]].date()} on."
    else:
        mixed = r.permutation(X.index.to_numpy())
        cut = int(len(mixed) * 0.75)
        train, test = mixed[:cut], mixed[cut:]
        split = "The test uses a random quarter of the rows."
    total = len(X)
    if len(train) > TRAIN_ROWS:
        train = np.sort(r.choice(train, TRAIN_ROWS, replace=False))
    if len(test) > TEST_ROWS:
        test = np.sort(r.choice(test, TEST_ROWS, replace=False))
    a, b = y[train].to_numpy(float), y[test].to_numpy(float)
    if task == "binary" and min(a.sum(), len(a) - a.sum(), b.sum(), len(b) - b.sum()) < 10:
        raise DataError(
            f"There are too few rows with and without '{answer}'. Both need at least 10 in training and test."
        )
    X1, X2 = X.loc[train].reset_index(drop=True), X.loc[test].reset_index(drop=True)
    flat = [c for c in X1 if X1[c].nunique(dropna=False) < 2]
    if flat:
        X1, X2 = X1.drop(columns=flat), X2.drop(columns=flat)
        notes.append(f"Left out, because they never change in training: {', '.join(flat)}.")
    if not X1.shape[1]:
        raise DataError("None of the chosen features changes in the training rows.")
    return Table(task, answer, X1, X2, a, b, split, total, notes)


def _target(s: pd.Series, positive: str | None) -> tuple[pd.Series, str, str]:
    n = s.nunique()
    if n < 2:
        raise DataError(f"'{s.name}' has only one value, so there is nothing to predict.")
    if is_number(s) and n > 20 and positive is None:
        return s.astype(float), "regression", str(s.name)
    values = list(s.dropna().unique())
    if n > 20 and positive is None:
        raise DataError(
            f"'{s.name}' has {n} different text values. Choose a target with at most 20 classes, or a number."
        )
    if positive is not None:
        pick = next((v for v in values if show(v) == positive), None)
        if pick is None:
            raise DataError(f"'{positive}' is not a value of '{s.name}'.")
    else:
        named = [v for v in values if show(v).lower() in POSITIVE]
        pick = named[0] if len(named) == 1 else s.value_counts().index[-1] if n > 2 else sorted(values, key=str)[1]
    return (s == pick).astype(float).where(s.notna()), "binary", show(pick)
