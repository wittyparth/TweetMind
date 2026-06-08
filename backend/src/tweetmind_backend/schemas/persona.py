from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field

from tweetmind_backend.schemas.profile import VoiceProfile


class PersonaCreate(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    description: str = ""
    avatar_emoji: str = Field(default="🎭", min_length=1, max_length=10)
    source_type: Literal["extracted", "manual", "community"] = "manual"
    profile: VoiceProfile
    tags: list[str] = Field(default_factory=list)
    is_default: bool = False


class PersonaUpdate(BaseModel):
    name: str | None = Field(None, min_length=1, max_length=120)
    description: str | None = None
    avatar_emoji: str | None = Field(None, min_length=1, max_length=10)
    source_type: Literal["extracted", "manual", "community"] | None = None
    profile: VoiceProfile | None = None
    tags: list[str] | None = None
    is_default: bool | None = None


class PersonaOut(BaseModel):
    id: str
    name: str
    description: str
    avatar_emoji: str
    source_type: Literal["extracted", "manual", "community"]
    profile_json: dict  # returned from DB directly
    tags: list[str]
    is_default: bool
    created_at: datetime
