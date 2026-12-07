"""Runtime priority predictor for Cadence tasks."""

from __future__ import annotations

import json
from dataclasses import dataclass
from datetime import UTC, datetime
from functools import lru_cache
from typing import Any

import joblib
import pandas as pd

from app.ml.generate_data import (
    LOW_KEYWORDS,
    URGENT_KEYWORDS,
    PriorityLabel,
    compute_rule_priority,
)
from app.ml.train import METRICS_PATH, MODEL_PATH, MODEL_VERSION

DEFAULT_SYNTHETIC_NOTE = (
    "Metrics are evaluated on a 20% stratified holdout of 3,000 seeded "
    "synthetic tasks with 10% label noise, not real-world user outcomes."
)


@dataclass(frozen=True)
class PriorityPrediction:
    predicted_priority: PriorityLabel
    priority_confidence: float
    priority_reasons: list[str]


@lru_cache(maxsize=1)
def _load_model_bundle() -> dict[str, Any] | None:
    if not MODEL_PATH.exists():
        return None
    bundle = joblib.load(MODEL_PATH)
    if isinstance(bundle, dict) and "pipeline" in bundle:
        return bundle
    return None


@lru_cache(maxsize=1)
def get_model_info() -> dict[str, Any]:
    """Return model version, evaluation metrics, and synthetic data disclaimer."""
    if METRICS_PATH.exists():
        data = json.loads(METRICS_PATH.read_text(encoding="utf-8"))
        if isinstance(data, dict):
            return {
                "version": data.get("version", MODEL_VERSION),
                "best_model": data.get("best_model", "unknown"),
                "trained_at": data.get("trained_at"),
                "dataset": data.get("dataset", {}),
                "models": data.get("models", {}),
                "synthetic_data_note": data.get(
                    "synthetic_data_note", DEFAULT_SYNTHETIC_NOTE
                ),
            }
    return {
        "version": MODEL_VERSION,
        "best_model": "rules_fallback",
        "trained_at": None,
        "dataset": {},
        "models": {},
        "synthetic_data_note": DEFAULT_SYNTHETIC_NOTE,
    }


def _infer_category(title: str, project_name: str | None) -> str:
    combined = f"{title} {project_name or ''}".lower()
    if any(w in combined for w in ("bug", "api", "deploy", "pr", "code", "ci", "fix")):
        return "engineering"
    if any(w in combined for w in ("alert", "ssl", "incident", "runbook", "ops")):
        return "operations"
    if any(w in combined for w in ("roadmap", "launch", "user", "design", "spec")):
        return "product"
    if any(w in combined for w in ("tax", "doctor", "home", "personal", "groceries")):
        return "personal"
    return "product"


def _build_reasons(
    *,
    title: str,
    days_to_due: float,
    overdue: int,
    estimate: int,
    goal_linked: int,
    has_due_date: bool,
) -> list[str]:
    reasons: list[str] = []
    lower_title = title.lower()

    if has_due_date:
        if overdue == 1:
            reasons.append("Task is past its due date")
        elif days_to_due <= 1:
            reasons.append("Due within 24 hours")
        elif days_to_due <= 3:
            reasons.append("Due within 3 days")
        elif days_to_due <= 7:
            reasons.append("Due within the next week")

    matched_urgent = next((kw for kw in URGENT_KEYWORDS if kw in lower_title), None)
    if matched_urgent:
        reasons.append(f"Title signals urgency ('{matched_urgent}')")
    elif any(kw in lower_title for kw in LOW_KEYWORDS):
        reasons.append("Title suggests low-urgency backlog work")

    if goal_linked == 1:
        reasons.append("Linked to an active project")

    if estimate >= 120:
        reasons.append(f"Substantial time estimate ({estimate} min)")
    elif len(reasons) < 2:
        reasons.append(f"Estimated effort is {estimate} min")

    return reasons[:3]


def predict_task_priority(
    *,
    title: str,
    due_date: datetime | None = None,
    estimated_minutes: int | None = None,
    project_name: str | None = None,
    goal_linked: bool = False,
    now: datetime | None = None,
) -> PriorityPrediction:
    """Predict priority, confidence, and up to 3 human-readable reasons for a task."""
    ref_now = now or datetime.now(UTC)
    has_due_date = due_date is not None
    if due_date is not None:
        due_utc = due_date if due_date.tzinfo else due_date.replace(tzinfo=UTC)
        days_to_due = round((due_utc - ref_now).total_seconds() / 86400.0, 2)
    else:
        days_to_due = 14.0

    overdue = 1 if has_due_date and days_to_due < 0 else 0
    estimate = estimated_minutes if estimated_minutes is not None else 30
    effort = "low" if estimate <= 30 else ("medium" if estimate <= 90 else "high")
    category = _infer_category(title, project_name)

    lower_title = title.lower()
    if any(kw in lower_title for kw in URGENT_KEYWORDS):
        importance = 5
    elif any(kw in lower_title for kw in LOW_KEYWORDS):
        importance = 2
    else:
        importance = 3

    linked_int = 1 if goal_linked else 0
    reasons = _build_reasons(
        title=title,
        days_to_due=days_to_due,
        overdue=overdue,
        estimate=estimate,
        goal_linked=linked_int,
        has_due_date=has_due_date,
    )

    bundle = _load_model_bundle()
    if bundle is None:
        fallback = compute_rule_priority(
            days_to_due=days_to_due,
            overdue=overdue,
            importance=importance,
            category=category,
            goal_linked=linked_int,
            title=title,
        )
        return PriorityPrediction(
            predicted_priority=fallback,
            priority_confidence=0.75,
            priority_reasons=reasons,
        )

    pipeline = bundle["pipeline"]
    features = pd.DataFrame(
        [
            {
                "days_to_due": days_to_due,
                "overdue": overdue,
                "importance": importance,
                "estimate": estimate,
                "category": category,
                "effort": effort,
                "goal_linked": linked_int,
                "title": title,
            }
        ]
    )
    proba = pipeline.predict_proba(features)[0]
    classes = list(pipeline.classes_)
    best_idx = int(proba.argmax())
    predicted = str(classes[best_idx])
    confidence = round(float(proba[best_idx]), 4)

    valid_priority: PriorityLabel = (
        predicted  # type: ignore[assignment]
        if predicted in ("low", "medium", "high", "urgent")
        else "medium"
    )
    return PriorityPrediction(
        predicted_priority=valid_priority,
        priority_confidence=confidence,
        priority_reasons=reasons,
    )
