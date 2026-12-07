import uuid
from datetime import UTC, date, datetime

from fastapi.testclient import TestClient

from app.core.config import settings
from app.models import Profile, Task
from app.services.planner import build_daily_plan, compute_category_multipliers


def _make_profile(**kwargs: object) -> Profile:
    defaults: dict[str, object] = {
        "user_id": uuid.uuid4(),
        "work_days": [0, 1, 2, 3, 4],
        "daily_capacity_minutes": 180,
        "energy_peak": "morning",
        "session_minutes": 45,
        "goals": ["Ship API"],
        "focus_categories": ["Backend"],
    }
    defaults.update(kwargs)
    return Profile(**defaults)  # type: ignore[arg-type]


def _make_task(title: str, **kwargs: object) -> Task:
    defaults: dict[str, object] = {
        "title": title,
        "owner_id": uuid.uuid4(),
        "status": "todo",
        "priority": "medium",
        "estimated_minutes": 30,
    }
    defaults.update(kwargs)
    return Task(**defaults)  # type: ignore[arg-type]


def test_planner_prioritizes_overdue_tasks_and_places_deep_in_peak() -> None:
    profile = _make_profile(energy_peak="afternoon", daily_capacity_minutes=180)
    overdue = _make_task(
        "Overdue bugfix",
        priority="high",
        estimated_minutes=60,
        due_date=datetime(2026, 12, 5, 12, 0, tzinfo=UTC),
    )
    later = _make_task(
        "Future task",
        priority="high",
        estimated_minutes=30,
        due_date=datetime(2026, 12, 20, 12, 0, tzinfo=UTC),
    )
    plan = build_daily_plan(
        tasks=[later, overdue],
        profile=profile,
        target_date=date(2026, 12, 7),
    )
    assert plan.blocks[0].task_id == overdue.id
    assert plan.blocks[0].slot == "afternoon"
    assert plan.scheduled_minutes == 90


def test_planner_zero_capacity_puts_all_in_at_risk() -> None:
    profile = _make_profile(daily_capacity_minutes=0)
    t1 = _make_task("Task one", estimated_minutes=30)
    plan = build_daily_plan(
        tasks=[t1],
        profile=profile,
        target_date=date(2026, 12, 7),  # Monday
    )
    assert plan.scheduled_minutes == 0
    assert len(plan.blocks) == 0
    assert len(plan.at_risk) == 1
    assert plan.at_risk[0].reason == "Zero daily capacity"


def test_planner_splits_oversized_task_into_session_chunks() -> None:
    profile = _make_profile(daily_capacity_minutes=120, session_minutes=45)
    big_task = _make_task("Deep architecture work", priority="high", estimated_minutes=100)
    plan = build_daily_plan(
        tasks=[big_task],
        profile=profile,
        target_date=date(2026, 12, 7),
    )
    assert len(plan.blocks) == 3
    assert [b.minutes for b in plan.blocks] == [45, 45, 10]
    assert [b.part_index for b in plan.blocks] == [1, 2, 3]
    assert all(b.part_total == 3 for b in plan.blocks)
    assert plan.scheduled_minutes == 100
    assert plan.at_risk == []


def test_planner_non_work_day() -> None:
    profile = _make_profile(work_days=[0, 1, 2, 3, 4], daily_capacity_minutes=240)
    t1 = _make_task("Weekend task", estimated_minutes=30)
    plan = build_daily_plan(
        tasks=[t1],
        profile=profile,
        target_date=date(2026, 12, 6),  # Sunday (weekday=6)
    )
    assert plan.is_work_day is False
    assert plan.daily_capacity_minutes == 0
    assert len(plan.blocks) == 0
    assert len(plan.at_risk) == 1
    assert plan.at_risk[0].reason == "Non-work day"


def test_planner_timezone_boundary() -> None:
    # 2026-12-07T22:00:00Z is Dec 7 in UTC, but Dec 8 (03:30 IST) in Asia/Kolkata
    profile = _make_profile(daily_capacity_minutes=180)
    boundary_task = _make_task(
        "Boundary task",
        priority="medium",
        estimated_minutes=30,
        due_date=datetime(2026, 12, 7, 22, 0, tzinfo=UTC),
    )
    plan_utc = build_daily_plan(
        tasks=[boundary_task],
        profile=profile,
        target_date=date(2026, 12, 8),
        timezone="UTC",
    )
    plan_ist = build_daily_plan(
        tasks=[boundary_task],
        profile=profile,
        target_date=date(2026, 12, 8),
        timezone="Asia/Kolkata",
    )
    # In UTC on Dec 8, task due Dec 7 is overdue (urgency >= 3.0 -> score >= 5.0)
    # In Asia/Kolkata on Dec 8, task due Dec 8 is due today (urgency = 2.5 -> score = 4.5)
    assert plan_utc.blocks[0].score > plan_ist.blocks[0].score


def test_category_multiplier_clamping_with_five_samples() -> None:
    proj_id = uuid.uuid4()
    done_tasks = [
        _make_task(f"Done {i}", status="done", project_id=proj_id) for i in range(5)
    ]
    few_tasks = [_make_task(f"Few {i}", status="done") for i in range(4)]
    mults = compute_category_multipliers(done_tasks + few_tasks)
    assert mults[str(proj_id)] == 1.5  # 0.5 + 1.0, within [0.5, 2.0]
    assert mults["general"] == 1.0  # < 5 samples -> 1.0


def test_planner_today_endpoint(
    client: TestClient, normal_user_token_headers: dict[str, str]
) -> None:
    resp = client.get(
        f"{settings.API_V1_STR}/planner/today?date=2026-12-07&timezone=Asia/Kolkata",
        headers=normal_user_token_headers,
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["date"] == "2026-12-07"
    assert data["timezone"] == "Asia/Kolkata"
    assert "blocks" in data
    assert "at_risk" in data
