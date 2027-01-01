import io
import time

import pytest
from fastapi.testclient import TestClient

from glassbox import jobs
from glassbox.api import app

H = {"X-GlassBox": "1"}
PASSWORD = "a-long-test-password"


@pytest.fixture()
def client():
    with TestClient(app, headers=H) as c:
        yield c


def account(c, email):
    r = c.post("/api/auth/register", json={"name": "Test", "email": email, "password": PASSWORD})
    assert r.status_code == 201, r.text
    return r.json()["user"]


def study(c, sample="tumours"):
    d = c.post(f"/api/datasets/sample/{sample}").json()
    target = d["suggested"]["target"]
    use = [x["name"] for x in d["columns"] if x["use"] and x["name"] != target]
    a = c.post("/api/studies", json={"dataset_id": d["id"], "name": "First", "target": target, "features": use}).json()
    return wait(c, a["id"])


def wait(c, i):
    for _ in range(900):
        r = c.get(f"/api/studies/{i}").json()
        if r["status"] != "running":
            return r
        time.sleep(0.1)
    raise AssertionError("study did not finish")


def test_accounts(client):
    u = account(client, "A@Example.com")
    assert u["email"] == "a@example.com" and "password" not in u
    assert (
        client.post(
            "/api/auth/register", json={"name": "B", "email": "a@example.com", "password": PASSWORD}
        ).status_code
        == 409
    )
    client.post("/api/auth/logout")
    assert client.get("/api/me").json()["user"] is None and client.get("/api/studies").status_code == 401
    assert client.post("/api/auth/login", json={"email": "a@example.com", "password": "wrong"}).status_code == 401
    assert client.post("/api/auth/login", json={"email": "a@example.com", "password": PASSWORD}).status_code == 200
    assert client.post("/api/me/password", json={"current": "bad", "new": PASSWORD + "2"}).status_code == 422
    assert client.post("/api/me/password", json={"current": PASSWORD, "new": PASSWORD + "2"}).status_code == 204
    assert client.get("/api/me").json()["user"]["name"] == "Test"
    assert client.post("/api/me/delete", json={"password": PASSWORD + "2"}).status_code == 204
    assert client.get("/api/me").json()["user"] is None


def test_login_is_slowed_down(client):
    codes = [
        client.post("/api/auth/login", json={"email": "x@example.com", "password": "n"}).status_code for _ in range(10)
    ]
    assert codes[:8] == [401] * 8 and codes[-1] == 429


def test_other_websites_cannot_send_changes(client):
    assert client.post("/api/auth/guest", headers={"X-GlassBox": ""}).status_code == 403


def test_whole_study(client):
    client.post("/api/auth/guest")
    r = study(client)
    i, result = r["id"], r["result"]
    assert r["status"] == "done" and len(r["summary"]["models"]) == 5 and r["edited"] is None
    assert client.patch(f"/api/studies/{i}", json={"name": " New name "}).json() == {"name": "New name"}
    e = client.post(f"/api/studies/{i}/explain", json={"row": 3}).json()
    assert set(e["glass"]) == {"curves", "scorecard", "tree", "linear"} and len(e["black"]["parts"]) == 20
    usual = {f["name"]: f["usual"] for f in result["features"]}
    assert 0 <= client.post(f"/api/studies/{i}/explain", json={"values": usual}).json()["black"]["said"] <= 1
    assert client.post(f"/api/studies/{i}/explain", json={}).status_code == 422
    assert client.post(f"/api/studies/{i}/explain", json={"row": 99999}).status_code == 422
    f = result["recipes"]["scorecard"]["features"][0]
    points = {f["name"]: {"values": [0] * len(f["values"]), "empty": 0}}
    new = client.post(f"/api/studies/{i}/points", json={"points": points, "save": True}).json()
    assert client.get(f"/api/studies/{i}").json()["edited"]["score"] == new["score"]
    before = client.get(f"/api/studies/{i}/curves.py").text
    assert "def predict(row)" in before and client.get(f"/api/studies/{i}/secrets.py").status_code == 422
    assert client.get(f"/api/studies/{i}/importance.csv").text.count("\n") == 21
    client.post(f"/api/studies/{i}/points", json={"points": {}, "save": True})
    assert client.get(f"/api/studies/{i}").json()["edited"] is None
    # The guest creates an account and keeps the work.
    account(client, "guest@example.com")
    assert [a["name"] for a in client.get("/api/studies").json()] == ["New name"]
    assert client.delete(f"/api/studies/{i}").status_code == 204 and client.get("/api/studies").json() == []
    assert not jobs.bundle_of(i).exists()


def test_people_cannot_see_each_other(client):
    account(client, "one@example.com")
    i = study(client)["id"]
    with TestClient(app, headers=H) as other:
        account(other, "two@example.com")
        for call in (
            other.get(f"/api/studies/{i}"),
            other.delete(f"/api/studies/{i}"),
            other.get(f"/api/studies/{i}/curves.py"),
            other.get(f"/api/studies/{i}/importance.csv"),
            other.post(f"/api/studies/{i}/explain", json={"row": 1}),
            other.post(f"/api/studies/{i}/points", json={"points": {}}),
            other.patch(f"/api/studies/{i}", json={"name": "x"}),
            other.post(f"/api/studies/{i}/rerun"),
        ):
            assert call.status_code == 404
    assert client.get(f"/api/studies/{i}").status_code == 200


def test_failed_study_explains_itself(client):
    client.post("/api/auth/guest")
    raw = "x,y\n" + "\n".join(f"{i % 7},{'Yes' if i < 4 else 'No'}" for i in range(250))
    d = client.post("/api/datasets", files={"file": ("../../t.csv", io.BytesIO(raw.encode()))}).json()
    assert d["name"] == "t.csv"
    a = client.post(
        "/api/studies", json={"dataset_id": d["id"], "name": "Rare", "target": "y", "features": ["x"]}
    ).json()
    r = wait(client, a["id"])
    assert r["status"] == "failed" and "too few rows" in r["step"]
    assert client.get(f"/api/studies/{a['id']}/tree.py").status_code == 409
    assert client.post("/api/datasets", files={"file": ("a.csv", io.BytesIO(b"a,b\n1,2\n"))}).status_code == 422


def test_avatar(client):
    client.post("/api/auth/guest")
    assert client.patch("/api/me", json={"avatar": "data:image/svg+xml;base64,PHN2Zz4="}).status_code == 422
    assert client.patch("/api/me", json={"avatar": "data:image/png;base64,iVBORw0KGgo="}).status_code == 200


def test_case_study(client):
    c = client.get("/api/case-study").json()
    m = {x["id"]: x for x in c["result"]["models"]}
    assert (
        c["result"]["rows"] == 150_000
        and m["scorecard"]["loss"] > -0.01
        and m["black"]["steps"] > 50 * m["scorecard"]["steps"]
    )
    assert all(p["shap"] == p["tables"] for p in c["planted"] if p["rows"] >= 2000)
    assert client.get("/api/nothing").status_code == 404
