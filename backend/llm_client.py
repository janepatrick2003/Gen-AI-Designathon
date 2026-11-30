import json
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

from config import env, env_int, require
from utils.langsmith_tracing import configure_langsmith

_project_client: AIProjectClient | None = None
_llm: Any = None


def build_azure_credential() -> TokenCredential:
    """Return the credential chain used for Azure AI Foundry.

    Prefer explicit service-principal or managed-identity credentials when available,
    and only fall back to Azure CLI after a longer timeout. This avoids the default
    Azure CLI credential timing out after 10 seconds in a hosted environment.
    """
    tenant_id = env("AZURE_TENANT_ID")
    client_id = env("AZURE_CLIENT_ID")
    client_secret = env("AZURE_CLIENT_SECRET")
    if tenant_id and client_id and client_secret:
        return ClientSecretCredential(tenant_id, client_id, client_secret)

    cli_timeout = env_int("AZURE_CLI_PROCESS_TIMEOUT_SECONDS", 30)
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
    endpoint = require("AZURE_FOUNDRY_PROJECT_ENDPOINT", "Azure AI Foundry project or Azure OpenAI v1 endpoint URL")
    if _is_openai_v1_endpoint(endpoint):
        if _direct_client is None:
            from openai import OpenAI

            api_key: Any = env("AZURE_OPENAI_API_KEY")
            if not api_key:
                token_scope = require(
                    "AZURE_OPENAI_TOKEN_SCOPE",
                    "Entra ID token scope, needed when AZURE_OPENAI_API_KEY is not set",
                )
                api_key = get_bearer_token_provider(build_azure_credential(), token_scope)
            _direct_client = OpenAI(base_url=endpoint.rstrip("/"), api_key=api_key)
        return _direct_client

    if _project_client is None:
        credential = cast(TokenCredential, build_azure_credential())
        try:
            _project_client = AIProjectClient(
                endpoint=endpoint,
                credential=credential,
            )
        except Exception as exc:  # pragma: no cover - surfaced in runtime logs
            raise RuntimeError(
                "Azure AI Foundry authentication is unavailable. Run 'az login' in this environment "
                "or set AZURE_TENANT_ID, AZURE_CLIENT_ID, and AZURE_CLIENT_SECRET in backend/.env."
            ) from exc
    return _project_client.get_openai_client()


def get_azure_chat_openai() -> ChatOpenAI:
    """Return the shared LangChain chat model backed by the configured Azure client."""
    global _llm
    if _llm is None:
        configure_langsmith()
        _llm = ChatOpenAI(
            model=require("AZURE_FOUNDRY_MODEL_DEPLOYMENT", "Azure model deployment name"),
            # Authentication happens in the injected client below; ChatOpenAI only needs a
            # non-empty placeholder here, and it is never sent to the service.
            api_key="unused-client-injected",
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
    """Invoke the configured Azure OpenAI deployment to synthesize recovery options.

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
