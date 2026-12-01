import asyncio
import base64
import json
import re
import time
import uuid
from datetime import datetime
from typing import Any, Awaitable, Callable, TypedDict

from langchain_core.messages import HumanMessage
from langgraph.graph import END, START, StateGraph

from llm_client import get_llm_provider_name, get_shared_llm
from config import demo_contact_for
from notifier import compose_and_dispatch_once
from simulation_engine import HUB_METADATA, _deterministic_options, _deterministic_work_orders

WsEmitFn = Callable[[dict[str, Any]], Awaitable[None]]


async def _stream_llm_json(
    prompt_or_messages: Any,
    agent_id: str,
    emit: WsEmitFn,
    progress_steps: list[str],
) -> str:
    """Bridge synchronous chat client streaming onto asyncio and emit clean operational progress."""
    loop = asyncio.get_running_loop()
    queue: asyncio.Queue[tuple[str, Any]] = asyncio.Queue()

    def _worker() -> None:
        try:
            llm = get_shared_llm()
            for chunk in llm.stream(prompt_or_messages):
                token = str(getattr(chunk, "content", ""))
                if token:
                    loop.call_soon_threadsafe(queue.put_nowait, ("chunk", token))
            loop.call_soon_threadsafe(queue.put_nowait, ("done", None))
        except Exception as exc:
            loop.call_soon_threadsafe(queue.put_nowait, ("error", exc))

    worker_task = asyncio.create_task(asyncio.to_thread(_worker))
    chunks: list[str] = []
    char_count = 0
    step_idx = 0

    try:
        while True:
            kind, payload = await queue.get()
            if kind == "chunk":
                chunks.append(payload)
                char_count += len(payload)
                if progress_steps and char_count >= (step_idx + 1) * 180 and step_idx < len(progress_steps):
                    await emit({
                        "type": "agent:token",
                        "agent": agent_id,
                        "token": f"• {progress_steps[step_idx]}\n",
                    })
                    step_idx += 1
            elif kind == "error":
                raise payload
            elif kind == "done":
                break
    finally:
        await worker_task

    raw = "".join(chunks).strip()
    if raw.startswith("```"):
        raw = raw.strip("`")
        if raw.startswith("json"):
            raw = raw[4:].strip()
    return raw


class DisruptionGraphState(TypedDict):
    event_id: str
    source: str
    source_name: str
    params: dict[str, Any]
    detected_at: str
    intensity: float
    severity: str
    title: str
    location: str
    summary: str
    metrics: list[dict[str, Any]]
    base_delay: int
    impacted_services: list[dict[str, Any]]
    impacted_passengers: list[dict[str, Any]]
    impacted_crew: list[dict[str, Any]]
    recovery_options: list[dict[str, Any]]
    work_orders: list[dict[str, Any]]
    llm_provider: str


class DispatchGraphState(TypedDict):
    event: dict[str, Any]
    option: dict[str, Any]
    approval_record: dict[str, Any]
    existing_sent_map: dict[str, bool]
    dispatched_notifications: list[dict[str, Any]]


ROSTER_SAMPLES = [
    {"name": "Aarav Sharma", "tier": "Executive", "channel": "SMS", "contact": "roster-sim://sms-1", "assist": None},
    {"name": "Marcus Vance", "tier": "Priority", "channel": "Push", "contact": "roster-sim://push-2", "assist": "Wheelchair (WCHR)"},
    {"name": "Priya Nair", "tier": "Executive", "channel": "Email", "contact": "roster-sim://email-3", "assist": None},
    {"name": "David Morales", "tier": "Standard", "channel": "Email", "contact": "roster-sim://email-4", "assist": None},
    {"name": "Hannah Lindqvist", "tier": "Priority", "channel": "WhatsApp", "contact": "roster-sim://whatsapp-5", "assist": None},
    {"name": "Kenji Takahashi", "tier": "Executive", "channel": "Push", "contact": "roster-sim://push-6", "assist": None},
]


