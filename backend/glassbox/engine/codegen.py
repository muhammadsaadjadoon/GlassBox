"""Write a readable model as one Python file. It needs nothing but Python itself."""

from __future__ import annotations

from pprint import pformat

HEAD = '''"""{title} for "{target}", made with GlassBox from {data}.

{what}

Use it in your own code:
    from {file} import predict
    predict({example})

Or on a CSV file, which adds a column "prediction":
    python {file}.py my_rows.csv
"""
import bisect
import csv
import math
import sys
'''

TAIL = '''

def number(value):
    """A number, or None when the cell is empty."""
    text = "" if value is None else str(value).strip()
    return None if text.lower() in {{"", "na", "n/a", "nan", "null", "none", "?"}} else float(text.replace(",", ""))


{body}


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    with open(sys.argv[1], encoding="utf-8-sig", newline="") as f:
        rows = list(csv.DictReader(f))
    out = csv.DictWriter(sys.stdout, [*rows[0], "prediction"], lineterminator="\\n")
    out.writeheader()
    for row in rows:
        out.writerow({{**row, "prediction": round(predict(row), 6)}})
'''

SUM = '''def explain(row):
    """What each feature adds. This is the whole model, so the explanation is complete."""
    parts = {{}}
    for name, rule in RULES.items():
        value = row.get(name)
        if "groups" in rule:  # text
            text = "" if value is None else str(value).strip()
            parts[name] = rule["empty"] if not text else rule["groups"].get(text, rule["other"])
            continue
        value = number(value)
        if value is None:
            parts[name] = rule["empty"]
        elif "slope" in rule:
            parts[name] = rule["slope"] * (value - rule["middle"])
        else:
            parts[name] = rule["points"][bisect.bisect_left(rule["up_to"], value)]
    return parts


def predict(row):
    """{says}"""
    total = BASE + sum(explain(row).values())
{end}'''

TREE = '''def explain(row):
    """The questions and answers that lead to the prediction."""
    node, path = TREE, []
    while "answer" not in node:
        value = row.get(node["ask"])
        if "is_one_of" in node:
            text = "" if value is None else str(value).strip()
            empty, yes = not text, text in node["is_one_of"] or (node["other"] and text not in KNOWN[node["ask"]])
        else:
            value = number(value)
            empty, yes = value is None, value is not None and value <= node["up_to"]
        side = node["empty"] if empty else "yes" if yes else "no"
        path.append((node["ask"], side))
        node = node[side]
    return path, node["answer"]


def predict(row):
    """{says}"""
    return explain(row)[1]'''


def write_model(report: dict, recipe: dict, data: str) -> str:
    task, style = report["task"], recipe["style"]
    levels = {f["name"]: f["levels"] for f in report["features"] if f["kind"] == "text"}
    used = [f["name"] for f in recipe["features"]]
    example = {f["name"]: f["usual"] for f in report["features"] if f["name"] in used}
    title = {"curves": "Curves", "scorecard": "Scorecard", "tree": "Decision tree", "linear": "Linear model"}[style]
    what = {
        "curves": "Each feature has its own curve. The prediction is the sum of all curves.",
        "scorecard": "Look up the points for each feature, add them up, and read off the result.",
        "tree": "Answer a few questions, one after the other.",
        "linear": "Each feature has one weight. The prediction is the sum.",
    }[style]
    says = (
        f"The chance of '{report['answer']}', from 0 to 1."
        if task == "binary"
        else f"The expected value of {report['target']}."
    )
    head = HEAD.format(
        title=title, target=report["target"], data=data, what=what, file=f"{style}_model", example=example
    )
    if recipe["kind"] == "tree":
        known = {k: v for k, v in levels.items() if k in used}
        text = f"\nKNOWN = {_nice(known)}\n\nTREE = {_nice(_node(recipe['root'], levels))}\n"
        return head + text + TAIL.format(body=TREE.format(says=says))
    rules = {f["name"]: _rule(f, levels.get(f["name"])) for f in recipe["features"]}
    lines = [f"\nBASE = {recipe['base']!r}"]
    end = []
    if "scale" in recipe:
        lines.append(f"PER_POINT, START = {recipe['scale']!r}, {recipe['shift']!r}  # from points to the result")
        end.append("    total = START + PER_POINT * total")
    end.append("    return 1 / (1 + math.exp(-total))" if task == "binary" else "    return total")
    text = "\n".join(lines) + f"\n\nRULES = {_nice(rules)}\n"
    return head + text + TAIL.format(body=SUM.format(says=says, end="\n".join(end)))


def _nice(v: object) -> str:
    return pformat(v, width=116, sort_dicts=False)


def _rule(f: dict, levels: list[str] | None) -> dict:
    if "slope" in f:
        return {"slope": f["slope"], "middle": f["middle"], "empty": f["empty"]}
    if levels is None:
        return {"up_to": f["edges"], "points": f["values"], "empty": f["empty"]}
    place = [f["values"][sum(i > e for e in f["edges"])] for i in range(len(levels))]
    table = dict(zip(levels, place))
    return {"groups": table, "other": table["All others"], "empty": f["empty"]}


def _node(n: dict, levels: dict[str, list[str]]) -> dict:
    if "value" in n:
        return {"answer": n["value"]}
    empty = "yes" if n["empty_left"] else "no"
    if n["text"]:
        names = levels[n["name"]][: int(n["cut"]) + 1]
        ask = {"ask": n["name"], "is_one_of": names, "other": "All others" in names, "empty": empty}
    else:
        ask = {"ask": n["name"], "up_to": n["cut"], "empty": empty}
    return {**ask, "yes": _node(n["left"], levels), "no": _node(n["right"], levels)}
