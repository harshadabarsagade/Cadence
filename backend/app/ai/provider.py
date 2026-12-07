from __future__ import annotations

from datetime import datetime
from typing import Literal, Protocol

from sqlmodel import SQLModel

from app.models import Profile, Task, TaskPriority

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


class LLMProvider(Protocol):
    def generate_suggestions(
        self, *, profile: Profile, tasks: list[Task]
    ) -> SuggestionsResponse | None: ...

    def generate_summary(
        self, *, profile: Profile, tasks: list[Task], period: SummaryPeriod
    ) -> SummaryResponse | None: ...

    def parse_task(self, *, text: str) -> TaskParseResponse | None: ...
