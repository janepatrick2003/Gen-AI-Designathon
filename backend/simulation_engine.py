from datetime import datetime
from typing import Any

from config import demo_contact_for, env
from llm_client import (
    generate_recovery_options_with_azure_llm,
    get_llm_provider_name,
)

HUB_METADATA: dict[str, dict[str, Any]] = {
    "DEN": {
        "name": "Denver Hub & Front Range Rail",
        "corridor": "DEN Airfield / A-Line Rail Corridor",
        "crewBase": "DEN",
        "flights": [
            {"code": "MD 418", "route": "DEN -> ORD", "origin": "DEN", "dest": "ORD", "asset": "N842MD (A321neo)", "dep": "06:35", "pax": 184},
            {"code": "MD 1104", "route": "DEN -> SEA", "origin": "DEN", "dest": "SEA", "asset": "N719MD (B737-9)", "dep": "06:50", "pax": 162},
            {"code": "MD 290", "route": "DEN -> SFO", "origin": "DEN", "dest": "SFO", "asset": "N504MD (A320)", "dep": "07:15", "pax": 138},
        ],
        "rails": [
            {"code": "EX 72", "route": "DEN Airport -> Union Station", "origin": "DEN", "dest": "DUS", "asset": "EMU-204", "dep": "06:40", "pax": 146},
            {"code": "EX 74", "route": "Union Station -> DEN Airport", "origin": "DUS", "dest": "DEN", "asset": "EMU-209", "dep": "07:05", "pax": 112},
        ],
    },
    "EWR": {
        "name": "Newark Liberty & Northeast Corridor",
        "corridor": "Northeast Corridor · Newark–Trenton Track 2",
        "crewBase": "EWR",
        "flights": [
            {"code": "MD 882", "route": "EWR -> BOS", "origin": "EWR", "dest": "BOS", "asset": "N312MD (E175)", "dep": "07:20", "pax": 74},
            {"code": "MD 894", "route": "EWR -> DCA", "origin": "EWR", "dest": "DCA", "asset": "N319MD (E175)", "dep": "07:45", "pax": 72},
        ],
        "rails": [
            {"code": "AC 2154", "route": "WAS -> NYP", "origin": "WAS", "dest": "NYP", "asset": "Acela Set 14", "dep": "06:15", "pax": 284},
            {"code": "NE 172", "route": "PHL -> BOS", "origin": "PHL", "dest": "BOS", "asset": "ACS-64 #628", "dep": "06:25", "pax": 340},
        ],
    },
    "ORD": {
        "name": "Chicago O'Hare & Midwest Rail Link",
        "corridor": "ORD Concourse C / Union Corridor",
        "crewBase": "ORD",
        "flights": [
            {"code": "MD 602", "route": "ORD -> MIA", "origin": "ORD", "dest": "MIA", "asset": "N418MD (A321neo)", "dep": "06:45", "pax": 192},
            {"code": "MD 609", "route": "ORD -> JFK", "origin": "ORD", "dest": "JFK", "asset": "N422MD (A321neo)", "dep": "07:30", "pax": 176},
        ],
        "rails": [
            {"code": "RL 305", "route": "Chicago Union -> St. Louis", "origin": "CHI", "dest": "STL", "asset": "SC-44 #4612", "dep": "07:10", "pax": 148},
        ],
    },
    "SEA": {
        "name": "Seattle-Tacoma & Sounder Corridor",
        "corridor": "SEA Airfield / Sounder South Rail Line",
        "crewBase": "SEA",
        "flights": [
            {"code": "MD 512", "route": "SEA -> DEN", "origin": "SEA", "dest": "DEN", "asset": "N610MD (A320neo)", "dep": "07:25", "pax": 158},
            {"code": "MD 540", "route": "SEA -> LAX", "origin": "SEA", "dest": "LAX", "asset": "N618MD (A320neo)", "dep": "07:55", "pax": 164},
        ],
        "rails": [
            {"code": "SN 1508", "route": "Tacoma -> Seattle King St", "origin": "TAC", "dest": "SEA-K", "asset": "Bombardier Set 8", "dep": "07:10", "pax": 224},
        ],
    },
    "BOS": {
        "name": "Boston Logan & Route 128 Rail",
        "corridor": "BOS Terminal B / Route 128 Corridor",
        "crewBase": "BOS",
        "flights": [
            {"code": "MD 914", "route": "BOS -> DCA", "origin": "BOS", "dest": "DCA", "asset": "N208MD (E175)", "dep": "08:05", "pax": 68},
            {"code": "MD 920", "route": "BOS -> ORD", "origin": "BOS", "dest": "ORD", "asset": "N515MD (A320)", "dep": "08:25", "pax": 144},
        ],
        "rails": [
            {"code": "NE 176", "route": "BOS -> NYP", "origin": "BOS", "dest": "NYP", "asset": "ACS-64 #612", "dep": "07:15", "pax": 312},
        ],
    },
}

