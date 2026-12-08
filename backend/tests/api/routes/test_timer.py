from __future__ import annotations

import pytest
from fastapi.testclient import TestClient
from sqlmodel import Session

from app.core.config import settings
from app.main import app
from app.models import FocusSession


def test_focus_timer_is_persistent_and_guest_scoped(
    client: TestClient, db: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(settings, "FASTAPI_ENV", "development")
    client.cookies.clear()

    guest = client.post(
        f"{settings.API_V1_STR}/guest/session",
        json={"full_name": "Timer Owner"},
    )
    assert guest.status_code == 200
    owner_id = guest.json()["id"]

    task = client.post(
        f"{settings.API_V1_STR}/tasks/",
        json={"title": "Timer task"},
    )
    assert task.status_code == 201

    started = client.post(
        f"{settings.API_V1_STR}/timer/sessions",
        json={"target_minutes": 5, "task_id": task.json()["id"]},
    )
    assert started.status_code == 201
    session_id = started.json()["id"]
    assert started.json()["owner_id"] == owner_id

    with TestClient(app) as second_browser:
        second_guest = second_browser.post(
            f"{settings.API_V1_STR}/guest/session",
            json={"full_name": "Other Guest"},
        )
        assert second_guest.status_code == 200
        assert second_browser.get(f"{settings.API_V1_STR}/timer/active").json() is None
        cross_owner = second_browser.post(
            f"{settings.API_V1_STR}/timer/sessions",
            json={"target_minutes": 5, "task_id": task.json()["id"]},
        )
        assert cross_owner.status_code == 404

    paused = client.post(f"{settings.API_V1_STR}/timer/active/pause")
    assert paused.status_code == 200
    assert paused.json()["running_since"] is None
    assert paused.json()["status"] == "active"

    resumed = client.post(f"{settings.API_V1_STR}/timer/active/resume")
    assert resumed.status_code == 200
    assert resumed.json()["running_since"] is not None

    completed = client.post(f"{settings.API_V1_STR}/timer/active/complete")
    assert completed.status_code == 200
    assert completed.json()["status"] == "completed"
    assert completed.json()["remaining_seconds"] >= 0
    assert client.get(f"{settings.API_V1_STR}/timer/active").json() is None

    db.expire_all()
    stored = db.get(FocusSession, session_id)
    assert stored is not None
    assert str(stored.owner_id) == owner_id
    assert stored.status == "completed"
