from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth import CurrentUser, get_optional_current_user, require_roles
from app.core.config import settings
from app.core.db import get_db
from app.core.media import check_media_reference
from app.core.notifications import add_staff_notifications, describe
from app.models.document import Document
from app.schemas.document import DocumentCreate, DocumentResponse, DocumentUpdate

router = APIRouter()


def _absolute_url(url: str) -> str:
    """E-mails need the full address of an uploaded file."""
    return f"{settings.frontend_url.rstrip('/')}{url}" if url.startswith("/") else url


@router.get("", response_model=list[DocumentResponse])
async def list_documents(
    category: str | None = None,
    public_only: bool = True,
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    user: CurrentUser | None = Depends(get_optional_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[Document]:
    statement = select(Document).order_by(Document.published_at.desc(), Document.created_at.desc())
    if category:
        statement = statement.where(Document.category == category)
    if public_only or user is None or user.role != "admin":
        statement = statement.where(Document.is_public.is_(True))
    result = await db.execute(statement.limit(limit).offset(offset))
    return list(result.scalars().all())


@router.post("", response_model=DocumentResponse, status_code=status.HTTP_201_CREATED)
async def create_document(
    payload: DocumentCreate,
    user: CurrentUser = Depends(require_roles("admin")),
    db: AsyncSession = Depends(get_db),
) -> Document:
    await check_media_reference(db, payload.file_url, "document")
    values = payload.model_dump()
    if values["published_at"] is None:
        values.pop("published_at")
    document = Document(**values)
    db.add(document)
    await add_staff_notifications(
        db,
        title="Document nou",
        message=f"A fost adăugat documentul „{document.title}”.",
        href="/admin#continut",
        details=describe(
            ("Titlu", document.title),
            ("Categorie", document.category),
            ("Vizibilitate", "public" if payload.is_public else "privat"),
            ("Adăugat de", user.display_name),
            ("Legătură", _absolute_url(document.file_url)),
            ("Descriere", document.description),
        ),
    )
    await db.commit()
    await db.refresh(document)
    return document


@router.get("/{document_id}", response_model=DocumentResponse)
async def get_document(
    document_id: int,
    user: CurrentUser | None = Depends(get_optional_current_user),
    db: AsyncSession = Depends(get_db),
) -> Document:
    document = await db.get(Document, document_id)
    if document is None:
        raise HTTPException(status_code=404, detail="Document not found")
    if not document.is_public and (user is None or user.role != "admin"):
        raise HTTPException(status_code=404, detail="Document not found")
    return document


@router.patch("/{document_id}", response_model=DocumentResponse)
async def update_document(
    document_id: int,
    payload: DocumentUpdate,
    user: CurrentUser = Depends(require_roles("admin")),
    db: AsyncSession = Depends(get_db),
) -> Document:
    document = await db.get(Document, document_id)
    if document is None:
        raise HTTPException(status_code=404, detail="Document not found")
    updates = payload.model_dump(exclude_unset=True)
    await check_media_reference(db, updates.get("file_url"), "document")
    for key, value in updates.items():
        setattr(document, key, value)
    await db.commit()
    await db.refresh(document)
    return document


@router.delete("/{document_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_document(
    document_id: int,
    user: CurrentUser = Depends(require_roles("admin")),
    db: AsyncSession = Depends(get_db),
) -> None:
    document = await db.get(Document, document_id)
    if document is None:
        raise HTTPException(status_code=404, detail="Document not found")
    await db.delete(document)
    await db.commit()