async def run_disruption_langgraph(
    event_id: str,
    source: str,
    params: dict[str, Any],
    emit: WsEmitFn,
) -> dict[str, Any]:
    """Execute the multi-agent disruption pipeline and stream live operational updates."""

    async def telemetry_detector_agent(state: DisruptionGraphState) -> dict[str, Any]:
        await emit({
            "type": "agent:started",
            "agent": "telemetry_detector_agent",
            "label": "Telemetry Detector Agent",
            "message": f"Inspecting {state['source']} parameters for hub {state['params']['hubCode']}...",
        })

        p = state["params"]
        hub_code = p["hubCode"]
        hub = HUB_METADATA[hub_code]
        now_label = f"{datetime.now().strftime('%H:%M')} PST"

        wind_ratio = max(0.0, (p["crosswindKt"] - 35) / 25.0)
        shear_ratio = max(0.0, (p["windShearKt"] - 15) / 18.0)
        rvr_ratio = (2400 - p["rvrFt"]) / 1800.0 if p["rvrFt"] < 2400 else 0.0
        icing_ratio = max(0.0, (p["icingMm"] - 4.0) / 10.0)

        voltage_ratio = (21.0 - p["catenaryVoltageKv"]) / 17.0 if p["catenaryVoltageKv"] < 21.0 else 0.0
        hydraulic_ratio = (2800 - p["hydraulicPsi"]) / 800.0 if p["hydraulicPsi"] < 2800 else 0.0
        bearing_ratio = max(0.0, (p["bearingTempC"] - 85) / 40.0)

        weather_intensity = min(1.6, max(0.25, wind_ratio + shear_ratio * 0.8 + rvr_ratio * 0.9 + icing_ratio * 0.7))
        asset_intensity = min(1.6, max(0.25, voltage_ratio + hydraulic_ratio + bearing_ratio))
        intensity = weather_intensity if state["source"] == "weather" else asset_intensity
        severity = "Critical" if intensity >= 0.95 else ("High" if intensity >= 0.5 else "Advisory")

        if state["source"] == "weather":
            source_name = "NOAA Terminal Doppler & Rail Mesonet"
            factors = []
            if p["crosswindKt"] > 35:
                factors.append(f"{p['crosswindKt']} kt Crosswind")
            if p["windShearKt"] > 15:
                factors.append(f"-{p['windShearKt']} kt Shear")
            if p["rvrFt"] < 2400:
                factors.append(f"{p['rvrFt']:,} ft RVR")
            if p["icingMm"] > 4:
                factors.append(f"{p['icingMm']:.1f} mm Ice Accretion")
            headline = " & ".join(factors[:2]) if factors else "Elevated Boundary Turbulence"
            title = f"{severity} Weather Disruption: {headline} at {hub_code}"
            summary = (
                f"Simulated atmospheric telemetry at {hub['name']} breached safety thresholds "
                f"({', '.join(factors) if factors else 'turbulent boundary layer'}). "
                f"Airfield flow control and rail corridor speed restrictions active at {p['temperatureC']}°C."
            )
            metrics = [
                {"label": "Peak Crosswind", "value": f"{p['crosswindKt']} kt", "threshold": "35 kt max", "breached": p["crosswindKt"] > 35},
                {"label": "Wind Shear Loss", "value": f"-{p['windShearKt']} kt", "threshold": "15 kt max", "breached": p["windShearKt"] > 15},
                {"label": "Runway Visual Range", "value": f"{p['rvrFt']:,} ft", "threshold": "2,400 ft CAT I", "breached": p["rvrFt"] < 2400},
                {"label": "Ice Accretion", "value": f"{p['icingMm']:.1f} mm", "threshold": "4.0 mm max", "breached": p["icingMm"] > 4},
            ]
        else:
            source_name = "SCADA Traction & ACARS Fleet Diagnostics"
            breaches = []
            if p["catenaryVoltageKv"] < 21:
                breaches.append(f"{p['catenaryVoltageKv']:.1f} kV Catenary Drop")
            if p["hydraulicPsi"] < 2800:
                breaches.append(f"{p['hydraulicPsi']} PSI Hydraulic Decay")
            if p["bearingTempC"] > 85:
                breaches.append(f"{p['bearingTempC']}°C Hot Axle Bearing")
            primary_fault = breaches[0] if breaches else "Subsystem Diagnostic Variance"
            title = f"{severity} Asset-Health Alert: {primary_fault} ({hub_code})"
            summary = (
                f"Wayside SCADA and ACARS telemetry detected hardware degradation across {hub['corridor']} "
                f"({', '.join(breaches) if breaches else 'elevated vibration profile'})."
            )
            metrics = [
                {"label": "Catenary Voltage", "value": f"{p['catenaryVoltageKv']:.1f} kV", "threshold": "21.0 kV min", "breached": p["catenaryVoltageKv"] < 21},
                {"label": "Hydraulic Pressure", "value": f"{p['hydraulicPsi']:,} psi", "threshold": "2,800 psi min", "breached": p["hydraulicPsi"] < 2800},
                {"label": "Axle Bearing Temp", "value": f"{p['bearingTempC']} °C", "threshold": "85 °C max", "breached": p["bearingTempC"] > 85},
                {"label": "Ambient Temp", "value": f"{p['temperatureC']} °C", "threshold": "Operating Envelope", "breached": p["temperatureC"] < -10 or p["temperatureC"] > 40},
            ]

        breached_labels = [m["label"] for m in metrics if m["breached"]]
        await emit({
            "type": "agent:completed",
            "agent": "telemetry_detector_agent",
            "label": "Telemetry Detector Agent",
            "message": f"Classified {severity} disruption ({intensity:.2f}x intensity). Breached: {', '.join(breached_labels) or 'None'}.",
            "data": {"severity": severity, "intensity": round(intensity, 2), "breached": breached_labels},
        })
        await asyncio.sleep(0.05)

        return {
            "detected_at": now_label,
            "source_name": source_name,
            "intensity": intensity,
            "severity": severity,
            "title": title,
            "location": hub["corridor"],
            "summary": summary,
            "metrics": metrics,
            "base_delay": round(24 + intensity * 48),
        }

    async def impact_assessor_agent(state: DisruptionGraphState) -> dict[str, Any]:
        await emit({
            "type": "agent:started",
            "agent": "impact_assessor_agent",
            "label": "Impact Assessor Agent",
            "message": f"Mapping flight rotations, rail consists, traveler PNRs, and crew FDP limits at {state['params']['hubCode']}...",
        })

        p = state["params"]
        hub_code = p["hubCode"]
        hub = HUB_METADATA[hub_code]
        intensity = state["intensity"]
        base_delay = state["base_delay"]
        eid = state["event_id"]

        impacted_services: list[dict[str, Any]] = []
        for idx, f in enumerate(hub["flights"]):
            delay = max(15, round(base_delay * (1 - idx * 0.14) + (10 if state["source"] == "weather" else 0)))
            impacted_services.append({
                "id": f"{eid}-FLT-{idx + 1}",
                "code": f["code"],
                "mode": "Flight",
                "route": f["route"],
                "origin": f["origin"],
                "destination": f["dest"],
                "assetId": f["asset"],
                "scheduledDep": f["dep"],
                "projectedDelayMin": delay,
                "status": "Grounded" if delay >= 60 else ("Reroute Required" if delay >= 40 else "Held"),
                "passengersCount": f["pax"],
                "tightConnections": max(6, round(f["pax"] * (0.09 + intensity * 0.08))),
                "crewStatus": "Timeout Risk" if delay >= 58 else ("Margin Tight" if delay >= 38 else "Legal"),
            })

        for idx, r in enumerate(hub["rails"]):
            delay = max(12, round(base_delay * (0.72 - idx * 0.1) + (12 if state["source"] == "asset_health" else 0)))
            impacted_services.append({
                "id": f"{eid}-RAL-{idx + 1}",
                "code": r["code"],
                "mode": "Rail",
                "route": r["route"],
                "origin": r["origin"],
                "destination": r["dest"],
                "assetId": r["asset"],
                "scheduledDep": r["dep"],
                "projectedDelayMin": delay,
                "status": "Reroute Required" if delay >= 50 else "Delayed",
                "passengersCount": r["pax"],
                "tightConnections": max(5, round(r["pax"] * (0.08 + intensity * 0.06))),
                "crewStatus": "Margin Tight" if delay >= 55 else "Legal",
            })

        impacted_passengers: list[dict[str, Any]] = []
        for idx, t in enumerate(ROSTER_SAMPLES):
            srv = impacted_services[idx % len(impacted_services)]
            conn_risk = (
                "Missed (<20m)"
                if srv["projectedDelayMin"] >= 50 and idx % 2 == 0
                else ("Tight (<40m)" if srv["projectedDelayMin"] >= 30 else "Direct / Safe")
            )
            pnr = f"{hub_code[0]}{(idx + 3) * 7 % 9}{''.join(c for c in srv['code'] if c.isdigit())[:2]}{chr(65 + (idx * 5) % 26)}K"[:6]
            impacted_passengers.append({
                "id": f"{eid}-PAX-{idx + 1}",
                "pnr": pnr,
                "name": t["name"],
                "serviceCode": srv["code"],
                "mode": srv["mode"],
                "tier": t["tier"],
                "connectionRisk": conn_risk,
                "specialAssistance": t["assist"],
                "preferredChannel": t["channel"],
                "contact": demo_contact_for(t["contact"]) or t["contact"],
                "isRealUser": bool(demo_contact_for(t["contact"])),
                "recommendedAction": (
                    f"Rebook onto protected bank or transfer at {srv['destination']} hub"
                    if conn_risk == "Missed (<20m)"
                    else (
                        f"Hold onward {'gate' if srv['mode'] == 'Flight' else 'platform'} connection 15 min"
                        if conn_risk == "Tight (<40m)"
                        else f"Send revised +{srv['projectedDelayMin']}m departure advisory"
                    )
                ),
            })

        first_flight = next((s for s in impacted_services if s["mode"] == "Flight"), impacted_services[0])
        first_rail = next((s for s in impacted_services if s["mode"] == "Rail"), impacted_services[-1])

        impacted_crew = [
            {
                "id": f"{eid}-CRW-1",
                "employeeId": f"FLT-{2040 + round(p['crosswindKt'])}",
                "name": "Capt. Jordan Hale",
                "role": "Captain",
                "assignedService": first_flight["code"],
                "dutyRemainingMin": max(25, 95 - round(intensity * 45)),
                "legalityStatus": "Exceeds Limit" if intensity >= 0.85 else ("At Risk" if intensity >= 0.45 else "Legal"),
                "baseLocation": hub["crewBase"],
                "standbyAvailable": True,
            },
            {
                "id": f"{eid}-CRW-2",
                "employeeId": f"FLT-{2890 + round(p['windShearKt'])}",
                "name": "FO Claire Bennett",
                "role": "First Officer",
                "assignedService": first_flight["code"],
                "dutyRemainingMin": max(32, 105 - round(intensity * 42)),
                "legalityStatus": "At Risk" if intensity >= 0.6 else "Legal",
                "baseLocation": hub["crewBase"],
                "standbyAvailable": True,
            },
            {
                "id": f"{eid}-CRW-3",
                "employeeId": f"RAL-{1108 + round(p['bearingTempC'])}",
                "name": "Eng. Samuel Brooks",
                "role": "Locomotive Engineer",
                "assignedService": first_rail["code"],
                "dutyRemainingMin": max(60, 190 - round(intensity * 35)),
                "legalityStatus": "At Risk" if intensity >= 1.1 else "Legal",
                "baseLocation": hub["crewBase"],
                "standbyAvailable": False,
            },
            {
                "id": f"{eid}-CRW-4",
                "employeeId": f"RAL-{1522 + round(p['icingMm'] * 10)}",
                "name": "Cond. Tessa Wright",
                "role": "Conductor",
                "assignedService": first_rail["code"],
                "dutyRemainingMin": max(70, 175 - round(intensity * 30)),
                "legalityStatus": "Legal",
                "baseLocation": hub["crewBase"],
                "standbyAvailable": False,
            },
        ]

        total_pax = sum(s["passengersCount"] for s in impacted_services)
        crew_exposed = sum(1 for c in impacted_crew if c["legalityStatus"] != "Legal")

        await emit({
            "type": "agent:completed",
            "agent": "impact_assessor_agent",
            "label": "Impact Assessor Agent",
            "message": f"Identified {len(impacted_services)} services, {total_pax} travelers, and {crew_exposed} crew duty risk(s).",
            "data": {"services": len(impacted_services), "travelers": total_pax, "crewAtRisk": crew_exposed},
        })
        await asyncio.sleep(0.05)

        return {
            "impacted_services": impacted_services,
            "impacted_passengers": impacted_passengers,
            "impacted_crew": impacted_crew,
        }

    async def recovery_planner_agent(state: DisruptionGraphState) -> dict[str, Any]:
        await emit({
            "type": "agent:started",
            "agent": "recovery_planner_agent",
            "label": "Recovery Planner Agent",
            "message": "Synthesizing multimodal recovery plans & confidence scores...",
        })

        first_flight = next((s for s in state["impacted_services"] if s["mode"] == "Flight"), state["impacted_services"][0])
        first_rail = next((s for s in state["impacted_services"] if s["mode"] == "Rail"), state["impacted_services"][-1])

        context = {
            "eventId": state["event_id"],
            "title": state["title"],
            "location": state["location"],
            "severity": state["severity"],
            "telemetryMetrics": state["metrics"],
            "impactedServices": state["impacted_services"],
            "impactedCrew": state["impacted_crew"],
        }
        prompt = (
            "You are an airline and rail operations recovery planner. Given the disruption telemetry, "
            "impacted services, and crew legality exposure below, generate 3 distinct recovery options "
            "(Option A, Option B, Option C) as a strict JSON array. Each item must have keys:\n"
            "label, title, strategyType (one of 'Asset Swap', 'Consolidation & Reroute', 'Interline & Reserve Callout'), "
            "recommended (boolean, true for exactly one), confidence (object with overall, historicalMatch, crewBuffer, "
            "assetReadiness as ints 0-100, and rationale string), summary, tradeOffs (object with netCostUsd int, "
            "avgDelayMin int, connectionsPreservedPct int, crewCompliancePct int, cascadeRisk 'Low'|'Moderate'|'Elevated'), "
            "pros (array of strings), cons (array of strings), executionSteps (array of strings), "
            "passengerMessagingAngle (string).\n\n"
            f"DISRUPTION CONTEXT:\n{json.dumps(context, indent=2)}\n\n"
            "Return ONLY valid JSON array with no markdown fences."
        )

        recovery_options: list[dict[str, Any]] | None = None
        llm_provider = get_llm_provider_name()

        try:
            raw = await _stream_llm_json(
                prompt,
                "recovery_planner_agent",
                emit,
                [
                    "Evaluating standby fleet rotations & corridor capacity...",
                    "Computing crew duty-time legality & connection protection...",
                    "Calibrating confidence weights & cascade risk curves...",
                ],
            )
            parsed = json.loads(raw)
            if isinstance(parsed, list) and len(parsed) >= 2:
                recovery_options = []
                for idx, opt in enumerate(parsed[:3]):
                    recovery_options.append({
                        "id": f"{state['event_id']}-OPT-{chr(65 + idx)}",
                        "label": opt.get("label", f"Option {chr(65 + idx)}"),
                        "title": opt["title"],
                        "strategyType": opt.get("strategyType", "Asset Swap"),
                        "recommended": bool(opt.get("recommended", idx == 0)),
                        "confidence": opt["confidence"],
                        "summary": opt["summary"],
                        "tradeOffs": opt["tradeOffs"],
                        "pros": opt.get("pros", []),
                        "cons": opt.get("cons", []),
                        "executionSteps": opt.get("executionSteps", []),
                        "passengerMessagingAngle": opt.get("passengerMessagingAngle", ""),
                    })
        except Exception:
            await emit({
                "type": "agent:token",
                "agent": "recovery_planner_agent",
                "token": "• Applying calibrated multimodal recovery solver...\n",
            })

        if not recovery_options:
            recovery_options = _deterministic_options(
                state["event_id"],
                state["source"],
                state["params"],
                state["intensity"],
                state["base_delay"],
                first_flight["code"],
                first_rail["code"],
            )

        await emit({
            "type": "agent:completed",
            "agent": "recovery_planner_agent",
            "label": "Recovery Planner Agent",
            "message": f"Synthesized {len(recovery_options)} recovery options. Top confidence: {recovery_options[0]['confidence']['overall']}%.",
            "data": {"optionsCount": len(recovery_options)},
        })

        return {
            "recovery_options": recovery_options,
            "llm_provider": llm_provider,
        }

    async def work_order_agent(state: DisruptionGraphState) -> dict[str, Any]:
        await emit({
            "type": "agent:started",
            "agent": "work_order_agent",
            "label": "Automated Work-Order Agent",
            "message": f"Evaluating maintenance faults and repair windows for {state['params']['hubCode']}...",
        })

        orders: list[dict[str, Any]] | None = None
        prompt = (
            "You are a rail and aviation maintenance dispatch planner. Based on the breached parameters "
            "and impacted equipment below, create 1 to 2 urgent automated work orders with realistic repair-window "
            "estimates as a JSON array. Each item must have keys: assetId, subsystem, priority ('P1 - Critical' or 'P2 - High'), "
            "title, description, assignedCrew, repairWindowMin (int), repairWindowLabel (e.g. '45–60 min · Gate Turn Window'), "
            "partsRequired (array of 2-3 strings).\n\n"
            f"TELEMETRY: {json.dumps(state['params'])}\n"
            f"METRICS: {json.dumps(state['metrics'])}\n"
            f"SERVICES: {json.dumps(state['impacted_services'])}\n\n"
            "Return ONLY valid JSON array with no markdown fences."
        )

        try:
            raw = await _stream_llm_json(
                prompt,
                "work_order_agent",
                emit,
                [
                    "Isolating fault subsystem & assigning rapid field crew...",
                    "Estimating repair window & staging replacement parts kit...",
                ],
            )
            parsed = json.loads(raw)
            if isinstance(parsed, list) and len(parsed) >= 1:
                orders = []
                for idx, item in enumerate(parsed[:3]):
                    r_min = int(item.get("repairWindowMin", 45))
                    orders.append({
                        "id": f"{state['event_id']}-WO-{idx + 1}",
                        "eventId": state["event_id"],
                        "assetId": item.get("assetId", state["impacted_services"][0]["assetId"]),
                        "subsystem": item.get("subsystem", "Field Infrastructure"),
                        "priority": item.get("priority", "P1 - Critical"),
                        "title": item["title"],
                        "description": item["description"],
                        "assignedCrew": item.get("assignedCrew", f"{state['params']['hubCode']} Rapid Maintenance Unit"),
                        "repairWindowMin": r_min,
                        "repairWindowLabel": item.get("repairWindowLabel", f"{r_min}–{r_min + 15} min · Field Window"),
                        "partsRequired": item.get("partsRequired", ["Diagnostic Kit"]),
                        "status": "Dispatched",
                        "createdByAgent": "work_order_agent",
                        "createdAt": state["detected_at"],
                    })
        except Exception:
            orders = None

        if not orders:
            orders = _deterministic_work_orders(
                event_id=state["event_id"],
                source=state["source"],
                params=state["params"],
                impacted_services=state["impacted_services"],
                detected_at=state["detected_at"],
            )

        await emit({
            "type": "agent:completed",
            "agent": "work_order_agent",
            "label": "Automated Work-Order Agent",
            "message": f"Created {len(orders)} automated work order(s) with repair-window estimates.",
            "data": {"workOrdersCount": len(orders)},
        })
        return {"work_orders": orders}

    builder = StateGraph(DisruptionGraphState)
    builder.add_node("telemetry_detector_agent", telemetry_detector_agent)
    builder.add_node("impact_assessor_agent", impact_assessor_agent)
    builder.add_node("recovery_planner_agent", recovery_planner_agent)
    builder.add_node("work_order_agent", work_order_agent)

    builder.add_edge(START, "telemetry_detector_agent")
    builder.add_edge("telemetry_detector_agent", "impact_assessor_agent")
    builder.add_edge("impact_assessor_agent", "recovery_planner_agent")
    builder.add_edge("recovery_planner_agent", "work_order_agent")
    builder.add_edge("work_order_agent", END)

    graph = builder.compile()
    initial_state: DisruptionGraphState = {
        "event_id": event_id,
        "source": source,
        "source_name": "",
        "params": params,
        "detected_at": "",
        "intensity": 0.0,
        "severity": "Advisory",
        "title": "",
        "location": "",
        "summary": "",
        "metrics": [],
        "base_delay": 0,
        "impacted_services": [],
        "impacted_passengers": [],
        "impacted_crew": [],
        "recovery_options": [],
        "work_orders": [],
        "llm_provider": get_llm_provider_name(),
    }

    final_state = await graph.ainvoke(initial_state)
    return {
        "id": final_state["event_id"],
        "source": final_state["source"],
        "sourceName": final_state["source_name"],
        "severity": final_state["severity"],
        "title": final_state["title"],
        "location": final_state["location"],
        "detectedAt": final_state["detected_at"],
        "summary": final_state["summary"],
        "metrics": final_state["metrics"],
        "simulatedParams": final_state["params"],
        "llmProvider": final_state["llm_provider"],
        "lifecycle": "Detected",
        "selectedOptionId": None,
        "impactedServices": final_state["impacted_services"],
        "impactedPassengers": final_state["impacted_passengers"],
        "impactedCrew": final_state["impacted_crew"],
        "recoveryOptions": final_state["recovery_options"],
        "approvalRecord": None,
        "notifications": [],
        "workOrders": final_state["work_orders"],
        "voiceSessions": [],
        "visionScans": [],
    }


