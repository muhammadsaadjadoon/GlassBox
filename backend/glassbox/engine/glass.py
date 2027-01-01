"""Four models that a person can read, and one format for all of them.

Every model is stored as a small recipe (a dictionary). The same recipe is drawn on the screen, evaluated here,
and written out as plain Python. So what you read is exactly what decides.
"""

from __future__ import annotations

import numpy as np
from sklearn.ensemble import HistGradientBoostingClassifier, HistGradientBoostingRegressor
from sklearn.tree import DecisionTreeClassifier, DecisionTreeRegressor

from ..config import SEED
from .data import Encoder, show

MOST_QUESTIONS, MOST_GROUPS = 8, 5


def sigmoid(v: np.ndarray) -> np.ndarray:
    return 1 / (1 + np.exp(-np.clip(v, -40, 40)))


def weights(task: str, Z: np.ndarray, y: np.ndarray, ridge: float) -> tuple[np.ndarray, float]:
    """Least squares for numbers and logistic regression for yes or no, with a small pull towards zero.

    Logistic regression is solved with Newton's method: a handful of weighted least squares steps.
    """
    Q = np.column_stack([Z, np.ones(len(Z))])
    pull = np.diag([*([ridge] * Z.shape[1]), 1e-9])
    if task == "regression":
        w = np.linalg.solve(Q.T @ Q + pull, Q.T @ y)
        return w[:-1], float(w[-1])
    w = np.zeros(Q.shape[1])
    w[-1] = np.log((y.mean() + 1e-9) / (1 - y.mean() + 1e-9))
    for _ in range(60):
        p = sigmoid(Q @ w)
        step = np.linalg.solve(Q.T @ (Q * (p * (1 - p))[:, None]) + pull, Q.T @ (y - p) - pull @ w)
        size = np.abs(step).max()
        w += step * min(1.0, 4 / max(size, 1e-12))
        if size < 1e-9:
            break
    return w[:-1], float(w[-1])


# Evaluate a recipe -------------------------------------------------------------------------


def parts(recipe: dict, X: np.ndarray) -> np.ndarray:
    """What each feature adds to the sum, for every row. Only for recipes of the kind "sum"."""
    out = np.zeros((len(X), X.shape[1]))
    for f in recipe["features"]:
        v, j = X[:, f["at"]], f["at"]
        empty = np.isnan(v)
        if "slope" in f:
            out[:, j] = np.where(empty, f["empty"], f["slope"] * (np.nan_to_num(v) - f["middle"]))
        else:
            spot = np.searchsorted(f["edges"], np.nan_to_num(v), side="left")
            out[:, j] = np.where(empty, f["empty"], np.asarray(f["values"])[spot])
    return out


def raw(recipe: dict, X: np.ndarray) -> np.ndarray:
    """The score before it is turned into a chance."""
    if recipe["kind"] == "tree":
        out = np.empty(len(X))

        def walk(node: dict, rows: np.ndarray) -> None:
            if "value" in node:
                out[rows] = node["value"]
                return
            v = X[rows, node["at"]]
            left = np.where(np.isnan(v), node["empty_left"], v <= node["cut"])
            walk(node["left"], rows[left.astype(bool)])
            walk(node["right"], rows[~left.astype(bool)])

        walk(recipe["root"], np.arange(len(X)))
        return out
    total = recipe["base"] + parts(recipe, X).sum(axis=1)
    return recipe["scale"] * total + recipe["shift"] if "scale" in recipe else total


def predict(recipe: dict, X: np.ndarray) -> np.ndarray:
    v = raw(recipe, X)
    return sigmoid(v) if recipe["task"] == "binary" and recipe["kind"] == "sum" else v


def groups(enc: Encoder, at: int, edges: list[float]) -> list[str]:
    """A readable name for each group between the edges."""
    c = enc.names[at]
    if c in enc.levels:
        names, out, low = enc.levels[c], [], 0
        for e in [*edges, len(names)]:
            high = int(np.floor(e)) + 1 if e < len(names) else len(names)
            out.append(", ".join(names[low:high]))
            low = high
        return out
    if not edges:
        return ["Any value"]
    return [
        f"up to {show(edges[0])}",
        *(f"{show(a)} to {show(b)}" for a, b in zip(edges, edges[1:])),
        f"over {show(edges[-1])}",
    ]


