"""PT 묶음, 수업 기록, 사진, 리포트 이미지."""
from datetime import date, datetime, timezone
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, File, Form, HTTPException, UploadFile
from pydantic import BaseModel, ConfigDict, Field, model_validator

from .core import Store, Trainer, not_found

router = APIRouter()

MEASURES = ("weight", "body_fat", "muscle")
COPIED = ("calories", "duration_min", "avg_heart_rate", "intensity", "trainer_memo", "diet_memo")  # 지난 수업에서 불러올 칸
EXERCISE_COLS = "name,body_part,weight_kg,sets,reps,memo"
Memo = Annotated[str, Field(max_length=4000)]
Short = Annotated[str, Field(max_length=200)]
Count = Annotated[int, Field(ge=0, le=100000)]


class Input(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)


class PackageIn(Input):
    member_id: UUID
    total_sessions: int = Field(ge=1, le=1000)
    prior_sessions: int = Field(0, ge=0)
    paid_on: date | None = None
    price: int | None = Field(None, ge=0, le=2_000_000_000)
    expires_on: date | None = None
    memo: Memo | None = None

    @model_validator(mode="after")
    def prior_fits(self):
        if self.prior_sessions > self.total_sessions:
            raise ValueError("이미 진행한 회차는 총 회차보다 클 수 없습니다.")
        return self


class ExerciseIn(Input):
    name: str = Field(min_length=1, max_length=60)
    body_part: Literal["하체", "가슴", "등", "어깨", "팔", "코어", "유산소", "기타"]
    weight_kg: float | None = Field(None, ge=0, lt=10000)
    sets: Count | None = None
    reps: Count | None = None
    memo: Short | None = None


class SessionIn(Input):
    member_id: UUID
    session_no: int | None = None  # 비우면 서버가 계산한다
    session_date: date
    status: Literal["done", "no_show"] = "done"
    condition: int | None = Field(None, ge=1, le=5)
    pain: Short | None = None
    weight: float | None = Field(None, gt=0, lt=500)
    body_fat: float | None = Field(None, ge=0, le=100)
    muscle: float | None = Field(None, gt=0, lt=500)
    calories: Count | None = None
    duration_min: Count | None = None
    avg_heart_rate: Count | None = None
    intensity: Short | None = None
    trainer_memo: Memo | None = None
    diet_memo: Memo | None = None
    homework: Memo | None = None
    exercises: list[ExerciseIn] = Field(default=[], max_length=50)

    @model_validator(mode="after")
    def needs_exercise(self):
        if self.status == "done" and not self.exercises:
            raise ValueError("운동을 한 가지 이상 입력해 주세요.")
        return self


class PhotoIn(Input):
    position: int = Field(ge=0, le=1000)
    kind: Literal["운동 자세", "체형", "인바디 결과지", "식단"] = "운동 자세"
    exercise_name: str | None = Field(None, max_length=60)
    angle: Literal["정면", "측면", "후면"] | None = None
    feedback: Memo | None = None
    in_report: bool = True


class InbodyIn(Input):
    measured_on: date


# ---- 회차 ----

def packages(s: Store, member_id: str | None = None) -> list[dict]:
    where = (lambda q: q.eq("member_id", member_id)) if member_id else (lambda q: q)
    found = s.rows("package_progress", order=("created_at", "id"), where=where)
    for p in found:
        p["remaining"] = max(p["total_sessions"] - p["used"], 0)
    return found


def current_package(found: list[dict]) -> dict:
    """먼저 결제한 묶음부터 쓴다. 다 썼으면 마지막 묶음."""
    return next((p for p in found if p["remaining"]), found[-1])


def member_progress(s: Store) -> dict[str, dict]:
    by_member: dict[str, list[dict]] = {}
    for p in packages(s):
        by_member.setdefault(p["member_id"], []).append(p)
    result = {}
    for member_id, found in by_member.items():
        now = current_package(found)
        result[member_id] = {
            "total": now["total_sessions"],
            "used": now["used"],
            "remaining": now["remaining"],
            "remaining_all": sum(p["remaining"] for p in found),
            "expires_on": now["expires_on"],
            "last_date": max((p["last_date"] for p in found if p["last_date"]), default=None),
            "registered_on": min(p["paid_on"] or p["created_at"][:10] for p in found),
        }
    return result


