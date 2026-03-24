import json
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any
from uuid import uuid4

from fastapi import Depends, FastAPI, File, Form, HTTPException, UploadFile, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from backend.auth import create_token, get_current_user, hash_password, verify_password
from backend.config import get_settings
from backend.database import (
    DocumentRecord,
    ChunkRecord,
    Message,
    Session as SessionRecord,
    User,
    create_tables,
    get_session_factory,
    utc_now,
)
from backend.pipeline.chunker import chunk_documents
from backend.pipeline.loader import load_documents
from backend.pipeline.llm import get_ollama_client, resolve_ollama_model
from backend.pipeline.prompt import get_prompt_template
from backend.pipeline.retriever import get_retriever
from backend.pipeline.vectorstore import ingest_chunks


class AuthRequest(BaseModel):
    email: str
    password: str


class SessionCreateRequest(BaseModel):
    title: str
    section_type: str


class ChatRequest(BaseModel):
    question: str


def startup() -> None:
    create_tables()


@asynccontextmanager
async def lifespan(_: FastAPI):
    startup()
    yield


app = FastAPI(
    title="FindAI Backend",
    version="0.1.0",
    lifespan=lifespan,
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def get_db_session():
    session_factory = get_session_factory()
    db = session_factory()
    try:
        yield db
    finally:
        db.close()


def default_document_counts() -> dict[str, int]:
    return {
        "total": 0,
        "processing": 0,
        "ready": 0,
        "failed": 0,
    }


def serialize_session(
    session: SessionRecord,
    document_counts: dict[str, int] | None = None,
) -> dict:
    serialized = {
        "id": session.id,
        "user_id": session.user_id,
        "title": session.title,
        "section_type": session.section_type,
        "status": session.status,
        "created_at": session.created_at.isoformat(),
    }
    if document_counts is not None:
        serialized["document_counts"] = document_counts
        serialized["can_chat"] = document_counts["ready"] > 0
    return serialized


def serialize_document(document: DocumentRecord) -> dict:
    return {
        "id": document.id,
        "session_id": document.session_id,
        "file_name": document.file_name,
        "file_path": document.file_path,
        "status": document.status,
        "chunk_count": document.chunk_count,
        "uploaded_at": document.uploaded_at.isoformat(),
        "processed_at": document.processed_at.isoformat() if document.processed_at else None,
    }


def serialize_chunk(chunk: ChunkRecord) -> dict:
    return {
        "id": chunk.id,
        "session_id": chunk.session_id,
        "file_id": chunk.file_id,
        "chunk_index": chunk.chunk_index,
        "content": chunk.content,
        "token_count": chunk.token_count,
        "created_at": chunk.created_at.isoformat(),
    }


def serialize_message(message: Message) -> dict:
    return {
        "id": message.id,
        "session_id": message.session_id,
        "role": message.role,
        "content": message.content,
        "created_at": message.created_at.isoformat(),
    }


def get_owned_session_or_404(db: Session, session_id: str, user_id: str) -> SessionRecord:
    if not session_id or not session_id.strip():
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Session ID is required.")
    session = db.scalar(
        select(SessionRecord).where(
            SessionRecord.id == session_id,
            SessionRecord.user_id == user_id,
        )
    )
    if session is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Session not found.")
    return session


def persist_chat_messages(db: Session, session_id: str, question: str, answer: str) -> None:
    db.add(
        Message(
            session_id=session_id,
            role="human",
            content=question,
        )
    )
    db.add(
        Message(
            session_id=session_id,
            role="ai",
            content=answer,
        )
    )
    db.commit()


def extract_source_names(source_documents: list) -> list[str]:
    source_names: list[str] = []
    for document in source_documents:
        metadata = getattr(document, "metadata", {}) or {}
        source_name = metadata.get("file_name") or metadata.get("source")
        if source_name and source_name not in source_names:
            source_names.append(source_name)
    return source_names


def serialize_document_counts(documents: list[DocumentRecord]) -> dict[str, int]:
    counts = default_document_counts()
    counts["total"] = len(documents)

    for document in documents:
        if document.status in {"processing", "queued", "uploaded", "chunking", "chunked"}:
            counts["processing"] += 1
        elif document.status in {"ready", "indexed"}:
            counts["ready"] += 1
        elif document.status == "failed":
            counts["failed"] += 1

    return counts


def get_document_counts_by_session(
    db: Session,
    session_ids: list[str],
) -> dict[str, dict[str, int]]:
    counts_by_session: dict[str, dict[str, int]] = {
        session_id: default_document_counts() for session_id in session_ids
    }
    if not session_ids:
        return counts_by_session

    documents = db.scalars(
        select(DocumentRecord).where(DocumentRecord.session_id.in_(session_ids))
    ).all()

    for document in documents:
        counts = counts_by_session.setdefault(document.session_id, default_document_counts())
        counts["total"] += 1
        if document.status in {"processing", "queued", "uploaded", "chunking", "chunked"}:
            counts["processing"] += 1
        elif document.status in {"ready", "indexed"}:
            counts["ready"] += 1
        elif document.status == "failed":
            counts["failed"] += 1

    return counts_by_session


def format_chat_history(messages: list[Message]) -> str:
    if not messages:
        return ""

    lines: list[str] = []
    for message in messages:
        speaker = "User" if message.role == "human" else "Assistant"
        lines.append(f"{speaker}: {message.content}")
    return "\n".join(lines)


def format_context(source_documents: list[Any]) -> str:
    if not source_documents:
        return "No relevant document context was retrieved."

    sections: list[str] = []
    for document in source_documents:
        metadata = getattr(document, "metadata", {}) or {}
        file_name = metadata.get("file_name") or metadata.get("source") or "Unknown document"
        sections.append(f"Document: {file_name}\n{document.page_content}")
    return "\n\n".join(sections)


def extract_stream_token(chunk: Any) -> str:
    if isinstance(chunk, dict):
        return str(chunk.get("response", ""))
    return str(getattr(chunk, "response", ""))


def format_chat_error(exc: Exception) -> str:
    error_message = str(exc)
    lowered = error_message.lower()
    if "localhost:11434" in lowered or "connection refused" in lowered:
        return "AI model is not running — start Ollama and try again."
    if "not found" in lowered and "model" in lowered:
        return "Configured Ollama model is not available. Pull the model in Ollama or update OLLAMA_MODEL."
    return f"Failed to generate answer: {error_message}"


def sse_payload(data) -> str:
    if isinstance(data, str):
        return f"data: {data}\n\n"
    return f"data: {json.dumps(data)}\n\n"


def estimate_token_count(text: str) -> int:
    return max(1, len(text.split()))


def persist_file_chunks(
    db: Session,
    *,
    session_id: str,
    file_id: str,
    chunks: list[Any],
) -> None:
    db.execute(delete(ChunkRecord).where(ChunkRecord.file_id == file_id))

    for index, chunk in enumerate(chunks, start=1):
        content = getattr(chunk, "page_content", "") or ""
        db.add(
            ChunkRecord(
                session_id=session_id,
                file_id=file_id,
                chunk_index=index,
                content=content,
                token_count=estimate_token_count(content),
            )
        )

    db.commit()


@app.get("/check_backend")
def check_backend() -> dict[str, str]:
    return {"status": "ok"}


@app.post("/auth/register")
def register(
    payload: AuthRequest,
    db: Session = Depends(get_db_session),
) -> dict:
    existing_user = db.scalar(select(User).where(User.email == payload.email))
    if existing_user is not None:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Email already registered.")

    user = User(
        email=payload.email,
        hashed_password=hash_password(payload.password),
    )
    db.add(user)
    db.commit()
    db.refresh(user)

    return {
        "token": create_token(user.id, user.email),
        "user": {"id": user.id, "email": user.email},
    }


@app.post("/auth/login")
def login(
    payload: AuthRequest,
    db: Session = Depends(get_db_session),
) -> dict:
    user = db.scalar(select(User).where(User.email == payload.email))
    if user is None or not verify_password(payload.password, user.hashed_password):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid credentials.")

    return {
        "token": create_token(user.id, user.email),
        "user": {"id": user.id, "email": user.email},
    }


@app.post("/sessions")
def create_session(
    payload: SessionCreateRequest,
    current_user: dict = Depends(get_current_user),
    db: Session = Depends(get_db_session),
) -> dict:
    session = SessionRecord(
        user_id=current_user["user_id"],
        title=payload.title,
        section_type=payload.section_type,
    )
    db.add(session)
    db.commit()
    db.refresh(session)
    return serialize_session(session, default_document_counts())


@app.get("/sessions")
def list_sessions(
    current_user: dict = Depends(get_current_user),
    db: Session = Depends(get_db_session),
) -> list[dict]:
    sessions = db.scalars(
        select(SessionRecord)
        .where(SessionRecord.user_id == current_user["user_id"])
        .order_by(SessionRecord.created_at.desc())
    ).all()
    counts_by_session = get_document_counts_by_session(db, [session.id for session in sessions])
    return [
        serialize_session(session, counts_by_session.get(session.id, default_document_counts()))
        for session in sessions
    ]


@app.get("/sessions/{session_id}")
def get_session(
    session_id: str,
    current_user: dict = Depends(get_current_user),
    db: Session = Depends(get_db_session),
) -> dict:
    session = get_owned_session_or_404(db, session_id, current_user["user_id"])
    documents = db.scalars(
        select(DocumentRecord)
        .where(DocumentRecord.session_id == session.id)
        .order_by(DocumentRecord.uploaded_at.asc())
    ).all()
    return {
        **serialize_session(session, serialize_document_counts(documents)),
        "documents": [serialize_document(document) for document in documents],
    }


@app.post("/sessions/{session_id}/documents/upload")
def upload_document(
    session_id: str,
    file: UploadFile = File(...),
    session_id_field: str | None = Form(default=None, alias="session_id"),
    current_user: dict = Depends(get_current_user),
    db: Session = Depends(get_db_session),
) -> dict:
    if session_id_field and session_id_field != session_id:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Session ID mismatch.")

    session = get_owned_session_or_404(db, session_id, current_user["user_id"])

    original_name = Path(file.filename or "upload.pdf").name
    if Path(original_name).suffix.lower() != ".pdf":
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Only PDF files are supported.")

    uploads_dir = Path(get_settings().uploads_dir).expanduser().resolve() / session.id
    uploads_dir.mkdir(parents=True, exist_ok=True)
    stored_name = f"{uuid4()}-{original_name}"
    file_path = uploads_dir / stored_name

    document = DocumentRecord(
        session_id=session.id,
        file_name=original_name,
        file_path=str(file_path),
        status="uploaded",
    )
    db.add(document)
    db.commit()
    db.refresh(document)

    try:
        file_bytes = file.file.read()
        file_path.write_bytes(file_bytes)

        document.status = "chunking"
        db.commit()
        db.refresh(document)

        loaded_documents = load_documents(
            file_path,
            session_id=session.id,
            document_id=document.id,
        )
        chunks = chunk_documents(loaded_documents, chunk_size=700, chunk_overlap=120)
        persist_file_chunks(
            db,
            session_id=session.id,
            file_id=document.id,
            chunks=chunks,
        )

        document.status = "chunked"
        document.chunk_count = len(chunks)
        db.commit()
        db.refresh(document)

        ingest_chunks(chunks, session.id)

        document.status = "indexed"
        document.chunk_count = len(chunks)
        document.processed_at = utc_now()
        db.commit()
        db.refresh(document)
    except Exception as exc:
        document.status = "failed"
        document.processed_at = utc_now()
        db.commit()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to process uploaded document: {exc}",
        ) from exc
    finally:
        file.file.close()

    return serialize_document(document)


