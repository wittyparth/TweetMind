from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from fastapi.testclient import TestClient

from main import create_app


FREE_HEADERS = {
    'Authorization': 'Bearer free-user-token',
}
PRO_HEADERS = {
    'Authorization': 'Bearer pro-user-token',
}


def _generate_payload() -> dict[str, str]:
    return {
        'mode': 'reply',
        'text': 'Ship fast and learn fast.',
        'custom_prompt': 'make it witty',
    }


def _byok_payload() -> dict[str, str]:
    return {
        'mode': 'reply',
        'text': 'Ship fast and learn fast.',
        'custom_prompt': 'make it witty',
        'key_mode': 'byok',
        'provider': 'openai',
        'model': 'gpt-4o-mini',
        'api_key': 'sk-test-123',
    }


def test_health_check() -> None:
    client = TestClient(create_app())
    response = client.get('/health')
    assert response.status_code == 200
    assert response.json() == {'status': 'ok'}


def test_verify_jwt_requires_auth_header() -> None:
    client = TestClient(create_app())
    response = client.get('/auth/verify')
    assert response.status_code == 401


def test_verify_jwt_success() -> None:
    client = TestClient(create_app())
    response = client.get('/auth/verify', headers=FREE_HEADERS)

    assert response.status_code == 200
    assert response.json()['user_id'] == 'user_free'
    assert response.json()['is_pro'] is False


def test_generate_requires_idempotency_key() -> None:
    client = TestClient(create_app())
    response = client.post('/ai/generate', headers=FREE_HEADERS, json=_generate_payload())
    assert response.status_code == 400


def test_byok_requires_provider_model_and_api_key() -> None:
    client = TestClient(create_app())
    payload = {
        'mode': 'reply',
        'text': 'Ship fast and learn fast.',
        'key_mode': 'byok',
    }
    response = client.post(
        '/ai/generate',
        headers={**FREE_HEADERS, 'X-Idempotency-Key': 'byok-missing-fields'},
        json=payload,
    )
    assert response.status_code == 422


def test_byok_accepts_valid_payload_and_does_not_echo_api_key() -> None:
    client = TestClient(create_app())
    response = client.post(
        '/ai/generate',
        headers={**FREE_HEADERS, 'X-Idempotency-Key': 'byok-valid'},
        json=_byok_payload(),
    )
    assert response.status_code == 200
    body = response.json()
    assert body['key_mode'] == 'byok'
    assert body['provider'] == 'openai'
    assert body['model'] == 'gpt-4o-mini'
    assert 'api_key' not in body


def test_byok_rejects_invalid_model_for_provider() -> None:
    client = TestClient(create_app())
    payload = _byok_payload()
    payload['model'] = 'claude-sonnet-4-20250514'

    response = client.post(
        '/ai/generate',
        headers={**FREE_HEADERS, 'X-Idempotency-Key': 'byok-bad-model'},
        json=payload,
    )
    assert response.status_code == 422


def test_free_plan_daily_limit_enforced() -> None:
    client = TestClient(create_app())

    for index in range(20):
        headers = {**FREE_HEADERS, 'X-Idempotency-Key': f'free-{index}'}
        response = client.post('/ai/generate', headers=headers, json=_generate_payload())
        assert response.status_code == 200

    over_limit = client.post(
        '/ai/generate',
        headers={**FREE_HEADERS, 'X-Idempotency-Key': 'free-over-limit'},
        json=_generate_payload(),
    )
    assert over_limit.status_code == 429


def test_idempotency_prevents_double_usage_consumption() -> None:
    client = TestClient(create_app())
    headers = {**FREE_HEADERS, 'X-Idempotency-Key': 'stable-key'}

    first = client.post('/ai/generate', headers=headers, json=_generate_payload())
    second = client.post('/ai/generate', headers=headers, json=_generate_payload())

    assert first.status_code == 200
    assert second.status_code == 200
    assert first.json()['request_id'] == second.json()['request_id']
    assert first.json()['remaining'] == second.json()['remaining']


def test_pro_plan_not_rate_limited() -> None:
    client = TestClient(create_app())

    for index in range(25):
        response = client.post(
            '/ai/generate',
            headers={**PRO_HEADERS, 'X-Idempotency-Key': f'pro-{index}'},
            json=_generate_payload(),
        )
        assert response.status_code == 200


def test_stripe_webhook_rejects_invalid_signature() -> None:
    client = TestClient(create_app())
    response = client.post(
        '/billing/stripe-webhook',
        headers={'stripe-signature': 'bad-signature'},
        json={'event_type': 'customer.subscription.updated', 'user_id': 'user_free', 'is_pro': True},
    )
    assert response.status_code == 400


def test_stripe_webhook_upgrades_user_plan() -> None:
    client = TestClient(create_app())

    for index in range(20):
        response = client.post(
            '/ai/generate',
            headers={**FREE_HEADERS, 'X-Idempotency-Key': f'pre-upgrade-{index}'},
            json=_generate_payload(),
        )
        assert response.status_code == 200

    blocked = client.post(
        '/ai/generate',
        headers={**FREE_HEADERS, 'X-Idempotency-Key': 'pre-upgrade-over-limit'},
        json=_generate_payload(),
    )
    assert blocked.status_code == 429

    upgraded = client.post(
        '/billing/stripe-webhook',
        headers={'stripe-signature': 'whsec_test'},
        json={'event_type': 'customer.subscription.updated', 'user_id': 'user_free', 'is_pro': True},
    )
    assert upgraded.status_code == 200

    post_upgrade = client.post(
        '/ai/generate',
        headers={**FREE_HEADERS, 'X-Idempotency-Key': 'post-upgrade-1'},
        json=_generate_payload(),
    )
    assert post_upgrade.status_code == 200
    assert post_upgrade.json()['remaining'] is None