ROSTER_SAMPLES = [
    {"name": "Aarav Sharma", "tier": "Executive", "channel": "SMS", "contact": "roster-sim://sms-1", "isRealUser": False, "assist": None},
    {"name": "Marcus Vance", "tier": "Priority", "channel": "Push", "contact": "roster-sim://push-2", "isRealUser": False, "assist": "Wheelchair (WCHR)"},
    {"name": "Priya Nair", "tier": "Executive", "channel": "Email", "contact": "roster-sim://email-3", "isRealUser": False, "assist": None},
    {"name": "David Morales", "tier": "Standard", "channel": "Email", "contact": "roster-sim://email-4", "isRealUser": False, "assist": None},
    {"name": "Hannah Lindqvist", "tier": "Priority", "channel": "WhatsApp", "contact": "roster-sim://whatsapp-5", "isRealUser": False, "assist": None},
    {"name": "Kenji Takahashi", "tier": "Executive", "channel": "Push", "contact": "roster-sim://push-6", "isRealUser": False, "assist": None},
]


def _roster_samples() -> list[dict[str, Any]]:
    """Return the traveler roster with configured demo contacts marked as real travelers.

    DEMO_TRAVELER_PHONE replaces the first SMS traveler and DEMO_TRAVELER_EMAIL the first email
    traveler. Real travelers receive live alerts, so their contacts only ever come from the
    environment; without them every roster entry stays simulated.
    """
    roster = [dict(t) for t in ROSTER_SAMPLES]
    for t in roster:
        real = demo_contact_for(t["contact"])
        if real:
            t.update({"contact": real, "isRealUser": True})
    return roster


