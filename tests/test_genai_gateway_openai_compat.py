"""Unit tests for the unified httpx OpenAI-Compatible GenAIGateway and agnostic HiveSettings."""

import json

import httpx
import pytest

from agents_swarm.config import HiveSettings
from agents_swarm.genai_client import GenAIGateway
from agents_swarm.models import GenAIQuotaExceededError


@pytest.mark.asyncio
async def test_gemini_studio_uses_openai_compat_endpoint() -> None:
    """Verify Gemini Studio provider routes through /v1beta/openai/chat/completions via httpx."""
    captured_requests: list[httpx.Request] = []

    async def handler(request: httpx.Request) -> httpx.Response:
        captured_requests.append(request)
        return httpx.Response(
            200,
            json={
                "choices": [
                    {"message": {"role": "assistant", "content": "Oi! Quero ver ofertas de TV."}}
                ]
            },
        )

    cfg = HiveSettings(
        ai_provider="gemini_studio",
        gemini_api_key="AIzaSyTestKey123456",
        genai_model_flash="gemini-3.8-flash",
    )
    gateway = GenAIGateway(cfg, http_transport=httpx.MockTransport(handler))
    assert gateway.is_live_configured is True

    reply = await gateway.generate_text(
        "Simule uma saudação de cliente.",
        use_thinking=True,
        fallback_text="Fallback",
    )
    assert reply == "Oi! Quero ver ofertas de TV."
    assert len(captured_requests) == 1
    req = captured_requests[0]
    assert str(req.url) == "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions"
    assert req.headers["Authorization"] == "Bearer AIzaSyTestKey123456"
    payload = json.loads(req.content.decode("utf-8"))
    assert payload["model"] == "gemini-3.8-flash"
    assert payload["reasoning_effort"] == "medium"


@pytest.mark.asyncio
async def test_openai_and_ollama_keyless_providers(monkeypatch: pytest.MonkeyPatch) -> None:
    """Verify OPENAI_API_KEY auto-configures OpenAI and Ollama runs keyless against local base_url."""
    monkeypatch.setenv("OPENAI_API_KEY", "sk-proj-test-openai-999")
    cfg_openai = HiveSettings(ai_provider="openai", llm_model="gpt-4o-mini")
    assert cfg_openai.llm_api_key == "sk-proj-test-openai-999"
    assert cfg_openai.gemini_api_key == "sk-proj-test-openai-999"
    assert cfg_openai.genai_model_flash == "gpt-4o-mini"

    captured_urls: list[str] = []

    async def handler(request: httpx.Request) -> httpx.Response:
        captured_urls.append(str(request.url))
        return httpx.Response(
            200,
            json={"choices": [{"message": {"content": "Resposta local Ollama"}}]},
        )

    cfg_ollama = HiveSettings(
        ai_provider="ollama",
        llm_base_url="http://127.0.0.1:11434/v1",
        llm_model="qwen2.5:14b",
        llm_api_key="",
        gemini_api_key="",
    )
    gw_ollama = GenAIGateway(cfg_ollama, http_transport=httpx.MockTransport(handler))
    assert gw_ollama.is_live_configured is True

    reply = await gw_ollama.generate_text("Teste Ollama", fallback_text="Fallback")
    assert reply == "Resposta local Ollama"
    assert captured_urls == ["http://127.0.0.1:11434/v1/chat/completions"]


@pytest.mark.asyncio
async def test_http_429_raises_genai_quota_exceeded_error() -> None:
    """Verify HTTP 429 from any OpenAI-compatible provider raises GenAIQuotaExceededError."""

    async def handler(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(429, json={"error": {"message": "Rate limit reached"}})

    cfg = HiveSettings(ai_provider="openai", llm_api_key="sk-test-429", llm_model="gpt-4o-mini")
    gateway = GenAIGateway(cfg, http_transport=httpx.MockTransport(handler))

    with pytest.raises(GenAIQuotaExceededError):
        await gateway.generate_text("Prompt", fallback_text="Fallback")


@pytest.mark.asyncio
async def test_gemini_404_auto_downgrades_to_latest_alias() -> None:
    """Verify a 404 on a preview Gemini model automatically retries with gemini-flash-latest."""
    models_called: list[str] = []

    async def handler(request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content.decode("utf-8"))
        models_called.append(body["model"])
        if len(models_called) == 1:
            return httpx.Response(404, json={"error": {"message": "Model not found"}})
        return httpx.Response(
            200,
            json={"choices": [{"message": {"content": "Recuperado via fallback latest"}}]},
        )

    cfg = HiveSettings(
        ai_provider="gemini_studio",
        llm_api_key="AIzaSyFallbackTest",
        llm_model="gemini-3.8-flash",
    )
    gateway = GenAIGateway(cfg, http_transport=httpx.MockTransport(handler))
    reply = await gateway.generate_text("Teste 404", fallback_text="Offline")
    assert reply == "Recuperado via fallback latest"
    assert models_called == ["gemini-3.8-flash", "gemini-flash-latest"]
