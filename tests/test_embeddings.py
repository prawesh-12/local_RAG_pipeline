import pytest

from backend.pipeline.embeddings import get_embeddings
from backend.pipeline import embeddings as embeddings_module


def test_get_embeddings_returns_singleton_instance() -> None:
    try:
        first_embeddings = get_embeddings()
        second_embeddings = get_embeddings()
    except embeddings_module.EmbeddingModelUnavailableError as exc:
        pytest.skip(str(exc))

    assert first_embeddings is second_embeddings


def test_embed_query_returns_384_dimension_vector() -> None:
    try:
        embeddings = get_embeddings()
    except embeddings_module.EmbeddingModelUnavailableError as exc:
        pytest.skip(str(exc))

    vector = embeddings.embed_query("hello world")

    assert isinstance(vector, list)
    assert len(vector) == 384
