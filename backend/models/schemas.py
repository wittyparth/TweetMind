from enum import Enum

from pydantic import BaseModel, Field
from pydantic import model_validator


class GenerationMode(str, Enum):
    REPLY = 'reply'
    QUOTE = 'quote'
    VIRAL = 'viral'


class KeyMode(str, Enum):
    MANAGED = 'managed'
    BYOK = 'byok'


class UserContext(BaseModel):
    user_id: str
    is_pro: bool = False


class AuthVerifyResponse(BaseModel):
    user_id: str
    is_pro: bool


class GenerateRequest(BaseModel):
    mode: GenerationMode
    text: str = Field(min_length=1)
    custom_prompt: str | None = None
    key_mode: KeyMode = KeyMode.MANAGED
    provider: str | None = None
    model: str | None = None
    api_key: str | None = None

    @model_validator(mode='after')
    def validate_key_mode(self) -> 'GenerateRequest':
        allowed_models = {
            'openai': {'gpt-4o-mini', 'gpt-4.1-mini'},
            'anthropic': {'claude-sonnet-4-20250514'},
            'gemini': {'gemini-2.0-flash'},
            'groq': {'llama-3.3-70b-versatile'},
            'openrouter': {'openai/gpt-4o-mini'},
        }

        if self.key_mode == KeyMode.BYOK:
            if not self.provider or not self.model or not self.api_key:
                raise ValueError('provider, model, and api_key are required for byok mode')

            provider_models = allowed_models.get(self.provider)
            if not provider_models or self.model not in provider_models:
                raise ValueError('model is not valid for provider')

        return self


class GenerateResponse(BaseModel):
    request_id: str
    mode: GenerationMode
    variants: list[str]
    remaining: int | None
    key_mode: KeyMode
    provider: str
    model: str


class BillingWebhookEvent(BaseModel):
    event_type: str
    user_id: str
    is_pro: bool