def _deterministic_options(
    event_id: str,
    source: str,
    params: dict[str, Any],
    intensity: float,
    base_delay: int,
    first_flight_code: str,
    first_rail_code: str,
) -> list[dict[str, Any]]:
    hub_code = params["hubCode"]
    opt_a_conf = max(82, min(96, round(96 - intensity * 6)))
    opt_b_conf = max(68, min(86, round(87 - intensity * 9)))
    opt_c_conf = max(64, min(83, round(82 - intensity * 7)))

    opt_a_delay = max(16, round(base_delay * 0.42))
    opt_b_delay = max(32, round(base_delay * 0.88))
    opt_c_delay = max(40, round(base_delay * 1.05))

    return [
        {
            "id": f"{event_id}-OPT-A",
            "label": "Option A",
            "title": (
                f"Reserve Crew Swap + Crosswind Runway Re-Slot & {hub_code} Rail Shuttle Bridge"
                if source == "weather"
                else f"Hot-Spare Asset Swap + Single-Track Bypass at {hub_code}"
            ),
            "strategyType": "Asset Swap",
            "recommended": True,
            "confidence": {
                "overall": opt_a_conf,
                "historicalMatch": min(98, opt_a_conf + 2),
                "crewBuffer": max(80, opt_a_conf - 1),
                "assetReadiness": max(82, opt_a_conf - 2),
                "rationale": (
                    f"Calibrated for {params['crosswindKt']} kt crosswind & {params['rvrFt']:,} ft RVR: "
                    f"{hub_code} standby crew and alternate runway/bus bridge are deployable."
                    if source == "weather"
                    else f"Calibrated for {params['catenaryVoltageKv']:.1f} kV / {params['hydraulicPsi']} psi telemetry: "
                    f"staged spare equipment at {hub_code} absorbs disruption with minimal transfer latency."
                ),
            },
            "summary": f"Deploy {hub_code} standby crew & spare equipment to protect {first_flight_code} and {first_rail_code}, while shifting departures to cleared slots/tracks.",
            "tradeOffs": {
                "netCostUsd": round(11200 + intensity * 8400),
                "avgDelayMin": opt_a_delay,
                "connectionsPreservedPct": max(84, round(95 - intensity * 5)),
                "crewCompliancePct": 100,
                "cascadeRisk": "Low",
            },
            "pros": [
                f"Preserves {max(84, round(95 - intensity * 5))}% of onward connections across {hub_code}",
                "100% crew duty-time compliance with zero cancellations",
            ],
            "cons": [
                f"Consumes {hub_code} morning standby crew/equipment reserve",
            ],
            "executionSteps": [
                f"Assign {hub_code} standby pairing to {first_flight_code} before duty timeout",
                "Re-slot air/rail movements onto alternate runway or energized crossover track",
                "Hold high-risk onward connections by 15 minutes at downline hubs",
            ],
            "passengerMessagingAngle": "Protected departure with updated gate/track and held onward connections.",
        },
        {
            "id": f"{event_id}-OPT-B",
            "label": "Option B",
            "title": f"Hold Departures In-Place (+{opt_b_delay}m) & Consolidate Rail Consists",
            "strategyType": "Consolidation & Reroute",
            "recommended": False,
            "confidence": {
                "overall": opt_b_conf,
                "historicalMatch": opt_b_conf + 3,
                "crewBuffer": max(60, opt_b_conf - 8),
                "assetReadiness": opt_b_conf + 4,
                "rationale": f"Lower immediate operating spend, though clearing timeline at {hub_code} carries variance under {intensity:.2f}x intensity.",
            },
            "summary": "Hold scheduled equipment in place until telemetry normalizes below breach thresholds and merge trailing rail loads.",
            "tradeOffs": {
                "netCostUsd": round(6200 + intensity * 4100),
                "avgDelayMin": opt_b_delay,
                "connectionsPreservedPct": max(52, round(74 - intensity * 14)),
                "crewCompliancePct": max(76, round(92 - intensity * 10)),
                "cascadeRisk": "Elevated" if intensity >= 0.8 else "Moderate",
            },
            "pros": [
                "Lowest direct operational cost and preserves standby assets",
            ],
            "cons": [
                f"Higher missed connection rate ({100 - max(52, round(74 - intensity * 14))}% exposed)",
                "Risks downline crew legality compression if recovery extends",
            ],
            "executionSteps": [
                f"Issue {opt_b_delay}-minute operational hold across {hub_code} departures",
                f"Consolidate {first_rail_code} passenger load onto next cleared consist",
                "Trigger automated rebooking queue for missed connections",
            ],
            "passengerMessagingAngle": "Weather/maintenance hold advisory with digital meal voucher.",
        },
        {
            "id": f"{event_id}-OPT-C",
            "label": "Option C",
            "title": "Proactive Rotation Cut + Partner Carrier Interline & Express Coach",
            "strategyType": "Interline & Reserve Callout",
            "recommended": False,
            "confidence": {
                "overall": opt_c_conf,
                "historicalMatch": opt_c_conf + 2,
                "crewBuffer": 96,
                "assetReadiness": max(60, opt_c_conf - 6),
                "rationale": "Eliminates evening network ripple, constrained mainly by partner seat availability.",
            },
            "summary": f"Cancel most exposed rotation ({first_flight_code}) to safeguard evening asset positioning, interline Priority/Executive flyers, and run express coaches.",
            "tradeOffs": {
                "netCostUsd": round(24500 + intensity * 11200),
                "avgDelayMin": opt_c_delay,
                "connectionsPreservedPct": max(64, round(80 - intensity * 9)),
                "crewCompliancePct": 100,
                "cascadeRisk": "Low",
            },
            "pros": [
                "100% crew legality buffer for afternoon and evening banks",
                "Prevents cascading equipment out-of-position delays",
            ],
            "cons": [
                "Highest direct cost due to partner interline re-accommodation",
            ],
            "executionSteps": [
                f"Cancel {first_flight_code} and reposition asset for evening bank",
                "Rebook Executive & Priority travelers onto partner carriers",
                "Deploy express motorcoach bridge along rail corridor",
            ],
            "passengerMessagingAngle": "Proactive cancellation notice with instant partner rebooking.",
        },
    ]


