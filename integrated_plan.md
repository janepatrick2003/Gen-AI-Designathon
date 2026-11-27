# Team Plan Review: What We Keep, Change and Add

*As of 2026-11-28. Compares [DISRUPTION_ORCHESTRATOR_PLAN.md](DISRUPTION_ORCHESTRATOR_PLAN.md) with the suggestions from Charunya, Arundathi and Lohith.*

## Verdict in brief

Keep our plan as the backbone. All three teammates independently arrived at the same core flow, which confirms it. Their input makes the plan better in four important ways and should be adopted:

1. **An explicit execution stage** (Charunya, Lohith): re-check the plan, reserve seats in a database transaction, and record every action so nothing runs twice.
2. **Re-planning re-enters at Impact Analysis, remembering what's already decided** (Arundathi): this is a sharper rule than ours.
3. **Data-integrity and provenance rules** (Lohith): never overwrite the original schedule, and label every number as observed, simulated, forecast, calculated or AI-written.
4. **A Chennai setting with a vision feature tied to rebooking** (Lohith, Charunya): judges see a local, real-feeling scenario, and the crowd camera links directly to the problem statement's "travelers crowd help desks".

Don't adopt Lohith's spec as written. It describes a product that would take a team months: 14 agents, three camera types, real phone calls, 3D scenes, and full railway operations. If we build it in its 13-phase order, integration only happens in the last phase, which is the classic way hackathon projects fail. Use it as a **backlog to pick from**, not as the plan or as one giant prompt to Claude Code.

---

## Idea-by-idea scorecard

**Adopt** = take as is. **Adapt** = take the idea in a smaller or different form. **Defer** = only if time allows after the H36 gate. **Reject** = don't build.

### From Charunya

