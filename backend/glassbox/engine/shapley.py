"""Exact SHAP values for boosted trees, written from scratch with NumPy.

A tree answers with the value of one leaf. To share that value fairly between the features (Lundberg and others, 2020),
we ask for every set of known features S: what would the tree say if only S were known? Where a feature is unknown,
the row goes both ways, weighted by how many training rows went there.

For one leaf this is simple. Let D be the features on its path. With S known, the leaf contributes

    value * product of (share of rows that took the path) over the features in D that are not in S

if all features in S agree with the path, and nothing otherwise. So the SHAP value depends only on WHICH features of D
agree with the path: 2 to the power of |D| patterns. They are worked out once per leaf and looked up for every row.
"""

from __future__ import annotations

from dataclasses import dataclass
from functools import cache
from math import factorial

import numpy as np


@dataclass
class Leaf:
    features: np.ndarray  # the different features on the path
    checks: list[list[tuple[int, bool]]]  # for each of them: (node, goes left)
    share: np.ndarray  # for each of them: share of training rows that took the path
    value: float


class Tree:
    """One tree as plain arrays."""

    def __init__(self, nodes: np.ndarray):
        self.n = nodes
        self.inner = np.flatnonzero(nodes["is_leaf"] == 0)
        self.leaves = self._walk()

    def _walk(self) -> list[Leaf]:
        n, out = self.n, []
        stack = [(0, [])]
        while stack:
            i, path = stack.pop()
            if n["is_leaf"][i]:
                names = list(dict.fromkeys(f for f, *_ in path))
                checks = [[(k, left) for f, k, left, _ in path if f == name] for name in names]
                share = [float(np.prod([s for f, _, _, s in path if f == name])) for name in names]
                out.append(Leaf(np.array(names, dtype=int), checks, np.array(share), float(n["value"][i])))
                continue
            for child, left in ((int(n["left"][i]), True), (int(n["right"][i]), False)):
                step = (int(n["feature_idx"][i]), i, left, n["count"][child] / n["count"][i])
                stack.append((child, [*path, step]))
        return out

    def goes_left(self, X: np.ndarray) -> np.ndarray:
        """For every row and node: does the row go left here?"""
        out = np.zeros((len(X), len(self.n)), dtype=bool)
        for i in self.inner:
            v = X[:, self.n["feature_idx"][i]]
            empty = np.isnan(v)
            out[:, i] = np.where(empty, bool(self.n["missing_go_to_left"][i]), v <= self.n["num_threshold"][i])
        return out

    def steps(self, X: np.ndarray) -> np.ndarray:
        """Number of questions each row has to answer."""
        left, at, count = self.goes_left(X), np.zeros(len(X), dtype=int), np.zeros(len(X), dtype=int)
        while True:
            open_ = self.n["is_leaf"][at] == 0
            if not open_.any():
                return count
            count += open_
            turn = np.where(left[np.arange(len(X)), at], self.n["left"][at], self.n["right"][at])
            at = np.where(open_, turn, at).astype(int)


@cache
def _shares(d: int) -> np.ndarray:
    """Matrix that turns the answers for all 2^d sets into the d SHAP values."""
    W = np.zeros((d, 2**d))
    for s in range(2**d):
        size = s.bit_count()
        for j in range(d):
            if s >> j & 1:
                W[j, s] = factorial(size - 1) * factorial(d - size) / factorial(d)
            else:
                W[j, s] = -factorial(size) * factorial(d - size - 1) / factorial(d)
    return W


@cache
def _pairs(d: int) -> np.ndarray:
    """The same for the SHAP interaction values of each pair."""
    W = np.zeros((d, d, 2**d))
    for s in range(2**d):
        for i in range(d):
            for j in range(d):
                if i == j:
                    continue
                inside = (s >> i & 1) + (s >> j & 1)
                rest = s.bit_count() - inside
                w = factorial(rest) * factorial(d - rest - 2) / (2 * factorial(d - 1))
                W[i, j, s] = w if inside != 1 else -w
    return W


@cache
def _inside(d: int) -> np.ndarray:
    """inside[p, s] is 1 when every feature of the set s is in the pattern p."""
    p, s = np.arange(2**d)[:, None], np.arange(2**d)[None, :]
    return ((p & s) == s).astype(float)


def _answers(leaf: Leaf) -> np.ndarray:
    """What the leaf contributes, for every pattern (row) and every known set (column)."""
    d = len(leaf.features)
    unknown = np.array([np.prod([leaf.share[j] for j in range(d) if not s >> j & 1]) for s in range(2**d)])
    return _inside(d) * unknown * leaf.value


class Explainer:
    """SHAP values for a scikit-learn HistGradientBoosting model with one output, in the units of the raw score."""

    def __init__(self, model, features: int):
        self.trees = [Tree(p.nodes) for group in model._predictors for p in group]
        self.features = features
        self.base = float(np.ravel(model._baseline_prediction)[0])
        self.base += sum(leaf.value * float(np.prod(leaf.share)) for t in self.trees for leaf in t.leaves)

    def _patterns(self, tree: Tree, X: np.ndarray):
        left = tree.goes_left(X)
        for leaf in tree.leaves:
            code = np.zeros(len(X), dtype=int)
            for j, checks in enumerate(leaf.checks):
                ok = np.ones(len(X), dtype=bool)
                for node, want in checks:
                    ok &= left[:, node] == want
                code |= ok.astype(int) << j
            yield leaf, code

    def values(self, X: np.ndarray) -> np.ndarray:
        """One row per row of X, one column per feature. Each row adds up to the raw score minus `base`."""
        out = np.zeros((len(X), self.features))
        for tree in self.trees:
            for leaf, code in self._patterns(tree, X):
                d = len(leaf.features)
                if d:
                    out[:, leaf.features] += (_answers(leaf) @ _shares(d).T)[code]
        return out

    def interactions(self, X: np.ndarray) -> np.ndarray:
        """How much of each value comes from pairs. The diagonal holds what a feature does on its own."""
        out = np.zeros((len(X), self.features, self.features))
        for tree in self.trees:
            for leaf, code in self._patterns(tree, X):
                d = len(leaf.features)
                if d > 1:
                    table = np.einsum("ps,ijs->pij", _answers(leaf), _pairs(d))[code]
                    out[:, leaf.features[:, None], leaf.features[None, :]] += table
        own = self.values(X) - out.sum(axis=2)
        out[:, np.arange(self.features), np.arange(self.features)] = own
        return out

    def steps(self, X: np.ndarray) -> float:
        """Average number of questions the whole model asks about one row."""
        return float(sum(t.steps(X) for t in self.trees).mean())
