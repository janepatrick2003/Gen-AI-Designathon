import json
import os
from typing import Any, Literal

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, WebSocket, WebSocketDisconnect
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
    persist_approval_and_notifications,
    retry_notification_once,
    save_event,
    save_station_telemetry,
    save_vision_scan,
    save_voice_session,
    save_work_order,
    seed_initial_db_if_empty,
    update_event_lifecycle,
    update_work_order_status,
)
from langgraph_agents import (  # noqa: E402
    run_dispatch_langgraph,
    run_disruption_langgraph,
    run_vision_crowd_langgraph,
    run_voice_rebook_langgraph,
    run_work_order_langgraph,
)
from llm_client import get_llm_provider_name  # noqa: E402

seed_initial_db_if_empty()

app = FastAPI(title="Meridian Dispatch API", version="2.0.0")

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


class ConnectionManager:
    def __init__(self) -> None:
        self.active_connections: list[WebSocket] = []

    async def connect(self, websocket: WebSocket) -> None:
        await websocket.accept()
        self.active_connections.append(websocket)

    def disconnect(self, websocket: WebSocket) -> None:
        if websocket in self.active_connections:
            self.active_connections.remove(websocket)

    async def broadcast(self, payload: dict[str, Any]) -> None:
        dead: list[WebSocket] = []
        for connection in self.active_connections:
            try:
                await connection.send_json(payload)
            except Exception:
                dead.append(connection)
        for d in dead:
            self.disconnect(d)


ws_manager = ConnectionManager()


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


class WorkOrderStatusRequest(BaseModel):
    status: Literal["Dispatched", "In Progress", "Completed"]


@app.get("/api/health")
def health_check() -> dict[str, Any]:
    return {
        "status": "ok",
        "service": "Meridian Dispatch Operations Engine",
    }


@app.get("/api/events")
def list_events() -> dict[str, Any]:
    return {
        "events": get_all_events(),
    }


@app.get("/api/telemetry/station")
def read_station() -> dict[str, Any]:
    return {"station": get_station_telemetry()}


@app.patch("/api/events/{event_id}/lifecycle")
async def patch_lifecycle(event_id: str, req: LifecycleRequest) -> dict[str, Any]:
    update_event_lifecycle(event_id, req.lifecycle, req.selectedOptionId)
    await ws_manager.broadcast({
        "type": "event:updated",
        "eventId": event_id,
        "lifecycle": req.lifecycle,
        "selectedOptionId": req.selectedOptionId,
    })
    return {"ok": True}


@app.post("/api/events/{event_id}/passengers")
async def add_real_passenger(event_id: str, req: AddRealPassengerRequest) -> dict[str, Any]:
    passenger = add_real_passenger_to_event(event_id, req.model_dump())
    await ws_manager.broadcast({
        "type": "passenger:added",
        "eventId": event_id,
        "passenger": passenger,
    })
    return {"ok": True, "passenger": passenger}


@app.post("/api/events/{event_id}/approve")
async def approve_plan_rest(event_id: str, req: ApprovalRequest) -> dict[str, Any]:
    if req.eventId != event_id:
        raise HTTPException(status_code=400, detail="Mismatched event ID")
    try:
        notifications = approve_event_and_dispatch(req.model_dump())
        await ws_manager.broadcast({
            "type": "dispatch:completed",
            "eventId": event_id,
            "approvalRecord": req.model_dump(),
            "notifications": notifications,
        })
        return {"ok": True, "notifications": notifications}
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@app.post("/api/notifications/{notification_id}/resend")
async def resend_notification(notification_id: str) -> dict[str, Any]:
    try:
        updated = retry_notification_once(notification_id)
        await ws_manager.broadcast({
            "type": "notification:dispatched",
            "notification": updated,
            "message": f"Retry result for {updated['passengerName']}: {updated['status']}",
        })
        return {"ok": True, "notification": updated}
    except PermissionError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@app.patch("/api/work-orders/{work_order_id}")
