from fastapi import APIRouter

from app.api.routes import (
    ai,
    analytics,
    backup,
    guest,
    ml,
    planner,
    profile,
    projects,
    tasks,
    timer,
    users,
    utils,
)

api_router = APIRouter()
api_router.include_router(guest.router)
api_router.include_router(users.router)
api_router.include_router(utils.router)
api_router.include_router(projects.router)
api_router.include_router(tasks.router)
api_router.include_router(timer.router)
api_router.include_router(backup.router)
api_router.include_router(ml.router)
api_router.include_router(profile.router)
api_router.include_router(planner.router)
api_router.include_router(ai.router)
api_router.include_router(ai.tasks_parse_router)
api_router.include_router(analytics.router)
