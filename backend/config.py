"""Central access to environment configuration.

Every deployment-specific value (keys, tokens, endpoints, hosts, ports, IDs,
model deployment names, phone/email defaults) is read from the environment
through this module. None of them has a fallback value in code: when a required
value is missing, a ``MissingConfigError`` names the variable to set.

Values are read at call time, so ``backend/.env`` (loaded in ``main.py``) or the
process environment can supply them.
"""

import os


class MissingConfigError(RuntimeError):
    """Raised when a required environment variable is not set."""


def env(name: str) -> str:
    """Return the trimmed value of ``name``, or an empty string when unset."""
    return os.getenv(name, "").strip()


def require(name: str, purpose: str) -> str:
    """Return the value of ``name`` or raise ``MissingConfigError`` explaining what it is for."""
    value = env(name)
    if not value:
        raise MissingConfigError(f"{name} is not set ({purpose}). Add it to backend/.env.")
    return value


def require_int(name: str, purpose: str) -> int:
    """Return ``name`` parsed as an integer, raising ``MissingConfigError`` when unset or invalid."""
    raw = require(name, purpose)
    try:
        return int(raw)
    except ValueError as exc:
        raise MissingConfigError(f"{name} must be an integer ({purpose}); got {raw!r}.") from exc


def env_int(name: str, default: int) -> int:
    """Return an optional integer tuning value (timeouts and similar), or ``default``."""
    raw = env(name)
    try:
        return int(raw) if raw else default
    except ValueError:
        return default


def env_list(name: str) -> list[str]:
    """Return a comma-separated variable as a list of non-empty, trimmed items."""
    return [item.strip() for item in env(name).split(",") if item.strip()]
