import hmac
from typing import Iterable, Optional
from fastapi import Header
from firebase_admin import auth as fb_auth
from .config import get_settings

VALID_ROLES = {"viewer", "operator", "admin", "device"}


class ApiError(Exception):
    def __init__(self, status_code: int, code: str, message: str, details: Optional[dict] = None):
        super().__init__(message)
        self.status_code = status_code
        self.code = code
        self.message = message
        self.details = details or {}


def verify_tick_secret(x_tick_secret: Optional[str] = Header(default=None, alias="X-Tick-Secret")) -> None:
    expected = get_settings().tick_secret
    if not expected:
        raise ApiError(503, "TICK_SECRET_UNCONFIGURED", "Tick secret is not configured on server.")
    if not x_tick_secret or not hmac.compare_digest(x_tick_secret, expected):
        raise ApiError(401, "UNAUTHORIZED", "Invalid or missing X-Tick-Secret header.")


def verify_id_token_claims(
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
    allowed_roles: Iterable[str] = ("viewer", "operator", "admin"),
) -> dict:
    if not authorization or not authorization.startswith("Bearer "):
        raise ApiError(401, "UNAUTHORIZED", "Missing or malformed Authorization Bearer token.")

    token = authorization.split(" ", 1)[1].strip()
    if not token:
        raise ApiError(401, "UNAUTHORIZED", "Empty Bearer token.")

    try:
        decoded = fb_auth.verify_id_token(token)
    except Exception as exc:
        raise ApiError(401, "INVALID_TOKEN", "Firebase ID token verification failed.", {"reason": str(exc)})

    role = decoded.get("role")
    if role not in VALID_ROLES or role not in set(allowed_roles):
        raise ApiError(403, "FORBIDDEN", "Insufficient role permissions.", {"role": role})

    return decoded
