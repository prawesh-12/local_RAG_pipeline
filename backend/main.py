import json
from contextlib import asynccontextmanager
from pathlib import Path
from uuid import uuid4

from fastapi import Depends, FastAPI, File, HTTPException, UploadFile, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from backend.auth import create_token, get_current_user, hash_password, verify_password
from backend.config import get_settings
from backend.database import (
    DocumentRecord,
    Message,
    Session as SessionRecord,
    User,
    create_tables,
    get_session_factory,
    utc_now,
)
from backend.pipeline.chain import build_chain
from backend.pipeline.chunker import chunk_documents
from backend.pipeline.loader import load_documents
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


def serialize_session(session: SessionRecord) -> dict:
    return {
        "id": session.id,
        "user_id": session.user_id,
        "title": session.title,
        "section_type": session.section_type,
        "status": session.status,
        "created_at": session.created_at.isoformat(),
    }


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


def serialize_message(message: Message) -> dict:
    return {
        "id": message.id,
        "session_id": message.session_id,
        "role": message.role,
        "content": message.content,
        "created_at": message.created_at.isoformat(),
    }


def get_owned_session_or_404(db: Session, session_id: str, user_id: str) -> SessionRecord:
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


def sse_payload(data) -> str:
    if isinstance(data, str):
        return f"data: {data}\n\n"
    return f"data: {json.dumps(data)}\n\n"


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
    return serialize_session(session)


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
    return [serialize_session(session) for session in sessions]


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
        **serialize_session(session),
        "documents": [serialize_document(document) for document in documents],
    }


@app.post("/sessions/{session_id}/documents/upload")
def upload_document(
    session_id: str,
    file: UploadFile = File(...),
    current_user: dict = Depends(get_current_user),
    db: Session = Depends(get_db_session),
) -> dict:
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
        status="processing",
    )
    db.add(document)
    db.commit()
    db.refresh(document)

    try:
        file_bytes = file.file.read()
        file_path.write_bytes(file_bytes)

        loaded_documents = load_documents(
            file_path,
            session_id=session.id,
            document_id=document.id,
        )
        chunks = chunk_documents(loaded_documents)
        ingest_chunks(chunks, session.id)

        document.status = "ready"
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
            DocumentRecord.status == "ready",
        )
    )
    if ready_document is None:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="No ready documents found for this session.")

    try:
        chain = build_chain(session.id)
        result = chain.invoke({"question": payload.question})
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to generate answer: {exc}",
        ) from exc

    answer = result.get("answer", "")
    source_documents = result.get("source_documents", [])
    source_names = extract_source_names(source_documents)

    persist_chat_messages(db, session.id, payload.question, answer)

    def event_stream():
        for token in answer.split():
            yield sse_payload({"token": f"{token} "})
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
