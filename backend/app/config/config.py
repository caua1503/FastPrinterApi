from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Config(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    REDIS_HOST: str
    REDIS_PORT: int
    REDIS_DB: int
    DATABASE_URL: str

    JWT_ALGORITHM: str
    SECRET_KEY: str
    ACCESS_TOKEN_EXPIRE_MINUTES: int
    REFRESH_TOKEN_EXPIRE_DAYS: int
    PRINTER_MAINTENANCE_BATCH_SIZE: int
    RELIABLE_REFILL_MIN_COUNT: int = 3
    REFILL_WARNING_BUSINESS_DAYS: int = 3
    QR_REQUEST_COOLDOWN_SECONDS: int = 900
    TIMEZONE: str = "America/Sao_Paulo"
    CORS_ORIGINS: str = "http://localhost:3000,http://localhost:3001,http://127.0.0.1:3000,http://127.0.0.1:3001"


@lru_cache
def get_config() -> Config:
    return Config()
