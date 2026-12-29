"""File names and formats of uploads. No database here, so backups can use it."""

MEDIA_URL_PREFIX = "/api/v1/media/files/"

VARIANT_WIDTHS = (480, 960, 1600)

OFFICE_TYPES = {
    "docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    "odt": "application/vnd.oasis.opendocument.text",
    "ods": "application/vnd.oasis.opendocument.spreadsheet",
    "odp": "application/vnd.oasis.opendocument.presentation",
}
CONTENT_TYPES = {"webp": "image/webp", "pdf": "application/pdf", **OFFICE_TYPES}


def asset_filenames(key: str, extension: str, widths: list[int]) -> list[str]:
    """The main file first, then the responsive variants."""
    return [f"{key}.{extension}", *(f"{key}-{width}.{extension}" for width in widths)]
