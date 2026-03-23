from ollama import Client
from langchain_community.llms import Ollama

from backend.config import get_settings


def get_llm() -> Ollama:
    settings = get_settings()
    return Ollama(
        model=settings.ollama_model,
        base_url=settings.ollama_base_url,
        temperature=0.3,
    )


def get_ollama_client() -> Client:
    return Client(host=get_settings().ollama_base_url)


def _extract_model_names(list_response) -> list[str]:
    if isinstance(list_response, dict):
        raw_models = list_response.get("models", [])
    else:
        raw_models = getattr(list_response, "models", [])

    model_names: list[str] = []
    for item in raw_models or []:
        if isinstance(item, dict):
            name = item.get("model") or item.get("name")
        else:
            name = getattr(item, "model", None) or getattr(item, "name", None)
        if name:
            model_names.append(str(name))
    return model_names


def resolve_ollama_model(preferred_model: str | None = None) -> str:
    settings = get_settings()
    desired_model = preferred_model or settings.ollama_model

    try:
        available_models = _extract_model_names(get_ollama_client().list())
    except Exception as exc:
        raise RuntimeError("Unable to reach Ollama. Ensure the Ollama service is running.") from exc

    if not available_models:
        raise RuntimeError(
            "No Ollama models are installed. Run `docker exec -it findai-ollama ollama pull qwen2.5-coder:7b` or set OLLAMA_MODEL to an installed model."
        )

    if desired_model in available_models:
        return desired_model

    desired_base = desired_model.split(":", 1)[0]
    for model_name in available_models:
        if model_name.split(":", 1)[0] == desired_base:
            return model_name

    return available_models[0]
