import io
import itertools
import math
import subprocess
import sys

import numpy as np
import pandas as pd
import pytest
from sklearn.ensemble import HistGradientBoostingClassifier, HistGradientBoostingRegressor
from sklearn.inspection import permutation_importance
from sklearn.linear_model import LogisticRegression

from glassbox.config import SAMPLES
from glassbox.engine import glass
from glassbox.engine.codegen import write_model
from glassbox.engine.data import DataError, Encoder, describe, read_table
from glassbox.engine.measure import permutation, relatives, score
from glassbox.engine.shapley import Explainer
from glassbox.engine.study import GLASS, chance, edit, explain, run_study


def sample(name):
    return read_table(f"{name}.csv", (SAMPLES / f"{name}.csv").read_bytes())


def study(name, target, **more):
    d = sample(name)
    use = [c["name"] for c in describe(d)["columns"] if c["use"] and c["name"] != target]
    return d, *run_study(d, target, use, **more)


@pytest.fixture(scope="module")
def loans():
    return study("loans", "defaulted")


@pytest.fixture(scope="module")
def bikes():
    return study("bikes", "rentals")


@pytest.fixture(scope="module")
def noisy():
    r = np.random.default_rng(0)
    X = r.normal(size=(3000, 6))
    X[r.random(X.shape) < 0.08] = np.nan
    Z = np.nan_to_num(X)
    return X, Z[:, 0] * Z[:, 1] + Z[:, 2] + np.sin(2 * Z[:, 3]) + r.normal(0, 0.3, 3000)


# SHAP ----------------------------------------------------------------------------------------------


@pytest.mark.parametrize("yes_or_no", [True, False])
def test_shap_matches_the_shap_library(noisy, yes_or_no):
    shap = pytest.importorskip("shap")
    X, y = noisy
    if yes_or_no:
        m = HistGradientBoostingClassifier(max_iter=40, max_depth=6).fit(X, y > 0)
    else:
        m = HistGradientBoostingRegressor(max_iter=40, max_depth=5).fit(X, y)
    ours, theirs = Explainer(m, 6), shap.TreeExplainer(m)
    assert np.allclose(ours.values(X[:200]), theirs.shap_values(X[:200]), atol=1e-9)
    assert np.allclose(ours.interactions(X[:40]), theirs.shap_interaction_values(X[:40]), atol=1e-9)
    assert ours.base == pytest.approx(float(np.ravel(theirs.expected_value)[0]))


def test_shap_by_definition(noisy):
    """Ask one tree about every set of known features, and share the answer exactly as Shapley wrote it down."""
    X, y = noisy
    m = HistGradientBoostingRegressor(max_iter=1, max_depth=4, learning_rate=1).fit(X[:, :4], y)
    n = m._predictors[0][0].nodes

    def answer(x, known, i=0):
        if n["is_leaf"][i]:
            return n["value"][i]
        a, b, j = n["left"][i], n["right"][i], n["feature_idx"][i]
        if j in known:
            left = n["missing_go_to_left"][i] if np.isnan(x[j]) else x[j] <= n["num_threshold"][i]
            return answer(x, known, a if left else b)
        return (n["count"][a] * answer(x, known, a) + n["count"][b] * answer(x, known, b)) / n["count"][i]

    values = Explainer(m, 4).values(X[:15, :4])
    for x, got in zip(X[:15, :4], values):
        for j in range(4):
            rest, want = [k for k in range(4) if k != j], 0
            for size in range(4):
                w = math.factorial(size) * math.factorial(3 - size) / math.factorial(4)
                want += sum(w * (answer(x, {*s, j}) - answer(x, set(s))) for s in itertools.combinations(rest, size))
            assert got[j] == pytest.approx(want, abs=1e-12)


def test_shap_values_add_up_to_the_answer(loans):
    _, r, b = loans
    for case in r["cases"][:6]:
        e = explain(b, row=case["row"])
        raw = e["base"] + sum(e["black"]["parts"].values())
        assert 1 / (1 + math.exp(-raw)) == pytest.approx(e["black"]["said"], abs=1e-9)


def test_permutation_importance_agrees_with_scikit_learn(noisy):
    X, y = noisy
    m = HistGradientBoostingRegressor(max_iter=60).fit(X[:2000], y[:2000])
    ours, _ = permutation("regression", m.predict, X[2000:], y[2000:], [[j] for j in range(6)], times=20)
    theirs = permutation_importance(m, X[2000:], y[2000:], n_repeats=20, random_state=1).importances_mean
    assert np.allclose(ours, theirs, atol=0.06) and (np.argsort(-ours)[:4] == np.argsort(-theirs)[:4]).all()


