from __future__ import annotations

import math
import uuid
from collections import defaultdict
from datetime import UTC, date, datetime
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from sqlmodel import SQLModel

from app.models import EnergyPeak, Profile, Task

PRIORITY_WEIGHTS: dict[str, float] = {
    "urgent": 4.0,
    "high": 3.0,
    "medium": 2.0,
    "low": 1.0,
}

ALL_SLOTS: tuple[EnergyPeak, ...] = ("morning", "afternoon", "evening")


class PlannedBlock(SQLModel):
    task_id: uuid.UUID
    title: str
    priority: str
    minutes: int
    part_index: int
    part_total: int
    score: float
    slot: EnergyPeak
    is_deep: bool
    due_date: datetime | None = None


class AtRiskTask(SQLModel):
    task_id: uuid.UUID
    title: str
    priority: str
    estimated_minutes: int
    unscheduled_minutes: int
    score: float
    reason: str
    due_date: datetime | None = None


class PlannerTodayResponse(SQLModel):
    date: date
    timezone: str
    is_work_day: bool
    daily_capacity_minutes: int
    scheduled_minutes: int
    remaining_minutes: int
    energy_peak: str
    blocks: list[PlannedBlock]
    at_risk: list[AtRiskTask]


def resolve_timezone(tz_name: str | None) -> ZoneInfo:
    if not tz_name:
        return ZoneInfo("UTC")
    try:
        return ZoneInfo(tz_name)
    except ZoneInfoNotFoundError:
        return ZoneInfo("UTC")


def _to_local_date(dt: datetime, tz: ZoneInfo) -> date:
    aware = dt.replace(tzinfo=UTC) if dt.tzinfo is None else dt
    return aware.astimezone(tz).date()


def compute_urgency(
    due_date: datetime | None, target_date: date, tz: ZoneInfo
) -> float:
    if due_date is None:
        return 0.0
    due_local = _to_local_date(due_date, tz)
    delta_days = (due_local - target_date).days
    if delta_days < 0:
        return 3.0 + min(2.0, abs(delta_days) * 0.25)
    if delta_days == 0:
        return 2.5
    if delta_days <= 2:
        return 1.5
    if delta_days <= 7:
        return 0.75
    return 0.0


def compute_goal_boost(task: Task, profile: Profile) -> float:
    haystack = f"{task.title} {task.description or ''}".lower()
    for category in profile.focus_categories:
        cat_clean = category.strip().lower()
        if len(cat_clean) >= 3 and cat_clean in haystack:
            return 1.0
    for goal in profile.goals:
        words = [w for w in goal.lower().split() if len(w) >= 4]
        if any(w in haystack for w in words):
            return 1.0
    return 0.0


def compute_category_multipliers(all_tasks: list[Task]) -> dict[str, float]:
    """Compute per-project/category multiplier clamped to [0.5, 2.0] when >= 5 samples."""
    grouped: dict[str, list[Task]] = defaultdict(list)
    for t in all_tasks:
        key = str(t.project_id) if t.project_id is not None else "general"
        grouped[key].append(t)

    multipliers: dict[str, float] = {}
    for key, items in grouped.items():
        if len(items) < 5:
            multipliers[key] = 1.0
            continue
        done_count = sum(1 for t in items if t.status == "done")
        completion_rate = done_count / len(items)
        raw = 0.5 + completion_rate
        multipliers[key] = max(0.5, min(2.0, round(raw, 3)))
    return multipliers


PEAK_MAP: dict[str, EnergyPeak] = {
    "morning": "morning",
    "afternoon": "afternoon",
    "evening": "evening",
}


def _slot_order(energy_peak: str, is_deep: bool) -> tuple[EnergyPeak, ...]:
    peak: EnergyPeak = PEAK_MAP.get(energy_peak, "morning")
    others = tuple(s for s in ALL_SLOTS if s != peak)
    if is_deep:
        return (peak, *others)
    return (*others, peak)


