from __future__ import annotations

import json
from datetime import datetime
from typing import Any

import httpx

from app.ai.prompts import (
    build_parse_task_prompt,
    build_suggestions_prompt,
    build_summary_prompt,
    build_voice_command_prompt,
)
from app.ai.provider import (
    SuggestedTaskItem,
    SuggestionsResponse,
    SummaryPeriod,
    SummaryResponse,
    TaskParseResponse,
)
from app.core.config import settings
from app.models import Profile, Task, TaskPriority

PRIORITY_MAP: dict[str, TaskPriority] = {
    "low": "low",
    "medium": "medium",
    "high": "high",
    "urgent": "urgent",
}


class GeminiProvider:
    """Gemini REST provider; returns None when unconfigured or on error."""

    def _call_json(self, prompt: str) -> dict[str, Any] | None:
        if not settings.GEMINI_API_KEY:
            return None
        url = (
            f"https://generativelanguage.googleapis.com/v1beta/models/"
            f"{settings.GEMINI_MODEL}:generateContent?key={settings.GEMINI_API_KEY}"
        )
        payload = {
            "contents": [{"parts": [{"text": prompt}]}],
            "generationConfig": {
                "responseMimeType": "application/json",
                "temperature": 0.3,
            },
        }
        try:
            with httpx.Client(timeout=10.0) as client:
                resp = client.post(url, json=payload)
                resp.raise_for_status()
                data = resp.json()
            raw_text = data["candidates"][0]["content"]["parts"][0]["text"]
            parsed = json.loads(raw_text)
            return parsed if isinstance(parsed, dict) else None
        except Exception:
            return None

    def generate_suggestions(
        self, *, profile: Profile, tasks: list[Task]
    ) -> SuggestionsResponse | None:
        parsed = self._call_json(
            build_suggestions_prompt(profile=profile, tasks=tasks)
        )
        if not parsed:
            return None
        items_raw = parsed.get("suggestions") or []
        items: list[SuggestedTaskItem] = []
        for raw in items_raw[:4]:
            if not isinstance(raw, dict):
                continue
            prio = PRIORITY_MAP.get(str(raw.get("priority", "medium")).lower(), "medium")
            items.append(
                SuggestedTaskItem(
                    title=str(raw.get("title", "Focus block"))[:255],
                    estimated_minutes=max(
                        10, min(240, int(raw.get("estimated_minutes", 30)))
                    ),
                    priority=prio,
                    reason=str(raw.get("reason", "Suggested based on your current queue."))[:300],
                )
            )
        if not items:
            return None
        return SuggestionsResponse(
            summary_note=str(parsed.get("summary_note", ""))[:500],
            suggestions=items,
            source="ai",
        )

    def generate_summary(
        self, *, profile: Profile, tasks: list[Task], period: SummaryPeriod
    ) -> SummaryResponse | None:
        parsed = self._call_json(
            build_summary_prompt(profile=profile, tasks=tasks, period=period)
        )
        if not parsed:
            return None
        highlights = [str(h)[:240] for h in (parsed.get("highlights") or [])[:4]]
        next_steps = [str(n)[:240] for n in (parsed.get("next_steps") or [])[:4]]
        headline = str(parsed.get("headline", "")).strip()
        if not headline:
            return None
        return SummaryResponse(
            period=period,
            headline=headline[:400],
            highlights=highlights,
            next_steps=next_steps,
            source="ai",
        )

    def parse_task(self, *, text: str) -> TaskParseResponse | None:
        parsed = self._call_json(build_parse_task_prompt(text=text))
        if not parsed:
            return None
        title = str(parsed.get("title") or text).strip()[:255]
        est_raw = parsed.get("estimated_minutes")
        est = max(5, min(1440, int(est_raw))) if est_raw is not None else None
        prio = PRIORITY_MAP.get(str(parsed.get("priority", "medium")).lower(), "medium")
        due_dt: datetime | None = None
        if parsed.get("due_date"):
            try:
                due_dt = datetime.fromisoformat(str(parsed["due_date"]).replace("Z", "+00:00"))
            except ValueError:
                due_dt = None
        return TaskParseResponse(
            title=title,
            estimated_minutes=est,
            priority=prio,
            due_date=due_dt,
            source="ai",
        )

    def parse_voice_command(
        self,
        *,
        profile: Profile,
        tasks: list[Task],
        transcript: str,
        lang: str,
    ) -> dict[str, Any] | None:
        parsed = self._call_json(
            build_voice_command_prompt(
                profile=profile, tasks=tasks, transcript=transcript, lang=lang
            )
        )
        if parsed and isinstance(parsed.get("reply_text"), str):
            actions = parsed.get("actions")
            if isinstance(actions, list):
                return {
                    "reply_text": parsed["reply_text"].strip(),
                    "source": "ai",
                    "actions": [a for a in actions if isinstance(a, dict)],
                }
        return None
