import uuid

from fastapi.testclient import TestClient
from sqlmodel import Session

from app.core.config import settings
from app.crud import create_user
from app.models import Project, UserCreate
from tests.utils.user import user_authentication_headers
from tests.utils.utils import random_email, random_lower_string


def _create_other_user_headers(client: TestClient, db: Session) -> dict[str, str]:
    email = random_email()
    password = random_lower_string()
    create_user(session=db, user_create=UserCreate(email=email, password=password))
    return user_authentication_headers(client=client, email=email, password=password)


def test_create_project(
    client: TestClient, normal_user_token_headers: dict[str, str]
) -> None:
    data = {
        "name": "Q3 Launch",
        "description": "Coordinate product launch tasks",
        "color": "#10B981",
    }
    r = client.post(
        f"{settings.API_V1_STR}/projects/",
        headers=normal_user_token_headers,
        json=data,
    )
    assert r.status_code == 201
    content = r.json()
    assert content["name"] == data["name"]
    assert content["description"] == data["description"]
    assert content["color"] == data["color"]
    assert content["archived"] is False
    assert "id" in content
    assert "owner_id" in content


def test_read_projects_filters_and_pagination(
    client: TestClient, normal_user_token_headers: dict[str, str]
) -> None:
    unique = random_lower_string()[:8]
    p1 = client.post(
        f"{settings.API_V1_STR}/projects/",
        headers=normal_user_token_headers,
        json={"name": f"Alpha {unique}", "description": "First"},
    ).json()
    p2 = client.post(
        f"{settings.API_V1_STR}/projects/",
        headers=normal_user_token_headers,
        json={"name": f"Beta {unique}", "description": "Second", "archived": True},
    ).json()

    r = client.get(
        f"{settings.API_V1_STR}/projects/",
        headers=normal_user_token_headers,
        params={"q": unique, "archived": False},
    )
    assert r.status_code == 200
    body = r.json()
    assert body["count"] == 1
    assert body["data"][0]["id"] == p1["id"]

    r_paged = client.get(
        f"{settings.API_V1_STR}/projects/",
        headers=normal_user_token_headers,
        params={"q": unique, "page": 1, "page_size": 1},
    )
    assert r_paged.status_code == 200
    assert r_paged.json()["count"] == 2
    assert len(r_paged.json()["data"]) == 1
    assert p2["id"] != p1["id"]


def test_read_project_not_found(
    client: TestClient, normal_user_token_headers: dict[str, str]
) -> None:
    r = client.get(
        f"{settings.API_V1_STR}/projects/{uuid.uuid4()}",
        headers=normal_user_token_headers,
    )
    assert r.status_code == 404
    assert r.json()["detail"] == "Project not found"


def test_project_user_isolation(
    client: TestClient, normal_user_token_headers: dict[str, str], db: Session
) -> None:
    other_headers = _create_other_user_headers(client, db)
    created = client.post(
        f"{settings.API_V1_STR}/projects/",
        headers=other_headers,
        json={"name": "Private Project"},
    ).json()
    project_id = created["id"]

    # Another user (and even a superuser? strict per-user isolation) gets 404
    r_get = client.get(
        f"{settings.API_V1_STR}/projects/{project_id}",
        headers=normal_user_token_headers,
    )
    assert r_get.status_code == 404

    r_patch = client.patch(
        f"{settings.API_V1_STR}/projects/{project_id}",
        headers=normal_user_token_headers,
        json={"name": "Hijacked"},
    )
    assert r_patch.status_code == 404

    r_delete = client.delete(
        f"{settings.API_V1_STR}/projects/{project_id}",
        headers=normal_user_token_headers,
    )
    assert r_delete.status_code == 404

    # Verify still exists for owner
    r_owner = client.get(
        f"{settings.API_V1_STR}/projects/{project_id}",
        headers=other_headers,
    )
    assert r_owner.status_code == 200
    assert db.get(Project, uuid.UUID(project_id)) is not None


def test_update_and_delete_project(
    client: TestClient, normal_user_token_headers: dict[str, str]
) -> None:
    created = client.post(
        f"{settings.API_V1_STR}/projects/",
        headers=normal_user_token_headers,
        json={"name": "Initial Name"},
    ).json()
    project_id = created["id"]

    r_patch = client.patch(
        f"{settings.API_V1_STR}/projects/{project_id}",
        headers=normal_user_token_headers,
        json={"name": "Updated Name", "archived": True},
    )
    assert r_patch.status_code == 200
    assert r_patch.json()["name"] == "Updated Name"
    assert r_patch.json()["archived"] is True

    r_del = client.delete(
        f"{settings.API_V1_STR}/projects/{project_id}",
        headers=normal_user_token_headers,
    )
    assert r_del.status_code == 200
    assert r_del.json()["message"] == "Project deleted successfully"

    r_after = client.get(
        f"{settings.API_V1_STR}/projects/{project_id}",
        headers=normal_user_token_headers,
    )
    assert r_after.status_code == 404
