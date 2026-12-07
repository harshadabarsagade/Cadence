from datetime import UTC, datetime, timedelta

from fastapi.testclient import TestClient

from app.core.config import settings
from app.ml.predictor import predict_task_priority


def test_predict_task_priority_urgent_overdue() -> None:
    now = datetime.now(UTC)
    result = predict_task_priority(
        title="Deploy hotfix for critical API outage",
        due_date=now - timedelta(days=1),
        estimated_minutes=60,
        project_name="Backend",
        goal_linked=True,
        now=now,
    )
    assert result.predicted_priority in ("high", "urgent")
    assert 0.0 <= result.priority_confidence <= 1.0
    assert 1 <= len(result.priority_reasons) <= 3
    assert any("past its due date" in r.lower() for r in result.priority_reasons)


def test_predict_task_priority_low_optional() -> None:
    now = datetime.now(UTC)
    result = predict_task_priority(
        title="Optional backlog cleanup someday",
        due_date=now + timedelta(days=18),
        estimated_minutes=15,
        project_name=None,
        goal_linked=False,
        now=now,
    )
    assert result.predicted_priority in ("low", "medium")
    assert 0.0 <= result.priority_confidence <= 1.0
    assert 1 <= len(result.priority_reasons) <= 3


def test_create_task_auto_predicts_priority(
    client: TestClient, normal_user_token_headers: dict[str, str]
) -> None:
    due = (datetime.now(UTC) - timedelta(days=1)).isoformat()
    r = client.post(
        f"{settings.API_V1_STR}/tasks/",
        headers=normal_user_token_headers,
        json={
            "title": "Urgent hotfix for production blocker",
            "due_date": due,
            "estimated_minutes": 45,
        },
    )
    assert r.status_code == 201
    body = r.json()
    assert body["predicted_priority"] in ("low", "medium", "high", "urgent")
    assert body["priority"] == body["predicted_priority"]
    assert isinstance(body["priority_confidence"], float)
    assert 0.0 <= body["priority_confidence"] <= 1.0
    assert isinstance(body["priority_reasons"], list)
    assert 1 <= len(body["priority_reasons"]) <= 3


def test_get_ml_model_info(client: TestClient) -> None:
    r = client.get(f"{settings.API_V1_STR}/ml/model-info")
    assert r.status_code == 200
    body = r.json()
    assert body["version"] == "1.0.0"
    assert "synthetic" in body["synthetic_data_note"].lower()
    assert "rules_baseline" in body["models"]
    assert "logistic_regression" in body["models"]
    assert "random_forest" in body["models"]
    assert body["best_model"] in ("logistic_regression", "random_forest")
