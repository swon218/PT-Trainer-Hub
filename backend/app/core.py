"""Supabase 연결, 로그인 확인, trainer_id가 강제되는 DB 접근."""
import os
from functools import lru_cache
from typing import Annotated, Any, Callable
from uuid import UUID

import httpx
from fastapi import Depends, Header, HTTPException
from supabase import Client, ClientOptions, create_client
from supabase_auth.errors import AuthApiError, AuthInvalidJwtError

BUCKET = "pt-files"
PAGE = 1000  # Supabase Data API가 한 번에 돌려주는 최대 행 수


@lru_cache
def supabase() -> Client:
    return create_client(
        os.environ["SUPABASE_URL"],
        os.environ["SUPABASE_SERVICE_ROLE_KEY"],
        ClientOptions(auto_refresh_token=False, persist_session=False, httpx_client=httpx.Client(timeout=30)),
    )


class Store:
    """service role은 RLS를 우회하므로, 모든 쿼리는 trainer_id 조건을 붙이는 이 클래스만 거친다."""

    def __init__(self, sb: Client, trainer_id: str, email: str, signup_name: str):
        self.sb, self.trainer_id, self.email, self.signup_name = sb, trainer_id, email, signup_name
        self.files = sb.storage.from_(BUCKET)

    def select(self, table: str, cols: str = "*"):
        return self.sb.table(table).select(cols).eq("trainer_id", self.trainer_id)

    def rows(self, table: str, cols: str = "*", order: tuple[str, ...] = ("id",), where: Callable = lambda q: q) -> list[dict]:
        """조건에 맞는 전체 행. order에 '-열'을 쓰면 내림차순. 페이지가 겹치지 않도록 마지막 열은 유일해야 한다."""
        found: list[dict] = []
        while True:
            query = where(self.select(table, cols))
            for col in order:
                query = query.order(col.lstrip("-"), desc=col.startswith("-"))
            page = query.range(len(found), len(found) + PAGE - 1).execute().data
            found += page
            if len(page) < PAGE:
                return found

    def one(self, table: str, id: UUID | str) -> dict | None:
        data = self.select(table).eq("id", str(id)).execute().data
        return data[0] if data else None

    def get(self, table: str, id: UUID | str) -> dict:
        return self.one(table, id) or not_found()

    def insert(self, table: str, rows: list[dict]) -> None:
        if rows:
            self.sb.table(table).insert([{**r, "trainer_id": self.trainer_id} for r in rows]).execute()

    def update(self, table: str, id: UUID | str, values: dict) -> bool:
        return bool(self.sb.table(table).update(values).eq("trainer_id", self.trainer_id).eq("id", str(id)).execute().data)

    def put(self, table: str, id: UUID | str, values: dict) -> None:
        """화면이 만든 id로 저장. 같은 요청을 다시 보내도 결과가 같다.
        upsert를 쓰지 않는 이유: 다른 트레이너의 id를 보내면 그 행을 덮어쓰게 된다."""
        if not self.update(table, id, values):
            self.insert(table, [{**values, "id": str(id)}])

    def delete(self, table: str, column: str, values: list[str], where: Callable = lambda q: q) -> None:
        for i in range(0, len(values), 100):  # id 목록이 URL에 들어가므로 나눠 보낸다
            query = self.sb.table(table).delete().eq("trainer_id", self.trainer_id)
            where(query.in_(column, values[i : i + 100])).execute()


def not_found() -> Any:
    raise HTTPException(404, "해당 항목을 찾을 수 없습니다.")


def current_store(authorization: Annotated[str, Header()] = "") -> Store:
    token = authorization.removeprefix("Bearer ").strip()
    if not token:
        raise HTTPException(401, "로그인이 필요합니다.")
    sb = supabase()
    try:
        user = sb.auth.get_user(token).user
    except (AuthApiError, AuthInvalidJwtError) as error:
        if getattr(error, "status", 401) >= 500:
            raise
        raise HTTPException(401, "다시 로그인해 주세요.") from None
    # user_metadata는 가입자가 마음대로 넣을 수 있는 값이다. 표시 이름으로만 쓴다.
    name = str((user.user_metadata or {}).get("name") or "").strip()[:40].strip()
    return Store(sb, user.id, user.email or "", name or "트레이너")


Trainer = Annotated[Store, Depends(current_store)]
