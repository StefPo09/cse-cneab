from fastapi import APIRouter

from app.api.v1.endpoints.health import router as health_router
from app.api.v1.endpoints.documents import router as documents_router
from app.api.v1.endpoints.events import router as events_router
from app.api.v1.endpoints.feedback import router as feedback_router
from app.api.v1.endpoints.polls import router as polls_router
from app.api.v1.endpoints.posts import router as posts_router
from app.api.v1.endpoints.team_members import router as team_members_router

api_router = APIRouter()
api_router.include_router(health_router, prefix="/health", tags=["health"])
api_router.include_router(team_members_router, prefix="/team-members", tags=["team"])
api_router.include_router(posts_router, prefix="/posts", tags=["posts"])
api_router.include_router(events_router, prefix="/events", tags=["events"])
api_router.include_router(documents_router, prefix="/documents", tags=["documents"])
api_router.include_router(feedback_router, prefix="/feedback", tags=["feedback"])
api_router.include_router(polls_router, prefix="/polls", tags=["polls"])
