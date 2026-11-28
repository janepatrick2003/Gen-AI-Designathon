import json
import os
from typing import Any, cast

from azure.core.credentials import TokenCredential
from azure.identity import (
    AzureCliCredential,
    ChainedTokenCredential,
    ClientSecretCredential,
    DefaultAzureCredential,
    EnvironmentCredential,
    ManagedIdentityCredential,
    get_bearer_token_provider,
)
from azure.ai.projects import AIProjectClient
from langchain_openai import ChatOpenAI

from utils.langsmith_tracing import configure_langsmith

PROJECT_ENDPOINT = os.getenv(
    "AZURE_FOUNDRY_PROJECT_ENDPOINT",
    "https://bfs-to-dev-foundry.services.ai.azure.com/api/projects/FinBot",
)
MODEL_DEPLOYMENT = os.getenv("AZURE_FOUNDRY_MODEL_DEPLOYMENT", "gpt-4.1")

_project_client: AIProjectClient | None = None
_llm: Any = None


def build_azure_credential() -> TokenCredential:
    """Return the credential chain used for Azure AI Foundry.

    Prefer explicit service-principal or managed-identity credentials when available,
    and only fall back to Azure CLI after a longer timeout. This avoids the default
    Azure CLI credential timing out after 10 seconds in a hosted environment.
    """
    tenant_id = os.getenv("AZURE_TENANT_ID", "").strip()
    client_id = os.getenv("AZURE_CLIENT_ID", "").strip()
    client_secret = os.getenv("AZURE_CLIENT_SECRET", "").strip()
    if tenant_id and client_id and client_secret:
        return ClientSecretCredential(tenant_id, client_id, client_secret)

    cli_timeout = int(os.getenv("AZURE_CLI_PROCESS_TIMEOUT_SECONDS", "30"))
    try:
        return ChainedTokenCredential(
            EnvironmentCredential(),
            ManagedIdentityCredential(),
            AzureCliCredential(process_timeout=cli_timeout),
        )
    except Exception:
        return DefaultAzureCredential(
            exclude_cli_credential=False,
            exclude_interactive_browser_credential=True,
            exclude_shared_token_cache_credential=True,
            exclude_visual_studio_code_credential=True,
        )


_direct_client: Any = None


def _is_openai_v1_endpoint(endpoint: str) -> bool:
    return "/openai/v1" in endpoint.rstrip("/")


def get_openai_client() -> Any:
    """Return the authenticated OpenAI-compatible client.

    Supports two endpoint styles:
    - Azure AI Foundry project URL (…/api/projects/<name>) via AIProjectClient.
    - Azure OpenAI v1 URL (…/openai/v1) via the OpenAI SDK, authenticated with
      AZURE_OPENAI_API_KEY when set, otherwise an Entra ID bearer token.
    """
    global _project_client, _direct_client
    if _is_openai_v1_endpoint(PROJECT_ENDPOINT):
        if _direct_client is None:
            from openai import OpenAI

            api_key = os.getenv("AZURE_OPENAI_API_KEY", "").strip()
            if not api_key:
                api_key = get_bearer_token_provider(
                    build_azure_credential(), "https://cognitiveservices.azure.com/.default"
                )
            _direct_client = OpenAI(base_url=PROJECT_ENDPOINT.rstrip("/"), api_key=api_key)
        return _direct_client

    if _project_client is None:
        credential = cast(TokenCredential, build_azure_credential())
        try:
            _project_client = AIProjectClient(
                endpoint=PROJECT_ENDPOINT,
                credential=credential,
            )
        except Exception as exc:  # pragma: no cover - surfaced in runtime logs
            raise RuntimeError(
                "Azure AI Foundry authentication is unavailable. Run 'az login' in this environment "
                "or set AZURE_TENANT_ID, AZURE_CLIENT_ID, and AZURE_CLIENT_SECRET before starting the crawl."
            ) from exc
    return _project_client.get_openai_client()


def get_azure_chat_openai() -> ChatOpenAI:
    """Return the shared LangChain model backed by the FinBot Foundry client."""
    global _llm
    if _llm is None:
        configure_langsmith()
        _llm = ChatOpenAI(
            model=MODEL_DEPLOYMENT,
            api_key="foundry-managed-credential",
            client=get_openai_client().chat.completions,
            streaming=True,
            temperature=0,
        )
    return _llm


def get_shared_llm() -> ChatOpenAI:
    """Alias used by analysis, news, and agent callers."""
    return get_azure_chat_openai()


def get_llm_provider_name() -> str:
    """Neutral operational label for session metadata."""
    return "autonomous-recovery-engine"


def generate_recovery_options_with_azure_llm(
    event_context: dict[str, Any],
) -> list[dict[str, Any]] | None:
    """Invoke Azure OpenAI (gpt-4.1 via Azure AI Foundry) to synthesize recovery options.

    Returns parsed recovery option dictionaries, or None if Azure credentials are not
    currently authenticated in the local environment (allowing deterministic fallback).
    """
    prompt = (
        "You are an airline and rail operations recovery planner. Given the disruption telemetry, "
        "impacted services, and crew legality exposure below, generate 3 distinct recovery options "
        "(Option A, Option B, Option C) as a strict JSON array. Each item must have keys:\n"
        "label, title, strategyType (one of 'Asset Swap', 'Consolidation & Reroute', 'Interline & Reserve Callout'), "
        "recommended (boolean, true for exactly one), confidence (object with overall, historicalMatch, crewBuffer, "
        "assetReadiness as ints 0-100, and rationale string), summary, tradeOffs (object with netCostUsd int, "
        "avgDelayMin int, connectionsPreservedPct int, crewCompliancePct int, cascadeRisk 'Low'|'Moderate'|'Elevated'), "
        "pros (array of 2-3 strings), cons (array of 1-2 strings), executionSteps (array of 3-4 strings), "
        "passengerMessagingAngle (string).\n\n"
        f"DISRUPTION CONTEXT:\n{json.dumps(event_context, indent=2)}\n\n"
        "Return ONLY valid JSON array with no markdown fences."
    )

    try:
        llm = get_shared_llm()
        response = llm.invoke(prompt)
        raw = str(getattr(response, "content", "")).strip()
        if raw.startswith("```"):
            raw = raw.strip("`")
            if raw.startswith("json"):
                raw = raw[4:].strip()
        parsed = json.loads(raw)
        if isinstance(parsed, list) and len(parsed) >= 2:
            return parsed
        return None
    except Exception as exc:
        print(f"[LLM] Azure AI Foundry invocation skipped/fallback: {exc}")
        return None


def personalize_traveler_message_with_azure_llm(
    passenger: dict[str, Any],
    event_title: str,
    option_title: str,
    avg_delay_min: int,
) -> str | None:
    """Use Azure OpenAI to craft a concise, empathetic, single-send traveler notification."""
    prompt = (
        "Write one concise operational traveler notification (under 240 characters) for SMS/Email/Push.\n"
        f"Passenger: {passenger.get('name')} (PNR {passenger.get('pnr')}, Tier {passenger.get('tier')})\n"
        f"Service: {passenger.get('serviceCode')} ({passenger.get('mode')})\n"
        f"Disruption: {event_title}\n"
        f"Approved Plan: {option_title} (approx +{avg_delay_min} min)\n"
        f"Action: {passenger.get('recommendedAction')}\n"
        "Output ONLY the message text."
    )
    try:
        llm = get_shared_llm()
        response = llm.invoke(prompt)
        text = str(getattr(response, "content", "")).strip()
        return text[:280] if text else None
    except Exception:
        return None
