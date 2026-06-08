import secrets

from fastapi import APIRouter, Header, HTTPException, Request, status

from core.config import settings
from models.schemas import BillingWebhookEvent

router = APIRouter(prefix='/billing', tags=['billing'])


@router.post('/stripe-webhook')
def stripe_webhook(
    event: BillingWebhookEvent,
    request: Request,
    stripe_signature: str | None = Header(default=None),
) -> dict[str, bool]:
    if not stripe_signature or not secrets.compare_digest(stripe_signature, settings.stripe_webhook_secret):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail='Invalid Stripe signature')

    request.app.state.supabase.set_user_plan(event.user_id, event.is_pro)
    return {'received': True}
