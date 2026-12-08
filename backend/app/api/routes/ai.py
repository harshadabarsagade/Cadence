from __future__ import annotations

import asyncio
import base64
import json
import re
import time
import uuid
from datetime import UTC, datetime
from typing import Any
from urllib.parse import urlencode, urlsplit

from fastapi import APIRouter, HTTPException, WebSocket, WebSocketDisconnect, status
from sqlmodel import Session, select
from websockets.asyncio.client import ClientConnection, connect
from websockets.exceptions import WebSocketException
from websockets.typing import Subprotocol

from app.ai.provider import (
    SuggestionsResponse,
    SummaryRequest,
    SummaryResponse,
    TaskParseRequest,
    TaskParseResponse,
    VoiceCommandRequest,
    VoiceCommandResponse,
    get_llm_provider,
)
from app.ai.rules import RulesProvider
from app.api.deps import CurrentUser, SessionDep
from app.core.config import settings
from app.core.db import engine
from app.core.rate_limit import ai_rate_limiter
from app.ml.predictor import predict_task_priority
from app.models import (
    AiOutput,
    Profile,
    Task,
    TaskCreate,
    TaskEvent,
    TaskPriority,
    TaskPublic,
    TaskUpdate,
    User,
    get_datetime_utc,
)
from app.services.guest_sessions import GUEST_COOKIE_NAME, get_active_guest_session
from app.services.planner import build_daily_plan, resolve_timezone

router = APIRouter(prefix="/ai", tags=["ai"])
tasks_parse_router = APIRouter(prefix="/tasks", tags=["tasks"])

AI_LIMIT_PER_HOUR = 20
AI_WINDOW_SECONDS = 3600
SARVAM_STT_URL = "wss://api.sarvam.ai/speech-to-text-realtime/ws"
SARVAM_TTS_URL = "wss://api.sarvam.ai/text-to-speech/ws"
SUPPORTED_VOICE_ACTIONS = {
    "create_task",
    "start_task",
    "complete_task",
    "update_task",
    "list_tasks",
    "plan_day",
    "summary",
}
HINGLISH_HINTS = {
    "aaj",
    "batao",
    "chahiye",
    "dikhao",
    "hai",
    "hain",
    "kaam",
    "kar",
    "karo",
    "kya",
    "mera",
    "meri",
    "mujhe",
}

_rules = RulesProvider()


def _enforce_ai_rate_limit(user_id: str) -> None:
    if not ai_rate_limiter.allow(
        f"ai:{user_id}", limit=AI_LIMIT_PER_HOUR, window_seconds=AI_WINDOW_SECONDS
    ):
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="AI rate limit exceeded (20 calls/hour). Please try again later.",
        )


def _load_profile_and_tasks(
    session: Session, user_id: uuid.UUID, onboarding_completed: bool
) -> tuple[Profile, list[Task]]:
    profile = session.exec(select(Profile).where(Profile.user_id == user_id)).first()
    if profile is None:
        profile = Profile(
            user_id=user_id,
            onboarding_completed=onboarding_completed,
        )
    tasks = list(session.exec(select(Task).where(Task.owner_id == user_id)).all())
    return profile, tasks


def _record_output(
    session: Session,
    *,
    user_id: uuid.UUID,
    kind: str,
    source: str,
    payload: dict[str, object],
) -> None:
    record = AiOutput(
        user_id=user_id,
        kind=kind,
        source=source,
        payload=payload,
    )
    session.add(record)
    session.commit()


@router.post("/suggestions", response_model=SuggestionsResponse)
def get_ai_suggestions(
    session: SessionDep, current_user: CurrentUser
) -> SuggestionsResponse:
    """Generate personalised task suggestions with Sarvam or rules fallback."""
    _enforce_ai_rate_limit(str(current_user.id))
    profile, tasks = _load_profile_and_tasks(
        session, current_user.id, current_user.onboarding_completed
    )
    result = get_llm_provider().generate_suggestions(profile=profile, tasks=tasks)
    if result is None:
        result = _rules.generate_suggestions(profile=profile, tasks=tasks)
    _record_output(
        session,
        user_id=current_user.id,
        kind="suggestions",
        source=result.source,
        payload=result.model_dump(mode="json"),
    )
    return result


