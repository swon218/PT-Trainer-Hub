"""회원, 그룹, 문자."""
import re
from datetime import date, datetime, timezone
from typing import Annotated, Literal
from uuid import UUID, uuid4

from fastapi import APIRouter, HTTPException
from pydantic import AfterValidator, AwareDatetime, BaseModel, ConfigDict, Field

from .core import Store, Trainer, not_found
from .pt import delete_member_files, member_progress

router = APIRouter()


def now() -> str:
    return datetime.now(timezone.utc).isoformat()


def normalize_phone(value: str) -> str:
    clean = re.sub(r"[\s().-]", "", value)
    clean = re.sub(r"^(\+82|0082)", "0", clean)
    if not re.fullmatch(r"01[016789][0-9]{7,8}", clean):
        raise ValueError("올바른 국내 휴대폰 번호를 입력해 주세요.")
    return clean


Phone = Annotated[str, Field(max_length=40), AfterValidator(normalize_phone)]
MemberName = Annotated[str, Field(min_length=1, max_length=60)]
Note = Annotated[str, Field(max_length=2000)]


class Input(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)


class TrainerIn(Input):
    name: str = Field(min_length=1, max_length=40)


class MemberIn(Input):
    name: MemberName
    phone: Phone
    blocked: bool = False
    group_ids: set[UUID] = Field(default=set(), max_length=1000)
    gender: Literal["남", "여"] | None = None
    birth_year: int | None = Field(None, ge=1900, le=2100)
    height_cm: float | None = Field(None, gt=0, lt=300)
    goal: Literal["다이어트", "근력·근비대", "체형교정", "재활", "기타"] | None = None
    target_weight: float | None = Field(None, gt=0, lt=500)
    target_body_fat: float | None = Field(None, ge=0, le=100)
    injury_notes: Note | None = None
    experience: Note | None = None
    start_date: date | None = None
    photo_consent_at: AwareDatetime | None = None
    ai_consent_at: AwareDatetime | None = None


class ImportRow(Input):
    name: MemberName
    phone: Phone


class ImportIn(Input):
    rows: list[ImportRow] = Field(min_length=1, max_length=300)
    group_id: UUID | None = None


class MemberIds(Input):
    ids: set[UUID] = Field(min_length=1, max_length=300)


class GroupIn(Input):
    name: str = Field(min_length=1, max_length=40)
    color: Literal["green", "blue", "orange", "purple"] = "green"
    member_ids: set[UUID] = Field(default=set(), max_length=1000)


class DraftIn(BaseModel):
    body: str = Field(max_length=2000)
    group_ids: set[UUID] = Field(max_length=1000)


class MessageIn(Input):
    body: str = Field(min_length=1, max_length=2000)
    group_ids: set[UUID] = Field(min_length=1, max_length=50)
    batch_size: Literal[2, 10, 20, 30, 50, 100, 200]


class BatchStatus(Input):
    status: Literal["sent", "not_sent", "unknown"]


@router.get("/state")
def state(s: Trainer):
    found = s.sb.table("trainers").select("id,name").eq("id", s.trainer_id).execute().data
    if not found:  # 대시보드에서 만든 계정의 첫 로그인
        found = [{"id": s.trainer_id, "name": "트레이너"}]
        s.sb.table("trainers").upsert(found[0], on_conflict="id", ignore_duplicates=True).execute()
    members = s.rows("members", order=("name", "id"))
    groups = s.rows("groups", "id,name,color", ("created_at", "id"))
    links = s.rows("memberships", "group_id,member_id", ("group_id", "member_id"))
    messages = s.select("messages", "id,body,group_names,created_at").order("created_at", desc=True).limit(100).execute().data
    recent = [m["id"] for m in messages]
    batches = s.rows("batches", order=("position", "id"), where=lambda q: q.in_("message_id", recent)) if recent else []
    draft = s.select("drafts", "body,group_ids").execute().data
    progress = member_progress(s)
    for m in members:
        m["group_ids"] = [l["group_id"] for l in links if l["member_id"] == m["id"]]
        m["pt"] = progress.get(m["id"])
    for m in messages:
        m["batches"] = [b for b in batches if b["message_id"] == m["id"]]
    return {
        "trainer": {**found[0], "email": s.email},
        "members": members,
        "groups": groups,
        "messages": messages,
        "draft": draft[0] if draft else None,
    }


@router.put("/trainer")
def save_trainer(body: TrainerIn, s: Trainer):
    s.sb.table("trainers").update({"name": body.name}).eq("id", s.trainer_id).execute()


