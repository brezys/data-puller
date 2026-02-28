# Personal Google Flights Scraper

A Chrome Extension + FastAPI backend that captures structured flight data from Google Flights by intercepting the browser's network traffic — no headless automation, no paid APIs.

> **Disclaimer:** This tool violates Google's Terms of Service. It is for personal educational use only. Do not distribute.

## Architecture

```
[Chrome Browser]
  └── Content Script injects fetch/XHR override into Google Flights page
        └── Captured API responses forwarded via postMessage
              └── Background Service Worker buffers & sends to backend

[Python FastAPI Backend]
  └── POST /api/v1/flight-data  — receives & stores raw JSON
  └── GET  /api/v1/flights      — query stored flight data
  └── GET  /api/v1/health       — server status
  └── SQLite database (local file)
```

## Quick Start

### 1. Backend

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt

# Optional: set a real API key (defaults to "dev-api-key-change-me")
export FLIGHTS_API_KEY="your-secret-key"

uvicorn app:app --host 127.0.0.1 --port 8000 --reload
```

The API is now running at `http://127.0.0.1:8000`. Verify with:

```bash
curl http://127.0.0.1:8000/api/v1/health
```

### 2. Chrome Extension

1. Open Chrome and go to `chrome://extensions/`.
2. Enable **Developer mode** (top-right toggle).
3. Click **Load unpacked** and select the `extension/` folder.
4. Note the **Extension ID** shown on the card (e.g. `abcdef1234567890`).
5. *(Optional)* Set the `ALLOWED_EXTENSION_IDS` env var on the backend to lock CORS:
   ```bash
   export ALLOWED_EXTENSION_IDS="your-extension-id"
   ```
6. Click the extension icon in the toolbar to open the popup.
7. Enter your backend URL and API key, then click **Save Settings**.
8. Toggle **Capture Mode** to **On**.

### 3. Capture Flight Data

1. Navigate to [Google Flights](https://www.google.com/travel/flights).
2. Perform a flight search manually.
3. The extension intercepts the API responses in the background.
4. Open the popup to see capture status and buffer count.
5. Click **Force Sync** to flush any buffered items.

### 4. Query Stored Data

```bash
# All flights
curl http://127.0.0.1:8000/api/v1/flights

# Filter by route
curl "http://127.0.0.1:8000/api/v1/flights?origin=SFO&destination=JFK"

# Filter by date range
curl "http://127.0.0.1:8000/api/v1/flights?date_from=2026-03-01&date_to=2026-04-01"
```

## Running Tests

```bash
cd backend
source .venv/bin/activate
pytest test_app.py -v
```

## Project Structure

```
flights/
├── backend/
│   ├── app.py              # FastAPI application
│   ├── config.py           # Environment-based configuration
│   ├── database.py         # SQLite schema, queries, connection management
│   ├── models.py           # Pydantic request/response models
│   ├── test_app.py         # Pytest test suite
│   └── requirements.txt
├── extension/
│   ├── manifest.json       # Manifest V3 configuration
│   ├── background.js       # Service worker (buffering, retries, backend comms)
│   ├── content.js          # Content script (injects interceptor, bridges messages)
│   ├── injected.js         # MAIN world script (patches fetch/XHR)
│   ├── popup.html          # Extension popup UI
│   ├── popup.js            # Popup logic
│   └── icons/              # Extension icons
└── README.md
```

## Configuration

| Environment Variable       | Default                    | Description                          |
| -------------------------- | -------------------------- | ------------------------------------ |
| `FLIGHTS_API_KEY`          | `dev-api-key-change-me`    | API key for write endpoints          |
| `FLIGHTS_DB_PATH`          | `database.db`              | Path to SQLite database file         |
| `ALLOWED_EXTENSION_IDS`    | *(empty)*                  | Comma-separated Chrome extension IDs |

## Security Notes

- The backend defaults to `localhost`. If exposing to the internet, use HTTPS and a strong API key.
- The extension filters out Authorization headers and only captures flight-related API traffic.
- No Google account tokens or personal data are stored — only raw flight search responses.
