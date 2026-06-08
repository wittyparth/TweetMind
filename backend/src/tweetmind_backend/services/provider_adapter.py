from __future__ import annotations

from typing import Any

import httpx

from tweetmind_backend.core.config import settings
from tweetmind_backend.schemas.keys import ProviderName


class ProviderAdapterError(Exception):
    pass


class ProviderAdapter:
    def __init__(self) -> None:
        self._timeout = 45.0

    async def generate_text(
        self,
        *,
        provider: ProviderName,
        model: str,
        api_key: str,
        system_prompt: str,
        user_prompt: str,
        max_tokens: int = 1200,
        temperature: float = 0.4,
    ) -> str:
        if provider == "anthropic":
            return await self._call_anthropic(
                model=model,
                api_key=api_key,
                system_prompt=system_prompt,
                user_prompt=user_prompt,
                max_tokens=max_tokens,
                temperature=temperature,
            )

        if provider == "gemini":
            return await self._call_gemini(
                model=model,
                api_key=api_key,
                system_prompt=system_prompt,
                user_prompt=user_prompt,
                max_tokens=max_tokens,
                temperature=temperature,
            )

        if provider in {"openai", "groq", "openrouter"}:
            return await self._call_openai_like(
                provider=provider,
                model=model,
                api_key=api_key,
                system_prompt=system_prompt,
                user_prompt=user_prompt,
                max_tokens=max_tokens,
                temperature=temperature,
            )

        raise ProviderAdapterError(f"Unsupported provider: {provider}")

    async def _call_openai_like(
        self,
        *,
        provider: ProviderName,
        model: str,
        api_key: str,
        system_prompt: str,
        user_prompt: str,
        max_tokens: int,
        temperature: float,
    ) -> str:
        url = {
            "openai": "https://api.openai.com/v1/chat/completions",
            "groq": "https://api.groq.com/openai/v1/chat/completions",
            "openrouter": "https://openrouter.ai/api/v1/chat/completions",
        }[provider]

        headers: dict[str, str] = {
            "Authorization": f"Bearer {api_key}",
            "Content-Type": "application/json",
        }
        if provider == "openrouter":
            headers["HTTP-Referer"] = settings.supabase_url or "https://tweetmind.local"

        body: dict[str, Any] = {
            "model": model,
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
            "temperature": temperature,
            "max_tokens": max_tokens,
        }

        # Enable JSON response mode for providers that support it
        # This eliminates the need for post-hoc JSON parsing on the happy path
        if provider in {"openai", "groq"}:
            body["response_format"] = {"type": "json_object"}

        async with httpx.AsyncClient(timeout=self._timeout) as client:
            response = await client.post(url, headers=headers, json=body)

        payload = self._safe_json(response)
        if response.status_code >= 400:
            message = self._extract_error(payload) or f"{provider} request failed ({response.status_code})."
            raise ProviderAdapterError(message)

        try:
            content = payload["choices"][0]["message"]["content"]
        except Exception as exc:
            raise ProviderAdapterError(f"{provider} returned an unexpected payload.") from exc

        if isinstance(content, list):
            joined = "\n".join(
                item.get("text", "") for item in content if isinstance(item, dict)
            ).strip()
            if joined:
                return joined

        if isinstance(content, str) and content.strip():
            return content
        raise ProviderAdapterError(f"{provider} returned empty content.")

    async def _call_anthropic(
        self,
        *,
        model: str,
        api_key: str,
        system_prompt: str,
        user_prompt: str,
        max_tokens: int,
        temperature: float,
    ) -> str:
        headers = {
            "x-api-key": api_key,
            "anthropic-version": "2023-06-01",
            "content-type": "application/json",
        }
        body = {
            "model": model,
            "system": system_prompt,
            "messages": [{"role": "user", "content": user_prompt},
                         {"role": "assistant", "content": "{"}],  # prefill to force JSON
            "max_tokens": max_tokens,
            "temperature": temperature,
        }

        async with httpx.AsyncClient(timeout=self._timeout) as client:
            response = await client.post("https://api.anthropic.com/v1/messages", headers=headers, json=body)

        payload = self._safe_json(response)
        if response.status_code >= 400:
            message = self._extract_error(payload) or f"anthropic request failed ({response.status_code})."
            raise ProviderAdapterError(message)

        try:
            parts = payload["content"]
        except Exception as exc:
            raise ProviderAdapterError("anthropic returned an unexpected payload.") from exc

        text_parts = []
        for part in parts:
            if isinstance(part, dict) and part.get("type") == "text" and isinstance(part.get("text"), str):
                text_parts.append(part["text"])
        text = "\n".join(text_parts).strip()
        # Anthropic prefill: response starts after '{' we sent, so prepend it back
        if text and not text.startswith("{") and not text.startswith("["):
            text = "{" + text
        if not text:
            raise ProviderAdapterError("anthropic returned empty content.")
        return text

    async def _call_gemini(
        self,
        *,
        model: str,
        api_key: str,
        system_prompt: str,
        user_prompt: str,
        max_tokens: int,
        temperature: float,
    ) -> str:
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={api_key}"
        body: dict[str, Any] = {
            "contents": [{"parts": [{"text": user_prompt}]}],
            "generationConfig": {
                "temperature": temperature,
                "maxOutputTokens": max_tokens,
                # Force JSON output — eliminates markdown code-fence wrapping
                "responseMimeType": "application/json",
            },
            "systemInstruction": {
                "parts": [{"text": system_prompt}],
            },
        }

        async with httpx.AsyncClient(timeout=self._timeout) as client:
            response = await client.post(url, json=body)

        payload = self._safe_json(response)
        if response.status_code >= 400:
            message = self._extract_error(payload) or f"gemini request failed ({response.status_code})."
            raise ProviderAdapterError(message)

        try:
            candidate = payload["candidates"][0]
            parts = candidate["content"]["parts"]
        except Exception as exc:
            raise ProviderAdapterError("gemini returned an unexpected payload.") from exc

        text = "\n".join(
            part.get("text", "") for part in parts if isinstance(part, dict)
        ).strip()
        if not text:
            raise ProviderAdapterError("gemini returned empty content.")
        return text

    @staticmethod
    def _safe_json(response: httpx.Response) -> dict[str, Any]:
        try:
            payload = response.json()
            return payload if isinstance(payload, dict) else {"raw": payload}
        except Exception:
            return {"raw": response.text}

    @staticmethod
    def _extract_error(payload: dict[str, Any]) -> str | None:
        error = payload.get("error")
        if isinstance(error, dict):
            if isinstance(error.get("message"), str):
                return error["message"]
            if isinstance(error.get("details"), str):
                return error["details"]
        if isinstance(error, str):
            return error
        return None


provider_adapter = ProviderAdapter()