def build_daily_plan(
    *,
    tasks: list[Task],
    profile: Profile,
    target_date: date,
    timezone: str = "UTC",
) -> PlannerTodayResponse:
    tz = resolve_timezone(timezone)
    tz_label = str(tz)
    is_work_day = target_date.weekday() in profile.work_days

    if not is_work_day:
        effective_capacity = 0
        overflow_reason = "Non-work day"
    elif profile.daily_capacity_minutes <= 0:
        effective_capacity = 0
        overflow_reason = "Zero daily capacity"
    else:
        effective_capacity = profile.daily_capacity_minutes
        overflow_reason = "Exceeds daily capacity"

    multipliers = compute_category_multipliers(tasks)
    active_tasks = [t for t in tasks if t.status != "done"]

    scored: list[tuple[float, date, datetime, Task]] = []
    for t in active_tasks:
        p_weight = PRIORITY_WEIGHTS.get(t.priority, 2.0)
        urgency = compute_urgency(t.due_date, target_date, tz)
        goal = compute_goal_boost(t, profile)
        cat_key = str(t.project_id) if t.project_id is not None else "general"
        mult = multipliers.get(cat_key, 1.0)
        score = round((p_weight + urgency + goal) * mult, 3)
        due_sort = _to_local_date(t.due_date, tz) if t.due_date else date.max
        created_sort = t.created_at or datetime.min.replace(tzinfo=UTC)
        scored.append((score, due_sort, created_sort, t))

    scored.sort(key=lambda item: (-item[0], item[1], item[2]))

    session_len = max(5, profile.session_minutes or 25)
    remaining = effective_capacity
    blocks: list[PlannedBlock] = []
    at_risk: list[AtRiskTask] = []

    for score, _, _, task in scored:
        est = task.estimated_minutes or 30
        is_deep = task.priority in ("urgent", "high") or est >= session_len
        preferred_slots = _slot_order(profile.energy_peak, is_deep)
        slot = preferred_slots[0]

        if remaining <= 0:
            at_risk.append(
                AtRiskTask(
                    task_id=task.id,
                    title=task.title,
                    priority=task.priority,
                    estimated_minutes=est,
                    unscheduled_minutes=est,
                    score=score,
                    reason=overflow_reason,
                    due_date=task.due_date,
                )
            )
            continue

        if est <= remaining:
            part_total = max(1, math.ceil(est / session_len))
            left = est
            for idx in range(1, part_total + 1):
                chunk = min(session_len, left)
                blocks.append(
                    PlannedBlock(
                        task_id=task.id,
                        title=task.title,
                        priority=task.priority,
                        minutes=chunk,
                        part_index=idx,
                        part_total=part_total,
                        score=score,
                        slot=slot,
                        is_deep=is_deep,
                        due_date=task.due_date,
                    )
                )
                left -= chunk
            remaining -= est
        elif est > session_len and remaining >= session_len:
            # Schedule as many full session blocks as fit, put remainder in at_risk
            fit_chunks = remaining // session_len
            scheduled_for_task = fit_chunks * session_len
            total_parts = max(1, math.ceil(est / session_len))
            for idx in range(1, fit_chunks + 1):
                blocks.append(
                    PlannedBlock(
                        task_id=task.id,
                        title=task.title,
                        priority=task.priority,
                        minutes=session_len,
                        part_index=idx,
                        part_total=total_parts,
                        score=score,
                        slot=slot,
                        is_deep=is_deep,
                        due_date=task.due_date,
                    )
                )
            remaining -= scheduled_for_task
            at_risk.append(
                AtRiskTask(
                    task_id=task.id,
                    title=task.title,
                    priority=task.priority,
                    estimated_minutes=est,
                    unscheduled_minutes=est - scheduled_for_task,
                    score=score,
                    reason="Partially scheduled; remainder exceeds daily capacity",
                    due_date=task.due_date,
                )
            )
        else:
            at_risk.append(
                AtRiskTask(
                    task_id=task.id,
                    title=task.title,
                    priority=task.priority,
                    estimated_minutes=est,
                    unscheduled_minutes=est,
                    score=score,
                    reason=overflow_reason,
                    due_date=task.due_date,
                )
            )

    scheduled_minutes = effective_capacity - remaining
    return PlannerTodayResponse(
        date=target_date,
        timezone=tz_label,
        is_work_day=is_work_day,
        daily_capacity_minutes=effective_capacity,
        scheduled_minutes=scheduled_minutes,
        remaining_minutes=remaining,
        energy_peak=profile.energy_peak,
        blocks=blocks,
        at_risk=at_risk,
    )
