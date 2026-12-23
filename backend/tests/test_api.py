import json
from uuid import uuid4

import psycopg
import pytest

from .local_supabase import MIGRATIONS

JPEG = b"\xff\xd8\xff" + b"0" * 50
PNG = b"\x89PNG" + b"0" * 50


def photo(api, session_id, status=200, id=None, data=JPEG, **meta):
    id = id or str(uuid4())


    api("POST", f"/sessions/{session_id}/photos/{id}", status=status, files={"file": ("a.jpg", data, "image/jpeg")}, data={"meta": json.dumps({"position": 0, **meta})})
    return id


def member_state(api, id):
    return next(m for m in api("GET", "/state")["members"] if m["id"] == id)


# ---- 회차 ----

def test_session_number_counts_prior_sessions_and_no_show(api):
    m = api.member(total=30, prior=6)
    before = member_state(api, m)["pt"]
    assert before.pop("registered_on")  # 결제일이 없으면 등록한 날
    assert before == {"total": 30, "used": 6, "remaining": 24, "remaining_all": 24, "expires_on": None, "last_date": None}
    _, first = api.session(m)
    assert first["session_no"] == 7
    no_show = api("PUT", f"/sessions/{uuid4()}", {"member_id": m, "session_date": "2026-01-03", "status": "no_show"})
    assert no_show["session_no"] == 8
    pt = member_state(api, m)["pt"]
    assert (pt["used"], pt["remaining"], pt["last_date"]) == (8, 22, "2026-01-03")


def test_used_up_package_blocks_until_renewal(api):
    m = api.member(total=2, prior=1)
    done, result = api.session(m)
    assert result["session_no"] == 2
    _, error = api.session(m, status=409)
    assert "재등록" in error["detail"]
    api.session(m, id=done, trainer_memo="다 쓴 뒤에도 지난 기록은 고칠 수 있다")
    api.package(m, 10)
    assert api.session(m)[1]["session_no"] == 1
    pt = api("GET", f"/members/{m}/pt")
    assert pt["total_used"] == 3 and len(pt["sessions"]) == 2


def test_registered_on_is_first_payment(api):
    m = api.member()
    assert member_state(api, m)["pt"] is None
    for day in ("2026-02-01", "2026-01-05"):
        api("PUT", f"/packages/{uuid4()}", {"member_id": m, "total_sessions": 10, "paid_on": day})
    assert member_state(api, m)["pt"]["registered_on"] == "2026-01-05"


def test_member_pt_lists_results_of_every_session(api):
    m = api.member(total=3)
    first, _ = api.session(m, weight=70)
    second, _ = api.session(m, session_date="2026-01-02", exercises=[{"name": "런지", "body_part": "하체"}, {"name": "플랭크", "body_part": "코어"}])
    photo(api, first, exercise_name="스쿼트", angle="측면")
    got = {s["id"]: s for s in api("GET", f"/members/{m}/pt")["sessions"]}
    assert [e["name"] for e in got[first]["exercises"]] == ["스쿼트"] and got[first]["weight"] == 70
    assert [e["name"] for e in got[second]["exercises"]] == ["런지", "플랭크"] and got[second]["photos"] == []
    [p] = got[first]["photos"]
    assert p["url"] and p["angle"] == "측면" and "path" not in p


def test_early_renewal_uses_old_package_first(api):
    m = api.member(total=2)
    api.package(m, 10)
    assert [api.session(m)[1]["session_no"] for _ in range(3)] == [1, 2, 1]


def test_no_package_and_number_edits(api):
    m = api.member()
    assert "묶음" in api.session(m, status=409)[1]["detail"]
    api.package(m, 5)
    s, _ = api.session(m)
    assert api.session(m, id=s, session_no=3)[1]["session_no"] == 3
    api.session(m, id=s, session_no=6, status=400)
    assert api.session(m)[1]["session_no"] == 2
    assert "이미 기록된 회차" in api.session(m, status=409)[1]["detail"]  # 1+2=3은 이미 있음
    assert api.session(m, session_no=1)[1]["session_no"] == 1


