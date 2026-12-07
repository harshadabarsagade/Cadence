# Cadence Architecture & Build Decisions

## 1. Starting Base (Backend & Frontend)
- **Decision:** Keep `fastapi/full-stack-fastapi-template` (MIT) as the project base.
- **Rationale:** It provides production-ready FastAPI, SQLModel, Alembic, PostgreSQL, JWT auth, user management, Docker Compose, GitHub Actions CI, pytest, ruff, mypy, and a React + TypeScript + Vite + TanStack Query + TanStack Router + Tailwind + Biome frontend.
- **What is written new:** All Cadence domain logic is built on top: user profile & personalisation, projects & tasks CRUD, task events, capacity-aware day planner, synthetic ML priority predictor, LLM provider (Gemini with deterministic rules fallback), analytics/insights, and the ported landing page + Get familiar onboarding flow.

## 2. Visual Design Source
- **Decision:** Use the owner's SmartAssistant Webflow export (`frontend/landing-source/`) as the visual source for the `/` landing page (ported into a React `Landing` component) and extract light-mode design tokens aligned with `UI_DESIGN.md`.
- **Rationale:** Keeps the entire frontend inside React + TypeScript while removing all Webflow/BRIX promo badges, placeholder copy, and unused template pages (blog, pricing, team, extra home variants).

## 3. Simplicity Choices
- **Auth & Tokens:** Reuse the template's JWT bearer token + `localStorage` / `client` setup from `fastapi/full-stack-fastapi-template` (per Build Plan Section 0.1).
- **Database:** Use PostgreSQL 16 via SQLModel + Alembic migrations.
- **AI Provider:** Abstracted behind an `LLMProvider` interface (`Gemini` when `GEMINI_API_KEY` is configured, deterministic rules fallback otherwise) so the app runs cleanly without external API keys.
- **ML Priority Model:** Trained offline on 3,000 seeded synthetic rows (`generate_data.py` + `train.py`) with a documented disclaimer that metrics reflect synthetic data, not real-world accuracy.
