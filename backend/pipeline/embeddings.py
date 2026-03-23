from functools import lru_cache

from langchain_community.embeddings import HuggingFaceEmbeddings

MODEL_NAME = "sentence-transformers/all-MiniLM-L6-v2"


class EmbeddingModelUnavailableError(RuntimeError):
    """Raised when the local embedding model is not available offline."""


@lru_cache
def get_embeddings() -> HuggingFaceEmbeddings:
    try:
        return HuggingFaceEmbeddings(model_name=MODEL_NAME)
    except (OSError, RuntimeError) as exc:
        raise EmbeddingModelUnavailableError(
            "Failed to load the embedding model sentence-transformers/all-MiniLM-L6-v2. "
            "Ensure the model is cached locally or that this machine has network access "
            "to download it on first use."
        ) from exc