@router.put("/packages/{id}")
def save_package(id: UUID, body: PackageIn, s: Trainer):
    old = s.one("package_progress", id)
    if old:
        if old["member_id"] != str(body.member_id):
            not_found()
        used = old["used"] - old["prior_sessions"] + body.prior_sessions
        if used > body.total_sessions:
            raise HTTPException(400, f"이미 {used}회를 사용했습니다. 총 회차를 {used}회 이상으로 입력해 주세요.")
    s.put("pt_packages", id, body.model_dump(mode="json"))


@router.get("/members/{id}/pt")
def member_pt(id: UUID, s: Trainer):
    s.get("members", id)
    mine = lambda q: q.eq("member_id", str(id))
    found = packages(s, str(id))
    # 운동과 사진을 먼저 읽는다. 읽는 사이에 새 수업이 저장돼도 모든 행의 수업이 아래 목록에 있다.
    exercises = s.rows("session_exercises", "session_id," + EXERCISE_COLS, ("position", "id"), mine)
    photos = s.rows("session_photos", "id,session_id,path,kind,exercise_name,angle", ("position", "id"), mine)
    inbody = s.rows("inbody_photos", "id,measured_on,path", ("-measured_on", "-created_at", "id"), mine)
    urls = signed_urls(s, [p["path"] for p in photos + inbody])
    sessions = s.rows(
        "pt_sessions",
        "id,package_id,session_no,session_date,status,weight,body_fat,muscle,shared_at,trainer_memo",
        ("-session_date", "-created_at", "id"),
        mine,
    )
    by_id = {x["id"]: x for x in sessions}
    for x in sessions:
        x["exercises"], x["photos"] = [], []
    for e in exercises:
        by_id[e.pop("session_id")]["exercises"].append(e)
    for p in photos:
        p["url"] = urls.get(p.pop("path"))
        by_id[p.pop("session_id")]["photos"].append(p)
    for p in inbody:
        p["url"] = urls.get(p.pop("path"))
    return {"packages": found, "sessions": sessions, "inbody": inbody, "total_used": sum(p["used"] for p in found)}


# ---- 수업 기록 ----

def earlier_sessions(s: Store, member_id: str, session: dict | None) -> list[dict]:
    """해당 수업보다 앞선 수업을 최근 순으로. session이 없으면(새 기록) 전부."""
    found = s.rows(
        "pt_sessions",
        "id,session_date,created_at,status," + ",".join(MEASURES),
        ("-session_date", "-created_at", "id"),
        lambda q: q.eq("member_id", member_id),
    )
    ids = [x["id"] for x in found]
    return found[ids.index(session["id"]) + 1 :] if session else found


def last_measures(earlier: list[dict]) -> dict:
    return {k: next((x[k] for x in earlier if x[k] is not None), None) for k in MEASURES}


@router.get("/members/{id}/form")
def session_form(id: UUID, s: Trainer, session_id: UUID | None = None):
    """입력 화면을 돕는 값: 직전 수업 운동, 지난 측정값, 종목 자동완성, 다음 회차."""
    s.get("members", id)
    session = s.get("pt_sessions", session_id) if session_id else None
    if session and session["member_id"] != str(id):
        not_found()
    earlier = earlier_sessions(s, str(id), session)
    last = next((x["id"] for x in earlier if x["status"] == "done"), None)
    # shortcut: 종목 이름은 최근 운동 기록 1000건에서만 모은다. 빠지는 이름이 생기면 종목 뷰를 만든다.
    recent = s.select("session_exercises", "name,body_part").order("created_at", desc=True).limit(1000).execute().data
    names: dict[str, str] = {}
    for r in recent:
        names.setdefault(r["name"], r["body_part"])
    found = packages(s, str(id))
    return {
        "last_exercises": s.rows("session_exercises", EXERCISE_COLS, ("position", "id"), lambda q: q.eq("session_id", last)) if last else [],
        "last_session": {k: v for k, v in s.get("pt_sessions", last).items() if k in COPIED} if last else {},
        "last_measures": last_measures(earlier),
        "exercise_names": names,
        "package": next(p for p in found if p["id"] == session["package_id"]) if session else current_package(found) if found else None,
    }


