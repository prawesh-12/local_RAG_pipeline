from pathlib import Path
from types import SimpleNamespace

from sqlalchemy import inspect
from sqlalchemy.orm import Session as OrmSession

from backend import database


def _configure_database(monkeypatch, db_path: Path, uploads_dir: Path, chroma_dir: Path) -> None:
    monkeypatch.setattr(
        database,
        "get_settings",
        lambda: SimpleNamespace(
            database_url=f"sqlite:///{db_path}",
            uploads_dir=uploads_dir,
            chroma_db_dir=chroma_dir,
            jwt_secret="secret",
            ollama_base_url="http://localhost:11434",
            ollama_model="qwen2.5-coder:7b",
        ),
    )
    database.get_engine.cache_clear()
    database.get_session_factory.cache_clear()


def test_create_tables_creates_all_schema(monkeypatch, tmp_path: Path) -> None:
    db_path = tmp_path / "findai.db"
    uploads_dir = tmp_path / "uploads"
    chroma_dir = tmp_path / "chroma_db"
    uploads_dir.mkdir()
    chroma_dir.mkdir()

    _configure_database(monkeypatch, db_path, uploads_dir, chroma_dir)

    database.create_tables()

    inspector = inspect(database.get_engine())
    assert set(inspector.get_table_names()) == {"documents", "messages", "sessions", "users"}


def test_database_defaults_for_sessions_and_documents(monkeypatch, tmp_path: Path) -> None:
    db_path = tmp_path / "findai.db"
    uploads_dir = tmp_path / "uploads"
    chroma_dir = tmp_path / "chroma_db"
    uploads_dir.mkdir()
    chroma_dir.mkdir()

    _configure_database(monkeypatch, db_path, uploads_dir, chroma_dir)
    database.create_tables()

    with OrmSession(database.get_engine()) as session:
        user = database.User(email="test@example.com", hashed_password="hashed")
        session.add(user)
        session.flush()

        session_record = database.Session(
            user_id=user.id,
            title="Session Title",
            section_type="General",
        )
        session.add(session_record)
        session.flush()

        document = database.DocumentRecord(
            session_id=session_record.id,
            file_name="sample.pdf",
            file_path=str(uploads_dir / "sample.pdf"),
        )
        session.add(document)
        session.commit()

        assert session_record.status == "active"
        assert document.status == "queued"
        assert document.chunk_count is None
        assert document.processed_at is None
