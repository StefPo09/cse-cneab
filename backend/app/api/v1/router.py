from fastapi import APIRouter

from app.api.v1.endpoints.health import router as health_router
from app.api.v1.endpoints.documents import router as documents_router
from app.api.v1.endpoints.auth import router as auth_router
from app.api.v1.endpoints.contact import router as contact_router
from app.api.v1.endpoints.emails import router as emails_router
from app.api.v1.endpoints.events import router as events_router
from app.api.v1.endpoints.faq import router as faq_router
from app.api.v1.endpoints.feedback import router as feedback_router
from app.api.v1.endpoints.media import router as media_router
from app.api.v1.endpoints.monitoring import router as monitoring_router, vitals_router
from app.api.v1.endpoints.notifications import router as notifications_router
from app.api.v1.endpoints.passkeys import router as passkeys_router
from app.api.v1.endpoints.polls import router as polls_router
from app.api.v1.endpoints.posts import router as posts_router
from app.api.v1.endpoints.search import router as search_router
from app.api.v1.endpoints.security import router as security_router
from app.api.v1.endpoints.two_factor import router as two_factor_router
from app.api.v1.endpoints.team_members import router as team_members_router
from app.api.v1.endpoints.team_presentation import router as team_presentation_router
from app.api.v1.endpoints.users import bans_router, users_router

api_router = APIRouter()
api_router.include_router(health_router, prefix="/health", tags=["health"])
api_router.include_router(auth_router, prefix="/auth", tags=["auth"])
api_router.include_router(passkeys_router, prefix="/auth/passkey", tags=["auth"])
api_router.include_router(security_router, prefix="/security", tags=["security"])
api_router.include_router(two_factor_router, prefix="/security/two-factor", tags=["security"])
api_router.include_router(users_router, prefix="/users", tags=["users"])
api_router.include_router(bans_router, prefix="/login-bans", tags=["users"])
api_router.include_router(notifications_router, prefix="/notifications", tags=["notifications"])
api_router.include_router(team_members_router, prefix="/team-members", tags=["team"])
api_router.include_router(team_presentation_router, prefix="/team-presentation", tags=["team"])
api_router.include_router(posts_router, prefix="/posts", tags=["posts"])
api_router.include_router(emails_router, prefix="/emails", tags=["emails"])
api_router.include_router(events_router, prefix="/events", tags=["events"])
api_router.include_router(documents_router, prefix="/documents", tags=["documents"])
api_router.include_router(media_router, prefix="/media", tags=["media"])
api_router.include_router(faq_router, prefix="/faq", tags=["faq"])
api_router.include_router(feedback_router, prefix="/feedback", tags=["feedback"])
api_router.include_router(contact_router, prefix="/contact", tags=["contact"])
api_router.include_router(polls_router, prefix="/polls", tags=["polls"])
api_router.include_router(search_router, prefix="/search", tags=["search"])
api_router.include_router(vitals_router, prefix="/vitals", tags=["monitoring"])
api_router.include_router(monitoring_router, prefix="/monitoring", tags=["monitoring"])
