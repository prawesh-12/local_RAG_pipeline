from langchain_core.prompts import PromptTemplate

SYSTEM_PROMPT = """You are a document question-answering assistant.
Answer only from the provided context.
Cite the document name when possible.
If the answer is not present in the context, respond exactly with: I could not find this in your documents
Keep answers concise.

Context:
{context}

Chat History:
{chat_history}

Question:
{question}

Answer:"""


def get_prompt_template() -> PromptTemplate:
    return PromptTemplate(
        template=SYSTEM_PROMPT,
        input_variables=["context", "chat_history", "question"],
    )
