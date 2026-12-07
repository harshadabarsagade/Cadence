# Cadence

Cadence is a personal productivity and capacity-aware daily planning application. It combines deterministic capacity scheduling, explainable ML priority scoring, a live voice-to-dashboard agent (`en-IN` / `hi-IN`), and an optional Sarvam AI / Gemini assistant with deterministic rules fallback.

## Architecture

```mermaid
flowchart LR
    U[Browser / React + TypeScript] -->|"JWT Bearer / REST"| API[FastAPI /api/v1]
    U -->|"Web Speech API (en-IN / hi-IN)"| U
    API --> AUTH[Auth & Users]
    API --> PROF[Profile & Extract]
    API --> TASK[Projects, Tasks & Events]
    API --> PLAN[Capacity Planner]
    API --> ML[ML Priority Predictor]
    API --> AI[AI Assistant]
    API --> AN[Analytics & Insights]
    PLAN --> DB[(PostgreSQL 16 + Alembic)]
    TASK --> DB
    PROF --> DB
    AI -->|"SARVAM_API_KEY set"| SAR[Sarvam AI API]
    AI -->|"GEMINI_API_KEY set"| GEM[Gemini REST API]
    AI -->|"Fallback / unconfigured"| RULES[Deterministic Rules]
```

## Built On

- **Backend & Auth Scaffold:** [`fastapi/full-stack-fastapi-template`](https://github.com/fastapi/full-stack-fastapi-template) (MIT License) — FastAPI, SQLModel, Alembic, PostgreSQL 16, JWT authentication, pytest, ruff, mypy, and ty.
- **Frontend Foundation:** React 19, TypeScript, Vite, TanStack Router, TanStack Query, Tailwind CSS v4, Radix UI, and Recharts.
- **Landing Visual Source:** Ported from `frontend/landing-source/` (SmartAssistant Webflow export) into a clean React `LandingPage` component with Webflow/BRIX promo badges removed.

All Cadence domain logic—profile & onboarding extraction, capacity-aware planner, synthetic ML priority pipeline, Gemini/rules AI provider, voice input hook, and analytics—was built specifically for this project.

## Local Setup

### Prerequisites
- Python 3.14+ with `uv`
- Node.js 20+ with `npm`
- PostgreSQL 16 (or `docker compose up -d db`)

### 1. Environment
Copy `.env.example` to `.env` and set `DATABASE_URL`, `SECRET_KEY`, `FIRST_SUPERUSER`, and `FIRST_SUPERUSER_PASSWORD`.
Optionally set `SARVAM_API_KEY` (preferred) or `GEMINI_API_KEY` to enable live LLM responses (the app runs cleanly without any key using deterministic rules).

### 2. Backend
```bash
cd backend
uv sync
uv run alembic upgrade head
uv run python -m app.seed_demo   # optional: creates demo@cadence.app (sample data)
uv run fastapi dev app/main.py
```

> **Sample Demo Account:** Running `python -m app.seed_demo` creates `demo@cadence.app` (`demo-password-123`) populated with clearly labelled `[Sample]` projects, tasks, and completion history.

### 3. Frontend
```bash
cd frontend
npm install
npm run dev
```

To build production assets into `backend/app/frontend/`:
```bash
cd frontend
npm run build
```

## API Summary (`/api/v1`)

| Area | Endpoints |
| --- | --- |
| Auth & Users | `POST /login/access-token`, `POST /users/signup`, `GET/PATCH /users/me` |
| Profile & Onboarding | `GET/PUT /profile`, `POST /profile/extract`, `POST /profile/extract-preview` (public, 5/hr/IP), `GET /profile/export`, `DELETE /profile` |
| Projects & Tasks | `GET/POST /projects`, `PATCH/DELETE /projects/{id}`, `GET/POST /tasks`, `PATCH/DELETE /tasks/{id}`, `PATCH /tasks/{id}/priority` |
| Capacity Planner | `GET /planner/today?date=YYYY-MM-DD&timezone=IANA` |
| ML Priority | `GET /ml/model-info` (metrics & version), plus auto-prediction on `POST /tasks` |
| AI & Voice Agent | `POST /ai/suggestions`, `POST /ai/summary`, `POST /tasks/parse`, `POST /ai/voice-command` (20 calls/user/hr) |
| Analytics | `GET /analytics/overview`, `GET /analytics/trend`, `GET /analytics/categories`, `GET /analytics/accuracy` |

## ML Priority Model

- **Location:** `backend/app/ml/` (`generate_data.py`, `train.py`, `predictor.py`, `artifacts/model.joblib`, `artifacts/metrics.json`).
- **Dataset:** 3,000 seeded synthetic tasks (`seed=42`, 80/20 stratified split: 2,400 train / 600 test, 10% label noise).
- **Holdout Metrics (Synthetic Data):**
  - `rules_baseline`: accuracy `0.890`, macro F1 `0.8815`
  - `random_forest` (deployed): accuracy `0.765`, macro F1 `0.7575`
  - `logistic_regression`: accuracy `0.705`, macro F1 `0.7014`
- **Disclaimer:** Metrics are evaluated on a 20% stratified holdout of 3,000 seeded synthetic tasks with 10% label noise, not real-world user outcomes.

## AI Fallback Design

- `backend/app/ai/provider.py` defines the `LLMProvider` protocol.
- `SarvamProvider` (`sarvam.py`) is used when `SARVAM_API_KEY` is configured; otherwise `GeminiProvider` (`gemini.py`) is used when `GEMINI_API_KEY` is configured (`source: "ai"`).
- If neither key is set or an upstream request fails/times out, Cadence automatically falls back to `RulesProvider` (`rules.py`) returning `source: "rules"`.
- `POST /api/v1/ai/voice-command` powers the **Cadence Live Voice-to-Dashboard Agent** (`VoiceAgentBar` on `/today`), executing `create_task`, `start_task`, `complete_task`, and `replan` actions in real time with `speechSynthesis` replies.
- Every AI response displays its `ai` or `rules` source badge in the UI, and suggested tasks require explicit user confirmation ("Add as task") before being created.

## Limitations

- Rate limiting (`preview_rate_limiter` at 5/hr/IP and `ai_rate_limiter` at 20/hr/user) is in-memory per process; multi-worker deployments should swap in Redis-backed counters.
- Browser voice capture relies on the Web Speech API (`SpeechRecognition` / `webkitSpeechRecognition`), which is supported in Chromium-based browsers and gracefully falls back to text input elsewhere.
- The ML priority model is trained on synthetic data and serves as an explainable starting suggestion rather than a substitute for user judgement.

## AI Tools Used

- Built with **Antigravity** (Google Deepmind agentic coding assistant) for backend/frontend scaffolding, test generation, and documentation.
