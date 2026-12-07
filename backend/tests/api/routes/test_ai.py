from fastapi.testclient import TestClient

from app.core.config import settings
from app.core.rate_limit import ai_rate_limiter


def test_ai_suggestions_and_summary(
    client: TestClient, normal_user_token_headers: dict[str, str]
) -> None:
    ai_rate_limiter.clear()
    sugg_resp = client.post(
        f"{settings.API_V1_STR}/ai/suggestions",
        headers=normal_user_token_headers,
    )
    assert sugg_resp.status_code == 200
    sugg_data = sugg_resp.json()
    assert sugg_data["source"] in ("ai", "rules")
    assert len(sugg_data["suggestions"]) >= 1

    sum_resp = client.post(
        f"{settings.API_V1_STR}/ai/summary",
        headers=normal_user_token_headers,
        json={"period": "day"},
    )
    assert sum_resp.status_code == 200
    sum_data = sum_resp.json()
    assert sum_data["period"] == "day"
    assert sum_data["source"] in ("ai", "rules")
    assert len(sum_data["highlights"]) >= 1


def test_parse_task_endpoint(
    client: TestClient, normal_user_token_headers: dict[str, str]
) -> None:
    ai_rate_limiter.clear()
    resp = client.post(
        f"{settings.API_V1_STR}/tasks/parse",
        headers=normal_user_token_headers,
        json={"text": "Finish API docs 45m urgent tomorrow"},
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["estimated_minutes"] == 45
    assert data["priority"] == "urgent"
    assert data["due_date"] is not None
    assert "Finish API docs" in data["title"]


def test_ai_rate_limit_20_per_hour(
    client: TestClient, normal_user_token_headers: dict[str, str]
) -> None:
    ai_rate_limiter.clear()
    for _ in range(20):
        resp = client.post(
            f"{settings.API_V1_STR}/tasks/parse",
            headers=normal_user_token_headers,
            json={"text": "Quick check 15m"},
        )
        assert resp.status_code == 200

    blocked = client.post(
        f"{settings.API_V1_STR}/tasks/parse",
        headers=normal_user_token_headers,
        json={"text": "One too many"},
    )
    assert blocked.status_code == 429
    ai_rate_limiter.clear()
