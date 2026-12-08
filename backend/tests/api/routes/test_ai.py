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


def test_sarvam_provider_success_and_fallback(monkeypatch: object) -> None:
    import httpx
    from _pytest.monkeypatch import MonkeyPatch

    from app.ai.provider import get_llm_provider
    from app.ai.sarvam import SarvamProvider

    assert isinstance(monkeypatch, MonkeyPatch)
    monkeypatch.setattr(settings, "SARVAM_API_KEY", "test-sarvam-key")

    class _FakeResp:
        def raise_for_status(self) -> None:
            return None

        def json(self) -> dict[str, object]:
            return {
                "choices": [
                    {
                        "message": {
                            "content": (
                                '{"title": "Ship Sarvam integration", '
                                '"estimated_minutes": 40, "priority": "high", '
                                '"due_date": null}'
                            )
                        }
                    }
                ]
            }

    class _FakeClient:
        def __init__(self, *args: object, **kwargs: object) -> None:
            pass

        def __enter__(self) -> _FakeClient:
            return self

        def __exit__(self, *args: object) -> None:
            return None

        def post(self, *args: object, **kwargs: object) -> _FakeResp:
            return _FakeResp()

    monkeypatch.setattr(httpx, "Client", _FakeClient)
    provider = get_llm_provider()
    assert isinstance(provider, SarvamProvider)
    parsed = provider.parse_task(text="Ship Sarvam integration 40m high")
    assert parsed.source == "ai"
    assert parsed.title == "Ship Sarvam integration"
    assert parsed.estimated_minutes == 40
    assert parsed.priority == "high"

    # Now test fallback to RulesProvider on httpx error
    class _FailingClient(_FakeClient):
        def post(self, *args: object, **kwargs: object) -> _FakeResp:
            raise httpx.ConnectError("network down")

    monkeypatch.setattr(httpx, "Client", _FailingClient)
    fallback_parsed = provider.parse_task(text="Write unit tests 25m urgent")
    assert fallback_parsed.source == "rules"
    assert fallback_parsed.estimated_minutes == 25
    assert fallback_parsed.priority == "urgent"


def test_voice_command_create_start_complete(
    client: TestClient, normal_user_token_headers: dict[str, str]
) -> None:
    ai_rate_limiter.clear()

    # 1. Create a task via voice command
    create_resp = client.post(
        f"{settings.API_V1_STR}/ai/voice-command",
        headers=normal_user_token_headers,
        json={
            "transcript": "Add task to Prepare Q3 roadmap 45m urgent",
            "lang": "en-IN",
        },
    )
    assert create_resp.status_code == 200
    create_data = create_resp.json()
    assert create_data["source"] in ("ai", "rules")
    assert len(create_data["created_tasks"]) == 1
    created_task = create_data["created_tasks"][0]
    assert "Prepare Q3 roadmap" in created_task["title"]
    assert created_task["estimated_minutes"] == 45
    assert created_task["priority"] == "urgent"

    # 2. Start the task via voice command
    start_resp = client.post(
        f"{settings.API_V1_STR}/ai/voice-command",
        headers=normal_user_token_headers,
        json={"transcript": "Start roadmap", "lang": "en-IN"},
    )
    assert start_resp.status_code == 200
    start_data = start_resp.json()
    assert len(start_data["updated_tasks"]) == 1
    assert start_data["updated_tasks"][0]["status"] == "in_progress"

    # 3. Complete the task via voice command
    complete_resp = client.post(
        f"{settings.API_V1_STR}/ai/voice-command",
        headers=normal_user_token_headers,
        json={"transcript": "Complete roadmap", "lang": "en-IN"},
    )
    assert complete_resp.status_code == 200
    complete_data = complete_resp.json()
    assert len(complete_data["updated_tasks"]) == 1
    assert complete_data["updated_tasks"][0]["status"] == "done"


def test_ambiguous_voice_input_does_not_create_task(
    client: TestClient, normal_user_token_headers: dict[str, str]
) -> None:
    ai_rate_limiter.clear()
    before = client.get(
        f"{settings.API_V1_STR}/tasks?page=1&page_size=100",
        headers=normal_user_token_headers,
    )
    assert before.status_code == 200
    before_count = before.json()["count"]

    response = client.post(
        f"{settings.API_V1_STR}/ai/voice-command",
        headers=normal_user_token_headers,
        json={"transcript": "hello ji hello", "lang": "hi-IN"},
    )

    assert response.status_code == 200
    data = response.json()
    assert data["actions"] == []
    assert data["created_tasks"] == []
    assert data["confirmation_required"] is False
    assert "कोई बदलाव नहीं" in data["reply_text"]

    after = client.get(
        f"{settings.API_V1_STR}/tasks?page=1&page_size=100",
        headers=normal_user_token_headers,
    )
    assert after.status_code == 200
    assert after.json()["count"] == before_count
    ai_rate_limiter.clear()