@router.post("/summary", response_model=SummaryResponse)
def get_ai_summary(
    session: SessionDep, current_user: CurrentUser, body: SummaryRequest
) -> SummaryResponse:
    """Generate a day or week synthesis with Sarvam or rules fallback."""
    _enforce_ai_rate_limit(str(current_user.id))
    profile, tasks = _load_profile_and_tasks(
        session, current_user.id, current_user.onboarding_completed
    )
    result = get_llm_provider().generate_summary(
        profile=profile, tasks=tasks, period=body.period
    )
    if result is None:
        result = _rules.generate_summary(
            profile=profile, tasks=tasks, period=body.period
        )
    _record_output(
        session,
        user_id=current_user.id,
        kind="summary",
        source=result.source,
        payload=result.model_dump(mode="json"),
    )
    return result


@tasks_parse_router.post("/parse", response_model=TaskParseResponse)
def parse_natural_language_task(
    session: SessionDep, current_user: CurrentUser, body: TaskParseRequest
) -> TaskParseResponse:
    """Parse natural language text into structured task fields."""
    _enforce_ai_rate_limit(str(current_user.id))
    result = get_llm_provider().parse_task(text=body.text)
    if result is None:
        result = _rules.parse_task(text=body.text)
    _record_output(
        session,
        user_id=current_user.id,
        kind="parse",
        source=result.source,
        payload=result.model_dump(mode="json"),
    )
    return result


def _find_task_for_action(tasks: list[Task], action: dict[str, Any]) -> Task | None:
    candidates = [task for task in tasks if task.status != "done"]
    task_id_raw = action.get("task_id")
    if isinstance(task_id_raw, str):
        try:
            target_id = uuid.UUID(task_id_raw)
            matches = [task for task in candidates if task.id == target_id]
            if len(matches) == 1:
                return matches[0]
        except ValueError:
            pass
    title_match = str(action.get("title_match") or "").strip().lower()
    if title_match:
        exact_matches = [
            task for task in candidates if task.title.strip().lower() == title_match
        ]
        if len(exact_matches) == 1:
            return exact_matches[0]
        partial_matches = [
            task
            for task in candidates
            if title_match in task.title.lower() or task.title.lower() in title_match
        ]
        if len(partial_matches) == 1:
            return partial_matches[0]
    return None


@router.post("/voice-command", response_model=VoiceCommandResponse)
def execute_voice_command(
    session: SessionDep, current_user: CurrentUser, body: VoiceCommandRequest
) -> VoiceCommandResponse:
    return _process_voice_command(session, current_user, body)