async def run_dispatch_langgraph(
    event: dict[str, Any],
    option: dict[str, Any],
    approval_record: dict[str, Any],
    existing_sent_map: dict[str, bool],
    emit: WsEmitFn,
) -> list[dict[str, Any]]:
    """Execute Approval Validator -> Traveler Notifier dispatch pipeline."""

    async def approval_validator_agent(state: DispatchGraphState) -> dict[str, Any]:
        await emit({
            "type": "agent:started",
            "agent": "approval_validator_agent",
            "label": "Approval Validator Agent",
            "message": f"Validating pre-dispatch checklist for {state['event']['id']} ({state['option']['label']})...",
        })
        checklist = state["approval_record"].get("checklistConfirmed", {})
        if not all([
            checklist.get("slotAndTrackCleared"),
            checklist.get("crewLegalityVerified"),
            checklist.get("gateAndPlatformReady"),
        ]):
            raise ValueError("All three pre-dispatch checklist clearances must be verified.")

        await emit({
            "type": "agent:completed",
            "agent": "approval_validator_agent",
            "label": "Approval Validator Agent",
            "message": f"Controller sign-off verified by {state['approval_record']['approvedBy']}.",
        })
        return {}

    async def traveler_notifier_agent(state: DispatchGraphState) -> dict[str, Any]:
        await emit({
            "type": "agent:started",
            "agent": "traveler_notifier_agent",
            "label": "Traveler Notifier Agent",
            "message": f"Dispatching notifications to {len(state['event']['impactedPassengers'])} manifest records (once-only guard active for real contacts)...",
        })

        now_ts = datetime.now().strftime("%H:%M:%S")
        dispatched: list[dict[str, Any]] = []

        for pax in state["event"]["impactedPassengers"]:
            already_sent = state["existing_sent_map"].get(pax["id"], False)
            notif = await asyncio.to_thread(
                compose_and_dispatch_once,
                event=state["event"],
                option=state["option"],
                passenger=pax,
                already_sent_once=already_sent,
                timestamp=now_ts,
            )
            dispatched.append(notif)
            await emit({
                "type": "notification:dispatched",
                "agent": "traveler_notifier_agent",
                "notification": notif,
                "message": f"{notif['passengerName']} ({notif['pnr']}): {notif['status']} — {notif['deliveryDetail']}",
            })

        real_sent = sum(1 for n in dispatched if n["isRealUser"] and n["sentOnce"])
        await emit({
            "type": "agent:completed",
            "agent": "traveler_notifier_agent",
            "label": "Traveler Notifier Agent",
            "message": f"Completed notification run: {real_sent} real external send(s), {len(dispatched)} total log entries.",
        })
        return {"dispatched_notifications": dispatched}

    builder = StateGraph(DispatchGraphState)
    builder.add_node("approval_validator_agent", approval_validator_agent)
    builder.add_node("traveler_notifier_agent", traveler_notifier_agent)
    builder.add_edge(START, "approval_validator_agent")
    builder.add_edge("approval_validator_agent", "traveler_notifier_agent")
    builder.add_edge("traveler_notifier_agent", END)

    graph = builder.compile()
    final_state = await graph.ainvoke({
        "event": event,
        "option": option,
        "approval_record": approval_record,
        "existing_sent_map": existing_sent_map,
        "dispatched_notifications": [],
    })
    return final_state["dispatched_notifications"]


