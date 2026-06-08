from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, Field

from tweetmind_backend.schemas.profile import VoiceProfile

HistoryItemType = Literal["tweet", "reply", "quote", "analysis"]


class HistoryVariant(BaseModel):
    text: str = Field(min_length=1)
    angle: str = ""
    char_count: int = Field(ge=1)


class HistoryItem(BaseModel):
    id: str
    type: HistoryItemType
    variants: list[HistoryVariant] = Field(default_factory=list)
    original_tweet: str | None = None
    prompt: str | None = None
    tone: str | None = None
    profile: VoiceProfile | None = None
    source_tweet_count: int | None = Field(default=None, ge=0)
    metadata: dict[str, Any] = Field(default_factory=dict)
    created_at: datetime


class HistoryListResponse(BaseModel):
    items: list[HistoryItem] = Field(default_factory=list)


class HistoryClearResponse(BaseModel):
    cleared: bool
    deleted_count: int = Field(ge=0)
