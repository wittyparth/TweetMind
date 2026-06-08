from datetime import date

from pydantic import BaseModel, Field


class UsageTodayResponse(BaseModel):
    date: date
    generation_count: int = Field(ge=0)
    remaining_generation_count: int = Field(ge=0)
    tokens_in: int = Field(ge=0)
    tokens_out: int = Field(ge=0)
    limit: int = Field(ge=0)