def _process_voice_command(
    session: Session, current_user: User, body: VoiceCommandRequest
) -> VoiceCommandResponse:
    """Parse a voice transcript into structured actions and execute them."""
    _enforce_ai_rate_limit(str(current_user.id))
    profile, tasks = _load_profile_and_tasks(
        session, current_user.id, current_user.onboarding_completed
    )
    parsed = get_llm_provider().parse_voice_command(
        profile=profile,
        tasks=tasks,
        transcript=body.transcript,
        lang=body.lang,
    )
    if parsed is None:
        parsed = _rules.parse_voice_command(
            profile=profile,
            tasks=tasks,
            transcript=body.transcript,
            lang=body.lang,
        )

    raw_actions = parsed.get("actions")
    has_supported_action = isinstance(raw_actions, list) and any(
        isinstance(action, dict)
        and str(action.get("type") or "").lower() in SUPPORTED_VOICE_ACTIONS
        for action in raw_actions
    )
    if parsed.get("source") == "ai" and not has_supported_action:
        parsed = _rules.parse_voice_command(
            profile=profile,
            tasks=tasks,
            transcript=body.transcript,
            lang=body.lang,
        )
        raw_actions = parsed.get("actions")
    actions: list[dict[str, Any]] = (
        [a for a in raw_actions if isinstance(a, dict)]
        if isinstance(raw_actions, list)
        else []
    )
    actions = [
        action
        for action in actions
        if str(action.get("type") or "").lower() in SUPPORTED_VOICE_ACTIONS
    ]
    requested_list = any(
        str(action.get("type") or "").lower() == "list_tasks" for action in actions
    )
    mutation_types = {"create_task", "start_task", "complete_task", "update_task"}
    mutation_actions = [
        action
        for action in actions
        if str(action.get("type") or "").lower() in mutation_types
    ]
    confirmation_required = bool(parsed.get("confirmation_required"))
    multiple_mutations = len(mutation_actions) > 1
    if multiple_mutations:
        confirmation_required = True
        actions = []
    created_tasks: list[TaskPublic] = []
    updated_tasks: list[TaskPublic] = []
    task_list: list[TaskPublic] = []
    plan = None
    summary = None
    reply_text = str(parsed.get("reply_text") or "I didn't make any changes.")
    now = get_datetime_utc()
    priority_map: dict[str, TaskPriority] = {
        "low": "low",
        "medium": "medium",
        "high": "high",
        "urgent": "urgent",
    }

    for action in actions:
        action_type = str(action.get("type") or "").lower()
        if action_type == "create_task":
            title_raw = action.get("title")
            title = title_raw.strip()[:255] if isinstance(title_raw, str) else ""
            if not title:
                continue
            est_raw = action.get("estimated_minutes")
            est: int | None = None
            if isinstance(est_raw, int):
                est = max(5, min(1440, est_raw))
            due_dt: datetime | None = None
            if isinstance(action.get("due_date"), str):
                try:
                    due_dt = datetime.fromisoformat(
                        action["due_date"].replace("Z", "+00:00")
                    )
                except ValueError:
                    due_dt = None
            prediction = predict_task_priority(
                title=title,
                due_date=due_dt,
                estimated_minutes=est,
                project_name=None,
                goal_linked=False,
            )
            prio_raw = str(action.get("priority") or "").lower()
            prio: TaskPriority = priority_map.get(
                prio_raw, prediction.predicted_priority
            )
            task_in = TaskCreate(
                title=title,
                priority=prio,
                estimated_minutes=est,
                due_date=due_dt,
            )
            task = Task.model_validate(
                task_in,
                update={
                    "owner_id": current_user.id,
                    "predicted_priority": prediction.predicted_priority,
                    "priority_confidence": prediction.priority_confidence,
                    "priority_reasons": prediction.priority_reasons,
                },
            )
            session.add(task)
            session.flush()
            session.add(
                TaskEvent(
                    task_id=task.id,
                    owner_id=current_user.id,
                    event_type="created",
                    detail=f"Voice command created '{task.title}'",
                )
            )
            created_tasks.append(TaskPublic.model_validate(task))

        elif action_type == "start_task":
            target = _find_task_for_action(tasks, action)
            if target is not None:
                target.status = "in_progress"
                if target.started_at is None:
                    target.started_at = now
                target.completed_at = None
                target.updated_at = now
                session.add(target)
                session.add(
                    TaskEvent(
                        task_id=target.id,
                        owner_id=current_user.id,
                        event_type="started",
                        detail="Started via voice command",
                    )
                )
                updated_tasks.append(TaskPublic.model_validate(target))

        elif action_type == "complete_task":
            target = _find_task_for_action(tasks, action)
            if target is not None:
                target.status = "done"
                target.completed_at = now
                target.updated_at = now
                session.add(target)
                session.add(
                    TaskEvent(
                        task_id=target.id,
                        owner_id=current_user.id,
                        event_type="completed",
                        detail="Completed via voice command",
                    )
                )
                updated_tasks.append(TaskPublic.model_validate(target))

        elif action_type == "update_task":
            target = _find_task_for_action(tasks, action)
            if target is None:
                continue
            update_fields: dict[str, Any] = {}
            priority_raw = action.get("priority")
            if isinstance(priority_raw, str) and priority_raw.lower() in priority_map:
                update_fields["priority"] = priority_map[priority_raw.lower()]
            title_raw = action.get("title")
            if isinstance(title_raw, str) and title_raw.strip():
                update_fields["title"] = title_raw.strip()[:255]
            estimated_minutes = action.get("estimated_minutes")
            if isinstance(estimated_minutes, int):
                update_fields["estimated_minutes"] = max(
                    5, min(1440, estimated_minutes)
                )
            if update_fields:
                validated_update = TaskUpdate.model_validate(update_fields)
                target.sqlmodel_update(validated_update.model_dump(exclude_unset=True))
                target.updated_at = now
                session.add(target)
                session.add(
                    TaskEvent(
                        task_id=target.id,
                        owner_id=current_user.id,
                        event_type="updated",
                        detail="Updated via voice command",
                    )
                )
                updated_tasks.append(TaskPublic.model_validate(target))

        elif action_type == "list_tasks":
            task_list = [
                TaskPublic.model_validate(task)
                for task in tasks
                if task.status != "done"
            ]

        elif action_type == "plan_day":
            timezone = resolve_timezone("UTC")
            plan = build_daily_plan(
                tasks=tasks,
                profile=profile,
                target_date=datetime.now(UTC).astimezone(timezone).date(),
                timezone="UTC",
            )

        elif action_type == "summary":
            summary = get_llm_provider().generate_summary(
                profile=profile, tasks=tasks, period="day"
            )
            if summary is None:
                summary = _rules.generate_summary(
                    profile=profile, tasks=tasks, period="day"
                )

    if created_tasks or updated_tasks:
        session.commit()

    source_raw = str(parsed.get("source") or "rules")
    source: Any = "ai" if source_raw == "ai" else "rules"
    if confirmation_required:
        if multiple_mutations:
            reply_text = "That request could change multiple tasks. No changes were made; ask me to change one task at a time."
        else:
            reply_text = str(
                parsed.get("reply_text")
                or "This action needs confirmation. No changes were made."
            )
    elif created_tasks:
        reply_text = str(
            parsed.get("reply_text") or f"Added '{created_tasks[0].title}'."
        )
    elif updated_tasks:
        if len(updated_tasks) == 1 and updated_tasks[0].status == "done":
            fallback_reply = f"Completed '{updated_tasks[0].title}'."
        elif len(updated_tasks) == 1 and updated_tasks[0].status == "in_progress":
            fallback_reply = f"Started '{updated_tasks[0].title}'."
        else:
            fallback_reply = f"Updated '{updated_tasks[0].title}'."
        reply_text = str(parsed.get("reply_text") or fallback_reply)
    elif requested_list:
        task_names = ", ".join(task.title for task in task_list[:5])
        reply_text = (
            f"You have {len(task_list)} active task(s). {task_names}"
            if task_names
            else "You have no active tasks."
        )
    elif summary is not None:
        reply_text = summary.headline
    elif not actions:
        reply_text = str(
            parsed.get("reply_text")
            or "I didn't change anything. Please tell me what you'd like me to do."
        )
    elif not created_tasks and not updated_tasks and plan is None:
        reply_text = "I couldn't identify one matching task, so I made no changes."
    response = VoiceCommandResponse(
        reply_text=reply_text,
        source=source,
        actions=actions,
        created_tasks=created_tasks,
        updated_tasks=updated_tasks,
        tasks=task_list,
        plan=plan,
        summary=summary,
        confirmation_required=confirmation_required,
    )
    _record_output(
        session,
        user_id=current_user.id,
        kind="voice_command",
        source=response.source,
        payload=response.model_dump(mode="json"),
    )
    return response


