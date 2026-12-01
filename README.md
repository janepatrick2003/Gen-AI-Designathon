<div align="center">

<img src="docs/assets/banner.svg" alt="BackOnTrack — Disruption happens. We keep you moving." width="100%" />

<br />

**Multi-agent disruption recovery for airline and rail operations.**<br />
BackOnTrack spots weather and equipment problems, works out which flights, trains, travelers and crew are affected, ranks recovery plans, and, once a controller approves, messages travelers and calls them to rebook.

<br />

![Python](https://img.shields.io/badge/Python-3.12-3776AB?logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-WebSockets-009688?logo=fastapi&logoColor=white)
![LangGraph](https://img.shields.io/badge/LangGraph-multi--agent-1C3C3C?logo=langchain&logoColor=white)
![Azure OpenAI](https://img.shields.io/badge/Azure%20OpenAI-LLM%20%2B%20vision-0078D4?logo=microsoftazure&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-8-646CFF?logo=vite&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind%20CSS-4-06B6D4?logo=tailwindcss&logoColor=white)
![Twilio](https://img.shields.io/badge/Twilio-SMS%20%26%20Voice-F22F46?logo=twilio&logoColor=white)
![SQLite](https://img.shields.io/badge/SQLite-persistence-003B57?logo=sqlite&logoColor=white)

[Overview](#overview) •
[Demo](#demo-video) •
[Screenshots](#screenshots) •
[Architecture](#architecture) •
[Getting started](#getting-started) •
[Configuration](#configuration) •
[API](#api-reference) •
[Security](#security-and-privacy) •
[Troubleshooting](#troubleshooting)

</div>

---

## Table of contents

- [Overview](#overview)
- [Demo video](#demo-video)
- [Key capabilities](#key-capabilities)
- [Screenshots](#screenshots)
- [Architecture](#architecture)
  - [System architecture](#system-architecture)
  - [Agent pipelines](#agent-pipelines)
  - [End-to-end recovery flow](#end-to-end-recovery-flow)
  - [Event lifecycle](#event-lifecycle)
  - [Data model](#data-model)
- [Technology stack](#technology-stack)
- [Repository structure](#repository-structure)
- [Getting started](#getting-started)
- [Configuration](#configuration)
- [API reference](#api-reference)
- [Security and privacy](#security-and-privacy)
- [Troubleshooting](#troubleshooting)
- [Acknowledgements](#acknowledgements)

---

## Overview

When a storm hits an airport or power fails on a rail line, one problem quickly spreads. Flights get grounded, trains run late, travelers miss connections, and crews run up against their legal duty limits. Controllers often handle all of this in separate tools and by hand.

**BackOnTrack** brings it into one console run by AI agents:

1. **Detect.** Live weather and equipment readings are checked against safety limits. A breach becomes a scored incident.
2. **Assess.** An agent lists every affected flight, train, traveler connection and crew member close to their duty limit.
3. **Recover.** An agent drafts three recovery plans and compares them on cost, delay, connections kept, crew legality and knock-on risk, with a confidence score for each.
4. **Approve and notify.** A controller works through a pre-dispatch checklist and approves a plan. Each traveler then gets **exactly one** SMS, email or push alert, and can receive a phone call that reads out rebooking options and takes their choice by voice or keypad.

Each agent's progress streams live to the browser over a WebSocket, so controllers can see what it's doing as it works.

## Demo video

A 6½-minute narrated walkthrough of the whole workflow, from detecting a disruption to rebooking travelers by voice, recorded from the running app.

<a href="demo/BackOnTrack_Demo.mp4"><img src="demo/poster.jpg" alt="Watch the BackOnTrack product walkthrough" width="100%" /></a>

**[▶ Watch the demo](demo/BackOnTrack_Demo.mp4)** · [Chapters and recording notes](demo/README.md)

## Key capabilities

| Capability | What it does |
|---|---|
| 🛰️ **Telemetry simulator and disruption feed** | Sliders for wind, wind shear, runway visibility, icing, overhead-line voltage, hydraulic pressure and bearing temperature, with one-click scenarios. Readings over a limit raise scored incidents. |
| 🧭 **Impact assessment** | Affected flights and trains, delay estimates, traveler manifests with connection risk, and crew close to their duty limits. |
| 🧠 **Ranked recovery plans** | Three AI-drafted plans (e.g. aircraft swap, rerouting, other carriers plus reserve crew) with confidence scores and side-by-side trade-offs. |
| ✅ **Controller approval** | A three-item checklist, the controller's name and an audit note. Approval is recorded in the database. |
| 📲 **Once-only traveler alerts** | SMS (Twilio), email (SMTP) or push (webhook), with a guaranteed **single** delivery to each real contact and duplicates blocked. |
| 📞 **Rebooking calls** | Twilio calls that read out the rebooking options and accept the traveler's choice by voice or keypad. Without telephony set up, the call runs in the browser. |
| 🗣️ **Multilingual voice rebooking** | A kiosk or phone desk that takes requests in 7 languages, works out what the traveler wants and rebooks them. |
| 📷 **Camera crowd monitoring** | Webcam frames or uploaded images are analysed by a vision model for queue density and wait time, and an agent issues a directive to send travelers to another area. |
| 🛠️ **Automated work orders** | Maintenance work orders created automatically from limit breaches, with repair-time estimates, parts lists, crew assignment and status tracking. |

## Screenshots

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/screenshots/01-landing.png" alt="Landing page" />
      <p align="center"><b>Landing page</b><br /><sub>The product, the four-step workflow and air and rail coverage.</sub></p>
    </td>
    <td width="50%" valign="top">
      <img src="docs/screenshots/02-feed-simulator.png" alt="Telemetry simulator and disruption feed" />
      <p align="center"><b>1 · Telemetry simulator and feed</b><br /><sub>Live readings against safety limits, plus scenario presets.</sub></p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/screenshots/09-agent-pipeline-live.png" alt="Agent pipeline streaming live" />
      <p align="center"><b>Live agent console</b><br /><sub>Detection, impact and recovery agents streaming their progress.</sub></p>
    </td>
    <td width="50%" valign="top">
      <img src="docs/screenshots/03-impact-analysis.png" alt="Operational impact breakdown" />
      <p align="center"><b>2 · Impact assessment</b><br /><sub>Affected services, travelers, connections and crew duty risk.</sub></p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/screenshots/04-recovery-options.png" alt="Recovery options and trade-offs" />
      <p align="center"><b>3 · Recovery plans</b><br /><sub>AI-drafted plans with confidence scores and side-by-side trade-offs.</sub></p>
    </td>
    <td width="50%" valign="top">
      <img src="docs/screenshots/05-approval-alerts.png" alt="Controller approval and alerts" />
      <p align="center"><b>4 · Approval and alerts</b><br /><sub>Pre-dispatch checklist, controller sign-off and once-only alerts.</sub></p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/screenshots/06-voice-rebooking.png" alt="Multilingual voice rebooking" />
      <p align="center"><b>5 · Voice rebooking</b><br /><sub>Kiosk and phone rebooking in 7 languages.</sub></p>
    </td>
    <td width="50%" valign="top">
      <img src="docs/screenshots/07-vision-queue.png" alt="Vision crowd density analysis" />
      <p align="center"><b>6 · Vision queue desk</b><br /><sub>Crowd density and wait time read from a camera frame by the vision model.</sub></p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/screenshots/08-work-orders.png" alt="Automated work orders" />
      <p align="center"><b>7 · Automated work orders</b><br /><sub>Repair-time estimates, parts lists and field status tracking.</sub></p>
    </td>
    <td width="50%" valign="top"></td>
  </tr>
</table>

---

## Architecture

### System architecture

The React console runs in the browser. During development, the Vite server proxies `/api` and `/ws` to the FastAPI backend, so the browser only ever talks to one address. The backend runs the LangGraph agent pipelines, saves everything to SQLite, and calls external services only when they're configured.

```mermaid
flowchart LR
    subgraph Client["Browser"]
        UI["React 19 operations console"]
        CAM["Webcam / image upload"]
        MIC["Speech recognition and TTS"]
    end

    subgraph Edge["Vite dev server"]
        PROXY["Static assets<br/>/api and /ws proxy"]
    end

    subgraph Backend["FastAPI backend"]
        REST["REST API<br/>/api/*"]
        WS["WebSocket hub<br/>/ws/agents"]
        TWIML["TwiML callbacks<br/>/api/voice/twiml/*"]
        ORCH["LangGraph orchestrator<br/>6 agent pipelines"]
        NOTIFY["Notifier<br/>once-only dispatch"]
        CFG["config.py<br/>env-only settings"]
        DB[("SQLite<br/>backend/data")]
    end

    subgraph External["External services, used only when configured"]
        AOAI["Azure OpenAI / AI Foundry<br/>chat and vision"]
        TWILIO["Twilio<br/>SMS and voice"]
        SMTP["SMTP email"]
        PUSH["Push webhook"]
        LS["LangSmith tracing"]
    end

    UI <--> PROXY
    CAM --> UI
    MIC <--> UI
    PROXY <-->|HTTP| REST
    PROXY <-->|WebSocket| WS
    WS --> ORCH
    REST --> NOTIFY
    ORCH --> NOTIFY
    ORCH --> DB
    REST --> DB
    NOTIFY --> DB
    ORCH -->|prompts and frames| AOAI
    ORCH -.->|traces| LS
    NOTIFY --> TWILIO
    NOTIFY --> SMTP
    NOTIFY --> PUSH
    TWILIO -->|status and speech callbacks| TWIML
    TWIML --> ORCH
    CFG -.-> ORCH
    CFG -.-> NOTIFY
```

**Design principles**

- **Every action streams live.** Agent runs are started from the WebSocket hub, and each agent reports `agent:started`, progress tokens and `agent:completed`, so the console updates as the work happens.
- **It keeps working when a service fails.** Every AI call has a built-in fallback. If the model is unreachable or not configured, the workflow still finishes with generated results.
- **A human approves every real message.** Nothing reaches a real traveler until a controller approves the plan, and each real contact is messaged **at most once**.
- **Settings live only in the environment.** Keys, endpoints, hosts, ports, deployment names and contact details come from environment variables through [`backend/config.py`](backend/config.py). The code contains no fallback values for them.

### Agent pipelines

Six LangGraph `StateGraph` pipelines share one streaming helper that sends each agent's progress over the WebSocket.

```mermaid
flowchart TB
    subgraph P1["Disruption recovery"]
        direction LR
        A1["Telemetry detector"] --> A2["Impact assessor"] --> A3["Recovery planner"] --> A4["Work-order dispatcher"]
    end
    subgraph P2["Approval and dispatch"]
        direction LR
        B1["Approval validator"] --> B2["Traveler notifier"]
    end
    subgraph P3["Voice rebooking"]
        direction LR
        C1["Voice intent parser"] --> C2["Multilingual rebooking"]
    end
    subgraph P4["Vision crowd routing"]
        direction LR
        D1["Vision crowd density"] --> D2["Passenger reroute"]
    end
    subgraph P5["Work orders"]
        direction LR
        E1["Work-order agent"]
    end
    subgraph P6["Rebooking call"]
        direction LR
        F1["Call speech parser"] --> F2["Call rebooking"]
    end
    P1 ~~~ P2 ~~~ P3
    P4 ~~~ P5 ~~~ P6
```

| Pipeline | Agents | Output |
|---|---|---|
| Disruption recovery | `telemetry_detector_agent` → `impact_assessor_agent` → `recovery_planner_agent` → `work_order_agent` | Scored incident, affected services, travelers and crew, 3 ranked plans, maintenance work orders |
| Approval and dispatch | `approval_validator_agent` → `traveler_notifier_agent` | Approval record and personalised, once-only traveler alerts |
| Voice rebooking | `voice_intent_parser_agent` → `multilingual_rebooking_agent` | What the traveler wants, the new booking and a reply in their language |
| Vision crowd routing | `vision_crowd_agent` → `passenger_reroute_agent` | Headcount, density, wait time and a directive to use another area |
| Work orders | `work_order_agent` | Work order with repair-time estimate, parts list and assigned crew |
| Rebooking call | `call_speech_parser_agent` → `call_rebooking_agent` | The rebooking option the traveler chose and a spoken confirmation |

### End-to-end recovery flow

```mermaid
sequenceDiagram
    autonumber
    actor C as Duty controller
    participant UI as React console
    participant API as FastAPI (REST + /ws/agents)
    participant G as LangGraph agents
    participant LLM as Azure OpenAI
    participant DB as SQLite
    participant T as Twilio
    actor P as Traveler

    C->>UI: Adjust telemetry or pick a scenario
    UI->>API: WS run_disruption_graph
    API->>G: Start disruption pipeline
    loop Each agent
        G->>LLM: Prompt with disruption context
        LLM-->>G: Streamed tokens
        G-->>UI: agent:started / agent:token / agent:completed
    end
    G->>DB: Save incident, impact, plans, work orders
    G-->>UI: graph:disruption_ready
    C->>UI: Choose plan, complete checklist, approve
    UI->>API: WS run_dispatch_graph (REST POST /approve if the socket is down)
    API->>G: Approval validator, then traveler notifier
    G->>LLM: Personalise each traveler message
    G->>DB: Record approval and notifications (once-only)
    G->>T: SMS to each verified real contact
    T-->>P: Alert delivered
    C->>UI: Start rebooking call
    UI->>API: WS initiate_recovery_call
    API->>T: Outbound call with TwiML URL
    T->>API: GET/POST /api/voice/twiml/outbound/{callId}
    API-->>T: Spoken options and Gather
    P->>T: Says or keys an option
    T->>API: POST /api/voice/twiml/gather/{callId}
    API->>G: Call speech parser, then call rebooking
    API-->>T: Spoken confirmation
    API-->>UI: voice_call:updated
```

### Event lifecycle

```mermaid
stateDiagram-v2
    direction LR
    [*] --> Detected: Limit breached
    Detected --> UnderReview: Controller opens the incident
    UnderReview --> PlanSelected: Recovery plan chosen
    PlanSelected --> UnderReview: Plan changed
    PlanSelected --> ApprovedNotified: Checklist complete and approved
    ApprovedNotified --> [*]

    UnderReview: Under Review
    PlanSelected: Plan Selected
    ApprovedNotified: Approved & Notified
```

### Data model

All state is saved to a local SQLite database at `backend/data/meridian.db`, which is created and filled with demo data on first start. It's git-ignored because it can contain traveler contact details.

```mermaid
erDiagram
    FEED_EVENTS ||--o{ IMPACTED_SERVICES : affects
    FEED_EVENTS ||--o{ IMPACTED_PASSENGERS : affects
    FEED_EVENTS ||--o{ IMPACTED_CREW : affects
    FEED_EVENTS ||--o{ RECOVERY_OPTIONS : proposes
    FEED_EVENTS ||--o| APPROVALS : "approved by"
    FEED_EVENTS ||--o{ NOTIFICATIONS : triggers
    FEED_EVENTS ||--o{ WORK_ORDERS : creates
    FEED_EVENTS ||--o{ VISION_CROWD_SCANS : monitors
    FEED_EVENTS ||--o{ VOICE_REBOOK_SESSIONS : handles
    FEED_EVENTS ||--o{ VOICE_CALLS : places
    IMPACTED_PASSENGERS ||--o{ NOTIFICATIONS : receives

    FEED_EVENTS {
        text id PK
        text source
        text severity
        text title
        text location
        text lifecycle
        text selected_option_id
        text metrics_json
    }
    IMPACTED_SERVICES {
        text id PK
        text event_id FK
        text code
        text mode
        text route
        int projected_delay_min
        int passengers_count
    }
    IMPACTED_PASSENGERS {
        text id PK
        text event_id FK
        text pnr
        text preferred_channel
        text contact
        int is_real_user
        text connection_risk
    }
    IMPACTED_CREW {
        text id PK
        text event_id FK
        text role
        int duty_remaining_min
        text legality_status
    }
    RECOVERY_OPTIONS {
        text id PK
        text event_id FK
        text label
        text strategy_type
        int recommended
        text confidence_json
        text trade_offs_json
    }
    APPROVALS {
        text event_id PK
        text option_id
        text approved_by
        text approved_at
        text checklist_json
    }
    NOTIFICATIONS {
        text id PK
        text event_id FK
        text passenger_id FK
        text channel
        int sent_once
        text status
    }
    WORK_ORDERS {
        text id PK
        text event_id FK
        text subsystem
        text priority
        int repair_window_min
        text status
    }
    VISION_CROWD_SCANS {
        text id PK
        text event_id FK
        int density_pct
        text congestion_level
        text analyzer_source
    }
    VOICE_REBOOK_SESSIONS {
        text id PK
        text event_id FK
        text language
        text intent
        text rebooked_service
    }
    VOICE_CALLS {
        text id PK
        text event_id FK
        text provider_call_sid
        text call_status
        text selected_alternative
    }
```

`STATION_TELEMETRY` holds the latest readings for each hub and isn't linked to individual events.

---

## Technology stack

| Layer | Technology | Purpose |
|---|---|---|
| **Frontend** | React 19, TypeScript, Vite 8 | Single-page operations console |
| | Tailwind CSS 4, Lucide | Light bluish-white design system and icons |
| | Motion | 3D tilt cards, the animated weather visualiser and transitions |
| | Web Speech API, MediaDevices | Browser speech recognition and text-to-speech, webcam capture |
| **Backend** | Python 3.12, FastAPI, Uvicorn | REST API, WebSocket hub, Twilio TwiML callbacks |
| | LangGraph, LangChain (OpenAI) | Multi-agent `StateGraph` pipelines and streamed model calls |
| | Azure OpenAI / Azure AI Foundry | Chat and vision models (API key or Entra ID sign-in) |
| | SQLite | Local persistence |
| | httpx | Twilio REST and push webhook calls |
| **Integrations** | Twilio Programmable Messaging and Voice | SMS alerts and interactive rebooking calls |
| | SMTP | Email alerts |
| | LangSmith (optional) | Agent tracing |

## Repository structure

```text
.
├── backend/
│   ├── main.py                 # FastAPI app: REST endpoints, /ws/agents hub, TwiML callbacks
│   ├── config.py               # Environment configuration access (no hard-coded values)
│   ├── langgraph_agents.py     # The six LangGraph agent pipelines and streaming helper
│   ├── llm_client.py           # Azure OpenAI / AI Foundry client (API key or Entra ID)
│   ├── notifier.py             # Once-only SMS, email and push dispatch, outbound voice calls
│   ├── simulation_engine.py    # Telemetry scoring, hub metadata, fallback plans and work orders
│   ├── database.py             # SQLite schema, demo seed data and data access
│   ├── utils/langsmith_tracing.py
│   └── requirements.txt
├── src/
│   ├── App.tsx                 # Console shell, WebSocket client, workflow state
│   ├── components/             # One view per workflow step, plus shared UI
│   ├── types/operations.ts     # Shared domain types
│   └── index.css               # Design tokens and component styles
├── demo/
│   ├── BackOnTrack_Demo.mp4    # Narrated product walkthrough (6:30)
│   ├── BackOnTrack_Demo.srt    # Subtitles for the walkthrough
│   ├── README.md               # Chapters, recording notes and how to re-record
│   └── scripts/                # Playwright + ffmpeg scripts that record and build the video
├── docs/
│   ├── assets/banner.svg
│   └── screenshots/            # Images used in this README
├── index.html
├── vite.config.ts              # Dev server and proxy, configured from .env
└── package.json
```

---

## Getting started

### Prerequisites

| Requirement | Version |
|---|---|
| Python | 3.12+ |
| Node.js | 20+ (tested with 24) |
| npm | 10+ |
| Azure OpenAI or Azure AI Foundry deployment | Optional. Without it, the agents use built-in fallback results. |
| Twilio account | Optional. Needed only for real SMS and phone calls. |

### 1. Clone and install

```bash
git clone https://github.com/janepatrick2003/Gen-AI-Designathon.git
cd Gen-AI-Designathon

# Backend
cd backend
python -m venv .venv
# Windows
.venv\Scripts\activate
# macOS / Linux
source .venv/bin/activate
pip install -r requirements.txt
cd ..

# Frontend
npm install --legacy-peer-deps
```

> `--legacy-peer-deps` works around an optional version conflict between the pinned `esbuild` and Vite 8. `package.json` doesn't need changing.

### 2. Create your environment files

The repository contains **no `.env` files, not even samples**. Create these two files yourself from the [configuration reference](#configuration). Both are git-ignored.

**`backend/.env`**, the minimum to run the app:

```dotenv
BACKEND_HOST=<interface to bind, e.g. 0.0.0.0>
BACKEND_PORT=<port for the API>
```

**`.env`** in the project root, for the frontend dev server:

```dotenv
BACKEND_URL=http://<backend-host>:<BACKEND_PORT>
FRONTEND_HOST=<interface to bind, e.g. 0.0.0.0>
FRONTEND_PORT=<port for the console>
```

Add the [AI](#ai-models), [messaging](#messaging-and-voice) and other optional settings when you want those features.

### 3. Run

Use two terminals:

```bash
# Terminal 1: backend (reads backend/.env)
cd backend
python main.py
```

```bash
# Terminal 2: frontend (reads the root .env)
npm run dev
```

Open `http://localhost:<FRONTEND_PORT>` and choose **Enter Console**. The database is created and filled with demo data the first time the backend starts.

### 4. Verify

```bash
curl http://localhost:<FRONTEND_PORT>/api/health
# {"status":"ok","service":"BackOnTrack Operations Engine"}
```

A response from the **frontend** port shows the proxy is reaching the backend.

### Production build

```bash
npm run build      # outputs the static console to dist/
npm run lint       # TypeScript type check
```

Serve `dist/` behind a reverse proxy that forwards `/api` and `/ws` (with WebSocket upgrade) to the backend. If the console is served from a different origin than the API, list that origin in `CORS_ALLOWED_ORIGINS`.

---

## Configuration

All settings come from environment variables. **The code contains no fallback values for keys, endpoints, hosts, ports, IDs, deployment names or contact details.** A missing required value causes a clear error naming the variable to set. Only plain tuning numbers, such as timeouts, have defaults.

### Backend (`backend/.env`)

#### Server

| Variable | Required | Description |
|---|:---:|---|
| `BACKEND_HOST` | ✅ | Interface the API server binds to |
| `BACKEND_PORT` | ✅ | Port the API server listens on |
| `CORS_ALLOWED_ORIGINS` | | Comma-separated origins allowed to call the API directly. Not needed when the Vite proxy is used. |

#### AI models

| Variable | Required | Description |
|---|:---:|---|
| `AZURE_FOUNDRY_PROJECT_ENDPOINT` | For AI | Azure AI Foundry project URL (`…/api/projects/<name>`) or Azure OpenAI v1 URL (`…/openai/v1`) |
| `AZURE_FOUNDRY_MODEL_DEPLOYMENT` | For AI | Model deployment name. It must accept images for the vision desk. |
| `AZURE_OPENAI_API_KEY` | | API key for a `/openai/v1` endpoint. When set, it's used instead of Entra ID sign-in. |
| `AZURE_OPENAI_TOKEN_SCOPE` | For Entra ID on v1 | Token scope for Entra ID sign-in against a `/openai/v1` endpoint |
| `AZURE_TENANT_ID` / `AZURE_CLIENT_ID` / `AZURE_CLIENT_SECRET` | | Service principal for Entra ID sign-in. Without these, managed identity or `az login` is used. |
| `AZURE_CLI_PROCESS_TIMEOUT_SECONDS` | | Timeout for the Azure CLI sign-in fallback (default 30) |

#### Messaging and voice

| Variable | Required | Description |
|---|:---:|---|
| `TWILIO_API_BASE_URL` | For SMS/voice | Twilio REST API base URL, including the API version |
| `TWILIO_ACCOUNT_SID` | For SMS/voice | Twilio Account SID (`AC…`) |
| `TWILIO_AUTH_TOKEN` | For SMS/voice | Twilio auth token. Also used to check that callbacks really come from Twilio. |
| `TWILIO_FROM_NUMBER` | For SMS/voice | A Twilio number you own, in E.164 format (`+<country><number>`) |
| `TWILIO_SMS_TRIAL_TEMPLATE` | | Twilio **trial** accounts only accept predefined SMS templates (error 572006). Set this to a template name such as `sms_event_notifications` and SMS alerts send Twilio's template wording instead of the alert text. Leave unset on an upgraded account. |
| `TWILIO_WHATSAPP_FROM` | For WhatsApp | WhatsApp-enabled sender in E.164 format: the Twilio Sandbox number, or your own number once registered as a WhatsApp sender. Uses the same Twilio account credentials as SMS. |
| `TWILIO_WHATSAPP_CONTENT_SID` | | Pre-approved WhatsApp template (`HX…`) whose variable `{{1}}` receives the alert text. Needed to reach travelers outside WhatsApp's 24-hour window; without it, alerts go out as free-form session messages. |
| `TWILIO_WHATSAPP_TRIAL_CONTENT_SID` | | Twilio **trial** accounts only accept Twilio's built-in WhatsApp templates. Set this to one of their `HX…` IDs from the Console's *Try out WhatsApp* page and WhatsApp alerts send that template's fixed wording instead of the alert text. Takes precedence over `TWILIO_WHATSAPP_CONTENT_SID`; leave unset on an upgraded account. |
| `DEFAULT_PHONE_COUNTRY_CODE` | | Country code added to 10-digit numbers with no `+`. If unset, such numbers are rejected. |
| `VOICE_CALL_PROVIDER` | | How recovery calls run: `browser` (default) speaks the alternatives and listens on the controller's device, free and with no telephony account; `twilio` dials the traveler's real phone through Twilio. |
| `PUBLIC_BASE_URL` | For two-way calls | Public HTTPS address of the backend (e.g. an ngrok tunnel) so Twilio can reach the TwiML callbacks |
| `SMTP_HOST` / `SMTP_PORT` / `SMTP_USER` / `SMTP_PASSWORD` | For email | SMTP server details (uses STARTTLS) |
| `SMTP_FROM` | | Sender address. Defaults to `SMTP_USER`. |
| `PUSH_WEBHOOK_URL` | For push | Address that receives push notifications as JSON |
| `DEMO_TRAVELER_PHONE` | | Makes the first SMS demo traveler a **real** contact who receives live SMS and calls. Leave unset to keep every demo traveler simulated. |
| `DEMO_TRAVELER_EMAIL` | | Makes the first email demo traveler a **real** contact who receives live email alerts. |
| `DEMO_TRAVELER_WHATSAPP` | | Makes the WhatsApp demo traveler (Hannah Lindqvist) a **real** contact who receives live WhatsApp alerts. With the Sandbox, this number must first join it. |

#### Observability

| Variable | Required | Description |
|---|:---:|---|
| `LANGCHAIN_API_KEY` or `LANGSMITH_API_KEY` | | Turns on LangSmith tracing |
| `LANGSMITH_PROJECT` | | LangSmith project name |

### Frontend (root `.env`)

| Variable | Required | Description |
|---|:---:|---|
| `BACKEND_URL` | ✅ (dev) | Backend address that the dev server forwards `/api` and `/ws` to |
| `FRONTEND_HOST` | | Interface the dev server binds to |
| `FRONTEND_PORT` | | Port the dev server listens on. When set, startup fails if the port is busy instead of silently picking another. |
| `DISABLE_HMR` | | `true` turns off hot reload and file watching |

---

## API reference

### REST

| Method | Path | Description |
|---|---|---|
| `GET` | `/api/health` | Health check |
| `GET` | `/api/events` | All incidents with impact, plans, approvals, notifications and agent outputs |
| `GET` | `/api/telemetry/station` | Latest readings for each hub |
| `PATCH` | `/api/events/{eventId}/lifecycle` | Move an incident to a new lifecycle state or select a plan |
| `POST` | `/api/events/{eventId}/passengers` | Add a verified real traveler contact to an incident |
| `POST` | `/api/events/{eventId}/approve` | Approve a plan and send once-only traveler alerts. The console uses the `run_dispatch_graph` WebSocket action and falls back to this when the socket is down. |
| `POST` | `/api/notifications/{notificationId}/resend` | Retry a failed alert (still never sends twice) |
| `PATCH` | `/api/work-orders/{workOrderId}` | Update a work order's status |
| `GET` `POST` | `/api/voice/twiml/outbound/{callId}` | Twilio callback: speaks the rebooking options |
| `POST` | `/api/voice/twiml/gather/{callId}` | Twilio callback: receives the traveler's spoken or keyed choice |
| `POST` | `/api/voice/twiml/status/{callId}` | Twilio callback: call status updates |

### WebSocket (`/ws/agents`)

Send JSON with an `action` field. The server broadcasts progress and results to every connected console.

| Action (client → server) | Starts |
|---|---|
| `run_disruption_graph` | Disruption recovery pipeline |
| `run_dispatch_graph` | Approval and dispatch pipeline |
| `run_voice_rebook_graph` | Multilingual voice rebooking |
| `run_vision_crowd_graph` | Vision crowd analysis (`imageDataUrl`: JPEG, PNG or WebP under 3 MB) |
| `run_work_order_graph` | Automated work order |
| `initiate_recovery_call` | Outbound rebooking call |
| `complete_recovery_call_speech` | Submit the traveler's in-browser call response |

| Event type (server → client) | Meaning |
|---|---|
| `ws:connected` | Connection established |
| `agent:started` · `agent:token` · `agent:completed` | Live agent progress |
| `graph:disruption_ready` · `graph:nominal` · `graph:error` | Pipeline result |
| `event:updated` · `passenger:added` | Incident changes |
| `dispatch:completed` · `notification:dispatched` | Alert delivery |
| `voice:rebook_completed` · `voice_call:started` · `voice_call:updated` | Voice desk and call progress |
| `vision:scan_completed` | Crowd scan result |
| `work_order:created` · `work_order:updated` | Work order changes |

---

## Security and privacy

- **No secrets or endpoints in code.** Deployment settings are read only from the environment through [`backend/config.py`](backend/config.py) and the Vite config.
- **No env files in git.** `.gitignore` excludes `.env`, `.env.*`, `*.env` and their copies in subfolders, including sample and template files. The setup values are documented in this README instead.
- **No databases in git.** SQLite files (`*.db`, `*.db-wal`, `*.db-shm`) and `backend/data/` are ignored because they can hold traveler contact details.
- **A human approves real messages.** Real contacts are only messaged after a controller approves the plan, and the `sent_once` flag guarantees **at most one** alert per real contact. Retries never send twice.
- **Demo travelers are simulated by default.** No real phone number is included. One is used only when you set `DEMO_TRAVELER_PHONE` or `DEMO_TRAVELER_EMAIL`.
- **Twilio callbacks are checked.** When `TWILIO_AUTH_TOKEN` and `PUBLIC_BASE_URL` are set, incoming callbacks must carry a valid Twilio `X-Twilio-Signature`; unsigned requests are rejected.
- **Camera frames are limited.** Only JPEG, PNG or WebP images under 3 MB are accepted.

## Troubleshooting

| Symptom | Likely cause and fix |
|---|---|
| `BACKEND_URL is not set` when running `npm run dev` | Create the root `.env` with `BACKEND_URL`. See [Getting started](#2-create-your-environment-files). |
| `MissingConfigError: BACKEND_PORT is not set` | Add `BACKEND_HOST` and `BACKEND_PORT` to `backend/.env`. |
| The console loads but shows no incidents, or `/api/health` returns a different service | Another process is using `BACKEND_PORT`. On Windows, a process bound to `127.0.0.1` takes priority over one bound to `0.0.0.0`. Pick a free port and update both `.env` files. |
| Agent results look generic | The model isn't configured or can't be reached, so fallback results are shown. Check the `AZURE_*` settings. A `Token tenant … does not match resource tenant` error means your service principal is in a different Azure tenant from the resource; use `AZURE_OPENAI_API_KEY` or a service principal from that tenant. |
| The vision desk shows `analyzerSource: Autonomous Optical Telemetry` | The vision model call failed, so a size-based estimate was shown. Check that the deployment accepts images. |
| Alerts show `SMS dispatch gateway not configured` | One of `TWILIO_API_BASE_URL`, `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN` or `TWILIO_FROM_NUMBER` is missing. |
| Twilio rejects messages or calls | `TWILIO_FROM_NUMBER` must be a number your Twilio account owns. Trial accounts can only reach **verified** numbers, and SMS to some countries (e.g. India) needs sender registration. |
| Calls play "cannot reach your server" and hang up, or show "Twilio trial accounts can only play Twilio's demo call" | New Twilio trial accounts only run Twilio's own demo call scripts. Upgrade the Twilio account, or set `VOICE_CALL_PROVIDER=browser`. |
| Calls read the message but don't take the traveler's choice | Set `PUBLIC_BASE_URL` to a public HTTPS address of the backend, e.g. `ngrok http <BACKEND_PORT>`. |
| **Start Webcam** says no camera was found | Browsers only allow the camera on `localhost` or HTTPS, and virtual machines often have no camera. Use **Upload Frame** instead, which runs the same pipeline. |
| `npm install` fails with `ERESOLVE` | Run `npm install --legacy-peer-deps`. |

## Acknowledgements

Built for the **Hexaware Mavericks Designathon** by the TSquare team.