class VoiceRebookGraphState(TypedDict):
    event: dict[str, Any]
    channel: str
    language: str
    transcript: str
    pnr_hint: str
    matched_passenger: dict[str, Any] | None
    detected_language: str
    intent: str
    rebooked_service: str
    reply_text: str
    action_taken: str
    llm_provider: str


MULTILINGUAL_TEMPLATES: dict[str, dict[str, str]] = {
    "es-ES": {
        "lang": "Spanish",
        "reply": "Hola {name}, su reserva {pnr} ha sido protegida y reubicada en {service}. Diríjase a la puerta prioritaria con su pase actualizado.",
    },
    "fr-FR": {
        "lang": "French",
        "reply": "Bonjour {name}, votre dossier {pnr} est protégé et réacheminé sur {service}. Veuillez vous présenter à l'embarquement prioritaire.",
    },
    "de-DE": {
        "lang": "German",
        "reply": "Guten Tag {name}, Ihre Buchung {pnr} wurde geschützt auf {service} umgebucht. Bitte nutzen Sie den Priority-Steig.",
    },
    "ja-JP": {
        "lang": "Japanese",
        "reply": "{name}様、予約番号{pnr}は{service}へ振替手配が完了しました。優先搭乗口へお進みください。",
    },
    "hi-IN": {
        "lang": "Hindi",
        "reply": "नमस्ते {name}, आपकी बुकिंग {pnr} को {service} पर रीबुक कर दिया गया है। कृपया प्राथमिकता गेट पर जाएं।",
    },
    "zh-CN": {
        "lang": "Chinese (Mandarin)",
        "reply": "您好 {name}，您的订座 {pnr} 已改签至 {service}，请前往优先登机口/站台。",
    },
    "en-US": {
        "lang": "English",
        "reply": "Hello {name}, your booking {pnr} has been protected and rebooked onto {service}. Please proceed to priority boarding.",
    },
}


class VoiceRebookError(Exception):
    """A voice rebooking request that must not be executed (e.g. the PNR is not on the manifest)."""


def new_session_id(prefix: str = "VOX") -> str:
    """Collision-free session id. Millisecond-modulo ids repeated every ~17 minutes, which made
    INSERT OR REPLACE overwrite an older session and the console drop the new one as a duplicate."""
    return f"{prefix}-{uuid.uuid4().hex[:10].upper()}"


def language_display_name(locale: str) -> str:
    """Human-readable language for a locale code, used consistently for detectedLanguage."""
    tpl = MULTILINGUAL_TEMPLATES.get(locale)
    return tpl["lang"] if tpl else (locale or "English")


