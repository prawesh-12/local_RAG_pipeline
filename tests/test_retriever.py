from backend.pipeline import retriever as retriever_module


def test_get_retriever_uses_similarity_search_with_k_five(monkeypatch) -> None:
    captured: dict[str, object] = {}
    expected_retriever = object()

    class FakeVectorStore:
        def as_retriever(self, **kwargs):
            captured["kwargs"] = kwargs
            return expected_retriever

    monkeypatch.setattr(retriever_module, "get_vectorstore", lambda session_id: FakeVectorStore())

    retriever = retriever_module.get_retriever("session-123")

    assert retriever is expected_retriever
    assert captured["kwargs"] == {
        "search_type": "similarity",
        "search_kwargs": {"k": 5},
    }