def evaluate_disruption_from_params(
    event_id: str,
    source: str,
    params: dict[str, Any],
    detected_at: str | None = None,
    use_llm: bool = True,
) -> dict[str, Any]:
    hub_code = params["hubCode"]
    hub = HUB_METADATA[hub_code]
    now_label = detected_at or f"{datetime.now().strftime('%H:%M')} PST"

    wind_ratio = max(0.0, (params["crosswindKt"] - 35) / 25.0)
    shear_ratio = max(0.0, (params["windShearKt"] - 15) / 18.0)
    rvr_ratio = (2400 - params["rvrFt"]) / 1800.0 if params["rvrFt"] < 2400 else 0.0
    icing_ratio = max(0.0, (params["icingMm"] - 4.0) / 10.0)

    voltage_ratio = (21.0 - params["catenaryVoltageKv"]) / 17.0 if params["catenaryVoltageKv"] < 21.0 else 0.0
    hydraulic_ratio = (2800 - params["hydraulicPsi"]) / 800.0 if params["hydraulicPsi"] < 2800 else 0.0
    bearing_ratio = max(0.0, (params["bearingTempC"] - 85) / 40.0)

    weather_intensity = min(1.6, max(0.25, wind_ratio + shear_ratio * 0.8 + rvr_ratio * 0.9 + icing_ratio * 0.7))
    asset_intensity = min(1.6, max(0.25, voltage_ratio + hydraulic_ratio + bearing_ratio))
    intensity = weather_intensity if source == "weather" else asset_intensity

    severity = "Critical" if intensity >= 0.95 else ("High" if intensity >= 0.5 else "Advisory")

    if source == "weather":
        source_name = "NOAA Terminal Doppler & Rail Mesonet"
        factors = []
        if params["crosswindKt"] > 35:
            factors.append(f"{params['crosswindKt']} kt Crosswind")
        if params["windShearKt"] > 15:
            factors.append(f"-{params['windShearKt']} kt Shear")
        if params["rvrFt"] < 2400:
            factors.append(f"{params['rvrFt']:,} ft RVR")
        if params["icingMm"] > 4:
            factors.append(f"{params['icingMm']:.1f} mm Ice Accretion")

        headline = " & ".join(factors[:2]) if factors else "Elevated Boundary Turbulence"
        title = f"{severity} Weather Disruption: {headline} at {hub_code}"
        summary = (
            f"Simulated atmospheric telemetry at {hub['name']} breached safety thresholds "
            f"({', '.join(factors) if factors else 'turbulent boundary layer'}). "
            f"Airfield flow control and rail corridor speed restrictions active at {params['temperatureC']}°C."
        )
        metrics = [
            {"label": "Peak Crosswind", "value": f"{params['crosswindKt']} kt", "threshold": "35 kt max", "breached": params["crosswindKt"] > 35},
            {"label": "Wind Shear Loss", "value": f"-{params['windShearKt']} kt", "threshold": "15 kt max", "breached": params["windShearKt"] > 15},
            {"label": "Runway Visual Range", "value": f"{params['rvrFt']:,} ft", "threshold": "2,400 ft CAT I", "breached": params["rvrFt"] < 2400},
            {"label": "Ice Accretion", "value": f"{params['icingMm']:.1f} mm", "threshold": "4.0 mm max", "breached": params["icingMm"] > 4},
        ]
    else:
        source_name = "SCADA Traction & ACARS Fleet Diagnostics"
        breaches = []
        if params["catenaryVoltageKv"] < 21:
            breaches.append(f"{params['catenaryVoltageKv']:.1f} kV Catenary Drop")
        if params["hydraulicPsi"] < 2800:
            breaches.append(f"{params['hydraulicPsi']} PSI Hydraulic Decay")
        if params["bearingTempC"] > 85:
            breaches.append(f"{params['bearingTempC']}°C Hot Axle Bearing")
        primary_fault = breaches[0] if breaches else "Subsystem Diagnostic Variance"
        title = f"{severity} Asset-Health Alert: {primary_fault} ({hub_code})"
        summary = (
            f"Simulated wayside SCADA and onboard ACARS telemetry detected hardware degradation across "
            f"{hub['corridor']} ({', '.join(breaches) if breaches else 'elevated vibration profile'})."
        )
        metrics = [
            {"label": "Catenary Voltage", "value": f"{params['catenaryVoltageKv']:.1f} kV", "threshold": "21.0 kV min", "breached": params["catenaryVoltageKv"] < 21},
            {"label": "Hydraulic Pressure", "value": f"{params['hydraulicPsi']:,} psi", "threshold": "2,800 psi min", "breached": params["hydraulicPsi"] < 2800},
            {"label": "Axle Bearing Temp", "value": f"{params['bearingTempC']} °C", "threshold": "85 °C max", "breached": params["bearingTempC"] > 85},
            {"label": "Ambient Temp", "value": f"{params['temperatureC']} °C", "threshold": "Operating Envelope", "breached": params["temperatureC"] < -10 or params["temperatureC"] > 40},
        ]

    base_delay = round(24 + intensity * 48)
    impacted_services: list[dict[str, Any]] = []

    for idx, f in enumerate(hub["flights"]):
        delay = max(15, round(base_delay * (1 - idx * 0.14) + (10 if source == "weather" else 0)))
        impacted_services.append({
            "id": f"{event_id}-FLT-{idx + 1}",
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
        delay = max(12, round(base_delay * (0.72 - idx * 0.1) + (12 if source == "asset_health" else 0)))
        impacted_services.append({
            "id": f"{event_id}-RAL-{idx + 1}",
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
    for idx, t in enumerate(_roster_samples()):
        srv = impacted_services[idx % len(impacted_services)]
        conn_risk = (
            "Missed (<20m)"
            if srv["projectedDelayMin"] >= 50 and idx % 2 == 0
            else ("Tight (<40m)" if srv["projectedDelayMin"] >= 30 else "Direct / Safe")
        )
        pnr = f"{hub_code[0]}{(idx + 3) * 7 % 9}{''.join(c for c in srv['code'] if c.isdigit())[:2]}{chr(65 + (idx * 5) % 26)}K"[:6]
        impacted_passengers.append({
            "id": f"{event_id}-PAX-{idx + 1}",
            "pnr": pnr,
            "name": t["name"],
            "serviceCode": srv["code"],
            "mode": srv["mode"],
            "tier": t["tier"],
            "connectionRisk": conn_risk,
            "specialAssistance": t["assist"],
            "preferredChannel": t["channel"],
            "contact": t["contact"],
            "isRealUser": bool(t.get("isRealUser", False)),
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
            "id": f"{event_id}-CRW-1",
            "employeeId": f"FLT-{2040 + round(params['crosswindKt'])}",
            "name": "Capt. Jordan Hale",
            "role": "Captain",
            "assignedService": first_flight["code"],
            "dutyRemainingMin": max(25, 95 - round(intensity * 45)),
            "legalityStatus": "Exceeds Limit" if intensity >= 0.85 else ("At Risk" if intensity >= 0.45 else "Legal"),
            "baseLocation": hub["crewBase"],
            "standbyAvailable": True,
        },
        {
            "id": f"{event_id}-CRW-2",
            "employeeId": f"FLT-{2890 + round(params['windShearKt'])}",
            "name": "FO Claire Bennett",
            "role": "First Officer",
            "assignedService": first_flight["code"],
            "dutyRemainingMin": max(32, 105 - round(intensity * 42)),
            "legalityStatus": "At Risk" if intensity >= 0.6 else "Legal",
            "baseLocation": hub["crewBase"],
            "standbyAvailable": True,
        },
        {
            "id": f"{event_id}-CRW-3",
            "employeeId": f"RAL-{1108 + round(params['bearingTempC'])}",
            "name": "Eng. Samuel Brooks",
            "role": "Locomotive Engineer",
            "assignedService": first_rail["code"],
            "dutyRemainingMin": max(60, 190 - round(intensity * 35)),
            "legalityStatus": "At Risk" if intensity >= 1.1 else "Legal",
            "baseLocation": hub["crewBase"],
            "standbyAvailable": False,
        },
        {
            "id": f"{event_id}-CRW-4",
            "employeeId": f"RAL-{1522 + round(params['icingMm'] * 10)}",
            "name": "Cond. Tessa Wright",
            "role": "Conductor",
            "assignedService": first_rail["code"],
            "dutyRemainingMin": max(70, 175 - round(intensity * 30)),
            "legalityStatus": "Legal",
            "baseLocation": hub["crewBase"],
            "standbyAvailable": False,
        },
    ]

    llm_options = None
    llm_provider = "autonomous-recovery-engine"
    if use_llm:
        llm_options = generate_recovery_options_with_azure_llm({
            "eventId": event_id,
            "title": title,
            "location": hub["corridor"],
            "severity": severity,
            "telemetryMetrics": metrics,
            "impactedServices": impacted_services,
            "impactedCrew": impacted_crew,
        })
        if llm_options:
            llm_provider = get_llm_provider_name()

    if llm_options:
        recovery_options = []
        for idx, opt in enumerate(llm_options[:3]):
            recovery_options.append({
                "id": f"{event_id}-OPT-{chr(65 + idx)}",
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
    else:
        recovery_options = _deterministic_options(
            event_id,
            source,
            params,
            intensity,
            base_delay,
            first_flight["code"],
            first_rail["code"],
        )

    work_orders = _deterministic_work_orders(
        event_id=event_id,
        source=source,
        params=params,
        impacted_services=impacted_services,
        detected_at=now_label,
    )

    return {
        "id": event_id,
        "source": source,
        "sourceName": source_name,
        "severity": severity,
        "title": title,
        "location": hub["corridor"],
        "detectedAt": now_label,
        "summary": summary,
        "metrics": metrics,
        "simulatedParams": params,
        "llmProvider": llm_provider,
        "lifecycle": "Detected",
        "selectedOptionId": None,
        "impactedServices": impacted_services,
        "impactedPassengers": impacted_passengers,
        "impactedCrew": impacted_crew,
        "recoveryOptions": recovery_options,
        "approvalRecord": None,
        "notifications": [],
        "workOrders": work_orders,
        "voiceSessions": [],
        "visionScans": [],
    }


def _deterministic_work_orders(
    event_id: str,
    source: str,
    params: dict[str, Any],
    impacted_services: list[dict[str, Any]],
    detected_at: str | None = None,
) -> list[dict[str, Any]]:
    ts = detected_at or f"{datetime.now().strftime('%H:%M')} PST"
    hub_code = params["hubCode"]
    first_flight = next((s for s in impacted_services if s["mode"] == "Flight"), impacted_services[0])
    first_rail = next((s for s in impacted_services if s["mode"] == "Rail"), impacted_services[-1])

    orders: list[dict[str, Any]] = []

    if params["catenaryVoltageKv"] < 21.0:
        repair_min = 55 if params["catenaryVoltageKv"] < 12.0 else 35
        orders.append({
            "id": f"{event_id}-WO-CAT",
            "eventId": event_id,
            "assetId": first_rail["assetId"],
            "subsystem": "Traction Substation & Catenary",
            "priority": "P1 - Critical",
            "title": f"Substation Feeder Re-Close & Catenary Inspection ({hub_code})",
            "description": f"Overhead line voltage dropped to {params['catenaryVoltageKv']:.1f} kV (min 21.0 kV). Dispatch traction crew to isolate faulted section and verify pantograph clearance.",
            "assignedCrew": f"{hub_code} High-Voltage Traction Team B",
            "repairWindowMin": repair_min,
            "repairWindowLabel": f"{repair_min}–{repair_min + 20} min · Track Block Window",
            "partsRequired": ["25 kV Vacuum Breaker Relay", "Catenary Tension Clamp", "Infrared Line Scanner"],
            "status": "Dispatched",
            "createdByAgent": "work_order_agent",
            "createdAt": ts,
        })

    if params["hydraulicPsi"] < 2800:
        repair_min = 45 if params["hydraulicPsi"] < 2450 else 30
        orders.append({
            "id": f"{event_id}-WO-HYD",
            "eventId": event_id,
            "assetId": first_flight["assetId"],
            "subsystem": "Aircraft Green/Yellow Hydraulic System",
            "priority": "P1 - Critical",
            "title": f"Hydraulic Actuator Pressure Test & Seal Service ({first_flight['code']})",
            "description": f"ACARS reported hydraulic decay to {params['hydraulicPsi']} PSI (min 2,800 PSI). Line maintenance assigned at gate for accumulator recharge and leak check.",
            "assignedCrew": f"{hub_code} Line Avionics & Hydraulics Crew 2",
            "repairWindowMin": repair_min,
            "repairWindowLabel": f"{repair_min}–{repair_min + 15} min · Gate Turn Window",
            "partsRequired": ["EDP Pressure Transducer", "Skydrol Seal Kit", "Nitrogen Accumulator Rig"],
            "status": "Dispatched",
            "createdByAgent": "work_order_agent",
            "createdAt": ts,
        })

    if params["bearingTempC"] > 85:
        repair_min = 65
        orders.append({
            "id": f"{event_id}-WO-BRG",
            "eventId": event_id,
            "assetId": first_rail["assetId"],
            "subsystem": "Bogie Axle Bearing Assembly",
            "priority": "P1 - Critical",
            "title": f"Hot Axle Bearing Set-Out & Ultrasonic Inspection ({first_rail['code']})",
            "description": f"Wayside hot-box detector recorded {params['bearingTempC']}°C (limit 85°C). Cut coach into siding and inspect journal bearing housing.",
            "assignedCrew": f"{hub_code} Mechanical Car-Shop Team 1",
            "repairWindowMin": repair_min,
            "repairWindowLabel": f"{repair_min}–{repair_min + 25} min · Siding Inspection",
            "partsRequired": ["Tapered Roller Bearing Cartridge", "Axle Thermal Sensor", "Hydraulic Wheel Press"],
            "status": "Dispatched",
            "createdByAgent": "work_order_agent",
            "createdAt": ts,
        })

    if params["icingMm"] > 4.0 or (source == "weather" and (params["crosswindKt"] > 35 or params["rvrFt"] < 2400)):
        is_icing = params["icingMm"] > 4.0
        repair_min = 35 if is_icing else 25
        orders.append({
            "id": f"{event_id}-WO-WX",
            "eventId": event_id,
            "assetId": f"{hub_code} De-Ice Pad & Switch Heaters" if is_icing else f"{hub_code} CAT-III / Runway Edge Lighting",
            "subsystem": "Airfield De-Icing & Switch Heating" if is_icing else "Airfield Guidance & Wind-Shear Array",
            "priority": "P2 - High" if not is_icing else "P1 - Critical",
            "title": (
                f"Type-IV De-Ice Truck Allocation & Rail Switch Heater Boost ({hub_code})"
                if is_icing
                else f"Runway Friction Check & Gust Barrier Sweep ({hub_code})"
            ),
            "description": (
                f"Ice accretion at {params['icingMm']:.1f} mm ({params['temperatureC']}°C). Stage de-icing rigs for {first_flight['code']} and activate track switch heaters."
                if is_icing
                else f"Crosswind {params['crosswindKt']} kt / RVR {params['rvrFt']:,} ft. Verify runway braking action report and clear FOD from apron gates."
            ),
            "assignedCrew": f"{hub_code} Airfield & Wayside Winter Ops",
            "repairWindowMin": repair_min,
            "repairWindowLabel": f"{repair_min}–{repair_min + 15} min · Pre-Release Prep",
            "partsRequired": (
                ["Type-IV Glycol Fluid (1,800 gal)", "Switch Heater Telemetry Check"]
                if is_icing
                else ["Mu-Meter Friction Trailer", "Apron Tie-Down Chocks"]
            ),
            "status": "Dispatched",
            "createdByAgent": "work_order_agent",
            "createdAt": ts,
        })

    return orders

