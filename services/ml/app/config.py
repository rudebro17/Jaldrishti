from functools import lru_cache
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    port: int = 8000
    service_version: str = "0.1.0"
    model_version: str = "physics-v1"

    firebase_database_url: str = ""
    firebase_project_id: str = ""
    google_application_credentials: str = ""
    firebase_service_account_json: str = ""

    allowed_origins: str = "http://localhost:5173"
    tick_secret: str = ""
    rate_limit_per_min: int = 60

    telegram_bot_token: str = ""
    telegram_chat_id: str = ""
    whatsapp_webhook_url: str = ""

    llm_base_url: str = "https://api.groq.com/openai/v1"
    llm_api_key: str = ""
    llm_model: str = "openai/gpt-oss-120b"
    llm_timeout_s: float = 10.0

    def cors_origins_list(self) -> list[str]:
        return [o.strip() for o in self.allowed_origins.split(",") if o.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