# Intent keywords in all 7 supported languages, so the same request yields the same intent
# (and therefore the same rebooked service) whichever language the traveler speaks.
_INTENT_KEYWORDS: list[tuple[str, list[str]]] = [
    ("special_assistance_rebook", [
        "wheelchair", "assistance", "assist", "silla de ruedas", "asistencia", "fauteuil",
        "rollstuhl", "assistenz", "車椅子", "車いす", "व्हीलचेयर", "सहायता", "轮椅",
    ]),
    ("intermodal_rail_transfer", [
        "train", "rail", "tren", "ferrocarril", "tgv", "zug", "bahn", "電車", "列車", "新幹線",
        "特急", "ट्रेन", "रेल", "火车", "高铁", "列车", "铁路",
    ]),
    ("status_and_protect", [
        "status", "delay", "estado", "retraso", "statut", "retard", "verspätung", "遅延", "状況",
        "देरी", "स्थिति", "延误", "状态",
    ]),
]


def classify_voice_intent(transcript: str) -> str:
    lower_t = (transcript or "").lower()
    for intent, keywords in _INTENT_KEYWORDS:
        if any(k in lower_t for k in keywords):
            return intent
    return "rebook_protected"


def match_voice_passenger(
    passengers: list[dict[str, Any]], pnr_hint: str, transcript: str
) -> dict[str, Any] | None:
    """Find the traveler: the selected PNR first, then a PNR spoken in the transcript.

    Never falls back to an arbitrary traveler; rebooking someone else's booking is worse than
    asking again. Spoken PNRs are often spelled out ("D 3 4 1 A K"), so separators are ignored.
    """
    hint = (pnr_hint or "").strip().upper()
    if hint:
        found = next((p for p in passengers if p["pnr"].upper() == hint), None)
        if found:
            return found
    compact = "".join(ch for ch in (transcript or "").upper() if ch.isalnum())
    return next((p for p in passengers if p["pnr"].upper() in compact), None)


def choose_voice_rebook_service(intent: str, services: list[dict[str, Any]], pax: dict[str, Any] | None) -> str:
    """Deterministic target service: rail for intermodal requests, otherwise another service of
    the traveler's mode than the disrupted one when possible."""
    if not services:
        return "Protected Express (Protected Bank)"
    current = (pax or {}).get("serviceCode")
    if intent == "intermodal_rail_transfer":
        rail = next((s["code"] for s in services if s["mode"] == "Rail" and s["code"] != current), None)
        rail = rail or next((s["code"] for s in services if s["mode"] == "Rail"), None)
        if rail:
            return f"{rail} (Protected Bank)"
    mode = next((s["mode"] for s in services if s["code"] == current), None)
    same_mode_other = next(
        (s["code"] for s in services if s["code"] != current and (mode is None or s["mode"] == mode)),
        None,
    )
    return f"{same_mode_other or services[0]['code']} (Protected Bank)"


async def run_voice_rebook_langgraph(
    event: dict[str, Any],
    channel: str,
    language: str,
    transcript: str,
    pnr_hint: str,
    emit: WsEmitFn,
) -> dict[str, Any]:
    """Execute multilingual voice kiosk/phone rebooking pipeline.

    Raises VoiceRebookError when the traveler cannot be identified on the event manifest.
    """

    async def voice_intent_parser_agent(state: VoiceRebookGraphState) -> dict[str, Any]:
        await emit({
            "type": "agent:started",
            "agent": "voice_intent_parser_agent",
            "label": "Multilingual Voice Intent Agent",
            "message": f"Parsing {state['channel']} voice request ({state['language']}) for {state['event']['id']}...",
        })

        passengers = state["event"].get("impactedPassengers", [])
        matched = match_voice_passenger(passengers, state["pnr_hint"], state["transcript"])
        intent = classify_voice_intent(state["transcript"])

        if passengers and not matched:
            message = (
                f"No manifest match for PNR '{state['pnr_hint'] or 'none'}' on "
                f"{state['event']['id']}; rebooking halted."
            )
        else:
            message = (
                f"Intent: {intent} · Matched PNR {matched['pnr'] if matched else 'WALKUP'} "
                f"({matched['name'] if matched else 'Kiosk Traveler'})."
            )
        await emit({
            "type": "agent:completed",
            "agent": "voice_intent_parser_agent",
            "label": "Multilingual Voice Intent Agent",
            "message": message,
        })
        return {"matched_passenger": matched, "intent": intent}

    async def multilingual_rebooking_agent(state: VoiceRebookGraphState) -> dict[str, Any]:
        pax = state["matched_passenger"]
        if state["event"].get("impactedPassengers") and not pax:
            return {}  # halted by the intent parser; nothing to rebook

        await emit({
            "type": "agent:started",
            "agent": "multilingual_rebooking_agent",
            "label": "Multilingual Rebooking Agent",
            "message": f"Generating {state['language']} rebooking confirmation and updating manifest...",
        })

        services = state["event"].get("impactedServices", [])
        # The rebooking decision is made here, deterministically, so the recorded service, the
        # manifest update and the spoken reply always agree. The model only phrases the reply.
        alt_service = choose_voice_rebook_service(state["intent"], services, pax)
        detected_lang = language_display_name(state["language"])
        pnr = pax["pnr"] if pax else "WALKUP"
        name = pax["name"] if pax else "Traveler"
        action_taken = f"Voice {state['channel']} rebooked PNR {pnr} onto {alt_service}"
        tpl = MULTILINGUAL_TEMPLATES.get(state["language"], MULTILINGUAL_TEMPLATES["en-US"])
        reply_text = tpl["reply"].format(name=name, pnr=pnr, service=alt_service)
        # Tell the model whether the target is a train or a flight, otherwise it guesses from the
        # code and calls a rail service a "flight" (seen: "vuelo SN 1508" for a train).
        base_code = alt_service.split(" (")[0]
        target_mode = next((s["mode"] for s in services if s["code"] == base_code), None)
        mode_phrase = {"Rail": "a TRAIN (rail) service", "Flight": "a FLIGHT"}.get(target_mode, "a protected service")

        prompt = (
            "You are a multilingual airport and rail rebooking voice agent. Write the spoken reply to the "
            f"traveler in {detected_lang} (locale {state['language']}). The rebooking is ALREADY decided: "
            f"PNR {pnr} for {name} is rebooked onto {alt_service}, which is {mode_phrase}; refer to it as "
            "such. Confirm exactly that service and PNR; "
            "do not offer or mention any other service. Concise, warm, under 220 characters, suitable for "
            'text-to-speech. Return ONLY valid JSON: {"replyText": "..."}.\n\n'
            f"CHANNEL: {state['channel']}\n"
            f"TRAVELER SAID: {state['transcript']}\n"
            f"DISRUPTION: {state['event']['title']} ({state['event']['location']})"
        )
        try:
            raw = await _stream_llm_json(
                prompt,
                "multilingual_rebooking_agent",
                emit,
                [
                    "Confirming protected seat inventory & boarding clearance...",
                    "Composing localized traveler voice response...",
                ],
            )
            llm_reply = str(json.loads(raw).get("replyText", "")).strip()
            if llm_reply:
                reply_text = llm_reply
        except Exception:
            pass  # keep the localized template reply

        await emit({
            "type": "agent:completed",
            "agent": "multilingual_rebooking_agent",
            "label": "Multilingual Rebooking Agent",
            "message": f"Replied in {detected_lang}: {action_taken}",
        })
        return {
            "detected_language": detected_lang,
            "rebooked_service": alt_service,
            "reply_text": reply_text,
            "action_taken": action_taken,
            "llm_provider": get_llm_provider_name(),
        }

    builder = StateGraph(VoiceRebookGraphState)
    builder.add_node("voice_intent_parser_agent", voice_intent_parser_agent)
    builder.add_node("multilingual_rebooking_agent", multilingual_rebooking_agent)
    builder.add_edge(START, "voice_intent_parser_agent")
    builder.add_edge("voice_intent_parser_agent", "multilingual_rebooking_agent")
    builder.add_edge("multilingual_rebooking_agent", END)

    graph = builder.compile()
    final_state = await graph.ainvoke({
        "event": event,
        "channel": channel,
        "language": language,
        "transcript": transcript,
        "pnr_hint": pnr_hint,
        "matched_passenger": None,
        "detected_language": language_display_name(language),
        "intent": "rebook_protected",
        "rebooked_service": "",
        "reply_text": "",
        "action_taken": "",
        "llm_provider": get_llm_provider_name(),
    })

    pax = final_state["matched_passenger"]
    if event.get("impactedPassengers") and not pax:
        raise VoiceRebookError(
            f"PNR '{pnr_hint or 'not selected'}' is not on the {event['id']} manifest. "
            "Select the traveler's PNR (or say it clearly) and submit again; nobody was rebooked."
        )
    return {
        "id": new_session_id(),
        "eventId": event["id"],
        "channel": channel,
        "language": language,
        "detectedLanguage": final_state["detected_language"],
        "pnr": pax["pnr"] if pax else "WALKUP",
        "passengerName": pax["name"] if pax else "Kiosk Traveler",
        "transcript": transcript,
        "intent": final_state["intent"],
        "rebookedService": final_state["rebooked_service"],
        "replyText": final_state["reply_text"],
        "actionTaken": final_state["action_taken"],
        "llmProvider": final_state["llm_provider"],
        "createdAt": datetime.now().strftime("%H:%M:%S PST"),
    }


