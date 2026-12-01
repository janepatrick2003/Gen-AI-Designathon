import asyncio
import base64
import hashlib
import hmac
import json
import re
import time
from datetime import datetime
from pathlib import Path
from typing import Any, Literal
from urllib.parse import parse_qs
from xml.sax.saxutils import escape as xml_escape

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, Request, Response, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
import uvicorn

# Load backend/.env regardless of the working directory the server is started from.
load_dotenv(Path(__file__).resolve().with_name(".env"))

from config import env, env_list, require, require_int  # noqa: E402

from database import (  # noqa: E402
    add_real_passenger_to_event,
    approve_event_and_dispatch,
    get_all_events,
    get_next_event_id,
    get_station_telemetry,
    get_voice_call,
    notification_event_id,
    persist_approval_and_notifications,
    retry_notification_once,
    save_event,
    save_station_telemetry,
    save_vision_scan,
    save_voice_call,
    save_voice_session,
    save_work_order,
    seed_initial_db_if_empty,
    update_event_lifecycle,
    update_voice_call,
    update_work_order_status,
)
from langgraph_agents import (  # noqa: E402
    VoiceRebookError,
    language_display_name,
    new_session_id,
    run_dispatch_langgraph,
    run_disruption_langgraph,
    run_outbound_call_rebook_langgraph,
    run_vision_crowd_langgraph,
    run_voice_rebook_langgraph,
    run_work_order_langgraph,
)
from notifier import (  # noqa: E402
    build_recovery_alternatives,
    compose_outbound_call_prompt,
    normalize_phone_e164,
    place_outbound_voice_call,
)

seed_initial_db_if_empty()

app = FastAPI(title="BackOnTrack API", version="2.0.0")

