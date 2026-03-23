from pathlib import Path

from langchain_community.document_loaders import PyPDFLoader
from langchain_core.documents import Document

from backend.config import get_settings


class DocumentLoadError(RuntimeError):
    """Raised when a local document cannot be loaded into LangChain documents."""


def _resolve_upload_path(file_path: str | Path) -> Path:
    resolved_path = Path(file_path).expanduser().resolve()
    uploads_dir = get_settings().uploads_dir.expanduser().resolve()

    try:
        resolved_path.relative_to(uploads_dir)
    except ValueError as exc:
        raise DocumentLoadError("Document path must be inside the configured uploads directory.") from exc

    return resolved_path


def load_documents(
    file_path: str | Path,
    *,
    session_id: str,
    document_id: str,
) -> list[Document]:
    resolved_path = _resolve_upload_path(file_path)

    if resolved_path.suffix.lower() != ".pdf":
        raise DocumentLoadError("Only PDF files are supported.")
    if not resolved_path.exists():
        raise DocumentLoadError(f"Document file does not exist: {resolved_path}")

    try:
        documents = PyPDFLoader(str(resolved_path)).load()
    except Exception as exc:
        raise DocumentLoadError(f"Failed to load PDF document: {resolved_path}") from exc

    if not documents:
        raise DocumentLoadError(f"PDF document produced no pages: {resolved_path}")

    enriched_documents: list[Document] = []
    for document in documents:
        metadata = dict(document.metadata)
        metadata.update(
            {
                "session_id": session_id,
                "document_id": document_id,
                "file_name": resolved_path.name,
                "file_path": str(resolved_path),
            }
        )
        enriched_documents.append(Document(page_content=document.page_content, metadata=metadata))

    return enriched_documents
