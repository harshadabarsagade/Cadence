from fastapi.testclient import TestClient

from app.core.config import settings


def test_guest_can_read_and_update_own_profile(
    client: TestClient, guest_session_headers: dict[str, str]
) -> None:
    response = client.get(
        f"{settings.API_V1_STR}/users/me", headers=guest_session_headers
    )
    assert response.status_code == 200
    assert response.json()["full_name"] is None

    response = client.patch(
        f"{settings.API_V1_STR}/users/me",
        headers=guest_session_headers,
        json={"full_name": "Guest user"},
    )
    assert response.status_code == 200
    assert response.json()["full_name"] == "Guest user"
