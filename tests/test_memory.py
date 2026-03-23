from pathlib import Path
from types import SimpleNamespace

from backend.pipeline import memory as memory_module


def test_memory_uses_sqlite_backed_chat_history(monkeypatch, tmp_path: Path) -> None:
    database_path = tmp_path / "findai.db"
    monkeypatch.setattr(
        memory_module,
        "get_settings",
        lambda: SimpleNamespace(database_url=f"sqlite:///{database_path}"),
    )

    memory = memory_module.get_memory("session-123")
    memory.save_context({"input": "Hello"}, {"answer": "Hi there"})

    loaded = memory.load_memory_variables({})

    assert loaded["chat_history"] == "Human: Hello\nAI: Hi there"
    assert len(memory.chat_memory.messages) == 2


def test_memory_persists_history_between_instances(monkeypatch, tmp_path: Path) -> None:
    database_path = tmp_path / "findai.db"
    monkeypatch.setattr(
        memory_module,
        "get_settings",
        lambda: SimpleNamespace(database_url=f"sqlite:///{database_path}"),
    )

    first_memory = memory_module.get_memory("session-abc")
    first_memory.save_context({"input": "Question one"}, {"answer": "Answer one"})

    second_memory = memory_module.get_memory("session-abc")
    loaded = second_memory.load_memory_variables({})

    assert loaded["chat_history"] == "Human: Question one\nAI: Answer one"
