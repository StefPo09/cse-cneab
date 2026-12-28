"""Checking, processing and storing uploads, and finding where they are used.

Files live in MEDIA_DIR under random names. Images are decoded and written again
as WebP, which checks that they really are images and drops EXIF and GPS data.
"""

from dataclasses import dataclass
from io import BytesIO
import os
from pathlib import Path
import secrets
import warnings
import zipfile

from fastapi import HTTPException
from PIL import Image, ImageOps, UnidentifiedImageError
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.media_files import (
    CONTENT_TYPES,
    MEDIA_URL_PREFIX,
    OFFICE_TYPES,
    VARIANT_WIDTHS,
    asset_filenames,
)
from app.models.document import Document
from app.models.event import Event
from app.models.media_asset import MediaAsset
from app.models.post import Post
from app.models.team_member import TeamMember
from app.schemas.media_library import MediaUsage

MAX_BYTES = {"image": 8 * 1024 * 1024, "document": 10 * 1024 * 1024}
MAX_PIXELS = 40_000_000
MAX_SIDE = 2048
# Office files are ZIP archives; this stops one that unpacks to something huge.
MAX_UNPACKED_BYTES = 200 * 1024 * 1024


@dataclass
class ProcessedFile:
    key: str
    extension: str
    files: dict[str, bytes]
    width: int | None = None
    height: int | None = None

    @property
    def widths(self) -> list[int]:
        names = (name.rsplit(".", 1)[0] for name in self.files)
        return sorted(int(name.split("-")[1]) for name in names if "-" in name)

    @property
    def url(self) -> str:
        return f"{MEDIA_URL_PREFIX}{self.key}.{self.extension}"

    @property
    def content_type(self) -> str:
        return CONTENT_TYPES[self.extension]

    @property
    def size_bytes(self) -> int:
        return sum(len(data) for data in self.files.values())


def _invalid(detail: str) -> HTTPException:
    return HTTPException(status_code=422, detail=detail)


def _webp(image: Image.Image, icc_profile: bytes | None) -> bytes:
    buffer = BytesIO()
    image.save(
        buffer, "WEBP", quality=82, method=4, exif=b"", xmp=b"", icc_profile=icc_profile or b""
    )
    return buffer.getvalue()


def process_image(data: bytes) -> ProcessedFile:
    """Raises 422 unless the bytes really are a JPEG, PNG or WebP image."""
    unreadable = "Fișierul nu este o imagine JPEG, PNG sau WebP validă."
    try:
        with warnings.catch_warnings():
            warnings.simplefilter("error", Image.DecompressionBombWarning)
            with Image.open(BytesIO(data), formats=("JPEG", "PNG", "WEBP")) as source:
                if source.width * source.height > MAX_PIXELS:
                    raise _invalid("Imaginea are prea mulți pixeli (maximum 40 de megapixeli).")
                # A colour profile only fits the colour model it came with.
                icc_profile = (
                    source.info.get("icc_profile") if source.mode in {"RGB", "RGBA"} else None
                )
                source.load()
                image = ImageOps.exif_transpose(source)
                transparent = image.mode in {"RGBA", "LA", "PA"} or "transparency" in image.info
                image = image.convert("RGBA" if transparent else "RGB")
    except (Image.DecompressionBombError, Image.DecompressionBombWarning):
        raise _invalid("Imaginea are prea mulți pixeli (maximum 40 de megapixeli).") from None
    except (UnidentifiedImageError, OSError, ValueError, SyntaxError):
        raise _invalid(unreadable) from None

    image.thumbnail((MAX_SIDE, MAX_SIDE))
    key = secrets.token_hex(16)
    widths = [width for width in VARIANT_WIDTHS if width < image.width]
    names = asset_filenames(key, "webp", widths)
    files = {names[0]: _webp(image, icc_profile)}
    for name, width in zip(names[1:], widths):
        variant = image.resize((width, max(1, round(image.height * width / image.width))))
        files[name] = _webp(variant, icc_profile)
    return ProcessedFile(key, "webp", files, image.width, image.height)


