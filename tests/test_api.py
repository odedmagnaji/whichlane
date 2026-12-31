"""Integration tests for WhichLane FastAPI REST endpoints."""

from fastapi.testclient import TestClient

from backend.main import app

client = TestClient(app)


def test_health_endpoint() -> None:
    resp = client.get("/api/health")
    assert resp.status_code == 200
    assert resp.json() == {"status": "ok", "service": "whichlane"}


def test_scenario_endpoint_returns_client_safe_view() -> None:
    resp = client.post("/api/scenario", json={"seed": 42, "num_lanes": 5})
    assert resp.status_code == 200
    data = resp.json()
    assert data["config"]["seed"] == 42
    assert len(data["lanes"]) == 5
    for lane in data["lanes"]:
        assert "actual_wait_sec" not in lane
        assert "visible_vehicles" in lane


def test_evaluate_endpoint_returns_regret_and_all_strategies() -> None:
    payload = {
        "config": {"seed": 42, "num_lanes": 5, "switch_penalty_sec": 7.0},
        "action": {"initial_lane": 0, "final_lane": 2, "switch_count": 1},
    }
    resp = client.post("/api/evaluate", json=payload)
    assert resp.status_code == 200
    data = resp.json()
    assert data["seed"] == 42
    assert data["switch_penalty_total_sec"] == 7.0
    assert len(data["strategies"]) == 5
    assert len(data["lanes"]) == 5


def test_evaluate_endpoint_rejects_out_of_bounds_lane() -> None:
    payload = {
        "config": {"seed": 42, "num_lanes": 5},
        "action": {"initial_lane": 0, "final_lane": 9, "switch_count": 1},
    }
    resp = client.post("/api/evaluate", json=payload)
    assert resp.status_code == 422


def test_auto_sim_endpoint() -> None:
    resp = client.post(
        "/api/auto-sim",
        json={"config": {"seed": 123}, "strategy": "RiskAwareEV"},
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["strategy"] == "RiskAwareEV"
    assert len(data["public_scenario"]["lanes"]) == 5
    assert len(data["evaluation"]["strategies"]) == 5


def test_benchmark_endpoint() -> None:
    resp = client.post(
        "/api/benchmark",
        json={"config": {"seed": 1}, "num_runs": 25, "base_seed": 200},
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["num_runs"] == 25
    assert len(data["results"]) == 5


def test_voice_clip_endpoint_serves_mp3() -> None:
    resp_he = client.get("/api/voice/he/license")
    assert resp_he.status_code == 200
    assert resp_he.headers["content-type"].startswith("audio/mpeg")
    assert len(resp_he.content) > 1000

    resp_en = client.get("/api/voice/en/yalla")
    assert resp_en.status_code == 200
    assert resp_en.headers["content-type"].startswith("audio/mpeg")

    resp_removed = client.get("/api/voice/he/pass")
    assert resp_removed.status_code == 404

    resp_bad = client.get("/api/voice/fr/unknown")
    assert resp_bad.status_code == 404

