"""Run studies in the background and keep files tidy."""

from __future__ import annotations

import datetime as dt
import logging
import secrets
from concurrent.futures import ThreadPoolExecutor
from functools import lru_cache
from pathlib import Path

import joblib
import pandas as pd
from sqlalchemy import delete, select, update

from .config import GUEST_DAYS, STORAGE
from .db import Dataset, Login, SessionLocal, Study, User, now
from .engine.data import DataError
from .engine.study import run_study

log = logging.getLogger("glassbox")
FILES = STORAGE / "files"
FILES.mkdir(parents=True, exist_ok=True)
_pool: ThreadPoolExecutor | None = None


def open_pool() -> None:
    global _pool
    _pool = ThreadPoolExecutor(max_workers=2, thread_name_prefix="study")


def close_pool() -> None:
    if _pool:
        _pool.shutdown(wait=False, cancel_futures=True)


def new_id() -> str:
    return secrets.token_hex(8)


def file_of(dataset_id: str) -> Path:
    return FILES / f"{dataset_id}.parquet"


def load(dataset_id: str) -> pd.DataFrame:
    f = file_of(dataset_id)
    if not f.exists():
        raise DataError("The file behind this study is gone. Upload it again.")
    df = pd.read_parquet(f)
    for c in df.columns:
        if not pd.api.types.is_numeric_dtype(df[c]) and not pd.api.types.is_datetime64_any_dtype(df[c]):
            df[c] = df[c].astype(object).where(df[c].notna(), None)
    return df


def start(study_id: str) -> None:
    assert _pool, "the server has not started"
    _pool.submit(_run, study_id)


def _run(study_id: str) -> None:
    def save(**values) -> None:
        with SessionLocal() as db:
            db.execute(update(Study).where(Study.id == study_id).values(**values))
            db.commit()

    with SessionLocal() as db:
        s = db.get(Study, study_id)
        if not s:
            return
        dataset_id, setup = s.dataset_id, s.setup
    try:
        report, bundle = run_study(
            load(dataset_id),
            setup["target"],
            setup["features"],
            setup.get("positive"),
            setup.get("time"),
            lambda p, text: save(progress=p, step=text),
        )
        joblib.dump(bundle, bundle_of(study_id), compress=3)
        pick = next(m for m in report["models"] if m["id"] == report["advice"]["model"])
        summary = {
            "target": report["target"],
            "answer": report["answer"],
            "task": report["task"],
            "metric": report["metric"],
            "rows": report["rows"],
            "features": len(report["features"]),
            "title": report["advice"]["title"],
            "worth": report["advice"]["worth"],
            "pick": pick["name"],
            "times": report["advice"]["times"],
            "models": [
                {k: m[k] for k in ("id", "name", "score", "loss", "clarity", "steps")} for m in report["models"]
            ],
            "main": [[x["name"], x["shap"]] for x in report["looks"][:5]],
        }
        save(status="done", progress=100, step="Finished", result=report, summary=summary, points=None)
    except DataError as e:
        save(status="failed", step=str(e)[:200])
    except Exception:
        log.exception("Study %s failed", study_id)
        save(
            status="failed",
            step="Something in this file could not be processed. Check the target and the features, then run it again.",
        )


def bundle_of(study_id: str) -> Path:
    """The trained models of a study. Only files that this app wrote itself are ever opened."""
    return FILES / f"{study_id}.joblib"


@lru_cache(maxsize=4)
def _open(study_id: str, changed: float) -> dict:
    return joblib.load(bundle_of(study_id))


def bundle(study_id: str) -> dict:
    f = bundle_of(study_id)
    if not f.exists():
        raise DataError("The trained models of this study are gone. Run it again.")
    return _open(study_id, f.stat().st_mtime)


def drop_study(study_id: str) -> None:
    bundle_of(study_id).unlink(missing_ok=True)


def drop_dataset(dataset_id: str) -> None:
    file_of(dataset_id).unlink(missing_ok=True)


def tidy_up() -> None:
    """On start: close interrupted studies, remove old guests, expired logins and unused files."""
    with SessionLocal() as db:
        db.execute(
            update(Study)
            .where(Study.status == "running")
            .values(status="failed", step="The server stopped during this study. Run it again.")
        )
        db.execute(delete(Login).where(Login.expires < now()))
        db.execute(delete(User).where(User.is_guest, User.created < now() - dt.timedelta(days=GUEST_DAYS)))
        used = select(Study.dataset_id)
        db.execute(delete(Dataset).where(Dataset.id.not_in(used), Dataset.created < now() - dt.timedelta(days=1)))
        db.commit()
        known = set(db.scalars(select(Dataset.id)))
        studies = set(db.scalars(select(Study.id)))
    for f in FILES.glob("*.joblib"):
        if f.stem not in studies:
            f.unlink(missing_ok=True)
    for f in FILES.glob("*.parquet"):
        if f.stem not in known:
            f.unlink(missing_ok=True)