def _check_office_archive(data: bytes, extension: str) -> None:
    wrong = f"Fișierul nu este un document .{extension} valid."
    required = {
        "docx": "word/document.xml",
        "xlsx": "xl/workbook.xml",
        "pptx": "ppt/presentation.xml",
    }.get(extension, "mimetype")
    try:
        with zipfile.ZipFile(BytesIO(data)) as archive:
            names = archive.namelist()
            if sum(item.file_size for item in archive.infolist()) > MAX_UNPACKED_BYTES:
                raise _invalid("Documentul este prea mare după dezarhivare.")
            if required not in names:
                raise _invalid(wrong)
            if required == "mimetype":
                if archive.getinfo("mimetype").file_size > 200:
                    raise _invalid(wrong)
                if archive.read("mimetype").decode("ascii", "replace") != OFFICE_TYPES[extension]:
                    raise _invalid(wrong)
    except (zipfile.BadZipFile, OSError, NotImplementedError, RuntimeError):
        raise _invalid(wrong) from None
    if any(
        "vbaproject" in name.casefold() or name.startswith(("Basic/", "Scripts/"))
        for name in names
    ):
        raise _invalid("Documentele cu macrocomenzi nu sunt acceptate.")


def process_document(data: bytes, file_name: str) -> ProcessedFile:
    """Raises 422 unless the content matches an allowed extension."""
    extension = Path(file_name).suffix.lower().lstrip(".")
    if extension == "pdf":
        # The end marker is missing from a file that was cut short.
        if not data.startswith(b"%PDF-") or b"%%EOF" not in data[-2048:]:
            raise _invalid("Fișierul nu este un PDF valid sau este incomplet.")
    elif extension in OFFICE_TYPES:
        _check_office_archive(data, extension)
    else:
        raise _invalid("Sunt acceptate doar documente PDF, DOCX, XLSX, PPTX, ODT, ODS și ODP.")
    key = secrets.token_hex(16)
    return ProcessedFile(key, extension, {f"{key}.{extension}": data})


def media_dir() -> Path:
    return settings.media_dir.expanduser().resolve()


def write_files(files: dict[str, bytes]) -> None:
    """All files or none: each is written beside its final name, then renamed."""
    directory = media_dir()
    directory.mkdir(parents=True, exist_ok=True, mode=0o700)
    written: list[str] = []
    try:
        for name, data in files.items():
            temporary = directory / f".{name}.tmp"
            try:
                temporary.write_bytes(data)
                os.replace(temporary, directory / name)
            finally:
                temporary.unlink(missing_ok=True)
            written.append(name)
    except OSError:
        remove_files(written)
        raise


def remove_files(names: list[str]) -> None:
    for name in names:
        (media_dir() / name).unlink(missing_ok=True)


async def check_media_reference(db: AsyncSession, value: str | None, kind: str) -> None:
    """A link into the library must name an existing upload of the right kind."""
    if not value or not value.startswith("/api/v1/media/"):
        return
    found = await db.scalar(
        select(MediaAsset.id).where(
            MediaAsset.url == value,
            MediaAsset.kind == kind,
            MediaAsset.deleted_at.is_(None),
        )
    )
    if found is None:
        raise _invalid("Fișierul ales nu există în biblioteca media.")


# Each place that can use an upload: label, URL column, title column, "is public".
_REFERENCES = (
    ("post", Post, Post.cover_image_url, Post.title, Post.status == "published"),
    ("event", Event, Event.cover_image_url, Event.title, Event.status == "published"),
    ("team_member", TeamMember, TeamMember.photo_url, TeamMember.name, TeamMember.is_active),
    ("document", Document, Document.file_url, Document.title, Document.is_public),
)


async def find_usage(db: AsyncSession, urls: list[str]) -> dict[str, list[MediaUsage]]:
    usage: dict[str, list[MediaUsage]] = {url: [] for url in urls}
    for label, model, column, title, public in _REFERENCES:
        rows = await db.execute(
            select(column, model.id, title, public.label("published")).where(column.in_(urls))
        )
        for url, item_id, item_title, published in rows:
            usage[url].append(
                MediaUsage(type=label, id=item_id, title=item_title, published=bool(published))
            )
    return usage
