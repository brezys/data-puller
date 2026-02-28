from contextlib import asynccontextmanager

from fastapi import FastAPI, Header, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware

from config import API_KEY, ALLOWED_EXTENSION_IDS
from database import init_db, insert_search, insert_flight, query_flights, count_flights, get_db_path
from models import (
    FlightDataPayload,
    FlightDataResponse,
    FlightsListResponse,
    HealthResponse,
)


@asynccontextmanager
async def lifespan(application: FastAPI):
    init_db()
    yield


app = FastAPI(title="Personal Google Flights Scraper", version="0.1.0", lifespan=lifespan)

allowed_origins = ["http://127.0.0.1:8000", "http://localhost:8000"]
for ext_id in ALLOWED_EXTENSION_IDS:
    allowed_origins.append(f"chrome-extension://{ext_id}")

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def _verify_api_key(x_api_key: str | None):
    if not x_api_key or x_api_key != API_KEY:
        raise HTTPException(status_code=401, detail="Invalid or missing API key")


@app.post("/api/v1/flight-data", response_model=FlightDataResponse)
def receive_flight_data(
    payload: FlightDataPayload,
    x_api_key: str | None = Header(None),
):
    _verify_api_key(x_api_key)

    search_id = insert_search(
        origin=payload.origin,
        destination=payload.destination,
        departure_date=payload.departure_date,
        return_date=payload.return_date,
        search_url=payload.search_url,
    )

    flight_id = insert_flight(
        search_id=search_id,
        raw_json=payload.raw_json,
        endpoint_url=payload.endpoint_url,
        user_agent=payload.user_agent,
    )

    return FlightDataResponse(id=flight_id, search_id=search_id)


@app.get("/api/v1/flights", response_model=FlightsListResponse)
def list_flights(
    origin: str | None = Query(None, description="Filter by departure airport code"),
    destination: str | None = Query(None, description="Filter by arrival airport code"),
    date_from: str | None = Query(None, description="Departure date lower bound (YYYY-MM-DD)"),
    date_to: str | None = Query(None, description="Departure date upper bound (YYYY-MM-DD)"),
    limit: int = Query(100, ge=1, le=1000),
    offset: int = Query(0, ge=0),
):
    results = query_flights(
        origin=origin,
        destination=destination,
        date_from=date_from,
        date_to=date_to,
        limit=limit,
        offset=offset,
    )
    return FlightsListResponse(count=len(results), results=results)


@app.get("/api/v1/health", response_model=HealthResponse)
def health():
    return HealthResponse(
        total_flights=count_flights(),
        db_path=get_db_path(),
    )
