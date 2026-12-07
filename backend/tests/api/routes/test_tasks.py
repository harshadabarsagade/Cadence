import uuid

from fastapi.testclient import TestClient
from sqlmodel import Session, select

from app.core.config import settings
from app.crud import create_user
from app.models import TaskEvent, UserCreate
from tests.utils.user import user_authentication_headers
from tests.utils.utils import random_email, random_lower_string


def _create_other_user_headers(client: TestClient, db: Session) -> dict[str, str]:
    email = random_email()
    password = random_lower_string()
    create_user(session=db, user_create=UserCreate(email=email, password=password))
    return user_authentication_headers(client=client, email=email, password=password)


def test_create_task_and_events(
    client: TestClient, normal_user_token_headers: dict[str, str], db: Session
) -> None:
    project = client.post(
        f"{settings.API_V1_STR}/projects/",
        headers=normal_user_token_headers,
        json={"name": "Sprint 1"},
    ).json()

    data = {
        "title": "Write API docs",
        "description": "Document projects and tasks endpoints",
        "priority": "high",
        "estimated_minutes": 45,
        "project_id": project["id"],
    }
    r = client.post(
        f"{settings.API_V1_STR}/tasks/",
        headers=normal_user_token_headers,
        json=data,
    )
    assert r.status_code == 201
    content = r.json()
    assert content["title"] == data["title"]
    assert content["status"] == "todo"
    assert content["priority"] == "high"
    assert content["estimated_minutes"] == 45
    assert content["project_id"] == project["id"]

    events = db.exec(
        select(TaskEvent).where(TaskEvent.task_id == uuid.UUID(content["id"]))
    ).all()
    assert len(events) == 1
    assert events[0].event_type == "created"


def test_read_tasks_filters_and_pagination(
    client: TestClient, normal_user_token_headers: dict[str, str]
) -> None:
    unique = random_lower_string()[:8]
    proj = client.post(
        f"{settings.API_V1_STR}/projects/",
        headers=normal_user_token_headers,
        json={"name": f"Proj {unique}"},
    ).json()

    t1 = client.post(
        f"{settings.API_V1_STR}/tasks/",
        headers=normal_user_token_headers,
        json={
            "title": f"Fix bug {unique}",
            "status": "todo",
            "priority": "urgent",
            "project_id": proj["id"],
        },
    ).json()
    client.post(
        f"{settings.API_V1_STR}/tasks/",
        headers=normal_user_token_headers,
        json={
            "title": f"Write test {unique}",
            "status": "done",
            "priority": "low",
        },
    )

    r = client.get(
        f"{settings.API_V1_STR}/tasks/",
        headers=normal_user_token_headers,
        params={"status": "todo", "project_id": proj["id"], "q": unique},
    )
    assert r.status_code == 200
    body = r.json()
    assert body["count"] == 1
    assert body["data"][0]["id"] == t1["id"]

    r_paged = client.get(
        f"{settings.API_V1_STR}/tasks/",
        headers=normal_user_token_headers,
        params={"q": unique, "page": 1, "page_size": 1},
    )
    assert r_paged.status_code == 200
    assert r_paged.json()["count"] == 2
    assert len(r_paged.json()["data"]) == 1


def test_task_lifecycle_actions(
    client: TestClient, normal_user_token_headers: dict[str, str], db: Session
) -> None:
    created = client.post(
        f"{settings.API_V1_STR}/tasks/",
        headers=normal_user_token_headers,
        json={"title": "Lifecycle task"},
    ).json()
    task_id = created["id"]

    r_start = client.post(
        f"{settings.API_V1_STR}/tasks/{task_id}/start",
        headers=normal_user_token_headers,
    )
    assert r_start.status_code == 200
    assert r_start.json()["status"] == "in_progress"
    assert r_start.json()["started_at"] is not None

    r_prio = client.patch(
        f"{settings.API_V1_STR}/tasks/{task_id}/priority",
        headers=normal_user_token_headers,
        json={"priority": "urgent"},
    )
    assert r_prio.status_code == 200
    assert r_prio.json()["priority"] == "urgent"

    r_complete = client.post(
        f"{settings.API_V1_STR}/tasks/{task_id}/complete",
        headers=normal_user_token_headers,
    )
    assert r_complete.status_code == 200
    assert r_complete.json()["status"] == "done"
    assert r_complete.json()["completed_at"] is not None

    events = db.exec(
        select(TaskEvent).where(TaskEvent.task_id == uuid.UUID(task_id))
    ).all()
    event_types = {e.event_type for e in events}
    assert {"created", "started", "priority_changed", "completed"}.issubset(event_types)


def test_task_user_isolation(
    client: TestClient, normal_user_token_headers: dict[str, str], db: Session
) -> None:
    other_headers = _create_other_user_headers(client, db)
    other_project = client.post(
        f"{settings.API_V1_STR}/projects/",
        headers=other_headers,
        json={"name": "Other User Project"},
    ).json()
    other_task = client.post(
        f"{settings.API_V1_STR}/tasks/",
        headers=other_headers,
        json={"title": "Secret Task", "project_id": other_project["id"]},
    ).json()
    task_id = other_task["id"]

    # Cannot link own task to another user's project
    r_cross_proj = client.post(
        f"{settings.API_V1_STR}/tasks/",
        headers=normal_user_token_headers,
        json={"title": "Sneaky", "project_id": other_project["id"]},
    )
    assert r_cross_proj.status_code == 404

    # All endpoints return 404 for another user's task
    assert (
        client.get(
            f"{settings.API_V1_STR}/tasks/{task_id}",
            headers=normal_user_token_headers,
        ).status_code
        == 404
    )
    assert (
        client.patch(
            f"{settings.API_V1_STR}/tasks/{task_id}",
            headers=normal_user_token_headers,
            json={"title": "Hijacked"},
        ).status_code
        == 404
    )
    assert (
        client.post(
            f"{settings.API_V1_STR}/tasks/{task_id}/start",
            headers=normal_user_token_headers,
        ).status_code
        == 404
    )
    assert (
        client.post(
            f"{settings.API_V1_STR}/tasks/{task_id}/complete",
            headers=normal_user_token_headers,
        ).status_code
        == 404
    )
    assert (
        client.patch(
            f"{settings.API_V1_STR}/tasks/{task_id}/priority",
            headers=normal_user_token_headers,
            json={"priority": "low"},
        ).status_code
        == 404
    )
    assert (
        client.delete(
            f"{settings.API_V1_STR}/tasks/{task_id}",
            headers=normal_user_token_headers,
        ).status_code
        == 404
    )


def test_update_and_delete_task(
    client: TestClient, normal_user_token_headers: dict[str, str]
) -> None:
    created = client.post(
        f"{settings.API_V1_STR}/tasks/",
        headers=normal_user_token_headers,
        json={"title": "Old Title"},
    ).json()
    task_id = created["id"]

    r_patch = client.patch(
        f"{settings.API_V1_STR}/tasks/{task_id}",
        headers=normal_user_token_headers,
        json={"title": "New Title", "estimated_minutes": 30},
    )
    assert r_patch.status_code == 200
    assert r_patch.json()["title"] == "New Title"
    assert r_patch.json()["estimated_minutes"] == 30

    r_del = client.delete(
        f"{settings.API_V1_STR}/tasks/{task_id}",
        headers=normal_user_token_headers,
    )
    assert r_del.status_code == 200
    assert r_del.json()["message"] == "Task deleted successfully"

    r_after = client.get(
        f"{settings.API_V1_STR}/tasks/{task_id}",
        headers=normal_user_token_headers,
    )
    assert r_after.status_code == 404
