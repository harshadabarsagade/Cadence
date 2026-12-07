import uuid
from typing import Any

from fastapi import APIRouter, HTTPException, Query
from sqlmodel import col, func, or_, select

from app.api.deps import CurrentUser, SessionDep
from app.ml.predictor import predict_task_priority
from app.models import (
    Message,
    Project,
    Task,
    TaskCreate,
    TaskEvent,
    TaskEventType,
    TaskPriority,
    TaskPriorityUpdate,
    TaskPublic,
    TasksPublic,
    TaskStatus,
    TaskUpdate,
    get_datetime_utc,
)

router = APIRouter(prefix="/tasks", tags=["tasks"])


def _get_owned_task(
    session: SessionDep, task_id: uuid.UUID, owner_id: uuid.UUID
) -> Task:
    task = session.get(Task, task_id)
    if not task or task.owner_id != owner_id:
        raise HTTPException(status_code=404, detail="Task not found")
    return task


def _verify_owned_project(
    session: SessionDep, project_id: uuid.UUID | None, owner_id: uuid.UUID
) -> Project | None:
    if project_id is None:
        return None
    project = session.get(Project, project_id)
    if not project or project.owner_id != owner_id:
        raise HTTPException(status_code=404, detail="Project not found")
    return project


def _record_task_event(
    session: SessionDep,
    *,
    task_id: uuid.UUID,
    owner_id: uuid.UUID,
    event_type: TaskEventType,
    detail: str | None = None,
) -> None:
    event = TaskEvent(
        task_id=task_id,
        owner_id=owner_id,
        event_type=event_type,
        detail=detail,
    )
    session.add(event)


@router.get("/", response_model=TasksPublic)
def read_tasks(
    session: SessionDep,
    current_user: CurrentUser,
    status: TaskStatus | None = None,
    project_id: uuid.UUID | None = None,
    priority: TaskPriority | None = None,
    q: str | None = None,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
) -> Any:
    """
    Retrieve tasks owned by the current user with optional filters.
    """
    filters: list[Any] = [Task.owner_id == current_user.id]
    if status is not None:
        filters.append(Task.status == status)
    if project_id is not None:
        filters.append(Task.project_id == project_id)
    if priority is not None:
        filters.append(Task.priority == priority)
    if q:
        pattern = f"%{q.strip()}%"
        filters.append(
            or_(
                col(Task.title).ilike(pattern),
                col(Task.description).ilike(pattern),
            )
        )

    count_statement = select(func.count()).select_from(Task).where(*filters)
    count = session.exec(count_statement).one()

    offset = (page - 1) * page_size
    statement = (
        select(Task)
        .where(*filters)
        .order_by(col(Task.created_at).desc())
        .offset(offset)
        .limit(page_size)
    )
    tasks = session.exec(statement).all()
    return TasksPublic(
        data=[TaskPublic.model_validate(t) for t in tasks],
        count=count,
    )


@router.post("/", response_model=TaskPublic, status_code=201)
def create_task(
    *, session: SessionDep, current_user: CurrentUser, task_in: TaskCreate
) -> Any:
    """
    Create a new task for the current user, with ML priority prediction.
    """
    project = _verify_owned_project(session, task_in.project_id, current_user.id)
    prediction = predict_task_priority(
        title=task_in.title,
        due_date=task_in.due_date,
        estimated_minutes=task_in.estimated_minutes,
        project_name=project.name if project else None,
        goal_linked=project is not None,
    )
    now = get_datetime_utc()
    extra: dict[str, Any] = {
        "owner_id": current_user.id,
        "predicted_priority": prediction.predicted_priority,
        "priority_confidence": prediction.priority_confidence,
        "priority_reasons": prediction.priority_reasons,
    }
    if task_in.priority is None:
        extra["priority"] = prediction.predicted_priority
    if task_in.status == "in_progress":
        extra["started_at"] = now
    elif task_in.status == "done":
        extra["completed_at"] = now

    task = Task.model_validate(task_in, update=extra)
    session.add(task)
    session.flush()
    _record_task_event(
        session,
        task_id=task.id,
        owner_id=current_user.id,
        event_type="created",
        detail=f"Created task '{task.title}'",
    )
    session.commit()
    session.refresh(task)
    return task


