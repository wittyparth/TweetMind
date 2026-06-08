from models.schemas import GenerateRequest


def generate_variants(payload: GenerateRequest) -> list[str]:
    seed = payload.text.strip()
    if payload.custom_prompt:
        seed = f'{seed} | {payload.custom_prompt.strip()}'

    return [
        f'Angle 1: {payload.mode.value} -> {seed[:80]}',
        f'Angle 2: {payload.mode.value} -> {seed[:80]}',
        f'Angle 3: {payload.mode.value} -> {seed[:80]}',
    ]