def test_relatives_are_found():
    r = np.random.default_rng(0)
    a = r.normal(size=(500, 3))
    X = np.column_stack([a[:, 0], a[:, 1], a[:, 0] * 2 + r.normal(0, 0.1, 500), a[:, 2]])
    assert relatives(X) == [[0, 2], [1], [3]]


# Readable models --------------------------------------------------------------------------------------


def test_logistic_regression_matches_scikit_learn():
    r = np.random.default_rng(0)
    Z = r.normal(size=(1500, 5))
    y = (Z @ [1, -2, 0.5, 0, 3] + r.logistic(size=1500) > 0).astype(float)
    w, b = glass.weights("binary", Z, y, ridge=1.0)
    m = LogisticRegression(tol=1e-10, max_iter=5000).fit(Z, y)
    assert np.allclose(w, m.coef_[0], atol=1e-5) and b == pytest.approx(m.intercept_[0], abs=1e-5)


@pytest.mark.parametrize("task", ["binary", "regression"])
def test_curves_are_exactly_the_boosted_model(noisy, task, monkeypatch):
    """The curves are read out of the trees. They must give the same answers as the trees."""
    X, y = noisy
    y = (y > 0).astype(float) if task == "binary" else y
    kept = {}
    for name in ("HistGradientBoostingClassifier", "HistGradientBoostingRegressor"):
        kind = getattr(glass, name)

        class Spy(kind):
            def fit(self, *a, **k):
                kept["m"] = self
                return super().fit(*a, **k)

        monkeypatch.setattr(glass, name, Spy)
    enc = Encoder().fit(pd.DataFrame(X, columns=list("abcdef")), y)
    recipe = glass.fit_curves(task, X, y, enc)
    assert np.allclose(glass.predict(recipe, X), chance(kept["m"], X), atol=1e-9)
    assert abs(glass.parts(recipe, X).mean(axis=0)).max() < 1e-9


def test_scorecard_is_short_and_whole(loans):
    _, r, b = loans
    card = r["recipes"]["scorecard"]
    assert 3 <= len(card["features"]) <= 8 and all(len(f["values"]) <= 5 for f in card["features"])
    points = [v for f in card["features"] for v in f["values"]]
    assert all(float(v).is_integer() and v >= 0 for v in points)
    assert 90 <= sum(max(f["values"]) for f in card["features"]) <= 110
    assert "channel" not in {f["name"] for f in card["features"]}


def test_tree_asks_at_most_four_questions(loans):
    _, _, b = loans
    for i in range(20):
        path = explain(b, row=i)["glass"]["tree"]["path"]
        assert 1 <= len(path) <= 4 and path[-1]["after"] == pytest.approx(explain(b, row=i)["glass"]["tree"]["said"])


# The study ------------------------------------------------------------------------------------------------


def test_the_planted_rule_is_found(loans):
    _, r, _ = loans
    assert {x["name"] for x in r["looks"][:2]} == {"savings", "debt_ratio"}
    assert {x["name"] for x in r["looks"][-3:]} == {"age", "region", "channel"}
    names, force = r["pairs"]["names"], r["pairs"]["force"]
    pairs = {(names[i], names[j]): force[i][j] for i in range(len(names)) for j in range(i)}
    assert set(max(pairs, key=pairs.get)) == {"savings", "debt_ratio"}
    m = {x["id"]: x for x in r["models"]}
    assert m["black"]["score"] > m["curves"]["score"] and m["tree"]["score"] > m["linear"]["score"]
    assert m["black"]["exact"] < 75 and m["black"]["steps"] > 20 * m["scorecard"]["steps"]


def test_scores_in_the_report_are_real(bikes):
    _, r, b = bikes
    for m in r["models"]:
        p = chance(b["black"], b["B"]) if m["id"] == "black" else glass.predict(b["recipes"][m["id"]], b["B"])
        assert score("regression", b["yb"], p) == pytest.approx(m["score"], abs=1e-4)
        assert m["low"] <= m["score"] <= m["high"] and m["clarity"] == pytest.approx(
            (m["short"] + m["exact"] + m["steady"]) / 3, abs=1
        )


def test_newest_rows_are_held_out():
    d, r, b = study("bikes", "rentals", time="date")
    assert "newest quarter" in r["split"] and b["rows"]["days_since_2011"].min() > d["days_since_2011"].quantile(0.74)


