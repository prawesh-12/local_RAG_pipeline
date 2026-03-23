import io
from pathlib import Path
from types import SimpleNamespace

from fastapi import UploadFile
from sqlalchemy import select
from sqlalchemy.orm import Session as OrmSession

from backend import main as main_module
from backend.database import DocumentRecord, Message, Session as SessionRecord, User, create_tables


def _configure_database(monkeypatch, tmp_path: Path) -> Path:
    db_path = tmp_path / "findai.db"
    uploads_dir = tmp_path / "uploads"
    chroma_dir = tmp_path / "chroma_db"
    uploads_dir.mkdir()
    chroma_dir.mkdir()

    settings = SimpleNamespace(
        database_url=f"sqlite:///{db_path}",
        uploads_dir=uploads_dir,
        chroma_db_dir=chroma_dir,
        jwt_secret="test-secret",
        ollama_base_url="http://localhost:11434",
        ollama_model="qwen2.5-coder:7b",
    )

    monkeypatch.setattr(main_module, "get_settings", lambda: settings)
    monkeypatch.setattr("backend.config.get_settings", lambda: settings)
    monkeypatch.setattr("backend.database.get_settings", lambda: settings)
    monkeypatch.setattr("backend.pipeline.loader.get_settings", lambda: settings)
    monkeypatch.setattr("backend.pipeline.vectorstore.get_settings", lambda: settings)

    from backend.database import get_engine, get_session_factory
    from backend.pipeline.vectorstore import get_chroma_client
    from backend.pipeline.embeddings import get_embeddings

    get_engine.cache_clear()
    get_session_factory.cache_clear()
    get_chroma_client.cache_clear()
    get_embeddings.cache_clear()

    create_tables()
    return db_path


def test_register_and_login(monkeypatch, tmp_path: Path) -> None:
    _configure_database(monkeypatch, tmp_path)
    db = next(main_module.get_db_session())

    register_response = main_module.register(
        main_module.AuthRequest(email="user@example.com", password="secret"),
        db=db,
    )
    login_response = main_module.login(
        main_module.AuthRequest(email="user@example.com", password="secret"),
        db=db,
    )

    assert "token" in register_response
    assert register_response["user"]["email"] == "user@example.com"
    assert "token" in login_response


def test_create_session_and_fetch_it(monkeypatch, tmp_path: Path) -> None:
    _configure_database(monkeypatch, tmp_path)
    db = next(main_module.get_db_session())
    user = User(email="owner@example.com", hashed_password="hashed")
    db.add(user)
    db.commit()
    db.refresh(user)

    current_user = {"user_id": user.id, "email": user.email}
    created = main_module.create_session(
        main_module.SessionCreateRequest(title="Demo Session", section_type="Policy"),
        current_user=current_user,
        db=db,
    )
    fetched = main_module.get_session(created["id"], current_user=current_user, db=db)

    assert created["title"] == "Demo Session"
    assert fetched["id"] == created["id"]
    assert fetched["documents"] == []


def test_upload_document_runs_pipeline_and_marks_ready(monkeypatch, tmp_path: Path) -> None:
    _configure_database(monkeypatch, tmp_path)
    db = next(main_module.get_db_session())
    user = User(email="owner@example.com", hashed_password="hashed")
    db.add(user)
    db.commit()
    db.refresh(user)

    session = SessionRecord(user_id=user.id, title="Demo Session", section_type="General")
    db.add(session)
    db.commit()
    db.refresh(session)

    monkeypatch.setattr(main_module, "load_documents", lambda *args, **kwargs: ["loaded"])
    monkeypatch.setattr(main_module, "chunk_documents", lambda docs: ["chunk-1", "chunk-2"])
    monkeypatch.setattr(main_module, "ingest_chunks", lambda chunks, session_id: None)

    upload = UploadFile(filename="sample.pdf", file=io.BytesIO(b"%PDF-1.4 fake"))
    response = main_module.upload_document(
        session.id,
        file=upload,
        current_user={"user_id": user.id, "email": user.email},
        db=db,
    )

    persisted_document = db.scalar(select(DocumentRecord).where(DocumentRecord.id == response["id"]))

    assert response["status"] == "ready"
    assert response["chunk_count"] == 2
    assert persisted_document is not None
    assert persisted_document.status == "ready"


def test_stream_chat_persists_messages_and_returns_sse(monkeypatch, tmp_path: Path) -> None:
    _configure_database(monkeypatch, tmp_path)
    db = next(main_module.get_db_session())
    user = User(email="owner@example.com", hashed_password="hashed")
    db.add(user)
    db.commit()
    db.refresh(user)

    session = SessionRecord(user_id=user.id, title="Demo Session", section_type="General")
    db.add(session)
    db.commit()
    db.refresh(session)

    document = DocumentRecord(
        session_id=session.id,
        file_name="sample.pdf",
        file_path="/tmp/sample.pdf",
        status="ready",
        chunk_count=2,
    )
    db.add(document)
    db.commit()

    class FakeDocument:
        def __init__(self, file_name: str) -> None:
            self.metadata = {"file_name": file_name}

    class FakeChain:
        def invoke(self, payload):
            assert payload == {"question": "What is this about?"}
            return {
                "answer": "This is the answer",
                "source_documents": [FakeDocument("sample.pdf")],
            }

    monkeypatch.setattr(main_module, "build_chain", lambda session_id: FakeChain())

    response = main_module.stream_chat(
        session.id,
        payload=main_module.ChatRequest(question="What is this about?"),
        current_user={"user_id": user.id, "email": user.email},
        db=db,
    )

    messages = db.scalars(select(Message).where(Message.session_id == session.id).order_by(Message.created_at.asc())).all()

    assert response.media_type == "text/event-stream"
    assert [message.role for message in messages] == ["human", "ai"]


def test_sse_payload_formats_json_and_done_events() -> None:
    token_event = main_module.sse_payload({"token": "hello "})
    done_event = main_module.sse_payload("[DONE]")

    assert token_event == 'data: {"token": "hello "}\n\n'
    assert done_event == "data: [DONE]\n\n"


def test_get_chat_history_returns_messages_for_session(monkeypatch, tmp_path: Path) -> None:
    _configure_database(monkeypatch, tmp_path)
    db = next(main_module.get_db_session())
    user = User(email="owner@example.com", hashed_password="hashed")
    db.add(user)
    db.commit()
    db.refresh(user)

    session = SessionRecord(user_id=user.id, title="Demo Session", section_type="General")
    db.add(session)
    db.commit()
    db.refresh(session)

    db.add(Message(session_id=session.id, role="human", content="Hello"))
    db.add(Message(session_id=session.id, role="ai", content="Hi"))
    db.commit()

    history = main_module.get_chat_history(
        session.id,
        current_user={"user_id": user.id, "email": user.email},
        db=db,
    )

    assert [message["role"] for message in history] == ["human", "ai"]
