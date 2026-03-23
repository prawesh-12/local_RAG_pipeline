from pathlib import Path
from types import SimpleNamespace

import pytest
from langchain_core.documents import Document

from backend.pipeline import loader as loader_module


def test_loader_rejects_non_pdf_files(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    uploads_dir = tmp_path / "uploads"
    uploads_dir.mkdir()
    text_file = uploads_dir / "notes.txt"
    text_file.write_text("hello", encoding="utf-8")

    monkeypatch.setattr(loader_module, "get_settings", lambda: SimpleNamespace(uploads_dir=uploads_dir))

    with pytest.raises(loader_module.DocumentLoadError, match="Only PDF files are supported"):
        loader_module.load_documents(text_file, session_id="session-1", document_id="doc-1")


def test_loader_rejects_missing_file(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    uploads_dir = tmp_path / "uploads"
    uploads_dir.mkdir()
    missing_file = uploads_dir / "missing.pdf"

    monkeypatch.setattr(loader_module, "get_settings", lambda: SimpleNamespace(uploads_dir=uploads_dir))

    with pytest.raises(loader_module.DocumentLoadError, match="does not exist"):
        loader_module.load_documents(missing_file, session_id="session-1", document_id="doc-1")


def test_loader_rejects_paths_outside_uploads_dir(
    monkeypatch: pytest.MonkeyPatch,
    tmp_path: Path,
) -> None:
    uploads_dir = tmp_path / "uploads"
    uploads_dir.mkdir()
    outside_file = tmp_path / "outside.pdf"
    outside_file.write_text("%PDF-1.4", encoding="utf-8")

    monkeypatch.setattr(loader_module, "get_settings", lambda: SimpleNamespace(uploads_dir=uploads_dir))

    with pytest.raises(loader_module.DocumentLoadError, match="inside the configured uploads directory"):
        loader_module.load_documents(outside_file, session_id="session-1", document_id="doc-1")


def test_loader_enriches_documents_with_local_metadata(
    monkeypatch: pytest.MonkeyPatch,
    tmp_path: Path,
) -> None:
    uploads_dir = tmp_path / "uploads"
    uploads_dir.mkdir()
    pdf_file = uploads_dir / "sample.pdf"
    pdf_file.write_text("%PDF-1.4", encoding="utf-8")

    class FakeLoader:
        def __init__(self, file_path: str) -> None:
            assert file_path == str(pdf_file.resolve())

        def load(self) -> list[Document]:
            return [Document(page_content="page 1", metadata={"source": "sample.pdf", "page": 0})]

    monkeypatch.setattr(loader_module, "get_settings", lambda: SimpleNamespace(uploads_dir=uploads_dir))
    monkeypatch.setattr(loader_module, "PyPDFLoader", FakeLoader)

    documents = loader_module.load_documents(
        pdf_file,
        session_id="session-123",
        document_id="document-456",
    )

    assert len(documents) == 1
    assert documents[0].metadata == {
        "source": "sample.pdf",
        "page": 0,
        "session_id": "session-123",
        "document_id": "document-456",
        "file_name": "sample.pdf",
        "file_path": str(pdf_file.resolve()),
    }
