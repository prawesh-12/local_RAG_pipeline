from langchain_core.documents import Document

from backend.pipeline.chunker import chunk_documents


def test_chunker_splits_document_into_multiple_chunks() -> None:
    text = ("Paragraph one. " * 30) + "\n\n" + ("Paragraph two. " * 30)
    document = Document(
        page_content=text,
        metadata={"session_id": "session-123", "document_id": "document-456"},
    )

    chunks = chunk_documents([document], chunk_size=120, chunk_overlap=20)

    assert len(chunks) > 1


def test_chunker_preserves_metadata_on_chunks() -> None:
    document = Document(
        page_content="This is a test document. " * 20,
        metadata={
            "session_id": "session-123",
            "document_id": "document-456",
            "file_name": "sample.pdf",
            "file_path": "/tmp/sample.pdf",
        },
    )

    chunks = chunk_documents([document], chunk_size=100, chunk_overlap=10)

    assert chunks
    assert chunks[0].metadata["session_id"] == "session-123"
    assert chunks[0].metadata["document_id"] == "document-456"
    assert chunks[0].metadata["file_name"] == "sample.pdf"
    assert chunks[0].metadata["file_path"] == "/tmp/sample.pdf"


def test_chunker_honors_custom_chunk_size_and_overlap() -> None:
    document = Document(page_content="A " * 400, metadata={"session_id": "session-123"})

    small_chunks = chunk_documents([document], chunk_size=50, chunk_overlap=0)
    large_chunks = chunk_documents([document], chunk_size=200, chunk_overlap=0)

    assert len(small_chunks) > len(large_chunks)