# The Vite dev server proxies /api and /ws, so the browser normally talks same-origin and
# needs no CORS. List extra origins (comma-separated) in CORS_ALLOWED_ORIGINS when the UI is
# served from a different origin.
app.add_middleware(
    CORSMiddleware,
    allow_origins=env_list("CORS_ALLOWED_ORIGINS"),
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
    preferredChannel: Literal["SMS", "WhatsApp", "Push", "Email"] = "Email"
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
        "service": "BackOnTrack Operations Engine",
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
    event = next((e for e in get_all_events() if e["id"] == event_id), None)
    if not event:
        raise HTTPException(status_code=404, detail="Event not found")
    if event.get("approvalRecord") and (
        req.lifecycle != "Approved & Notified"
        or (req.selectedOptionId and req.selectedOptionId != event.get("selectedOptionId"))
    ):
        # An approved plan has already notified travelers; changing it would desync the record.
        raise HTTPException(status_code=409, detail="This plan is already approved and travelers were notified.")
    update_event_lifecycle(event_id, req.lifecycle, req.selectedOptionId)
    message: dict[str, Any] = {"type": "event:updated", "eventId": event_id, "lifecycle": req.lifecycle}
    # None means "unchanged" (the database keeps the current plan); broadcasting null made the
    # console clear its selected plan while the database still had it.
    if req.selectedOptionId is not None:
        message["selectedOptionId"] = req.selectedOptionId
    await ws_manager.broadcast(message)
    return {"ok": True}


def _contact_error(channel: str, contact: str) -> str | None:
    digits = "".join(ch for ch in contact if ch.isdigit())
    if channel in ("SMS", "WhatsApp") and not (10 <= len(digits) <= 15 and not re.search(r"[A-Za-z@]", contact)):
        return f"{channel} contact must be a phone number (10-15 digits, e.g. +919876543210)."
    if channel == "Email" and not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", contact):
        return "Email contact must be a valid email address."
    return None


@app.post("/api/events/{event_id}/passengers")
async def add_real_passenger(event_id: str, req: AddRealPassengerRequest) -> dict[str, Any]:
    event = next((e for e in get_all_events() if e["id"] == event_id), None)
    if not event:
        raise HTTPException(status_code=404, detail="Event not found")
    contact_problem = _contact_error(req.preferredChannel, req.contact.strip())
    if contact_problem:
        raise HTTPException(status_code=422, detail=contact_problem)
    if any(p["pnr"].upper() == req.pnr.strip().upper()[:8] for p in event.get("impactedPassengers", [])):
        raise HTTPException(status_code=409, detail=f"PNR {req.pnr.strip().upper()} is already on this manifest.")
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
    if event_id in _dispatching_events:
        raise HTTPException(status_code=409, detail=f"{event_id} is already being dispatched.")
    _dispatching_events.add(event_id)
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
    finally:
        _dispatching_events.discard(event_id)


@app.post("/api/notifications/{notification_id}/resend")
async def resend_notification(notification_id: str) -> dict[str, Any]:
    try:
        updated = retry_notification_once(notification_id)
        await ws_manager.broadcast({
            "type": "notification:dispatched",
            # Without eventId every console ignored this update, so retries never appeared live.
            "eventId": updated.get("eventId") or notification_event_id(notification_id),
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


def _verify_twilio_signature_if_enabled(request: Request, params: dict[str, str]) -> bool:
    auth_token = env("TWILIO_AUTH_TOKEN")
    public_base = env("PUBLIC_BASE_URL").rstrip("/")
    sig = request.headers.get("X-Twilio-Signature", "").strip()
    if not auth_token or not public_base:
        return True
    if not sig:
        # The webhooks are publicly reachable once PUBLIC_BASE_URL is set: unsigned requests are rejected.
        return False
    full_url = f"{public_base}{request.url.path}"
    data_str = full_url + "".join(f"{k}{params[k]}" for k in sorted(params.keys()))
    digest = hmac.new(auth_token.encode("utf-8"), data_str.encode("utf-8"), hashlib.sha1).digest()
    expected = base64.b64encode(digest).decode("utf-8")
    return hmac.compare_digest(expected, sig)


@app.api_route("/api/voice/twiml/outbound/{call_id}", methods=["GET", "POST"])
async def voice_twiml_outbound(call_id: str, request: Request) -> Response:
    call = get_voice_call(call_id)
    if not call:
        return Response(
            content='<Response><Say>Call session not found.</Say><Hangup/></Response>',
            media_type="application/xml",
            status_code=404,
        )

    raw_body = (await request.body()).decode("utf-8", errors="ignore")
    parsed_form = {k: v[0] for k, v in parse_qs(raw_body).items() if v}
    if not _verify_twilio_signature_if_enabled(request, parsed_form):
        raise HTTPException(status_code=403, detail="Invalid signature")

    public_base = env("PUBLIC_BASE_URL").rstrip("/")
    gather_url = xml_escape(f"{public_base}/api/voice/twiml/gather/{call_id}")
    lang = xml_escape(call.get("language") or "en-US")
    prompt_text = xml_escape(call["spokenPrompt"])

    twiml = (
        '<?xml version="1.0" encoding="UTF-8"?>'
        "<Response>"
        f'<Gather input="speech dtmf" action="{gather_url}" method="POST" speechTimeout="auto" language="{lang}">'
        f'<Say voice="alice" language="{lang}">{prompt_text}</Say>'
        "</Gather>"
        '<Say voice="alice">We did not hear a selection. Please check your BackOnTrack mobile pass or call support.</Say>'
        "</Response>"
    )
    return Response(content=twiml, media_type="application/xml")


@app.post("/api/voice/twiml/gather/{call_id}")
async def voice_twiml_gather(call_id: str, request: Request) -> Response:
    call = get_voice_call(call_id)
    if not call:
        return Response(
            content='<Response><Say>Call record not found.</Say><Hangup/></Response>',
            media_type="application/xml",
            status_code=404,
        )

    raw_body = (await request.body()).decode("utf-8", errors="ignore")
    form = {k: v[0] for k, v in parse_qs(raw_body).items() if v}
    if not _verify_twilio_signature_if_enabled(request, form):
        raise HTTPException(status_code=403, detail="Invalid signature")

    speech_result = form.get("SpeechResult", "").strip()
    digits = form.get("Digits", "").strip()
    events = get_all_events()
    event = next((e for e in events if e["id"] == call["eventId"]), None)
    if not event:
        return Response(
            content='<Response><Say>Disruption event not available.</Say><Hangup/></Response>',
            media_type="application/xml",
        )

    async def emit_call(msg: dict[str, Any]) -> None:
        await ws_manager.broadcast({"eventId": call["eventId"], **msg})

    result = await run_outbound_call_rebook_langgraph(
        event=event,
        call_record=call,
        # Never invent a keypad press: an empty reply must lead to a re-prompt, not "option 1".
        passenger_speech=speech_result or (f"Pressed {digits}" if digits else ""),
        digits=digits,
        emit=emit_call,
    )
    if not result["matched"]:
        heard = speech_result or (f"keypad {digits}" if digits else "no reply")
        updated_call = update_voice_call(
            call_id=call_id,
            call_status="Awaiting Clear Choice",
            status_detail=f"Re-prompting: {result['noMatchReason']} (heard: {heard})",
            passenger_speech=heard,
        )
        await ws_manager.broadcast({"type": "voice_call:updated", "eventId": call["eventId"], "call": updated_call})
        public_base = env("PUBLIC_BASE_URL").rstrip("/")
        gather_url = xml_escape(f"{public_base}/api/voice/twiml/gather/{call_id}")
        lang = xml_escape(call.get("language") or "en-US")
        options = " ".join(
            f"Say {a['index']} for {a['serviceCode']}." for a in call.get("alternatives", [])
        )
        reprompt = xml_escape(f"Sorry, I did not catch your choice. {options} Or press the number on your keypad.")
        twiml = (
            '<?xml version="1.0" encoding="UTF-8"?><Response>'
            f'<Gather input="speech dtmf" action="{gather_url}" method="POST" speechTimeout="auto" language="{lang}">'
            f'<Say voice="alice" language="{lang}">{reprompt}</Say></Gather>'
            '<Say voice="alice">We did not hear a selection. Please check your BackOnTrack mobile pass or call support.</Say>'
            "</Response>"
        )
        return Response(content=twiml, media_type="application/xml")

    updated_call = update_voice_call(
        call_id=call_id,
        call_status="Rebooked",
        status_detail="Confirmed via live phone speech",
        passenger_speech=speech_result or f"DTMF {digits}",
        selected_alternative=result["selectedAlternative"],
        rebooked_service=result["rebookedService"],
        confirmation_speech=result["confirmationSpeech"],
    )
    session = {
        "id": new_session_id(),
        "eventId": call["eventId"],
        "channel": "Phone",
        "language": call["language"],
        "detectedLanguage": language_display_name(call["language"]),
        "pnr": call["pnr"],
        "passengerName": call["passengerName"],
        "transcript": speech_result or f"DTMF {digits}",
        "intent": f"outbound_call_{result['selectedAlternative'].lower().replace(' ', '_')}",
        "rebookedService": result["rebookedService"],
        "replyText": result["confirmationSpeech"],
        "actionTaken": result["actionTaken"],
        "llmProvider": "autonomous-recovery-engine",
        "createdAt": datetime.now().strftime("%H:%M:%S PST"),
    }
    save_voice_session(session)
    await ws_manager.broadcast({
        "type": "voice_call:updated",
        "eventId": call["eventId"],
        "call": updated_call,
    })
    await ws_manager.broadcast({
        "type": "voice:rebook_completed",
        "eventId": call["eventId"],
        "session": session,
    })

    conf_xml = xml_escape(result["confirmationSpeech"])
    twiml = f'<?xml version="1.0" encoding="UTF-8"?><Response><Say voice="alice">{conf_xml}</Say><Hangup/></Response>'
    return Response(content=twiml, media_type="application/xml")


@app.post("/api/voice/twiml/status/{call_id}")
async def voice_twiml_status(call_id: str, request: Request) -> dict[str, Any]:
    call = get_voice_call(call_id)
    if not call:
        return {"ok": False}
    raw_body = (await request.body()).decode("utf-8", errors="ignore")
    form = {k: v[0] for k, v in parse_qs(raw_body).items() if v}
    if not _verify_twilio_signature_if_enabled(request, form):
        raise HTTPException(status_code=403, detail="Invalid signature")

    raw_status = form.get("CallStatus", "").lower()
    if call["callStatus"] != "Rebooked":
        mapped = {
            "queued": "Dialing",
            "ringing": "Ringing",
            "in-progress": "Speaking Alternatives",
            "completed": "Completed",
            "busy": "No Answer / Retry Ready",
            "no-answer": "No Answer / Retry Ready",
            "failed": "Call Failed",
        }.get(raw_status, call["callStatus"])
        updated = update_voice_call(call_id=call_id, call_status=mapped)
        await ws_manager.broadcast({
            "type": "voice_call:updated",
            "eventId": call["eventId"],
            "call": updated,
        })
    return {"ok": True}


# Incidents whose approval dispatch is running (guards against double sends to real travelers).
_dispatching_events: set[str] = set()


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
            # Echoed on results and errors so a console only finishes its own request; results are
            # broadcast to every tab and phone-call callbacks also arrive asynchronously.
            request_id = str(payload.get("requestId", "")).strip()[:64]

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
                        "requestId": request_id,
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
                        "requestId": request_id,
                        "station": station,
                        "event": generated_event,
                    })
                except Exception:
                    await websocket.send_json({
                        "type": "graph:error",
                        "scope": "disruption",
                        "requestId": request_id,
                        "message": "Disruption pipeline encountered an unexpected error. Please retry.",
                    })

            elif action == "run_dispatch_graph":
                record = payload.get("approval") or {}
                event_id = record.get("eventId")
                option_id = record.get("optionId")
                events = get_all_events()
                event = next((e for e in events if e["id"] == event_id), None)
                dispatch_error = {"type": "graph:error", "scope": "dispatch", "requestId": request_id, "eventId": event_id}
                if not event:
                    await websocket.send_json({**dispatch_error, "message": "Event not found"})
                    continue
                option = next((o for o in event["recoveryOptions"] if o["id"] == option_id), None)
                if not option:
                    await websocket.send_json({**dispatch_error, "message": "Option not found"})
                    continue
                if event_id in _dispatching_events:
                    # A second approval while the first is still sending would read "not sent yet"
                    # for every traveler and message real contacts twice.
                    await websocket.send_json({
                        **dispatch_error,
                        "message": f"{event_id} is already being dispatched; wait for it to finish.",
                    })
                    continue
                _dispatching_events.add(event_id)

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
                        "requestId": request_id,
                        "eventId": event_id,
                        "approvalRecord": record,
                        "notifications": dispatched,
                    })
                except ValueError as exc:
                    await websocket.send_json({**dispatch_error, "message": str(exc)})
                except Exception:
                    # Previously uncaught: it ended this socket and left the approval screen hanging.
                    await websocket.send_json({
                        **dispatch_error,
                        "message": "Dispatch pipeline encountered an error. Check the delivery log before retrying.",
                    })
                finally:
                    _dispatching_events.discard(event_id)

            elif action == "run_voice_rebook_graph":
                event_id = str(payload.get("eventId", "")).strip()
                channel = "Phone" if payload.get("channel") == "Phone" else "Kiosk"
                language = str(payload.get("language", "en-US")).strip()[:16]
                transcript = str(payload.get("transcript", "")).strip()
                pnr_hint = str(payload.get("pnr", "")).strip()[:10]
                # Echoed on the result/error so the console can tell its own request apart from
                # results broadcast by other tabs or by phone calls completing in the background.
                voice_error = {"type": "graph:error", "scope": "voice_rebook", "requestId": request_id, "eventId": event_id}
                if not transcript:
                    await websocket.send_json({**voice_error, "message": "Voice transcript cannot be empty."})
                    continue
                events = get_all_events()
                event = next((e for e in events if e["id"] == event_id), None)
                if not event:
                    await websocket.send_json({**voice_error, "message": "Event not found for voice session."})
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
                        "requestId": request_id,
                        "session": session,
                    })
                except VoiceRebookError as exc:
                    await websocket.send_json({**voice_error, "message": str(exc)})
                except Exception:
                    await websocket.send_json({
                        **voice_error,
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
                        "scope": "vision",
                        "requestId": request_id,
                        "message": "Invalid or oversized camera frame. Capture a JPEG/PNG frame under 3 MB.",
                    })
                    continue
                events = get_all_events()
                event = next((e for e in events if e["id"] == event_id), None)
                if not event:
                    await websocket.send_json({"type": "graph:error", "scope": "vision", "requestId": request_id, "message": "Event not found for vision scan."})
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
                        "requestId": request_id,
                        "eventId": event_id,
                        "scan": scan,
                    })
                except Exception:
                    await websocket.send_json({
                        "type": "graph:error",
                        "scope": "vision",
                        "requestId": request_id,
                        "message": "Vision crowd pipeline encountered an error. Please retry.",
                    })

            elif action == "run_work_order_graph":
                event_id = str(payload.get("eventId", "")).strip()
                subsystem = str(payload.get("subsystemFocus", "Traction Substation & Catenary")).strip()[:100]
                events = get_all_events()
                event = next((e for e in events if e["id"] == event_id), None)
                if not event:
                    await websocket.send_json({"type": "graph:error", "scope": "work_order", "requestId": request_id, "message": "Event not found for work order."})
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
                        "requestId": request_id,
                        "eventId": event_id,
                        "workOrder": wo,
                    })
                except Exception:
                    await websocket.send_json({
                        "type": "graph:error",
                        "scope": "work_order",
                        "requestId": request_id,
                        "message": "Work-order pipeline encountered an error. Please retry.",
                    })

            elif action == "initiate_recovery_call":
                event_id = str(payload.get("eventId", "")).strip()
                raw_phone = str(payload.get("phoneNumber", "")).strip()
                country_code = str(payload.get("countryCode", "")).strip() or env("DEFAULT_PHONE_COUNTRY_CODE")
                language = str(payload.get("language", "en-US")).strip()[:16]
                pnr_hint = str(payload.get("pnr", "")).strip()[:10]
                pax_name_hint = str(payload.get("passengerName", "")).strip()[:80]

                normalized_phone = normalize_phone_e164(raw_phone, country_code)
                digits_only = "".join(ch for ch in normalized_phone if ch.isdigit())
                if len(digits_only) < 10 or len(digits_only) > 15:
                    await websocket.send_json({
                        "type": "graph:error",
                        "scope": "voice_call",
                        "requestId": request_id,
                        "message": "Enter a valid 10-to-15 digit traveler phone number.",
                    })
                    continue

                events = get_all_events()
                event = next((e for e in events if e["id"] == event_id), None)
                if not event:
                    await websocket.send_json({"type": "graph:error", "scope": "voice_call", "requestId": request_id, "message": "Event not found for voice call."})
                    continue

                passengers = event.get("impactedPassengers", [])
                # A PNR that is not on this manifest must not be attached to another traveler's record.
                matched_pax = next(
                    (p for p in passengers if pnr_hint and p["pnr"].upper() == pnr_hint.upper()),
                    None if pnr_hint else (passengers[0] if passengers else None),
                )
                pax_name = pax_name_hint or (matched_pax["name"] if matched_pax else "Valued Traveler")
                pnr = pnr_hint or (matched_pax["pnr"] if matched_pax else "PRIORITY")
                pax_id = matched_pax["id"] if matched_pax else None

                selected_opt = next(
                    (o for o in event.get("recoveryOptions", []) if o["id"] == event.get("selectedOptionId")),
                    None,
                )
                alternatives = build_recovery_alternatives(event, selected_opt)
                spoken_prompt = compose_outbound_call_prompt(
                    passenger_name=pax_name,
                    pnr=pnr,
                    event_title=event["title"],
                    alternatives=alternatives,
                )

                call_id = new_session_id("CALL")
                # VOICE_CALL_PROVIDER=twilio dials a real phone through Twilio; anything else (the
                # default, "browser") runs the call in the console with browser TTS and speech-to-text.
                use_twilio_voice = env("VOICE_CALL_PROVIDER").lower() == "twilio"
                await ws_manager.broadcast({
                    "eventId": event_id,
                    "type": "agent:started",
                    "agent": "outbound_voice_caller_agent",
                    "label": "Outbound Recovery Call Agent",
                    "message": (
                        f"Dialing {normalized_phone} for {pax_name} ({pnr}) and preparing TTS alternatives..."
                        if use_twilio_voice
                        else f"Starting browser voice call for {pax_name} ({pnr}) and preparing TTS alternatives..."
                    ),
                })

                public_base = env("PUBLIC_BASE_URL").rstrip("/")
                twiml_url = f"{public_base}/api/voice/twiml/outbound/{call_id}" if public_base else None
                status_cb = f"{public_base}/api/voice/twiml/status/{call_id}" if public_base else None

                draft_call = {
                    "id": call_id,
                    "eventId": event_id,
                    "passengerId": pax_id,
                    "pnr": pnr,
                    "passengerName": pax_name,
                    "phoneNumber": normalized_phone,
                    "language": language,
                    "callMode": (
                        ("Telephony + Interactive TTS/STT" if public_base else "Voice Call Bridge (TTS/STT)")
                        if use_twilio_voice
                        else "Live Browser TTS/STT Call"
                    ),
                    "providerCallSid": "",
                    "callStatus": "Speaking Alternatives",
                    "statusDetail": "Preparing call...",
                    "alternatives": alternatives,
                    "spokenPrompt": spoken_prompt,
                    "passengerSpeech": "",
                    "selectedAlternative": "",
                    "rebookedService": "",
                    "confirmationSpeech": "",
                    "createdAt": datetime.now().strftime("%H:%M:%S PST"),
                }
                save_voice_call(draft_call)

                if use_twilio_voice:
                    placed_ok, call_sid, detail = await asyncio.to_thread(
                        place_outbound_voice_call,
                        normalized_phone,
                        spoken_prompt,
                        twiml_url,
                        status_cb,
                        language,
                    )
                else:
                    placed_ok, call_sid, detail = (
                        False,
                        "",
                        "Browser voice call active: alternatives are spoken on this device; "
                        "capture the traveler's reply with the microphone or type it",
                    )
                call_mode = (
                    "Real Phone Call (Two-Way)"
                    if (placed_ok and twiml_url)
                    else ("Real Phone Dialed + Live TTS/STT" if placed_ok else "Live Browser TTS/STT Call")
                )
                updated_call = save_voice_call({
                    **draft_call,
                    "callMode": call_mode,
                    "providerCallSid": call_sid,
                    "callStatus": "Ringing / Speaking Alternatives" if placed_ok else "Speaking Alternatives",
                    "statusDetail": detail,
                })

                await ws_manager.broadcast({
                    "eventId": event_id,
                    "type": "agent:completed",
                    "agent": "outbound_voice_caller_agent",
                    "label": "Outbound Recovery Call Agent",
                    "message": detail,
                })
                await ws_manager.broadcast({
                    "type": "voice_call:started",
                    "requestId": request_id,
                    "eventId": event_id,
                    "call": updated_call,
                })

            elif action == "complete_recovery_call_speech":
                call_id = str(payload.get("callId", "")).strip()
                passenger_speech = str(payload.get("passengerSpeech", "")).strip()
                digits = str(payload.get("digits", "")).strip()[:4]
                if not call_id or (not passenger_speech and not digits):
                    await websocket.send_json({
                        "type": "graph:error",
                        "scope": "voice_call",
                        "requestId": request_id,
                        "message": "Speak or enter the passenger's alternative choice to complete rebooking.",
                    })
                    continue

                call = get_voice_call(call_id)
                if not call:
                    await websocket.send_json({"type": "graph:error", "scope": "voice_call", "requestId": request_id, "message": "Call record not found."})
                    continue

                events = get_all_events()
                event = next((e for e in events if e["id"] == call["eventId"]), None)
                if not event:
                    await websocket.send_json({"type": "graph:error", "scope": "voice_call", "requestId": request_id, "message": "Parent event not found."})
                    continue

                async def emit_call_rebook(msg: dict[str, Any]) -> None:
                    await ws_manager.broadcast({"eventId": call["eventId"], **msg})

                try:
                    result = await run_outbound_call_rebook_langgraph(
                        event=event,
                        call_record=call,
                        passenger_speech=passenger_speech,
                        digits=digits,
                        emit=emit_call_rebook,
                    )
                    if not result["matched"]:
                        heard = passenger_speech or f"keypad {digits}"
                        updated_call = update_voice_call(
                            call_id=call_id,
                            call_status="Awaiting Clear Choice",
                            status_detail=f"Re-prompting: {result['noMatchReason']} (heard: {heard})",
                            passenger_speech=heard,
                        )
                        await ws_manager.broadcast({
                            "type": "voice_call:updated",
                            "eventId": call["eventId"],
                            "call": updated_call,
                        })
                        choices = ", ".join(
                            f"{a['index']} = {a['serviceCode']}" for a in call.get("alternatives", [])
                        )
                        await websocket.send_json({
                            "type": "graph:error",
                            "scope": "voice_call",
                            "requestId": request_id,
                            "eventId": call["eventId"],
                            "message": (
                                f"Couldn't confirm a choice from \"{heard}\" ({result['noMatchReason']}). "
                                f"Nothing was rebooked. Ask the traveler to say or press {choices}."
                            ),
                        })
                        continue
                    updated_call = update_voice_call(
                        call_id=call_id,
                        call_status="Rebooked",
                        status_detail="Confirmed via live speech-to-text rebooking",
                        passenger_speech=passenger_speech or f"DTMF {digits}",
                        selected_alternative=result["selectedAlternative"],
                        rebooked_service=result["rebookedService"],
                        confirmation_speech=result["confirmationSpeech"],
                    )
                    session = {
                        "id": new_session_id(),
                        "eventId": call["eventId"],
                        "channel": "Phone",
                        "language": call["language"],
                        "detectedLanguage": language_display_name(call["language"]),
                        "pnr": call["pnr"],
                        "passengerName": call["passengerName"],
                        "transcript": f"[{call['phoneNumber']}] {passenger_speech or digits}",
                        "intent": f"outbound_call_{result['selectedAlternative'].lower().replace(' ', '_')}",
                        "rebookedService": result["rebookedService"],
                        "replyText": result["confirmationSpeech"],
                        "actionTaken": result["actionTaken"],
                        "llmProvider": "autonomous-recovery-engine",
                        "createdAt": datetime.now().strftime("%H:%M:%S PST"),
                    }
                    save_voice_session(session)
                    await ws_manager.broadcast({
                        "type": "voice_call:updated",
                        "eventId": call["eventId"],
                        "call": updated_call,
                    })
                    await ws_manager.broadcast({
                        "type": "voice:rebook_completed",
                        "eventId": call["eventId"],
                        "callRequestId": request_id,
                        "session": session,
                    })
                except Exception:
                    await websocket.send_json({
                        "type": "graph:error",
                        "scope": "voice_call",
                        "requestId": request_id,
                        "message": "Call rebooking pipeline encountered an error. Please retry.",
                    })

    except WebSocketDisconnect:
        ws_manager.disconnect(websocket)


if __name__ == "__main__":
    host = require("BACKEND_HOST", "interface the API server binds to")
    port = require_int("BACKEND_PORT", "port the API server listens on")
    print(f"Starting BackOnTrack Operations Backend on http://{host}:{port}")
    uvicorn.run("main:app", host=host, port=port, reload=False)