def test_retry_with_same_id_does_not_use_another_session(api):
    m = api.member(total=5)
    s, _ = api.session(m)
    api.session(m, id=s)
    assert member_state(api, m)["pt"]["used"] == 1
    assert len(api("GET", f"/sessions/{s}")["exercises"]) == 1


def test_package_cannot_shrink_below_use(api):
    m = api.member()
    p = api.package(m, 5, 2)
    api.session(m)
    api.package(m, 2, 2, id=p, status=400)
    api.package(m, 3, 2, id=p)
    api.package(m, 3, 4, id=p, status=400)


# ---- 일정 ----

def appointment(api, member_id, day, start="10:00", id=None, status=200, **extra):
    id = id or str(uuid4())
    api("PUT", f"/appointments/{id}", {"member_id": member_id, "day": day, "start_time": start, "duration_min": 50, **extra}, status)
    return id


def test_dashboard_matches_records_to_appointments(api):
    m = api.member(total=10)
    late, early = appointment(api, m, "2026-03-10", "18:00"), appointment(api, m, "2026-03-10", "09:00", memo="하체")
    missed = appointment(api, m, "2026-03-05")
    appointment(api, m, "2026-03-01")  # 7일보다 오래된 일정은 나오지 않는다
    future = appointment(api, m, "2026-05-01")
    done, _ = api.session(m, session_date="2026-03-10")
    _, _ = api.session(m, session_date="2026-02-28")  # 지난달
    no_show = str(uuid4())
    api("PUT", f"/sessions/{no_show}", {"member_id": m, "session_date": "2026-03-02", "status": "no_show"})
    got = api("GET", "/dashboard?today=2026-03-10")
    assert [(a["id"], a["session"] and a["session"]["id"]) for a in got["appointments"]] == [(missed, None), (early, done), (late, None), (future, None)]
    assert got["appointments"][1]["start_time"] == "09:00:00" and got["appointments"][1]["memo"] == "하체"
    assert got["month"] == {"done": 1, "no_show": 1}
    assert [x["id"] for x in got["unshared"]] == [done]
    api("POST", f"/sessions/{done}/shared")
    assert api("GET", "/dashboard?today=2026-03-10")["unshared"] == []


def test_appointment_edit_delete_and_limits(api):
    m = api.member()
    a = appointment(api, m, "2026-03-10")
    appointment(api, m, "2026-03-11", "11:30", id=a)
    found = api("GET", "/dashboard?today=2026-03-10")["appointments"]
    assert [(x["day"], x["start_time"]) for x in found] == [("2026-03-11", "11:30:00")]
    appointment(api, m, "2026-03-10", duration_min=5, status=400)
    appointment(api, m, "2026-03-10", start="25:00", status=400)
    api("DELETE", f"/appointments/{a}")
    api("DELETE", f"/appointments/{a}")
    appointment(api, m, "2026-03-12")
    api("POST", "/members/delete", {"ids": [m]})
    assert api("GET", "/dashboard?today=2026-03-10")["appointments"] == []


# ---- 기록 ----

def test_exercise_required_unless_no_show(api):
    m = api.member(total=5)
    assert api.session(m, exercises=[], status=400)[1]["detail"] == "운동을 한 가지 이상 입력해 주세요."


