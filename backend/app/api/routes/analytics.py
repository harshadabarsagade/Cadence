from __future__ import annotations

from collections import defaultdict
from datetime import UTC, datetime, timedelta

from fastapi import APIRouter, Query
from sqlmodel import SQLModel, select

from app.api.deps import CurrentUser, SessionDep
from app.models import Project, Task

router = APIRouter(prefix="/analytics", tags=["analytics"])


class AnalyticsOverview(SQLModel):
    completed_this_week: int
    planned_minutes: int
    estimate_accuracy_pct: float | None
    on_time_rate_pct: float | None
    total_tasks: int
    completed_tasks: int


class TrendPoint(SQLModel):
    date: str
    completed: int
    created: int


class AnalyticsTrendResponse(SQLModel):
    points: list[TrendPoint]


class CategoryStat(SQLModel):
    category: str
    total: int
    completed: int
    minutes: int


class AnalyticsCategoriesResponse(SQLModel):
    items: list[CategoryStat]


class AccuracyItem(SQLModel):
    title: str
    estimated_minutes: int
    actual_minutes: int


class AnalyticsAccuracyResponse(SQLModel):
    items: list[AccuracyItem]


def _aware_utc(dt: datetime) -> datetime:
    return dt.replace(tzinfo=UTC) if dt.tzinfo is None else dt.astimezone(UTC)


def _actual_minutes(task: Task) -> int | None:
    if task.started_at and task.completed_at:
        diff = (_aware_utc(task.completed_at) - _aware_utc(task.started_at)).total_seconds()
        return max(1, min(1440, round(diff / 60)))
    return None


@router.get("/overview", response_model=AnalyticsOverview)
def get_analytics_overview(
    session: SessionDep, current_user: CurrentUser
) -> AnalyticsOverview:
    tasks = list(
        session.exec(select(Task).where(Task.owner_id == current_user.id)).all()
    )
    now = datetime.now(UTC)
    week_ago = now - timedelta(days=7)

    done_tasks = [t for t in tasks if t.status == "done"]
    completed_this_week = sum(
        1
        for t in done_tasks
        if t.completed_at and _aware_utc(t.completed_at) >= week_ago
    )
    planned_minutes = sum(t.estimated_minutes or 30 for t in tasks)

    accuracy_ratios: list[float] = []
    for t in done_tasks:
        actual = _actual_minutes(t)
        if actual and t.estimated_minutes:
            ratio = 1.0 - min(1.0, abs(actual - t.estimated_minutes) / max(1, t.estimated_minutes))
            accuracy_ratios.append(ratio * 100.0)
    estimate_accuracy_pct = (
        round(sum(accuracy_ratios) / len(accuracy_ratios), 1)
        if accuracy_ratios
        else None
    )

    due_done = [t for t in done_tasks if t.due_date and t.completed_at]
    on_time_count = sum(
        1
        for t in due_done
        if t.completed_at
        and t.due_date
        and _aware_utc(t.completed_at) <= _aware_utc(t.due_date)
    )
    on_time_rate_pct = (
        round((on_time_count / len(due_done)) * 100.0, 1) if due_done else None
    )

    return AnalyticsOverview(
        completed_this_week=completed_this_week,
        planned_minutes=planned_minutes,
        estimate_accuracy_pct=estimate_accuracy_pct,
        on_time_rate_pct=on_time_rate_pct,
        total_tasks=len(tasks),
        completed_tasks=len(done_tasks),
    )


@router.get("/trend", response_model=AnalyticsTrendResponse)
def get_analytics_trend(
    session: SessionDep,
    current_user: CurrentUser,
    days: int = Query(default=14, ge=7, le=90),
) -> AnalyticsTrendResponse:
    tasks = list(
        session.exec(select(Task).where(Task.owner_id == current_user.id)).all()
    )
    today = datetime.now(UTC).date()
    start_day = today - timedelta(days=days - 1)

    completed_by_day: dict[str, int] = defaultdict(int)
    created_by_day: dict[str, int] = defaultdict(int)
    for t in tasks:
        if t.created_at:
            d = _aware_utc(t.created_at).date().isoformat()
            created_by_day[d] += 1
        if t.status == "done" and t.completed_at:
            d = _aware_utc(t.completed_at).date().isoformat()
            completed_by_day[d] += 1

    points: list[TrendPoint] = []
    for offset in range(days):
        day_str = (start_day + timedelta(days=offset)).isoformat()
        points.append(
            TrendPoint(
                date=day_str,
                completed=completed_by_day.get(day_str, 0),
                created=created_by_day.get(day_str, 0),
            )
        )
    return AnalyticsTrendResponse(points=points)


@router.get("/categories", response_model=AnalyticsCategoriesResponse)
def get_analytics_categories(
    session: SessionDep, current_user: CurrentUser
) -> AnalyticsCategoriesResponse:
    tasks = list(
        session.exec(select(Task).where(Task.owner_id == current_user.id)).all()
    )
    projects = list(
        session.exec(select(Project).where(Project.owner_id == current_user.id)).all()
    )
    proj_names = {p.id: p.name for p in projects}

    grouped: dict[str, list[Task]] = defaultdict(list)
    for t in tasks:
        label = proj_names.get(t.project_id, "General") if t.project_id else "General"
        grouped[label].append(t)

    items = [
        CategoryStat(
            category=cat,
            total=len(items_list),
            completed=sum(1 for t in items_list if t.status == "done"),
            minutes=sum(t.estimated_minutes or 30 for t in items_list),
        )
        for cat, items_list in sorted(grouped.items(), key=lambda kv: -len(kv[1]))
    ]
    return AnalyticsCategoriesResponse(items=items)


@router.get("/accuracy", response_model=AnalyticsAccuracyResponse)
def get_analytics_accuracy(
    session: SessionDep, current_user: CurrentUser
) -> AnalyticsAccuracyResponse:
    tasks = list(
        session.exec(select(Task).where(Task.owner_id == current_user.id)).all()
    )
    items: list[AccuracyItem] = []
    for t in tasks:
        if t.status != "done" or not t.estimated_minutes:
            continue
        actual = _actual_minutes(t)
        if actual is None:
            continue
        items.append(
            AccuracyItem(
                title=t.title[:32],
                estimated_minutes=t.estimated_minutes,
                actual_minutes=actual,
            )
        )
    return AnalyticsAccuracyResponse(items=items[:10])
