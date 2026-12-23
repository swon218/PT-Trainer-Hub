# [작업 요청 1] PT 앱 백엔드 최초 설치

## 목적

헬스 트레이너용 웹앱의 백엔드(FastAPI)를 이 VPS(Ubuntu 22.04)에 설치하고, Tailscale Funnel로 공개 HTTPS 주소를 연다. 화면(프론트)은 Vercel에, DB·로그인·파일은 Supabase에 있으므로 이 서버에는 API 프로세스 하나만 둔다.

- 저장소: `https://github.com/swon218/PT-Trainer-Hub.git` (공개 저장소라 인증이 필요 없다)
- 브랜치: `main`
- 설치 위치: `/opt/pt-app` (백엔드는 `/opt/pt-app/backend`)
- 실행 계정: `ptapp` (홈 `/var/lib/ptapp`, 로그인 불가)
- systemd 서비스: `pt-app`
- 내부 주소: `http://127.0.0.1:8030`
- 공개 주소: 이 서버의 Tailscale 주소 443 포트에 경로 `/pt-api`를 추가한다 (`https://<서버 주소>/pt-api`)

## 지켜야 할 것

- **이 서버에서는 다른 서비스가 실제로 운영 중이고, Funnel 포트 443, 8443, 10000을 모두 쓰고 있다.** 위에 적은 폴더, 계정, 서비스, 포트만 다루고 그 밖의 것은 바꾸거나 재시작하지 않는다. 방화벽 설정도 바꾸지 않는다.
- 8030 포트, `/opt/pt-app`, `pt-app` 서비스, 공개 경로 `/pt-api` 중 하나라도 이미 있으면 **멈추고 보고한다.** 임의로 다른 값을 쓰지 않는다.
- `.env`의 값은 사용자가 직접 넣는다. `cat`, `env`, `systemctl show` 등으로 값을 출력하지 말고, 보고에도 넣지 않는다.
- `tailscale funnel`을 바꾸는 명령에는 **반드시 `--set-path=/pt-api`를 붙인다.** 특히 `--set-path` 없이 `--https=443 off`를 실행하면 443에 있는 다른 서비스의 공개 설정이 모두 지워진다.
- `tailscale funnel reset`과 `tailscale serve reset`은 쓰지 않는다. 모든 서비스의 공개 설정이 지워진다.
- "사용자를 기다림"이라고 적힌 곳에서는 반드시 멈추고, 사용자가 다음으로 가라고 할 때 이어서 한다.

## 1단계. 확인

```bash
sudo ss -ltnp | grep ':8030 ' ; ls -d /opt/pt-app ; systemctl status pt-app --no-pager ; id ptapp
python3 --version        # 3.10 이상
tailscale version        # 1.52 이상
tailscale status | head -3
sudo tailscale funnel status      # /pt-api 경로가 없어야 한다
```

첫 줄에서 아무것도 나오지 않거나 "없음"으로 나오고, `/pt-api` 경로가 없어야 다음으로 간다. Tailscale이 없거나 로그인되어 있지 않으면 멈추고 보고한다.

## 2단계. 계정

`git`과 `python3-venv`가 이미 있으면 설치를 건너뛴다. 없을 때만 설치하며, 다른 서비스가 자동으로 재시작되지 않도록 `NEEDRESTART_MODE=l`(목록만 표시)을 붙인다.

```bash
dpkg -s git python3-venv 2>/dev/null | grep -E '^(Package|Status)'
# 빠진 것이 있을 때만:
sudo apt-get update
apt-get install -s git python3-venv | grep -E '^(Inst|Remv)'   # 미리 보기. 지우는 패키지(Remv)가 있거나 git, python3 관련이 아닌 것이 있으면 멈추고 보고한다
sudo env NEEDRESTART_MODE=l apt-get install -y git python3-venv
```

```bash
sudo useradd --system --create-home --home-dir /var/lib/ptapp --shell /usr/sbin/nologin ptapp
```

## 3단계. 저장소 받기와 파이썬 환경

```bash
cd /tmp   # ptapp 계정이 읽을 수 있는 위치에서 실행
sudo install -d -o ptapp -g ptapp /opt/pt-app
sudo -u ptapp git clone --branch main https://github.com/swon218/PT-Trainer-Hub.git /opt/pt-app
cd /opt/pt-app/backend
sudo -u ptapp python3 -m venv .venv
sudo -u ptapp .venv/bin/pip install -r requirements.txt
sudo -u ptapp cp -n .env.example .env
sudo chmod 600 .env
```

**사용자를 기다림 ①** — 다음을 안내한다.
"VPS에서 `sudo nano /opt/pt-app/backend/.env`를 열어 `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `ALLOWED_ORIGINS` 세 값을 넣고 저장해 주세요. Vercel 주소가 아직 없으면 `ALLOWED_ORIGINS`는 그대로 두고 나중에 바꿔도 됩니다. 값은 저에게 보내지 마세요."

## 4단계. 서비스 등록

