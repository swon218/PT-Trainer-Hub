"""Supabase 프로젝트 없이 테스트와 로컬 확인을 하기 위한 대역.

내장 Postgres에 supabase/migrations의 SQL을 그대로 적용하므로 제약, 외래키, 권한은 진짜다.
REST/Auth/Storage는 이 앱이 쓰는 요청만 흉내 낸다. 실제 데이터를 넣지 않는다.

로컬 화면 확인용 실행: python -m tests.local_supabase  (README 참고)
"""
import base64
import json
import re
import sys
import threading
import time
from pathlib import Path
from urllib.parse import urlencode
from uuid import uuid4

import pgserver
import psycopg
from fastapi import FastAPI, HTTPException, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, RedirectResponse
from psycopg import sql

MIGRATIONS = Path(__file__).parents[2] / "supabase" / "migrations"
# Supabase가 미리 만들어 두는 것 중 마이그레이션이 참조하는 부분
PLATFORM = """
do $$ begin
  if not exists (select from pg_roles where rolname = 'service_role') then
    create role anon; create role authenticated; create role service_role bypassrls;
  end if;
end $$;
grant usage on schema public to anon, authenticated, service_role;
create schema if not exists auth;
create table if not exists auth.users (id uuid primary key, email text unique, password text);
alter table auth.users add column if not exists meta jsonb not null default '{}', add column if not exists confirmed boolean not null default true;
create schema if not exists storage;
create table if not exists storage.buckets
  (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
"""
OPERATORS = {"eq": "=", "neq": "<>", "lte": "<=", "gte": ">=", "lt": "<", "gt": ">"}


