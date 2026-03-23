from functools import lru_cache
from pathlib import Path

import chromadb
from chromadb.errors import NotFoundError
from langchain_chroma import Chroma
from langchain_core.documents import Document

from backend.config import get_settings
from backend.pipeline.embeddings import get_embeddings


def _collection_name(session_id: str) -> str:
    return f"findai-{session_id}"


@lru_cache
def get_chroma_client() -> chromadb.PersistentClient:
    chroma_path = Path(get_settings().chroma_db_dir).expanduser().resolve()
    chroma_path.mkdir(parents=True, exist_ok=True)
    return chromadb.PersistentClient(path=str(chroma_path))


def get_vectorstore(session_id: str) -> Chroma:
    return Chroma(
        client=get_chroma_client(),
        collection_name=_collection_name(session_id),
        embedding_function=get_embeddings(),
    )


def ingest_chunks(chunks: list[Document], session_id: str) -> None:
    if not chunks:
        return

    vectorstore = get_vectorstore(session_id)
    vectorstore.add_documents(chunks)


def delete_session_collection(session_id: str) -> None:
    client = get_chroma_client()

    try:
        client.delete_collection(_collection_name(session_id))
    except NotFoundError:
        return