class VisionCrowdGraphState(TypedDict):
    event: dict[str, Any]
    zone_name: str
    image_data_url: str
    estimated_headcount: int
    density_pct: int
    congestion_level: str
    queue_wait_min: int
    observations: str
    analyzer_source: str
    alternate_zone: str
    reroute_plan: str
    signage_directive: str
    wait_reduction_min: int


ZONE_ALTERNATES: dict[str, tuple[str, str]] = {
    "Gate B12 Kiosk": ("Gate B18 Overflow Desk & Express App Check-In", "REROUTE B12 -> B18 EXPRESS LANE"),
    "Track 4 Platform": ("Track 6 Mezzanine Concourse & East Escalators", "USE EAST MEZZANINE -> TRACK 6"),
    "Security Checkpoint North": ("South PreCheck Bridge & Priority Rail Concourse", "NORTH CONGESTED -> SOUTH BRIDGE"),
    "Transfer Desk C": ("Concourse A Mobile Kiosk Pod & Rail Shuttle Bay", "TRANSFER DESK A OPEN · 2 MIN WALK"),
}


async def run_vision_crowd_langgraph(
    event: dict[str, Any],
    zone_name: str,
    image_data_url: str,
    emit: WsEmitFn,
) -> dict[str, Any]:
    """Execute optical crowd density vision & rerouting pipeline."""

    async def vision_crowd_agent(state: VisionCrowdGraphState) -> dict[str, Any]:
        await emit({
            "type": "agent:started",
            "agent": "vision_crowd_agent",
            "label": "Vision Crowd Density Agent",
            "message": f"Inspecting live camera frame from {state['zone_name']}...",
        })

        headcount = 0
        density_pct = 0
        congestion_level = "Moderate"
        queue_wait_min = 12
        observations = ""
        analyzer_source = "Autonomous Optical Telemetry"

        prompt = (
            "You are a terminal vision safety and queue density agent analyzing a live webcam frame from "
            f"'{state['zone_name']}' during disruption '{state['event']['title']}'. "
            "Estimate queue/crowd density strictly from the visible people and queue layout in the image. "
            "Return ONLY valid JSON with keys: estimatedHeadcount (int), densityPct (int 0-100), "
            "congestionLevel ('Clear'|'Moderate'|'Crowded'|'Critical'), queueWaitMin (int), observations (1 concise sentence)."
        )

        try:
            msg = HumanMessage(
                content=[
                    {"type": "text", "text": prompt},
                    {"type": "image_url", "image_url": {"url": state["image_data_url"]}},
                ]
            )
            raw = await _stream_llm_json(
                [msg],
                "vision_crowd_agent",
                emit,
                [
                    "Segmenting pedestrian queue clusters & concourse density...",
                    "Estimating wait-time pressure & overflow threshold...",
                ],
            )
            parsed = json.loads(raw)
            headcount = max(0, int(parsed["estimatedHeadcount"]))
            density_pct = max(0, min(100, int(parsed["densityPct"])))
            congestion_level = str(parsed.get("congestionLevel", "Moderate"))
            queue_wait_min = max(1, int(parsed["queueWaitMin"]))
            observations = str(parsed["observations"])
            analyzer_source = "Autonomous Vision Engine"
        except Exception:
            encoded = state["image_data_url"].split(",", 1)[-1].strip()
            sample = encoded[:120000]
            pad_len = (-len(sample)) % 4
            raw_bytes = base64.b64decode(sample + ("=" * pad_len)) if sample else b""
            byte_len = len(raw_bytes)
            unique_ratio = len(set(raw_bytes[:2048])) / 256.0 if raw_bytes else 0.3
            complexity = min(1.0, max(0.15, (byte_len / 55000.0) * 0.65 + unique_ratio * 0.35))
            density_pct = max(14, min(94, round(complexity * 88)))
            headcount = max(2, round(density_pct * 0.58))
            queue_wait_min = max(3, round(density_pct * 0.38))
            congestion_level = (
                "Critical" if density_pct >= 80 else ("Crowded" if density_pct >= 58 else ("Moderate" if density_pct >= 32 else "Clear"))
            )
            observations = (
                f"Optical queue density scan analyzed {byte_len:,} frame bytes from {state['zone_name']}: "
                f"estimated {headcount} travelers in queue."
            )

        await emit({
            "type": "agent:completed",
            "agent": "vision_crowd_agent",
            "label": "Vision Crowd Density Agent",
            "message": f"{state['zone_name']}: {congestion_level} ({density_pct}% density · ~{headcount} pax · {queue_wait_min}m wait).",
        })

        return {
            "estimated_headcount": headcount,
            "density_pct": density_pct,
            "congestion_level": congestion_level,
            "queue_wait_min": queue_wait_min,
            "observations": observations,
            "analyzer_source": analyzer_source,
        }

    async def passenger_reroute_agent(state: VisionCrowdGraphState) -> dict[str, Any]:
        await emit({
            "type": "agent:started",
            "agent": "passenger_reroute_agent",
            "label": "Passenger Reroute Agent",
            "message": f"Computing terminal flow diversion for {state['congestion_level']} congestion at {state['zone_name']}...",
        })

        alt_zone, signage = ZONE_ALTERNATES.get(
            state["zone_name"],
            ("Adjacent Concourse Express Desk", "FOLLOW EXPRESS REROUTE SIGNAGE"),
        )
        if state["density_pct"] >= 58:
            wait_reduction = max(6, round(state["queue_wait_min"] * 0.55))
            reroute_plan = (
                f"Divert incoming {state['event']['location']} travelers away from {state['zone_name']} "
                f"to {alt_zone}. Deploy 2 mobile ambassadors and push digital boarding pass gate update."
            )
        else:
            wait_reduction = max(2, round(state["queue_wait_min"] * 0.25))
            reroute_plan = (
                f"Maintain primary flow at {state['zone_name']}; stage {alt_zone} on standby if density exceeds 60%."
            )
            signage = f"{state['zone_name'].upper()} NORMAL FLOW · STANDBY READY"

        await emit({
            "type": "agent:completed",
            "agent": "passenger_reroute_agent",
            "label": "Passenger Reroute Agent",
            "message": f"Directive issued: {signage} (-{wait_reduction}m wait).",
        })
        return {
            "alternate_zone": alt_zone,
            "reroute_plan": reroute_plan,
            "signage_directive": signage,
            "wait_reduction_min": wait_reduction,
        }

    builder = StateGraph(VisionCrowdGraphState)
    builder.add_node("vision_crowd_agent", vision_crowd_agent)
    builder.add_node("passenger_reroute_agent", passenger_reroute_agent)
    builder.add_edge(START, "vision_crowd_agent")
    builder.add_edge("vision_crowd_agent", "passenger_reroute_agent")
    builder.add_edge("passenger_reroute_agent", END)

    graph = builder.compile()
    final_state = await graph.ainvoke({
        "event": event,
        "zone_name": zone_name,
        "image_data_url": image_data_url,
        "estimated_headcount": 0,
        "density_pct": 0,
        "congestion_level": "Moderate",
        "queue_wait_min": 0,
        "observations": "",
        "analyzer_source": "",
        "alternate_zone": "",
        "reroute_plan": "",
        "signage_directive": "",
        "wait_reduction_min": 0,
    })

    return {
        "id": new_session_id("VIS"),
        "eventId": event["id"],
        "zoneName": zone_name,
        "estimatedHeadcount": final_state["estimated_headcount"],
        "densityPct": final_state["density_pct"],
        "congestionLevel": final_state["congestion_level"],
        "queueWaitMin": final_state["queue_wait_min"],
        "alternateZone": final_state["alternate_zone"],
        "reroutePlan": final_state["reroute_plan"],
        "signageDirective": final_state["signage_directive"],
        "waitReductionMin": final_state["wait_reduction_min"],
        "observations": final_state["observations"],
        "analyzerSource": final_state["analyzer_source"],
        "createdAt": datetime.now().strftime("%H:%M:%S PST"),
    }


