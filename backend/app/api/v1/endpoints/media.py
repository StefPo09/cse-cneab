"""The media library: uploads, their management and their public delivery.

Nothing is public just because it was uploaded. A file is served to visitors
only while published content uses it; staff can preview the rest.
"""

import asyncio
from datetime import datetime, timedelta, timezone
import re
from typing import Literal
from urllib.parse import unquote

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from fastapi.responses import FileResponse
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from starlette.requests import ClientDisconnect

from app.core.auth import CurrentUser, get_optional_current_user, require_roles
from app.core.config import settings
from app.core.db import get_db
from app.core.media import (
    MAX_BYTES,
    find_usage,
    media_dir,
    process_document,
    process_image,
    remove_files,
    write_files,
)
from app.core.media_files import CONTENT_TYPES, asset_filenames
from app.models.media_asset import MediaAsset
from app.schemas.media_library import MediaResponse, MediaUpdate

router = APIRouter()

# Admins handle everything; the president and secretary only images (team photos
# and event covers).
IMAGE_ROLES = ("admin", "president", "secretary")
UPLOADS_PER_HOUR = 40
_FILE_NAME = re.compile(r"^([0-9a-f]{32})(?:-\d{3,4})?\.[a-z]{3,4}$")
# Decoding large images takes a lot of memory, so only a few run at a time.
_processing = asyncio.Semaphore(2)


def _may_use(user: CurrentUser, kind: str) -> bool:
    return user.role == "admin" or (kind == "image" and user.role in IMAGE_ROLES)


def _can_manage(user: CurrentUser, asset: MediaAsset) -> bool:
    return user.role == "admin" or (asset.uploaded_by == user.id and _may_use(user, asset.kind))


async def _responses(
    db: AsyncSession, user: CurrentUser, assets: list[MediaAsset]
) -> list[MediaResponse]:
    usage = await find_usage(db, [asset.url for asset in assets])
    return [
        MediaResponse.model_validate(asset).model_copy(
            update={"used_by": usage[asset.url], "can_manage": _can_manage(user, asset)}
        )
        for asset in assets
    ]


async def _manageable(db: AsyncSession, user: CurrentUser, asset_id: int) -> MediaAsset:
    asset = await db.get(MediaAsset, asset_id)
    if asset is None or not _may_use(user, asset.kind):
        raise HTTPException(status_code=404, detail="Fișierul nu există.")
    if not _can_manage(user, asset):
        raise HTTPException(status_code=403, detail="Poți modifica doar fișierele încărcate de tine.")
    return asset


async def _read_body(request: Request, limit: int) -> bytes:
    too_large = HTTPException(
        status_code=413, detail=f"Fișierul depășește {limit // (1024 * 1024)} MB."
    )
    declared = request.headers.get("content-length", "")
    if declared.isdigit() and int(declared) > limit:
        raise too_large
    data = bytearray()
    try:
        async for chunk in request.stream():
            data.extend(chunk)
            if len(data) > limit:
                raise too_large
    except ClientDisconnect:
        raise HTTPException(status_code=400, detail="Încărcarea a fost întreruptă.") from None
    if not data or (declared.isdigit() and int(declared) != len(data)):
        raise HTTPException(status_code=400, detail="Încărcarea este incompletă. Încearcă din nou.")
    return bytes(data)


def _clean_name(value: str) -> str:
    """Only a label: the stored file gets a random name."""
    name = unquote(value).replace("\\", "/").rsplit("/", 1)[-1]
    return "".join(char for char in name if char.isprintable()).strip()[-200:]


