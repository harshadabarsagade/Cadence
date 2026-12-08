from __future__ import annotations

import re
from typing import Any

from app.ai.sarvam import SarvamProvider
from app.core.config import settings
from app.models import (
    CoachingTone,
    EnergyPeak,
    ProfileExtractResponse,
    ProfileExtractStarterTask,
)

ROLE_DEFAULTS: dict[str, dict[str, Any]] = {
    "student": {
        "categories": ["Coursework", "Assignments", "Exam Prep", "Projects"],
        "goals": [
            "Finish assignments ahead of deadlines",
            "Protect daily study blocks",
        ],
        "starter_tasks": [
            ("Outline upcoming assignment milestones", 45, "high", "Assignments"),
            ("Review lecture notes & problem set", 45, "medium", "Coursework"),
            ("Schedule weekly exam prep block", 30, "medium", "Exam Prep"),
        ],
        "session_minutes": 25,
        "energy_peak": "morning",
    },
    "developer": {
        "categories": ["Deep Coding", "Code Review", "Bugs & Ops", "Planning"],
        "goals": [
            "Protect uninterrupted coding blocks",
            "Clear PR reviews without context-switching",
        ],
        "starter_tasks": [
            ("Ship core feature implementation block", 60, "high", "Deep Coding"),
            ("Review open pull requests", 30, "medium", "Code Review"),
            ("Triage bug backlog & test failures", 45, "medium", "Bugs & Ops"),
        ],
        "session_minutes": 25,
        "energy_peak": "morning",
    },
    "founder": {
        "categories": ["Product", "Customers", "Fundraising & Ops", "Team"],
        "goals": [
            "Keep top product priorities moving daily",
            "Follow up with key customers",
        ],
        "starter_tasks": [
            ("Finalize weekly product priorities", 45, "high", "Product"),
            ("Follow up on 3 customer conversations", 30, "high", "Customers"),
            ("Review runway & weekly metrics", 30, "medium", "Fundraising & Ops"),
        ],
        "session_minutes": 25,
        "energy_peak": "morning",
    },
    "designer": {
        "categories": ["Design", "User Research", "Critique", "Handoff"],
        "goals": [
            "Keep uninterrupted Figma exploration time",
            "Prepare clean dev handoffs",
        ],
        "starter_tasks": [
            ("Iterate on core flow wireframes", 60, "high", "Design"),
            ("Synthesize recent user feedback notes", 30, "medium", "User Research"),
            ("Clean up component specs for handoff", 45, "medium", "Handoff"),
        ],
        "session_minutes": 25,
        "energy_peak": "afternoon",
    },
    "pm": {
        "categories": ["Roadmap", "Specs", "Stakeholders", "Analytics"],
        "goals": [
            "Keep specs unblocked for engineering",
            "Track weekly launch metrics",
        ],
        "starter_tasks": [
            ("Draft spec for next sprint priority", 45, "high", "Specs"),
            ("Review product funnel & activation metrics", 30, "medium", "Analytics"),
            ("Align stakeholders on upcoming milestones", 30, "medium", "Stakeholders"),
        ],
        "session_minutes": 25,
        "energy_peak": "morning",
    },
}

CATEGORY_KEYWORDS: list[tuple[str, tuple[str, ...]]] = [
    (
        "Deep Coding",
        (
            "code",
            "coding",
            "backend",
            "frontend",
            "api",
            "bug",
            "deploy",
            "python",
            "react",
            "typescript",
        ),
    ),
    ("Research", ("research", "paper", "study", "thesis", "read", "literature")),
    ("Writing", ("write", "writing", "doc", "docs", "blog", "proposal", "spec")),
    ("Design", ("design", "figma", "ui", "ux", "prototype", "wireframe")),
    (
        "Meetings & Syncs",
        ("meeting", "sync", "call", "standup", "client", "stakeholder"),
    ),
    ("Planning", ("plan", "roadmap", "sprint", "backlog", "strategy")),
    ("Coursework", ("class", "course", "exam", "homework", "assignment", "lecture")),
    ("Outreach", ("email", "outreach", "customer", "sales", "pitch", "demo")),
]


