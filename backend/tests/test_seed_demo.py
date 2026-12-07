from sqlmodel import Session, select

from app.core.db import engine
from app.models import Task
from app.seed_demo import DEMO_EMAIL, seed_demo_account


def test_seed_demo_account_is_idempotent() -> None:
    with Session(engine) as session:
        user1 = seed_demo_account(session)
        assert user1.email == DEMO_EMAIL
        count1 = len(
            session.exec(select(Task).where(Task.owner_id == user1.id)).all()
        )
        assert count1 >= 7

        # Running a second time must not duplicate tasks
        user2 = seed_demo_account(session)
        assert user2.id == user1.id
        count2 = len(
            session.exec(select(Task).where(Task.owner_id == user2.id)).all()
        )
        assert count2 == count1