@router.post("", response_model=MediaResponse, status_code=status.HTTP_201_CREATED)
async def upload_media(
    request: Request,
    kind: Literal["image", "document"] = Query(),
    user: CurrentUser = Depends(require_roles(*IMAGE_ROLES)),
    db: AsyncSession = Depends(get_db),
) -> MediaResponse:
    """The request body is the file itself, so it is read only after sign-in."""
    if not _may_use(user, kind):
        raise HTTPException(status_code=403, detail="Doar administratorul poate încărca documente.")
    name = _clean_name(request.headers.get("x-file-name", ""))
    if not name:
        raise HTTPException(status_code=422, detail="Lipsește numele fișierului.")
    decorative = kind == "image" and request.headers.get("x-decorative") == "true"
    alt_text = unquote(request.headers.get("x-alt-text", "")).strip() or None
    if kind == "document" or decorative:
        alt_text = None
    elif alt_text is None:
        raise HTTPException(
            status_code=422,
            detail="Scrie un text alternativ sau marchează imaginea ca decorativă.",
        )
    if alt_text and len(alt_text) > 300:
        raise HTTPException(status_code=422, detail="Textul alternativ are cel mult 300 de caractere.")

    recent = await db.scalar(
        select(func.count(MediaAsset.id)).where(
            MediaAsset.uploaded_by == user.id,
            MediaAsset.created_at > datetime.now(timezone.utc) - timedelta(hours=1),
        )
    )
    if recent >= UPLOADS_PER_HOUR:
        raise HTTPException(status_code=429, detail="Prea multe încărcări. Încearcă peste o oră.")

    data = await _read_body(request, MAX_BYTES[kind])
    async with _processing:
        if kind == "image":
            processed = await asyncio.to_thread(process_image, data)
        else:
            processed = await asyncio.to_thread(process_document, data, name)

    used = await db.scalar(select(func.coalesce(func.sum(MediaAsset.size_bytes), 0)))
    if used + processed.size_bytes > settings.media_max_total_mb * 1024 * 1024:
        raise HTTPException(
            status_code=507,
            detail="Spațiul pentru fișiere este plin. Șterge definitiv fișierele nefolosite.",
        )
    try:
        await asyncio.to_thread(write_files, processed.files)
    except OSError:
        raise HTTPException(
            status_code=503, detail="Fișierul nu a putut fi salvat. Încearcă din nou."
        ) from None

    asset = MediaAsset(
        key=processed.key,
        url=processed.url,
        kind=kind,
        original_name=name,
        content_type=processed.content_type,
        extension=processed.extension,
        size_bytes=processed.size_bytes,
        width=processed.width,
        height=processed.height,
        widths=processed.widths,
        alt_text=alt_text,
        is_decorative=decorative,
        uploaded_by=user.id,
    )
    db.add(asset)
    try:
        await db.commit()
    except Exception:
        remove_files(list(processed.files))
        raise
    await db.refresh(asset)
    return (await _responses(db, user, [asset]))[0]


