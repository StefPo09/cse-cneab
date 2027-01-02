from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth import CurrentUser, get_optional_current_user, require_roles
from app.core.db import get_db
from app.core.notifications import add_staff_notifications, describe
from app.models.faq import Faq
from app.schemas.faq import FaqCreate, FaqResponse, FaqUpdate

router = APIRouter()


@router.get("", response_model=list[FaqResponse])
async def list_faqs(
    public_only: bool = True,
    user: CurrentUser | None = Depends(get_optional_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[Faq]:
    statement = select(Faq).order_by(Faq.display_order, Faq.id)
    if public_only or user is None or user.role not in ("admin", "president"):
        statement = statement.where(Faq.status == "published")
    result = await db.execute(statement)
    return list(result.scalars().all())


@router.post("", response_model=FaqResponse, status_code=status.HTTP_201_CREATED)
async def create_faq(
    payload: FaqCreate,
    user: CurrentUser = Depends(require_roles("admin", "president")),
    db: AsyncSession = Depends(get_db),
) -> Faq:
    faq = Faq(**payload.model_dump())
    db.add(faq)
    await add_staff_notifications(
        db,
        title="Întrebare frecventă nouă",
        message=f"A fost adăugată întrebarea „{faq.question}”.",
        href="/admin#intrebari",
        details=describe(
            ("Întrebare", faq.question),
            ("Stare", {"draft": "ciornă", "published": "publicată", "archived": "arhivată"}[faq.status]),
            ("Adăugat de", user.display_name),
            ("Răspuns", faq.answer),
        ),
    )
    await db.commit()
    await db.refresh(faq)
    return faq


@router.patch("/{faq_id}", response_model=FaqResponse)
async def update_faq(
    faq_id: int,
    payload: FaqUpdate,
    user: CurrentUser = Depends(require_roles("admin")),
    db: AsyncSession = Depends(get_db),
) -> Faq:
    faq = await db.get(Faq, faq_id)
    if faq is None:
        raise HTTPException(status_code=404, detail="Întrebarea nu a fost găsită.")
    values = payload.model_dump(exclude_unset=True)
    if any(key in values and values[key] != getattr(faq, key) for key in ("question", "answer")):
        faq.updated_at = datetime.now(timezone.utc)
    for key, value in values.items():
        setattr(faq, key, value)
    await db.commit()
    await db.refresh(faq)
    return faq


@router.delete("/{faq_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_faq(
    faq_id: int,
    user: CurrentUser = Depends(require_roles("admin")),
    db: AsyncSession = Depends(get_db),
) -> None:
    faq = await db.get(Faq, faq_id)
    if faq is None:
        raise HTTPException(status_code=404, detail="Întrebarea nu a fost găsită.")
    await db.delete(faq)
    await db.commit()
