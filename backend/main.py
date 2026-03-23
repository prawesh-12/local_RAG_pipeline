from contextlib import asynccontextmanager

from fastapi import FastAPI

from backend.database import create_tables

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


@app.get("/check_backend")
def check_backend() -> dict[str, str]:
    return {"status": "ok"}