```bash
sudo tee /etc/systemd/system/pt-app.service >/dev/null <<'UNIT'
[Unit]
Description=PT app API
After=network-online.target
Wants=network-online.target

[Service]
User=ptapp
WorkingDirectory=/opt/pt-app/backend
EnvironmentFile=/opt/pt-app/backend/.env
ExecStart=/opt/pt-app/backend/.venv/bin/uvicorn app.main:app --host 127.0.0.1 --port 8030
Restart=always
RestartSec=3
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ProtectHome=true

[Install]
WantedBy=multi-user.target
UNIT
sudo systemctl daemon-reload
sudo systemctl enable --now pt-app
sleep 3
systemctl is-active pt-app
curl -s http://127.0.0.1:8030/health      # {"ok":true}
```

Supabase 연결도 확인한다. 키와 테이블이 맞으면 `supabase ok`만 출력된다.

```bash
sudo -u ptapp bash -c 'cd /opt/pt-app/backend && set -a && . ./.env && set +a && .venv/bin/python -c "
from app.core import supabase
try:
    supabase().table(\"trainers\").select(\"id\").limit(1).execute(); print(\"supabase ok\")
except Exception as e:
    print(\"supabase 실패:\", type(e).__name__, getattr(e, \"code\", \"\"))
"'
```

실패하면 출력된 종류와 코드만 보고한다. `PGRST205`나 `42P01`은 SQL을 아직 실행하지 않은 것, `42501`은 권한 문제, `ConnectError`는 `SUPABASE_URL` 오타일 때가 많다.

## 5단계. 공개 주소 열기

Funnel이 쓸 수 있는 포트는 443, 8443, 10000뿐이고 모두 사용 중이다. 그래서 443에 `/pt-api` 경로만 추가한다. Tailscale이 `/pt-api`를 떼고 넘기므로 백엔드 설정은 바꿀 것이 없다.

먼저 지금 상태를 저장하고, 443에 있는 다른 경로들의 응답 코드를 적어 둔다.

```bash
HOST=$(tailscale status --json | python3 -c 'import json,sys; print(json.load(sys.stdin)["Self"]["DNSName"].rstrip("."))')
sudo tailscale serve status --json > /tmp/pt-serve-before.json
sudo tailscale funnel status
curl -s -m 10 -o /dev/null -w '%{http_code}\n' "https://$HOST/"      # 다른 경로도 같은 방법으로 확인해 적어 둔다
```

경로를 추가하고, 바뀐 것이 그것뿐인지 확인한다.

```bash
sudo tailscale funnel --bg --https=443 --set-path=/pt-api http://127.0.0.1:8030
sudo tailscale serve status --json > /tmp/pt-serve-after.json
diff /tmp/pt-serve-before.json /tmp/pt-serve-after.json      # /pt-api 항목이 늘어난 것만 나와야 한다
curl -s -m 10 "https://$HOST/pt-api/health"                  # {"ok":true}
```

`diff`에 `/pt-api` 말고 바뀐 것이 있거나 다른 경로의 응답 코드가 달라졌으면, 더 바꾸지 말고 바로 보고한다. 두 JSON 파일은 지우지 않는다.

처음이면 승인 링크가 나올 수 있다. 그때는 **사용자를 기다림 ②** — 링크를 그대로 보고하고 "Tailscale 관리자 계정으로 열어 Funnel과 HTTPS를 승인해 주세요"라고 안내한 뒤, 승인되면 명령을 다시 실행한다.

`--bg`로 켠 Funnel은 재부팅 뒤에도 자동으로 다시 열린다.

## 끝났는지 확인

- `systemctl is-active pt-app` → `active`, `systemctl is-enabled pt-app` → `enabled`
- `curl -s http://127.0.0.1:8030/health` → `{"ok":true}`
- 연결 확인 결과 → `supabase ok`
- `curl -s https://<서버 주소>/pt-api/health` → `{"ok":true}`
- 443, 8443, 10000에 원래 있던 공개 설정이 그대로인지, 443의 다른 경로가 작업 전과 같은 응답 코드를 주는지

## 보고할 내용

1. 공개 주소 전체 (`https://이름.꼬리넷.ts.net/pt-api` 형식, 끝에 `/` 없이)
2. 위 확인 항목별 결과
3. 다르게 한 일이나 멈춘 지점
4. 사용자에게 "휴대폰에서 Wi-Fi를 끄고 `공개 주소/health`를 열어 `{"ok":true}`가 보이는지 확인해 주세요"라고 부탁

## 되돌리는 방법

첫 줄의 `--set-path=/pt-api`를 빠뜨리면 443의 다른 서비스 공개 설정까지 지워진다.

```bash
sudo tailscale funnel --https=443 --set-path=/pt-api off
sudo systemctl disable --now pt-app
sudo rm /etc/systemd/system/pt-app.service && sudo systemctl daemon-reload
# 아래는 파일까지 지울 때만. .env도 함께 사라진다. 사용자 확인을 받고 실행한다.
sudo rm -rf /opt/pt-app && sudo userdel --remove ptapp
```
