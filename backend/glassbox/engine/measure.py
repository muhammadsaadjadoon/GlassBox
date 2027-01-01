"""Honest numbers: scores with ranges, permutation importance, and how stable an explanation is."""

from __future__ import annotations

from collections.abc import Callable

import numpy as np
from scipy.stats import rankdata, spearmanr

from ..config import SEED


def auc(y: np.ndarray, p: np.ndarray, weight: np.ndarray | None = None) -> float:
    """Area under the ROC curve. `weight` holds how often each row was drawn, which makes bootstrapping fast."""
    w = np.ones(len(y)) if weight is None else weight
    order = np.argsort(p, kind="stable")
    y, w, p = y[order], w[order], p[order]
    group = np.r_[True, p[1:] != p[:-1]].cumsum() - 1
    neg, pos = np.bincount(group, w * (y == 0)), np.bincount(group, w * (y == 1))
    below = neg.cumsum() - neg / 2
    total = pos.sum() * neg.sum()
    return float((pos * below).sum() / total) if total > 0 else float("nan")


def score(task: str, y: np.ndarray, p: np.ndarray, weight: np.ndarray | None = None) -> float:
    """AUC for yes or no, R² for numbers. Higher is better for both."""
    if task == "binary":
        return auc(y, p, weight)
    w = np.ones(len(y)) if weight is None else weight
    mean = np.average(y, weights=w)
    return float(1 - (w * (y - p) ** 2).sum() / max((w * (y - mean) ** 2).sum(), 1e-12))


def error(task: str, y: np.ndarray, p: np.ndarray) -> float:
    """A second view: the typical miss for numbers, the Brier score for chances."""
    return float(np.abs(y - p).mean()) if task == "regression" else float(((y - p) ** 2).mean())


def draws(n: int, times: int = 200) -> np.ndarray:
    """Bootstrap weights: how often each row is drawn in each round."""
    r = np.random.default_rng(SEED)
    return np.stack([np.bincount(r.integers(0, n, n), minlength=n) for _ in range(times)]).astype(float)


def interval(v: np.ndarray) -> tuple[float, float]:
    v = np.asarray(v, float)
    v = v[~np.isnan(v)]
    return float(np.quantile(v, 0.025)), float(np.quantile(v, 0.975))


def permutation(
    task: str,
    predict: Callable[[np.ndarray], np.ndarray],
    X: np.ndarray,
    y: np.ndarray,
    groups: list[list[int]],
    times: int = 8,
) -> tuple[np.ndarray, np.ndarray]:
    """What the score loses when a column, or a group of columns, is shuffled. Mean and spread over the repeats."""
    r = np.random.default_rng(SEED)
    base, out = score(task, y, predict(X)), np.zeros((len(groups), times))
    for g, cols in enumerate(groups):
        for t in range(times):
            Z = X.copy()
            Z[:, cols] = Z[np.ix_(r.permutation(len(X)), cols)]
            out[g, t] = base - score(task, y, predict(Z))
    return out.mean(axis=1), out.std(axis=1)


def relatives(X: np.ndarray, limit: float = 0.7) -> list[list[int]]:
    """Groups of columns that move together. Shuffling only one of them would hide how much the group matters."""
    k = X.shape[1]
    Z = np.column_stack(
        [rankdata(np.where(np.isnan(v), np.nanmedian(v) if (~np.isnan(v)).any() else 0, v)) for v in X.T]
    )
    sd = Z.std(axis=0)
    c = np.corrcoef(Z.T) if k > 1 else np.ones((1, 1))
    home = list(range(k))
    for i in range(k):
        for j in range(i + 1, k):
            if sd[i] > 0 and sd[j] > 0 and abs(c[i, j]) >= limit and home[i] != home[j]:
                old, new = home[j], home[i]
                home = [new if h == old else h for h in home]
    return [[i for i in range(k) if home[i] == h] for h in dict.fromkeys(home)]


def agreement(tables: list[np.ndarray]) -> float:
    """Do explanations from different samples put the features in the same order? 1 means always."""
    r = [spearmanr(tables[i], tables[j]).statistic for i in range(len(tables)) for j in range(i)]
    return float(np.nanmean(r)) if len(r) and not np.all(np.isnan(r)) else 1.0
