from pathlib import Path

from backend.config import Settings


def test_settings_load_local_env_and_defaults(tmp_path: Path) -> None:
    env_file = tmp_path / ".env"
    env_file.write_text("JWT_SECRET=super-secret\n", encoding="utf-8")

    settings = Settings(_env_file=env_file)

    assert settings.jwt_secret == "super-secret"
    assert settings.database_url.endswith("/backend/findai.db")
    assert settings.uploads_dir.name == "uploads"
    assert settings.chroma_db_dir.name == "chroma_db"
    assert settings.ollama_base_url == "http://localhost:11434"
    assert settings.ollama_model == "qwen2.5-coder:7b"