@app.get("/sessions/{session_id}/documents")
def list_documents(
    session_id: str,
    current_user: dict = Depends(get_current_user),
    db: Session = Depends(get_db_session),
) -> list[dict]:
    session = get_owned_session_or_404(db, session_id, current_user["user_id"])
    documents = db.scalars(
        select(DocumentRecord)
        .where(DocumentRecord.session_id == session.id)
        .order_by(DocumentRecord.uploaded_at.asc())
    ).all()
    return [serialize_document(document) for document in documents]


@app.get("/api/sessions/{session_id}/files")
def list_session_files(
    session_id: str,
    current_user: dict = Depends(get_current_user),
    db: Session = Depends(get_db_session),
) -> list[dict]:
    if not session_id or not session_id.strip():
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Session ID is required.")

    session = get_owned_session_or_404(db, session_id, current_user["user_id"])
    documents = db.scalars(
        select(DocumentRecord)
        .where(DocumentRecord.session_id == session.id)
        .order_by(DocumentRecord.uploaded_at.asc())
    ).all()
    return [serialize_document(document) for document in documents]


@app.get("/api/sessions/{session_id}/files/{file_id}/chunks")
def list_file_chunks(
    session_id: str,
    file_id: str,
    current_user: dict = Depends(get_current_user),
    db: Session = Depends(get_db_session),
) -> list[dict]:
    if not session_id or not session_id.strip():
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Session ID is required.")

    session = get_owned_session_or_404(db, session_id, current_user["user_id"])
    document = db.scalar(
        select(DocumentRecord).where(
            DocumentRecord.id == file_id,
            DocumentRecord.session_id == session.id,
        )
    )
    if document is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="File not found in this session.")

    chunks = db.scalars(
        select(ChunkRecord)
        .where(
            ChunkRecord.session_id == session.id,
            ChunkRecord.file_id == document.id,
        )
        .order_by(ChunkRecord.chunk_index.asc())
    ).all()
    return [serialize_chunk(chunk) for chunk in chunks]


