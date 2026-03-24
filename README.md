# RAG Pipeline Project

Full-stack **RAG (Retrieval-Augmented Generation)** application.

## Project Type

- LLM document chat application (RAG pipeline)

## Sequence Diagram
<img src="./public/sequence_diagram.png" />

## Tech Stack Used

### Backend

- Python 3.13 for backend runtime
- uv for Python package management 
- FastAPI for building REST APIs
- LangChain for RAG orchestration and chaining
- SentenceTransformers for embedding generation
- ChromaDB for vector database and similarity search
- SQLite for application data storage
- Ollama for local LLM model serving

### Frontend

- Next.js 14
- React 18
- TypeScript
- Tailwind CSS

### Infrastructure

- Docker
- Docker Compose

## Run with Docker Only

### 1) Prerequisites

- Docker installed
- Docker Compose available

### 2) Start all services

From project root:

```bash
docker compose up --build
```

### 3) Access application

- Frontend: http://localhost:3000
- Backend API: http://localhost:8000
- Ollama service (internal): http://ollama:11434

### 4) Stop services

In another terminal:

```bash
docker compose down
```

## Services in Compose

- `frontend` (Next.js)
- `backend` (FastAPI + RAG pipeline)
- `ollama` (LLM server)

## Note:
- Lot's of works are still pending. Due to Hardware incompatibility, I had to stop this project.
- Currently the project runs properly.