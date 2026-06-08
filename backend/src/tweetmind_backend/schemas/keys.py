from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field, field_validator

ProviderName = Literal["openai", "anthropic", "gemini", "groq", "openrouter"]


class KeyStoreRequest(BaseModel):
    provider: ProviderName
    api_key: str = Field(min_length=10, max_length=500)

    @field_validator("provider", mode="before")
    @classmethod
    def normalize_provider(cls, value: str) -> str:
        return value.lower().strip()


class KeyMeta(BaseModel):
    provider: ProviderName
    key_last4: str
    is_active: bool
    updated_at: datetime


class KeyStoreResponse(BaseModel):
    provider: ProviderName
    key_last4: str
    is_active: bool
    message: str


class KeyListResponse(BaseModel):
    keys: list[KeyMeta]


class KeyDeleteResponse(BaseModel):
    provider: ProviderName
    deleted: bool
    message: str