from backend.pipeline.prompt import SYSTEM_PROMPT, get_prompt_template


def test_prompt_template_has_expected_variables() -> None:
    prompt = get_prompt_template()

    assert prompt.input_variables == ["chat_history", "context", "question"]


def test_prompt_includes_required_instructions() -> None:
    assert "Answer only from the provided context." in SYSTEM_PROMPT
    assert "Cite the document name when possible." in SYSTEM_PROMPT
    assert "I could not find this in your documents" in SYSTEM_PROMPT
    assert "Keep answers concise." in SYSTEM_PROMPT