@router.put("/sessions/{id}")
def save_session(id: UUID, body: SessionIn, s: Trainer):
    member_id = str(body.member_id)
    s.get("members", member_id)
    old = s.one("pt_sessions", id)
    if old and old["member_id"] != member_id:
        not_found()
    found = packages(s, member_id)
    if old:
        package = next(p for p in found if p["id"] == old["package_id"])
        number = body.session_no or old["session_no"]
    else:
        if not found:
            raise HTTPException(409, "등록된 PT 묶음이 없습니다. PT 결제 회차를 먼저 등록해 주세요.")
        package = current_package(found)
        if not package["remaining"]:
            raise HTTPException(409, f"{package['total_sessions']}회를 모두 사용했습니다. 재등록(새 묶음 추가) 후 기록해 주세요.")
        number = body.session_no or package["used"] + 1
    if not 1 <= number <= package["total_sessions"]:
        raise HTTPException(400, f"회차는 1~{package['total_sessions']} 사이로 입력해 주세요.")

    values = body.model_dump(mode="json", exclude={"exercises"})
    # 내용이 바뀌면 예전 리포트 이미지는 맞지 않으므로 다시 만들게 한다.
    s.put("pt_sessions", id, {**values, "session_no": number, "package_id": package["id"], "report_path": None})
    # 새 운동을 넣은 뒤에 예전 것을 지워, 중간에 끊겨도 기록이 비지 않게 한다.
    before = [r["id"] for r in s.rows("session_exercises", "id", where=lambda q: q.eq("session_id", str(id)))]
    s.insert("session_exercises", [
        {**e.model_dump(), "position": i, "session_id": str(id), "member_id": member_id} for i, e in enumerate(body.exercises)
    ])
    s.delete("session_exercises", "id", before)
    return {"session_no": number}


def signed_urls(s: Store, paths: list[str]) -> dict[str, str]:
    urls: dict[str, str] = {}
    for i in range(0, len(paths), 500):
        urls |= {x["path"]: x["signedURL"] for x in s.files.create_signed_urls(paths[i : i + 500], 3600)}
    return urls


@router.get("/sessions/{id}")
def get_session(id: UUID, s: Trainer):
    session = s.get("pt_sessions", id)
    mine = lambda q: q.eq("session_id", str(id))
    photos = s.rows("session_photos", order=("position", "id"), where=mine)
    paths = [p["path"] for p in photos] + ([session["report_path"]] if session["report_path"] else [])
    urls = signed_urls(s, paths)
    for p in photos:
        p["url"] = urls.get(p.pop("path"))
    return {
        **session,
        "exercises": s.rows("session_exercises", EXERCISE_COLS, ("position", "id"), mine),
        "photos": photos,
        "package": next(p for p in packages(s, session["member_id"]) if p["id"] == session["package_id"]),
        "last_measures": last_measures(earlier_sessions(s, session["member_id"], session)),
        "report_url": urls.get(session["report_path"]),
    }


@router.post("/sessions/{id}/shared")
def mark_shared(id: UUID, s: Trainer):
    if not s.update("pt_sessions", id, {"shared_at": datetime.now(timezone.utc).isoformat()}):
        not_found()


# ---- 사진과 리포트 이미지 ----

def folder(s: Store, session: dict) -> str:
    return f"{s.trainer_id}/{session['member_id']}/{session['id']}"


def read_image(file: UploadFile, magic: bytes) -> bytes:
    data = file.file.read()
    if not data.startswith(magic):
        raise HTTPException(400, "지원하지 않는 이미지 형식입니다.")
    return data


