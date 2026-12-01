import json
import os
import sqlite3
import time
from contextlib import contextmanager
from datetime import datetime
from typing import Any, Iterator

from config import demo_contact_items
from notifier import compose_and_dispatch_once
from simulation_engine import HUB_METADATA, evaluate_disruption_from_params

DATA_DIR = os.path.join(os.path.dirname(__file__), "data")
os.makedirs(DATA_DIR, exist_ok=True)
DB_PATH = os.path.join(DATA_DIR, "meridian.db")


@contextmanager
def get_conn() -> Iterator[sqlite3.Connection]:
    conn = sqlite3.connect(DB_PATH, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    try:
        yield conn
        conn.commit()
    finally:
        conn.close()


def init_db() -> None:
    with get_conn() as conn:
        conn.executescript(
            """
            PRAGMA journal_mode = WAL;

            CREATE TABLE IF NOT EXISTS feed_events (
                id TEXT PRIMARY KEY,
                source TEXT NOT NULL,
                source_name TEXT NOT NULL,
                severity TEXT NOT NULL,
                title TEXT NOT NULL,
                location TEXT NOT NULL,
                detected_at TEXT NOT NULL,
                summary TEXT NOT NULL,
                lifecycle TEXT NOT NULL,
                selected_option_id TEXT,
                llm_provider TEXT NOT NULL DEFAULT 'autonomous-recovery-engine',
                metrics_json TEXT NOT NULL,
                simulated_params_json TEXT NOT NULL,
                created_at INTEGER NOT NULL
            );

            CREATE TABLE IF NOT EXISTS impacted_services (
                id TEXT PRIMARY KEY,
                event_id TEXT NOT NULL,
                code TEXT NOT NULL,
                mode TEXT NOT NULL,
                route TEXT NOT NULL,
                origin TEXT NOT NULL,
                destination TEXT NOT NULL,
                asset_id TEXT NOT NULL,
                scheduled_dep TEXT NOT NULL,
                projected_delay_min INTEGER NOT NULL,
                status TEXT NOT NULL,
                passengers_count INTEGER NOT NULL,
                tight_connections INTEGER NOT NULL,
                crew_status TEXT NOT NULL,
                FOREIGN KEY (event_id) REFERENCES feed_events(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS impacted_passengers (
                id TEXT PRIMARY KEY,
                event_id TEXT NOT NULL,
                pnr TEXT NOT NULL,
                name TEXT NOT NULL,
                service_code TEXT NOT NULL,
                mode TEXT NOT NULL,
                tier TEXT NOT NULL,
                connection_risk TEXT NOT NULL,
                special_assistance TEXT,
                preferred_channel TEXT NOT NULL,
                contact TEXT NOT NULL,
                is_real_user INTEGER NOT NULL DEFAULT 0,
                recommended_action TEXT NOT NULL,
                FOREIGN KEY (event_id) REFERENCES feed_events(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS impacted_crew (
                id TEXT PRIMARY KEY,
                event_id TEXT NOT NULL,
                employee_id TEXT NOT NULL,
                name TEXT NOT NULL,
                role TEXT NOT NULL,
                assigned_service TEXT NOT NULL,
                duty_remaining_min INTEGER NOT NULL,
                legality_status TEXT NOT NULL,
                base_location TEXT NOT NULL,
                standby_available INTEGER NOT NULL,
                FOREIGN KEY (event_id) REFERENCES feed_events(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS recovery_options (
                id TEXT PRIMARY KEY,
                event_id TEXT NOT NULL,
                label TEXT NOT NULL,
                title TEXT NOT NULL,
                strategy_type TEXT NOT NULL,
                recommended INTEGER NOT NULL,
                confidence_json TEXT NOT NULL,
                summary TEXT NOT NULL,
                trade_offs_json TEXT NOT NULL,
                pros_json TEXT NOT NULL,
                cons_json TEXT NOT NULL,
                execution_steps_json TEXT NOT NULL,
                passenger_messaging_angle TEXT NOT NULL,
                FOREIGN KEY (event_id) REFERENCES feed_events(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS approvals (
                event_id TEXT PRIMARY KEY,
                option_id TEXT NOT NULL,
                option_title TEXT NOT NULL,
                approved_by TEXT NOT NULL,
                approved_at TEXT NOT NULL,
                dispatch_note TEXT NOT NULL,
                checklist_json TEXT NOT NULL,
                FOREIGN KEY (event_id) REFERENCES feed_events(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS notifications (
                id TEXT PRIMARY KEY,
                event_id TEXT NOT NULL,
                passenger_id TEXT NOT NULL,
                pnr TEXT NOT NULL,
                passenger_name TEXT NOT NULL,
                service_code TEXT NOT NULL,
                channel TEXT NOT NULL,
                contact TEXT NOT NULL,
                is_real_user INTEGER NOT NULL DEFAULT 0,
                sent_once INTEGER NOT NULL DEFAULT 0,
                delivery_detail TEXT NOT NULL DEFAULT '',
                segment TEXT NOT NULL,
                message_preview TEXT NOT NULL,
                status TEXT NOT NULL,
                timestamp TEXT NOT NULL,
                UNIQUE(event_id, passenger_id),
                FOREIGN KEY (event_id) REFERENCES feed_events(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS station_telemetry (
                id TEXT PRIMARY KEY,
                hub_code TEXT NOT NULL,
                hub_name TEXT NOT NULL,
                crosswind_kt REAL NOT NULL,
                wind_shear_kt REAL NOT NULL,
                rvr_ft INTEGER NOT NULL,
                icing_mm REAL NOT NULL,
                temperature_c REAL NOT NULL,
                catenary_voltage_kv REAL NOT NULL,
                hydraulic_psi INTEGER NOT NULL,
                bearing_temp_c REAL NOT NULL,
                updated_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS voice_rebook_sessions (
                id TEXT PRIMARY KEY,
                event_id TEXT NOT NULL,
                channel TEXT NOT NULL,
                language TEXT NOT NULL,
                detected_language TEXT NOT NULL,
                pnr TEXT,
                passenger_name TEXT,
                transcript TEXT NOT NULL,
                intent TEXT NOT NULL,
                rebooked_service TEXT,
                reply_text TEXT NOT NULL,
                action_taken TEXT NOT NULL,
                llm_provider TEXT NOT NULL DEFAULT 'autonomous-recovery-engine',
                created_at TEXT NOT NULL,
                FOREIGN KEY (event_id) REFERENCES feed_events(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS vision_crowd_scans (
                id TEXT PRIMARY KEY,
                event_id TEXT NOT NULL,
                zone_name TEXT NOT NULL,
                estimated_headcount INTEGER NOT NULL,
                density_pct INTEGER NOT NULL,
                congestion_level TEXT NOT NULL,
                queue_wait_min INTEGER NOT NULL,
                alternate_zone TEXT NOT NULL,
                reroute_plan TEXT NOT NULL,
                signage_directive TEXT NOT NULL,
                wait_reduction_min INTEGER NOT NULL,
                observations TEXT NOT NULL,
                analyzer_source TEXT NOT NULL,
                created_at TEXT NOT NULL,
                FOREIGN KEY (event_id) REFERENCES feed_events(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS work_orders (
                id TEXT PRIMARY KEY,
                event_id TEXT NOT NULL,
                asset_id TEXT NOT NULL,
                subsystem TEXT NOT NULL,
                priority TEXT NOT NULL,
                title TEXT NOT NULL,
                description TEXT NOT NULL,
                assigned_crew TEXT NOT NULL,
                repair_window_min INTEGER NOT NULL,
                repair_window_label TEXT NOT NULL,
                parts_required_json TEXT NOT NULL,
                status TEXT NOT NULL,
                created_by_agent TEXT NOT NULL,
                created_at TEXT NOT NULL,
                FOREIGN KEY (event_id) REFERENCES feed_events(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS voice_calls (
                id TEXT PRIMARY KEY,
                event_id TEXT NOT NULL,
                passenger_id TEXT,
                pnr TEXT NOT NULL,
                passenger_name TEXT NOT NULL,
                phone_number TEXT NOT NULL,
                language TEXT NOT NULL,
                call_mode TEXT NOT NULL,
                provider_call_sid TEXT NOT NULL DEFAULT '',
                call_status TEXT NOT NULL,
                status_detail TEXT NOT NULL DEFAULT '',
                alternatives_json TEXT NOT NULL,
                spoken_prompt TEXT NOT NULL,
                passenger_speech TEXT NOT NULL DEFAULT '',
                selected_alternative TEXT NOT NULL DEFAULT '',
                rebooked_service TEXT NOT NULL DEFAULT '',
                confirmation_speech TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL,
                FOREIGN KEY (event_id) REFERENCES feed_events(id) ON DELETE CASCADE
            );
            """
        )


def save_event(event: dict[str, Any], created_at: int | None = None) -> None:
    ts = created_at if created_at is not None else int(time.time() * 1000)
    with get_conn() as conn:
        conn.execute(
            """
            INSERT OR REPLACE INTO feed_events (
                id, source, source_name, severity, title, location, detected_at, summary,
                lifecycle, selected_option_id, llm_provider, metrics_json, simulated_params_json, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                event["id"],
                event["source"],
                event["sourceName"],
                event["severity"],
                event["title"],
                event["location"],
                event["detectedAt"],
                event["summary"],
                event["lifecycle"],
                event["selectedOptionId"],
                event.get("llmProvider", "autonomous-recovery-engine"),
                json.dumps(event["metrics"]),
                json.dumps(event["simulatedParams"]),
                ts,
            ),
        )

        for srv in event["impactedServices"]:
            conn.execute(
                """
                INSERT OR REPLACE INTO impacted_services (
                    id, event_id, code, mode, route, origin, destination, asset_id,
                    scheduled_dep, projected_delay_min, status, passengers_count,
                    tight_connections, crew_status
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    srv["id"],
                    event["id"],
                    srv["code"],
                    srv["mode"],
                    srv["route"],
                    srv["origin"],
                    srv["destination"],
                    srv["assetId"],
                    srv["scheduledDep"],
                    srv["projectedDelayMin"],
                    srv["status"],
                    srv["passengersCount"],
                    srv["tightConnections"],
                    srv["crewStatus"],
                ),
            )

        for pax in event["impactedPassengers"]:
            conn.execute(
                """
                INSERT OR REPLACE INTO impacted_passengers (
                    id, event_id, pnr, name, service_code, mode, tier, connection_risk,
                    special_assistance, preferred_channel, contact, is_real_user, recommended_action
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    pax["id"],
                    event["id"],
                    pax["pnr"],
                    pax["name"],
                    pax["serviceCode"],
                    pax["mode"],
                    pax["tier"],
                    pax["connectionRisk"],
                    pax["specialAssistance"],
                    pax["preferredChannel"],
                    pax["contact"],
                    1 if pax.get("isRealUser") else 0,
                    pax["recommendedAction"],
                ),
            )

        for crw in event["impactedCrew"]:
            conn.execute(
                """
                INSERT OR REPLACE INTO impacted_crew (
                    id, event_id, employee_id, name, role, assigned_service,
                    duty_remaining_min, legality_status, base_location, standby_available
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    crw["id"],
                    event["id"],
                    crw["employeeId"],
                    crw["name"],
                    crw["role"],
                    crw["assignedService"],
                    crw["dutyRemainingMin"],
                    crw["legalityStatus"],
                    crw["baseLocation"],
                    1 if crw["standbyAvailable"] else 0,
                ),
            )

        for opt in event["recoveryOptions"]:
            conn.execute(
                """
                INSERT OR REPLACE INTO recovery_options (
                    id, event_id, label, title, strategy_type, recommended, confidence_json,
                    summary, trade_offs_json, pros_json, cons_json, execution_steps_json,
                    passenger_messaging_angle
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    opt["id"],
                    event["id"],
                    opt["label"],
                    opt["title"],
                    opt["strategyType"],
                    1 if opt["recommended"] else 0,
                    json.dumps(opt["confidence"]),
                    opt["summary"],
                    json.dumps(opt["tradeOffs"]),
                    json.dumps(opt["pros"]),
                    json.dumps(opt["cons"]),
                    json.dumps(opt["executionSteps"]),
                    opt["passengerMessagingAngle"],
                ),
            )

        for wo in event.get("workOrders", []):
            conn.execute(
                """
                INSERT OR REPLACE INTO work_orders (
                    id, event_id, asset_id, subsystem, priority, title, description,
                    assigned_crew, repair_window_min, repair_window_label,
                    parts_required_json, status, created_by_agent, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    wo["id"],
                    event["id"],
                    wo["assetId"],
                    wo["subsystem"],
                    wo["priority"],
                    wo["title"],
                    wo["description"],
                    wo["assignedCrew"],
                    wo["repairWindowMin"],
                    wo["repairWindowLabel"],
                    json.dumps(wo.get("partsRequired", [])),
                    wo["status"],
                    wo.get("createdByAgent", "work_order_agent"),
                    wo["createdAt"],
                ),
            )


def save_station_telemetry(params: dict[str, Any]) -> dict[str, Any]:
    updated_at = f"{datetime.now().strftime('%H:%M:%S')} PST"
    hub_name = HUB_METADATA[params["hubCode"]]["name"]
    with get_conn() as conn:
        conn.execute(
            """
            INSERT OR REPLACE INTO station_telemetry (
                id, hub_code, hub_name, crosswind_kt, wind_shear_kt, rvr_ft, icing_mm,
                temperature_c, catenary_voltage_kv, hydraulic_psi, bearing_temp_c, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                "ACTIVE_STATION",
                params["hubCode"],
                hub_name,
                params["crosswindKt"],
                params["windShearKt"],
                params["rvrFt"],
                params["icingMm"],
                params["temperatureC"],
                params["catenaryVoltageKv"],
                params["hydraulicPsi"],
                params["bearingTempC"],
                updated_at,
            ),
        )
    return {
        "id": "ACTIVE_STATION",
        "hubName": hub_name,
        "updatedAt": updated_at,
        **params,
    }


def get_station_telemetry() -> dict[str, Any]:
    with get_conn() as conn:
        row = conn.execute(
            "SELECT * FROM station_telemetry WHERE id = ?", ("ACTIVE_STATION",)
        ).fetchone()
    if not row:
        return save_station_telemetry({
            "hubCode": "DEN",
            "crosswindKt": 56,
            "windShearKt": 28,
            "rvrFt": 1400,
            "icingMm": 3.2,
            "temperatureC": -2,
            "catenaryVoltageKv": 24.8,
            "hydraulicPsi": 3020,
            "bearingTempC": 62,
        })
    return {
        "id": row["id"],
        "hubCode": row["hub_code"],
        "hubName": row["hub_name"],
        "crosswindKt": float(row["crosswind_kt"]),
        "windShearKt": float(row["wind_shear_kt"]),
        "rvrFt": int(row["rvr_ft"]),
        "icingMm": float(row["icing_mm"]),
        "temperatureC": float(row["temperature_c"]),
        "catenaryVoltageKv": float(row["catenary_voltage_kv"]),
        "hydraulicPsi": int(row["hydraulic_psi"]),
        "bearingTempC": float(row["bearing_temp_c"]),
        "updatedAt": row["updated_at"],
    }


def get_all_events() -> list[dict[str, Any]]:
    with get_conn() as conn:
        event_rows = conn.execute(
            "SELECT * FROM feed_events ORDER BY created_at DESC"
        ).fetchall()

        results: list[dict[str, Any]] = []
        for row in event_rows:
            eid = row["id"]
            services = [
                {
                    "id": s["id"],
                    "code": s["code"],
                    "mode": s["mode"],
                    "route": s["route"],
                    "origin": s["origin"],
                    "destination": s["destination"],
                    "assetId": s["asset_id"],
                    "scheduledDep": s["scheduled_dep"],
                    "projectedDelayMin": s["projected_delay_min"],
                    "status": s["status"],
                    "passengersCount": s["passengers_count"],
                    "tightConnections": s["tight_connections"],
                    "crewStatus": s["crew_status"],
                }
                for s in conn.execute("SELECT * FROM impacted_services WHERE event_id = ?", (eid,)).fetchall()
            ]
            passengers = [
                {
                    "id": p["id"],
                    "pnr": p["pnr"],
                    "name": p["name"],
                    "serviceCode": p["service_code"],
                    "mode": p["mode"],
                    "tier": p["tier"],
                    "connectionRisk": p["connection_risk"],
                    "specialAssistance": p["special_assistance"],
                    "preferredChannel": p["preferred_channel"],
                    "contact": p["contact"],
                    "isRealUser": bool(p["is_real_user"]),
                    "recommendedAction": p["recommended_action"],
                }
                for p in conn.execute("SELECT * FROM impacted_passengers WHERE event_id = ?", (eid,)).fetchall()
            ]
            crew = [
                {
                    "id": c["id"],
                    "employeeId": c["employee_id"],
                    "name": c["name"],
                    "role": c["role"],
                    "assignedService": c["assigned_service"],
                    "dutyRemainingMin": c["duty_remaining_min"],
                    "legalityStatus": c["legality_status"],
                    "baseLocation": c["base_location"],
                    "standbyAvailable": bool(c["standby_available"]),
                }
                for c in conn.execute("SELECT * FROM impacted_crew WHERE event_id = ?", (eid,)).fetchall()
            ]
            options = [
                {
                    "id": o["id"],
                    "label": o["label"],
                    "title": o["title"],
                    "strategyType": o["strategy_type"],
                    "recommended": bool(o["recommended"]),
                    "confidence": json.loads(o["confidence_json"]),
                    "summary": o["summary"],
                    "tradeOffs": json.loads(o["trade_offs_json"]),
                    "pros": json.loads(o["pros_json"]),
                    "cons": json.loads(o["cons_json"]),
                    "executionSteps": json.loads(o["execution_steps_json"]),
                    "passengerMessagingAngle": o["passenger_messaging_angle"],
                }
                for o in conn.execute("SELECT * FROM recovery_options WHERE event_id = ?", (eid,)).fetchall()
            ]
            appr = conn.execute("SELECT * FROM approvals WHERE event_id = ?", (eid,)).fetchone()
            approval_record = (
                {
                    "eventId": appr["event_id"],
                    "optionId": appr["option_id"],
                    "optionTitle": appr["option_title"],
                    "approvedBy": appr["approved_by"],
                    "approvedAt": appr["approved_at"],
                    "dispatchNote": appr["dispatch_note"],
                    "checklistConfirmed": json.loads(appr["checklist_json"]),
                }
                if appr
                else None
            )
            notifications = [
                {
                    "id": n["id"],
                    "passengerId": n["passenger_id"],
                    "pnr": n["pnr"],
                    "passengerName": n["passenger_name"],
                    "serviceCode": n["service_code"],
                    "channel": n["channel"],
                    "contact": n["contact"],
                    "isRealUser": bool(n["is_real_user"]),
                    "sentOnce": bool(n["sent_once"]),
                    "deliveryDetail": n["delivery_detail"],
                    "segment": n["segment"],
                    "messagePreview": n["message_preview"],
                    "status": n["status"],
                    "timestamp": n["timestamp"],
                }
                for n in conn.execute("SELECT * FROM notifications WHERE event_id = ?", (eid,)).fetchall()
            ]
            voice_sessions = [
                {
                    "id": v["id"],
                    "eventId": v["event_id"],
                    "channel": v["channel"],
                    "language": v["language"],
                    "detectedLanguage": v["detected_language"],
                    "pnr": v["pnr"],
                    "passengerName": v["passenger_name"],
                    "transcript": v["transcript"],
                    "intent": v["intent"],
                    "rebookedService": v["rebooked_service"],
                    "replyText": v["reply_text"],
                    "actionTaken": v["action_taken"],
                    "llmProvider": v["llm_provider"],
                    "createdAt": v["created_at"],
                }
                for v in conn.execute(
                    "SELECT * FROM voice_rebook_sessions WHERE event_id = ? ORDER BY rowid DESC",
                    (eid,),
                ).fetchall()
            ]
            vision_scans = [
                {
                    "id": sc["id"],
                    "eventId": sc["event_id"],
                    "zoneName": sc["zone_name"],
                    "estimatedHeadcount": sc["estimated_headcount"],
                    "densityPct": sc["density_pct"],
                    "congestionLevel": sc["congestion_level"],
                    "queueWaitMin": sc["queue_wait_min"],
                    "alternateZone": sc["alternate_zone"],
                    "reroutePlan": sc["reroute_plan"],
                    "signageDirective": sc["signage_directive"],
                    "waitReductionMin": sc["wait_reduction_min"],
                    "observations": sc["observations"],
                    "analyzerSource": sc["analyzer_source"],
                    "createdAt": sc["created_at"],
                }
                for sc in conn.execute(
                    "SELECT * FROM vision_crowd_scans WHERE event_id = ? ORDER BY rowid DESC",
                    (eid,),
                ).fetchall()
            ]
            work_orders = [
                {
                    "id": wo["id"],
                    "eventId": wo["event_id"],
                    "assetId": wo["asset_id"],
                    "subsystem": wo["subsystem"],
                    "priority": wo["priority"],
                    "title": wo["title"],
                    "description": wo["description"],
                    "assignedCrew": wo["assigned_crew"],
                    "repairWindowMin": wo["repair_window_min"],
                    "repairWindowLabel": wo["repair_window_label"],
                    "partsRequired": json.loads(wo["parts_required_json"]),
                    "status": wo["status"],
                    "createdByAgent": wo["created_by_agent"],
                    "createdAt": wo["created_at"],
                }
                for wo in conn.execute(
                    "SELECT * FROM work_orders WHERE event_id = ? ORDER BY rowid DESC",
                    (eid,),
                ).fetchall()
            ]
            voice_calls = [
                {
                    "id": vc["id"],
                    "eventId": vc["event_id"],
                    "passengerId": vc["passenger_id"],
                    "pnr": vc["pnr"],
                    "passengerName": vc["passenger_name"],
                    "phoneNumber": vc["phone_number"],
                    "language": vc["language"],
                    "callMode": vc["call_mode"],
                    "providerCallSid": vc["provider_call_sid"],
                    "callStatus": vc["call_status"],
                    "statusDetail": vc["status_detail"],
                    "alternatives": json.loads(vc["alternatives_json"]),
                    "spokenPrompt": vc["spoken_prompt"],
                    "passengerSpeech": vc["passenger_speech"],
                    "selectedAlternative": vc["selected_alternative"],
                    "rebookedService": vc["rebooked_service"],
                    "confirmationSpeech": vc["confirmation_speech"],
                    "createdAt": vc["created_at"],
                }
                for vc in conn.execute(
                    "SELECT * FROM voice_calls WHERE event_id = ? ORDER BY rowid DESC",
                    (eid,),
                ).fetchall()
            ]

            results.append(
                {
                    "id": eid,
                    "source": row["source"],
                    "sourceName": row["source_name"],
                    "severity": row["severity"],
                    "title": row["title"],
                    "location": row["location"],
                    "detectedAt": row["detected_at"],
                    "summary": row["summary"],
                    "lifecycle": row["lifecycle"],
                    "selectedOptionId": row["selected_option_id"],
                    "llmProvider": row["llm_provider"],
                    "metrics": json.loads(row["metrics_json"]),
                    "simulatedParams": json.loads(row["simulated_params_json"]),
                    "impactedServices": services,
                    "impactedPassengers": passengers,
                    "impactedCrew": crew,
                    "recoveryOptions": options,
                    "approvalRecord": approval_record,
                    "notifications": notifications,
                    "voiceSessions": voice_sessions,
                    "voiceCalls": voice_calls,
                    "visionScans": vision_scans,
                    "workOrders": work_orders,
                }
            )
        return results


_last_issued_event_number = 0


def get_next_event_id() -> str:
    """Reserve the next incident id.

    The id used to be derived from the row count, so two simulations running at the same time
    (two tabs, or a double click) got the same id and the second INSERT OR REPLACE silently
    overwrote the first incident. Ids are now the highest stored number + 1, and every id handed
    out is remembered until it is saved, so concurrent pipelines never share one.
    """
    global _last_issued_event_number
    with get_conn() as conn:
        rows = conn.execute("SELECT id FROM feed_events").fetchall()
    stored = [int(r["id"].split("-")[-1]) for r in rows if r["id"].split("-")[-1].isdigit()]
    _last_issued_event_number = max([_last_issued_event_number, 9040, *stored]) + 1
    return f"EVT-{_last_issued_event_number}"


def notification_event_id(notification_id: str) -> str | None:
    with get_conn() as conn:
        row = conn.execute("SELECT event_id FROM notifications WHERE id = ?", (notification_id,)).fetchone()
    return row["event_id"] if row else None


def update_event_lifecycle(
    event_id: str, lifecycle: str, selected_option_id: str | None = None
) -> None:
    with get_conn() as conn:
        if selected_option_id is not None:
            conn.execute(
                "UPDATE feed_events SET lifecycle = ?, selected_option_id = ? WHERE id = ?",
                (lifecycle, selected_option_id, event_id),
            )
        else:
            conn.execute(
                "UPDATE feed_events SET lifecycle = ? WHERE id = ?",
                (lifecycle, event_id),
            )


def add_real_passenger_to_event(event_id: str, payload: dict[str, Any]) -> dict[str, Any]:
    pax_id = f"{event_id}-REAL-{int(time.time() * 1000) % 100000}"
    passenger = {
        "id": pax_id,
        "pnr": payload["pnr"].strip().upper()[:8],
        "name": payload["name"].strip(),
        "serviceCode": payload["serviceCode"].strip(),
        "mode": payload.get("mode", "Flight"),
        "tier": payload.get("tier", "Executive"),
        "connectionRisk": payload.get("connectionRisk", "Missed (<20m)"),
        "specialAssistance": payload.get("specialAssistance") or None,
        "preferredChannel": payload["preferredChannel"],
        "contact": payload["contact"].strip(),
        "isRealUser": True,
        "recommendedAction": payload.get("recommendedAction")
        or "Priority protected rebooking & real traveler alert",
    }
    with get_conn() as conn:
        conn.execute(
            """
            INSERT INTO impacted_passengers (
                id, event_id, pnr, name, service_code, mode, tier, connection_risk,
                special_assistance, preferred_channel, contact, is_real_user, recommended_action
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                passenger["id"],
                event_id,
                passenger["pnr"],
                passenger["name"],
                passenger["serviceCode"],
                passenger["mode"],
                passenger["tier"],
                passenger["connectionRisk"],
                passenger["specialAssistance"],
                passenger["preferredChannel"],
                passenger["contact"],
                1,
                passenger["recommendedAction"],
            ),
        )
    return passenger


def approve_event_and_dispatch(record: dict[str, Any]) -> list[dict[str, Any]]:
    events = get_all_events()
    event = next((e for e in events if e["id"] == record["eventId"]), None)
    if not event:
        raise ValueError("Event not found")

    option = next((o for o in event["recoveryOptions"] if o["id"] == record["optionId"]), None)
    if not option:
        raise ValueError("Recovery option not found")

    now_ts = datetime.now().strftime("%H:%M:%S")
    existing_sent_map = {
        n["passengerId"]: bool(n.get("sentOnce")) for n in event.get("notifications", [])
    }

    dispatched: list[dict[str, Any]] = []
    for pax in event["impactedPassengers"]:
        already_sent = existing_sent_map.get(pax["id"], False)
        notif = compose_and_dispatch_once(
            event=event,
            option=option,
            passenger=pax,
            already_sent_once=already_sent,
            timestamp=now_ts,
        )
        dispatched.append(notif)

    with get_conn() as conn:
        conn.execute(
            """
            INSERT OR REPLACE INTO approvals (
                event_id, option_id, option_title, approved_by, approved_at, dispatch_note, checklist_json
            ) VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (
                record["eventId"],
                record["optionId"],
                record["optionTitle"],
                record["approvedBy"],
                record["approvedAt"],
                record["dispatchNote"],
                json.dumps(record["checklistConfirmed"]),
            ),
        )
        conn.execute(
            "UPDATE feed_events SET lifecycle = ?, selected_option_id = ? WHERE id = ?",
            ("Approved & Notified", record["optionId"], record["eventId"]),
        )
        for n in dispatched:
            conn.execute(
                """
                INSERT OR REPLACE INTO notifications (
                    id, event_id, passenger_id, pnr, passenger_name, service_code,
                    channel, contact, is_real_user, sent_once, delivery_detail,
                    segment, message_preview, status, timestamp
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    n["id"],
                    record["eventId"],
                    n["passengerId"],
                    n["pnr"],
                    n["passengerName"],
                    n["serviceCode"],
                    n["channel"],
                    n["contact"],
                    1 if n["isRealUser"] else 0,
                    1 if n["sentOnce"] else 0,
                    n["deliveryDetail"],
                    n["segment"],
                    n["messagePreview"],
                    n["status"],
                    n["timestamp"],
                ),
            )
    return dispatched


def persist_approval_and_notifications(
    record: dict[str, Any], dispatched: list[dict[str, Any]]
) -> None:
    with get_conn() as conn:
        conn.execute(
            """
            INSERT OR REPLACE INTO approvals (
                event_id, option_id, option_title, approved_by, approved_at, dispatch_note, checklist_json
            ) VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (
                record["eventId"],
                record["optionId"],
                record["optionTitle"],
                record["approvedBy"],
                record["approvedAt"],
                record["dispatchNote"],
                json.dumps(record["checklistConfirmed"]),
            ),
        )
        conn.execute(
            "UPDATE feed_events SET lifecycle = ?, selected_option_id = ? WHERE id = ?",
            ("Approved & Notified", record["optionId"], record["eventId"]),
        )
        for n in dispatched:
            conn.execute(
                """
                INSERT OR REPLACE INTO notifications (
                    id, event_id, passenger_id, pnr, passenger_name, service_code,
                    channel, contact, is_real_user, sent_once, delivery_detail,
                    segment, message_preview, status, timestamp
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    n["id"],
                    record["eventId"],
                    n["passengerId"],
                    n["pnr"],
                    n["passengerName"],
                    n["serviceCode"],
                    n["channel"],
                    n["contact"],
                    1 if n["isRealUser"] else 0,
                    1 if n["sentOnce"] else 0,
                    n["deliveryDetail"],
                    n["segment"],
                    n["messagePreview"],
                    n["status"],
                    n["timestamp"],
                ),
            )


def retry_notification_once(notification_id: str) -> dict[str, Any]:
    with get_conn() as conn:
        row = conn.execute(
            "SELECT * FROM notifications WHERE id = ?", (notification_id,)
        ).fetchone()
    if not row:
        raise ValueError("Notification not found")

    if bool(row["is_real_user"]) and bool(row["sent_once"]):
        raise PermissionError("Already sent once to real traveler — duplicate send blocked")

    events = get_all_events()
    event = next((e for e in events if e["id"] == row["event_id"]), None)
    if not event or not event.get("selectedOptionId"):
        raise ValueError("Parent event or selected option missing")

    option = next(
        (o for o in event["recoveryOptions"] if o["id"] == event["selectedOptionId"]),
        None,
    )
    pax = next(
        (p for p in event["impactedPassengers"] if p["id"] == row["passenger_id"]),
        None,
    )
    if not option or not pax:
        raise ValueError("Passenger or option not found")

    now_ts = datetime.now().strftime("%H:%M:%S")
    updated = compose_and_dispatch_once(
        event=event,
        option=option,
        passenger=pax,
        already_sent_once=False,
        timestamp=now_ts,
    )

    with get_conn() as conn:
        conn.execute(
            """
            UPDATE notifications
            SET sent_once = ?, delivery_detail = ?, status = ?, timestamp = ?
            WHERE id = ?
            """,
            (
                1 if updated["sentOnce"] else 0,
                updated["deliveryDetail"],
                updated["status"],
                updated["timestamp"],
                notification_id,
            ),
        )
    return updated


def save_voice_session(session: dict[str, Any]) -> None:
    with get_conn() as conn:
        conn.execute(
            """
            INSERT OR REPLACE INTO voice_rebook_sessions (
                id, event_id, channel, language, detected_language, pnr, passenger_name,
                transcript, intent, rebooked_service, reply_text, action_taken, llm_provider, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                session["id"],
                session["eventId"],
                session["channel"],
                session["language"],
                session["detectedLanguage"],
                session.get("pnr"),
                session.get("passengerName"),
                session["transcript"],
                session["intent"],
                session.get("rebookedService"),
                session["replyText"],
                session["actionTaken"],
                session.get("llmProvider", "autonomous-recovery-engine"),
                session["createdAt"],
            ),
        )
        if session.get("pnr") and session.get("actionTaken"):
            conn.execute(
                "UPDATE impacted_passengers SET recommended_action = ? WHERE event_id = ? AND pnr = ?",
                (session["actionTaken"], session["eventId"], session["pnr"]),
            )


def _row_to_voice_call(vc: sqlite3.Row) -> dict[str, Any]:
    return {
        "id": vc["id"],
        "eventId": vc["event_id"],
        "passengerId": vc["passenger_id"],
        "pnr": vc["pnr"],
        "passengerName": vc["passenger_name"],
        "phoneNumber": vc["phone_number"],
        "language": vc["language"],
        "callMode": vc["call_mode"],
        "providerCallSid": vc["provider_call_sid"],
        "callStatus": vc["call_status"],
        "statusDetail": vc["status_detail"],
        "alternatives": json.loads(vc["alternatives_json"]),
        "spokenPrompt": vc["spoken_prompt"],
        "passengerSpeech": vc["passenger_speech"],
        "selectedAlternative": vc["selected_alternative"],
        "rebookedService": vc["rebooked_service"],
        "confirmationSpeech": vc["confirmation_speech"],
        "createdAt": vc["created_at"],
    }


def save_voice_call(call: dict[str, Any]) -> dict[str, Any]:
    with get_conn() as conn:
        conn.execute(
            """
            INSERT OR REPLACE INTO voice_calls (
                id, event_id, passenger_id, pnr, passenger_name, phone_number, language,
                call_mode, provider_call_sid, call_status, status_detail, alternatives_json,
                spoken_prompt, passenger_speech, selected_alternative, rebooked_service,
                confirmation_speech, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                call["id"],
                call["eventId"],
                call.get("passengerId"),
                call["pnr"],
                call["passengerName"],
                call["phoneNumber"],
                call["language"],
                call["callMode"],
                call.get("providerCallSid", ""),
                call["callStatus"],
                call.get("statusDetail", ""),
                json.dumps(call.get("alternatives", [])),
                call["spokenPrompt"],
                call.get("passengerSpeech", ""),
                call.get("selectedAlternative", ""),
                call.get("rebookedService", ""),
                call.get("confirmationSpeech", ""),
                call["createdAt"],
            ),
        )
    return call


def get_voice_call(call_id: str) -> dict[str, Any] | None:
    with get_conn() as conn:
        row = conn.execute("SELECT * FROM voice_calls WHERE id = ?", (call_id,)).fetchone()
    return _row_to_voice_call(row) if row else None


def update_voice_call(
    call_id: str,
    call_status: str | None = None,
    status_detail: str | None = None,
    passenger_speech: str | None = None,
    selected_alternative: str | None = None,
    rebooked_service: str | None = None,
    confirmation_speech: str | None = None,
) -> dict[str, Any]:
    with get_conn() as conn:
        row = conn.execute("SELECT * FROM voice_calls WHERE id = ?", (call_id,)).fetchone()
        if not row:
            raise ValueError("Voice call not found")

        new_status = call_status if call_status is not None else row["call_status"]
        new_detail = status_detail if status_detail is not None else row["status_detail"]
        new_speech = passenger_speech if passenger_speech is not None else row["passenger_speech"]
        new_alt = selected_alternative if selected_alternative is not None else row["selected_alternative"]
        new_srv = rebooked_service if rebooked_service is not None else row["rebooked_service"]
        new_conf = confirmation_speech if confirmation_speech is not None else row["confirmation_speech"]

        conn.execute(
            """
            UPDATE voice_calls
            SET call_status = ?, status_detail = ?, passenger_speech = ?,
                selected_alternative = ?, rebooked_service = ?, confirmation_speech = ?
            WHERE id = ?
            """,
            (new_status, new_detail, new_speech, new_alt, new_srv, new_conf, call_id),
        )
        if new_srv and row["pnr"]:
            conn.execute(
                "UPDATE impacted_passengers SET recommended_action = ? WHERE event_id = ? AND pnr = ?",
                (f"Voice Call Rebooked ({new_alt or 'Confirmed'}) -> {new_srv}", row["event_id"], row["pnr"]),
            )
        updated = conn.execute("SELECT * FROM voice_calls WHERE id = ?", (call_id,)).fetchone()
    return _row_to_voice_call(updated)


def save_vision_scan(scan: dict[str, Any]) -> None:
    with get_conn() as conn:
        conn.execute(
            """
            INSERT OR REPLACE INTO vision_crowd_scans (
                id, event_id, zone_name, estimated_headcount, density_pct, congestion_level,
                queue_wait_min, alternate_zone, reroute_plan, signage_directive,
                wait_reduction_min, observations, analyzer_source, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                scan["id"],
                scan["eventId"],
                scan["zoneName"],
                scan["estimatedHeadcount"],
                scan["densityPct"],
                scan["congestionLevel"],
                scan["queueWaitMin"],
                scan["alternateZone"],
                scan["reroutePlan"],
                scan["signageDirective"],
                scan["waitReductionMin"],
                scan["observations"],
                scan["analyzerSource"],
                scan["createdAt"],
            ),
        )


def save_work_order(wo: dict[str, Any]) -> None:
    with get_conn() as conn:
        conn.execute(
            """
            INSERT OR REPLACE INTO work_orders (
                id, event_id, asset_id, subsystem, priority, title, description,
                assigned_crew, repair_window_min, repair_window_label,
                parts_required_json, status, created_by_agent, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                wo["id"],
                wo["eventId"],
                wo["assetId"],
                wo["subsystem"],
                wo["priority"],
                wo["title"],
                wo["description"],
                wo["assignedCrew"],
                wo["repairWindowMin"],
                wo["repairWindowLabel"],
                json.dumps(wo.get("partsRequired", [])),
                wo["status"],
                wo.get("createdByAgent", "work_order_agent"),
                wo["createdAt"],
            ),
        )


def update_work_order_status(work_order_id: str, status: str) -> dict[str, Any]:
    with get_conn() as conn:
        row = conn.execute("SELECT * FROM work_orders WHERE id = ?", (work_order_id,)).fetchone()
        if not row:
            raise ValueError("Work order not found")
        conn.execute("UPDATE work_orders SET status = ? WHERE id = ?", (status, work_order_id))
        updated = {
            "id": row["id"],
            "eventId": row["event_id"],
            "assetId": row["asset_id"],
            "subsystem": row["subsystem"],
            "priority": row["priority"],
            "title": row["title"],
            "description": row["description"],
            "assignedCrew": row["assigned_crew"],
            "repairWindowMin": row["repair_window_min"],
            "repairWindowLabel": row["repair_window_label"],
            "partsRequired": json.loads(row["parts_required_json"]),
            "status": status,
            "createdByAgent": row["created_by_agent"],
            "createdAt": row["created_at"],
        }
        return updated


def seed_initial_db_if_empty() -> None:
    init_db()
    with get_conn() as conn:
        cnt = conn.execute("SELECT COUNT(*) as cnt FROM feed_events").fetchone()["cnt"]
        if cnt > 0:
            # Databases seeded before the WhatsApp channel existed carry Hannah Lindqvist as an
            # SMS placeholder; move her to the WhatsApp placeholder so DEMO_TRAVELER_WHATSAPP applies.
            conn.execute(
                "UPDATE impacted_passengers SET preferred_channel = 'WhatsApp', contact = ? WHERE contact = ?",
                ("roster-sim://whatsapp-5", "roster-sim://sms-5"),
            )
            # The first demo traveler was renamed to Aarav Sharma in the seeded roster but not in the
            # live-pipeline roster, so the same PNR showed two different names across incidents.
            # Align older rows (and open call records, which voice confirmations greet by name).
            conn.execute("UPDATE impacted_passengers SET name = 'Aarav Sharma' WHERE name = 'Elena Rostova'")
            conn.execute("UPDATE voice_calls SET passenger_name = 'Aarav Sharma' WHERE passenger_name = 'Elena Rostova'")
            # Promote the placeholder SMS / email / WhatsApp travelers to real demo contacts only when
            # DEMO_TRAVELER_PHONE / _EMAIL / _WHATSAPP are configured; real contacts are never
            # stored in code.
            for placeholder, real_contact in demo_contact_items():
                conn.execute(
                    "UPDATE impacted_passengers SET contact = ?, is_real_user = 1 WHERE contact = ?",
                    (real_contact, placeholder),
                )
            return

    now_ms = int(time.time() * 1000)
    den_weather = evaluate_disruption_from_params(
        "EVT-9042",
        "weather",
        {
            "hubCode": "DEN",
            "crosswindKt": 56,
            "windShearKt": 28,
            "rvrFt": 1400,
            "icingMm": 3.2,
            "temperatureC": -2,
            "catenaryVoltageKv": 24.8,
            "hydraulicPsi": 3020,
            "bearingTempC": 62,
        },
        detected_at="06:04 PST",
        use_llm=False,
    )
    ewr_asset = evaluate_disruption_from_params(
        "EVT-9039",
        "asset_health",
        {
            "hubCode": "EWR",
            "crosswindKt": 18,
            "windShearKt": 6,
            "rvrFt": 4800,
            "icingMm": 1.5,
            "temperatureC": 3,
            "catenaryVoltageKv": 4.2,
            "hydraulicPsi": 3050,
            "bearingTempC": 71,
        },
        detected_at="05:51 PST",
        use_llm=False,
    )
    ord_asset = evaluate_disruption_from_params(
        "EVT-9035",
        "asset_health",
        {
            "hubCode": "ORD",
            "crosswindKt": 22,
            "windShearKt": 8,
            "rvrFt": 5200,
            "icingMm": 0.4,
            "temperatureC": 5,
            "catenaryVoltageKv": 25.0,
            "hydraulicPsi": 2340,
            "bearingTempC": 68,
        },
        detected_at="05:38 PST",
        use_llm=False,
    )
    save_event(ord_asset, now_ms - 2000)
    save_event(ewr_asset, now_ms - 1000)
    save_event(den_weather, now_ms)
    save_station_telemetry(den_weather["simulatedParams"])
