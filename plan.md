# AI Disruption Recovery Orchestrator: Winning Build Plan

*As of 2026-11-27*

We win by showing one unforgettable, end-to-end recovery of a storm that hits an airport and its rail link at once, run by agents that reason, solvers that guarantee feasibility, and a controller who stays in charge. The tagline: **LLMs reason, solvers decide, humans approve.**

## Contents

1. [Winning thesis](#winning-thesis)
2. [The demo story](#the-demo-story)
3. [Architecture](#architecture)
4. [The agent roster](#the-agent-roster)
5. [Deterministic core](#deterministic-core)
6. [Data and feeds](#data-and-feeds)
7. [Control center and passenger UX](#control-center-and-passenger-ux)
8. [Enterprise trust layer](#enterprise-trust-layer)
9. [Tech stack](#tech-stack)
10. [Scope](#scope)
11. [Build schedule](#build-schedule)
12. [Team roles and the Claude Code playbook](#team-roles-and-the-claude-code-playbook)
13. [Risks and demo-day insurance](#risks-and-demo-day-insurance)
14. [The pitch](#the-pitch)

---

## Winning thesis

Every team can generate code fast, so code volume won't decide this. Five things will: a demo story judges feel, real decision quality, visible reasoning, trust features a COO would sign off on, and zero demo failures. Most teams will ship a chat wrapper that calls an LLM "the planner". We ship a system where every number is computed, every claim is grounded, and every critical action waits for a human.

| Differentiator | What most teams show | What we show |
| --- | --- | --- |
| Decision quality | LLM invents a rebooking plan | OR-Tools solver produces feasible plans; LLM explains them. Crew legality is never left to an LLM |
| Confidence scores | LLM says "I'm 85% sure" | Monte Carlo robustness over repair-time and weather uncertainty, broken down per factor |
| Multimodal | Airport only | One storm hits an airport runway **and** its rail link; recovery uses flights, trains and a bus bridge |
| Closed loop | Work order is a dead end | Repair-window estimate (P50/P90) feeds the planner; a slipped repair triggers automatic re-planning |
| Human in the loop | One "Approve" button | Tiered authority, override-and-resolve with locked decisions, and a tamper-evident audit trail |
| Proof of value | Claims | A side-by-side against a simulated manual controller: decision time, misconnects, cost |
| Judge engagement | Watch a screen | Judges scan a QR code, become passengers, and get a personalized notification and self-rebooking on their own phones |
| Rigor | None | An eval harness: plan feasibility rate, notification grounding (no hallucinated flights or times), detection latency |

The one-sentence pitch: *"When a storm hits, our orchestrator turns 45 minutes of phone calls into a 90-second, explainable, controller-approved recovery, and every affected traveler knows what to do before they reach the help desk."* Replace those two figures with the numbers your own baseline comparison produces.

---

## The demo story

Build the whole product backwards from one scripted scenario, "Storm Over Meridian", replayable at the click of a button with a seeded random generator and a compressed sim clock (1 real second = 1 sim minute). Every feature that doesn't appear in this story is cut or deferred.

**Setting (all fictional):** Meridian International (MRD), a hub for the carrier Skyline Air, linked to the city by the Harbor Line airport rail service. 80 flights, 20 trains, about 6,000 booked passengers, 150 crew, 40 aircraft, 120 monitored assets.

**The human anchor:** open the pitch with one traveler, Sam, a wheelchair user flying in to connect to the 18:40 Harbor Line train for a hospital appointment. Return to Sam at the end, when their phone buzzes with a plan that already includes wheelchair assistance and a step-free bus.

| Sim time | What happens | What judges see | Capability proven |
| --- | --- | --- | --- |
| T+0 | Weather feed: thunderstorm cell, crosswind above limits. Runway 27L closes; arrival rate drops from 40 to 18 per hour for an estimated 3 hours | Radar overlay sweeps over the map; a red banner appears; Sentinel agent card lights up | Detection from weather |
| T+5s | Lightning strike: asset-health stream reports heartbeat loss and voltage anomaly on signal controller SIG-114 on the Harbor Line | Rail line on the map turns red; asset pin flashes | Detection from asset health |
| T+10s | Impact Analyst runs the cascade simulation | Counters roll: 23 flights, 6 trains, 1,840 passengers, 312 missed connections, 9 crew duty-limit breaches, 47 priority passengers (12 reduced mobility, 3 unaccompanied minors, 2 medical) | Cascading impact |
| T+15s | Asset Triage agent diagnoses the fault from telemetry and the maintenance manual | Probable cause: surge-damaged power supply module (78%), with manual citations. Work order WO-2041 created; repair window P50 2h10m, P90 3h40m | Fault triage, work order, repair window |
| T+25s | Recovery Planner returns three options | Option cards with KPIs, radar chart, confidence gauges (for example 87, 72, 64) and a plain-English trade-off narrative | Recovery options, trade-offs, confidence |
| T+40s | Controller drags a slider toward passenger experience, then locks one decision: hold flight SK 214 for the medical passengers | Plan re-solves in under 3 seconds; a diff shows exactly what changed and why | Controller override, dynamic re-planning |
| T+60s | Controller approves; one action above the cost threshold asks for a second approver | Approval modal, audit entry with hash, notification preview in 6 languages | Approval workflow |
| T+70s | Comms agent sends personalized notifications | Live counter of messages sent; the judges' phones buzz; Sam's message is shown on screen | Proactive personalized notifications, self-service rebooking |
| T+90s | New information: technician reports the part is out of stock; repair P90 slips to 5h | System re-plans automatically, extends the bus bridge, and sends delta-only updates ("your bus continues; trains resume about 19:30") | Adapts as new information arrives |
| End | Scoreboard: orchestrator vs simulated manual controller | Decision time, missed connections, cost, priority passengers protected | Business value |

All numbers above are illustrative targets for the scenario generator, not claims. The scoreboard must show whatever your simulation actually computes.

```mermaid
sequenceDiagram
    autonumber
    participant Feeds as Weather and asset feeds
    participant S as Sentinel
    participant I as Impact Analyst
    participant T as Asset Triage
    participant P as Recovery Planner
    participant G as Policy Guardian
    participant C as Ops controller
    participant M as Traveler Comms
    participant Pax as Travelers

    Feeds->>S: Storm closes runway 27L (T+0)
    Feeds->>S: SIG-114 heartbeat lost (T+5s)
    S->>I: DisruptionEvent
    I->>T: Asset fault in scope
    T-->>P: Work order WO-2041, repair P50/P90
    I->>P: ImpactReport (flights, pax, crew, priority)
    P->>G: Three candidate options
    G-->>C: Options with approval tiers and confidence
    C->>P: Override: lock hold on SK 214
    P-->>C: Re-solved plan with diff
    C->>M: Approve (dual approval for tier 2)
    M->>Pax: Personalized, grounded notifications
    T-->>P: Part out of stock, P90 slips to 5h (T+90s)
    P-->>C: Automatic re-plan
    M->>Pax: Delta-only updates
```

---

## Architecture

Feeds publish to one event bus; the Orchestrator routes each event through the agents, which call deterministic services for every number and pause at the controller before anything reaches travelers. The repair estimator closes the loop: when its window changes, the Orchestrator re-runs Impact and Planner automatically.

```mermaid
flowchart TB
    subgraph FEEDS["Feeds"]
        W["<b>Weather feeds</b><br/>Open-Meteo, METAR/TAF, replay"]
        FS["<b>Flight and train status</b><br/>Scripted scenario player"]
        AH["<b>Asset-health telemetry</b><br/>1 Hz sensors, injected faults"]
    end

    BUS[["<b>Event bus</b><br/>Redis Streams, one CloudEvents envelope, full replay"]]

    subgraph AGENTS["Agents: LangGraph Orchestrator routes every event"]
        direction LR
        SEN["<b>Sentinel</b><br/>Fuses feeds into one<br/>typed disruption"]
        IMP["<b>Impact Analyst</b><br/>Flights, trains, pax,<br/>crew duty limits"]
        PLN["<b>Recovery Planner</b><br/>Pareto options with<br/>scored trade-offs"]
        GRD["<b>Policy Guardian</b><br/>Hard rules, sets the<br/>approval tier"]
        TRI["<b>Asset Triage</b><br/>Root cause, work order,<br/>repair window"]
        COM["<b>Traveler Comms</b><br/>Grounded messages<br/>in 6 languages"]
    end

    subgraph SERVICES["Deterministic services: every number comes from here"]
        direction LR
        CAS["<b>Cascade simulator</b><br/>NetworkX delay propagation"]
        OPT["<b>CP-SAT optimizer</b><br/>Feasible plans, locked overrides"]
        CONF["<b>Confidence engine</b><br/>Monte Carlo robustness, gated"]
        REP["<b>Repair estimator</b><br/>P50/P90 window, updates on status"]
    end

    CTRL["<b>Ops controller</b><br/>Approve, override,<br/>lock decisions by approval tier"]
    PAX["<b>Travelers</b><br/>PWA, SMS, push, voice kiosk"]
    AUD[("<b>Audit and traces</b><br/>Hash-chained log, OpenTelemetry,<br/>Langfuse, Postgres")]

    W --> BUS
    FS --> BUS
    AH --> BUS
    BUS -- events --> AGENTS
    AGENTS <-- "tool calls and results" --> SERVICES
    PLN <--> CTRL
    COM --> PAX
    AGENTS -- logged --> AUD

    classDef human fill:#e7f1fb,stroke:#2f6fd0,stroke-width:2px,color:#111;
    class CTRL human;
```

---

## The agent roster

Seven agents (the Orchestrator plus six specialists), each with one job, a small set of deterministic tools, and a typed JSON output validated with Pydantic. Agents never write to each other's state directly; they publish events and the Orchestrator routes them. Models follow one rule: Claude Opus 5.5 where judgment matters, Sonnet 5.5 for steady reasoning, Haiku 5.5 for high-volume work.

| Agent | Job | Tools (deterministic services it calls) | Model | Typed output |
| --- | --- | --- | --- | --- |
| Orchestrator | Runs the LangGraph state machine, routes events, triggers re-planning, pauses for human approval | All agent nodes, `interrupt()` for approval, event bus | `claude-opus-5-5` | `IncidentState` |
| Sentinel (detection) | Fuses weather, flight/train status and asset telemetry into a classified disruption | `get_metar_taf`, `get_open_meteo`, `read_asset_stream`, anomaly detector (z-score + thresholds) | `claude-haiku-5-5` | `DisruptionEvent` (type, severity, location, capacity impact, probability, expected duration) |
| Impact Analyst | Computes who and what is affected, then summarizes it | `simulate_cascade`, `check_crew_legality`, `find_misconnects`, `rank_priority_pax` | `claude-sonnet-5-5` | `ImpactReport` (flights, trains, pax, crew breaches, priority list, $ exposure) |
| Recovery Planner | Asks the solver for a Pareto set of plans and writes the trade-off story | `solve_recovery(weights, locks)`, `monte_carlo_robustness`, `estimate_cost` | `claude-opus-5-5` | `RecoveryOption[]` (actions, KPIs, confidence breakdown, rationale, counterfactuals) |
| Policy Guardian (critic) | Checks every option against hard rules before a human sees it; rejects or annotates | `validate_plan` (duty limits, minimum connection times, curfews, capacity, budget authority) | `claude-sonnet-5-5` | `PolicyVerdict` (pass/fail per rule, approval tier required) |
| Asset Triage | Diagnoses the root cause, opens the work order, estimates the repair window | `search_manuals` (RAG over pgvector), `fault_code_lookup`, `create_work_order`, `estimate_repair_window`, `technician_roster` | `claude-sonnet-5-5` | `WorkOrder` (probable causes with probabilities and citations, parts, crew, P50/P90 window) |
| Traveler Comms | Writes personalized, multilingual, grounded notifications and powers self-service rebooking | `segment_passengers`, `render_template`, `grounding_check`, `send_sms` / `send_email` / `push` | `claude-haiku-5-5` drafts, `claude-sonnet-5-5` grounding check | `NotificationBatch` (per segment, per language, with source facts) |

Three design rules make this credible to an engineering judge:

1. **Tools compute, models explain.** Every number in the UI comes from a tool result, never from model text.
2. **Structured outputs everywhere.** Use `output_config.format` with a JSON schema on every agent call, so a malformed answer fails fast instead of corrupting state.
3. **Personalize by segment, not by passenger.** Cluster 1,840 passengers into about 20 segments (route, language, priority need, loyalty tier), make one model call per segment, then fill per-passenger fields from data. This keeps the run under a minute and costs cents.

Add an **Ops Copilot** chat panel last: the controller asks "Why not swap the aircraft on SK 118?" and the Planner answers from the solver's own data. Expose the same tools through an MCP server so the copilot also works from Claude Desktop, which is a strong interoperability story for enterprise judges.

### Orchestrator state machine

```mermaid
stateDiagram-v2
    [*] --> Monitoring
    Monitoring --> Detected: DisruptionEvent
    Detected --> ImpactAnalysis
    ImpactAnalysis --> Triage: asset fault in scope
    ImpactAnalysis --> Planning: no asset fault
    Triage --> Planning: WorkOrder + repair window
    Planning --> PolicyCheck
    PolicyCheck --> Planning: hard rule broken (tier 3)
    PolicyCheck --> AwaitingApproval: options pass
    AwaitingApproval --> Planning: override (locked decisions)
    AwaitingApproval --> Notifying: approved
    AwaitingApproval --> Planning: rejected with reason
    Notifying --> Executing
    Executing --> Planning: new information (repair slips, storm clears)
    Executing --> Resolved: normal operations restored
    Resolved --> [*]
```

---

## Deterministic core

This is where we beat wrapper projects. Four pure-Python services, each unit-tested and callable as an agent tool, make every recommendation feasible and every score defensible.

### 1. Cascade simulator (NetworkX)

Model the day as a time-expanded graph: flights and trains are edges; aircraft rotations, crew pairings and passenger itineraries are chains through them. Apply the disruption (capacity cut, closed segment), then propagate delay along every chain using minimum turn time (40 min), minimum connection times (45 min domestic, 60 min international, 30 min air-to-rail) and crew duty limits. Output a per-entity impact list plus a dollar exposure. Target runtime: under 1 second for 100 services and 6,000 passengers.

### 2. Recovery optimizer (Google OR-Tools CP-SAT)

Solve in two stages so each solve finishes in about 2 seconds:

1. **Network stage:** choose per service one of delay (15-minute buckets), cancel, aircraft swap, crew swap, or add bus-bridge capacity. Hard constraints: crew duty limits, curfew, aircraft availability, runway arrival rate.
2. **Passenger stage:** min-cost assignment of passenger groups to alternatives (later flight, partner train, bus bridge, hotel and next-day) under seat inventory, connection times, fare-class and transit rules. Priority passengers carry heavy penalties for long delays.

Generate the options as a Pareto set by solving with three weight vectors: **Protect the Network** (fastest return to schedule), **Protect the Passenger** (fewest misconnects, priority pax first) and **Minimum Cost**. A controller override becomes a locked variable, and the solver re-runs with it fixed. The weight slider in the UI maps directly to the objective weights, which makes re-planning feel live.

Costs come from a configurable rules table: compensation, meals, hotels, bus charter, crew overtime, fuel. Encode one nuance that shows domain depth: under EU261, weather counts as an extraordinary circumstance, so cash compensation doesn't apply but duty of care (meals, hotel) still does, while a carrier's own technical fault generally does trigger compensation. Label all rule tables "simplified for demo".

### 3. Confidence score (not model self-assessment)

```math
C = G \times \left(0.6\,R + 0.2\,Q + 0.2\,O\right) \times 100
```

- **G** is a gate: 1 if the Policy Guardian passes every hard rule, else 0. An illegal plan never scores.
- **R** is robustness: the share of 500 Monte Carlo samples, drawing repair time from the P50/P90 distribution and storm duration from the forecast spread, in which the plan stays feasible and meets its passenger SLA.
- **Q** is data quality: freshness and completeness of the feeds behind the plan.
- **O** is solver optimality: 1 minus the CP-SAT optimality gap.

The UI shows the breakdown, so "72" reads as "robust in 68% of storm scenarios, data 95% fresh, solved to optimality". Calibrate it on 20 seeded scenarios and show a reliability chart in the evals view: plans scored 80 should succeed in roughly 80% of held-out simulations.

### 4. Repair-window estimator

Fit a lognormal repair-time distribution per fault class from a synthetic maintenance history. Adjust it for part availability (stock or lead time), technician travel time, and a lightning hold (no outdoor work while lightning is within a set radius). Report P50 and P90. Update the estimate when a technician posts a status, which is exactly what fires the re-plan at T+90s.

### The manual baseline

Implement a greedy "human controller" policy: rebook each passenger on the next available seat first-come-first-served, cancel the latest flights first, no holds, no bus bridge. Run it on the same scenario to produce the end-of-demo scoreboard. State its decision-time assumption openly on the slide, or better, time a teammate doing the same task by hand during the build and quote that.

---

## Data and feeds

One seeded Python generator (`make seed SCENARIO=storm_meridian SEED=42`) produces the whole world, so every run of the demo is identical and every teammate works on the same data from hour 2. Shape the files after real industry standards; naming them in the pitch signals that the platform can plug into a real airline.

| Dataset | Volume | Key fields | Real-world standard it mimics |
| --- | --- | --- | --- |
| Flight schedule | 80 flights, 3 airports + hub | flight no, origin, dest, STD/STA, aircraft tail, seats by cabin | IATA SSIM |
| Train timetable | 20 trains, 2 lines | train no, stops, times, seats, step-free flag | GTFS / GTFS-Realtime |
| Bookings | about 6,000 passengers | PNR, itinerary legs, fare class, loyalty tier, language, special-service codes (WCHR, UMNR, MEDA), contact channel | PNR / IATA SSR codes |
| Crew roster | 150 crew | role, base, pairing, duty start, hours flown in window, rest | Crew pairing exports |
| Aircraft | 40 tails | type, current location, maintenance status | Fleet status |
| Assets | 120 assets | signals, switches, jet bridges, baggage belts, ILS; location; telemetry channels | Maximo / SAP PM asset registry |
| Maintenance history | 2,000 past work orders | fault class, cause, repair minutes, parts used | CMMS history |
| Maintenance manuals | 15 to 20 synthetic pages | fault codes, diagnostics, procedures | OEM manuals (for RAG) |

Generate the manuals with Claude once, review them by hand, and commit them. Synthetic personal data only: never load real passenger data.

**Live feeds (with replay fallback):**

- **Weather:** Open-Meteo (free, no API key) for forecasts and aviationweather.gov for METAR/TAF. A "Live / Scenario" toggle lets you show real weather at a real airport, then switch to the scripted storm. Check each API's rate limits and terms before the event.
- **Flight and train status:** simulated, published on the event bus by a scenario player that reads a YAML script of timed events.
- **Asset health:** a telemetry simulator emits voltage, temperature, vibration and heartbeat readings at 1 Hz per asset, with injected faults.

**Event envelope:** every message on the bus uses one CloudEvents-style shape, which makes the audit log, replay and debugging trivial.

```json
{
  "id": "evt_01J9...",
  "type": "asset.fault.detected",
  "source": "sentinel",
  "time": "2026-12-05T17:05:00Z",
  "incident_id": "INC-0007",
  "correlation_id": "storm_meridian#42",
  "data": {
    "asset_id": "SIG-114",
    "signal": "heartbeat_lost",
    "severity": "critical",
    "confidence": 0.91
  }
}
```

### Core data model

```mermaid
erDiagram
    SERVICE ||--o{ SEGMENT_BOOKING : "carries"
    PASSENGER ||--o{ SEGMENT_BOOKING : "holds"
    PASSENGER ||--o{ SPECIAL_SERVICE : "needs"
    SERVICE }o--|| AIRCRAFT : "operated by"
    SERVICE }o--o{ CREW_MEMBER : "staffed by"
    ASSET ||--o{ TELEMETRY : "emits"
    ASSET ||--o{ WORK_ORDER : "repaired via"
    INCIDENT ||--o{ EVENT : "groups"
    INCIDENT ||--o{ RECOVERY_OPTION : "proposes"
    RECOVERY_OPTION ||--o{ PLAN_ACTION : "contains"
    RECOVERY_OPTION ||--o{ APPROVAL : "decided by"
    INCIDENT ||--o{ NOTIFICATION : "sends"
    APPROVAL ||--|| AUDIT_ENTRY : "recorded in"
```

---

## Control center and passenger UX

Judges score what they see, so the UI is a first-class workstream with its own owner from hour 0. Aim for an airline operations-center look: dark theme, dense but calm, one accent color for danger. Every screen below maps to at least one required capability.

| Screen | What's on it | What it proves |
| --- | --- | --- |
| 1. Network Ops map | MapLibre map with airports, stations, live flights and trains, weather radar overlay, asset pins; KPI ticker (pax at risk, $ exposure, crew alerts) | Detection, situational awareness |
| 2. Agent activity graph | React Flow graph of the seven agents lighting up as they run, with a streaming log of each agent's reasoning summary and tool calls | Multi-agent architecture is real, not a slide |
| 3. Impact view | Sankey from event to services to connections to passengers; crew duty Gantt with red breach markers; priority passenger list | Cascading impact, crew limits, priority pax |
| 4. Recovery options | Three option cards with KPI deltas, radar chart, confidence gauge with its breakdown, "Explain" drawer, "If you pick B instead..." counterfactuals, weight slider that re-solves live | Options, trade-offs, confidence, re-planning |
| 5. Approval workflow | Approve, modify (lock decisions), or reject with reason; tier badges per action; second-approver prompt; notification preview by language | Controller-in-the-loop |
| 6. Asset triage | Telemetry sparkline at failure, ranked causes with manual citations, work order card, P50/P90 repair bar linked to the plan | Fault triage, work order, repair window |
| 7. Passenger app | Mobile PWA reached by QR or SMS link: what happened, the personal plan, 1-tap accept or choose an alternative, language switch, voice button | Notifications, self-service rebooking |
| 8. Audit and evals | Hash-chained decision log; eval scores and calibration chart | Trust, rigor |

Two details that make it feel finished:

- **Plan diff view.** When the plan changes, show a git-style diff ("SK 214: delay 35 min → hold 50 min, because medical pax lock"). Re-planning that you can see is far more convincing than re-planning you're told about.
- **The QR moment.** Put a QR code on the pitch slide. Each judge who scans it is added as a passenger on an affected flight and receives a real notification in their chosen language, then rebooks in one tap. Build this on a web push or SMS provider you've tested on the venue network, and keep the screen-mirrored demo phone as a fallback.

---

## Enterprise trust layer

"Enterprise level" means a buyer could trust it with real operations. Each item below is small to build but answers a question a serious judge will ask. Budget about 15% of total effort here.

**Approval tiers.** The Policy Guardian assigns every action a tier; the UI enforces it.

| Tier | Example actions | Who approves |
| --- | --- | --- |
| 0: Auto | Informational notifications, re-sending an updated ETA | System, logged |
| 1: Controller | Delays, rebookings, bus bridge under $25k | One operations controller |
| 2: Dual | Cancellations, total plan cost over $25k, any action touching a priority passenger's protected connection | Controller plus duty manager |
| 3: Blocked | Anything that breaks a hard rule (crew duty limit, curfew) | Cannot be approved; must re-solve |

```mermaid
flowchart LR
    A["Recovery option"] --> B{"Policy Guardian:<br/>hard rules pass?"}
    B -- no --> X["Tier 3: blocked<br/>re-solve"]
    X --> A
    B -- yes --> C{"Action tier"}
    C -- "Tier 0" --> E["Execute and log"]
    C -- "Tier 1" --> D1["Controller approves"]
    C -- "Tier 2" --> D2["Controller + duty manager"]
    D1 -- approve --> E
    D2 -- "both approve" --> E
    D1 -- "override / lock" --> A
    D2 -- "override / lock" --> A
    E --> F["Notify travelers"]
    E --> G[("Hash-chained audit entry")]
```

**Controls checklist:**

- **Tamper-evident audit log.** Append-only table where each entry stores the hash of the previous one: who approved what, which option, the inputs it was based on, the confidence at the time, and any override reason. Show a "verify chain" button.
- **Grounded notifications.** Before sending, a checker extracts every flight number, time, gate and amount from each message and verifies it against the approved plan JSON. Anything unmatched blocks the batch. This is the anti-hallucination story.
- **Prompt-injection hygiene.** Technician notes, passenger replies and manual text are passed as clearly delimited data, never as instructions, and no agent can call a send or create tool without passing through the Orchestrator's approval state.
- **PII minimization.** Agents see passenger tokens and aggregates, not names or phone numbers; names are filled in by templates after the model call.
- **RBAC.** Four roles: Operations Controller, Duty Manager, Maintenance Lead, Passenger. JWT for the demo; say "OIDC/SSO in production".
- **Idempotency.** Work orders and notifications carry idempotency keys, so a re-plan never double-books a technician or double-texts a traveler.
- **Observability.** OpenTelemetry traces across every agent and tool call, viewed in Langfuse. In the demo, click any recommendation and open its full trace: inputs, tool calls, model, tokens, latency, cost.
- **Cost meter.** Show model spend per incident in the UI (it should be cents). Enterprise buyers care.

**Evals (run in CI and shown on screen):**

| Eval | Method | Target |
| --- | --- | --- |
| Plan feasibility | Re-validate every generated option against hard rules across 20 seeded scenarios | 100% |
| Notification grounding | Fact-extraction check plus an LLM judge on 200 sampled messages | 0 unsupported facts |
| Detection latency | Time from injected event to `DisruptionEvent` | Under 5 s |
| Confidence calibration | Predicted score vs held-out simulation success | Within 10 points per bucket |
| Re-plan latency | Time from new event to updated options | Under 10 s |
| Translation quality | Back-translation spot check by a native speaker on the team | Pass on all demo languages |

---

## Tech stack

Choose boring, well-documented tools that Claude Code already writes fluently; spend the novelty budget on the product, not the plumbing.

| Layer | Choice | Why |
| --- | --- | --- |
| Agent orchestration | LangGraph (Python) | Built-in checkpointing and `interrupt()` make the human approval step and re-planning native |
| LLM | Anthropic API: `claude-opus-5-5`, `claude-sonnet-5-5`, `claude-haiku-5-5` | Structured outputs, adaptive thinking, prompt caching on the large static context (rules, schedule summary) |
| Optimization | Google OR-Tools CP-SAT | Free, fast, industry-grade; feasibility guarantees |
| Simulation | NetworkX, NumPy | Cascade graph and Monte Carlo |
| API | FastAPI, Pydantic v2, WebSockets | Typed contracts shared with the frontend |
| Event bus | Redis Streams behind an `EventBus` interface | Real pub/sub with replay; say "swap for Kafka in production" |
| Database | Postgres with pgvector | Operational data, audit log and RAG in one service |
| Frontend | Next.js, TypeScript, Tailwind, shadcn/ui | Fast to build, looks professional |
| Visualization | MapLibre GL + deck.gl, React Flow, Recharts | Map, agent graph, charts |
| Contracts | OpenAPI → `openapi-typescript` | Backend and frontend never drift |
| Observability | OpenTelemetry + Langfuse | Agent traces you can open during the demo |
| Notifications | Web Push for the QR demo; Twilio or a messaging bot for SMS | Real messages on real phones |
| Voice (bonus) | ElevenLabs Conversational AI agent with a rebooking tool | Multilingual kiosk agent in hours, not days |
| Vision (bonus) | YOLO person detection on a sample terminal video → density heatmap | Counts come from a detector, not a model guess; Claude narrates the reroute |
| Packaging | Docker Compose; deploy API on a PaaS, frontend on Vercel | One command locally, a public URL for judges |

Use prompt caching for each agent's static system prompt and tool definitions, and check `usage.cache_read_input_tokens` to confirm it's working. Set `output_config.effort` explicitly per agent: low for Sentinel and Comms, high for the Planner.

---

## Scope

The rule: the four minimum-scope items must work end to end by hour 24, before anything else gets polish. A complete, reliable core beats a broad, flaky demo every time.

| Priority | Item | Covers |
| --- | --- | --- |
| Must | Simulated weather and asset-health feeds, Sentinel detection | Minimum scope 1 |
| Must | Cascade simulator and impact view (services, passengers, crew) | Minimum scope 2 |
| Must | Solver-backed options (3), trade-offs, confidence breakdown | Minimum scope 3 |
| Must | Approval screen, then notifications to affected travelers | Minimum scope 4 |
| Must | Seeded scenario player, golden-path replay, LLM response cache | Demo reliability |
| Should | Work order with P50/P90 repair window, linked to the plan | Bonus: automated work orders |
| Should | Dynamic re-plan on new information, with plan diff | Expected capability |
| Should | Override with locked decisions, approval tiers, audit chain | Controller-in-the-loop depth |
| Should | Passenger PWA with self-service rebooking and QR join | Expected capability, judge engagement |
| Should | Manual-baseline scoreboard | Business impact |
| Could | Multilingual voice kiosk (ElevenLabs) | Bonus: voice agent |
| Could | Crowd density from video, reroute to a quieter desk | Bonus: vision agent |
| Could | Ops Copilot chat and MCP server | Differentiator |
| Could | Eval dashboard and calibration chart | Rigor |
| Won't | Real airline, PSS or CMMS integrations; real passenger data; mobile native apps | Out of scope; name them as roadmap |

**Judging criteria coverage** (adjust to the event's published rubric once you see it):

- **Innovation:** solver plus LLM hybrid, Monte Carlo confidence, closed repair-to-replan loop, multimodal recovery.
- **Technical depth:** seven agents with typed contracts, LangGraph interrupts, CP-SAT, RAG with citations, OpenTelemetry traces.
- **Impact:** quantified scoreboard against the manual baseline; priority passengers protected.
- **Completeness:** all minimum-scope items and all three bonus items, each shown live.
- **Presentation:** a human story, a live phone moment, a 5-minute script rehearsed 10 times.

---

## Build schedule

The plan assumes a 48-hour event; for 24 hours, halve every bar and drop all Could items. Integration checkpoints fall every 6 hours (H6, H12, H18 and so on), and `main` must run the golden path at each one.

In the chart, **Day 1 00:00 = hour 0 (H0)**, **Day 2 00:00 = H24** and **Day 3 00:00 = H48**. Bonuses start only after the H24 gate.

```mermaid
gantt
    title Minimum scope works end to end by hour 24
    dateFormat YYYY-MM-DD HH
    axisFormat Day %e %H:00
    tickInterval 6hour

    section All
    Repo, contracts, CLAUDE.md          :setup, 2026-01-01 00, 2h

    section A · Agents
    Orchestrator, Sentinel, Impact      :a2, 2026-01-01 02, 10h
    Planner, Guardian, approval         :a3, after a2, 12h
    Triage, re-planning, copilot        :a4, after a3, 12h

    section B · Decision engine
    Cascade simulator and tests         :b1, 2026-01-01 02, 8h
    CP-SAT optimizer, 3 options         :b2, after b1, 10h
    Confidence engine, baseline         :b3, after b2, 10h
    Repair estimator, calibration       :b4, after b3, 8h

    section C · Frontend
    Ops map, mocked screens             :c1, 2026-01-01 02, 10h
    Impact, options, approval UI        :c2, after c1, 12h
    Passenger PWA, diff, polish         :c3, after c2, 16h

    section D · Data and integrations
    Seed data, scenario player          :d1, 2026-01-01 02, 6h
    Feeds, notifications, deploy        :d2, after d1, 12h
    RAG manuals, work orders            :d3, after d2, 10h
    Voice and vision bonuses            :d4, after d3, 8h

    section Finish
    Evals, 20-run reliability           :e1, 2026-01-02 12, 8h
    Rehearse, video, submit             :e2, after e1, 4h

    section Gates
    H2 Contracts frozen                 :milestone, g1, 2026-01-01 02, 0h
    H24 Minimum scope end to end        :crit, milestone, g2, 2026-01-02 00, 0h
    H36 Should items done               :milestone, g3, 2026-01-02 12, 0h
    H44 Feature freeze                  :milestone, g4, 2026-01-02 20, 0h
    H48 Submission                      :milestone, g5, 2026-01-03 00, 0h
```

**Gate criteria:**

1. **H2, contracts frozen:** schemas, OpenAPI spec, `CLAUDE.md` and `DOMAIN.md` merged; seed generator producing the scenario world.
2. **H24, minimum scope end to end:** detect, impact, three options, approve, notify, all live on `main`. Triage may still be mocked.
3. **H36, Should items done:** work order linked to the plan, re-plan with diff, override with locks, approval tiers, audit chain, passenger PWA with QR, baseline scoreboard.
4. **H44, feature freeze:** golden path passes 20 consecutive runs; backup video recorded.
5. **H48, submission:** repo with README and architecture, video, deck, public demo URL.

---

## Team roles and the Claude Code playbook

Since every team has Claude Code, the edge is in how you use it: clear contracts, parallel sessions that don't collide, and domain rules written down so Claude doesn't invent them. The roles below assume four people; with five, split the pitch and QA role out of the Integrations owner.

| Role | Owns | Hour-24 deliverable |
| --- | --- | --- |
| A: Agents lead | LangGraph orchestrator, all agent prompts and schemas, approval interrupts, Ops Copilot | Event in → options out → approval pause → resume, end to end |
| B: Decision engine | Cascade simulator, CP-SAT optimizer, Monte Carlo confidence, manual baseline, repair estimator | `simulate_cascade` and `solve_recovery` with tests, under 3 s |
| C: Frontend lead | Ops map, agent graph, impact, options, approval, passenger PWA | All screens wired to live WebSocket data |
| D: Data and integrations | Seed generator, scenario player, feeds, RAG manuals, work orders, notifications, voice and vision bonuses, deployment | Seeded world, scenario replay, real notification on a phone |
| Everyone | Pitch, demo rehearsal, evals | Two full rehearsals before the final |

**Hour 0 to 2: set up before anyone writes features.**

1. Create the monorepo and agree the layout (below).
2. Write `CLAUDE.md` at the root: architecture summary, folder ownership, coding conventions, the "tools compute, models explain" rule, how to run tests, and a hard rule that schemas in `packages/contracts` change only by agreement.
3. Write `docs/DOMAIN.md`: minimum connection times, simplified crew duty table, compensation and duty-of-care rules, priority codes, approval tiers. Point `CLAUDE.md` at it so Claude uses your numbers instead of guessing.
4. Define every Pydantic schema and the OpenAPI spec first; generate TypeScript types. Frontend builds against mocked responses from minute one.
5. Add Claude Code hooks that run `ruff`, `pytest -x` on the touched package, and `tsc --noEmit` after edits, so broken code never reaches `main`.

**Suggested repo layout:**

```text
disruption-orchestrator/
├── CLAUDE.md
├── docker-compose.yml
├── Makefile                  # make seed, make demo, make eval
├── apps/
│   ├── api/                  # FastAPI, WebSockets, auth, audit
│   └── web/                  # Next.js control center + passenger PWA
├── agents/                   # LangGraph graph, one module per agent, prompts
├── services/
│   ├── simulator/            # cascade simulator, Monte Carlo
│   ├── optimizer/            # CP-SAT network + passenger stages
│   └── repair/               # repair-window estimator
├── packages/
│   └── contracts/            # Pydantic schemas -> OpenAPI -> TS types
├── data/
│   ├── seed/                 # generator + generated world
│   └── manuals/              # synthetic maintenance manuals for RAG
├── scenarios/                # storm_meridian.yaml and others
├── evals/                    # feasibility, grounding, calibration, latency
└── docs/
    ├── DOMAIN.md
    └── ARCHITECTURE.md
```

**During the build:**

- **One git worktree per person and per parallel task**, each with its own Claude Code session, so sessions never edit the same files. Merge small and often.
- **Plan mode before every module.** Have Claude propose the design, correct it against `DOMAIN.md`, then let it build.
- **Tests as the spec for the decision engine.** Write the crew-legality and connection-time test cases first; let Claude implement until they pass.
- **Review before merge.** Run `/code-review` on each branch and fix findings before merging.
- **Project slash commands** for repeated work, for example `/new-agent <name>` that scaffolds an agent with schema, prompt, tool wiring and a test, and `/scenario <name>` that adds a scripted scenario.
- **Integration checkpoints every 6 hours:** `main` must run the golden path end to end at each checkpoint, even if parts are mocked. Never let a module stay unintegrated for more than one checkpoint.
- **A demo-mode flag from day one.** Record every LLM response on the golden path and replay it when the flag is on, so the demo works even if the venue network fails.

---

## Risks and demo-day insurance

More hackathons are lost to a demo that freezes than to a weak idea. Treat demo reliability as a feature with an owner (D) and a test: the golden path must pass 20 consecutive runs before the final.

| Risk | Likelihood | Mitigation |
| --- | --- | --- |
| Venue Wi-Fi fails or API rate-limits | High | Demo-mode replay of recorded LLM responses; local Docker stack on the presenting laptop; phone hotspot |
| Solver is slow on the full scenario | Medium | 2-second time limit with best-found solution; pre-warm on load; cap passenger groups, not passengers |
| Model output breaks a schema | Medium | Structured outputs plus Pydantic validation; one automatic retry; fall back to the cached response |
| Scope creep on bonus items | High | Bonuses start only after the hour-24 gate passes; each bonus is time-boxed to 4 hours and cut if late |
| Integration hell at the end | High | Contracts first, checkpoints every 6 hours, `main` always runs |
| Notifications don't arrive on judges' phones | Medium | Test on the venue network early; web push and SMS paths; mirrored demo phone as backup |
| A judge asks "isn't this just ChatGPT?" | Certain | Show the trace: solver call, Monte Carlo results, guardrail check, all before any model writes a word |
| Live demo crashes anyway | Low | A 3-minute recorded video of the golden path, ready in a browser tab |

Freeze features 4 hours before submission. After the freeze, only fixes, rehearsal and the video.

---

## The pitch

Five minutes, one presenter driving the demo and one narrating. Rehearse it at least 10 times with a timer; cut words, not demo steps.

| Time | Beat | Say or show |
| --- | --- | --- |
| 0:00–0:30 | Hook | Sam's story: a wheelchair user, a storm, a missed train, a hospital appointment. "Today Sam would queue at a help desk for an hour. Watch what happens instead." Show the QR code and invite judges to scan |
| 0:30–0:50 | Problem | Data scattered across airline, airport, rail and maintenance; recovery coordinated by phone; travelers told nothing consistent |
| 0:50–3:30 | Live demo | The golden path: detect, impact, triage, options, override, approve, notify, re-plan. Judges' phones buzz at about 2:40 |
| 3:30–4:10 | How it works | One architecture slide; the line "LLMs reason, solvers decide, humans approve"; open one trace to prove it |
| 4:10–4:40 | Impact | Scoreboard against the manual baseline; eval results; cost per incident in cents |
| 4:40–5:00 | Close | Roadmap (real integrations via SSIM, GTFS-RT, CMMS adapters) and back to Sam, who is already on the step-free bus |

**Judge Q&A prep** (assign each question an owner and rehearse the answers):

- *How do you stop hallucinations?* The solver produces plans; models explain them; the grounding checker blocks any unverified fact; show the eval.
- *Why should I trust the confidence score?* It's Monte Carlo robustness, gated by hard rules, and calibrated on held-out scenarios; show the breakdown and the calibration chart.
- *What happens if the model is wrong?* Nothing executes without the tier-appropriate human approval, and every decision is in the audit chain.
- *How would this scale to a real airline?* Event-driven design, Kafka-compatible bus, standard data formats, stateless agents; the optimizer decomposes by hub.
- *What does it cost to run?* Show the per-incident cost meter; segment-level personalization keeps it in cents.
- *What about privacy?* Agents see tokens, not names; personal details are filled in after the model call.
- *Which part did AI write?* Be honest: Claude Code wrote much of the code; the team designed the architecture, the domain rules, the scenario and the evals.