def test_form_helpers_and_last_measures(api):
    m = api.member(total=10)
    empty = api("GET", f"/members/{m}/form")
    assert empty["last_exercises"] == [] and empty["last_session"] == {}
    first, _ = api.session(m, session_date="2026-01-01", weight=75.5, body_fat=22, calories=420, trainer_memo="무릎 주의", pain="허리")
    api("PUT", f"/sessions/{uuid4()}", {"member_id": m, "session_date": "2026-01-02", "status": "no_show"})
    third, _ = api.session(m, session_date="2026-01-03", weight=74, exercises=[{"name": "플랭크", "body_part": "코어", "sets": 3}])
    form = api("GET", f"/members/{m}/form")
    assert [e["name"] for e in form["last_exercises"]] == ["플랭크"]
    assert form["last_measures"] == {"weight": 74, "body_fat": 22, "muscle": None}
    assert form["exercise_names"] == {"플랭크": "코어", "스쿼트": "하체"}
    # 지난 기록을 고칠 때는 그 수업보다 앞선 값만 쓴다.
    editing = api("GET", f"/members/{m}/form?session_id={third}")
    assert editing["last_exercises"][0]["name"] == "스쿼트" and editing["last_measures"]["weight"] == 75.5
    # 그날의 통증이나 회차 정보는 다음 수업으로 넘기지 않는다.
    assert editing["last_session"] == {"calories": 420, "duration_min": None, "avg_heart_rate": None, "intensity": None, "trainer_memo": "무릎 주의", "diet_memo": None}
    assert api("GET", f"/sessions/{first}")["last_measures"]["weight"] is None


def test_photos_consent_and_report(api, local):
    m = api.member(total=5)
    s, _ = api.session(m)
    p = photo(api, s, exercise_name="스쿼트", angle="측면", feedback="좋음")
    photo(api, s, 403, kind="체형", angle="정면")
    api("PUT", f"/photos/{p}", {"position": 0, "kind": "체형"}, 403)
    photo(api, s, 400, data=b"<svg>")
    state = member_state(api, m)
    api("PUT", f"/members/{m}", {"name": state["name"], "phone": state["phone"], "photo_consent_at": "2026-01-01T00:00:00Z"})
    photo(api, s, kind="체형", angle="정면", in_report=False)
    api("PUT", f"/sessions/{s}/report", files={"file": ("r.png", PNG, "image/png")})
    api("POST", f"/sessions/{s}/shared")
    got = api("GET", f"/sessions/{s}")
    assert len(got["photos"]) == 2 and all(x["url"] for x in got["photos"]) and "path" not in got["photos"][0]
    assert got["report_url"] and got["shared_at"]
    api.session(m, id=s)
    assert api("GET", f"/sessions/{s}")["report_url"] is None  # 고치면 이미지를 다시 만들게 한다
    api("DELETE", f"/photos/{p}")
    api("DELETE", f"/photos/{p}")
    files = lambda: [f for f in local.files_dir.rglob("*") if f.is_file() and m in str(f)]
    assert len(files()) == 2
    api("POST", "/members/delete", {"ids": [m]})
    assert files() == []


def inbody(api, member_id, day, status=200, id=None, data=JPEG):
    id = id or str(uuid4())
    api("POST", f"/members/{member_id}/inbody/{id}", status=status, files={"file": ("a.jpg", data, "image/jpeg")}, data={"measured_on": day})
    return id


def test_inbody_photos_without_any_session(api, local):
    m = api.member()
    listed = lambda: [(p["id"], p["measured_on"]) for p in api("GET", f"/members/{m}/pt")["inbody"]]
    old, new = inbody(api, m, "2026-01-01"), inbody(api, m, "2026-03-01")
    inbody(api, m, "2026-03-01", id=new)  # 재시도해도 한 장
    assert listed() == [(new, "2026-03-01"), (old, "2026-01-01")]
    [first, _] = api("GET", f"/members/{m}/pt")["inbody"]
    assert first["url"] and "path" not in first
    api("PUT", f"/inbody/{old}", {"measured_on": "2026-04-01"})
    assert listed()[0] == (old, "2026-04-01")
    inbody(api, m, "", 400)
    inbody(api, m, "2026-01-01", 400, data=b"<svg>")
    api("DELETE", f"/inbody/{new}")
    api("DELETE", f"/inbody/{new}")
    files = lambda: [f.stem for f in local.files_dir.rglob("*") if f.is_file() and m in str(f)]
    assert listed() == [(old, "2026-04-01")] and files() == [old]
    api("POST", "/members/delete", {"ids": [m]})
    assert files() == []


