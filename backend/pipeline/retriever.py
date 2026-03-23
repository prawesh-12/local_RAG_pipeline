from langchain_core.vectorstores import VectorStoreRetriever

from backend.pipeline.vectorstore import get_vectorstore


def get_retriever(session_id: str) -> VectorStoreRetriever:
    vectorstore = get_vectorstore(session_id)
    return vectorstore.as_retriever(
        search_type="similarity",
        search_kwargs={"k": 5},
    )
