from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    app_name: str = 'TweetMind Backend'
    stripe_webhook_secret: str = 'whsec_test'
    free_daily_limit: int = 20

    model_config = SettingsConfigDict(env_prefix='TWEETMIND_', env_file='.env', extra='ignore')


settings = Settings()