# ---- 소유자 분리 ----

def test_other_trainer_cannot_touch_anything(api, new_trainer):
    m = api.member("원래 이름", total=5, photo_consent_at="2026-01-01T00:00:00Z")
    package = api("GET", f"/members/{m}/pt")["packages"][0]["id"]
    s, _ = api.session(m)
    p = photo(api, s)
    g = str(uuid4())
    api("PUT", f"/groups/{g}", {"name": "그룹", "member_ids": [m]})
    msg = str(uuid4())
    api("PUT", f"/messages/{msg}", {"body": "안녕", "group_ids": [g], "batch_size": 20})
    batch = api("GET", "/state")["messages"][0]["batches"][0]["id"]

    other = new_trainer()
    mine = other.member(total=5)
    empty = other("GET", "/state")
    assert [x["id"] for x in empty["members"]] == [mine] and not empty["groups"] and not empty["messages"]
    own_session, _ = other.session(mine)

    a = appointment(api, m, "2026-03-10")
    appointment(other, m, "2026-03-10", status=404)
    appointment(other, mine, "2026-03-11", id=a, status=409)
    other("DELETE", f"/appointments/{a}")
    assert other("GET", "/dashboard?today=2026-03-10")["appointments"] == []
    assert api("GET", "/dashboard?today=2026-03-10")["appointments"][0]["day"] == "2026-03-10"

    scan = inbody(api, m, "2026-01-01")
    inbody(other, m, "2026-01-01", 404)
    inbody(other, mine, "2026-01-01", 409, id=scan)
    other("PUT", f"/inbody/{scan}", {"measured_on": "2026-02-02"}, 404)
    other("DELETE", f"/inbody/{scan}")
    assert other("GET", f"/members/{mine}/pt")["inbody"] == []
    assert api("GET", f"/members/{m}/pt")["inbody"][0]["measured_on"] == "2026-01-01"

    other("GET", f"/members/{m}/pt", status=404)
    other("GET", f"/members/{m}/form", status=404)
    other("GET", f"/members/{mine}/form?session_id={s}", status=404)
    other("GET", f"/sessions/{s}", status=404)
    other("PUT", f"/members/{m}", {"name": "침입", "phone": "01099990000"}, 409)
    other("POST", "/members/delete", {"ids": [m]}, 404)
    other.package(m, 9, status=404)
    other.package(mine, 9, id=package, status=409)
    other.session(m, status=404)
    other.session(mine, id=s, status=409)
    photo(other, s, 404)
    photo(other, own_session, 409, id=p)
    other("PUT", f"/photos/{p}", {"position": 0}, 404)
    other("DELETE", f"/photos/{p}")
    other("PUT", f"/sessions/{s}/report", status=404, files={"file": ("r.png", PNG, "image/png")})
    other("POST", f"/sessions/{s}/shared", status=404)
    other("PUT", f"/groups/{g}", {"name": "침입"}, 409)
    other("PUT", f"/groups/{uuid4()}", {"name": "내 그룹", "member_ids": [m]}, 404)
    other("DELETE", f"/groups/{g}", status=404)
    other("PUT", f"/messages/{uuid4()}", {"body": "x", "group_ids": [g], "batch_size": 20}, 404)
    other("POST", f"/batches/{batch}/open", status=404)
    other("PUT", f"/batches/{batch}/status", {"status": "sent"}, 404)

    after = api("GET", f"/sessions/{s}")
    assert after["photos"][0]["id"] == p and after["shared_at"] is None and after["report_path"] is None
    assert member_state(api, m)["name"] == "원래 이름"


def test_login_required(http):
    for headers in ({}, {"Authorization": "Bearer garbage"}):
        assert http.get("/state", headers=headers).status_code == 401
    assert http.get("/health").json() == {"ok": True}


