from fastapi.testclient import TestClient

from app.core.config import settings


def test_analytics_endpoints(
    client: TestClient, guest_session_headers: dict[str, str]
) -> None:
    # Create and complete a task so analytics has data
    create_resp = client.post(
        f"{settings.API_V1_STR}/tasks/",
        headers=guest_session_headers,
        json={
            "title": "Analytics test task",
            "estimated_minutes": 45,
            "priority": "high",
            "status": "in_progress",
        },
    )
    assert create_resp.status_code == 201
    task_id = create_resp.json()["id"]

    done_resp = client.patch(
        f"{settings.API_V1_STR}/tasks/{task_id}",
        headers=guest_session_headers,
        json={"status": "done"},
    )
    assert done_resp.status_code == 200

    for path in ("overview", "trend", "categories", "accuracy"):
        resp = client.get(
            f"{settings.API_V1_STR}/analytics/{path}",
            headers=guest_session_headers,
        )
        assert resp.status_code == 200