def _process_guest_voice_command(
    user_id: uuid.UUID, transcript: str, lang: str
) -> VoiceCommandResponse:
    with Session(engine) as session:
        user = session.get(User, user_id)
        if user is None or not user.is_active:
            raise RuntimeError("Guest session is no longer active.")
        return _process_voice_command(
            session,
            user,
            VoiceCommandRequest(transcript=transcript, lang=lang),
        )


def _voice_origin_allowed(origin: str | None) -> bool:
    if not origin:
        return True
    expected = urlsplit(settings.FRONTEND_HOST)
    actual = urlsplit(origin)
    if expected.scheme != actual.scheme or expected.port != actual.port:
        return False
    if expected.hostname == actual.hostname:
        return True
    return expected.hostname in {"localhost", "127.0.0.1"} and actual.hostname in {
        "localhost",
        "127.0.0.1",
    }


def _voice_language_for_tts(language: str, transcript: str) -> str:
    transcript_words = set(re.findall(r"[a-z]+", transcript.lower()))
    if (
        language.startswith("hi")
        or transcript_words & HINGLISH_HINTS
        or any("\u0900" <= char <= "\u097f" for char in transcript)
    ):
        return "hi-IN"
    return "en-IN"


async def _stream_sarvam_tts(
    websocket: WebSocket,
    text: str,
    *,
    language: str,
    eos_time: float | None,
) -> None:
    if not settings.SARVAM_API_KEY:
        return
    query = urlencode(
        {
            "model": settings.SARVAM_TTS_MODEL,
            "send_completion_event": "true",
        }
    )
    uri = f"{SARVAM_TTS_URL}?{query}"
    first_audio_ms: float | None = None
    try:
        async with connect(
            uri,
            subprotocols=[
                Subprotocol(f"api-subscription-key.{settings.SARVAM_API_KEY}")
            ],
            open_timeout=10,
            ping_interval=20,
        ) as tts:
            await tts.send(
                json.dumps(
                    {
                        "type": "config",
                        "data": {
                            "language_code": language,
                            "speaker": settings.SARVAM_TTS_SPEAKER,
                            "speech_sample_rate": 16000,
                            "output_audio_codec": "linear16",
                            "min_buffer_size": 30,
                            "max_chunk_length": 150,
                        },
                    }
                )
            )
            await tts.send(json.dumps({"type": "text", "data": {"text": text}}))
            await tts.send(json.dumps({"type": "flush"}))

            async for raw_message in tts:
                if not isinstance(raw_message, str):
                    continue
                try:
                    message = json.loads(raw_message)
                except json.JSONDecodeError:
                    continue
                if message.get("type") == "audio":
                    audio_data = message.get("data", {}).get("audio")
                    if not isinstance(audio_data, str):
                        continue
                    if first_audio_ms is None and eos_time is not None:
                        first_audio_ms = (time.perf_counter() - eos_time) * 1000
                    await websocket.send_json(
                        {
                            "type": "audio.chunk",
                            "audio": audio_data,
                            "codec": "linear16",
                            "sample_rate": 16000,
                        }
                    )
                elif message.get("type") == "error":
                    await websocket.send_json(
                        {
                            "type": "error",
                            "message": "Sarvam could not synthesize the reply. You can continue by text.",
                        }
                    )
                    return
                elif (
                    message.get("type") == "event"
                    and message.get("data", {}).get("event_type") == "final"
                ):
                    break
    except OSError, TimeoutError, WebSocketException:
        await websocket.send_json(
            {
                "type": "error",
                "message": "Sarvam voice output is unavailable. You can continue by text.",
            }
        )
    finally:
        if first_audio_ms is not None:
            await websocket.send_json(
                {
                    "type": "latency",
                    "eos_to_first_audio_ms": round(first_audio_ms, 1),
                }
            )


