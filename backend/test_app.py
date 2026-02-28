"""Tests for the FastAPI backend.

Run with:  pytest test_app.py -v
"""

import json
import os
import tempfile

import pytest
from fastapi.testclient import TestClient

os.environ["FLIGHTS_API_KEY"] = "test-key"

# Use a temp database for every test session
_tmp = tempfile.NamedTemporaryFile(suffix=".db", delete=False)
os.environ["FLIGHTS_DB_PATH"] = _tmp.name
_tmp.close()

from app import app  # noqa: E402 — import after env vars are set
from database import init_db  # noqa: E402

client = TestClient(app)
API_KEY = "test-key"
HEADERS = {"X-API-Key": API_KEY}


@pytest.fixture(autouse=True)
def _setup_db():
    init_db()
    yield


class TestHealth:
    def test_health_returns_ok(self):
        resp = client.get("/api/v1/health")
        assert resp.status_code == 200
        body = resp.json()
        assert body["status"] == "ok"
        assert "total_flights" in body
        assert "db_path" in body


class TestPostFlightData:
    SAMPLE_PAYLOAD = {
        "raw_json": {"flights": [{"price": 320, "airline": "Delta"}]},
        "endpoint_url": "https://www.google.com/travel/flights/search",
        "search_url": "https://www.google.com/travel/flights?q=SFO+to+JFK",
        "timestamp": "2026-02-27T12:00:00Z",
        "user_agent": "Mozilla/5.0 Test",
        "origin": "SFO",
        "destination": "JFK",
        "departure_date": "2026-04-15",
        "return_date": "2026-04-22",
    }

    def test_post_requires_api_key(self):
        resp = client.post("/api/v1/flight-data", json=self.SAMPLE_PAYLOAD)
        assert resp.status_code == 401

    def test_post_rejects_bad_api_key(self):
        resp = client.post(
            "/api/v1/flight-data",
            json=self.SAMPLE_PAYLOAD,
            headers={"X-API-Key": "wrong"},
        )
        assert resp.status_code == 401

    def test_post_success(self):
        resp = client.post(
            "/api/v1/flight-data",
            json=self.SAMPLE_PAYLOAD,
            headers=HEADERS,
        )
        assert resp.status_code == 200
        body = resp.json()
        assert body["message"] == "stored"
        assert "id" in body
        assert "search_id" in body

    def test_post_minimal_payload(self):
        resp = client.post(
            "/api/v1/flight-data",
            json={"raw_json": "some raw text"},
            headers=HEADERS,
        )
        assert resp.status_code == 200

    def test_post_raw_json_as_string(self):
        resp = client.post(
            "/api/v1/flight-data",
            json={"raw_json": "raw string body"},
            headers=HEADERS,
        )
        assert resp.status_code == 200

    def test_post_raw_json_as_list(self):
        resp = client.post(
            "/api/v1/flight-data",
            json={"raw_json": [1, 2, 3]},
            headers=HEADERS,
        )
        assert resp.status_code == 200


class TestListFlights:
    def _insert(self, origin="SFO", destination="JFK", date="2026-04-15"):
        client.post(
            "/api/v1/flight-data",
            json={
                "raw_json": {"test": True},
                "origin": origin,
                "destination": destination,
                "departure_date": date,
            },
            headers=HEADERS,
        )

    def test_list_empty(self):
        resp = client.get("/api/v1/flights")
        assert resp.status_code == 200
        body = resp.json()
        assert isinstance(body["results"], list)

    def test_list_after_insert(self):
        self._insert()
        resp = client.get("/api/v1/flights")
        assert resp.status_code == 200
        assert resp.json()["count"] >= 1

    def test_filter_by_origin(self):
        self._insert(origin="LAX", destination="ORD")
        self._insert(origin="SFO", destination="ORD")
        resp = client.get("/api/v1/flights?origin=LAX")
        assert resp.status_code == 200
        for r in resp.json()["results"]:
            assert r["origin"] == "LAX"

    def test_filter_by_date_range(self):
        self._insert(date="2026-03-01")
        self._insert(date="2026-06-01")
        resp = client.get("/api/v1/flights?date_from=2026-05-01&date_to=2026-07-01")
        assert resp.status_code == 200
        for r in resp.json()["results"]:
            assert r["departure_date"] >= "2026-05-01"

    def test_pagination(self):
        for _ in range(5):
            self._insert()
        resp = client.get("/api/v1/flights?limit=2&offset=0")
        assert resp.status_code == 200
        assert resp.json()["count"] <= 2


class TestHealthCount:
    def test_count_increments(self):
        before = client.get("/api/v1/health").json()["total_flights"]
        client.post(
            "/api/v1/flight-data",
            json={"raw_json": {"x": 1}},
            headers=HEADERS,
        )
        after = client.get("/api/v1/health").json()["total_flights"]
        assert after == before + 1
