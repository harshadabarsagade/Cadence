from __future__ import annotations

import uuid

from fastapi import APIRouter, HTTPException, status
from sqlmodel import Session, select

from app.ai.gemini import GeminiProvider
from app.ai.provider import (
    SuggestionsResponse,
    SummaryRequest,
    SummaryResponse,
    TaskParseRequest,
    TaskParseResponse,
)
from app.ai.rules import RulesProvider
from app.api.deps import CurrentUser, SessionDep
from app.core.rate_limit import ai_rate_limiter
from app.models import AiOutput, Profile, Task

router = APIRouter(prefix="/ai", tags=["ai"])
tasks_parse_router = APIRouter(prefix="/tasks", tags=["tasks"])

AI_LIMIT_PER_HOUR = 20
AI_WINDOW_SECONDS = 3600

_gemini = GeminiProvider()
_rules = RulesProvider()


def _enforce_ai_rate_limit(user_id: str) -> None:
    if not ai_rate_limiter.allow(
        f"ai:{user_id}", limit=AI_LIMIT_PER_HOUR, window_seconds=AI_WINDOW_SECONDS
    ):
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="AI rate limit exceeded (20 calls/hour). Please try again later.",
        )


def _load_profile_and_tasks(
    session: Session, user_id: uuid.UUID, onboarding_completed: bool
) -> tuple[Profile, list[Task]]:
    profile = session.exec(
        select(Profile).where(Profile.user_id == user_id)
    ).first()
    if profile is None:
        profile = Profile(
            user_id=user_id,
            onboarding_completed=onboarding_completed,
        )
    tasks = list(
        session.exec(
            select(Task).where(Task.owner_id == user_id)
        ).all()
    )
    return profile, tasks


def _record_output(
    session: Session,
    *,
    user_id: uuid.UUID,
    kind: str,
    source: str,
    payload: dict[str, object],
) -> None:
    record = AiOutput(
        user_id=user_id,
        kind=kind,
        source=source,
        payload=payload,
    )
    session.add(record)
    session.commit()


@router.post("/suggestions", response_model=SuggestionsResponse)
def get_ai_suggestions(
    session: SessionDep, current_user: CurrentUser
) -> SuggestionsResponse:
    """Generate personalised task suggestions with Gemini or rules fallback."""
    _enforce_ai_rate_limit(str(current_user.id))
    profile, tasks = _load_profile_and_tasks(
        session, current_user.id, current_user.onboarding_completed
    )
    result = _gemini.generate_suggestions(profile=profile, tasks=tasks)
    if result is None:
        result = _rules.generate_suggestions(profile=profile, tasks=tasks)
    _record_output(
        session,
        user_id=current_user.id,
        kind="suggestions",
        source=result.source,
        payload=result.model_dump(mode="json"),
    )
    return result


@router.post("/summary", response_model=SummaryResponse)
def get_ai_summary(
    session: SessionDep, current_user: CurrentUser, body: SummaryRequest
) -> SummaryResponse:
    """Generate a day or week synthesis with Gemini or rules fallback."""
    _enforce_ai_rate_limit(str(current_user.id))
    profile, tasks = _load_profile_and_tasks(
        session, current_user.id, current_user.onboarding_completed
    )
    result = _gemini.generate_summary(
        profile=profile, tasks=tasks, period=body.period
    )
    if result is None:
        result = _rules.generate_summary(
            profile=profile, tasks=tasks, period=body.period
        )
    _record_output(
        session,
        user_id=current_user.id,
        kind="summary",
        source=result.source,
        payload=result.model_dump(mode="json"),
    )
    return result


@tasks_parse_router.post("/parse", response_model=TaskParseResponse)
def parse_natural_language_task(
    session: SessionDep, current_user: CurrentUser, body: TaskParseRequest
) -> TaskParseResponse:
    """Parse natural language text into structured task fields."""
    _enforce_ai_rate_limit(str(current_user.id))
    result = _gemini.parse_task(text=body.text)
    if result is None:
        result = _rules.parse_task(text=body.text)
    _record_output(
        session,
        user_id=current_user.id,
        kind="parse",
        source=result.source,
        payload=result.model_dump(mode="json"),
    )
    return result