# 1. Curves: one curve per feature, added up ---------------------------------------------------


def fit_curves(task: str, X: np.ndarray, y: np.ndarray, enc: Encoder) -> dict:
    """Boosted trees that may use only one feature each. Their sum is one curve per feature, without any interaction."""
    kind = HistGradientBoostingRegressor if task == "regression" else HistGradientBoostingClassifier
    m = kind(
        interaction_cst="no_interactions",
        max_iter=400,
        learning_rate=0.05,
        max_leaf_nodes=6,
        min_samples_leaf=max(10, min(60, len(X) // 60)),
        l2_regularization=2.0,
        early_stopping=len(X) >= 1500,
        validation_fraction=0.15,
        n_iter_no_change=20,
        random_state=SEED,
    ).fit(X, y)
    trees = [p.nodes for group in m._predictors for p in group]
    base, features = float(np.ravel(m._baseline_prediction)[0]), []
    for j in range(X.shape[1]):
        mine = [
            n
            for n in trees
            if (n["is_leaf"] == 0).any() and n["feature_idx"][np.flatnonzero(n["is_leaf"] == 0)[0]] == j
        ]
        if not mine:
            continue
        edges = sorted({float(c) for n in mine for c in n["num_threshold"][n["is_leaf"] == 0] if np.isfinite(c)})
        probe = np.array([*edges, np.inf, np.nan])
        value = sum(_follow(n, probe) for n in mine)
        edges, values = _merge(edges, value[:-1])
        spot = np.searchsorted(edges, np.nan_to_num(X[:, j]), side="left")
        now = np.where(np.isnan(X[:, j]), value[-1], np.asarray(values)[spot])
        middle = float(now.mean())  # every curve is centred, so zero means "like the average row"
        base += middle
        features.append(
            {
                "at": j,
                "name": enc.names[j],
                "edges": edges,
                "values": [v - middle for v in values],
                "empty": float(value[-1]) - middle,
                "labels": groups(enc, j, edges),
                "weight": float(np.abs(now - middle).mean()),
            }
        )
    base += sum(float(n["value"][0]) for n in trees if not (n["is_leaf"] == 0).any())
    return {"kind": "sum", "style": "curves", "task": task, "base": base, "features": _ranked(features)}


def _follow(n: np.ndarray, v: np.ndarray) -> np.ndarray:
    out = np.empty(len(v))
    for i, x in enumerate(v):
        at = 0
        while not n["is_leaf"][at]:
            left = bool(n["missing_go_to_left"][at]) if np.isnan(x) else x <= n["num_threshold"][at]
            at = int(n["left"][at] if left else n["right"][at])
        out[i] = n["value"][at]
    return out


def _merge(edges: list[float], values: np.ndarray) -> tuple[list[float], list[float]]:
    """Join neighbours with the same value."""
    e, v = [], [float(values[0])]
    for cut, nxt in zip(edges, values[1:]):
        if abs(nxt - v[-1]) > 1e-12:
            e.append(cut)
            v.append(float(nxt))
    return e, v


def _ranked(features: list[dict]) -> list[dict]:
    return sorted(features, key=lambda f: -f["weight"])


# 2. Scorecard: a few questions, whole points -----------------------------------------------------


def fit_scorecard(task: str, X: np.ndarray, y: np.ndarray, enc: Encoder, curves: dict) -> dict:
    """The strongest curves, cut into at most five groups each, with whole points that add up to about 100."""
    shape = parts(curves, X)
    plan, blocks = [], []
    for f in curves["features"][:MOST_QUESTIONS]:
        j = f["at"]
        filled = ~np.isnan(X[:, j])
        small = max(15, int(0.04 * filled.sum()))
        t = DecisionTreeRegressor(max_leaf_nodes=MOST_GROUPS, min_samples_leaf=small, random_state=SEED)
        t.fit(X[filled, j][:, None], shape[filled, j])
        edges = sorted(float(c) for c, k in zip(t.tree_.threshold, t.tree_.feature) if k == 0)
        if not edges:
            continue
        if f["name"] in enc.levels:
            edges = [float(np.floor(e)) for e in edges]
        spot = np.where(filled, np.searchsorted(edges, np.nan_to_num(X[:, j]), side="left"), len(edges) + 1)
        size = len(edges) + 2
        blocks.append(np.eye(size)[spot])
        plan.append((f, edges, int((~filled).sum())))
    if not plan:
        return {
            "kind": "sum",
            "style": "scorecard",
            "task": task,
            "base": 0.0,
            "scale": 1.0,
            "shift": curves["base"],
            "features": [],
        }
    tables = _points(task, plan, blocks, y)
    worth = [i for i, (*_, w, _) in enumerate(tables) if w.max() >= 3]
    if 0 < len(worth) < len(plan):
        # A question worth one or two points of a hundred only makes the card longer.
        tables = _points(task, [plan[i] for i in worth], [blocks[i] for i in worth], y)
    features = []
    for f, edges, points, missing in tables:
        features.append(
            {
                "at": f["at"],
                "name": f["name"],
                "edges": edges,
                "values": [float(v) for v in points[:-1]],
                "empty": float(points[-1]),
                "labels": groups(enc, f["at"], edges),
                "asks_empty": missing >= 20,
                "weight": 0.0,
            }
        )
    features = [f for f in features if len(set(f["values"])) > 1]
    recipe = {"kind": "sum", "style": "scorecard", "task": task, "base": 0.0, "features": features}
    return calibrate(recipe, X, y)


def _points(task: str, plan: list, blocks: list[np.ndarray], y: np.ndarray) -> list[tuple]:
    """Fit one weight per group, and turn the weights into whole points from 0 up. The best answers add up to about 100."""
    weight, start, out = weights(task, np.hstack(blocks), y, ridge=3.0)[0], 0, []
    for (f, edges, missing), block in zip(plan, blocks):
        size = len(edges) + 2
        w = weight[start : start + size].copy()
        start += size
        if missing < 20:  # no experience with empty cells: treat them like an ordinary row
            w[-1] = float(np.average(w[:-1], weights=block.sum(axis=0)[:-1]))
        out.append((f, edges, w - w.min(), missing))
    top = sum(w.max() for *_, w, _ in out) or 1.0
    return [(f, edges, np.round(w / top * 100), missing) for f, edges, w, missing in out]


def calibrate(recipe: dict, X: np.ndarray, y: np.ndarray) -> dict:
    """Translate the sum of points into a chance, or into the unit of the target."""
    P = parts(recipe, X)
    total = P.sum(axis=1)[:, None]
    slope, shift = weights(recipe["task"], total, y, ridge=1e-6)
    scale = float(slope[0])
    for f in recipe["features"]:
        v = P[:, f["at"]]
        f["weight"] = float(np.abs(v - v.mean()).mean())
    return {**recipe, "features": _ranked(recipe["features"]), "scale": scale, "shift": shift}


# 3. Decision tree ------------------------------------------------------------------------------------


def fit_tree(task: str, X: np.ndarray, y: np.ndarray, enc: Encoder, depth: int = 4) -> dict:
    """At most four questions, one after the other."""
    kind = DecisionTreeRegressor if task == "regression" else DecisionTreeClassifier
    t = kind(max_depth=depth, min_samples_leaf=max(10, len(X) // 60), random_state=SEED).fit(X, y).tree_
    total = int(t.n_node_samples[0])

    def value(i: int) -> float:
        v = np.ravel(t.value[i])
        return float(v[0]) if task == "regression" else float(v[1] / v.sum())

    def grow(i: int) -> dict:
        n = {"rows": int(t.n_node_samples[i]), "share": float(t.n_node_samples[i] / total), "mean": value(i)}
        a, b = int(t.children_left[i]), int(t.children_right[i])
        if a < 0:
            return {**n, "value": value(i)}
        left, right = grow(a), grow(b)
        if "value" in left and "value" in right and abs(left["value"] - right["value"]) < 1e-9:
            return {**n, "value": value(i)}
        j, cut = int(t.feature[i]), float(t.threshold[i])
        name = enc.names[j]
        if name in enc.levels:
            cut = float(np.floor(cut))
        yes, no = groups(enc, j, [cut])
        goes_left = bool(t.missing_go_to_left[i]) if hasattr(t, "missing_go_to_left") else left["rows"] >= right["rows"]
        return {
            **n,
            "at": j,
            "name": name,
            "cut": cut,
            "yes": yes,
            "no": no,
            "text": name in enc.levels,
            "empty_left": goes_left,
            "left": left,
            "right": right,
        }

    root = grow(0)
    return {"kind": "tree", "style": "tree", "task": task, "root": root, "features": _tree_weights(root, enc, X)}


def _tree_weights(root: dict, enc: Encoder, X: np.ndarray) -> list[dict]:
    """How much the questions about each feature move the answer, averaged over the rows."""
    weight: dict[int, float] = {}

    def walk(n: dict) -> None:
        if "value" in n:
            return
        for child in (n["left"], n["right"]):
            weight[n["at"]] = weight.get(n["at"], 0.0) + child["share"] * abs(child["mean"] - n["mean"])
            walk(child)

    walk(root)
    return _ranked([{"at": j, "name": enc.names[j], "weight": w} for j, w in weight.items()])


# 4. Linear model ---------------------------------------------------------------------------------------


def fit_linear(task: str, X: np.ndarray, y: np.ndarray, enc: Encoder) -> dict:
    """One weight per number, and one per common text value."""
    cols, plan = [], []
    for j, c in enumerate(enc.names):
        v = X[:, j]
        empty = np.isnan(v)
        if c in enc.levels:
            k = len(enc.levels[c])
            spot = np.where(empty, k, np.nan_to_num(v)).astype(int)
            cols.append(np.eye(k + 1)[spot])
            plan.append((j, c, "text", k))
        else:
            middle = float(np.nanmedian(v)) if not empty.all() else 0.0
            sd = float(np.nanstd(v)) or 1.0
            cols.append(np.where(empty, 0.0, (np.nan_to_num(v) - middle) / sd)[:, None])
            plan.append((j, c, middle, sd))
    Z = np.hstack(cols)
    (w, base), start, features = weights(task, Z, y, ridge=3.0), 0, []
    for j, c, a, b in plan:
        size = b + 1 if a == "text" else 1
        mine = w[start : start + size]
        start += size
        if a == "text":
            edges = [float(i) for i in range(b - 1)]
            f = {"at": j, "name": c, "edges": edges, "values": [float(v) for v in mine[:-1]], "empty": float(mine[-1])}
            f["labels"] = groups(enc, j, edges)
        else:
            f = {"at": j, "name": c, "slope": float(mine[0] / b), "middle": a, "empty": 0.0}
        features.append(f)
    recipe = {"kind": "sum", "style": "linear", "task": task, "base": base, "features": features}
    P = parts(recipe, X)
    for f in features:
        v = P[:, f["at"]]
        f["weight"] = float(np.abs(v - v.mean()).mean())
    return {**recipe, "features": _ranked(features)}


def steps(recipe: dict, X: np.ndarray) -> float:
    """How many things a person has to look up to follow one answer."""
    if recipe["kind"] == "sum":
        return float(len(recipe["features"]))

    def deep(n: dict, d: int = 0) -> float:
        return d * n["share"] if "value" in n else deep(n["left"], d + 1) + deep(n["right"], d + 1)

    return deep(recipe["root"])


def size(recipe: dict) -> int:
    """How many numbers the whole model consists of."""
    if recipe["kind"] == "tree":

        def count(n: dict) -> int:
            return 1 if "value" in n else 1 + count(n["left"]) + count(n["right"])

        return count(recipe["root"])
    return sum(1 if "slope" in f else len(f["values"]) for f in recipe["features"]) + 1
