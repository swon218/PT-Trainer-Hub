# 이어짐 · PT 관리

헬스 트레이너가 휴대폰으로 쓰는 웹앱(PWA). 트레이너마다 가입해서 자기 회원만 관리한다. 회원에게 문자 보내기, PT 리포트 이미지를 카카오톡으로 보내기, PT 회차 관리, 오늘·내일 PT 일정과 챙길 회원을 보는 대시보드. **회원** 탭은 문자를 보낼 모든 연락처(이름과 번호)이고, **회원관리** 탭은 그중 PT 결제를 등록한 사람의 결제 내역, 동의, 인바디 사진, 1회차부터의 수업 결과를 본다. 창 폭이 1024px 이상이면 주간 일정표와 회원 표가 있는 PC용 대시보드가 나온다.

```
휴대폰 브라우저 ── Vercel (frontend/)
      │  로그인만 ──────────────► Supabase Auth
      └─ Tailscale Funnel ► VPS FastAPI (backend/) ► Supabase Postgres · Storage
```

- 화면은 Supabase를 가입과 로그인에만 쓴다. DB와 사진은 백엔드만 접근하고, 모든 테이블에 RLS가 켜져 있으며 정책이 없어 공개 키로는 아무것도 읽을 수 없다.
- 문자는 휴대폰 메시지 앱이나 아이폰 단축어로, 카톡은 기기의 공유 창으로 넘긴다. **앱은 실제 발송이나 수신을 알 수 없다.**

## 처음 배포하는 순서

앞 단계에서 나온 값이 뒤 단계에 필요하므로 순서대로 한다.

### 1. Supabase

1. 대시보드 → SQL Editor → `supabase/migrations/`의 파일을 번호순으로 하나씩 전체를 붙여 넣고 실행. 이후 새 번호 파일이 생기면 같은 방법으로 실행한다. 이미 실행한 파일은 고치지 않는다.
2. Authentication → Sign In / Providers → **Allow new users to sign up**과 **Confirm email**을 모두 켠다.
3. 메일 발송을 연결하기 전에 시험할 계정은 Authentication → Users → Add user → Create new user에서 **Auto Confirm User**를 켜고 만든다.
4. Project Settings → API Keys → **Publishable and secret API keys** 탭에서 `sb_publishable_…`와 `sb_secret_…`를 확인한다. 예전 `anon`/`service_role` 키는 Supabase가 2026년 말까지만 지원한다고 안내하므로 쓰지 않는다. 프로젝트 주소(`https://….supabase.co`)는 상단 Connect에서 볼 수 있다.

| 값 | 넣는 곳 | 이름 |
|---|---|---|
| 프로젝트 주소 | Vercel, VPS | `VITE_SUPABASE_URL`, `SUPABASE_URL` |
| `sb_publishable_…` | Vercel | `VITE_SUPABASE_ANON_KEY` |
| `sb_secret_…` | **VPS의 `.env`에만** | `SUPABASE_SERVICE_ROLE_KEY` |

### 2. GitHub

공개 저장소 https://github.com/swon218/PT-Trainer-Hub 의 `main` 브랜치를 쓴다. 누구나 볼 수 있으므로 키, 실제 회원 정보, 회원이 나온 화면 캡처를 올리지 않는다. 키를 실수로 올렸다면 파일을 지우는 것으로 끝내지 말고 바로 새 키로 교체한다.

### 3. VPS

1. `docs/hermes/01-install.md` 전체를 헤르메스 에이전트에게 보낸다.
2. 에이전트가 멈추고 부탁하는 일(`.env` 입력, Funnel 승인)을 한다.
3. 에이전트가 보고한 **Funnel 주소**(`https://….ts.net/pt-api`)를 적어 둔다. 다른 서비스와 443 포트를 함께 쓰므로 `/pt-api`까지가 주소다. 휴대폰에서 Wi-Fi를 끄고 `주소/health`를 열어 `{"ok":true}`가 보이는지 확인한다.

### 4. Vercel