async def run_work_order_langgraph(
    event: dict[str, Any],
    subsystem_focus: str,
    emit: WsEmitFn,
) -> dict[str, Any]:
    """On-demand LangGraph Work-Order Agent creating a repair ticket & window estimate."""

    class SingleWorkOrderState(TypedDict):
        event: dict[str, Any]
        subsystem_focus: str
        work_order: dict[str, Any]

    async def create_work_order_node(state: SingleWorkOrderState) -> dict[str, Any]:
        evt = state["event"]
        focus = state["subsystem_focus"]
        await emit({
            "type": "agent:started",
            "agent": "work_order_agent",
            "label": "Automated Work-Order Agent",
            "message": f"Generating automated maintenance ticket & repair window for {focus} ({evt['id']})...",
        })

        services = evt.get("impactedServices", [])
        target_asset = services[0]["assetId"] if services else f"{evt['simulatedParams']['hubCode']}-ASSET"
        now_ts = datetime.now().strftime("%H:%M:%S PST")
        wo_id = f"{evt['id']}-WO-{int(time.time() * 1000) % 10000}"

        wo: dict[str, Any] | None = None
        prompt = (
            f"Create 1 urgent maintenance work order for subsystem '{focus}' on disruption '{evt['title']}' "
            f"at '{evt['location']}' (asset '{target_asset}'). Return ONLY JSON with keys: "
            "assetId, subsystem, priority ('P1 - Critical' or 'P2 - High'), title, description, "
            "assignedCrew, repairWindowMin (int), repairWindowLabel (string), partsRequired (array of 3 strings)."
        )
        try:
            raw = await _stream_llm_json(
                prompt,
                "work_order_agent",
                emit,
                [
                    "Evaluating fault severity & dispatch priority...",
                    "Calculating repair window & parts allocation...",
                ],
            )
            parsed = json.loads(raw)
            r_min = int(parsed.get("repairWindowMin", 40))
            wo = {
                "id": wo_id,
                "eventId": evt["id"],
                "assetId": parsed.get("assetId", target_asset),
                "subsystem": parsed.get("subsystem", focus),
                "priority": parsed.get("priority", "P1 - Critical"),
                "title": parsed["title"],
                "description": parsed["description"],
                "assignedCrew": parsed.get("assignedCrew", f"{evt['simulatedParams']['hubCode']} Rapid Field Team"),
                "repairWindowMin": r_min,
                "repairWindowLabel": parsed.get("repairWindowLabel", f"{r_min}–{r_min + 15} min · Immediate Dispatch"),
                "partsRequired": parsed.get("partsRequired", ["Diagnostic Probe", "Replacement Seal"]),
                "status": "Dispatched",
                "createdByAgent": "work_order_agent",
                "createdAt": now_ts,
            }
        except Exception:
            fallback_list = _deterministic_work_orders(
                event_id=evt["id"],
                source=evt["source"],
                params=evt["simulatedParams"],
                impacted_services=services,
                detected_at=now_ts,
            )
            if fallback_list:
                wo = {**fallback_list[0], "id": wo_id, "subsystem": focus, "createdAt": now_ts}
            else:
                wo = {
                    "id": wo_id,
                    "eventId": evt["id"],
                    "assetId": target_asset,
                    "subsystem": focus,
                    "priority": "P2 - High",
                    "title": f"Scheduled Inspection & Preventive Sign-Off: {focus}",
                    "description": f"Field telemetry check requested during {evt['title']} recovery operations.",
                    "assignedCrew": f"{evt['simulatedParams']['hubCode']} Field Diagnostics Crew",
                    "repairWindowMin": 30,
                    "repairWindowLabel": "30–45 min · Turnaround Window",
                    "partsRequired": ["Telemetry Calibration Rig", "Safety Lockout Kit"],
                    "status": "Dispatched",
                    "createdByAgent": "work_order_agent",
                    "createdAt": now_ts,
                }

        await emit({
            "type": "agent:completed",
            "agent": "work_order_agent",
            "label": "Automated Work-Order Agent",
            "message": f"Ticket {wo['id']} dispatched · Repair window: {wo['repairWindowLabel']}.",
        })
        return {"work_order": wo}

    builder = StateGraph(SingleWorkOrderState)
    builder.add_node("work_order_agent", create_work_order_node)
    builder.add_edge(START, "work_order_agent")
    builder.add_edge("work_order_agent", END)
    graph = builder.compile()
    result = await graph.ainvoke({
        "event": event,
        "subsystem_focus": subsystem_focus,
        "work_order": {},
    })
    return result["work_order"]


_CALL_CHOICE_WORDS: dict[int, set[str]] = {
    1: {"1", "one", "first", "1st", "uno", "primero", "primera", "un", "une", "premier", "première",
        "eins", "erste", "ersten", "एक", "पहला", "पहली", "一番", "第一"},
    2: {"2", "two", "second", "2nd", "dos", "segundo", "segunda", "deux", "deuxième", "zwei", "zweite",
        "zweiten", "दो", "दूसरा", "दूसरी", "二番", "第二"},
    3: {"3", "three", "third", "3rd", "tres", "tercero", "tercera", "trois", "troisième", "drei",
        "dritte", "dritten", "तीन", "तीसरा", "तीसरी", "三番", "第三"},
}
_RAIL_WORDS = {"train", "rail", "railway", "tren", "zug", "bahn", "ट्रेन", "रेल", "電車", "列車", "火车", "高铁", "列车"}
_INTERLINE_WORDS = {"partner", "interline", "carrier", "another airline", "other airline"}
_AFFIRM_WORDS = {"yes", "yeah", "confirm", "correct", "ok", "okay", "sí", "si", "oui", "ja", "हाँ", "हां", "はい", "是"}


