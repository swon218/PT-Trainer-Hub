import os
import socket
import threading
import time
from uuid import uuid4

import pytest
import uvicorn
from fastapi.testclient import TestClient

from .local_supabase import LocalSupabase


@pytest.fixture(scope="session")
def local(tmp_path_factory):
    data = tmp_path_factory.mktemp("supabase") / "pg"
    data.mkdir()
    supabase = LocalSupabase(str(data))
    with socket.socket() as probe:
        probe.bind(("127.0.0.1", 0))
        port = probe.getsockname()[1]
    server = uvicorn.Server(uvicorn.Config(supabase.app, host="127.0.0.1", port=port, log_level="warning"))
    threading.Thread(target=server.run, daemon=True).start()
    while not server.started:
        time.sleep(0.02)
    # 개발자의 .env나 환경변수가 있어도 실제 프로젝트에 닿지 않게 덮어쓴다.
    os.environ.update(SUPABASE_URL=f"http://127.0.0.1:{port}", SUPABASE_SERVICE_ROLE_KEY="local-secret", ALLOWED_ORIGINS="http://localhost:5173")
    yield supabase
    server.should_exit = True


class Api:
    """로그인한 트레이너 한 명."""

    def __init__(self, http, headers):
        self.http, self.headers = http, headers

    def __call__(self, method, path, json=None, status=200, **kwargs):
        r = self.http.request(method, path, json=json, headers=self.headers, **kwargs)
        assert r.status_code == status, f"{method} {path}: {r.status_code} {r.text}"
        return r.json()

    def member(self, name="회원", phone=None, total=None, prior=0, **extra):
        id = str(uuid4())
        self("PUT", f"/members/{id}", {"name": name, "phone": phone or f"010{uuid4().int % 10**8:08d}", **extra})
        if total:
            self.package(id, total, prior)
        return id

    def package(self, member_id, total, prior=0, id=None, status=200):
        id = id or str(uuid4())
        self("PUT", f"/packages/{id}", {"member_id": member_id, "total_sessions": total, "prior_sessions": prior}, status)
        return id

    def session(self, member_id, id=None, status=200, **extra):
        id = id or str(uuid4())
        body = {"member_id": member_id, "session_date": "2026-01-01", "exercises": [{"name": "스쿼트", "body_part": "하체", "weight_kg": 80, "sets": 5, "reps": 12}], **extra}
        return id, self("PUT", f"/sessions/{id}", body, status)


@pytest.fixture(scope="session")
def http(local):
    from app.main import app

    with TestClient(app) as client:
        yield client


@pytest.fixture
def new_trainer(local, http):
    def create(meta=None):
        email = f"{uuid4()}@example.com"
        token = local.token(local.add_user(email, "pw", meta), email)["access_token"]
        api = Api(http, {"Authorization": f"Bearer {token}"})
        api("GET", "/state")
        return api

    return create


@pytest.fixture
def api(new_trainer):
    return new_trainer()
