import sqlite3
import json
from contextlib import contextmanager
from datetime import datetime, timezone

from config import DATABASE_PATH

SCHEMA = """
CREATE TABLE IF NOT EXISTS searches (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    origin          TEXT,
    destination     TEXT,
    departure_date  TEXT,
    return_date     TEXT,
    search_url      TEXT,
    created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

CREATE TABLE IF NOT EXISTS flights (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    search_id       INTEGER REFERENCES searches(id),
    raw_json        TEXT    NOT NULL,
    endpoint_url    TEXT,
    user_agent      TEXT,
    created_at      TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_searches_route
    ON searches(origin, destination);
CREATE INDEX IF NOT EXISTS idx_searches_date
    ON searches(departure_date);
CREATE INDEX IF NOT EXISTS idx_flights_search
    ON flights(search_id);
CREATE INDEX IF NOT EXISTS idx_flights_created
    ON flights(created_at);
"""


def get_db_path() -> str:
    return DATABASE_PATH


@contextmanager
def get_connection():
    conn = sqlite3.connect(get_db_path())
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL")
    conn.execute("PRAGMA foreign_keys=ON")
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def init_db():
    with get_connection() as conn:
        conn.executescript(SCHEMA)


def insert_search(
    origin: str | None,
    destination: str | None,
    departure_date: str | None,
    return_date: str | None,
    search_url: str | None,
) -> int:
    with get_connection() as conn:
        cursor = conn.execute(
            """INSERT INTO searches (origin, destination, departure_date, return_date, search_url)
               VALUES (?, ?, ?, ?, ?)""",
            (origin, destination, departure_date, return_date, search_url),
        )
        return cursor.lastrowid


def insert_flight(
    search_id: int,
    raw_json: dict | list | str,
    endpoint_url: str | None,
    user_agent: str | None,
) -> int:
    if not isinstance(raw_json, str):
        raw_json = json.dumps(raw_json)
    with get_connection() as conn:
        cursor = conn.execute(
            """INSERT INTO flights (search_id, raw_json, endpoint_url, user_agent)
               VALUES (?, ?, ?, ?)""",
            (search_id, raw_json, endpoint_url, user_agent),
        )
        return cursor.lastrowid


def query_flights(
    origin: str | None = None,
    destination: str | None = None,
    date_from: str | None = None,
    date_to: str | None = None,
    limit: int = 100,
    offset: int = 0,
) -> list[dict]:
    clauses: list[str] = []
    params: list = []

    if origin:
        clauses.append("s.origin = ?")
        params.append(origin.upper())
    if destination:
        clauses.append("s.destination = ?")
        params.append(destination.upper())
    if date_from:
        clauses.append("s.departure_date >= ?")
        params.append(date_from)
    if date_to:
        clauses.append("s.departure_date <= ?")
        params.append(date_to)

    where = f"WHERE {' AND '.join(clauses)}" if clauses else ""

    query = f"""
        SELECT f.id, f.search_id, f.raw_json, f.endpoint_url, f.user_agent, f.created_at,
               s.origin, s.destination, s.departure_date, s.return_date, s.search_url
        FROM flights f
        LEFT JOIN searches s ON f.search_id = s.id
        {where}
        ORDER BY f.created_at DESC
        LIMIT ? OFFSET ?
    """
    params.extend([limit, offset])

    with get_connection() as conn:
        rows = conn.execute(query, params).fetchall()
        return [dict(row) for row in rows]


def count_flights() -> int:
    with get_connection() as conn:
        row = conn.execute("SELECT COUNT(*) as cnt FROM flights").fetchone()
        return row["cnt"]
