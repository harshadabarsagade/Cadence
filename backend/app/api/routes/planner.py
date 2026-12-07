from __future__ import annotations

from datetime import UTC, date, datetime

from fastapi import APIRouter, Query
from sqlmodel import select

from app.api.deps import CurrentUser, SessionDep
from app.models import Profile, Task
from app.services.planner import (
    PlannerTodayResponse,
    build_daily_plan,
    resolve_timezone,
)

router = APIRouter(prefix="/planner", tags=["planner"])


@router.get("/today", response_model=PlannerTodayResponse)
def get_today_plan(
    session: SessionDep,
    current_user: CurrentUser,
    target_date: date | None = Query(default=None, alias="date"),
    timezone: str = Query(default="UTC"),
) -> PlannerTodayResponse:
    """Compute the capacity-aware daily plan for the given date and timezone."""
    tz = resolve_timezone(timezone)
    resolved_date = target_date or datetime.now(UTC).astimezone(tz).date()

    profile = session.exec(
        select(Profile).where(Profile.user_id == current_user.id)
    ).first()
    if profile is None:
        profile = Profile(
            user_id=current_user.id,
            onboarding_completed=current_user.onboarding_completed,
        )

    tasks = list(
        session.exec(select(Task).where(Task.owner_id == current_user.id)).all()
    )
    return build_daily_plan(
        tasks=tasks,
        profile=profile,
        target_date=resolved_date,
        timezone=timezone,
    )