def sync_links(s: Store, key: str, id: UUID, other: str, wanted: set[UUID]) -> None:
    """추가를 먼저, 제거를 나중에 해서 중간에 끊겨도 기존 소속이 사라지지 않게 한다."""
    before = {r[other] for r in s.rows("memberships", other, (other,), lambda q: q.eq(key, str(id)))}
    after = {str(x) for x in wanted}
    s.insert("memberships", [{key: str(id), other: x} for x in after - before])
    s.delete("memberships", other, list(before - after), lambda q: q.eq(key, str(id)))


@router.put("/members/{id}")
def save_member(id: UUID, body: MemberIn, s: Trainer):
    s.put("members", id, body.model_dump(mode="json", exclude={"group_ids"}))
    sync_links(s, "member_id", id, "group_id", body.group_ids)


@router.post("/members/import")
def import_members(body: ImportIn, s: Trainer):
    if body.group_id:
        s.get("groups", body.group_id)
    seen = {m["phone"]: m["name"] for m in s.rows("members", "id,name,phone")}
    duplicates, added = [], []
    for row in body.rows:
        if row.phone in seen:
            duplicates.append({"name": seen[row.phone], "phone": row.phone})
        else:
            seen[row.phone] = row.name
            added.append({"id": str(uuid4()), "name": row.name, "phone": row.phone})
    s.insert("members", added)
    if body.group_id:
        s.insert("memberships", [{"group_id": str(body.group_id), "member_id": m["id"]} for m in added])
    return {"added": len(added), "duplicates": duplicates}


@router.post("/members/delete")
def delete_members(body: MemberIds, s: Trainer):
    ids = [str(i) for i in body.ids]
    owned = {m["id"] for m in s.rows("members", "id")}
    if not owned.issuperset(ids):
        not_found()
    delete_member_files(s, ids)
    s.delete("members", "id", ids)


@router.put("/groups/{id}")
def save_group(id: UUID, body: GroupIn, s: Trainer):
    s.put("groups", id, {"name": body.name, "color": body.color})
    sync_links(s, "group_id", id, "member_id", body.member_ids)


@router.delete("/groups/{id}")
def delete_group(id: UUID, s: Trainer):
    s.get("groups", id)
    s.delete("groups", "id", [str(id)])


@router.put("/draft")
def save_draft(body: DraftIn, s: Trainer):
    values = {"trainer_id": s.trainer_id, **body.model_dump(mode="json"), "updated_at": now()}
    s.sb.table("drafts").upsert(values, on_conflict="trainer_id").execute()


@router.put("/messages/{id}")
def prepare_message(id: UUID, body: MessageIn, s: Trainer):
    """id는 화면이 만든 requestId. 이미 준비된 요청이면 다시 만들지 않는다."""
    if s.select("batches", "id").eq("message_id", str(id)).limit(1).execute().data:
        return
    wanted = {str(g) for g in body.group_ids}
    groups = [g for g in s.rows("groups", "id,name", ("created_at", "id")) if g["id"] in wanted]
    if len(groups) != len(wanted):
        not_found()
    linked = {l["member_id"] for l in s.rows("memberships", "group_id,member_id", ("group_id", "member_id")) if l["group_id"] in wanted}
    # 번호는 회원마다 유일하므로 회원 기준으로 한 번씩만 담으면 중복 발송이 없다.
    people = s.rows("members", "id,name,phone", ("name", "id"), lambda q: q.eq("blocked", False))
    recipients = [{"name": m["name"], "phone": m["phone"]} for m in people if m["id"] in linked]
    if not recipients:
        raise HTTPException(400, "선택한 그룹에 문자를 보낼 회원이 없습니다.")
    if len(recipients) > 1000:
        raise HTTPException(400, "한 번에 1,000명 이하로 선택해 주세요.")
    s.put("messages", id, {"body": body.body, "group_names": [g["name"] for g in groups]})
    size = body.batch_size
    s.insert("batches", [
        {"message_id": str(id), "position": i // size, "recipients": recipients[i : i + size]}
        for i in range(0, len(recipients), size)
    ])


@router.post("/batches/{id}/open")
def open_batch(id: UUID, s: Trainer):
    if s.get("batches", id)["status"] == "sent":
        raise HTTPException(409, "이미 발송했다고 확인한 묶음입니다. 상태를 먼저 변경해 주세요.")
    s.update("batches", id, {"status": "unknown", "opened_at": now(), "confirmed_at": None})


@router.put("/batches/{id}/status")
def set_batch_status(id: UUID, body: BatchStatus, s: Trainer):
    confirmed = None if body.status == "unknown" else now()
    if not s.update("batches", id, {"status": body.status, "confirmed_at": confirmed}):
        not_found()