def test_voice_list_update_plan_summary_and_delete_safety(
    client: TestClient,
    normal_user_token_headers: dict[str, str],
    monkeypatch: object,
) -> None:
    from _pytest.monkeypatch import MonkeyPatch

    assert isinstance(monkeypatch, MonkeyPatch)
    monkeypatch.setattr(settings, "SARVAM_API_KEY", "")
    ai_rate_limiter.clear()
    task_response = client.post(
        f"{settings.API_V1_STR}/tasks/",
        headers=normal_user_token_headers,
        json={"title": "Prepare launch plan", "priority": "medium"},
    )
    assert task_response.status_code == 201

    list_response = client.post(
        f"{settings.API_V1_STR}/ai/voice-command",
        headers=normal_user_token_headers,
        json={"transcript": "List tasks", "lang": "en-IN"},
    )
    assert list_response.status_code == 200
    assert any(
        task["title"] == "Prepare launch plan" for task in list_response.json()["tasks"]
    )

    update_response = client.post(
        f"{settings.API_V1_STR}/ai/voice-command",
        headers=normal_user_token_headers,
        json={
            "transcript": "Update Prepare launch plan to high priority",
            "lang": "en-IN",
        },
    )
    assert update_response.status_code == 200
    updated = update_response.json()["updated_tasks"]
    assert len(updated) == 1
    assert updated[0]["priority"] == "high"

    plan_response = client.post(
        f"{settings.API_V1_STR}/ai/voice-command",
        headers=normal_user_token_headers,
        json={"transcript": "Plan my day", "lang": "en-IN"},
    )
    assert plan_response.status_code == 200
    assert plan_response.json()["plan"] is not None

    summary_response = client.post(
        f"{settings.API_V1_STR}/ai/voice-command",
        headers=normal_user_token_headers,
        json={"transcript": "Give me a summary", "lang": "en-IN"},
    )
    assert summary_response.status_code == 200
    assert summary_response.json()["summary"] is not None

    delete_response = client.post(
        f"{settings.API_V1_STR}/ai/voice-command",
        headers=normal_user_token_headers,
        json={
            "transcript": "Delete Prepare launch plan",
            "lang": "en-IN",
        },
    )
    assert delete_response.status_code == 200
    assert delete_response.json()["confirmation_required"] is True
    assert delete_response.json()["updated_tasks"] == []
    assert "No changes were made" in delete_response.json()["reply_text"]

    persisted_task = client.get(
        f"{settings.API_V1_STR}/tasks/{task_response.json()['id']}",
        headers=normal_user_token_headers,
    )
    assert persisted_task.status_code == 200
    assert persisted_task.json()["title"] == "Prepare launch plan"
    ai_rate_limiter.clear()


def test_hinglish_task_command_and_tts_language(
    client: TestClient,
    normal_user_token_headers: dict[str, str],
    monkeypatch: object,
) -> None:
    from _pytest.monkeypatch import MonkeyPatch

    from app.api.routes.ai import _voice_language_for_tts

    assert isinstance(monkeypatch, MonkeyPatch)
    monkeypatch.setattr(settings, "SARVAM_API_KEY", "")
    ai_rate_limiter.clear()
    response = client.post(
        f"{settings.API_V1_STR}/ai/voice-command",
        headers=normal_user_token_headers,
        json={
            "transcript": "Task bana Prepare my notes 25m urgent",
            "lang": "auto",
        },
    )
    assert response.status_code == 200
    created = response.json()["created_tasks"]
    assert len(created) == 1
    assert created[0]["title"] == "Prepare my notes"
    assert created[0]["priority"] == "urgent"
    assert _voice_language_for_tts("auto", "Mera kaam dikhao") == "hi-IN"
    ai_rate_limiter.clear()


def test_guest_voice_websocket_accepts_text_without_sarvam(
    client: TestClient,
) -> None:
    from app.services.guest_sessions import GUEST_COOKIE_NAME

    ai_rate_limiter.clear()
    guest_response = client.post(f"{settings.API_V1_STR}/guest/session")
    assert guest_response.status_code == 200
    guest_token = client.cookies.get(GUEST_COOKIE_NAME)
    assert guest_token

    with client.websocket_connect(
        f"{settings.API_V1_STR}/ai/voice-agent/ws",
        headers={
            "origin": settings.FRONTEND_HOST,
            "cookie": f"{GUEST_COOKIE_NAME}={guest_token}",
        },
    ) as websocket:
        assert websocket.receive_json() == {"type": "state", "state": "idle"}
        websocket.send_json({"type": "text", "text": "hello ji hello"})
        assert websocket.receive_json()["type"] == "transcript.final"
        assert websocket.receive_json() == {"type": "state", "state": "thinking"}
        result = websocket.receive_json()
        assert result["type"] == "command.result"
        assert result["data"]["actions"] == []
        assert result["data"]["created_tasks"] == []
        assert websocket.receive_json() == {"type": "state", "state": "idle"}

        websocket.send_json({"type": "start"})
        error = websocket.receive_json()
        assert error["type"] == "error"
        assert "SARVAM_API_KEY" in error["message"]
        assert websocket.receive_json() == {"type": "state", "state": "error"}
    ai_rate_limiter.clear()
