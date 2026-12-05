"""Validated request and response contracts shared by every endpoint."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from .config import max_history_chars, max_history_messages, max_prompt_chars

MAX_PROMPT = max_prompt_chars()
MAX_HISTORY = max_history_messages()
MAX_HISTORY_CHARS = max_history_chars()
MAX_INSTRUCTIONS = 2000
MAX_USER_NAME = 80


class ConversationMessage(BaseModel):
    model_config = ConfigDict(extra="ignore")

    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=MAX_PROMPT)

    @field_validator("content")
    @classmethod
    def content_not_blank(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Message content cannot be empty")
        return value


class ChatRequest(BaseModel):
    model_config = ConfigDict(extra="ignore")

    prompt: str = Field(min_length=1, max_length=MAX_PROMPT)
    instructions: str | None = Field(default=None, max_length=MAX_INSTRUCTIONS)
    conversationHistory: list[ConversationMessage] = Field(
        default_factory=list, max_length=MAX_HISTORY
    )
    userName: str | None = Field(default=None, max_length=MAX_USER_NAME)

    @field_validator("prompt")
    @classmethod
    def prompt_not_blank(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Prompt cannot be empty")
        return value

    @field_validator("instructions")
    @classmethod
    def clean_instructions(cls, value: str | None) -> str | None:
        if value is None:
            return None
        value = value.strip()
        return value or None

    @field_validator("userName")
    @classmethod
    def clean_user_name(cls, value: str | None) -> str | None:
        if value is None:
            return None
        value = value.strip()
        return value or None

    @model_validator(mode="after")
    def history_within_budget(self) -> "ChatRequest":
        total = sum(len(message.content) for message in self.conversationHistory)
        if total > MAX_HISTORY_CHARS:
            raise ValueError("Conversation history is too large")
        return self


class ChatResponse(BaseModel):
    response: str
    model: str
    provider: str


class EnhanceRequest(BaseModel):
    model_config = ConfigDict(extra="ignore")

    prompt: str = Field(min_length=1, max_length=MAX_PROMPT)

    @field_validator("prompt")
    @classmethod
    def prompt_not_blank(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Prompt cannot be empty")
        return value


class EnhanceResponse(BaseModel):
    improved_prompt: str
    model: str
    provider: str


class HealthResponse(BaseModel):
    status: str
    configured: bool
    model: str
    provider: str


class ByokTarget(BaseModel):
    """One model to call with a visitor-supplied key."""

    model_config = ConfigDict(extra="ignore")

    id: str = Field(min_length=1, max_length=80)
    provider: str = Field(min_length=1, max_length=40)
    baseUrl: str | None = Field(default=None, max_length=400)
    apiKey: str = Field(min_length=1, max_length=400)
    model: str = Field(min_length=1, max_length=200)


class ByokChatRequest(BaseModel):
    model_config = ConfigDict(extra="ignore")

    prompt: str = Field(min_length=1, max_length=MAX_PROMPT)
    conversationHistory: list[ConversationMessage] = Field(
        default_factory=list, max_length=MAX_HISTORY
    )
    targets: list[ByokTarget] = Field(min_length=1, max_length=8)

    @field_validator("prompt")
    @classmethod
    def prompt_not_blank(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Prompt cannot be empty")
        return value

    @model_validator(mode="after")
    def history_within_budget(self) -> "ByokChatRequest":
        total = sum(len(message.content) for message in self.conversationHistory)
        if total > MAX_HISTORY_CHARS:
            raise ValueError("Conversation history is too large")
        return self


class ByokResult(BaseModel):
    id: str
    model: str
    provider: str
    ok: bool
    text: str | None = None
    code: str | None = None
    error: str | None = None


class ByokChatResponse(BaseModel):
    results: list[ByokResult]


class ByokPreset(BaseModel):
    key: str
    label: str
    base_url: str


class ByokPresetsResponse(BaseModel):
    presets: list[ByokPreset]
    custom: bool = True
