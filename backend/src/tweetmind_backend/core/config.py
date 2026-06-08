from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    app_name: str = "TweetMind API"
    environment: str = "development"
    api_prefix: str = "/v1"

    supabase_url: str | None = None
    supabase_jwt_audience: str | None = "authenticated"
    supabase_jwks_url: str | None = None
    supabase_issuer: str | None = None
    supabase_service_role_key: str | None = None

    redis_url: str = "redis://localhost:6379/0"
    encryption_key: str | None = None
    supabase_request_timeout_seconds: float = 10.0

    rate_limit_per_minute_user: int = 60
    rate_limit_per_minute_ip: int = 120
    daily_generation_limit: int = 200
    jwks_cache_ttl_seconds: int = 300
    cors_allowed_origins: str = (
        "https://x.com,https://twitter.com,"
        "http://localhost:3000,http://localhost:5173,"
        "http://127.0.0.1:3000,http://127.0.0.1:5173"
    )
    cors_allowed_origin_regex: str = r"^chrome-extension://[a-z]{32}$"

    dev_auth_bypass: bool = False

    model_config = SettingsConfigDict(
        env_prefix="TWEETMIND_",
        env_file=".env",
        case_sensitive=False,
        extra="ignore",
    )

    @property
    def resolved_supabase_jwks_url(self) -> str | None:
        if self.supabase_jwks_url:
            return self.supabase_jwks_url
        if self.supabase_url:
            return f"{self.supabase_url.rstrip('/')}/auth/v1/.well-known/jwks.json"
        return None

    @property
    def resolved_supabase_issuer(self) -> str | None:
        if self.supabase_issuer:
            return self.supabase_issuer
        if self.supabase_url:
            return f"{self.supabase_url.rstrip('/')}/auth/v1"
        return None

    @property
    def resolved_supabase_rest_url(self) -> str | None:
        if not self.supabase_url:
            return None
        return f"{self.supabase_url.rstrip('/')}/rest/v1"


settings = Settings()