async def patch_work_order_status(
    work_order_id: str, req: WorkOrderStatusRequest
) -> dict[str, Any]:
    try:
        updated = update_work_order_status(work_order_id, req.status)
        await ws_manager.broadcast({
            "type": "work_order:updated",
            "eventId": updated["eventId"],
            "workOrder": updated,
        })
        return {"ok": True, "workOrder": updated}
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@app.websocket("/ws/agents")
async def agents_websocket(websocket: WebSocket) -> None:
    await ws_manager.connect(websocket)
    await websocket.send_json({
        "type": "ws:connected",
        "message": "Live Autonomous Operations Stream Connected",
    })

    try:
        while True:
            raw = await websocket.receive_text()
            payload = json.loads(raw)
            action = payload.get("action")

            if action == "run_disruption_graph":
                source = "asset_health" if payload.get("source") == "asset_health" else "weather"
                params_model = WeatherParamsModel(**(payload.get("params") or {}))
                params = params_model.model_dump()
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

                effective_source = source
                if source == "weather" and not has_weather_breach and has_asset_breach:
                    effective_source = "asset_health"
                elif source == "asset_health" and not has_asset_breach and has_weather_breach:
                    effective_source = "weather"

                if not has_weather_breach and not has_asset_breach:
                    await websocket.send_json({
                        "type": "graph:nominal",
                        "station": station,
                        "message": "Telemetry parameters are within nominal thresholds. Breach a limit to trigger autonomous recovery agents.",
                    })
                    continue

                new_id = get_next_event_id()

                async def emit_to_clients(msg: dict[str, Any]) -> None:
                    await ws_manager.broadcast({"eventId": new_id, **msg})

                try:
                    generated_event = await run_disruption_langgraph(
                        event_id=new_id,
                        source=effective_source,
                        params=params,
                        emit=emit_to_clients,
                    )
                    save_event(generated_event)
                    await ws_manager.broadcast({
                        "type": "graph:disruption_ready",
                        "station": station,
                        "event": generated_event,
                    })
                except Exception:
                    await websocket.send_json({
                        "type": "graph:error",
                        "message": "Disruption pipeline encountered an unexpected error. Please retry.",
                    })

            elif action == "run_dispatch_graph":
                record = payload.get("approval") or {}
                event_id = record.get("eventId")
                option_id = record.get("optionId")
                events = get_all_events()
                event = next((e for e in events if e["id"] == event_id), None)
                if not event:
                    await websocket.send_json({"type": "graph:error", "message": "Event not found"})
                    continue
                option = next((o for o in event["recoveryOptions"] if o["id"] == option_id), None)
                if not option:
                    await websocket.send_json({"type": "graph:error", "message": "Option not found"})
                    continue

                existing_sent_map = {
                    n["passengerId"]: bool(n.get("sentOnce")) for n in event.get("notifications", [])
                }

                async def emit_dispatch(msg: dict[str, Any]) -> None:
                    await ws_manager.broadcast({"eventId": event_id, **msg})

                try:
                    dispatched = await run_dispatch_langgraph(
                        event=event,
                        option=option,
                        approval_record=record,
                        existing_sent_map=existing_sent_map,
                        emit=emit_dispatch,
                    )
                    persist_approval_and_notifications(record, dispatched)
                    await ws_manager.broadcast({
                        "type": "dispatch:completed",
                        "eventId": event_id,
                        "approvalRecord": record,
                        "notifications": dispatched,
                    })
                except ValueError as exc:
                    await websocket.send_json({"type": "graph:error", "message": str(exc)})

            elif action == "run_voice_rebook_graph":
                event_id = str(payload.get("eventId", "")).strip()
                channel = "Phone" if payload.get("channel") == "Phone" else "Kiosk"
                language = str(payload.get("language", "en-US")).strip()[:16]
                transcript = str(payload.get("transcript", "")).strip()
                pnr_hint = str(payload.get("pnr", "")).strip()[:10]
                if not transcript:
                    await websocket.send_json({"type": "graph:error", "message": "Voice transcript cannot be empty."})
                    continue
                events = get_all_events()
                event = next((e for e in events if e["id"] == event_id), None)
                if not event:
                    await websocket.send_json({"type": "graph:error", "message": "Event not found for voice session."})
                    continue

                async def emit_voice(msg: dict[str, Any]) -> None:
                    await ws_manager.broadcast({"eventId": event_id, **msg})

                try:
                    session = await run_voice_rebook_langgraph(
                        event=event,
                        channel=channel,
                        language=language,
                        transcript=transcript,
                        pnr_hint=pnr_hint,
                        emit=emit_voice,
                    )
                    save_voice_session(session)
                    await ws_manager.broadcast({
                        "type": "voice:rebook_completed",
                        "eventId": event_id,
                        "session": session,
                    })
                except Exception:
                    await websocket.send_json({
                        "type": "graph:error",
                        "message": "Voice rebooking pipeline encountered an error. Please retry.",
                    })

            elif action == "run_vision_crowd_graph":
                event_id = str(payload.get("eventId", "")).strip()
                zone_name = str(payload.get("zoneName", "Gate B12 Kiosk")).strip()[:80]
                image_data_url = str(payload.get("imageDataUrl", "")).strip()
                allowed_prefixes = ("data:image/jpeg;base64,", "data:image/png;base64,", "data:image/webp;base64,")
                if not image_data_url.startswith(allowed_prefixes) or len(image_data_url) > 3_500_000:
                    await websocket.send_json({
                        "type": "graph:error",
                        "message": "Invalid or oversized camera frame. Capture a JPEG/PNG frame under 3 MB.",
                    })
                    continue
                events = get_all_events()
                event = next((e for e in events if e["id"] == event_id), None)
                if not event:
                    await websocket.send_json({"type": "graph:error", "message": "Event not found for vision scan."})
                    continue

                async def emit_vision(msg: dict[str, Any]) -> None:
                    await ws_manager.broadcast({"eventId": event_id, **msg})

                try:
                    scan = await run_vision_crowd_langgraph(
                        event=event,
                        zone_name=zone_name,
                        image_data_url=image_data_url,
                        emit=emit_vision,
                    )
                    save_vision_scan(scan)
                    await ws_manager.broadcast({
                        "type": "vision:scan_completed",
                        "eventId": event_id,
                        "scan": scan,
                    })
                except Exception:
                    await websocket.send_json({
                        "type": "graph:error",
                        "message": "Vision crowd pipeline encountered an error. Please retry.",
                    })

            elif action == "run_work_order_graph":
                event_id = str(payload.get("eventId", "")).strip()
                subsystem = str(payload.get("subsystemFocus", "Traction Substation & Catenary")).strip()[:100]
                events = get_all_events()
                event = next((e for e in events if e["id"] == event_id), None)
                if not event:
                    await websocket.send_json({"type": "graph:error", "message": "Event not found for work order."})
                    continue

                async def emit_wo(msg: dict[str, Any]) -> None:
                    await ws_manager.broadcast({"eventId": event_id, **msg})

                try:
                    wo = await run_work_order_langgraph(
                        event=event,
                        subsystem_focus=subsystem,
                        emit=emit_wo,
                    )
                    save_work_order(wo)
                    await ws_manager.broadcast({
                        "type": "work_order:created",
                        "eventId": event_id,
                        "workOrder": wo,
                    })
                except Exception:
                    await websocket.send_json({
                        "type": "graph:error",
                        "message": "Work-order pipeline encountered an error. Please retry.",
                    })

    except WebSocketDisconnect:
        ws_manager.disconnect(websocket)


if __name__ == "__main__":
    host = os.getenv("BACKEND_HOST", "0.0.0.0")
    port = int(os.getenv("BACKEND_PORT", "8000"))
    print(f"Starting Meridian Dispatch Operations Backend on http://{host}:{port}")
    uvicorn.run("main:app", host=host, port=port, reload=False)
