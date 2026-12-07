import uuid
from typing import Any

from fastapi import APIRouter, HTTPException, Query
from sqlmodel import col, func, or_, select

from app.api.deps import CurrentUser, SessionDep
from app.models import (
    Message,
    Project,
    ProjectCreate,
    ProjectPublic,
    ProjectsPublic,
    ProjectUpdate,
    get_datetime_utc,
)

router = APIRouter(prefix="/projects", tags=["projects"])


def _get_owned_project(
    session: SessionDep, project_id: uuid.UUID, owner_id: uuid.UUID
) -> Project:
    project = session.get(Project, project_id)
    if not project or project.owner_id != owner_id:
        raise HTTPException(status_code=404, detail="Project not found")
    return project


@router.get("/", response_model=ProjectsPublic)
def read_projects(
    session: SessionDep,
    current_user: CurrentUser,
    archived: bool | None = None,
    q: str | None = None,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
) -> Any:
    """
    Retrieve projects owned by the current user.
    """
    filters: list[Any] = [Project.owner_id == current_user.id]
    if archived is not None:
        filters.append(Project.archived == archived)
    if q:
        pattern = f"%{q.strip()}%"
        filters.append(
            or_(
                col(Project.name).ilike(pattern),
                col(Project.description).ilike(pattern),
            )
        )

    count_statement = select(func.count()).select_from(Project).where(*filters)
    count = session.exec(count_statement).one()

    offset = (page - 1) * page_size
    statement = (
        select(Project)
        .where(*filters)
        .order_by(col(Project.created_at).desc())
        .offset(offset)
        .limit(page_size)
    )
    projects = session.exec(statement).all()
    return ProjectsPublic(
        data=[ProjectPublic.model_validate(p) for p in projects],
        count=count,
    )


@router.post("/", response_model=ProjectPublic, status_code=201)
def create_project(
    *, session: SessionDep, current_user: CurrentUser, project_in: ProjectCreate
) -> Any:
    """
    Create a new project for the current user.
    """
    project = Project.model_validate(project_in, update={"owner_id": current_user.id})
    session.add(project)
    session.commit()
    session.refresh(project)
    return project


@router.get("/{id}", response_model=ProjectPublic)
def read_project(
    session: SessionDep, current_user: CurrentUser, id: uuid.UUID
) -> Any:
    """
    Get a project by ID (strictly scoped to current user).
    """
    return _get_owned_project(session, id, current_user.id)


@router.patch("/{id}", response_model=ProjectPublic)
def update_project(
    *,
    session: SessionDep,
    current_user: CurrentUser,
    id: uuid.UUID,
    project_in: ProjectUpdate,
) -> Any:
    """
    Update a project (strictly scoped to current user).
    """
    project = _get_owned_project(session, id, current_user.id)
    update_dict = project_in.model_dump(exclude_unset=True)
    project.sqlmodel_update(update_dict)
    project.updated_at = get_datetime_utc()
    session.add(project)
    session.commit()
    session.refresh(project)
    return project


@router.delete("/{id}")
def delete_project(
    session: SessionDep, current_user: CurrentUser, id: uuid.UUID
) -> Message:
    """
    Delete a project (strictly scoped to current user).
    """
    project = _get_owned_project(session, id, current_user.id)
    session.delete(project)
    session.commit()
    return Message(message="Project deleted successfully")
