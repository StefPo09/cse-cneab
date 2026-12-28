"""Public search over published content.

It never looks at who is asking: everyone gets what an anonymous visitor may
read. A new public content type is added here as one more source.
"""

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import ColumnElement, func, literal, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.db import get_db
from app.core.search_text import excerpt, fold, normalize_query
from app.models.document import Document
from app.models.event import Event
from app.models.faq import Faq
from app.models.post import Post
from app.models.team_member import TeamMember
from app.schemas.search import SearchGroup, SearchItem, SearchResponse, SearchType

router = APIRouter()

MIN_QUERY_LENGTH = 2
MAX_QUERY_LENGTH = 80
# Only this many of the newest public rows of each source are read.
SCAN_LIMIT = 500


def _text(*columns: ColumnElement) -> ColumnElement:
    body = literal("")
    for column in columns:
        body = body + " " + func.coalesce(column, "")
    return body


def _list_text(column: ColumnElement) -> ColumnElement:
    """The entries of a JSON list column. The raw JSON escapes diacritics."""
    entries = func.json_each(column).table_valued("value")
    return select(func.group_concat(entries.c.value, " ")).scalar_subquery()


async def _matches(
    db: AsyncSession,
    query: str,
    limit: int,
    *,
    model,
    visible: ColumnElement,
    title: ColumnElement,
    body: ColumnElement,
    order: tuple[ColumnElement, ...],
) -> tuple[list, int]:
    newest = select(model.id).where(visible).order_by(*order).limit(SCAN_LIMIT)
    score = func.search_rank(query, title, body)
    statement = (
        select(model, func.count().over())
        .where(model.id.in_(newest), score.is_not(None))
        .order_by(score, *order)
        .limit(limit)
    )
    rows = (await db.execute(statement)).all()
    return [row[0] for row in rows], rows[0][1] if rows else 0


async def _posts(db: AsyncSession, query: str, limit: int, post_type: str, path: str):
    published = func.coalesce(Post.published_at, Post.created_at)
    posts, total = await _matches(
        db,
        query,
        limit,
        model=Post,
        visible=(Post.status == "published") & (Post.post_type == post_type),
        title=Post.title,
        body=_text(Post.excerpt, Post.content),
        order=(published.desc(), Post.id.desc()),
    )
    items = [
        SearchItem(
            id=post.id,
            title=post.title,
            excerpt=excerpt(query, post.excerpt, post.content),
            href=f"/{path}/{post.slug}",
            date=post.published_at or post.created_at,
        )
        for post in posts
    ]
    return items, total


async def _events(db: AsyncSession, query: str, limit: int):
    events, total = await _matches(
        db,
        query,
        limit,
        model=Event,
        visible=Event.status == "published",
        title=Event.title,
        body=_text(Event.description, Event.location),
        order=(Event.starts_at.desc(), Event.id.desc()),
    )
    items = [
        SearchItem(
            id=event.id,
            title=event.title,
            excerpt=excerpt(query, event.description, event.location),
            href=f"/evenimente/{event.slug}",
            category=event.location,
            date=event.starts_at,
        )
        for event in events
    ]
    return items, total


async def _documents(db: AsyncSession, query: str, limit: int):
    documents, total = await _matches(
        db,
        query,
        limit,
        model=Document,
        visible=Document.is_public.is_(True),
        title=Document.title,
        body=_text(Document.description, Document.category, Document.file_name),
        order=(Document.published_at.desc(), Document.id.desc()),
    )
    items = [
        SearchItem(
            id=document.id,
            title=document.title,
            excerpt=excerpt(query, document.description, document.file_name),
            # Documents have no page of their own.
            href=f"/documente#document-{document.id}",
            category=document.category,
            date=document.published_at,
        )
        for document in documents
    ]
    return items, total


async def _members(db: AsyncSession, query: str, limit: int):
    # Contact details are deliberately not searched.
    members, total = await _matches(
        db,
        query,
        limit,
        model=TeamMember,
        visible=TeamMember.is_active.is_(True),
        title=TeamMember.name,
        body=_text(
            TeamMember.position,
            TeamMember.bio,
            _list_text(TeamMember.responsibilities),
            _list_text(TeamMember.projects),
            _list_text(TeamMember.achievements),
        ),
        order=(TeamMember.display_order.asc(), TeamMember.name.asc(), TeamMember.id.asc()),
    )
    items = [
        SearchItem(
            id=member.id,
            title=member.name,
            excerpt=excerpt(
                query,
                member.bio,
                *(member.responsibilities or []),
                *(member.projects or []),
                *(member.achievements or []),
            ),
            href=f"/echipa/{member.id}",
            category=member.position,
        )
        for member in members
    ]
    return items, total


async def _faqs(db: AsyncSession, query: str, limit: int):
    faqs, total = await _matches(
        db,
        query,
        limit,
        model=Faq,
        visible=Faq.status == "published",
        title=Faq.question,
        body=Faq.answer,
        order=(Faq.updated_at.desc(), Faq.id.desc()),
    )
    items = [
        SearchItem(
            id=faq.id,
            title=faq.question,
            excerpt=excerpt(query, faq.answer),
            # Questions have no page of their own.
            href=f"/intrebari-frecvente#faq-{faq.id}",
        )
        for faq in faqs
    ]
    return items, total


@router.get("", response_model=SearchResponse)
async def search(
    q: str = Query(max_length=200),
    limit: int = Query(default=10, ge=1, le=20),
    db: AsyncSession = Depends(get_db),
) -> SearchResponse:
    text = normalize_query(q)
    if not MIN_QUERY_LENGTH <= len(text) <= MAX_QUERY_LENGTH:
        raise HTTPException(
            status_code=422,
            detail=f"Căutarea trebuie să aibă între {MIN_QUERY_LENGTH} și {MAX_QUERY_LENGTH} de caractere.",
        )
    query = fold(text)
    sources: list[tuple[SearchType, tuple[list[SearchItem], int]]] = [
        ("news", await _posts(db, query, limit, "news", "noutati")),
        ("impact", await _posts(db, query, limit, "impact", "rezultate")),
        ("event", await _events(db, query, limit)),
        ("document", await _documents(db, query, limit)),
        ("member", await _members(db, query, limit)),
        ("faq", await _faqs(db, query, limit)),
    ]
    return SearchResponse(
        query=text,
        groups=[
            SearchGroup(type=kind, total=total, items=items)
            for kind, (items, total) in sources
            if items
        ],
    )
