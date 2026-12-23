"""PT 일정과 대시보드."""
from datetime import date, time, timedelta
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter
from pydantic import Field

from .core import Trainer
from .pt import Input, Short

router = APIRouter()

LOOK_BACK = timedelta(days=7)  # 기록하지 않은 수업과 보내지 않은 리포트를 찾는 기간


class AppointmentIn(Input):
    member_id: UUID
    day: date
    start_time: time
    duration_min: Annotated[int, Field(ge=10, le=300)]
    memo: Short | None = None


@router.get("/dashboard")
def dashboard(today: date, s: Trainer):
    """today는 화면이 보낸다. 서버 시간대가 달라도 트레이너의 날짜를 쓰기 위해서다."""
    since, month = today - LOOK_BACK, today.replace(day=1)
    appointments = s.rows(
        "appointments", "id,member_id,day,start_time,duration_min,memo", ("day", "start_time", "id"),
        lambda q: q.gte("day", since.isoformat()),
    )
    sessions = s.rows(
        "pt_sessions", "id,member_id,session_no,session_date,status,shared_at", ("session_date", "created_at", "id"),
        lambda q: q.gte("session_date", min(since, month).isoformat()),
    )
    # 같은 날 두 번 수업하는 회원도 맞도록, 기록 하나를 일정 하나에만 순서대로 짝짓는다.
    recorded: dict[tuple, list[dict]] = {}
    for x in sessions:
        recorded.setdefault((x["member_id"], x["session_date"]), []).append({"id": x["id"], "status": x["status"]})
    for a in appointments:
        found = recorded.get((a["member_id"], a["day"]))
        a["session"] = found.pop(0) if found else None
    this_month = [x["status"] for x in sessions if month.isoformat() <= x["session_date"] <= today.isoformat()]
    return {
        "appointments": appointments,
        "unshared": [
            {k: x[k] for k in ("id", "member_id", "session_no", "session_date")}
            for x in sessions if x["status"] == "done" and not x["shared_at"] and x["session_date"] >= since.isoformat()
        ],
        "month": {"done": this_month.count("done"), "no_show": this_month.count("no_show")},
    }


@router.put("/appointments/{id}")
def save_appointment(id: UUID, body: AppointmentIn, s: Trainer):
    s.put("appointments", id, body.model_dump(mode="json"))


@router.delete("/appointments/{id}")
def delete_appointment(id: UUID, s: Trainer):
    s.delete("appointments", "id", [str(id)])  # 이미 지웠으면 재시도로 보고 넘어간다