def _infer_role(role: str | None, text: str) -> str:
    if role and role.strip():
        return role.strip().lower()
    lowered = text.lower()
    if any(
        k in lowered
        for k in ("student", "university", "college", "thesis", "exam", "semester")
    ):
        return "student"
    if any(
        k in lowered for k in ("founder", "startup", "ceo", "cofounder", "fundrais")
    ):
        return "founder"
    if any(k in lowered for k in ("design", "figma", "ux", "ui")):
        return "designer"
    if any(k in lowered for k in ("product manager", "pm", "roadmap", "stakeholder")):
        return "pm"
    if any(
        k in lowered
        for k in ("engineer", "developer", "software", "backend", "frontend", "coding")
    ):
        return "developer"
    return "developer"


def _extract_rules(
    *,
    name: str | None,
    role: str | None,
    text: str,
) -> ProfileExtractResponse:
    inferred_role = _infer_role(role, text)
    defaults = ROLE_DEFAULTS.get(inferred_role, ROLE_DEFAULTS["developer"])
    lowered = text.lower()

    # Energy peak detection
    energy_peak: EnergyPeak = defaults["energy_peak"]
    if any(k in lowered for k in ("night", "evening", "late")):
        energy_peak = "evening"
    elif any(k in lowered for k in ("afternoon", "post-lunch")):
        energy_peak = "afternoon"
    elif any(k in lowered for k in ("morning", "early")):
        energy_peak = "morning"

    # Coaching tone detection
    coaching_tone: CoachingTone = "calm"
    if any(k in lowered for k in ("strict", "direct", "blunt", "no fluff", "fast")):
        coaching_tone = "direct"
    elif any(k in lowered for k in ("encourage", "motivat", "support", "friendly")):
        coaching_tone = "encouraging"

    # Work hours detection (e.g. "10am to 7pm" or "8:00-16:00")
    work_start = "09:00"
    work_end = "18:00"
    daily_capacity_minutes = 360

    hours_match = re.search(
        r"(\d{1,2})\s*(?:hours?|hrs?)\s*(?:a\s*day|daily|/day)?", lowered
    )
    if hours_match:
        hrs = max(1, min(12, int(hours_match.group(1))))
        daily_capacity_minutes = hrs * 60

    # Categories from text keywords + role defaults
    matched_categories: list[str] = []
    for cat, keywords in CATEGORY_KEYWORDS:
        if any(kw in lowered for kw in keywords) and cat not in matched_categories:
            matched_categories.append(cat)
    for cat in defaults["categories"]:
        if len(matched_categories) >= 4:
            break
        if cat not in matched_categories:
            matched_categories.append(cat)

    # Goals from text clauses or defaults
    goals: list[str] = []
    goal_match = re.findall(
        r"(?:want to|need to|focus on|goal is to|trying to)\s+([^.,;!\n]{6,70})",
        lowered,
    )
    for g in goal_match[:3]:
        cleaned = g.strip().capitalize()
        if cleaned and cleaned not in goals:
            goals.append(cleaned)
    if not goals:
        goals = list(defaults["goals"])

    # Starter tasks
    starter_tasks = [
        ProfileExtractStarterTask(
            title=title,
            estimated_minutes=est,
            priority=prio,
            category=cat,
        )
        for title, est, prio, cat in defaults["starter_tasks"]
    ]

    # Weekend work check
    work_days = [0, 1, 2, 3, 4]
    if "weekend" in lowered or "saturday" in lowered:
        work_days = [0, 1, 2, 3, 4, 5]

    return ProfileExtractResponse(
        name=name.strip() if name and name.strip() else None,
        role=inferred_role,
        about_text=text.strip(),
        goals=goals,
        focus_categories=matched_categories[:4],
        work_days=work_days,
        work_start=work_start,
        work_end=work_end,
        daily_capacity_minutes=daily_capacity_minutes,
        energy_peak=energy_peak,
        session_minutes=defaults["session_minutes"],
        coaching_tone=coaching_tone,
        starter_tasks=starter_tasks,
        source="rules",
    )


def extract_profile_preview(
    *,
    name: str | None,
    role: str | None,
    text: str,
) -> ProfileExtractResponse:
    """Extract profile settings using Sarvam, with deterministic rules fallback."""
    if settings.SARVAM_API_KEY:
        ai_result = SarvamProvider().extract_profile_preview(
            name=name, role=role, text=text
        )
        if ai_result is not None:
            return ai_result
    return _extract_rules(name=name, role=role, text=text)
