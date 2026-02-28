import os

API_KEY = os.environ.get("FLIGHTS_API_KEY", "dev-api-key-change-me")
DATABASE_PATH = os.environ.get("FLIGHTS_DB_PATH", "database.db")
ALLOWED_EXTENSION_IDS: list[str] = [
    ext_id.strip()
    for ext_id in os.environ.get("ALLOWED_EXTENSION_IDS", "").split(",")
    if ext_id.strip()
]
