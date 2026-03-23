from functools import lru_cache
from pathlib import Path

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parent
ENV_FILE = BACKEND_DIR / ".env"


class Settings(BaseSettings):
    jwt_secret: str = Field(validation_alias="JWT_SECRET")
    database_url: str = Field(
        default=f"sqlite:///{(BACKEND_DIR / 'findai.db').resolve()}",
        validation_alias="DATABASE_URL",
    )
    uploads_dir: Path = Field(
        default=BACKEND_DIR / "uploads",
        validation_alias="UPLOADS_DIR",
    )
    chroma_db_dir: Path = Field(
        default=BACKEND_DIR / "chroma_db",
        validation_alias="CHROMA_DB_DIR",
    )
    ollama_base_url: str = Field(
        default="http://localhost:11434",
        validation_alias="OLLAMA_BASE_URL",
    )
    ollama_model: str = Field(
        default="qwen2.5-coder:7b",
        validation_alias="OLLAMA_MODEL",
    )

    model_config = SettingsConfigDict(
        env_file=ENV_FILE,
        env_file_encoding="utf-8",
        extra="ignore",
    )


@lru_cache
def get_settings() -> Settings:
    return Settings()