| Idea | Verdict | Why |
| --- | --- | --- |
| Airline/airport first, rail as an extension | **Adapt** | Right priority. But the problem statement names trains, so keep rail as a thin layer: trains are just another service type in the same schema, and one rail signal fault drives the asset-triage demo. Designing for it on day 1 is cheap; adding it later is expensive |
| Explicit "execute the approved plan against simulated data" step | **Adopt** | Our plan had an Executing state but no execution design. See [Execution engine](#execution-engine-new) |
| Approval as a workflow, not an AI agent | **Adopt** | An LLM shouldn't sit in the approval path. Approval is a deterministic workflow with tiers |
| Named workflow states | **Adopt, extended** | Good base. We add Validating, Superseded and Escalated states. See [Final workflow states](#final-workflow-states) |
| Re-plan example: runway closure extended by 2 hours after approval | **Adopt as the main re-plan demo** | Simpler and more airline-centric than our "repair part out of stock" trigger. It also proves the hard part: no duplicate bookings or notifications for actions already done |
| Clear split between LLM reasoning and deterministic processing | **Adopt, one refinement** | Fully matches our principle. One change: Charunya lists "generating recovery strategies" under the LLM. We refine it to **"LLM proposes, solver disposes"**: the LLM may suggest strategy ideas, such as a bus to Bengaluru or holding a flight, but the solver checks and costs every one |
| Open-source AI platform | **Open decision** | See [Decisions to make as a team](#decisions-to-make-as-a-team) |
| React, FastAPI, PostgreSQL, OR-Tools, Pydantic schemas | **Adopt** (React with Vite instead of our Next.js) | We don't need server-side rendering; Vite is simpler and faster to build |
| Chennai example: 5 flights, 200 passengers, 40 connections | **Adapt** | Use Chennai as the setting, but 5 flights is too few to show a real cascade. Keep the 80-flight world and let the disruption hit roughly 15 to 25 flights |

### From Arundathi

| Idea | Verdict | Why |
| --- | --- | --- |
| New events re-enter the loop at **Impact Analysis**, "with memory of what's already been decided" | **Adopt, core rule** | Better than our plan, which re-entered at Planning. New information changes who's affected, so impact must be recomputed first. The "memory" becomes a **committed-actions ledger** that the solver treats as fixed. See [Re-planning rules](#re-planning-rules) |
| "At ANY point", including while the controller is still deciding | **Adopt** | This exposes a real bug to design out: a controller could approve a plan that's already out of date. Fix: every plan has a version number, and approval is tied to it. If a newer version exists, the old one is marked Superseded and can't be approved |
| The one-paragraph flow narration | **Adopt for the pitch** | It's a clear 20-second "how it works" script. Use it on the architecture slide |

### From Lohith

| Idea | Verdict | Why |
| --- | --- | --- |
| Data integrity rules: never invent records, never overwrite the original schedule, keep original, proposed, approved and executed versions separate | **Adopt, mandatory** | Enterprise-grade and cheap if designed in from the start |
| Label every value as observed, simulated, forecast, calculated, AI-generated or assumption | **Adopt as a UI feature** | Small provenance badges on every number. Few teams will show this, and it answers "is this real?" before a judge asks |
| Detection must show observed value vs threshold, plus evidence | **Adopt** | For example "Crosswind 38 kt > limit 30 kt (config: DOMAIN.md)". Thresholds live in config with their sources |
| Assets carry their operational dependencies | **Adopt** | Mapping each asset to the services that depend on it turns "signal failed" into "these 6 trains are affected" with a database query, not a guess |
| Unresolved passengers shown explicitly, with the reason | **Adopt** | Honest and impressive: "14 passengers can't be rebooked today: no seats before 06:00; offered hotel" |
| Drill-down from every count to its database records | **Adopt** | Click "312 missed connections" to see the 312 rows |
| Disruption timeline per incident | **Adopt** | We had an audit log; a readable timeline view on top of it is a good screen |
| Weather simulation with physically consistent presets | **Adapt, small** | Build presets (thunderstorm, heavy rain, fog, cyclone) plus 3 or 4 sliders (wind, visibility, rainfall). A judge can drag visibility down and watch a disruption trigger live. Skip the 20-field form |
| IMD Chennai live weather API | **Adapt** | Try it on day 1 but don't depend on it. IMD access may need registration or IP whitelisting; check early. Use Open-Meteo as the live fallback for Chennai |
| Weather simulation as Phase 1 | **Reject** | Weather is an input. Spending the first phase on it delays the core loop judges score |
| 14 specialist agents | **Adapt to 6 LLM agents + deterministic services** | Several items aren't agents: monitoring is ingestion, validation and execution are rules, re-planning is the orchestrator's job. Calling rules "agents" hurts credibility with technical judges. See [Final agent roster](#final-agent-roster-14--6) |
| Voice agent with real outbound calls (Twilio, Google STT/TTS), identity check, conversation flow | **Adapt: top bonus** | The conversation design is excellent: options, repeat, change language, human handoff, confirm before booking. Build it first as an in-browser voice kiosk in **Tamil, Hindi and English**. A real outbound call to a teammate's verified number is a stretch goal. Trial telephony accounts usually limit who you can call, and calling Indian numbers may have extra rules |
| Computer vision crowd monitoring | **Adapt: second bonus, tied to rebooking** | See [The crowd feature, done right](#the-crowd-feature-done-right) |
| Webcam, mobile and remote camera sources | **Adopt, cheaply** | OpenCV opens a webcam by index and a phone or RTSP stream by URL, so one "camera source = index or URL" setting covers all three. No WebRTC needed |
| Draw zones on the camera view | **Defer** | Predefine zones in config first; drawing polygons is a stretch |
| Crowd severity levels with smoothing | **Adopt** | Normal, moderate, high, critical, smoothed so one frame doesn't trigger an alert |
| No facial recognition | **Adopt, say it in the pitch** | Privacy by design |
| Crowd interventions need controller approval | **Adopt** | Same approval workflow and tiers as recovery plans |
| Ground operations coordination agent | **Adapt** | Not a separate agent. "Staff task" becomes an action type the planner and crowd advisor can propose |
| Full railway operations (Scenarios B and D) | **Reject for the hackathon** | Doubles the domain work. Rail appears as an alternate mode and one asset fault |
| 3D terminal and station scenes (React Three Fiber) | **Reject; use a 2D floor-plan heatmap** | High effort, low judging value, and a frame-rate risk on demo laptops. A flat SVG terminal map with zone heat colors shows the same information |
| Premium dark command-center theme and palette | **Adopt on day 1** | One agreed design system saves time and makes everything look consistent |
| 18-item sidebar | **Adapt to about 8 screens** | Lohith's own rule says "no decorative buttons that do nothing". Fewer, finished screens |
| SQLite as the database | **Adopt for the build** | Simpler than Postgres for 4 people, and its single-writer design actually prevents double-booking races. Keep the schema portable through SQLAlchemy so Postgres is a config change |
| Automated test list | **Adopt the core** | Prioritize crew legality, seat inventory, conflict prevention, idempotent execution and re-planning tests |
| 13 sequential phases, integration last | **Reject** | Build a thin end-to-end slice first, then deepen each part. See [Schedule changes](#schedule-changes) |
| "Inspect the existing repository first" | Not applicable | We start from an empty repo |

---

## Conflicts and how we resolve them

| Topic | Options on the table | Decision | Reason |
| --- | --- | --- | --- |
| Domain scope | Airport only (Charunya) · airport + full rail (Lohith) · airport + rail link (our plan) | **Airport-first, rail as alternate mode + one rail asset fault** | Meets the "flights/trains" requirement without doubling work |
| Database | PostgreSQL + pgvector (ours, Charunya) · SQLite (Lohith) | **SQLite via SQLAlchemy** | Fewer moving parts. The maintenance manual is only about 20 pages, so it fits in a prompt and doesn't need a vector database |
| Event bus | Redis Streams (ours) · not specified (team) | **Events table in the database + an in-process async bus** | One less service to run. The events table doubles as the timeline and audit source. Say "Kafka in production" |
| Frontend | Next.js (ours) · React (Charunya) · React + Vite + TypeScript (Lohith) | **React + Vite + TypeScript + Tailwind** | Simplest fit for a single-page operations console |
| Who generates recovery plans | LLM (Charunya) · deterministic backend (Lohith) · solver (ours) | **LLM proposes ideas, solver checks and optimizes, LLM explains** | Gets the LLM's creativity without ever showing an infeasible plan |
| Re-plan entry point | Planning (ours) · Impact Analysis (Arundathi) | **Impact Analysis, with the committed-actions ledger** | Impact must be recomputed when conditions change |
| Number of agents | 7 (ours, Charunya) · 14 (Lohith) | **6 LLM agents + the orchestrator; everything else is a deterministic service** | Credibility and build time |
| Main re-plan demo trigger | Repair part out of stock (ours) · runway closure extended 2h (Charunya) | **Runway closure extended, after part of the plan has executed** | Proves the system doesn't redo completed actions |
| Bonus priority | Voice + vision + 3D (Lohith) · after core (Charunya) | **Voice kiosk first, vision second, no 3D; both only after the H24 gate** | Voice is the most memorable live moment; vision ties to the problem statement |
| LLM provider | Open source (Charunya) · provider-independent (Lohith) · Claude API (ours) | **Provider-independent interface; choose the default as a team** | See below |

---

## Final flow

```mermaid
flowchart TD
    subgraph SOURCES["Sources"]
        WX["Weather<br/>IMD or Open-Meteo live,<br/>or simulation presets"]
        AS["Asset health<br/>simulated events<br/>with dependencies"]
        OPS["Flight and train status<br/>scenario player"]
        CAM["Camera<br/>webcam, phone or<br/>stream URL"]
    end

    ING["Ingestion and normalization<br/>(deterministic, provenance-tagged)"]
    DET["Detection agent<br/>threshold rules + LLM classification<br/>evidence: observed vs limit"]
    INC[("Incident created<br/>timeline starts")]
    IMP["Impact Analysis<br/>cascade simulator + LLM summary<br/>drill-down to records"]
    MNT["Maintenance agent<br/>root cause, work order,<br/>P50/P90 repair window"]
    PLN["Recovery Planner<br/>LLM proposes ideas, solver builds<br/>2-3 options, confidence scores"]
    VAL["Validation<br/>hard rules, approval tier,<br/>unresolved passengers listed"]
    APR{"Controller approval<br/>tied to plan version"}
    EXE["Execution engine<br/>re-check, reserve in transaction,<br/>record in action ledger"]
    NTF["Passenger comms<br/>grounded messages:<br/>push, SMS, voice kiosk"]
    RSP["Passenger responses<br/>accept, choose, decline"]
    MON["Monitoring recovery"]
    DONE(["Resolved<br/>full timeline + audit"])

    CROWD["Vision pipeline<br/>person counts per zone,<br/>smoothed severity"]
    CADV["Crowd advisor agent<br/>open counters, redirect,<br/>push self-service rebooking"]

    WX --> ING
    AS --> ING
    OPS --> ING
    ING --> DET
    DET --> INC
    INC --> IMP
    INC -- "asset fault" --> MNT
    MNT -- "repair window" --> PLN
    IMP --> PLN
    PLN --> VAL
    VAL -- "rule broken" --> PLN
    VAL --> APR
    APR -- "reject or adjust" --> PLN
    APR -- approve --> EXE
    EXE --> NTF
    NTF --> RSP
    RSP --> EXE
    EXE --> MON
    MON -- resolved --> DONE

    CAM --> CROWD
    CROWD --> CADV
    CADV --> APR

    NEW["New event at any stage<br/>closure extended, seat gone,<br/>passenger declines, crowd surge"]
    NEW -. "re-enter with committed-actions ledger" .-> IMP

    classDef human fill:#e7f1fb,stroke:#2f6fd0,stroke-width:2px,color:#111;
    class APR human;
```

The two additions everyone should notice: **passenger responses feed back into execution** (someone declines, so their seat is released), and **the crowd loop uses the same approval gate** as recovery plans.

### Final workflow states

Charunya's states, extended for validation, out-of-date plans and failures:

```mermaid
stateDiagram-v2
    [*] --> MONITORING
    MONITORING --> DISRUPTION_DETECTED: threshold breached
    DISRUPTION_DETECTED --> IMPACT_ANALYSIS
    IMPACT_ANALYSIS --> RECOVERY_PLANNING
    RECOVERY_PLANNING --> VALIDATING
    VALIDATING --> RECOVERY_PLANNING: hard rule broken
    VALIDATING --> AWAITING_APPROVAL
    AWAITING_APPROVAL --> RECOVERY_PLANNING: rejected or adjusted
    AWAITING_APPROVAL --> EXECUTING: approved (current version only)
    EXECUTING --> NOTIFYING
    NOTIFYING --> MONITORING_RECOVERY
    MONITORING_RECOVERY --> RESOLVED: operations normal
    RESOLVED --> [*]

    IMPACT_ANALYSIS --> IMPACT_ANALYSIS: new event (restart)
    RECOVERY_PLANNING --> IMPACT_ANALYSIS: new event
    AWAITING_APPROVAL --> IMPACT_ANALYSIS: new event (plan SUPERSEDED)
    EXECUTING --> IMPACT_ANALYSIS: new event (finish in-flight action first)
    MONITORING_RECOVERY --> IMPACT_ANALYSIS: new event

    EXECUTING --> ESCALATED: action failed after retries
    ESCALATED --> AWAITING_APPROVAL: controller decides manually
```

### Re-planning rules

These turn "dynamic re-planning" from a buzzword into something judges can watch working:

1. **Re-enter at Impact Analysis.** Any new event (closure extended, replacement flight delayed, crew unavailable, seat taken, passenger declines, crowd surge) restarts impact analysis for the open incident.
2. **Committed actions are fixed.** Every executed action (seat reserved, notification sent, work order opened) is in the action ledger. The solver treats them as locked unless releasing one is part of the new plan, and it shows that release explicitly.
3. **Plans are versioned.** A new plan becomes version N+1. Version N is marked Superseded and can no longer be approved. The controller sees a diff, not a fresh plan.
4. **Only material changes need approval.** A change is material if it alters any passenger's itinerary, cancels a service, touches a priority passenger, or changes cost above a threshold. Otherwise it's tier 0: executed and logged.
5. **No duplicate actions.** Every action has an idempotency key such as `incident:passenger:action:version`. Re-running execution skips anything already done.
6. **No duplicate messages.** Only passengers whose plan actually changed get a new message, and it's a short delta ("your bus is still confirmed; the flight now leaves at 21:40").

### Execution engine (new)

Charunya and Lohith both asked for this, and our plan was missing it:

1. Re-check the approved plan against current data (seats, crew, aircraft) just before acting.
2. Reserve all resources for one passenger group in a single database transaction: all succeed or none do.
3. Write each completed action to the action ledger with its idempotency key.
4. If an action fails after retries, undo that group's reservations, move the incident to Escalated, and show the controller exactly what failed.
5. Keep four schedule layers: **original** (never changed), **proposed**, **approved**, **executed**.

---

## Final agent roster: 14 → 6

| Lohith's 14 | Becomes | Type |
| --- | --- | --- |
| Weather Monitoring Agent | Weather ingestion service | Deterministic |
| Asset Health Monitoring Agent | Asset ingestion service | Deterministic |
| Disruption Detection Agent | **Detection agent** | LLM + rules |
| Impact Analysis Agent | **Impact Analysis agent** (cascade simulator + LLM summary) | LLM + deterministic |
| Recovery Planning Agent | **Recovery Planner agent** (solver + LLM ideas and explanations) | LLM + deterministic |
| Recovery Validation Agent | Validation service (our Policy Guardian rules) | Deterministic |
| Human Controller Approval Workflow | Approval workflow | Deterministic + human |
| Recovery Execution Agent | Execution engine | Deterministic |
| Passenger Communication Agent | **Passenger Comms agent** | LLM |
| Passenger Journey Confirmation Agent | Part of Passenger Comms: the voice kiosk and self-service app | LLM |
| Vision-Based Crowd Detection Agent | Vision pipeline (YOLO person detection) | Deterministic ML |
| Intelligent Crowd Management Agent | **Crowd advisor agent** (bonus) | LLM + rules |
| Ground Operations Coordination Agent | "Staff task" action type | Deterministic |
| Dynamic Re-planning Agent | Orchestrator responsibility | Deterministic |
| *(ours)* Asset Triage | **Maintenance agent** | LLM + deterministic |

So the final set is **6 LLM agents**: Detection, Impact Analysis, Recovery Planner, Maintenance, Passenger Comms, Crowd advisor. They are coordinated by **the orchestrator**, a LangGraph state machine. Everything that must be exactly right is deterministic.

---

## The crowd feature, done right

Lohith's vision module is the most valuable bonus idea from the team, if we tie it to the core problem instead of building it as a separate product. The problem statement says travelers "crowd help desks". So the story is:

1. The flight cancellation is approved and messages go out.
2. Passengers who didn't read their message start queuing at the rebooking desk. **In the demo, the judges or teammates stand in front of the laptop webcam as the queue.**
3. The vision pipeline counts people in the "Rebooking desk" zone; severity goes from normal to high.
4. The crowd advisor checks which counters are open and which passengers are eligible, then recommends opening counter 4 and sending a "rebook in one tap, no need to queue" push to the affected passenger group.
5. The controller approves. The announcement shows on screen and the push goes out.
6. People step away from the camera; the count drops, and the dashboard shows the intervention worked.

Scope it to: webcam or phone stream URL, YOLO person detection, 2 or 3 zones predefined in config, smoothed severity, one recommendation type, the approval gate, and a before/after count. No tracking, no polygon drawing, no wait-time estimates unless they're labeled "estimated".

---

## Changes to make in our main plan

| Section of the main plan | Change |
| --- | --- |
| Demo story | Move the setting to **Chennai International Airport (MAA)** with a fictional carrier. Use a made-up flight code and check it isn't a real airline's IATA code; for example, Lohith's "AI-204" is Air India's code. Replace the rail link with the airport metro link (fictional operator). The storm becomes a Northeast-monsoon thunderstorm or cyclone. Chennai's airport has actually closed because of cyclone flooding, for example during Cyclone Michaung in December 2023; check the details before quoting it in the pitch |
| Demo story | Main re-plan trigger: **runway closure extended by 2 hours after the plan is partly executed**. Keep "repair part out of stock" as a backup |
| Demo story | Add the crowd beat after notifications, and the voice kiosk beat in Tamil |
| Architecture | Drop Redis and pgvector; add the execution engine, action ledger, plan versions and the vision pipeline |
| Agent roster | Approval and Policy Guardian become deterministic services; add the Crowd advisor; the Planner follows "LLM proposes, solver disposes" |
| Data | Add asset dependencies, counters and zones, the four schedule layers, the action ledger and plan versions |
| UX | Adopt Lohith's palette; add provenance badges, count drill-downs, unresolved-passenger list, incident timeline, weather what-if sliders and a 2D terminal heatmap |
| Trust layer | Add Lohith's data-integrity rules as a written checklist in `DOMAIN.md` and `CLAUDE.md` |
| Tech stack | React + Vite instead of Next.js; SQLite via SQLAlchemy; provider-independent LLM interface; OpenCV + YOLO; voice via an STT → LLM → TTS pipeline or a voice-agent platform |
| Scope | Voice kiosk moves from Could to Should (first bonus); vision with the rebooking link is the second bonus; 3D and full rail are Won't |
| Schedule | See below |

### Additions beyond everyone's lists

These came out of comparing the plans side by side:

- **Version-bound approval.** Prevents approving a plan that's already out of date. It came from Arundathi's "at any point" rule, and nobody had spelled it out.
- **Passenger responses close the loop.** A "decline" from the app or the voice kiosk is an event that releases a seat and re-plans for that passenger.
- **"LLM proposes, solver disposes".** Merges Charunya's LLM-generated strategies with the solver approach: creativity without infeasible plans.
- **Weather what-if sliders as a live demo moment.** A judge moves the visibility slider and watches the system react.
- **Tamil, Hindi and English everywhere.** Notifications, the voice kiosk and announcements. A strong local-relevance point for a Chennai scenario.
- **Provenance badges on every number.** Turns Lohith's integrity rules into something judges can see.

---

## Schedule changes

Lohith's 13 sequential phases put integration last. Instead, keep our gates but build a thin end-to-end slice by H12, then deepen each part:

| Gate | What must work on `main` |
| --- | --- |
| H2 | Repo, contracts (Pydantic + OpenAPI), `CLAUDE.md`, `DOMAIN.md` with the data-integrity rules, theme tokens |
| H12 (new) | **Thin slice:** a simulated weather preset triggers detection, then impact counts from the database, 2 options from a basic solver, approve, and one notification. Ugly is fine |
| H24 | Full minimum scope with real cascade, solver, confidence, validation, version-bound approval and the execution engine with its ledger |
| H36 | Re-plan on closure extension with no duplicate actions, maintenance work order, provenance badges, timeline, **voice kiosk (English + Tamil)** |
| H40 | **Crowd feature** with the webcam and the rebooking link, or cut it |
| H44 | Feature freeze; golden path passes 20 runs in a row |
| H48 | Submit |

**Suggested ownership** (adjust to each person's strengths):

| Person | Lane | Why it fits |
| --- | --- | --- |
| Charunya | Orchestrator, workflow states, execution engine, re-planning | Charunya's input focused on architecture, states and execution |
| Arundathi | Passenger comms, notifications, pitch narrative, demo script | Arundathi's input was the clearest flow narrative |
| Lohith | UI theme and screens, then vision and voice bonuses | Lohith researched the UI, vision and voice most deeply |
| You | Decision engine: cascade simulator, solver, confidence, data generator | The part that makes us different from wrapper projects |

---

## Decisions to make as a team

1. **LLM provider.** Claude Code Pro subscriptions are for coding; they generally don't include API credits for the app itself, so check what you have. Options:
    - **Hosted model via API** (for example Claude): best structured-output reliability and Tamil/Hindi quality; needs API access and a small budget. Demo mode replays cached responses, so cost stays low.
    - **Open-source via Ollama** (for example a Llama or Qwen model): free, runs offline, matches Charunya's preference; weaker at reliable JSON and at Tamil.
    - **Recommendation:** build a provider-independent interface (Lohith's suggestion) so the team can switch with one setting. Use a hosted model as the default if the rules and budget allow, and keep an open-source model as the offline fallback. Check the hackathon rules first; some events require or favor a particular provider.
2. **Event length.** The schedule assumes 48 hours. For 24 hours, cut the crowd feature and keep the voice kiosk in English only.
3. **Real phone call or not.** Only attempt a real outbound call if a teammate's number can be verified on the telephony trial and it works on the venue network. Otherwise the in-browser kiosk is the safer demo.

## How to use Lohith's spec with Claude Code

Lohith's document is written as a prompt for a coding agent. Pasting all of it into Claude Code at once will produce broad, shallow code across every module. Instead:

1. Turn its modules into a backlog of small tasks, each tagged with the gate it belongs to.
2. Copy its integrity rules (section 20) and test list (section 23) into `CLAUDE.md` and `DOMAIN.md`, where they apply to every session.
3. Give Claude Code one task at a time in plan mode, with the relevant contract and `DOMAIN.md` section, exactly as the main plan's playbook describes.
