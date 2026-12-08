from __future__ import annotations

import logging
import secrets
from datetime import UTC, datetime, timedelta

from sqlmodel import Session, select

from app.core.db import engine
from app.core.security import get_password_hash
from app.models import Profile, Project, Task, TaskEvent, User

logger = logging.getLogger(__name__)

DEMO_EMAIL = "demo@cadence.app"


def seed_demo_account(session: Session) -> User:
    """Create or return an idempotent sample demo account with realistic sample data."""
    user = session.exec(select(User).where(User.email == DEMO_EMAIL)).first()
    if user is None:
        user = User(
            email=DEMO_EMAIL,
            hashed_password=get_password_hash(secrets.token_urlsafe(48)),
            full_name="Aarav Sharma (Sample Demo)",
            onboarding_completed=True,
        )
        session.add(user)
        session.commit()
        session.refresh(user)

    profile = session.exec(
        select(Profile).where(Profile.user_id == user.id)
    ).first()
    if profile is None:
        profile = Profile(
            user_id=user.id,
            role="developer",
            about_text="[Sample Data] Full-stack engineer shipping Cadence v1 with morning deep-work blocks.",
            goals=[
                "Ship core API & planner reliably",
                "Protect 2 hours of deep coding every morning",
            ],
            work_days=[0, 1, 2, 3, 4],
            work_start="09:00",
            work_end="18:00",
            daily_capacity_minutes=360,
            energy_peak="morning",
            session_minutes=45,
            coaching_tone="calm",
            focus_categories=["Deep Coding", "Code Review", "Planning"],
            onboarding_completed=True,
        )
        session.add(profile)
        session.commit()

    existing_projects = session.exec(
        select(Project).where(Project.owner_id == user.id)
    ).all()
    if existing_projects:
        return user

    proj_core = Project(
        name="Core Product",
        description="[Sample Data] Main application milestones and APIs",
        color="#2f5d50",
        owner_id=user.id,
    )
    proj_research = Project(
        name="Research & ML",
        description="[Sample Data] Priority model evaluation and prompts",
        color="#4a6b8a",
        owner_id=user.id,
    )
    proj_ops = Project(
        name="Operations",
        description="[Sample Data] Reviews, planning, and maintenance",
        color="#a8741a",
        owner_id=user.id,
    )
    session.add_all([proj_core, proj_research, proj_ops])
    session.commit()
    session.refresh(proj_core)
    session.refresh(proj_research)
    session.refresh(proj_ops)

    now = datetime.now(UTC)
    sample_tasks = [
        Task(
            title="[Sample] Finalize capacity planner edge-case tests",
            status="done",
            priority="high",
            estimated_minutes=45,
            due_date=now - timedelta(days=2),
            started_at=now - timedelta(days=2, hours=2),
            completed_at=now - timedelta(days=2, hours=1, minutes=10),
            created_at=now - timedelta(days=4),
            project_id=proj_core.id,
            owner_id=user.id,
        ),
        Task(
            title="[Sample] Train synthetic priority baseline",
            status="done",
            priority="medium",
            estimated_minutes=60,
            due_date=now - timedelta(days=1),
            started_at=now - timedelta(days=1, hours=3),
            completed_at=now - timedelta(days=1, hours=1, minutes=50),
            created_at=now - timedelta(days=3),
            project_id=proj_research.id,
            owner_id=user.id,
        ),
        Task(
            title="[Sample] Review open pull requests",
            status="done",
            priority="medium",
            estimated_minutes=30,
            due_date=now - timedelta(days=1),
            started_at=now - timedelta(days=1, hours=1),
            completed_at=now - timedelta(days=1, minutes=25),
            created_at=now - timedelta(days=2),
            project_id=proj_ops.id,
            owner_id=user.id,
        ),
        Task(
            title="[Sample] Implement AI rules fallback guardrails",
            status="in_progress",
            priority="high",
            estimated_minutes=90,
            due_date=now + timedelta(hours=4),
            started_at=now - timedelta(minutes=25),
            created_at=now - timedelta(days=1),
            project_id=proj_core.id,
            owner_id=user.id,
        ),
        Task(
            title="[Sample] Fix overdue timezone boundary bug",
            status="todo",
            priority="urgent",
            estimated_minutes=45,
            due_date=now - timedelta(days=1),
            created_at=now - timedelta(days=2),
            project_id=proj_core.id,
            owner_id=user.id,
        ),
        Task(
            title="[Sample] Draft weekly stakeholder update",
            status="todo",
            priority="medium",
            estimated_minutes=30,
            due_date=now + timedelta(days=1),
            created_at=now - timedelta(days=1),
            project_id=proj_ops.id,
            owner_id=user.id,
        ),
        Task(
            title="[Sample] Evaluate Recharts mobile responsiveness",
            status="todo",
            priority="low",
            estimated_minutes=45,
            due_date=now + timedelta(days=3),
            created_at=now,
            project_id=proj_research.id,
            owner_id=user.id,
        ),
    ]
    session.add_all(sample_tasks)
    session.commit()

    for t in sample_tasks:
        session.refresh(t)
        session.add(
            TaskEvent(
                task_id=t.id,
                owner_id=user.id,
                event_type="completed" if t.status == "done" else "created",
                detail="Seeded sample demo data",
            )
        )
    session.commit()
    return user


def main() -> None:
    logging.basicConfig(level=logging.INFO)
    with Session(engine) as session:
        user = seed_demo_account(session)
        logger.info("Sample demo account ready: %s", user.email)


if __name__ == "__main__":
    main()
