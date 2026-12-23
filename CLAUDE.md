# 이어짐 · PT 관리

헬스 트레이너가 휴대폰으로 쓰는 PWA. 여러 트레이너가 직접 가입해 각자의 회원을 관리한다. 구조, 배포 순서, 로컬 실행, 실기기 확인 목록은 `README.md`에 있다.

- `frontend/` React + TS + Vite (Vercel) / `backend/` FastAPI (VPS) / `supabase/migrations/` SQL
- `docs/hermes/` VPS의 헤르메스 에이전트에게 보낼 지시문 / `docs/prompts/` 큰 작업의 지시문

## 지킬 규칙

**DB와 권한**
- DB 조회·저장은 `backend/app/core.py`의 `Store` 메서드를 쓴다. 트레이너당 한 행뿐인 `trainers`와 `drafts`만 직접 쿼리하며, 이때도 로그인한 트레이너의 id로 한정한다. service role 키는 RLS를 우회하므로 `trainer_id` 조건이 빠지면 다른 트레이너의 데이터가 보인다.
- 프론트는 Supabase를 가입과 로그인(Auth)에만 쓴다. DB와 사진은 백엔드 API로만 접근한다.
- 새 테이블은 RLS를 켜고 정책은 만들지 않으며, `service_role`에만 권한을 준다.
- 이미 실행한 마이그레이션은 고치지 않는다. 다음 번호 파일을 새로 만들고, 두 번 실행해도 안전하게 쓴다.

**비밀 값과 개인정보**
- 키는 `.env`에만 둔다. Secret key(`SUPABASE_SERVICE_ROLE_KEY`)는 프론트나 Vercel에 넣지 않는다.
- 사용자에게 키를 대화창에 붙여 달라고 하지 않는다. 문서와 지시문에는 환경변수 이름만 쓴다.
- 사진 저장 동의가 없는 회원의 체형 사진은 저장하지 않는다.

**직접 하지 않는 일**
- Supabase와 VPS는 직접 바꾸지 않는다. SQL 파일과 `docs/hermes/` 지시문을 만들어 사용자에게 전체를 보여 준다. 사용자가 실행했다고 하기 전에는 적용된 것으로 보지 않는다.
- 커밋과 푸시는 사용자가 요청할 때만 한다.

**화면**
- 기준 폭 375px, 누르는 영역 44px 이상, 입력 글자 16px 이상.
- 카카오톡 공유는 미리 만들어 둔 이미지로 버튼을 누른 즉시 호출한다. 누른 뒤에 이미지를 만들면 iOS에서 막힐 수 있다.
- 아이폰 단축어 이름 `ieojim`과 `.shortcut` 파일은 바꾸지 않는다.

**지시문 관리**
- 큰 작업의 지시문은 `docs/prompts/`에 다음 번호로 새로 만든다. 끝난 지시문은 당시 기록이므로 고치지 않는다. 지금의 규칙은 이 파일이 우선한다.

## 검사

```powershell
cd backend; .venv\Scripts\python -m pytest -q
```

```powershell
cd frontend; npm test; npm run build
```
