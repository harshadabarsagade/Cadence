from __future__ import annotations

import hashlib
import secrets
from datetime import UTC, datetime, timedelta

from fastapi import Response
from sqlmodel import Session, select

from app.core.config import settings
from app.core.security import get_password_hash
from app.models import GuestSession, Profile, User, get_datetime_utc

GUEST_COOKIE_NAME = "cadence_guest"
GUEST_SESSION_DAYS = 400
GUEST_SESSION_TTL = timedelta(days=GUEST_SESSION_DAYS)


def hash_guest_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def get_active_guest_session(
    session: Session, token: str | None, *, now: datetime | None = None
) -> GuestSession | None:
    if not token:
        return None

    guest_session = session.exec(
        select(GuestSession).where(GuestSession.token_hash == hash_guest_token(token))
    ).first()
    if guest_session is None:
        return None

    expires_at = guest_session.expires_at
    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=UTC)
    if expires_at <= (now or get_datetime_utc()):
        return None
    return guest_session


def renew_guest_session(
    session: Session,
    response: Response,
    guest_session: GuestSession,
    token: str,
    *,
    now: datetime | None = None,
) -> None:
    renewed_at = now or get_datetime_utc()
    guest_session.last_seen_at = renewed_at
    guest_session.expires_at = renewed_at + GUEST_SESSION_TTL
    session.add(guest_session)
    session.commit()
    response.set_cookie(
        key=GUEST_COOKIE_NAME,
        value=token,
        max_age=GUEST_SESSION_DAYS * 24 * 60 * 60,
        expires=GUEST_SESSION_DAYS * 24 * 60 * 60,
        httponly=True,
        secure=settings.FASTAPI_ENV != "development",
        samesite="strict",
        path="/",
    )


def create_guest_user(
    session: Session, *, full_name: str | None = None
) -> tuple[User, GuestSession, str]:
    token = secrets.token_urlsafe(32)
    user_id = secrets.token_hex(16)
    user = User(
        email=f"guest-{user_id}@example.com",
        hashed_password=get_password_hash(secrets.token_urlsafe(48)),
        full_name=full_name,
        onboarding_completed=False,
    )
    session.add(user)
    session.flush()

    now = get_datetime_utc()
    guest_session = GuestSession(
        user_id=user.id,
        token_hash=hash_guest_token(token),
        created_at=now,
        last_seen_at=now,
        expires_at=now + GUEST_SESSION_TTL,
    )
    profile = Profile(user_id=user.id, onboarding_completed=False)
    session.add(guest_session)
    session.add(profile)
    session.commit()
    session.refresh(user)
    session.refresh(guest_session)
    return user, guest_session, token


def set_guest_cookie(response: Response, token: str) -> None:
    response.set_cookie(
        key=GUEST_COOKIE_NAME,
        value=token,
        max_age=GUEST_SESSION_DAYS * 24 * 60 * 60,
        expires=GUEST_SESSION_DAYS * 24 * 60 * 60,
        httponly=True,
        secure=settings.FASTAPI_ENV != "development",
        samesite="strict",
        path="/",
    )


def clear_guest_cookie(response: Response) -> None:
    response.delete_cookie(
        key=GUEST_COOKIE_NAME,
        httponly=True,
        secure=settings.FASTAPI_ENV != "development",
        samesite="strict",
        path="/",
    )
