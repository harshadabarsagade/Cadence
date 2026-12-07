from __future__ import annotations

import re
from datetime import UTC, datetime, timedelta

from app.ai.provider import (
    SuggestedTaskItem,
    SuggestionsResponse,
    SummaryPeriod,
    SummaryResponse,
    TaskParseResponse,
)
from app.models import Profile, Task, TaskPriority

TONE_PREFIX: dict[str, str] = {
    "calm": "Keep your pace steady today.",
    "direct": "Focus on the highest-leverage items first.",
    "encouraging": "You're building great momentum—here's a clear next step.",
}


class RulesProvider:
    """Deterministic English rules fallback when Gemini is unavailable."""

    def generate_suggestions(
        self, *, profile: Profile, tasks: list[Task]
    ) -> SuggestionsResponse:
        active = [t for t in tasks if t.status != "done"]
        done = [t for t in tasks if t.status == "done"]
        tone_note = TONE_PREFIX.get(profile.coaching_tone, TONE_PREFIX["calm"])

        total_est = sum(t.estimated_minutes or 30 for t in active)
        cap = max(60, profile.daily_capacity_minutes)
        if total_est > cap:
            summary_note = (
                f"{tone_note} Your active queue ({total_est}m) exceeds your "
                f"{cap}m daily capacity—consider deferring lower-priority items."
            )
        elif not active:
            summary_note = (
                f"{tone_note} Your queue is clear ({len(done)} completed). "
                "Add a small planning or review block."
            )
        else:
            summary_note = (
                f"{tone_note} You have {len(active)} active tasks ({total_est}m total), "
                f"fitting comfortably within your {cap}m capacity."
            )

        suggestions: list[SuggestedTaskItem] = []

        # 1. Suggest breaking down any oversized task
        oversized = [
            t
            for t in active
            if (t.estimated_minutes or 30) > max(45, profile.session_minutes)
        ]
        if oversized:
            top = oversized[0]
            suggestions.append(
                SuggestedTaskItem(
                    title=f"Outline first {profile.session_minutes}m milestone for: {top.title}"[:255],
                    estimated_minutes=min(45, profile.session_minutes),
                    priority="high",
                    reason="Breaks an oversized task into a single focus block.",
                )
            )

        # 2. Suggest a goal-aligned block if goals exist
        if profile.goals:
            goal = profile.goals[0]
            suggestions.append(
                SuggestedTaskItem(
                    title=f"Advance goal: {goal}"[:255],
                    estimated_minutes=profile.session_minutes or 45,
                    priority="high",
                    reason="Directly aligned with your primary profile goal.",
                )
            )

        # 3. Suggest a quick triage/wrap-up block
        suggestions.append(
            SuggestedTaskItem(
                title="15m backlog triage & tomorrow prep",
                estimated_minutes=15,
                priority="low",
                reason="Keeps your Today plan realistic and overload-free.",
            )
        )

        # Ensure 3 suggestions
        if len(suggestions) < 3:
            suggestions.append(
                SuggestedTaskItem(
                    title="Deep focus block during energy peak",
                    estimated_minutes=profile.session_minutes or 45,
                    priority="medium",
                    reason=f"Scheduled to match your {profile.energy_peak} energy peak.",
                )
            )

        return SuggestionsResponse(
            summary_note=summary_note,
            suggestions=suggestions[:3],
            source="rules",
        )

    def generate_summary(
        self, *, profile: Profile, tasks: list[Task], period: SummaryPeriod
    ) -> SummaryResponse:
        done = [t for t in tasks if t.status == "done"]
        active = [t for t in tasks if t.status != "done"]
        high_open = [t for t in active if t.priority in ("high", "urgent")]

        done_mins = sum(t.estimated_minutes or 30 for t in done)
        period_label = "Today's" if period == "day" else "This week's"
        tone_note = TONE_PREFIX.get(profile.coaching_tone, TONE_PREFIX["calm"])

        headline = (
            f"{period_label} snapshot: {len(done)} tasks completed "
            f"(~{done_mins}m), {len(active)} remaining. {tone_note}"
        )

        highlights = [
            f"Completed {len(done)} task(s) across your workspace.",
            f"{len(high_open)} high/urgent task(s) currently in queue."
            if high_open
            else "No urgent backlog bottlenecks right now.",
        ]
        if profile.focus_categories:
            highlights.append(
                f"Active focus areas: {', '.join(profile.focus_categories[:3])}."
            )

        next_steps: list[str] = []
        if high_open:
            next_steps.append(
                f"Start with '{high_open[0].title}' during your {profile.energy_peak} peak."
            )
        elif active:
            next_steps.append(
                f"Pick '{active[0].title}' as your next {profile.session_minutes}m block."
            )
        else:
            next_steps.append("Add 1-2 starter tasks for your next work session.")
        next_steps.append("Review estimated vs actual times in Insights to sharpen future plans.")

        return SummaryResponse(
            period=period,
            headline=headline,
            highlights=highlights,
            next_steps=next_steps,
            source="rules",
        )

    def parse_task(self, *, text: str) -> TaskParseResponse:
        raw = text.strip()
        lowered = raw.lower()

        # Priority extraction
        priority: TaskPriority = "medium"
        if any(w in lowered for w in ("urgent", "asap", "immediately", "critical")):
            priority = "urgent"
        elif any(w in lowered for w in ("high priority", "important", "must", "p1")):
            priority = "high"
        elif any(w in lowered for w in ("low priority", "whenever", "someday", "minor")):
            priority = "low"

        # Duration extraction (e.g. "45m", "45 min", "2h", "1.5 hours")
        estimated_minutes: int | None = None
        min_match = re.search(r"\b(\d{1,3})\s*(?:m|min|mins|minutes?)\b", lowered)
        hr_match = re.search(r"\b(\d+(?:\.\d+)?)\s*(?:h|hr|hrs|hours?)\b", lowered)
        if min_match:
            estimated_minutes = max(5, min(1440, int(min_match.group(1))))
        elif hr_match:
            estimated_minutes = max(5, min(1440, int(float(hr_match.group(1)) * 60)))

        # Relative due date
        due_date: datetime | None = None
        now = datetime.now(UTC)
        if "today" in lowered:
            due_date = now.replace(hour=17, minute=0, second=0, microsecond=0)
        elif "tomorrow" in lowered:
            due_date = (now + timedelta(days=1)).replace(
                hour=17, minute=0, second=0, microsecond=0
            )
        elif "next week" in lowered:
            due_date = (now + timedelta(days=7)).replace(
                hour=17, minute=0, second=0, microsecond=0
            )

        # Clean title
        title = re.sub(
            r"\b(?:urgent|asap|high priority|low priority|today|tomorrow|next week)\b",
            "",
            raw,
            flags=re.IGNORECASE,
        )
        title = re.sub(
            r"\b\d+(?:\.\d+)?\s*(?:m|min|mins|minutes?|h|hr|hrs|hours?)\b",
            "",
            title,
            flags=re.IGNORECASE,
        )
        title = re.sub(r"\s+", " ", title).strip(" ,.-")
        if not title:
            title = raw[:255]

        return TaskParseResponse(
            title=title[:255],
            estimated_minutes=estimated_minutes,
            priority=priority,
            due_date=due_date,
            source="rules",
        )

    def parse_voice_command(
        self,
        *,
        profile: Profile,
        tasks: list[Task],
        transcript: str,
        lang: str,
    ) -> dict[str, object]:
        del profile
        raw = transcript.strip()
        lowered = raw.lower()
        is_hi = lang.startswith("hi")
        active = [t for t in tasks if t.status != "done"]

        def _match_task(candidates: list[Task]) -> Task | None:
            for t in candidates:
                words = [w for w in re.findall(r"[a-z0-9]+", t.title.lower()) if len(w) > 2]
                if any(w in lowered for w in words):
                    return t
            return candidates[0] if candidates else None

        if any(k in lowered for k in ("complete", "done", "finish", "mark done", "पूरा", "खत्म", "हो गया")):
            target = _match_task(active)
            if target is not None:
                reply = (
                    f"'{target.title}' पूरा कर दिया गया है।"
                    if is_hi
                    else f"Marked '{target.title}' as complete."
                )
                return {
                    "reply_text": reply,
                    "source": "rules",
                    "actions": [{"type": "complete_task", "task_id": str(target.id), "title_match": target.title}],
                }
            return {
                "reply_text": "कोई सक्रिय कार्य नहीं मिला।" if is_hi else "No active task found to complete.",
                "source": "rules",
                "actions": [],
            }

        if any(k in lowered for k in ("start", "begin", "resume", "शुरू")):
            todo_tasks = [t for t in active if t.status == "todo"] or active
            target = _match_task(todo_tasks)
            if target is not None:
                reply = (
                    f"'{target.title}' शुरू कर दिया गया है।"
                    if is_hi
                    else f"Started '{target.title}'."
                )
                return {
                    "reply_text": reply,
                    "source": "rules",
                    "actions": [{"type": "start_task", "task_id": str(target.id), "title_match": target.title}],
                }
            return {
                "reply_text": "शुरू करने के लिए कोई कार्य नहीं मिला।" if is_hi else "No task found to start.",
                "source": "rules",
                "actions": [],
            }

        if any(k in lowered for k in ("replan", "reschedule", "प्लान")):
            return {
                "reply_text": "आपका आज का प्लान अपडेट कर दिया गया है।" if is_hi else "Updated your plan for today.",
                "source": "rules",
                "actions": [{"type": "replan"}],
            }

        parsed = self.parse_task(text=raw)
        reply = (
            f"नया कार्य जोड़ा गया: '{parsed.title}'।"
            if is_hi
            else f"Added task '{parsed.title}'."
        )
        return {
            "reply_text": reply,
            "source": "rules",
            "actions": [
                {
                    "type": "create_task",
                    "title": parsed.title,
                    "priority": parsed.priority,
                    "estimated_minutes": parsed.estimated_minutes,
                    "due_date": parsed.due_date.isoformat() if parsed.due_date else None,
                }
            ],
        }
