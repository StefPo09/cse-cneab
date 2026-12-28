from datetime import datetime

from pydantic import BaseModel


class EmailDeliveryResponse(BaseModel):
    id: int
    recipient: str
    address: str | None
    title: str
    status: str
    attempts: int
    last_error: str | None
    created_at: datetime
    next_attempt_at: datetime


class EmailStatusResponse(BaseModel):
    problem: str | None
    deliveries: list[EmailDeliveryResponse]
    without_address: list[str]
