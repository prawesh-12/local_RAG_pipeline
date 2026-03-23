from langchain_classic.chains import ConversationalRetrievalChain

from backend.pipeline.llm import get_llm
from backend.pipeline.memory import get_memory
from backend.pipeline.prompt import get_prompt_template
from backend.pipeline.retriever import get_retriever


def build_chain(session_id: str) -> ConversationalRetrievalChain:
    return ConversationalRetrievalChain.from_llm(
        llm=get_llm(),
        retriever=get_retriever(session_id),
        memory=get_memory(session_id),
        combine_docs_chain_kwargs={"prompt": get_prompt_template()},
        return_source_documents=True,
    )
