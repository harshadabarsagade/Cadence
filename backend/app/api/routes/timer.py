from __future__ import annotations

import uuid
from datetime import UTC, datetime

from fastapi import APIRouter, HTTPException, status
from pydantic import BaseModel, Field
from sqlmodel import select

from app.api.deps import CurrentUser, SessionDep
from app.models import FocusSession, Message, Task

router = APIRouter(prefix="/timer", tags=["timer"])


class FocusSessionCreate(BaseModel):
    target_minutes: int = Field(default=25, ge=1, le=240)
    task_id: uuid.UUID | None = None


class FocusSessionPublic(BaseModel):
    id: uuid.UUID
    owner_id: uuid.UUID
    task_id: uuid.UUID | None
    target_seconds: int
    elapsed_seconds: int
    remaining_seconds: int
    status: str
    running_since: datetime | None
    created_at: datetime
    completed_at: datetime | None


def _utc(value: datetime) -> datetime:
    return value.replace(tzinfo=UTC) if value.tzinfo is None else value


def _elapsed_seconds(timer: FocusSession, now: datetime) -> int:
    elapsed = timer.elapsed_seconds
    if timer.running_since is not None:
        elapsed += max(0, int((now - _utc(timer.running_since)).total_seconds()))
    return min(timer.target_seconds, elapsed)


def _active_session(session: SessionDep, owner_id: uuid.UUID) -> FocusSession | None:
    return session.exec(
        select(FocusSession)
        .where(
            FocusSession.owner_id == owner_id,
            FocusSession.status == "active",
        )
        .order_by(FocusSession.created_at.desc())
    ).first()


def _public(timer: FocusSession, now: datetime) -> FocusSessionPublic:
    elapsed = _elapsed_seconds(timer, now)
    return FocusSessionPublic(
        id=timer.id,
        owner_id=timer.owner_id,
        task_id=timer.task_id,
        target_seconds=timer.target_seconds,
        elapsed_seconds=elapsed,
        remaining_seconds=max(0, timer.target_seconds - elapsed),
        status=timer.status,
        running_since=timer.running_since,
        created_at=timer.created_at,
        completed_at=timer.completed_at,
    )


def _finish_if_expired(session: SessionDep, timer: FocusSession, now: datetime) -> None:
    if (
        timer.running_since is not None
        and _elapsed_seconds(timer, now) >= timer.target_seconds
    ):
        timer.elapsed_seconds = timer.target_seconds
        timer.running_since = None
        timer.status = "completed"
        timer.completed_at = now
        session.add(timer)
        session.commit()


def _require_active_timer(session: SessionDep, owner_id: uuid.UUID) -> FocusSession:
    timer = _active_session(session, owner_id)
    if timer is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No active focus session",
        )
    return timer


def _verify_owned_task(
    session: SessionDep, task_id: uuid.UUID | None, owner_id: uuid.UUID
) -> None:
    if task_id is None:
        return
    task = session.get(Task, task_id)
    if task is None or task.owner_id != owner_id:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Task not found"
        )


@router.get("/active", response_model=FocusSessionPublic | None)
def read_active_timer(
    session: SessionDep, current_user: CurrentUser
) -> FocusSessionPublic | None:
    timer = _active_session(session, current_user.id)
    if timer is None:
        return None
    now = datetime.now(UTC)
    _finish_if_expired(session, timer, now)
    if timer.status == "completed":
        return None
    return _public(timer, now)


@router.get("/sessions", response_model=list[FocusSessionPublic])
def read_timer_sessions(
    session: SessionDep, current_user: CurrentUser, limit: int = 100
) -> list[FocusSessionPublic]:
    timers = session.exec(
        select(FocusSession)
        .where(FocusSession.owner_id == current_user.id)
        .order_by(FocusSession.created_at.desc())
        .limit(max(1, min(limit, 200)))
    ).all()
    now = datetime.now(UTC)
    return [_public(timer, now) for timer in timers]


@router.post(
    "/sessions",
    response_model=FocusSessionPublic,
    status_code=status.HTTP_201_CREATED,
)
def start_timer(
    *,
    session: SessionDep,
    current_user: CurrentUser,
    body: FocusSessionCreate,
) -> FocusSessionPublic:
    _verify_owned_task(session, body.task_id, current_user.id)
    if _active_session(session, current_user.id) is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A focus session is already active",
        )

    now = datetime.now(UTC)
    timer = FocusSession(
        owner_id=current_user.id,
        task_id=body.task_id,
        target_seconds=body.target_minutes * 60,
        elapsed_seconds=0,
        status="active",
        running_since=now,
        created_at=now,
    )
    session.add(timer)
    session.commit()
    session.refresh(timer)
    return _public(timer, now)


@router.post("/active/pause", response_model=FocusSessionPublic)
def pause_timer(session: SessionDep, current_user: CurrentUser) -> FocusSessionPublic:
    timer = _require_active_timer(session, current_user.id)
    now = datetime.now(UTC)
    if timer.running_since is not None:
        timer.elapsed_seconds = _elapsed_seconds(timer, now)
        timer.running_since = None
        session.add(timer)
        session.commit()
        session.refresh(timer)
    return _public(timer, now)


@router.post("/active/resume", response_model=FocusSessionPublic)
def resume_timer(session: SessionDep, current_user: CurrentUser) -> FocusSessionPublic:
    timer = _require_active_timer(session, current_user.id)
    now = datetime.now(UTC)
    if timer.running_since is None:
        timer.running_since = now
        session.add(timer)
        session.commit()
        session.refresh(timer)
    return _public(timer, now)


@router.post("/active/complete", response_model=FocusSessionPublic)
def complete_timer(
    session: SessionDep, current_user: CurrentUser
) -> FocusSessionPublic:
    timer = _require_active_timer(session, current_user.id)
    now = datetime.now(UTC)
    timer.elapsed_seconds = _elapsed_seconds(timer, now)
    timer.running_since = None
    timer.status = "completed"
    timer.completed_at = now
    session.add(timer)
    session.commit()
    session.refresh(timer)
    return _public(timer, now)


@router.delete("/active", response_model=Message)
def reset_timer(session: SessionDep, current_user: CurrentUser) -> Message:
    timer = _require_active_timer(session, current_user.id)
    timer.elapsed_seconds = _elapsed_seconds(timer, datetime.now(UTC))
    timer.running_since = None
    timer.status = "cancelled"
    session.add(timer)
    session.commit()
    return Message(message="Focus session reset")