def upload_photo(s: Store, table: str, id: UUID, path: str, file: UploadFile, values: dict) -> None:
    s.files.upload(path, read_image(file, b"\xff\xd8\xff"), {"content-type": "image/jpeg", "upsert": "true"})
    try:
        s.put(table, id, {**values, "path": path})
    except Exception:
        s.files.remove([path])  # DB에 없는 사진이 저장소에 남지 않게 한다
        raise


def remove_photo(s: Store, table: str, id: UUID) -> None:
    photo = s.one(table, id)
    if photo:  # 이미 지웠으면 재시도로 보고 넘어간다
        s.files.remove([photo["path"]])
        s.delete(table, "id", [str(id)])


def check_consent(s: Store, member_id: str, kind: str) -> None:
    if kind == "체형" and not s.get("members", member_id)["photo_consent_at"]:
        raise HTTPException(403, "체형 사진은 회원의 사진 저장 동의를 받은 뒤 저장할 수 있습니다.")


@router.post("/sessions/{id}/photos/{photo_id}")
def add_photo(id: UUID, photo_id: UUID, s: Trainer, file: Annotated[UploadFile, File()], meta: Annotated[str, Form()]):
    photo = PhotoIn.model_validate_json(meta)
    session = s.get("pt_sessions", id)
    check_consent(s, session["member_id"], photo.kind)
    values = {**photo.model_dump(), "session_id": str(id), "member_id": session["member_id"]}
    upload_photo(s, "session_photos", photo_id, f"{folder(s, session)}/{photo_id}.jpg", file, values)


@router.put("/photos/{id}")
def edit_photo(id: UUID, body: PhotoIn, s: Trainer):
    check_consent(s, s.get("session_photos", id)["member_id"], body.kind)
    s.update("session_photos", id, body.model_dump())


@router.delete("/photos/{id}")
def delete_photo(id: UUID, s: Trainer):
    remove_photo(s, "session_photos", id)


@router.post("/members/{id}/inbody/{photo_id}")
def add_inbody(id: UUID, photo_id: UUID, s: Trainer, file: Annotated[UploadFile, File()], measured_on: Annotated[date, Form()]):
    s.get("members", id)
    values = {"member_id": str(id), "measured_on": measured_on.isoformat()}
    upload_photo(s, "inbody_photos", photo_id, f"{s.trainer_id}/{id}/inbody/{photo_id}.jpg", file, values)


@router.put("/inbody/{id}")
def edit_inbody(id: UUID, body: InbodyIn, s: Trainer):
    if not s.update("inbody_photos", id, body.model_dump(mode="json")):
        not_found()


@router.delete("/inbody/{id}")
def delete_inbody(id: UUID, s: Trainer):
    remove_photo(s, "inbody_photos", id)


@router.put("/sessions/{id}/report")
def save_report(id: UUID, s: Trainer, file: Annotated[UploadFile, File()]):
    session = s.get("pt_sessions", id)
    path = f"{folder(s, session)}/report.png"
    s.files.upload(path, read_image(file, b"\x89PNG"), {"content-type": "image/png", "upsert": "true"})
    s.update("pt_sessions", id, {"report_path": path})


def delete_member_files(s: Store, member_ids: list[str]) -> None:
    """파일을 먼저 지운다. 실패하면 회원도 남아 있어 다시 시도할 수 있다."""
    paths: list[str] = []
    for i in range(0, len(member_ids), 100):
        part = lambda q: q.in_("member_id", member_ids[i : i + 100])
        for table in ("session_photos", "inbody_photos"):
            paths += [r["path"] for r in s.rows(table, "id,path", where=part)]
        # report_path는 수업을 고치면 비워지지만 파일은 남아 있으므로 모든 수업의 report.png를 지운다.
        paths += [f"{folder(s, r)}/report.png" for r in s.rows("pt_sessions", "id,member_id", where=part)]
    for i in range(0, len(paths), 500):
        s.files.remove(paths[i : i + 500])
