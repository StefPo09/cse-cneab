from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict


class NotificationResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    title: str
    message: str
    priority: Literal["normal", "important"]
    href: str | None
    created_at: datetime
    read_at: datetime | None
