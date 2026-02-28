from pydantic import BaseModel, Field
from typing import Any


class FlightDataPayload(BaseModel):
    """Payload sent by the Chrome Extension after intercepting a network response."""

    raw_json: Any = Field(..., description="Raw JSON body captured from the Google Flights API response")
    endpoint_url: str | None = Field(None, description="The URL of the intercepted request")
    search_url: str | None = Field(None, description="The Google Flights search URL visible in the address bar")
    timestamp: str | None = Field(None, description="ISO timestamp of capture")
    user_agent: str | None = Field(None, description="Browser User-Agent string")
    origin: str | None = Field(None, description="Departure airport code (e.g. SFO)")
    destination: str | None = Field(None, description="Arrival airport code (e.g. JFK)")
    departure_date: str | None = Field(None, description="Departure date YYYY-MM-DD")
    return_date: str | None = Field(None, description="Return date YYYY-MM-DD")


class FlightDataResponse(BaseModel):
    id: int
    search_id: int
    message: str = "stored"


class FlightRecord(BaseModel):
    id: int
    search_id: int | None
    raw_json: str
    endpoint_url: str | None
    user_agent: str | None
    created_at: str
    origin: str | None
    destination: str | None
    departure_date: str | None
    return_date: str | None
    search_url: str | None


class FlightsListResponse(BaseModel):
    count: int
    results: list[FlightRecord]


class HealthResponse(BaseModel):
    status: str = "ok"
    total_flights: int
    db_path: str