class LocalSupabase:
    def __init__(self, data_dir: str):
        self.pg = pgserver.get_server(data_dir, cleanup_mode="stop")
        self.db = psycopg.connect(self.pg.get_uri(), autocommit=True)
        self.lock = threading.Lock()
        self.files_dir = Path(data_dir).parent / "files"
        self.db.execute(PLATFORM)
        for file in sorted(MIGRATIONS.glob("*.sql")):
            self.db.execute(file.read_text(encoding="utf-8"))
        self.mails: dict[str, tuple[str, str]] = {}  # 한 번만 쓸 수 있는 링크 토큰 -> (이메일, 종류)
        self.app = self.build()

    def add_user(self, email: str, password: str, meta: dict | None = None, confirmed: bool = True) -> str:
        self.db.execute("insert into auth.users (id, email, password, meta, confirmed) values (%s, %s, %s, %s, %s) on conflict (email) do nothing",
                        (str(uuid4()), email, password, json.dumps(meta or {}), confirmed))
        return str(self.db.execute("select id from auth.users where email = %s", (email,)).fetchone()[0])

    def token(self, user_id: str, email: str) -> dict:
        part = lambda v: base64.urlsafe_b64encode(json.dumps(v).encode()).decode().rstrip("=")
        exp = int(time.time()) + 3600
        jwt = f"{part({'alg': 'HS256', 'typ': 'JWT'})}.{part({'sub': user_id, 'email': email, 'exp': exp})}.{part('local')}"
        return {"access_token": jwt, "refresh_token": user_id, "token_type": "bearer", "expires_in": 3600, "expires_at": exp, "user": self.user(user_id, email)}

    def user(self, user_id: str, email: str) -> dict:
        row = self.db.execute("select meta from auth.users where id = %s", (user_id,)).fetchone()
        return {"id": user_id, "email": email, "aud": "authenticated", "role": "authenticated", "app_metadata": {}, "user_metadata": row[0] if row else {}, "created_at": "2026-01-01T00:00:00Z"}

    def mail(self, email: str, kind: str, redirect_to: str) -> None:
        """메일을 보내는 대신 링크를 실행 창에 출력한다."""
        token = uuid4().hex
        self.mails[token] = (email, kind)
        print(f"[메일 대역] {email} {kind}: http://localhost:54321/auth/v1/verify?" + urlencode({"token": token, "type": kind, "redirect_to": redirect_to}), flush=True)

    def query(self, statement, values=(), role="service_role"):
        with self.lock, self.db.transaction():
            self.db.execute(sql.SQL("set local role {}").format(sql.Identifier(role)))
            return self.db.execute(statement, values).fetchone()[0]

    def rest(self, method: str, table: str, params: list[tuple[str, str]], prefer: str, body, role: str):
        name = sql.Identifier(table)
        options = {k: v for k, v in params if k in ("select", "order", "limit", "offset", "on_conflict", "columns")}
        where, values = [sql.SQL("true")], []
        for key, raw in params:
            if key in options:
                continue
            op, _, value = raw.partition(".")
            if op == "in":
                items = [v.strip('"') for v in value.strip("()").split(",")]
                where.append(sql.SQL("{} in ({})").format(sql.Identifier(key), sql.SQL(",").join([sql.Placeholder()] * len(items))))
                values += items
            else:
                where.append(sql.SQL("{} " + OPERATORS[op] + " %s").format(sql.Identifier(key)))
                values.append(value)
        filters = sql.SQL(" and ").join(where)
        listing = lambda cols: sql.SQL(",").join(map(sql.Identifier, cols))

        if method == "GET":
            cols = options.get("select", "*")
            picked = sql.SQL("*") if cols == "*" else listing(cols.split(","))
            order = sql.SQL("")
            if "order" in options:
                parts = [o.split(".") for o in options["order"].split(",")]
                order = sql.SQL(" order by ") + sql.SQL(",").join(
                    sql.Identifier(c) + sql.SQL(" desc" if d[:1] == ["desc"] else " asc") for c, *d in parts
                )
            limit = min(int(options.get("limit", 1000)), 1000)  # 실제 Data API의 기본 상한과 같게
            inner = sql.SQL("select {} from {} where {}{} limit {} offset {}").format(
                picked, name, filters, order, limit, int(options.get("offset", 0)))
            return self.query(sql.SQL("select coalesce(json_agg(x), '[]') from ({}) x").format(inner), values, role)

        if method == "POST":
            rows = body if isinstance(body, list) else [body]
            cols = [c.strip('"') for c in options["columns"].split(",")] if "columns" in options else list(rows[0])
            action = sql.SQL("insert into {t} ({c}) select {c} from json_populate_recordset(null::{t}, %s)").format(t=name, c=listing(cols))
            values = [json.dumps(rows)]
            if "resolution=" in prefer:
                target = listing(options["on_conflict"].split(","))
                action += sql.SQL(" on conflict ({}) do ").format(target)
                action += sql.SQL("nothing") if "ignore-duplicates" in prefer else sql.SQL("update set ") + sql.SQL(",").join(
                    sql.SQL("{c} = excluded.{c}").format(c=sql.Identifier(c)) for c in cols)
        elif method == "PATCH":
            action = sql.SQL("update {t} set ({c}) = (select {c} from json_populate_record(null::{t}, %s)) where {w}").format(t=name, c=listing(body), w=filters)
            values = [json.dumps(body), *values]
            if len(body) == 1:
                action = sql.SQL("update {t} set {c} = (select {c} from json_populate_record(null::{t}, %s)) where {w}").format(t=name, c=listing(body), w=filters)
        else:
            action = sql.SQL("delete from {} where {}").format(name, filters)
        return self.query(sql.SQL("with x as ({} returning *) select coalesce(json_agg(x), '[]') from x").format(action), values, role)

    def build(self) -> FastAPI:
        app = FastAPI()
        app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])

        @app.post("/auth/v1/token")
        def login(body: dict, grant_type: str):
            if grant_type == "refresh_token":
                row = self.db.execute("select id, email from auth.users where id = %s", (body["refresh_token"],)).fetchone()
            else:
                row = self.db.execute("select id, email, confirmed from auth.users where email = %s and password = %s", (body["email"], body["password"])).fetchone()
            if not row:
                return JSONResponse({"code": 400, "error_code": "invalid_credentials", "msg": "Invalid login credentials"}, 400)
            if row[2:] == (False,):
                return JSONResponse({"code": 400, "error_code": "email_not_confirmed", "msg": "Email not confirmed"}, 400)
            return self.token(str(row[0]), row[1])

        # 가입 여부를 숨기려고, 이미 있는 주소에도 같은 모양으로 답하고 메일은 보내지 않는다(실제 동작과 같음).
        @app.post("/auth/v1/signup")
        def signup(body: dict, redirect_to: str = ""):
            found = self.db.execute("select confirmed from auth.users where email = %s", (body["email"],)).fetchone()
            if found and found[0]:
                return {**self.user(str(uuid4()), body["email"]), "identities": []}
            user_id = self.add_user(body["email"], body["password"], body.get("data"), confirmed=False)
            self.mail(body["email"], "signup", redirect_to)
            return self.user(user_id, body["email"])

        @app.post("/auth/v1/resend")
        def resend(body: dict, redirect_to: str = ""):
            if self.db.execute("select 1 from auth.users where email = %s and not confirmed", (body["email"],)).fetchone():
                self.mail(body["email"], "signup", redirect_to)
            return {}

        @app.post("/auth/v1/recover")
        def recover(body: dict, redirect_to: str = ""):
            if self.db.execute("select 1 from auth.users where email = %s", (body["email"],)).fetchone():
                self.mail(body["email"], "recovery", redirect_to)
            return {}

        @app.get("/auth/v1/verify")
        def verify(token: str, redirect_to: str):
            if token not in self.mails:
                return RedirectResponse(redirect_to + "#" + urlencode({"error": "access_denied", "error_code": "otp_expired", "error_description": "Email link is invalid or has expired"}), 303)
            email, kind = self.mails.pop(token)
            user_id = self.db.execute("update auth.users set confirmed = true where email = %s returning id", (email,)).fetchone()[0]
            session = {k: v for k, v in self.token(str(user_id), email).items() if k != "user"}
            return RedirectResponse(redirect_to + "#" + urlencode({**session, "type": kind}), 303)

        @app.post("/auth/v1/logout")
        def logout():
            return Response(status_code=204)

        @app.api_route("/auth/v1/user", methods=["GET", "PUT"])
        async def me(request: Request):
            try:
                payload = request.headers["authorization"].split(".")[1]
                claims = json.loads(base64.urlsafe_b64decode(payload + "=" * (-len(payload) % 4)))
            except (KeyError, IndexError, ValueError):
                return JSONResponse({"code": 403, "error_code": "bad_jwt", "msg": "invalid JWT"}, 403)
            if request.method == "PUT":
                self.db.execute("update auth.users set password = %s where id = %s", ((await request.json())["password"], claims["sub"]))
            return self.user(claims["sub"], claims["email"])

        @app.api_route("/rest/v1/{table}", methods=["GET", "POST", "PATCH", "DELETE"])
        async def rest(table: str, request: Request):
            role = "service_role" if request.headers.get("apikey") == "local-secret" else "anon"
            body = await request.body()
            try:
                return JSONResponse(self.rest(request.method, table, request.query_params.multi_items(), request.headers.get("prefer", ""), json.loads(body) if body else None, role))
            except psycopg.Error as error:
                return JSONResponse({"code": error.sqlstate, "message": str(error), "details": None, "hint": None}, 409 if error.sqlstate[:2] == "23" else 403)

        # 경로가 폴더 밖으로 나가지 않게, 앱이 쓰는 형태만 받는다.
        def file(path: str) -> Path:
            if not re.fullmatch(r"pt-files/[\w-]+/[\w-]+/[\w-]+/[\w-]+\.(jpg|png)", path):
                raise HTTPException(400)
            return self.files_dir / path

        @app.post("/storage/v1/object/sign/{bucket}")
        def sign(bucket: str, body: dict):
            return [{"path": p, "error": None, "signedURL": f"/object/sign/{bucket}/{p}?token=local"} for p in body["paths"]]

        @app.get("/storage/v1/object/sign/{path:path}")
        def read(path: str):
            if not file(path).exists():
                raise HTTPException(404)
            return Response(file(path).read_bytes(), media_type="image/png" if path.endswith("png") else "image/jpeg")

        @app.post("/storage/v1/object/{path:path}")
        async def upload(path: str, request: Request):
            form = await request.form()
            data = next(v for v in form.values() if hasattr(v, "read"))
            file(path).parent.mkdir(parents=True, exist_ok=True)
            file(path).write_bytes(await data.read())
            return {"Key": path, "Id": str(uuid4())}

        @app.delete("/storage/v1/object/{bucket}")
        async def remove(bucket: str, request: Request):
            for path in (await request.json())["prefixes"]:
                file(f"{bucket}/{path}").unlink(missing_ok=True)
            return []

        return app


if __name__ == "__main__":
    import os

    import uvicorn

    sys.stdout.reconfigure(encoding="utf-8")
    root = Path(__file__).parents[1] / ".dev-data"
    (root / "pg").mkdir(parents=True, exist_ok=True)
    local = LocalSupabase(str(root / "pg"))
    local.add_user("trainer@example.com", "local-only-pass")
    threading.Thread(target=lambda: uvicorn.run(local.app, host="127.0.0.1", port=54321, log_level="warning"), daemon=True).start()
    os.environ.update(SUPABASE_URL="http://127.0.0.1:54321", SUPABASE_SERVICE_ROLE_KEY="local-secret", ALLOWED_ORIGINS="http://localhost:5173")
    from app.main import app

    print("로컬 확인용 계정: trainer@example.com / local-only-pass", flush=True)
    uvicorn.run(app, host="127.0.0.1", port=8010)
