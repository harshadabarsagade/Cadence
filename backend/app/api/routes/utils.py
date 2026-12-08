import logging

from fastapi import APIRouter, HTTPException, status
from sqlalchemy.exc import SQLAlchemyError

from app.api.deps import SessionDep

router = APIRouter(prefix="/utils", tags=["utils"])
logger = logging.getLogger(__name__)

@router.get("/health-check/")
def health_check(session: SessionDep) -> bool:
    try:
        session.connection().exec_driver_sql("SELECT 1").scalar_one()
    except SQLAlchemyError as exc:
        logger.exception("Database readiness check failed")
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Database unavailable",
        ) from exc
    return True
