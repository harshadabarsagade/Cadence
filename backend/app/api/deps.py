from collections.abc import Generator
from typing import Annotated

from fastapi import Depends, HTTPException, Request, Response, status
from sqlmodel import Session

from app.core.db import engine
from app.models import User
from app.services.guest_sessions import (
    GUEST_COOKIE_NAME,
    clear_guest_cookie,
    get_active_guest_session,
    renew_guest_session,
)


def get_db() -> Generator[Session]:
    with Session(engine) as session:
        yield session


SessionDep = Annotated[Session, Depends(get_db)]


def get_current_user(
    session: SessionDep,
    request: Request,
    response: Response,
) -> User:
    raw_token = request.cookies.get(GUEST_COOKIE_NAME)
    guest_session = get_active_guest_session(session, raw_token)
    if guest_session is not None:
        guest_user = session.get(User, guest_session.user_id)
        if guest_user is not None and guest_user.is_active:
            renew_guest_session(session, response, guest_session, raw_token or "")
            return guest_user
    if raw_token:
        clear_guest_cookie(response)
    raise HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Guest session required",
    )


CurrentUser = Annotated[User, Depends(get_current_user)]