@app.get("/api/sessions/{session_id}/chunks")
def list_session_chunks_grouped(
    session_id: str,
    current_user: dict = Depends(get_current_user),
    db: Session = Depends(get_db_session),
) -> list[dict]:
    if not session_id or not session_id.strip():
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Session ID is required.")

    session = get_owned_session_or_404(db, session_id, current_user["user_id"])
    documents = db.scalars(
        select(DocumentRecord)
        .where(DocumentRecord.session_id == session.id)
        .order_by(DocumentRecord.uploaded_at.asc())
    ).all()
    if not documents:
        return []

    chunks = db.scalars(
        select(ChunkRecord)
        .where(ChunkRecord.session_id == session.id)
        .order_by(ChunkRecord.file_id.asc(), ChunkRecord.chunk_index.asc())
    ).all()

    chunks_by_file: dict[str, list[dict]] = {}
    for chunk in chunks:
        preview = (chunk.content or "").strip().replace("\n", " ")
        chunks_by_file.setdefault(chunk.file_id, []).append(
            {
                "chunkIndex": chunk.chunk_index,
                "tokenCount": chunk.token_count,
                "preview": f"{preview[:60]}{'…' if len(preview) > 60 else ''}",
            }
        )

    grouped: list[dict] = []
    for document in documents:
        grouped.append(
            {
                "fileId": document.id,
                "fileName": document.file_name,
                "chunks": chunks_by_file.get(document.id, []),
            }
        )

    return grouped


