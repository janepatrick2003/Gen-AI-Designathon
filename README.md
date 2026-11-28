# BackOnTrack

_Disruption happens. We keep you moving._

Separated full-stack air and rail disruption recovery platform powered by **LangGraph multi-agent orchestration**, **FastAPI WebSockets**, **Azure AI Foundry (`gpt-4.1`)**, **SQLite**, and a **React + Vite** console.

## Architecture

- `backend/` — Python FastAPI + WebSocket (`/ws/agents`) server:
  - `langgraph_agents.py`: Two `StateGraph` agent pipelines (`telemetry_detector_agent` -> `impact_assessor_agent` -> `recovery_planner_agent` and `approval_validator_agent` -> `traveler_notifier_agent`) streaming live node states and LLM tokens over WebSocket.
  - `llm_client.py`: Azure AI Foundry (`AIProjectClient` + `ChatOpenAI`) client for `gpt-4.1`.
  - `database.py`: SQLite persistence (`backend/data/meridian.db`).
  - `notifier.py`: Real SMTP email, Twilio SMS, and Push Webhook dispatch enforcing strict once-only delivery for verified real travelers.
- `src/` — React + Vite frontend with grounded landing page, animated weather/asset condition visualizer, live WebSocket agent stream view, and `/api` + `/ws` Vite proxies.

## Running Locally

### 1. Start the Python Backend (`python main.py`)

```bash
cd backend
python -m venv .venv
# Windows: .venv\Scripts\activate
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
python main.py
```

Runs FastAPI + WebSockets on `http://localhost:8000` (`ws://localhost:8000/ws/agents`).

### 2. Start the Frontend (`npm run dev`)

In a second terminal at the project root:

```bash
npm install
npm run dev
```

Open `http://localhost:3000`.
