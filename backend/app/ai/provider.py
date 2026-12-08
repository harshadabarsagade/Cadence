from __future__ import annotations

from datetime import datetime
from typing import Any, Literal, Protocol

from sqlmodel import SQLModel

from app.models import Profile, Task, TaskPriority, TaskPublic
from app.services.planner import PlannerTodayResponse

AiSource = Literal["ai", "rules"]
SummaryPeriod = Literal["day", "week"]


class SuggestedTaskItem(SQLModel):
    title: str
    estimated_minutes: int = 30
    priority: TaskPriority = "medium"
    reason: str


class SuggestionsResponse(SQLModel):
    summary_note: str
    suggestions: list[SuggestedTaskItem]
    source: AiSource


class SummaryRequest(SQLModel):
    period: SummaryPeriod = "week"


class SummaryResponse(SQLModel):
    period: SummaryPeriod
    headline: str
    highlights: list[str]
    next_steps: list[str]
    source: AiSource


class TaskParseRequest(SQLModel):
    text: str


class TaskParseResponse(SQLModel):
    title: str
    estimated_minutes: int | None = None
    priority: TaskPriority = "medium"
    due_date: datetime | None = None
    source: AiSource


class VoiceCommandRequest(SQLModel):
    transcript: str
    lang: str = "en-IN"


class VoiceCommandResponse(SQLModel):
    reply_text: str
    source: AiSource
    actions: list[dict[str, Any]] = []
    created_tasks: list[TaskPublic] = []
    updated_tasks: list[TaskPublic] = []
    tasks: list[TaskPublic] = []
    plan: PlannerTodayResponse | None = None
    summary: SummaryResponse | None = None
    confirmation_required: bool = False


class LLMProvider(Protocol):
    def generate_suggestions(
        self, *, profile: Profile, tasks: list[Task]
    ) -> SuggestionsResponse | None: ...

    def generate_summary(
        self, *, profile: Profile, tasks: list[Task], period: SummaryPeriod
    ) -> SummaryResponse | None: ...

    def parse_task(self, *, text: str) -> TaskParseResponse | None: ...

    def parse_voice_command(
        self, *, profile: Profile, tasks: list[Task], transcript: str, lang: str
    ) -> dict[str, Any] | None: ...


def get_llm_provider() -> LLMProvider:
    """Return Sarvam when configured, otherwise use deterministic rules."""
    from app.ai.rules import RulesProvider
    from app.ai.sarvam import SarvamProvider
    from app.core.config import settings

    if settings.SARVAM_API_KEY:
        return SarvamProvider()
    return RulesProvider()
