from typing import Literal

from pydantic import BaseModel, Field, field_validator, model_validator

from tweetmind_backend.schemas.keys import ProviderName
from tweetmind_backend.schemas.profile import VoiceProfile

GenerationMode = Literal["tweet", "reply", "quote"]
TweetOutputMode = Literal["short", "medium", "thread"]


class SafetyResult(BaseModel):
    contains_blocked_topic: bool = False
    blocked_matches: list[str] = Field(default_factory=list)


class GenerationVariant(BaseModel):
    text: str = Field(min_length=1)
    angle: str = Field(min_length=1, max_length=120)
    char_count: int = Field(ge=1)
    safety: SafetyResult

    @field_validator("text")
    @classmethod
    def strip_text(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Variant text cannot be empty.")
        return cleaned


class GenerationMeta(BaseModel):
    provider: ProviderName
    model: str
    latency_ms: int = Field(ge=0)
    tokens_in: int = Field(ge=0)
    tokens_out: int = Field(ge=0)


class GenerationResponse(BaseModel):
    variants: list[GenerationVariant] = Field(min_length=3, max_length=3)
    meta: GenerationMeta

    @model_validator(mode="after")
    def validate_unique_variants(self) -> "GenerationResponse":
        texts = [variant.text.strip().lower() for variant in self.variants]
        if len(set(texts)) != len(texts):
            raise ValueError("All generated variants must be unique.")
        return self


class GenerationRequest(BaseModel):
    raw_input: str = Field(min_length=1, max_length=4000)
    provider: ProviderName
    model: str = Field(min_length=1, max_length=100)
    output_mode: TweetOutputMode = "short"
    custom_prompt: str | None = Field(default=None, max_length=2000)
    blocklist: list[str] = Field(default_factory=list)
    profile: VoiceProfile | None = None

    # Structured generation params — replaces embedding in raw_input
    tone: str | None = Field(default=None, max_length=50)
    hook_style: str | None = Field(default=None, max_length=100)
    content_type: str | None = Field(default=None, max_length=20)    # TYPE_01 … TYPE_15
    primary_goal: str | None = Field(default=None, max_length=20)    # likes/reposts/replies/bookmarks/quotes/follows
    emotion: str | None = Field(default=None, max_length=20)          # awe/amusement/surprise/excitement
    few_shot_examples: list[str] = Field(default_factory=list, max_length=5)
    persona_mode_name: str | None = Field(default=None, max_length=100)  # logging only

    @field_validator("blocklist")
    @classmethod
    def normalize_blocklist(cls, values: list[str]) -> list[str]:
        normalized = [value.strip().lower() for value in values if value.strip()]
        unique_values = sorted(set(normalized))
        return unique_values

    @field_validator("few_shot_examples")
    @classmethod
    def trim_examples(cls, values: list[str]) -> list[str]:
        return [v.strip() for v in values if v.strip()][:5]