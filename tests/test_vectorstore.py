from pathlib import Path
from types import SimpleNamespace

import pytest
from langchain_core.documents import Document

from backend.pipeline import embeddings as embeddings_module
from backend.pipeline import vectorstore as vectorstore_module


def _configure_temp_chroma(monkeypatch, tmp_path: Path) -> Path:
    chroma_dir = tmp_path / "chroma_db"
    monkeypatch.setattr(
        vectorstore_module,
        "get_settings",
        lambda: SimpleNamespace(chroma_db_dir=chroma_dir),
    )
    vectorstore_module.get_chroma_client.cache_clear()
    embeddings_module.get_embeddings.cache_clear()
    return chroma_dir


def _require_local_embedding_model() -> None:
    try:
        embeddings_module.get_embeddings()
    except embeddings_module.EmbeddingModelUnavailableError as exc:
        pytest.skip(str(exc))


def test_vectorstore_ingest_and_similarity_search(monkeypatch, tmp_path: Path) -> None:
    _configure_temp_chroma(monkeypatch, tmp_path)
    _require_local_embedding_model()

    session_id = "session-123"
    chunks = [
        Document(
            page_content="LangChain helps build retrieval augmented generation applications.",
            metadata={"session_id": session_id, "document_id": "doc-1"},
        ),
        Document(
            page_content="Chroma stores vectors locally for semantic search.",
            metadata={"session_id": session_id, "document_id": "doc-1"},
        ),
    ]

    vectorstore_module.ingest_chunks(chunks, session_id)
    results = vectorstore_module.get_vectorstore(session_id).similarity_search("What stores vectors?")

    assert results
    assert any("Chroma stores vectors locally" in result.page_content for result in results)


def test_vectorstore_separates_collections_by_session(monkeypatch, tmp_path: Path) -> None:
    _configure_temp_chroma(monkeypatch, tmp_path)
    _require_local_embedding_model()

    vectorstore_module.ingest_chunks(
        [Document(page_content="Apples are red fruits.", metadata={"session_id": "session-a"})],
        "session-a",
    )
    vectorstore_module.ingest_chunks(
        [Document(page_content="Saturn is a gas giant planet.", metadata={"session_id": "session-b"})],
        "session-b",
    )

    session_a_results = vectorstore_module.get_vectorstore("session-a").similarity_search("fruit")
    session_b_results = vectorstore_module.get_vectorstore("session-b").similarity_search("planet")

    assert session_a_results
    assert session_b_results
    assert "Apples are red fruits." in session_a_results[0].page_content
    assert "Saturn is a gas giant planet." in session_b_results[0].page_content


def test_delete_session_collection_is_idempotent(monkeypatch, tmp_path: Path) -> None:
    _configure_temp_chroma(monkeypatch, tmp_path)
    _require_local_embedding_model()

    session_id = "session-delete"
    vectorstore_module.ingest_chunks(
        [Document(page_content="Temporary content", metadata={"session_id": session_id})],
        session_id,
    )

    vectorstore_module.delete_session_collection(session_id)
    vectorstore_module.delete_session_collection(session_id)

    collections = vectorstore_module.get_chroma_client().list_collections()
    collection_names = {collection.name for collection in collections}

    assert f"findai-{session_id}" not in collection_names


def test_ingest_chunks_noops_for_empty_input(monkeypatch, tmp_path: Path) -> None:
    _configure_temp_chroma(monkeypatch, tmp_path)

    vectorstore_module.ingest_chunks([], "empty-session")

    collections = vectorstore_module.get_chroma_client().list_collections()
    collection_names = {collection.name for collection in collections}

    assert "findai-empty-session" not in collection_names
