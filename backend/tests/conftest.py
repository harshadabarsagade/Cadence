from collections.abc import Generator

import pytest
from fastapi.testclient import TestClient
from sqlmodel import Session, delete

from app.core.config import settings
from app.core.db import engine
from app.main import app
from app.models import Project, Task, TaskEvent, User
from tests.utils.user import create_guest_session_headers


@pytest.fixture(scope="session", autouse=True)
def db() -> Generator[Session]:
    with Session(engine) as session:
        yield session
        session.execute(delete(TaskEvent))
        session.execute(delete(Task))
        session.execute(delete(Project))
        session.execute(delete(User))
        session.commit()


@pytest.fixture(autouse=True)
def disable_external_sarvam_by_default(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(settings, "SARVAM_API_KEY", None)


@pytest.fixture
def client() -> Generator[TestClient]:
    with TestClient(app) as c:
        yield c


@pytest.fixture
def guest_session_headers(db: Session) -> dict[str, str]:
    return create_guest_session_headers(db)