@router.websocket("/voice-agent/ws")
async def voice_agent_websocket(websocket: WebSocket) -> None:
    """Stream guest microphone audio to Sarvam without storing audio."""
    if not _voice_origin_allowed(websocket.headers.get("origin")):
        await websocket.close(code=1008, reason="Invalid origin")
        return

    raw_token = websocket.cookies.get(GUEST_COOKIE_NAME)
    with Session(engine) as session:
        guest_session = get_active_guest_session(session, raw_token)
        user = (
            session.get(User, guest_session.user_id)
            if guest_session is not None
            else None
        )
        user_id = user.id if user is not None and user.is_active else None
    if user_id is None:
        await websocket.close(code=4401, reason="Guest session required")
        return

    await websocket.accept()
    await websocket.send_json({"type": "state", "state": "idle"})

    stt_connection: ClientConnection | None = None
    stt_reader_task: asyncio.Task[None] | None = None
    active_tts_task: asyncio.Task[None] | None = None
    turn_tasks: set[asyncio.Task[None]] = set()

    async def speak_reply(
        reply_text: str,
        transcript: str,
        language: str,
        eos_time: float | None,
    ) -> None:
        await websocket.send_json({"type": "state", "state": "speaking"})
        await _stream_sarvam_tts(
            websocket,
            reply_text[:2500],
            language=_voice_language_for_tts(language, transcript),
            eos_time=eos_time,
        )
        await websocket.send_json({"type": "state", "state": "listening"})

    async def process_transcript(
        transcript: str, language: str, eos_time: float | None
    ) -> None:
        nonlocal active_tts_task
        normalized = transcript.strip()
        if not normalized:
            return
        await websocket.send_json(
            {
                "type": "transcript.final",
                "text": normalized,
                "language": language,
            }
        )
        await websocket.send_json({"type": "state", "state": "thinking"})
        try:
            response = await asyncio.to_thread(
                _process_guest_voice_command,
                user_id,
                normalized,
                language,
            )
        except (HTTPException, RuntimeError) as error:
            await websocket.send_json(
                {
                    "type": "error",
                    "message": str(error.detail)
                    if isinstance(error, HTTPException)
                    else "Guest session is no longer active.",
                }
            )
            await websocket.send_json({"type": "state", "state": "error"})
            return

        await websocket.send_json(
            {"type": "command.result", "data": response.model_dump(mode="json")}
        )
        if settings.SARVAM_API_KEY:
            if active_tts_task is not None and not active_tts_task.done():
                active_tts_task.cancel()
            active_tts_task = asyncio.create_task(
                speak_reply(response.reply_text, normalized, language, eos_time)
            )
        else:
            await websocket.send_json({"type": "state", "state": "idle"})

    async def read_sarvam_stt(connection: ClientConnection) -> None:
        nonlocal active_tts_task, stt_connection
        last_speech_end: float | None = None
        try:
            async for raw_message in connection:
                if not isinstance(raw_message, str):
                    continue
                try:
                    message = json.loads(raw_message)
                except json.JSONDecodeError:
                    continue
                event = message.get("event")
                if event == "vad.speech_start":
                    last_speech_end = None
                    if active_tts_task is not None and not active_tts_task.done():
                        active_tts_task.cancel()
                    await websocket.send_json({"type": "audio.stop"})
                    await websocket.send_json({"type": "state", "state": "listening"})
                elif event == "vad.speech_end":
                    last_speech_end = time.perf_counter()
                elif event == "transcript.partial":
                    await websocket.send_json(
                        {
                            "type": "transcript.partial",
                            "text": str(message.get("text") or ""),
                            "language": str(message.get("language") or "auto"),
                        }
                    )
                elif event == "transcript.final":
                    transcript = str(message.get("text") or "").strip()
                    language = str(message.get("language") or "auto")
                    task = asyncio.create_task(
                        process_transcript(transcript, language, last_speech_end)
                    )
                    last_speech_end = None
                    turn_tasks.add(task)
                    task.add_done_callback(turn_tasks.discard)
                elif event == "error":
                    await websocket.send_json(
                        {
                            "type": "error",
                            "message": "Sarvam speech recognition returned an error. You can type your request.",
                        }
                    )
                    if message.get("is_fatal"):
                        break
        except OSError, TimeoutError, WebSocketException:
            await websocket.send_json(
                {
                    "type": "error",
                    "message": "Live voice disconnected. You can type your request instead.",
                }
            )
        finally:
            if stt_connection is connection:
                stt_connection = None

    async def start_speech_recognition() -> None:
        nonlocal stt_connection, stt_reader_task
        if not settings.SARVAM_API_KEY:
            await websocket.send_json(
                {
                    "type": "error",
                    "message": "Live voice needs SARVAM_API_KEY. Text commands still work.",
                }
            )
            await websocket.send_json({"type": "state", "state": "error"})
            return
        if stt_connection is not None:
            await websocket.send_json({"type": "state", "state": "listening"})
            return
        query = urlencode(
            {
                "model": settings.SARVAM_STT_MODEL,
                "language_code": "auto",
                "stream_type": "fast",
                "mode": "codemix",
                "endpointing": "vad",
                "encoding": "linear16",
                "sample_rate": 16000,
                "silence_duration_ms": 600,
                "min_speech_duration_ms": 250,
            }
        )
        try:
            stt_connection = await connect(
                f"{SARVAM_STT_URL}?{query}",
                additional_headers={"api-subscription-key": settings.SARVAM_API_KEY},
                open_timeout=10,
                ping_interval=20,
            )
        except OSError, TimeoutError, WebSocketException:
            stt_connection = None
            await websocket.send_json(
                {
                    "type": "error",
                    "message": "Sarvam speech recognition is unavailable. You can type your request instead.",
                }
            )
            await websocket.send_json({"type": "state", "state": "error"})
            return
        stt_reader_task = asyncio.create_task(read_sarvam_stt(stt_connection))
        await websocket.send_json({"type": "state", "state": "listening"})

    try:
        while True:
            incoming = await websocket.receive()
            if incoming["type"] == "websocket.disconnect":
                break
            audio_frame = incoming.get("bytes")
            if audio_frame is not None:
                if stt_connection is None:
                    await websocket.send_json(
                        {
                            "type": "error",
                            "message": "Start live voice before sending audio.",
                        }
                    )
                elif len(audio_frame) > 16000:
                    await websocket.send_json(
                        {
                            "type": "error",
                            "message": "Audio frame exceeds the allowed size.",
                        }
                    )
                else:
                    await stt_connection.send(
                        json.dumps(
                            {
                                "event": "audio_input",
                                "audio": base64.b64encode(audio_frame).decode("ascii"),
                            }
                        )
                    )
                continue

            raw_text = incoming.get("text")
            if not isinstance(raw_text, str):
                continue
            try:
                message = json.loads(raw_text)
            except json.JSONDecodeError:
                await websocket.send_json(
                    {"type": "error", "message": "Invalid voice-agent message."}
                )
                continue
            message_type = message.get("type")
            if message_type == "start":
                await start_speech_recognition()
            elif message_type == "text":
                transcript = message.get("text")
                if not isinstance(transcript, str) or not transcript.strip():
                    await websocket.send_json(
                        {"type": "error", "message": "Type a request first."}
                    )
                else:
                    language = str(message.get("language") or "auto")
                    task = asyncio.create_task(
                        process_transcript(transcript, language, None)
                    )
                    turn_tasks.add(task)
                    task.add_done_callback(turn_tasks.discard)
            elif message_type == "interrupt":
                if active_tts_task is not None and not active_tts_task.done():
                    active_tts_task.cancel()
                await websocket.send_json({"type": "audio.stop"})
                await websocket.send_json({"type": "state", "state": "listening"})
            elif message_type == "stop":
                if active_tts_task is not None and not active_tts_task.done():
                    active_tts_task.cancel()
                if stt_connection is not None:
                    connection = stt_connection
                    stt_connection = None
                    await connection.close()
                if stt_reader_task is not None:
                    stt_reader_task.cancel()
                    await asyncio.gather(stt_reader_task, return_exceptions=True)
                    stt_reader_task = None
                await websocket.send_json({"type": "audio.stop"})
                await websocket.send_json({"type": "state", "state": "idle"})
            else:
                await websocket.send_json(
                    {"type": "error", "message": "Unsupported voice-agent message."}
                )
    except WebSocketDisconnect:
        pass
    finally:
        if stt_reader_task is not None:
            stt_reader_task.cancel()
        if active_tts_task is not None:
            active_tts_task.cancel()
        for task in turn_tasks:
            task.cancel()
        if stt_connection is not None:
            await stt_connection.close()
        pending_tasks = [
            task
            for task in [stt_reader_task, active_tts_task, *turn_tasks]
            if task is not None
        ]
        if pending_tasks:
            await asyncio.gather(*pending_tasks, return_exceptions=True)
