from backend.pipeline import chain as chain_module


def test_build_chain_assembles_components(monkeypatch) -> None:
    captured: dict[str, object] = {}
    expected_chain = object()

    monkeypatch.setattr(chain_module, "get_llm", lambda: "llm")
    monkeypatch.setattr(chain_module, "get_retriever", lambda session_id: f"retriever:{session_id}")
    monkeypatch.setattr(chain_module, "get_memory", lambda session_id: f"memory:{session_id}")
    monkeypatch.setattr(chain_module, "get_prompt_template", lambda: "prompt")

    class FakeConversationalRetrievalChain:
        @staticmethod
        def from_llm(**kwargs):
            captured.update(kwargs)
            return expected_chain

    monkeypatch.setattr(chain_module, "ConversationalRetrievalChain", FakeConversationalRetrievalChain)

    chain = chain_module.build_chain("session-123")

    assert chain is expected_chain
    assert captured["llm"] == "llm"
    assert captured["retriever"] == "retriever:session-123"
    assert captured["memory"] == "memory:session-123"
    assert captured["combine_docs_chain_kwargs"] == {"prompt": "prompt"}
    assert captured["return_source_documents"] is True