@app.post("/sessions/{session_id}/chat/stream")
def stream_chat(
    session_id: str,
    payload: ChatRequest,
    current_user: dict = Depends(get_current_user),
    db: Session = Depends(get_db_session),
) -> StreamingResponse:
    session = get_owned_session_or_404(db, session_id, current_user["user_id"])

    ready_document = db.scalar(
        select(DocumentRecord).where(
            DocumentRecord.session_id == session.id,
            DocumentRecord.status.in_(["ready", "indexed"]),
        )
    )
    if ready_document is None:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="No ready documents found for this session.")

    previous_messages = db.scalars(
        select(Message)
        .where(Message.session_id == session.id)
        .order_by(Message.created_at.asc())
    ).all()

    try:
        source_documents = get_retriever(session.id).invoke(payload.question)
        prompt = get_prompt_template().format(
            context=format_context(source_documents),
            chat_history=format_chat_history(previous_messages),
            question=payload.question,
        )
        selected_model = resolve_ollama_model(get_settings().ollama_model)
        stream = get_ollama_client().generate(
            model=selected_model,
            prompt=prompt,
            stream=True,
            options={"temperature": 0.3},
        )
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=format_chat_error(exc),
        ) from exc

    source_names = extract_source_names(source_documents)

    async def event_stream():
        answer_parts: list[str] = []
        try:
            for chunk in stream:
                token = extract_stream_token(chunk)
                if not token:
                    continue
                answer_parts.append(token)
                yield sse_payload({"token": token})
        except Exception as exc:
            yield sse_payload({"error": format_chat_error(exc)})
            yield sse_payload("[DONE]")
            return

        answer = "".join(answer_parts).strip()
        persist_chat_messages(db, session.id, payload.question, answer)
        yield sse_payload({"sources": source_names})
        yield sse_payload("[DONE]")

    return StreamingResponse(event_stream(), media_type="text/event-stream")


@app.get("/sessions/{session_id}/chat/history")
def get_chat_history(
    session_id: str,
    current_user: dict = Depends(get_current_user),
    db: Session = Depends(get_db_session),
) -> list[dict]:
    session = get_owned_session_or_404(db, session_id, current_user["user_id"])
    messages = db.scalars(
        select(Message)
        .where(Message.session_id == session.id)
        .order_by(Message.created_at.asc())
    ).all()
    return [serialize_message(message) for message in messages]
