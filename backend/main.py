from fastapi import FastAPI

from core.config import settings
from routers.ai import router as ai_router
from routers.auth import router as auth_router
from routers.billing import router as billing_router
from services.supabase import InMemorySupabaseService


def create_app() -> FastAPI:
    app = FastAPI(title=settings.app_name)

    app.state.supabase = InMemorySupabaseService()

    @app.get('/health')
    def health() -> dict[str, str]:
        return {'status': 'ok'}

    app.include_router(auth_router)
    app.include_router(ai_router)
    app.include_router(billing_router)
    return app


app = create_app()