1. Add New → Project → GitHub 저장소 선택 → **Root Directory를 `frontend`로** 지정(Framework는 Vite로 자동 인식).
2. Environment Variables: `VITE_API_URL`(Funnel 주소, `/pt-api`까지 넣고 끝에 `/` 없이), `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`. 빌드할 때 들어가는 값이라 나중에 바꾸면 다시 배포해야 한다.
3. Deploy 후 나온 주소(`https://….vercel.app`)를 적어 둔다.

### 5. 서로 연결

1. VPS에서 `sudo nano /opt/pt-app/backend/.env` → `ALLOWED_ORIGINS`에 Vercel 주소를 넣는다(끝에 `/` 없이, 여러 개면 쉼표).
2. `sudo systemctl restart pt-app` (또는 `docs/hermes/02-update.md`를 헤르메스에게 보낸다).
3. Supabase → Authentication → URL Configuration → **Site URL**을 Vercel 주소로 바꾸고(끝에 `/` 없이), PC에서도 시험하려면 **Redirect URLs**에 `http://localhost:5173`을 추가한다. 이 설정이 없으면 가입 확인과 비밀번호 재설정 메일의 링크가 다른 주소로 열린다.
4. 휴대폰에서 Vercel 주소를 열어 로그인하고, 아래 실기기 확인을 한다.

로그인은 되는데 "서버에 연결하지 못했습니다"가 나오면 `VITE_API_URL`과 `ALLOWED_ORIGINS`의 오타나 끝의 `/`부터 본다. Vercel의 미리보기 배포 주소는 매번 달라 허용 목록에 없으므로 동작하지 않는다.

### 다른 트레이너에게 가입을 열기 전에

1. **메일 발송 연결** — Supabase 기본 메일은 프로젝트 팀원 주소로만 간다. Authentication → Emails → SMTP Settings에 외부 메일 서비스를 연결해야 다른 사람이 가입 확인과 비밀번호 재설정 메일을 받는다. 연결 뒤 직접 가입해서 메일과 링크를 확인한다.
2. **개인정보** — 다른 트레이너 회원의 연락처, 건강 정보, 신체 사진을 맡게 된다. 처리방침과 가입 동의 화면은 아직 없으므로, 법적 요건을 확인해 먼저 만든다.
3. **저장 공간** — 무료 1GB를 모든 트레이너가 나눠 쓴다. 트레이너별 사용량 제한은 없다.

### 이후 갱신

`git push`하면 화면은 Vercel이 자동 배포한다. `backend/`나 `supabase/`가 바뀌었으면 새 SQL 실행 → `docs/hermes/02-update.md` 순서로 한다. 문제가 생기면 `docs/hermes/03-logs.md`.

## 로컬 실행

Node.js 22 이상, Python 3.10 이상.

```powershell
cd backend; python -m venv .venv; .venv\Scripts\pip install -r requirements-dev.txt
cd frontend; npm install
```

**Supabase 없이 써 보기** — 내장 Postgres에 마이그레이션을 그대로 적용한 확인용 서버다. 데이터는 `backend/.dev-data`에 쌓이고, 지우면 처음 상태가 된다. 실제 회원 정보를 넣지 않는다.

```powershell
cd backend; .venv\Scripts\python -m tests.local_supabase
```

```powershell
cd frontend; npm run dev:local
```

http://localhost:5173 → `trainer@example.com` / `local-only-pass`. 직접 가입하면 메일을 보내는 대신 백엔드 실행 창에 `[메일 대역]`으로 링크를 출력한다.

**실제 Supabase로 실행** — `backend/.env.example`을 `backend/.env`로, `frontend/.env.example`을 `frontend/.env`로 복사해 값을 넣는다. 두 `.env`는 git에서 제외된다.

```powershell
cd backend; .venv\Scripts\python -m uvicorn app.main:app --port 8010 --env-file .env
```

```powershell
cd frontend; npm run dev
```

**검사**

```powershell
cd backend; .venv\Scripts\python -m pytest -q
```

```powershell
cd frontend; npm test; npm run build
```

백엔드 테스트는 실제 Supabase나 키 없이 돈다. Postgres의 제약·외래키·권한은 진짜로 검사하지만, Supabase의 REST·Auth·Storage 서버는 `backend/tests/local_supabase.py`가 흉내 낸다. 그래서 실제 프로젝트와의 연결은 배포 후 한 번 확인해야 한다.

