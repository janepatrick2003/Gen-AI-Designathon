import os
import random
from typing import Any, Literal

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
import uvicorn

load_dotenv()

from database import (  # noqa: E402
    add_real_passenger_to_event,
    approve_event_and_dispatch,
    get_all_events,
    get_next_event_id,
    get_station_telemetry,
    retry_notification_once,
    save_event,
    save_station_telemetry,
    seed_initial_db_if_empty,
    update_event_lifecycle,
)
from llm_client import get_llm_provider_name  # noqa: E402
from simulation_engine import evaluate_disruption_from_params  # noqa: E402

seed_initial_db_if_empty()

app = FastAPI(title="Meridian Dispatch API", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class WeatherParamsModel(BaseModel):
    hubCode: Literal["DEN", "ORD", "EWR", "SEA", "BOS"] = "DEN"
    crosswindKt: float = 56
    windShearKt: float = 28
    rvrFt: int = 1400
    icingMm: float = 3.2
    temperatureC: float = -2
    catenaryVoltageKv: float = 24.8
    hydraulicPsi: int = 3020
    bearingTempC: float = 62


class SimulateRequest(BaseModel):
    source: Literal["weather", "asset_health"] = "weather"
    params: WeatherParamsModel


class PulseRequest(BaseModel):
    triggerDisruption: bool = False


class LifecycleRequest(BaseModel):
    lifecycle: Literal["Detected", "Under Review", "Plan Selected", "Approved & Notified"]
    selectedOptionId: str | None = None


class AddRealPassengerRequest(BaseModel):
    name: str = Field(..., min_length=2)
    pnr: str = Field(..., min_length=4, max_length=10)
    serviceCode: str = Field(..., min_length=2)
    mode: Literal["Flight", "Rail"] = "Flight"
    tier: Literal["Executive", "Priority", "Standard"] = "Executive"
    connectionRisk: Literal["Missed (<20m)", "Tight (<40m)", "Direct / Safe"] = "Missed (<20m)"
    preferredChannel: Literal["SMS", "Push", "Email"] = "Email"
    contact: str = Field(..., min_length=3)
    specialAssistance: str | None = None
    recommendedAction: str | None = None


class ApprovalRequest(BaseModel):
    eventId: str
    optionId: str
    optionTitle: str
    approvedBy: str
    approvedAt: str
    dispatchNote: str = ""
    checklistConfirmed: dict[str, bool]


@app.get("/api/health")
def health_check() -> dict[str, Any]:
    return {
        "status": "ok",
        "llmProvider": get_llm_provider_name(),
        "database": "sqlite3",
    }


@app.get("/api/events")
def list_events() -> dict[str, Any]:
    return {
        "events": get_all_events(),
        "llmProvider": get_llm_provider_name(),
    }


@app.get("/api/telemetry/station")
def read_station() -> dict[str, Any]:
    return {"station": get_station_telemetry()}


@app.post("/api/telemetry/simulate")
def simulate_disruption(req: SimulateRequest) -> dict[str, Any]:
    params = req.params.model_dump()
    station = save_station_telemetry(params)

    has_weather_breach = (
        params["crosswindKt"] > 35
        or params["windShearKt"] > 15
        or params["rvrFt"] < 2400
        or params["icingMm"] > 4
    )
    has_asset_breach = (
        params["catenaryVoltageKv"] < 21
        or params["hydraulicPsi"] < 2800
        or params["bearingTempC"] > 85
    )

    effective_source = req.source
    if req.source == "weather" and not has_weather_breach and has_asset_breach:
        effective_source = "asset_health"
    elif req.source == "asset_health" and not has_asset_breach and has_weather_breach:
        effective_source = "weather"

    if not has_weather_breach and not has_asset_breach:
        return {
            "station": station,
            "breached": False,
            "event": None,
            "message": "Telemetry parameters saved within nominal envelope. Breach a threshold to trigger a disruption.",
        }

    new_id = get_next_event_id()
    event = evaluate_disruption_from_params(
        event_id=new_id,
        source=effective_source,
        params=params,
        use_llm=True,
    )
    save_event(event)
    return {
        "station": station,
        "breached": True,
        "event": event,
    }


@app.post("/api/telemetry/pulse")
def pulse_telemetry(req: PulseRequest) -> dict[str, Any]:
    current = get_station_telemetry()
    if req.triggerDisruption:
        next_wind = max(46, min(68, round(current["crosswindKt"] + random.uniform(-4, 10))))
        next_shear = max(19, min(36, round(current["windShearKt"] + random.uniform(-2, 6))))
        next_rvr = min(1800, max(600, round(current["rvrFt"] + random.uniform(-250, 150))))
    else:
        next_wind = max(12, min(68, round(current["crosswindKt"] + random.uniform(-3, 5))))
        next_shear = max(4, min(36, round(current["windShearKt"] + random.uniform(-3, 3))))
        next_rvr = max(600, min(6000, round(current["rvrFt"] + random.uniform(-250, 250))))

    updated_params = {
        "hubCode": current["hubCode"],
        "crosswindKt": next_wind,
        "windShearKt": next_shear,
        "rvrFt": next_rvr,
        "icingMm": current["icingMm"],
        "temperatureC": current["temperatureC"],
        "catenaryVoltageKv": current["catenaryVoltageKv"],
        "hydraulicPsi": current["hydraulicPsi"],
        "bearingTempC": current["bearingTempC"],
    }
    station = save_station_telemetry(updated_params)

    if req.triggerDisruption:
        hub_choice = random.choice(["DEN", "SEA", "ORD", "EWR", "BOS"])
        pulse_params = {**updated_params, "hubCode": hub_choice}
        new_id = get_next_event_id()
        event = evaluate_disruption_from_params(
            event_id=new_id,
            source="weather",
            params=pulse_params,
            use_llm=True,
        )
        save_event(event)
        return {"station": station, "event": event}

    return {"station": station, "event": None}


@app.patch("/api/events/{event_id}/lifecycle")
def patch_lifecycle(event_id: str, req: LifecycleRequest) -> dict[str, Any]:
    update_event_lifecycle(event_id, req.lifecycle, req.selectedOptionId)
    return {"ok": True}


@app.post("/api/events/{event_id}/passengers")
def add_real_passenger(event_id: str, req: AddRealPassengerRequest) -> dict[str, Any]:
    passenger = add_real_passenger_to_event(event_id, req.model_dump())
    return {"ok": True, "passenger": passenger}


@app.post("/api/events/{event_id}/approve")
def approve_plan(event_id: str, req: ApprovalRequest) -> dict[str, Any]:
    if req.eventId != event_id:
        raise HTTPException(status_code=400, detail="Mismatched event ID")
    try:
        notifications = approve_event_and_dispatch(req.model_dump())
        return {"ok": True, "notifications": notifications}
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@app.post("/api/notifications/{notification_id}/resend")
def resend_notification(notification_id: str) -> dict[str, Any]:
    try:
        updated = retry_notification_once(notification_id)
        return {"ok": True, "notification": updated}
    except PermissionError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


if __name__ == "__main__":
    host = os.getenv("BACKEND_HOST", "0.0.0.0")
    port = int(os.getenv("BACKEND_PORT", "8000"))
    print(f"Starting Meridian Dispatch Python Backend ({get_llm_provider_name()}) on http://{host}:{port}")
    uvicorn.run("main:app", host=host, port=port, reload=False)
