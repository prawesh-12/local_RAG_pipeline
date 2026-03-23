from datetime import datetime, timedelta, timezone
from types import SimpleNamespace

import pytest
from fastapi import HTTPException
from jose import jwt

from backend import auth as auth_module


def test_password_hash_and_verify_round_trip() -> None:
    hashed_password = auth_module.hash_password("s3cret-password")

    assert hashed_password != "s3cret-password"
    assert auth_module.verify_password("s3cret-password", hashed_password) is True
    assert auth_module.verify_password("wrong-password", hashed_password) is False


def test_create_token_contains_user_id_and_email(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(auth_module, "get_settings", lambda: SimpleNamespace(jwt_secret="secret"))

    token = auth_module.create_token("user-123", "user@example.com")
    payload = auth_module.verify_token(token)

    assert payload["user_id"] == "user-123"
    assert payload["email"] == "user@example.com"


def test_verify_token_raises_for_invalid_token(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(auth_module, "get_settings", lambda: SimpleNamespace(jwt_secret="secret"))

    with pytest.raises(HTTPException, match="Invalid token"):
        auth_module.verify_token("not-a-valid-token")


def test_verify_token_raises_for_expired_token(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(auth_module, "get_settings", lambda: SimpleNamespace(jwt_secret="secret"))
    expired_token = jwt.encode(
        {
            "user_id": "user-123",
            "email": "user@example.com",
            "exp": datetime.now(timezone.utc) - timedelta(hours=1),
        },
        "secret",
        algorithm=auth_module.ALGORITHM,
    )

    with pytest.raises(HTTPException, match="Token has expired"):
        auth_module.verify_token(expired_token)
