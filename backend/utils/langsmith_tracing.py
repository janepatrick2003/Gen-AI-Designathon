import os

from config import env


def configure_langsmith() -> None:
    """Enable LangSmith tracing when LANGCHAIN_API_KEY (or LANGSMITH_API_KEY) is set.

    The trace project name comes from LANGSMITH_PROJECT; when it is unset, LangSmith
    uses its own default project.
    """
    api_key = env("LANGCHAIN_API_KEY") or env("LANGSMITH_API_KEY")
    if not api_key:
        return

    os.environ.setdefault("LANGCHAIN_TRACING_V2", "true")
    os.environ.setdefault("LANGCHAIN_API_KEY", api_key)
    project = env("LANGSMITH_PROJECT")
    if project:
        os.environ.setdefault("LANGCHAIN_PROJECT", project)
