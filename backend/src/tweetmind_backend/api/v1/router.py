from fastapi import APIRouter

from tweetmind_backend.api.v1.routes.generation import router as generation_router
from tweetmind_backend.api.v1.routes.history import router as history_router
from tweetmind_backend.api.v1.routes.keys import router as keys_router
from tweetmind_backend.api.v1.routes.me import router as me_router
from tweetmind_backend.api.v1.routes.personas import router as personas_router
from tweetmind_backend.api.v1.routes.profile import router as profile_router
from tweetmind_backend.api.v1.routes.usage import router as usage_router

router = APIRouter(prefix="/v1")
router.include_router(me_router, tags=["auth"])
router.include_router(keys_router, tags=["keys"])
router.include_router(profile_router, tags=["profile"])
router.include_router(personas_router, tags=["personas"])
router.include_router(generation_router, tags=["generation"])
router.include_router(history_router, tags=["history"])
router.include_router(usage_router, tags=["usage"])