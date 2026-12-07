from __future__ import annotations

from app.ai.provider import SummaryPeriod
from app.models import Profile, Task


def build_suggestions_prompt(*, profile: Profile, tasks: list[Task]) -> str:
    active = [t for t in tasks if t.status != "done"][:12]
    task_lines = "\n".join(
        f"- [{t.priority}] {t.title} ({t.estimated_minutes or 30}m)"
        for t in active
    ) or "- No active tasks yet"
    goals = ", ".join(profile.goals) if profile.goals else "General focus"
    return (
        f"You are Cadence, a {profile.coaching_tone} productivity assistant.\n"
        f"User role: {profile.role or 'General'}\n"
        f"Goals: {goals}\n"
        f"Daily capacity: {profile.daily_capacity_minutes}m, peak: {profile.energy_peak}\n"
        f"Active tasks:\n{task_lines}\n\n"
        "Return ONLY valid JSON with:\n"
        "- summary_note (1-2 concise sentences matching the coaching tone)\n"
        "- suggestions (array of 3 objects with title, estimated_minutes [15..120], priority [low|medium|high|urgent], reason)"
    )


def build_summary_prompt(
    *, profile: Profile, tasks: list[Task], period: SummaryPeriod
) -> str:
    done = [t for t in tasks if t.status == "done"][:15]
    active = [t for t in tasks if t.status != "done"][:10]
    done_lines = "\n".join(f"- {t.title}" for t in done) or "- None"
    active_lines = "\n".join(f"- [{t.priority}] {t.title}" for t in active) or "- None"
    return (
        f"You are Cadence, a {profile.coaching_tone} productivity assistant.\n"
        f"Create a {period} review.\n"
        f"Completed:\n{done_lines}\n"
        f"Remaining:\n{active_lines}\n\n"
        "Return ONLY valid JSON with:\n"
        "- headline (1 concise sentence)\n"
        "- highlights (array of 2-3 short strings)\n"
        "- next_steps (array of 2-3 short actionable strings)"
    )


def build_parse_task_prompt(*, text: str) -> str:
    return (
        "Parse this natural language task into structured fields.\n"
        f"Input: {text}\n\n"
        "Return ONLY valid JSON with:\n"
        "- title (clean concise task title)\n"
        "- estimated_minutes (int or null)\n"
        "- priority (one of: low, medium, high, urgent)\n"
        "- due_date (ISO 8601 UTC datetime string or null)"
    )
