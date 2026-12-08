from sqlmodel import Session

from app.services.guest_sessions import GUEST_COOKIE_NAME, create_guest_user


def create_guest_session_headers(session: Session) -> dict[str, str]:
    _, _, token = create_guest_user(session)
    return {"Cookie": f"{GUEST_COOKIE_NAME}={token}"}
