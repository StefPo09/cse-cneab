"""Rules for media fields: only HTTPS links are accepted when content is saved.

Response schemas do not use `HttpsUrl`, so rows saved before the rule stay readable.
"""

from typing import Annotated
from urllib.parse import urlsplit

from pydantic import AfterValidator, StringConstraints


def require_https(value: str) -> str:
    parsed = urlsplit(value)
    if (
        parsed.scheme.lower() != "https"
        or not parsed.netloc
        or parsed.username is not None
        or parsed.password is not None
    ):
        raise ValueError("URL must be an HTTPS URL without credentials")
    return value


HttpsUrl = Annotated[str, StringConstraints(max_length=500), AfterValidator(require_https)]
AltText = Annotated[
    str,
    StringConstraints(strip_whitespace=True, max_length=300),
    AfterValidator(lambda value: value or None),
]
