from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any

from fastapi import APIRouter, HTTPException, status
from sqlmodel import Session, select

from app.ai.provider import (
    SuggestionsResponse,
    SummaryRequest,
    SummaryResponse,
    TaskParseRequest,
    TaskParseResponse,
    VoiceCommandRequest,
    VoiceCommandResponse,
    get_llm_provider,
)
from app.ai.rules import RulesProvider
from app.api.deps import CurrentUser, SessionDep
from app.core.rate_limit import ai_rate_limiter
from app.ml.predictor import predict_task_priority
from app.models import (
    AiOutput,
    Profile,
    Task,
    TaskCreate,
    TaskEvent,
    TaskPriority,
    TaskPublic,
    get_datetime_utc,
)

router = APIRouter(prefix="/ai", tags=["ai"])
tasks_parse_router = APIRouter(prefix="/tasks", tags=["tasks"])

AI_LIMIT_PER_HOUR = 20
AI_WINDOW_SECONDS = 3600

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
    result = get_llm_provider().generate_suggestions(profile=profile, tasks=tasks)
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
    result = get_llm_provider().generate_summary(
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
    result = get_llm_provider().parse_task(text=body.text)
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


def _find_task_for_action(
    tasks: list[Task], action: dict[str, Any]
) -> Task | None:
    task_id_raw = action.get("task_id")
    if isinstance(task_id_raw, str):
        try:
            target_id = uuid.UUID(task_id_raw)
            for t in tasks:
                if t.id == target_id:
                    return t
        except ValueError:
            pass
    title_match = str(action.get("title_match") or "").strip().lower()
    if title_match:
        for t in tasks:
            if t.status != "done" and title_match in t.title.lower():
                return t
    return None


@router.post("/voice-command", response_model=VoiceCommandResponse)
def execute_voice_command(
    session: SessionDep, current_user: CurrentUser, body: VoiceCommandRequest
) -> VoiceCommandResponse:
    """Parse a voice transcript into structured actions and execute them."""
    _enforce_ai_rate_limit(str(current_user.id))
    profile, tasks = _load_profile_and_tasks(
        session, current_user.id, current_user.onboarding_completed
    )
    parsed = get_llm_provider().parse_voice_command(
        profile=profile,
        tasks=tasks,
        transcript=body.transcript,
        lang=body.lang,
    )
    if parsed is None:
        parsed = _rules.parse_voice_command(
            profile=profile,
            tasks=tasks,
            transcript=body.transcript,
            lang=body.lang,
        )

    raw_actions = parsed.get("actions")
    actions: list[dict[str, Any]] = (
        [a for a in raw_actions if isinstance(a, dict)]
        if isinstance(raw_actions, list)
        else []
    )
    created_tasks: list[TaskPublic] = []
    updated_tasks: list[TaskPublic] = []
    now = get_datetime_utc()
    priority_map: dict[str, TaskPriority] = {
        "low": "low",
        "medium": "medium",
        "high": "high",
        "urgent": "urgent",
    }

    for action in actions:
        action_type = str(action.get("type") or "").lower()
        if action_type == "create_task":
            title = str(action.get("title") or body.transcript).strip()[:255]
            if not title:
                continue
            est_raw = action.get("estimated_minutes")
            est: int | None = None
            if isinstance(est_raw, int):
                est = max(5, min(1440, est_raw))
            due_dt: datetime | None = None
            if isinstance(action.get("due_date"), str):
                try:
                    due_dt = datetime.fromisoformat(
                        action["due_date"].replace("Z", "+00:00")
                    )
                except ValueError:
                    due_dt = None
            prediction = predict_task_priority(
                title=title,
                due_date=due_dt,
                estimated_minutes=est,
                project_name=None,
                goal_linked=False,
            )
            prio_raw = str(action.get("priority") or "").lower()
            prio: TaskPriority = priority_map.get(
                prio_raw, prediction.predicted_priority
            )
            task_in = TaskCreate(
                title=title,
                priority=prio,
                estimated_minutes=est,
                due_date=due_dt,
            )
            task = Task.model_validate(
                task_in,
                update={
                    "owner_id": current_user.id,
                    "predicted_priority": prediction.predicted_priority,
                    "priority_confidence": prediction.priority_confidence,
                    "priority_reasons": prediction.priority_reasons,
                },
            )
            session.add(task)
            session.flush()
            session.add(
                TaskEvent(
                    task_id=task.id,
                    owner_id=current_user.id,
                    event_type="created",
                    detail=f"Voice command created '{task.title}'",
                )
            )
            created_tasks.append(TaskPublic.model_validate(task))

        elif action_type == "start_task":
            target = _find_task_for_action(tasks, action)
            if target is not None:
                target.status = "in_progress"
                if target.started_at is None:
                    target.started_at = now
                target.completed_at = None
                target.updated_at = now
                session.add(target)
                session.add(
                    TaskEvent(
                        task_id=target.id,
                        owner_id=current_user.id,
                        event_type="started",
                        detail="Started via voice command",
                    )
                )
                updated_tasks.append(TaskPublic.model_validate(target))

        elif action_type == "complete_task":
            target = _find_task_for_action(tasks, action)
            if target is not None:
                target.status = "done"
                target.completed_at = now
                target.updated_at = now
                session.add(target)
                session.add(
                    TaskEvent(
                        task_id=target.id,
                        owner_id=current_user.id,
                        event_type="completed",
                        detail="Completed via voice command",
                    )
                )
                updated_tasks.append(TaskPublic.model_validate(target))

    if created_tasks or updated_tasks:
        session.commit()

    source_raw = str(parsed.get("source") or "rules")
    source: Any = "ai" if source_raw == "ai" else "rules"
    response = VoiceCommandResponse(
        reply_text=str(parsed.get("reply_text") or "Done."),
        source=source,
        actions=actions,
        created_tasks=created_tasks,
        updated_tasks=updated_tasks,
    )
    _record_output(
        session,
        user_id=current_user.id,
        kind="voice_command",
        source=response.source,
        payload=response.model_dump(mode="json"),
    )
    return response
