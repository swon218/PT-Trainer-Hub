import logging
import os

import httpx
from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from postgrest.exceptions import APIError
from pydantic import ValidationError
from storage3.exceptions import StorageApiError
from supabase_auth.errors import AuthError

from . import contacts, pt, schedule

MAX_BODY = 12 * 1024 * 1024
log = logging.getLogger("uvicorn.error")

app = FastAPI(title="PT API", docs_url=None, redoc_url=None, openapi_url=None)
app.include_router(contacts.router)
app.include_router(pt.router)
app.include_router(schedule.router)


@app.get("/health")
def health():
    return {"ok": True}


def reply(status: int, message: str) -> JSONResponse:
    return JSONResponse({"detail": message}, status)


@app.middleware("http")
async def limit_body(request: Request, call_next):
    # shortcut: Content-Length가 있는 요청만 막는다. 외부 사용자가 늘면 프록시에서 크기를 제한한다.
    if int(request.headers.get("content-length") or 0) > MAX_BODY:
        return reply(413, "파일이 너무 큽니다.")
    return await call_next(request)


# 마지막에 추가한 미들웨어가 가장 바깥이다. 413 응답에도 CORS 헤더가 붙어야 화면이 이유를 읽는다.
app.add_middleware(
    CORSMiddleware,
    allow_origins=[o.strip() for o in os.environ.get("ALLOWED_ORIGINS", "http://localhost:5173").split(",") if o.strip()],
    allow_methods=["GET", "POST", "PUT", "DELETE"],
    allow_headers=["Authorization", "Content-Type"],
    max_age=600,
)

UNIQUE_MESSAGES = {
    "members_phone_key": "이미 등록된 전화번호입니다.",
    "groups_name_key": "같은 이름의 그룹이 있습니다.",
    "pt_sessions_no_key": "이미 기록된 회차입니다. 회차 번호를 확인해 주세요.",
}


@app.exception_handler(APIError)
def database_error(_: Request, error: APIError):
    if error.code == "23505":
        name = next((n for n in UNIQUE_MESSAGES if n in (error.message or "")), "")
        return reply(409, UNIQUE_MESSAGES.get(name, "이미 저장된 항목입니다."))
    if error.code == "23503":  # 복합 외래키 위반: 없거나 다른 트레이너의 항목
        return reply(404, "선택한 항목을 찾을 수 없습니다.")
    if error.code in ("23514", "22003"):
        return reply(400, "입력한 값의 범위를 확인해 주세요.")
    log.error("database error %s: %s", error.code, error.message)
    return reply(502, "저장소에서 처리하지 못했습니다. 잠시 후 다시 시도해 주세요.")


@app.exception_handler(httpx.HTTPError)
@app.exception_handler(StorageApiError)
@app.exception_handler(AuthError)
def upstream_error(_: Request, error: Exception):
    log.error("upstream error %s: %s", type(error).__name__, error)
    return reply(502, "저장소에 연결하지 못했습니다. 입력 내용은 유지됩니다. 잠시 후 다시 시도해 주세요.")


@app.exception_handler(RequestValidationError)
@app.exception_handler(ValidationError)
def invalid_input(_: Request, error: RequestValidationError | ValidationError):
    first = error.errors()[0]
    if first["type"] == "value_error":
        return reply(400, str(first["ctx"]["error"]))
    return reply(400, f"입력 내용을 확인해 주세요. ({first['loc'][-1] if first['loc'] else '형식'})")