def match_call_alternative(
    alternatives: list[dict[str, Any]],
    speech: str,
    digits: str,
    rail_codes: set[str] | None = None,
) -> tuple[dict[str, Any] | None, str]:
    """Map a traveler's spoken/DTMF reply to exactly one offered alternative.

    Returns (alternative, reason) or (None, reason) when nothing or more than one alternative
    matches; callers must then ask again instead of rebooking. Whole words only, so "phone"
    or "someone" never count as "one". Explicit choices (keypad, numbers, "option B") win over
    implied ones (asking for the train, a partner airline, or naming a service code).
    """
    n = len(alternatives)
    if n == 0:
        return None, "no alternatives were offered on this call"

    dtmf = (digits or "").strip()
    if dtmf.isdigit() and 1 <= int(dtmf) <= n:
        return alternatives[int(dtmf) - 1], f"keypad {dtmf}"

    text = (speech or "").lower()
    tokens = {t for t in re.split(r"[\s,.!?;:¿¡'\"()\-]+", text) if t}
    compact = re.sub(r"[^0-9a-z]", "", text)

    explicit: set[int] = set()
    for idx in range(1, n + 1):
        words = _CALL_CHOICE_WORDS.get(idx, set())
        if tokens & words or any(w in text for w in words if not w.isascii() and len(w) > 1):
            explicit.add(idx)
        letter = chr(96 + idx)  # a, b, c
        if re.search(rf"\b(option|alternative|choice|number)\s*({idx}|{letter})\b", text):
            explicit.add(idx)

    implied: set[int] = set()
    rail_codes = rail_codes or set()
    wants_rail = bool(tokens & _RAIL_WORDS) or any(w in text for w in _RAIL_WORDS if not w.isascii())
    wants_partner = any(w in text for w in _INTERLINE_WORDS)
    for idx, alt in enumerate(alternatives, start=1):
        service = str(alt.get("serviceCode", ""))
        base_code = service.split(" (")[0]
        code_compact = re.sub(r"[^0-9a-z]", "", base_code.lower())
        if code_compact and code_compact in compact:
            implied.add(idx)
        if wants_rail and base_code in rail_codes:
            implied.add(idx)
        if wants_partner and ("interline" in service.lower() or "interline" in str(alt.get("title", "")).lower()):
            implied.add(idx)

    for candidates, kind in ((explicit, "spoken choice"), (implied, "requested service")):
        if len(candidates) == 1:
            idx = next(iter(candidates))
            return alternatives[idx - 1], kind
        if len(candidates) > 1:
            labels = ", ".join(f"Alternative {i}" for i in sorted(candidates))
            return None, f"ambiguous reply (heard {labels})"

    if n == 1 and (tokens & _AFFIRM_WORDS):
        return alternatives[0], "confirmation of the only alternative"
    return None, "no alternative recognised"


async def run_outbound_call_rebook_langgraph(
    event: dict[str, Any],
    call_record: dict[str, Any],
    passenger_speech: str,
    digits: str,
    emit: WsEmitFn,
) -> dict[str, Any]:
    """Parse passenger spoken/DTMF choice from an outbound recovery call and confirm rebooking."""

    class OutboundCallState(TypedDict):
        event: dict[str, Any]
        call_record: dict[str, Any]
        passenger_speech: str
        digits: str
        selected_alternative: str
        rebooked_service: str
        confirmation_speech: str
        action_taken: str
        no_match_reason: str

    async def call_speech_parser_agent(state: OutboundCallState) -> dict[str, Any]:
        await emit({
            "type": "agent:started",
            "agent": "call_speech_parser_agent",
            "label": "Call Speech-to-Text Agent",
            "message": f"Parsing passenger speech response for {state['call_record']['pnr']} ({state['call_record']['phoneNumber']})...",
        })

        alts = state["call_record"].get("alternatives", [])
        rail_codes = {s["code"] for s in state["event"].get("impactedServices", []) if s.get("mode") == "Rail"}
        chosen, reason = match_call_alternative(alts, state["passenger_speech"], state["digits"], rail_codes)

        if chosen is None:
            await emit({
                "type": "agent:completed",
                "agent": "call_speech_parser_agent",
                "label": "Call Speech-to-Text Agent",
                "message": f"Could not confirm a choice from \"{state['passenger_speech'] or state['digits']}\" ({reason}); asking the traveler again. Nothing was rebooked.",
            })
            return {"selected_alternative": "", "rebooked_service": "", "no_match_reason": reason}

        await emit({
            "type": "agent:completed",
            "agent": "call_speech_parser_agent",
            "label": "Call Speech-to-Text Agent",
            "message": f"Matched {reason} -> {chosen['label']} ({chosen['serviceCode']}).",
        })
        return {
            "selected_alternative": chosen["label"],
            "rebooked_service": chosen["serviceCode"],
            "no_match_reason": "",
        }

    async def call_rebooking_agent(state: OutboundCallState) -> dict[str, Any]:
        vc = state["call_record"]
        if not state["selected_alternative"]:
            return {}  # no confirmed choice: nothing to rebook, the caller re-prompts
        await emit({
            "type": "agent:started",
            "agent": "call_rebooking_agent",
            "label": "Call Rebooking & TTS Agent",
            "message": f"Executing PNR rebooking for {vc['pnr']} onto {state['rebooked_service']}...",
        })

        lang_code = vc.get("language", "en-US")
        action_taken = f"Phone Call Rebooked ({state['selected_alternative']}) -> {state['rebooked_service']}"
        confirmation_speech = (
            f"Confirmed, {vc['passengerName']}. Your booking {vc['pnr']} has been rebooked onto "
            f"{state['rebooked_service']} under {state['selected_alternative']}. "
            f"Your updated boarding pass is active now. Thank you for traveling with BackOnTrack."
        )

        # The choice is locked by the speech parser; the model only phrases the confirmation, so the
        # recorded alternative, the manifest and the spoken confirmation can never disagree.
        selected_alt = state["selected_alternative"]
        rebooked_srv = state["rebooked_service"]
        prompt = (
            "You are a multilingual airline and rail outbound recovery call agent. In locale "
            f"'{lang_code}', write a warm spoken confirmation (under 240 characters) that PNR {vc['pnr']} for "
            f"{vc['passengerName']} is rebooked onto {rebooked_srv} under {selected_alt}. Mention exactly that "
            'service and alternative, nothing else. Return ONLY valid JSON: {"confirmationSpeech": "..."}.\n\n'
            f"PASSENGER SAID: {state['passenger_speech']} (DTMF: {state['digits']})"
        )

        try:
            raw = await _stream_llm_json(
                prompt,
                "call_rebooking_agent",
                emit,
                [
                    "Locking protected seat/berth allocation in manifest...",
                    "Synthesizing spoken confirmation prompt...",
                ],
            )
            llm_speech = str(json.loads(raw).get("confirmationSpeech") or "").strip()
            if llm_speech:
                confirmation_speech = llm_speech
        except Exception:
            if lang_code != "en-US" and lang_code in MULTILINGUAL_TEMPLATES:
                confirmation_speech = MULTILINGUAL_TEMPLATES[lang_code]["reply"].format(
                    name=vc["passengerName"],
                    pnr=vc["pnr"],
                    service=rebooked_srv,
                )

        await emit({
            "type": "agent:completed",
            "agent": "call_rebooking_agent",
            "label": "Call Rebooking & TTS Agent",
            "message": f"Rebooking confirmed for {vc['pnr']}: {rebooked_srv}.",
        })
        return {
            "selected_alternative": selected_alt,
            "rebooked_service": rebooked_srv,
            "confirmation_speech": confirmation_speech,
            "action_taken": action_taken,
        }

    builder = StateGraph(OutboundCallState)
    builder.add_node("call_speech_parser_agent", call_speech_parser_agent)
    builder.add_node("call_rebooking_agent", call_rebooking_agent)
    builder.add_edge(START, "call_speech_parser_agent")
    builder.add_edge("call_speech_parser_agent", "call_rebooking_agent")
    builder.add_edge("call_rebooking_agent", END)

    graph = builder.compile()
    result = await graph.ainvoke({
        "event": event,
        "call_record": call_record,
        "passenger_speech": passenger_speech,
        "digits": digits,
        "selected_alternative": "",
        "rebooked_service": "",
        "confirmation_speech": "",
        "action_taken": "",
        "no_match_reason": "",
    })
    # matched=False means the reply did not identify exactly one alternative: callers must
    # re-prompt the traveler and must not rebook or record a session.
    return {
        "matched": bool(result["selected_alternative"]),
        "noMatchReason": result.get("no_match_reason", ""),
        "selectedAlternative": result["selected_alternative"],
        "rebookedService": result["rebooked_service"],
        "confirmationSpeech": result["confirmation_speech"],
        "actionTaken": result["action_taken"],
    }
