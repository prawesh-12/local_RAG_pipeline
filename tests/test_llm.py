from types import SimpleNamespace

from backend.pipeline import llm as llm_module


def test_get_llm_uses_settings_and_expected_defaults(monkeypatch) -> None:
    monkeypatch.setattr(
        llm_module,
        "get_settings",
        lambda: SimpleNamespace(
            ollama_model="qwen2.5-coder:7b",
            ollama_base_url="http://localhost:11434",
        ),
    )

    llm = llm_module.get_llm()

    assert llm.model == "qwen2.5-coder:7b"
    assert llm.base_url == "http://localhost:11434"
    assert llm.temperature == 0.3
    assert callable(getattr(llm, "stream"))
