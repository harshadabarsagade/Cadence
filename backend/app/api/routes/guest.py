from __future__ import annotations

from fastapi import APIRouter, Request, Response
from pydantic import BaseModel, Field
from sqlmodel import Session

from app.api.deps import SessionDep
from app.models import GuestSession, Message, User, UserPublic
from app.services.guest_sessions import (
    GUEST_COOKIE_NAME,
    clear_guest_cookie,
    create_guest_user,
    get_active_guest_session,
    renew_guest_session,
    set_guest_cookie,
)

router = APIRouter(prefix="/guest", tags=["guest"])


class GuestSessionCreate(BaseModel):
    full_name: str | None = Field(default=None, max_length=255)


class GuestSessionStatus(BaseModel):
    authenticated: bool
    user: UserPublic | None = None


def _resolve_guest(
    session: Session, request: Request, response: Response
) -> tuple[User, GuestSession, str] | None:
    raw_token = request.cookies.get(GUEST_COOKIE_NAME)
    guest_session = get_active_guest_session(session, raw_token)
    if guest_session is None or raw_token is None:
        if raw_token:
            clear_guest_cookie(response)
        return None

    user = session.get(User, guest_session.user_id)
    if user is None or not user.is_active:
        clear_guest_cookie(response)
        return None
    renew_guest_session(session, response, guest_session, raw_token)
    return user, guest_session, raw_token


@router.get("/session", response_model=GuestSessionStatus)
def read_guest_session(
    request: Request, response: Response, session: SessionDep
) -> GuestSessionStatus:
    resolved = _resolve_guest(session, request, response)
    if resolved is None:
        return GuestSessionStatus(authenticated=False)
    user, _, _ = resolved
    return GuestSessionStatus(
        authenticated=True,
        user=UserPublic.model_validate(user),
    )


@router.post("/session", response_model=UserPublic)
def create_or_renew_guest_session(
    request: Request,
    response: Response,
    session: SessionDep,
    body: GuestSessionCreate | None = None,
) -> UserPublic:
    resolved = _resolve_guest(session, request, response)
    if resolved is not None:
        user, _, _ = resolved
        if body and body.full_name is not None:
            user.full_name = body.full_name.strip() or None
            session.add(user)
            session.commit()
            session.refresh(user)
        return UserPublic.model_validate(user)

    user, _, raw_token = create_guest_user(
        session,
        full_name=body.full_name.strip() if body and body.full_name else None,
    )
    set_guest_cookie(response, raw_token)
    return UserPublic.model_validate(user)


@router.delete("/session", response_model=Message)
def end_guest_session(
    request: Request, response: Response, session: SessionDep
) -> Message:
    raw_token = request.cookies.get(GUEST_COOKIE_NAME)
    guest_session = get_active_guest_session(session, raw_token)
    if guest_session is not None:
        session.delete(guest_session)
        session.commit()
    clear_guest_cookie(response)
    return Message(message="Guest session ended")
