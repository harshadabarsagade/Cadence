from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta

import pytest
from fastapi.testclient import TestClient
from sqlmodel import Session, select

from app.core.config import settings
from app.main import app
from app.models import GuestSession, Task, User


def _create_guest(client: TestClient, name: str = "Aarav") -> str:
    response = client.post(
        f"{settings.API_V1_STR}/guest/session",
        json={"full_name": name},
    )
    assert response.status_code == 200
    return response.json()["id"]


def test_guest_token_is_httponly_hashed_and_renewed(
    client: TestClient, db: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(settings, "FASTAPI_ENV", "development")
    client.cookies.clear()

    created = client.post(
        f"{settings.API_V1_STR}/guest/session",
        json={"full_name": "Aarav"},
    )
    assert created.status_code == 200
    assert created.json()["full_name"] == "Aarav"

    set_cookie = created.headers["set-cookie"].lower()
    assert "httponly" in set_cookie
    assert "samesite=strict" in set_cookie
    assert "max-age=34560000" in set_cookie

    raw_token = client.cookies.get("cadence_guest")
    assert raw_token
    guest = db.exec(
        select(GuestSession).where(GuestSession.user_id == created.json()["id"])
    ).one()
    assert guest.token_hash != raw_token
    assert len(guest.token_hash) == 64

    previous_expiry = guest.expires_at
    guest.expires_at = datetime.now(UTC) + timedelta(days=1)
    db.add(guest)
    db.commit()
    db.expire_all()

    read = client.get(f"{settings.API_V1_STR}/guest/session")
    assert read.status_code == 200
    assert read.json()["authenticated"] is True
    assert read.headers["set-cookie"].lower().find("max-age=34560000") >= 0

    db.expire_all()
    renewed = db.exec(
        select(GuestSession).where(GuestSession.user_id == created.json()["id"])
    ).one()
    assert renewed.expires_at > previous_expiry


def test_guest_data_is_isolated_between_browser_cookies(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(settings, "FASTAPI_ENV", "development")
    client.cookies.clear()
    owner_id = _create_guest(client, "Owner")
    task = client.post(
        f"{settings.API_V1_STR}/tasks/",
        json={"title": "Owner-only task"},
    )
    assert task.status_code == 201
    assert task.json()["owner_id"] == owner_id

    with TestClient(app) as second_browser:
        tasks_url = f"{settings.API_V1_STR}/tasks/"
        assert second_browser.get(tasks_url).status_code == 401
        _create_guest(second_browser, "Second")
        second_tasks = second_browser.get(tasks_url)
        assert second_tasks.status_code == 200
        assert second_tasks.json()["count"] == 0

    owner_tasks = client.get(f"{settings.API_V1_STR}/tasks/")
    assert owner_tasks.status_code == 200
    assert owner_tasks.json()["count"] == 1


def test_expired_guest_cookie_is_rejected(
    client: TestClient, db: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(settings, "FASTAPI_ENV", "development")
    client.cookies.clear()
    owner_id = _create_guest(client)
    guest = db.exec(select(GuestSession).where(GuestSession.user_id == owner_id)).one()
    guest.expires_at = datetime.now(UTC) - timedelta(seconds=1)
    db.add(guest)
    db.commit()

    session_response = client.get(f"{settings.API_V1_STR}/guest/session")
    assert session_response.status_code == 200
    assert session_response.json()["authenticated"] is False
    assert "cadence_guest" not in client.cookies

    response = client.get(f"{settings.API_V1_STR}/tasks/")
    assert response.status_code == 401
    assert db.get(User, uuid.UUID(owner_id)) is not None


def test_ending_guest_session_revokes_access_without_deleting_data(
    client: TestClient, db: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(settings, "FASTAPI_ENV", "development")
    client.cookies.clear()
    owner_id = _create_guest(client, "Logout Owner")
    task = client.post(
        f"{settings.API_V1_STR}/tasks/",
        json={"title": "Keep data after ending session"},
    )
    assert task.status_code == 201

    ended = client.delete(f"{settings.API_V1_STR}/guest/session")
    assert ended.status_code == 200
    assert "cadence_guest" not in client.cookies
    assert client.get(f"{settings.API_V1_STR}/tasks/").status_code == 401
    assert db.get(User, uuid.UUID(owner_id)) is not None
    assert (
        db.exec(select(Task).where(Task.owner_id == uuid.UUID(owner_id))).first()
        is not None
    )
