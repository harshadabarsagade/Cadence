from __future__ import annotations

from typing import Any

from fastapi import APIRouter, HTTPException, Request, status
from sqlmodel import Session, select

from app.api.deps import CurrentUser, SessionDep
from app.core.rate_limit import preview_rate_limiter
from app.models import (
    Message,
    Profile,
    ProfileExtractRequest,
    ProfileExtractResponse,
    ProfilePublic,
    ProfileUpdate,
    Project,
    Task,
    TaskEvent,
    get_datetime_utc,
)
from app.services.profile_extractor import extract_profile_preview

router = APIRouter(prefix="/profile", tags=["profile"])

PREVIEW_LIMIT_PER_HOUR = 5
PREVIEW_WINDOW_SECONDS = 3600


def _get_or_create_profile(session: Session, user_id: Any, onboarding_completed: bool) -> Profile:
    statement = select(Profile).where(Profile.user_id == user_id)
    profile = session.exec(statement).first()
    if profile is None:
        profile = Profile(
            user_id=user_id,
            onboarding_completed=onboarding_completed,
        )
        session.add(profile)
        session.commit()
        session.refresh(profile)
    return profile


def _client_ip(request: Request) -> str:
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        return forwarded.split(",")[0].strip()
    if request.client:
        return request.client.host
    return "unknown"


@router.get("", response_model=ProfilePublic)
def read_profile(session: SessionDep, current_user: CurrentUser) -> Any:
    """Get current user's profile, creating a default one if needed."""
    return _get_or_create_profile(
        session, current_user.id, current_user.onboarding_completed
    )


@router.put("", response_model=ProfilePublic)
def update_profile(
    *, session: SessionDep, current_user: CurrentUser, profile_in: ProfileUpdate
) -> Any:
    """Update current user's profile and personalisation preferences."""
    profile = _get_or_create_profile(
        session, current_user.id, current_user.onboarding_completed
    )
    update_data = profile_in.model_dump(exclude_unset=True)
    profile.sqlmodel_update(update_data, update={"updated_at": get_datetime_utc()})
    session.add(profile)

    if "onboarding_completed" in update_data and update_data["onboarding_completed"] is not None:
        current_user.onboarding_completed = bool(update_data["onboarding_completed"])
        session.add(current_user)

    session.commit()
    session.refresh(profile)
    return profile


@router.post("/extract", response_model=ProfileExtractResponse)
def extract_profile(
    *, current_user: CurrentUser, body: ProfileExtractRequest
) -> ProfileExtractResponse:
    """Extract structured profile & starter tasks from free-text intro (authenticated)."""
    return extract_profile_preview(
        name=body.name or current_user.full_name,
        role=body.role,
        text=body.text,
    )


@router.post("/extract-preview", response_model=ProfileExtractResponse)
def extract_profile_public_preview(
    request: Request, body: ProfileExtractRequest
) -> ProfileExtractResponse:
    """Public profile extraction preview, rate-limited 5 requests/hour/IP, nothing stored."""
    ip = _client_ip(request)
    if not preview_rate_limiter.allow(
        f"extract-preview:{ip}",
        limit=PREVIEW_LIMIT_PER_HOUR,
        window_seconds=PREVIEW_WINDOW_SECONDS,
    ):
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Rate limit exceeded. Try again later or sign up to continue.",
        )
    return extract_profile_preview(name=body.name, role=body.role, text=body.text)


@router.get("/export")
def export_profile_data(session: SessionDep, current_user: CurrentUser) -> dict[str, Any]:
    """Export all user profile, project, task, and event data as JSON."""
    profile = session.exec(
        select(Profile).where(Profile.user_id == current_user.id)
    ).first()
    projects = session.exec(
        select(Project).where(Project.owner_id == current_user.id)
    ).all()
    tasks = session.exec(
        select(Task).where(Task.owner_id == current_user.id)
    ).all()
    events = session.exec(
        select(TaskEvent).where(TaskEvent.owner_id == current_user.id)
    ).all()

    return {
        "exported_at": get_datetime_utc().isoformat(),
        "user": {
            "id": str(current_user.id),
            "email": current_user.email,
            "full_name": current_user.full_name,
            "onboarding_completed": current_user.onboarding_completed,
            "created_at": current_user.created_at.isoformat() if current_user.created_at else None,
        },
        "profile": profile.model_dump(mode="json") if profile else None,
        "projects": [p.model_dump(mode="json") for p in projects],
        "tasks": [t.model_dump(mode="json") for t in tasks],
        "task_events": [e.model_dump(mode="json") for e in events],
    }


@router.delete("", response_model=Message)
def delete_profile(session: SessionDep, current_user: CurrentUser) -> Message:
    """Delete current user's profile and reset onboarding state."""
    profile = session.exec(
        select(Profile).where(Profile.user_id == current_user.id)
    ).first()
    if profile is not None:
        session.delete(profile)
    current_user.onboarding_completed = False
    session.add(current_user)
    session.commit()
    return Message(message="Profile deleted")