@router.get("", response_model=list[MediaResponse])
async def list_media(
    kind: Literal["image", "document"] | None = None,
    q: str | None = Query(default=None, max_length=100),
    deleted: bool = False,
    limit: int = Query(default=60, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    user: CurrentUser = Depends(require_roles(*IMAGE_ROLES)),
    db: AsyncSession = Depends(get_db),
) -> list[MediaResponse]:
    statement = select(MediaAsset).order_by(MediaAsset.created_at.desc(), MediaAsset.id.desc())
    statement = statement.where(
        MediaAsset.deleted_at.is_not(None) if deleted else MediaAsset.deleted_at.is_(None)
    )
    if user.role != "admin":
        statement = statement.where(MediaAsset.kind == "image")
    if kind:
        statement = statement.where(MediaAsset.kind == kind)
    if q:
        statement = statement.where(
            MediaAsset.original_name.icontains(q, autoescape=True)
            | MediaAsset.alt_text.icontains(q, autoescape=True)
        )
    result = await db.execute(statement.limit(limit).offset(offset))
    return await _responses(db, user, list(result.scalars().all()))


@router.patch("/{asset_id}", response_model=MediaResponse)
async def update_media(
    asset_id: int,
    payload: MediaUpdate,
    user: CurrentUser = Depends(require_roles(*IMAGE_ROLES)),
    db: AsyncSession = Depends(get_db),
) -> MediaResponse:
    asset = await _manageable(db, user, asset_id)
    updates = payload.model_dump(exclude_unset=True)
    if updates.get("original_name"):
        name = _clean_name(updates["original_name"])
        # The extension says what the file is, so renaming keeps it.
        if asset.kind == "document" and not name.lower().endswith(f".{asset.extension}"):
            name = f"{name}.{asset.extension}"
        asset.original_name = name
    if asset.kind == "image":
        if updates.get("is_decorative") is not None:
            asset.is_decorative = updates["is_decorative"]
        if "alt_text" in updates:
            asset.alt_text = (updates["alt_text"] or "").strip() or None
        if asset.is_decorative:
            asset.alt_text = None
        elif asset.alt_text is None:
            raise HTTPException(
                status_code=422,
                detail="Scrie un text alternativ sau marchează imaginea ca decorativă.",
            )
    await db.commit()
    await db.refresh(asset)
    return (await _responses(db, user, [asset]))[0]


async def _refuse_if_used(db: AsyncSession, asset: MediaAsset) -> None:
    used_by = (await find_usage(db, [asset.url]))[asset.url]
    if used_by:
        titles = ", ".join(f"„{item.title}”" for item in used_by[:5])
        raise HTTPException(
            status_code=409,
            detail=f"Fișierul este folosit de {titles}. Scoate-l de acolo mai întâi.",
        )


@router.delete("/{asset_id}", status_code=status.HTTP_204_NO_CONTENT)
async def trash_media(
    asset_id: int,
    user: CurrentUser = Depends(require_roles(*IMAGE_ROLES)),
    db: AsyncSession = Depends(get_db),
) -> None:
    """Moves an unused file to the trash; it stays on disk and can be restored."""
    asset = await _manageable(db, user, asset_id)
    await _refuse_if_used(db, asset)
    asset.deleted_at = datetime.now(timezone.utc)
    await db.commit()


@router.post("/{asset_id}/restore", response_model=MediaResponse)
async def restore_media(
    asset_id: int,
    user: CurrentUser = Depends(require_roles(*IMAGE_ROLES)),
    db: AsyncSession = Depends(get_db),
) -> MediaResponse:
    asset = await _manageable(db, user, asset_id)
    asset.deleted_at = None
    await db.commit()
    await db.refresh(asset)
    return (await _responses(db, user, [asset]))[0]


@router.delete("/{asset_id}/permanent", status_code=status.HTTP_204_NO_CONTENT)
async def purge_media(
    asset_id: int,
    user: CurrentUser = Depends(require_roles("admin")),
    db: AsyncSession = Depends(get_db),
) -> None:
    """For example when the consent for a photograph is withdrawn."""
    asset = await _manageable(db, user, asset_id)
    if asset.deleted_at is None:
        raise HTTPException(status_code=409, detail="Mută mai întâi fișierul în coș.")
    await _refuse_if_used(db, asset)
    names = asset_filenames(asset.key, asset.extension, asset.widths)
    await db.delete(asset)
    await db.commit()
    remove_files(names)


@router.get("/files/{file_name}", response_class=FileResponse)
async def serve_media(
    file_name: str,
    request: Request,
    db: AsyncSession = Depends(get_db),
) -> FileResponse:
    missing = HTTPException(status_code=404, detail="Fișierul nu există.")
    match = _FILE_NAME.fullmatch(file_name)
    if match is None:
        raise missing
    asset = await db.scalar(select(MediaAsset).where(MediaAsset.key == match.group(1)))
    if asset is None or file_name not in asset_filenames(asset.key, asset.extension, asset.widths):
        raise missing
    public = asset.deleted_at is None and any(
        item.published for item in (await find_usage(db, [asset.url]))[asset.url]
    )
    if not public:
        # Only looked up here: an expired session must not hide a public image.
        try:
            user = await get_optional_current_user(request, db)
        except HTTPException:
            user = None
        if user is None or not _may_use(user, asset.kind):
            raise missing
    path = media_dir() / file_name
    if not path.is_file():
        raise missing

    headers = {
        "X-Content-Type-Options": "nosniff",
        # Short and never shared (reference/public-caching.md), so that unpublishing
        # also takes the file down quickly.
        "Cache-Control": "private, max-age=60" if public else "private, no-store",
    }
    # Chrome's PDF viewer does not work under a content security policy.
    if asset.extension != "pdf":
        headers["Content-Security-Policy"] = "default-src 'none'"
    return FileResponse(
        path,
        media_type=CONTENT_TYPES[asset.extension],
        headers=headers,
        filename=asset.original_name if asset.kind == "document" else file_name,
        content_disposition_type="inline" if asset.extension in {"pdf", "webp"} else "attachment",
    )
