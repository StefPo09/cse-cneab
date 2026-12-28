from datetime import datetime, timezone
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import and_, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth import CurrentUser, get_optional_current_user, require_roles
from app.core.db import get_db
from app.core.media import check_media_reference
from app.core.notifications import add_staff_notifications, describe
from app.models.post import Post
from app.schemas.post import PostCreate, PostResponse, PostUpdate

router = APIRouter()

# Per section. The homepage shows three news, so one place always stays for the newest.
MAX_PINNED = 2
CATEGORY_NAMES = {
    "general": "General",
    "important": "Important",
    "opportunity": "Oportunitate",
    "event_update": "Actualizare eveniment",
}
STATUS_NAMES = {"draft": "Ciornă", "published": "Publicat", "archived": "Arhivat"}


def _utc_now() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


def _not_expired():
    """A post expires at the exact moment stored in `expires_at`."""
    return or_(Post.expires_at.is_(None), Post.expires_at > _utc_now())


async def _check_pin_limit(db: AsyncSession, post: Post) -> None:
    """Only posts that readers see as pinned count towards the limit."""
    expired = post.expires_at is not None and post.expires_at.replace(tzinfo=None) <= _utc_now()
    if not post.is_pinned or post.status != "published" or expired:
        return
    statement = select(func.count(Post.id)).where(
        Post.is_pinned.is_(True),
        Post.status == "published",
        Post.post_type == post.post_type,
        _not_expired(),
    )
    if post.id is not None:
        statement = statement.where(Post.id != post.id)
    # The post being saved must not be flushed before it has been checked.
    with db.no_autoflush:
        pinned = await db.scalar(statement)
    if pinned >= MAX_PINNED:
        raise HTTPException(
            status_code=409,
            detail=f"Pot fi fixate cel mult {MAX_PINNED} articole în aceeași secțiune. Anulează mai întâi o fixare.",
        )


@router.get("", response_model=list[PostResponse])
async def list_posts(
    status_filter: str | None = Query(default=None, alias="status"),
    post_type: Literal["news", "impact"] | None = Query(default=None, alias="type"),
    active: bool = Query(default=False, description="Leave out expired posts."),
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    user: CurrentUser | None = Depends(get_optional_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[Post]:
    pinned = and_(Post.is_pinned.is_(True), _not_expired())
    statement = select(Post).order_by(
        pinned.desc(), Post.published_at.desc(), Post.created_at.desc(), Post.id.desc()
    )
    if active:
        statement = statement.where(_not_expired())
    if status_filter:
        statement = statement.where(Post.status == status_filter)
    if post_type:
        statement = statement.where(Post.post_type == post_type)
    if user is None or user.role != "admin":
        statement = statement.where(Post.status == "published")
    result = await db.execute(statement.limit(limit).offset(offset))
    return list(result.scalars().all())


@router.post("", response_model=PostResponse, status_code=status.HTTP_201_CREATED)
async def create_post(
    payload: PostCreate,
    user: CurrentUser = Depends(require_roles("admin")),
    db: AsyncSession = Depends(get_db),
) -> Post:
    existing = await db.execute(select(Post.id).where(Post.slug == payload.slug))
    if existing.scalar_one_or_none() is not None:
        raise HTTPException(status_code=409, detail="Post slug already exists")
    await check_media_reference(db, payload.cover_image_url, "image")
    post = Post(**payload.model_dump())
    await _check_pin_limit(db, post)
    db.add(post)
    await add_staff_notifications(
        db,
        title="Noutate nouă",
        message=f"A fost adăugat articolul „{post.title}”.",
        href="/admin#continut",
        details=describe(
            ("Titlu", post.title),
            ("Secțiune", "Rezultate" if payload.post_type == "impact" else "Noutăți"),
            ("Categorie", CATEGORY_NAMES[payload.category]),
            ("Stare", STATUS_NAMES[payload.status]),
            ("Adăugat de", user.display_name),
            ("Rezumat", post.excerpt),
            ("Conținut", post.content),
        ),
    )
    await db.commit()
    await db.refresh(post)
    return post


@router.get("/{post_id}", response_model=PostResponse)
async def get_post(
    post_id: int,
    user: CurrentUser | None = Depends(get_optional_current_user),
    db: AsyncSession = Depends(get_db),
) -> Post:
    post = await db.get(Post, post_id)
    if post is None:
        raise HTTPException(status_code=404, detail="Post not found")
    if post.status != "published" and (user is None or user.role != "admin"):
        raise HTTPException(status_code=404, detail="Post not found")
    return post


@router.get("/by-slug/{slug}", response_model=PostResponse)
async def get_post_by_slug(
    slug: str,
    post_type: Literal["news", "impact"] | None = Query(default=None, alias="type"),
    user: CurrentUser | None = Depends(get_optional_current_user),
    db: AsyncSession = Depends(get_db),
) -> Post:
    result = await db.execute(select(Post).where(Post.slug == slug))
    post = result.scalar_one_or_none()
    if post is None or (post_type is not None and post.post_type != post_type):
        raise HTTPException(status_code=404, detail="Post not found")
    if post.status != "published" and (user is None or user.role != "admin"):
        raise HTTPException(status_code=404, detail="Post not found")
    return post


@router.patch("/{post_id}", response_model=PostResponse)
async def update_post(
    post_id: int,
    payload: PostUpdate,
    user: CurrentUser = Depends(require_roles("admin")),
    db: AsyncSession = Depends(get_db),
) -> Post:
    post = await db.get(Post, post_id)
    if post is None:
        raise HTTPException(status_code=404, detail="Post not found")
    updates = payload.model_dump(exclude_unset=True)
    if "slug" in updates:
        existing = await db.execute(select(Post.id).where(Post.slug == updates["slug"], Post.id != post_id))
        if existing.scalar_one_or_none() is not None:
            raise HTTPException(status_code=409, detail="Post slug already exists")
    await check_media_reference(db, updates.get("cover_image_url"), "image")
    text_changed = post.status == "published" and any(
        key in updates and updates[key] != getattr(post, key) for key in ("title", "excerpt", "content")
    )
    for key, value in updates.items():
        setattr(post, key, value)
    # Editing only the text never runs into the limit.
    if {"is_pinned", "status", "post_type", "expires_at"} & updates.keys():
        await _check_pin_limit(db, post)
    if text_changed and post.status == "published":
        post.content_updated_at = _utc_now()
    await db.commit()
    await db.refresh(post)
    return post


@router.delete("/{post_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_post(
    post_id: int,
    user: CurrentUser = Depends(require_roles("admin")),
    db: AsyncSession = Depends(get_db),
) -> None:
    post = await db.get(Post, post_id)
    if post is None:
        raise HTTPException(status_code=404, detail="Post not found")
    await db.delete(post)
    await db.commit()