@router.get("/{id}", response_model=TaskPublic)
def read_task(session: SessionDep, current_user: CurrentUser, id: uuid.UUID) -> Any:
    """
    Get a task by ID (strictly scoped to current user).
    """
    return _get_owned_task(session, id, current_user.id)


@router.patch("/{id}", response_model=TaskPublic)
def update_task(
    *,
    session: SessionDep,
    current_user: CurrentUser,
    id: uuid.UUID,
    task_in: TaskUpdate,
) -> Any:
    """
    Update a task (strictly scoped to current user).
    """
    task = _get_owned_task(session, id, current_user.id)
    update_dict = task_in.model_dump(exclude_unset=True)
    if "project_id" in update_dict:
        _verify_owned_project(session, update_dict["project_id"], current_user.id)

    now = get_datetime_utc()
    task.sqlmodel_update(update_dict)
    if task_in.status == "in_progress" and task.started_at is None:
        task.started_at = now
    elif task_in.status == "done" and task.completed_at is None:
        task.completed_at = now
    task.updated_at = now

    session.add(task)
    _record_task_event(
        session,
        task_id=task.id,
        owner_id=current_user.id,
        event_type="updated",
    )
    session.commit()
    session.refresh(task)
    return task


@router.post("/{id}/start", response_model=TaskPublic)
def start_task(session: SessionDep, current_user: CurrentUser, id: uuid.UUID) -> Any:
    """
    Transition a task to in_progress and set started_at.
    """
    task = _get_owned_task(session, id, current_user.id)
    now = get_datetime_utc()
    task.status = "in_progress"
    if task.started_at is None:
        task.started_at = now
    task.completed_at = None
    task.updated_at = now
    session.add(task)
    _record_task_event(
        session,
        task_id=task.id,
        owner_id=current_user.id,
        event_type="started",
    )
    session.commit()
    session.refresh(task)
    return task


@router.post("/{id}/complete", response_model=TaskPublic)
def complete_task(
    session: SessionDep, current_user: CurrentUser, id: uuid.UUID
) -> Any:
    """
    Transition a task to done and set completed_at.
    """
    task = _get_owned_task(session, id, current_user.id)
    now = get_datetime_utc()
    task.status = "done"
    task.completed_at = now
    task.updated_at = now
    session.add(task)
    _record_task_event(
        session,
        task_id=task.id,
        owner_id=current_user.id,
        event_type="completed",
    )
    session.commit()
    session.refresh(task)
    return task


@router.patch("/{id}/priority", response_model=TaskPublic)
def update_task_priority(
    *,
    session: SessionDep,
    current_user: CurrentUser,
    id: uuid.UUID,
    body: TaskPriorityUpdate,
) -> Any:
    """
    Update a task's priority and record a priority_changed event.
    """
    task = _get_owned_task(session, id, current_user.id)
    old_priority = task.priority
    task.priority = body.priority
    task.updated_at = get_datetime_utc()
    session.add(task)
    _record_task_event(
        session,
        task_id=task.id,
        owner_id=current_user.id,
        event_type="priority_changed",
        detail=f"{old_priority} -> {body.priority}",
    )
    session.commit()
    session.refresh(task)
    return task


@router.delete("/{id}")
def delete_task(
    session: SessionDep, current_user: CurrentUser, id: uuid.UUID
) -> Message:
    """
    Delete a task (strictly scoped to current user).
    """
    task = _get_owned_task(session, id, current_user.id)
    session.delete(task)
    session.commit()
    return Message(message="Task deleted successfully")
