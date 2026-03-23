from langchain_classic.memory import ConversationBufferMemory
from langchain_community.chat_message_histories import SQLChatMessageHistory

from backend.config import get_settings


def get_memory(session_id: str) -> ConversationBufferMemory:
    settings = get_settings()
    chat_history = SQLChatMessageHistory(
        session_id=session_id,
        connection=settings.database_url,
    )
    return ConversationBufferMemory(
        chat_memory=chat_history,
        memory_key="chat_history",
        output_key="answer",
    )
