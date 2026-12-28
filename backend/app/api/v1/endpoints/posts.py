from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth import CurrentUser, get_optional_current_user, require_roles
from app.core.db import get_db
from app.core.notifications import add_staff_notifications, describe
from app.core.pagination import DEFAULT_PAGE_SIZE, MAX_CURSOR_LENGTH, MAX_PAGE_SIZE, paginate
from app.core.search_text import contains_text
from app.models.post import Post
from app.schemas.page import Page, shorten
from app.schemas.post import PostCreate, PostResponse, PostSummary, PostUpdate

router = APIRouter()

MAX_QUERY_LENGTH = 100

SUMMARY_LENGTH = 180


def _summary(post: Post) -> PostSummary:
    return PostSummary(
        id=post.id,
        title=post.title,
        slug=post.slug,
        post_type=post.post_type,
        summary=post.excerpt or shorten(post.content, SUMMARY_LENGTH),
        cover_image_url=post.cover_image_url,
        cover_image_alt=post.cover_image_alt,
        published_at=post.published_at,
        created_at=post.created_at,
        updated_at=post.updated_at,
    )


# Declared before "/{post_id}", which would otherwise take "feed" for an ID.
@router.get("/feed", response_model=Page[PostSummary])
async def post_feed(
    post_type: Literal["news", "impact"] | None = Query(default=None, alias="type"),
    q: str = Query(default="", max_length=MAX_QUERY_LENGTH),
    cursor: str | None = Query(default=None, max_length=MAX_CURSOR_LENGTH),
    limit: int = Query(default=DEFAULT_PAGE_SIZE, ge=1, le=MAX_PAGE_SIZE),
    db: AsyncSession = Depends(get_db),
) -> Page[PostSummary]:
    """Published posts, newest first. The same for visitors and staff."""
    statement = select(Post).where(Post.status == "published")
    if post_type:
        statement = statement.where(Post.post_type == post_type)
    if q.strip():
        statement = statement.where(contains_text(q.strip(), Post.title, Post.excerpt, Post.content))
    posts, next_cursor = await paginate(
        db,
        statement,
        func.coalesce(Post.published_at, Post.created_at),
        Post.id,
        descending=True,
        cursor=cursor,
        limit=limit,
    )
    return Page(items=[_summary(post) for post in posts], next_cursor=next_cursor)


@router.get("", response_model=list[PostResponse])
async def list_posts(
    status_filter: str | None = Query(default=None, alias="status"),
    post_type: Literal["news", "impact"] | None = Query(default=None, alias="type"),
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    user: CurrentUser | None = Depends(get_optional_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[Post]:
    statement = select(Post).order_by(
        Post.published_at.desc(), Post.created_at.desc(), Post.id.desc()
    )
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
    post = Post(**payload.model_dump())
    db.add(post)
    await add_staff_notifications(
        db,
        title="Noutate nouă",
        message=f"A fost adăugat articolul „{post.title}”.",
        href="/admin#continut",
        details=describe(
            ("Titlu", post.title),
            ("Secțiune", "Rezultate" if payload.post_type == "impact" else "Noutăți"),
            ("Stare", payload.status),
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
    for key, value in updates.items():
        setattr(post, key, value)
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
