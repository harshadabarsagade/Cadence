"""Synthetic dataset generator for Cadence task priority prediction.

Generates 3,000 seeded synthetic task rows using documented priority rules
plus 10% label noise so models can be trained and evaluated reproducibly
without real user data.
"""

from __future__ import annotations

import logging
from pathlib import Path
from typing import Literal

import numpy as np
import pandas as pd

logger = logging.getLogger(__name__)

PriorityLabel = Literal["low", "medium", "high", "urgent"]
PRIORITIES: tuple[PriorityLabel, ...] = ("low", "medium", "high", "urgent")
CATEGORIES: tuple[str, ...] = (
    "engineering",
    "product",
    "operations",
    "personal",
    "admin",
)
EFFORTS: tuple[str, ...] = ("low", "medium", "high")
ESTIMATE_CHOICES: tuple[int, ...] = (15, 30, 45, 60, 90, 120, 180, 240)

URGENT_KEYWORDS: tuple[str, ...] = (
    "urgent",
    "hotfix",
    "blocker",
    "outage",
    "critical",
    "deadline",
)
LOW_KEYWORDS: tuple[str, ...] = (
    "optional",
    "someday",
    "cleanup",
    "backlog",
)

TITLE_TEMPLATES: dict[str, tuple[str, ...]] = {
    "engineering": (
        "Fix auth token refresh bug",
        "Deploy hotfix for API timeout",
        "Investigate production outage",
        "Review pull request for planner",
        "Refactor database query cleanup",
        "Resolve critical CI blocker",
    ),
    "product": (
        "Finalize Q3 roadmap draft",
        "Prepare launch deadline checklist",
        "Write user interview summary",
        "Update onboarding copy",
        "Explore optional dark mode ideas",
    ),
    "operations": (
        "Renew SSL certificate before deadline",
        "Audit cloud billing alerts",
        "Rotate staging secrets",
        "Update incident runbook",
        "Archive someday vendor notes",
    ),
    "personal": (
        "Submit tax filing before deadline",
        "Book annual health checkup",
        "Organize desk cables cleanup",
        "Plan weekend groceries",
    ),
    "admin": (
        "Approve team expense reports",
        "Prepare quarterly budget review",
        "Clean up backlog permissions",
        "Order office supplies optional",
    ),
}


def compute_rule_priority(
    *,
    days_to_due: float,
    overdue: int,
    importance: int,
    category: str,
    goal_linked: int,
    title: str,
) -> PriorityLabel:
    """Documented deterministic scoring rules for task priority."""
    score = 0
    if overdue == 1:
        score += 4
    elif days_to_due <= 1:
        score += 3
    elif days_to_due <= 3:
        score += 2
    elif days_to_due <= 7:
        score += 1

    if importance >= 4:
        score += 2
    elif importance == 3:
        score += 1

    if goal_linked == 1:
        score += 1

    if category in {"engineering", "operations"}:
        score += 1

    lower_title = title.lower()
    if any(kw in lower_title for kw in URGENT_KEYWORDS):
        score += 2
    if any(kw in lower_title for kw in LOW_KEYWORDS):
        score -= 1

    if score >= 6:
        return "urgent"
    if score >= 4:
        return "high"
    if score >= 2:
        return "medium"
    return "low"


def generate_synthetic_dataset(
    n_rows: int = 3000,
    seed: int = 42,
    noise_rate: float = 0.10,
) -> pd.DataFrame:
    """Generate a reproducible synthetic dataset with documented rules and label noise."""
    rng = np.random.default_rng(seed)

    rows: list[dict[str, object]] = []
    for _ in range(n_rows):
        category = str(rng.choice(CATEGORIES, p=[0.30, 0.25, 0.15, 0.15, 0.15]))
        title = str(rng.choice(TITLE_TEMPLATES[category]))
        days_to_due = float(np.round(rng.uniform(-4.0, 21.0), 1))
        overdue = 1 if days_to_due < 0 else 0
        importance = int(rng.choice([1, 2, 3, 4, 5], p=[0.10, 0.20, 0.30, 0.25, 0.15]))
        estimate = int(rng.choice(ESTIMATE_CHOICES))
        effort = "low" if estimate <= 30 else ("medium" if estimate <= 90 else "high")
        goal_linked = int(rng.choice([0, 1], p=[0.45, 0.55]))

        true_priority = compute_rule_priority(
            days_to_due=days_to_due,
            overdue=overdue,
            importance=importance,
            category=category,
            goal_linked=goal_linked,
            title=title,
        )

        label: PriorityLabel = true_priority
        if rng.random() < noise_rate:
            other_labels = [p for p in PRIORITIES if p != true_priority]
            label = other_labels[int(rng.integers(0, len(other_labels)))]

        rows.append(
            {
                "title": title,
                "days_to_due": days_to_due,
                "overdue": overdue,
                "importance": importance,
                "estimate": estimate,
                "category": category,
                "effort": effort,
                "goal_linked": goal_linked,
                "priority": label,
            }
        )

    return pd.DataFrame(rows)


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    df = generate_synthetic_dataset()
    out_path = Path(__file__).parent / "artifacts" / "synthetic_tasks.csv"
    out_path.parent.mkdir(parents=True, exist_ok=True)
    df.to_csv(out_path, index=False)
    logger.info("Generated %d synthetic rows at %s", len(df), out_path)
