"""One study: train the black box, open it, build four readable models, and weigh them against each other."""

from __future__ import annotations

from collections.abc import Callable

import numpy as np
import pandas as pd
from sklearn.ensemble import HistGradientBoostingClassifier, HistGradientBoostingRegressor

from ..config import SEED, SHAP_ROWS
from . import glass
from .data import DataError, Encoder, build, show
from .measure import agreement, draws, error, interval, permutation, relatives, score
from .shapley import Explainer

Progress = Callable[[int, str], None]
GLASS = ("curves", "scorecard", "tree", "linear")
NAMES = {
    "black": "Black box",
    "curves": "Curves",
    "scorecard": "Scorecard",
    "tree": "Decision tree",
    "linear": "Linear model",
}


def fit_black(task: str, X: np.ndarray, y: np.ndarray):
    """Boosted trees with many deep trees: strong, and far too big to read."""
    kind = HistGradientBoostingRegressor if task == "regression" else HistGradientBoostingClassifier
    return kind(
        max_iter=250,
        learning_rate=0.06,
        max_depth=6,
        max_leaf_nodes=31,
        min_samples_leaf=max(5, min(20, len(X) // 40)),
        early_stopping=len(X) >= 1500,
        validation_fraction=0.15,
        n_iter_no_change=20,
        random_state=SEED,
    ).fit(X, y)


def chance(model, X: np.ndarray) -> np.ndarray:
    return model.predict_proba(X)[:, 1] if hasattr(model, "predict_proba") else model.predict(X)


def fit_glass(task: str, X: np.ndarray, y: np.ndarray, enc: Encoder) -> dict[str, dict]:
    curves = glass.fit_curves(task, X, y, enc)
    return {
        "curves": curves,
        "scorecard": glass.fit_scorecard(task, X, y, enc, curves),
        "tree": glass.fit_tree(task, X, y, enc),
        "linear": glass.fit_linear(task, X, y, enc),
    }


def run_study(
    df: pd.DataFrame,
    target: str,
    features: list[str],
    positive: str | None = None,
    time: str | None = None,
    progress: Progress = lambda p, t: None,
) -> tuple[dict, dict]:
    """Returns the report, and everything that is needed later to explain single rows."""
    progress(2, "Reading your table")
    d = build(df, target, features, positive, time)
    enc = Encoder().fit(d.X_train, d.y_train)
    A, B, ya, yb = enc.transform(d.X_train), enc.transform(d.X_test), d.y_train, d.y_test
    r = np.random.default_rng(SEED)

    progress(6, "Training the black box")
    black = fit_black(d.task, A, ya)
    progress(20, "Building four models people can read")
    recipes = fit_glass(d.task, A, ya, enc)
    said = {"black": chance(black, B), **{k: glass.predict(recipes[k], B) for k in GLASS}}

    progress(32, "Sharing every prediction between the features")
    ex = Explainer(black, A.shape[1])
    some = np.sort(r.choice(len(B), min(SHAP_ROWS, len(B)), replace=False))
    phi = ex.values(B[some])
    few = some[: min(400, len(some))]
    pair = ex.interactions(B[few])
    whole = phi[: len(few)].sum(axis=1)
    alone = np.einsum("nii->n", pair)
    exact = float(np.clip(1 - np.var(whole - alone) / max(np.var(whole), 1e-12), 0, 1))

    progress(48, "Shuffling one feature after the other")
    test = some
    each = [[j] for j in range(B.shape[1])]
    family = [g for g in relatives(A[: min(len(A), 5000)]) if len(g) > 1]
    lost, spread = permutation(d.task, lambda Z: chance(black, Z), B[test], yb[test], [*each, *family])

    progress(60, "Checking if the explanations hold")
    order = _stability(d.task, A, ya, enc, r, lambda f: progress(60 + int(25 * f), "Checking if the explanations hold"))

    progress(87, "Weighing accuracy against clarity")
    models = _models(d.task, yb, said, recipes, A, ex.steps(B[few]), exact, order)
    weight = np.abs(phi).mean(axis=0)
    looks = _looks(enc, weight, lost, spread, family, recipes["curves"])
    advice = advise(d.task, models, looks)
    progress(93, "Looking for weak spots")
    top = np.argsort(-weight)
    report = {
        "target": target,
        "answer": d.answer,
        "task": d.task,
        "metric": "auc" if d.task == "binary" else "r2",
        "rows": d.rows,
        "train_rows": len(A),
        "test_rows": len(B),
        "split": d.split,
        "notes": d.notes,
        "level": float(ya.mean()),
        "features": [_feature(enc, d.X_train, c, j) for j, c in enumerate(enc.names)],
        "models": models,
        "recipes": recipes,
        "looks": looks,
        "base": ex.base,
        "swarm": [_swarm(enc, phi, B[some], int(j), r) for j in top[:12]],
        "depends": [_depends(enc, phi, pair, B, some, few, int(j), recipes["curves"], r) for j in top[:10]],
        "pairs": _pairs(enc, pair, top[:8]),
        "family": [[enc.names[j] for j in g] for g in family],
        "weak": _weak(d.task, enc, B, yb, said["black"], said[advice["model"]], advice["model"]),
        "honest": {k: _honest(d.task, yb, said[k]) for k in said},
        "advice": advice,
    }
    limit = _limits(d.task, yb, said)
    bundle = {
        "task": d.task,
        "enc": enc,
        "black": black,
        "recipes": recipes,
        "A": A.astype("float32"),
        "ya": ya,
        "B": B,
        "yb": yb,
        "rows": d.X_test,
        "said": said,
        "limit": limit,
    }
    report["cases"] = _cases(d, said, limit)
    report["limit"] = limit
    report["example"] = explain(bundle, row=report["cases"][0]["row"])
    return plain(report), bundle


def plain(v: object) -> object:
    """NumPy values to ordinary Python ones, so the report can be stored as JSON."""
    if isinstance(v, dict):
        return {k: plain(x) for k, x in v.items()}
    if isinstance(v, (list, tuple)):
        return [plain(x) for x in v]
    return v.item() if isinstance(v, np.generic) else v


# The balance --------------------------------------------------------------------------------


def _stability(
    task: str,
    A: np.ndarray,
    ya: np.ndarray,
    enc: Encoder,
    r: np.random.Generator,
    tick: Callable[[float], None],
    times: int = 5,
) -> dict[str, float]:
    """Train everything again on new samples. Do the explanations name the same features in the same order?"""
    n, seen = min(len(A), 8000), {k: [] for k in ("black", *GLASS)}
    probe = A[r.choice(len(A), min(300, len(A)), replace=False)]
    for t in range(times):
        i = r.choice(len(A), n, replace=True)
        if task == "binary" and min(ya[i].sum(), n - ya[i].sum()) < 5:
            continue
        seen["black"].append(np.abs(Explainer(fit_black(task, A[i], ya[i]), A.shape[1]).values(probe)).mean(axis=0))
        for k, recipe in fit_glass(task, A[i], ya[i], enc).items():
            w = np.zeros(A.shape[1])
            for f in recipe["features"]:
                w[f["at"]] = f["weight"]
            seen[k].append(w)
        tick((t + 1) / times)
    return {k: max(0.0, agreement(v)) if len(v) > 1 else 1.0 for k, v in seen.items()}


def _models(
    task: str,
    y: np.ndarray,
    said: dict[str, np.ndarray],
    recipes: dict[str, dict],
    A: np.ndarray,
    questions: float,
    exact: float,
    order: dict[str, float],
) -> list[dict]:
    """Every model with its score, its loss against the black box, and its clarity.

    Clarity is the plain average of three numbers from 0 to 100:
    short  - how few things you look up to follow one answer, on a log scale from the black box (0) to one (100)
    exact  - how much of the answer the explanation covers
    steady - how well the order of the features survives a new sample
    """
    W = draws(len(y))
    first = np.array([score(task, y, said["black"], w) for w in W])
    top = score(task, y, said["black"])
    ranks = pd.Series(said["black"]).rank()
    out = []
    for k, p in said.items():
        v = first if k == "black" else np.array([score(task, y, p, w) for w in W])
        s, (low, high) = score(task, y, p), interval(v)
        lost = interval(v - first) if k != "black" else (0.0, 0.0)
        look = questions if k == "black" else max(1.0, glass.steps(recipes[k], A))
        short = float(np.clip(1 - np.log(look) / np.log(max(questions, 2)), 0, 1))
        ex = exact if k == "black" else 1.0
        out.append(
            {
                "id": k,
                "name": NAMES[k],
                "score": round(s, 4),
                "low": round(low, 4),
                "high": round(high, 4),
                "loss": round(s - top, 4),
                "loss_low": round(lost[0], 4),
                "loss_high": round(lost[1], 4),
                "error": float(f"{error(task, y, p):.5g}"),
                "steps": round(look, 1),
                "size": None if k == "black" else glass.size(recipes[k]),
                "features": None if k == "black" else len(recipes[k]["features"]),
                "short": round(100 * short),
                "exact": round(100 * ex),
                "steady": round(100 * order[k]),
                "clarity": round(100 * (short + ex + order[k]) / 3),
                "agree": 1.0 if k == "black" else round(float(ranks.corr(pd.Series(p).rank())), 3),
            }
        )
    return out


def advise(task: str, models: list[dict], looks: list[dict], allowed: float | None = None) -> dict:
    """The clearest model that costs no more than the allowed loss. If none is good enough, the most accurate one."""
    allowed = allowed if allowed is not None else 0.01 if task == "binary" else 0.02
    unit = "AUC" if task == "binary" else "R²"
    rest = [m for m in models if m["id"] != "black"]
    fine = [m for m in rest if -m["loss"] <= allowed]
    best = max(fine, key=lambda m: (m["clarity"], m["score"])) if fine else max(rest, key=lambda m: m["score"])
    black = models[0]
    times = black["steps"] / best["steps"]
    look = f"{best['steps']:.0f} look-ups instead of {black['steps']:,.0f} questions for one answer"
    if best["loss"] >= 0:
        text = f"It is at least as good as the black box on the test rows, with {look}."
    elif best["loss_high"] >= 0:
        text = f"It scores {-best['loss']:.3f} {unit} less, which could be chance, with {look}."
    else:
        text = f"It costs {-best['loss']:.3f} {unit}, and you get {look}."
    title = f"Use the {best['name'].lower()}" if fine else "The black box earns its keep"
    if not fine:
        doubt = ", though that could still be chance" if best["loss_high"] >= 0 else ""
        text = f"The best readable model, the {best['name'].lower()}, costs {-best['loss']:.3f} {unit}{doubt}. In return you get {look}."
    main = [x["name"] for x in looks[:3]]
    return {
        "model": best["id"],
        "worth": bool(fine),
        "allowed": allowed,
        "title": title,
        "text": text,
        "times": round(times),
        "main": main,
    }


# What the black box looks at --------------------------------------------------------------------


def _feature(enc: Encoder, X: pd.DataFrame, c: str, j: int) -> dict:
    """What the form needs to ask for this feature."""
    s = X[c]
    out = {"name": c, "at": j, "empty": bool(s.isna().any())}
    if c in enc.levels:
        common = s.dropna().value_counts()
        return {**out, "kind": "text", "levels": enc.levels[c], "usual": str(common.index[0])}
    v = s.dropna()
    low, mid, high = v.quantile([0.01, 0.5, 0.99])
    whole = bool((v % 1 == 0).all())
    return {
        **out,
        "kind": "number",
        "low": float(low),
        "usual": float(v.median() if not whole else v.round().mode()[0] if v.nunique() < 12 else round(mid)),
        "high": float(high if high > low else low + 1),
        "whole": whole,
        "only": sorted(float(x) for x in v.unique()) if v.nunique() <= 6 else None,
    }


def _looks(
    enc: Encoder, weight: np.ndarray, lost: np.ndarray, spread: np.ndarray, family: list[list[int]], curves: dict
) -> list[dict]:
    k = len(weight)
    a, b = (-weight).argsort().argsort(), (-lost[:k]).argsort().argsort()
    own = {f["at"]: f["weight"] for f in curves["features"]}
    out = []
    for j in range(k):
        home = next((g for g, cols in enumerate(family) if j in cols), None)
        out.append(
            {
                "name": enc.names[j],
                "shap": round(float(weight[j]), 5),
                "shap_rank": int(a[j]) + 1,
                "lost": round(float(lost[j]), 5),
                "lost_sd": round(float(spread[j]), 5),
                "lost_rank": int(b[j]) + 1,
                "curve": round(own.get(j, 0.0), 5),
                "with": [enc.names[i] for i in family[home] if i != j] if home is not None else [],
                "lost_with": round(float(lost[k + home]), 5) if home is not None else None,
            }
        )
    return sorted(out, key=lambda x: x["shap_rank"])


def _place(v: np.ndarray) -> np.ndarray:
    """Values as a place between 0 (lowest) and 1 (highest), -1 for empty."""
    s = pd.Series(v)
    p = (s.rank(method="average") - 1) / max(s.notna().sum() - 1, 1)
    return p.fillna(-1).to_numpy()


def _swarm(enc: Encoder, phi: np.ndarray, X: np.ndarray, j: int, r: np.random.Generator) -> dict:
    place = _place(X[:, j])
    i = r.choice(len(phi), min(260, len(phi)), replace=False)
    return {"name": enc.names[j], "points": [[round(float(phi[k, j]), 4), round(float(place[k]), 2)] for k in i]}


def _depends(
    enc: Encoder,
    phi: np.ndarray,
    pair: np.ndarray,
    B: np.ndarray,
    some: np.ndarray,
    few: np.ndarray,
    j: int,
    curves: dict,
    r: np.random.Generator,
) -> dict:
    """Value of the feature against its SHAP value, coloured by the feature it works with most."""
    name, x = enc.names[j], B[some, j]
    force = np.abs(pair[:, j, :]).mean(axis=0)
    force[j] = 0
    mate = int(force.argmax())
    i = r.choice(len(some), min(320, len(some)), replace=False)
    tint = _place(B[some, mate])
    mine = next((f for f in curves["features"] if f["at"] == j), None)
    points = [
        [None if np.isnan(x[k]) else float(f"{x[k]:.5g}"), round(float(phi[k, j]), 4), round(float(tint[k]), 2)]
        for k in i
    ]
    return {
        "name": name,
        "levels": enc.levels.get(name),
        "mate": enc.names[mate] if force[mate] > 0 else None,
        "mate_force": round(float(2 * force[mate]), 4),
        "points": points,
        "curve": None if mine is None else {"edges": mine["edges"], "values": [round(v, 5) for v in mine["values"]]},
    }


def _pairs(enc: Encoder, pair: np.ndarray, top: np.ndarray) -> dict:
    """Average size of each pair. The diagonal is what a feature does alone."""
    m = np.abs(pair).mean(axis=0)
    full = m * 2
    np.fill_diagonal(full, np.diag(m))
    return {"names": [enc.names[j] for j in top], "force": [[round(float(full[i, j]), 5) for j in top] for i in top]}


# Where the readable model is weaker ---------------------------------------------------------------


def _miss(task: str, y: np.ndarray, p: np.ndarray) -> np.ndarray:
    if task == "regression":
        return np.abs(y - p)
    p = np.clip(p, 1e-4, 1 - 1e-4)
    return -(y * np.log(p) + (1 - y) * np.log(1 - p))


def _weak(
    task: str, enc: Encoder, B: np.ndarray, y: np.ndarray, a: np.ndarray, b: np.ndarray, model: str
) -> list[dict]:
    """Groups of rows in which the readable model misses more than the black box, beyond chance."""
    usual = _miss(task, y, a)
    gap, out = _miss(task, y, b) - usual, []
    for j, c in enumerate(enc.names):
        v = B[:, j]
        edges = (
            [float(i) for i in range(len(enc.levels[c]) - 1)]
            if c in enc.levels
            else sorted(set(np.quantile(v[~np.isnan(v)], [0.2, 0.4, 0.6, 0.8]).tolist()))
            if (~np.isnan(v)).any()
            else []
        )
        names = glass.groups(enc, j, edges)
        spot = np.where(np.isnan(v), -1, np.searchsorted(edges, np.nan_to_num(v), side="left"))
        for k, name in enumerate(names):
            at = spot == k
            n = int(at.sum())
            if n < max(50, 0.02 * len(B)) or not name:
                continue
            mean, se = float(gap[at].mean()), float(gap[at].std() / np.sqrt(n))
            if mean > 3 * se and mean > 0.05 * usual.mean():
                real, said = float(y[at].mean()), [float(a[at].mean()), float(b[at].mean())]
                out.append(
                    {
                        "feature": c,
                        "group": name[:80],
                        "rows": n,
                        "gap": round(mean, 5),
                        "real": real,
                        "black": said[0],
                        "glass": said[1],
                    }
                )
    return sorted(out, key=lambda x: -x["gap"] * x["rows"])[:6]


def _honest(task: str, y: np.ndarray, p: np.ndarray, bins: int = 8) -> list[list[float]]:
    """Average prediction against the real average in groups of equal size."""
    order = np.argsort(p, kind="stable")
    return [
        [float(f"{p[i].mean():.5g}"), float(f"{y[i].mean():.5g}"), len(i)]
        for i in np.array_split(order, bins)
        if len(i)
    ]


# Single rows ------------------------------------------------------------------------------------------


def _limits(task: str, y: np.ndarray, said: dict[str, np.ndarray]) -> dict[str, float] | None:
    """The chance from which each model says yes, set so that every model says yes equally often."""
    if task == "regression":
        return None
    return {k: float(np.quantile(p, 1 - y.mean())) for k, p in said.items()}


def _cases(d, said: dict[str, np.ndarray], limit: dict[str, float] | None) -> list[dict]:
    """Rows worth a look: clear ones, close ones, and the ones where the models disagree."""
    p, q = said["black"], said["scorecard"]
    gap = pd.Series(q).rank(pct=True) - pd.Series(p).rank(pct=True)
    wrong = np.abs(d.y_test - p)
    middle = np.abs(p - (limit["black"] if limit else np.median(p)))
    picks = [
        ("A high answer", np.argsort(-p)[len(p) // 200 : len(p) // 200 + 4]),
        ("A close call", np.argsort(middle)[:4]),
        ("A low answer", np.argsort(p)[len(p) // 200 : len(p) // 200 + 4]),
        ("The models disagree", np.argsort(-np.abs(gap.to_numpy()))[:4]),
        ("The black box was wrong", np.argsort(-wrong)[:4]),
    ]
    out, used = [], set()
    for turn in range(4):
        for why, rows in picks:
            if turn < len(rows) and int(rows[turn]) not in used:
                i = int(rows[turn])
                used.add(i)
                out.append({"row": i, "why": why, "real": float(d.y_test[i]), "said": float(p[i])})
    return out


def read_row(bundle: dict, values: dict) -> np.ndarray:
    """A row from the form, in the format of the models."""
    enc: Encoder = bundle["enc"]
    row = {}
    for c in enc.names:
        v = values.get(c)
        if v is None or v == "":
            row[c] = [None if c in enc.levels else np.nan]
        elif c in enc.levels:
            row[c] = [str(v)]
        else:
            try:
                row[c] = [float(v)]
            except (TypeError, ValueError) as e:
                raise DataError(f"'{c}' needs a number.") from e
            if not np.isfinite(row[c][0]):
                raise DataError(f"'{c}' needs a normal number.")
    return enc.transform(pd.DataFrame(row))


def explain(bundle: dict, row: int | None = None, values: dict | None = None) -> dict:
    """Why did each model answer like this?"""
    enc: Encoder = bundle["enc"]
    if row is not None:
        if not 0 <= row < len(bundle["B"]):
            raise DataError("This row does not exist.")
        x = bundle["B"][row : row + 1]
        shown = {c: _plain(bundle["rows"][c].iloc[row]) for c in enc.names}
    else:
        x = read_row(bundle, values or {})
        shown = {c: _plain((values or {}).get(c)) for c in enc.names}
    ex = Explainer(bundle["black"], len(enc.names))
    phi = ex.values(x)[0]
    out = {
        "row": row,
        "values": shown,
        "real": float(bundle["yb"][row]) if row is not None else None,
        "base": ex.base,
        "black": {
            "said": float(chance(bundle["black"], x)[0]),
            "parts": {c: float(phi[j]) for j, c in enumerate(enc.names)},
        },
        "glass": {},
        "changes": _changes(bundle, x),
    }
    for k, recipe in bundle["recipes"].items():
        one = {"said": float(glass.predict(recipe, x)[0])}
        if recipe["kind"] == "sum":
            p = glass.parts(recipe, x)[0]
            one["parts"] = {f["name"]: float(p[f["at"]]) for f in recipe["features"]}
        else:
            one["path"] = _path(recipe["root"], x[0])
        out["glass"][k] = one
    return out


def _plain(v: object) -> str | float | None:
    if v is None or (isinstance(v, (float, np.floating)) and np.isnan(v)):
        return None
    return float(v) if isinstance(v, (int, float, np.number)) else str(v)


def _path(n: dict, x: np.ndarray) -> list[dict]:
    out = []
    while "value" not in n:
        v = x[n["at"]]
        left = bool(n["empty_left"]) if np.isnan(v) else v <= n["cut"]
        nxt = n["left"] if left else n["right"]
        out.append(
            {
                "name": n["name"],
                "answer": n["yes"] if left else n["no"],
                "left": left,
                "before": n["mean"],
                "after": nxt["mean"],
            }
        )
        n = nxt
    return out


def _changes(bundle: dict, x: np.ndarray) -> list[dict]:
    """What would move the black box most, if only one thing were different?"""
    enc, A = bundle["enc"], bundle["A"]
    rows, what = [], []
    for j, c in enumerate(enc.names):
        if c in enc.levels:
            options = [(float(i), v) for i, v in enumerate(enc.levels[c]) if i != x[0, j]]
        else:
            v = A[:, j][~np.isnan(A[:, j])]
            options = [
                (float(q), show(float(q)))
                for q in dict.fromkeys(np.quantile(v, [0.05, 0.25, 0.5, 0.75, 0.95]).tolist())
            ]
        for value, name in options:
            z = x[0].copy()
            z[j] = value
            rows.append(z)
            what.append((c, name))
    now = float(chance(bundle["black"], x)[0])
    p = chance(bundle["black"], np.array(rows))
    best: dict[tuple[str, bool], tuple[float, str]] = {}
    for (c, name), v in zip(what, p):
        key = (c, v > now)
        if key not in best or abs(v - now) > abs(best[key][0] - now):
            best[key] = (float(v), name)
    found = [{"feature": c, "to": name, "said": v} for (c, _), (v, name) in best.items()]
    return sorted(found, key=lambda f: -abs(f["said"] - now))[:6]


# A scorecard that people changed -----------------------------------------------------------------------


def edit(bundle: dict, report: dict, points: dict[str, dict]) -> dict:
    """Apply the user's points, translate them into chances again, and measure what the change costs."""
    card = bundle["recipes"]["scorecard"]
    features = []
    for f in card["features"]:
        new = points.get(f["name"])
        if new is None:
            features.append(f)
            continue
        v, e = new.get("values"), new.get("empty", f["empty"])
        if (
            not isinstance(v, list)
            or len(v) != len(f["values"])
            or not all(isinstance(k, (int, float)) and 0 <= k <= 200 for k in [*v, e])
        ):
            raise DataError(f"'{f['name']}' needs {len(f['values'])} whole numbers between 0 and 200.")
        features.append({**f, "values": [float(round(k)) for k in v], "empty": float(round(e))})
    unknown = set(points) - {f["name"] for f in card["features"]}
    if unknown:
        raise DataError(f"'{sorted(unknown)[0]}' is not on the scorecard.")
    new = glass.calibrate({**card, "features": features}, bundle["A"].astype(float), bundle["ya"])
    task, y = bundle["task"], bundle["yb"]
    p = glass.predict(new, bundle["B"])
    s, before = score(task, y, p), next(m for m in report["models"] if m["id"] == "scorecard")["score"]
    return {
        "recipe": new,
        "score": round(s, 4),
        "change": round(s - before, 4),
        "error": float(f"{error(task, y, p):.5g}"),
    }