def test_class_of_interest():
    d = sample("bikes")
    r, _ = run_study(d, "season", ["temperature_c", "humidity", "rentals"], positive="Summer")
    assert r["task"] == "binary" and r["answer"] == "Summer" and r["level"] == pytest.approx(0.25, abs=0.05)


def test_what_if_form(loans):
    _, r, b = loans
    usual = {f["name"]: f["usual"] for f in r["features"]}
    calm = explain(b, values={**usual, "savings": 20000, "debt_ratio": 0.1})
    risky = explain(b, values={**usual, "savings": 50, "debt_ratio": 0.8})
    for k in ("black", "tree"):
        a, z = (e["black"] if k == "black" else e["glass"][k] for e in (calm, risky))
        assert z["said"] > a["said"] + 0.3
    assert explain(b, values={**usual, "channel": "Never seen", "years_in_job": None})["black"]["said"] > 0
    with pytest.raises(DataError, match="needs a number"):
        explain(b, values={**usual, "savings": "a lot"})
    best = risky["changes"][0]
    again = explain(
        b, values={**usual, "savings": 50, "debt_ratio": 0.8, best["feature"]: float(str(best["to"]).replace(",", ""))}
    )
    assert again["black"]["said"] == pytest.approx(best["said"], abs=0.08)


def test_edited_scorecard(loans):
    _, r, b = loans
    same = edit(b, r, {})
    assert same["change"] == pytest.approx(0, abs=1e-4)
    f = r["recipes"]["scorecard"]["features"][0]
    worse = edit(b, r, {f["name"]: {"values": [0] * len(f["values"]), "empty": 0}})
    assert worse["change"] < -0.02
    for bad in (
        {"nope": {"values": [1]}},
        {f["name"]: {"values": [1]}},
        {f["name"]: {"values": [-5] * len(f["values"])}},
    ):
        with pytest.raises(DataError):
            edit(b, r, bad)


@pytest.mark.parametrize("name", ["loans", "bikes"])
@pytest.mark.parametrize("kind", GLASS)
def test_downloaded_model_gives_the_same_answers(name, kind, request, tmp_path):
    _, r, b = request.getfixturevalue(name)
    (tmp_path / "m.py").write_text(write_model(r, r["recipes"][kind], "data.csv"), encoding="utf-8")
    rows = b["rows"].head(150).copy()
    text = next((f["name"] for f in r["features"] if f["kind"] == "text"), None)
    rows.loc[rows.index[0], text] = "Never seen"
    rows.to_csv(tmp_path / "rows.csv", index=False)
    done = subprocess.run(
        [sys.executable, "-I", "m.py", "rows.csv"], cwd=tmp_path, capture_output=True, text=True, encoding="utf-8"
    )
    assert done.returncode == 0, done.stderr
    theirs = pd.read_csv(io.StringIO(done.stdout))["prediction"]
    ours = glass.predict(b["recipes"][kind], b["enc"].transform(rows))
    assert np.allclose(theirs, ours, atol=1e-5 * max(1, abs(ours).max()))


def test_mistakes_are_explained():
    d = sample("loans")
    for args, text in [
        ((["savings"], "nope"), "not in this file"),
        (([], "defaulted"), "at least one feature"),
        ((["defaulted"], "defaulted"), "at least one feature"),
    ]:
        with pytest.raises(DataError, match=text):
            run_study(d, args[1], args[0])
    for raw in (b"", b"a,b\n1,2\n", b"\x00\x01"):
        with pytest.raises(DataError):
            read_table("x.csv", raw)


def test_awkward_table():
    r = np.random.default_rng(5)
    n = 300
    x = r.normal(size=n)
    d = pd.DataFrame(
        {
            "x": x,
            "flag": r.random(n) > 0.5,
            "half_empty": np.where(r.random(n) < 0.5, np.nan, x),
            "words": np.where(r.random(n) < 0.1, None, r.choice(["a", "b, c", 'it\'s "d"'], n)),
            "same": 1,
            "y": np.where(x + r.normal(size=n) > 1.3, "Yes", "No"),
        }
    )
    t = read_table("x.csv", d.to_csv(index=False).encode())
    report, b = run_study(t, "y", ["x", "flag", "half_empty", "words", "same"])
    assert "same" not in {f["name"] for f in report["features"]} and report["notes"]
    for k in GLASS:
        compile(write_model(report, report["recipes"][k], "x.csv"), "m.py", "exec")
