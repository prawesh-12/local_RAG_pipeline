from langchain_community.llms import Ollama

from backend.config import get_settings


def get_llm() -> Ollama:
    settings = get_settings()
    return Ollama(
        model=settings.ollama_model,
        base_url=settings.ollama_base_url,
        temperature=0.3,
    )