def test_signup_name_becomes_trainer_name(new_trainer):
    name = lambda meta: new_trainer(meta)("GET", "/state")["trainer"]["name"]
    assert name({"name": " 김트레이너 "}) == "김트레이너"
    # 가입 정보는 화면을 거치지 않고도 보낼 수 있으므로, 이상한 값이 와도 로그인이 막히면 안 된다.
    assert name({"name": "가" * 500}) == "가" * 40
    for meta in ({}, {"name": "  "}, {"name": None}):
        assert name(meta) == "트레이너"


def test_public_key_reads_nothing_and_migration_is_repeatable(local):
    for table in ("members", "appointments", "pt_sessions", "session_photos", "inbody_photos", "package_progress"):
        with pytest.raises(psycopg.errors.InsufficientPrivilege):
            local.rest("GET", table, [], "", None, "anon")
    for file in sorted(MIGRATIONS.glob("*.sql")):
        local.db.execute(file.read_text(encoding="utf-8"))
    off = "select relname from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and not relrowsecurity"
    assert local.db.execute(off).fetchall() == []


# ---- 회원, 그룹, 문자 ----

def test_duplicate_phone_rejected_in_any_format(api, new_trainer):
    api.member("김회원", "010-1234-5678")
    r = api("PUT", f"/members/{uuid4()}", {"name": "다른 이름", "phone": "+82 10 1234 5678"}, 409)
    assert r["detail"] == "이미 등록된 전화번호입니다."
    new_trainer().member("다른 트레이너의 회원", "01012345678")
    for bad in ("123", "01012345678\n", "０1012345678"):
        if bad.strip() != "01012345678":
            api("PUT", f"/members/{uuid4()}", {"name": "오류", "phone": bad}, 400)


def test_import_skips_duplicates_and_joins_group(api):
    api.member("기존", "01000000001")
    g = str(uuid4())
    api("PUT", f"/groups/{g}", {"name": "A"})
    rows = [{"name": "새 이름", "phone": "010-0000-0001"}, {"name": "둘", "phone": "01000000002"}, {"name": "둘둘", "phone": "01000000002"}]
    result = api("POST", "/members/import", {"rows": rows, "group_id": g})
    assert result == {"added": 1, "duplicates": [{"name": "기존", "phone": "01000000001"}, {"name": "둘", "phone": "01000000002"}]}
    assert [m["name"] for m in api("GET", "/state")["members"] if g in m["group_ids"]] == ["둘"]


def test_message_batches_blocked_members_and_request_id(api):
    a, b = str(uuid4()), str(uuid4())
    for id, name in ((a, "A"), (b, "B")):
        api("PUT", f"/groups/{id}", {"name": name})
    api("PUT", f"/groups/{uuid4()}", {"name": "A"}, 409)
    for i in range(11):
        api.member(f"회원{i:02}", group_ids=[a, b])
    api.member("제외", blocked=True, group_ids=[a])
    request = str(uuid4())
    for _ in range(2):
        api("PUT", f"/messages/{request}", {"body": "안녕", "group_ids": [a, b], "batch_size": 10})
    messages = api("GET", "/state")["messages"]
    assert len(messages) == 1 and messages[0]["group_names"] == ["A", "B"]
    batches = messages[0]["batches"]
    assert [len(x["recipients"]) for x in batches] == [10, 1]
    first = batches[0]["id"]
    api("POST", f"/batches/{first}/open")
    api("PUT", f"/batches/{first}/status", {"status": "sent"})
    api("POST", f"/batches/{first}/open", status=409)
    api("PUT", "/draft", {"body": "초안", "group_ids": [a]})
    api("PUT", "/draft", {"body": "초안2", "group_ids": []})
    assert api("GET", "/state")["draft"] == {"body": "초안2", "group_ids": []}


def test_more_than_1000_rows_are_all_returned(api):
    rows = lambda start: [{"name": f"회원{i}", "phone": f"010{i:08d}"} for i in range(start, start + 300)]
    for start in range(0, 1200, 300):
        api("POST", "/members/import", {"rows": rows(start)})
    assert len(api("GET", "/state")["members"]) == 1200
