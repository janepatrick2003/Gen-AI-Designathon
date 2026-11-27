# Meridian Dispatch

Separated full-stack disruption recovery console using **Python (FastAPI + SQLite + Azure AI Foundry `gpt-4.1`)** for the backend and **React + Vite + Tailwind CSS** for the frontend.

## Project Structure

- `backend/` — Python FastAPI server (`main.py`), Azure AI Foundry / LangChain OpenAI client (`llm_client.py`), SQLite persistence (`database.py`), telemetry simulator (`simulation_engine.py`), and once-only real traveler notifier (`notifier.py`).
- `src/`, `index.html`, `vite.config.ts`, `package.json` — Separated React + Vite frontend with `/api` proxy to `http://127.0.0.1:8000`.

## Running Locally

### 1. Start the Python Backend (`python main.py`)

```bash
cd backend
python -m venv .venv
# Windows: .venv\Scripts\activate
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
# Edit .env with your Azure AI Foundry / SMTP / Twilio settings (or run `az login`)
python main.py
```

The Python API runs on `http://localhost:8000`.

### 2. Start the Frontend (`npm run dev`)

In a second terminal at the project root:

```bash
npm install
npm run dev
```

Open `http://localhost:3000`.

## Real Traveler Notifications (Send-Once Guarantee)

1. Open **02. Impacted Operations → Travelers → Add Real Traveler** to register a real Email (`SMTP_*`), SMS (`TWILIO_*`), or Push (`PUSH_WEBHOOK_URL`) contact.
2. Select a recovery plan and complete **04. Controller Approval**.
3. The backend sends the external message **strictly once** per verified real traveler and blocks duplicate sends via SQLite (`sent_once = 1` + `UNIQUE(event_id, passenger_id)`).