## 실기기 확인 목록 (아직 확인하지 않음)

PC 브라우저의 375px 화면에서만 확인했다. 아래는 실제 휴대폰이 있어야 확인된다. **문자는 이 확인이 끝나기 전까지 시범 구현으로 취급하고, 테스트 번호로만 보낸다.**

먼저 설치와 리포트 (아이폰 Safari, 갤럭시 Chrome 각각):

1. 홈 화면에 추가 → 아이콘과 이름 확인 → 주소창 없이 열리는지, 앱을 껐다 켜도 로그인이 유지되는지
2. 회원 탭에서 테스트 회원 추가 → 회원관리 탭에서 PT 회원으로 등록(30회) → PT 기록 → 카메라로 찍은 사진과 앨범 사진 추가 → 사진이 눕지 않는지
3. 글자를 입력하다가 카메라나 다른 앱을 다녀온 뒤 내용이 남아 있는지 (사진은 다시 골라야 할 수 있음)
4. 저장 → 리포트 이미지 생성 → "카카오톡으로 보내기" → 공유 창이 열리는지 → 나에게 보내기 → 카톡에 온 이미지의 글자와 이모지 확인
5. 공유 창을 닫았을 때 "공유함"으로 바뀌지 않는지, "PNG로 저장"이 되는지

가입 (메일 발송을 연결한 뒤): 휴대폰에서 가입 → 메일 앱에서 확인 링크 → 홈 화면 앱에서 로그인, 비밀번호 재설정까지. 아이폰은 메일 링크가 홈 화면 앱이 아니라 Safari에서 열리므로, 홈 화면 앱에서는 따로 로그인해야 한다.

문자 (기존 "이어짐"에서 확인하지 못한 항목 그대로):

1. 2~3개 테스트 번호로 수신자와 한글·줄바꿈·특수문자 본문 전달 확인
2. 메시지 앱에서 개별 문자인지 그룹 대화인지 확인: 그룹 방식이면 다른 회원 번호가 노출될 수 있으므로 이 상태로 회원에게 보내지 않기
3. 기기·문자앱·통신사별 수신자 수 제한 확인 후 묶음 크기 결정(기본 20명은 보장 수치가 아님)
4. 취소 후 복귀할 때 미확인 상태 유지, 수동 확인, 재시도와 번호/본문 복사 확인
5. 아이폰: `ieojim` 단축어 추가 → 테스트 회원 2명에게 한 명씩 작성 화면이 뜨는지, 취소하면 멈추는지 (홈 화면 앱에서 단축어 파일이 열리지 않으면 Safari에서 추가)
6. 아이폰: 연락처 앱에서 내보낸 파일로 가져오기, 연락처 단축어로 가져오기
7. 갤럭시: 연락처 선택창으로 여러 명 가져오기

## 알아 둘 것

- 회원을 삭제하면 PT 묶음, 수업 기록, 사진 파일까지 모두 지워진다. 문자 기록에는 준비 당시의 이름과 번호가 남는다.
- 회원관리 탭에 나오는 기준은 결제 내역이 있는지다. 잘못 등록한 결제는 고칠 수 있지만 지우는 기능은 없다.
- 일정의 완료·노쇼는 같은 회원, 같은 날짜의 PT 기록으로 표시한다. 다른 날짜로 기록하면 그 일정은 "기록하지 않은 수업"으로 남는다.
- 수업 기록 한 건만 지우는 기능은 없다. 회차 번호, 날짜, 노쇼 여부와 내용은 고칠 수 있다.
- Supabase 무료 저장 공간은 1GB다. 사진은 긴 변 1600px 이하(회원관리의 인바디 사진은 숫자를 읽을 수 있게 2400px 이하) JPEG로 줄여 올린다.
- DB와 사진의 백업은 구성하지 않았다. 실제 회원 정보를 넣기 전에 Supabase 요금제의 백업 조건을 확인한다.
- 2차(AI 분석) 설계는 `docs/prompts/01-first-build.md` 끝에 있다.
