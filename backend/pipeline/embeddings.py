from functools import lru_cache

from huggingface_hub.errors import LocalEntryNotFoundError
from langchain_community.embeddings import HuggingFaceEmbeddings

MODEL_NAME = "sentence-transformers/all-MiniLM-L6-v2"


class EmbeddingModelUnavailableError(RuntimeError):
    """Raised when the local embedding model is not available offline."""


@lru_cache
def get_embeddings() -> HuggingFaceEmbeddings:
    try:
        return HuggingFaceEmbeddings(
            model_name=MODEL_NAME,
            model_kwargs={"local_files_only": True},
        )
    except (OSError, LocalEntryNotFoundError, RuntimeError) as exc:
        raise EmbeddingModelUnavailableError(
            "The embedding model is not available in the local Hugging Face cache. "
            "Download sentence-transformers/all-MiniLM-L6-v2 once in a network-enabled environment "
            "before running the Step 6-8 integration tests offline."
        ) from exc
