# [작업 요청 1] PT 앱 백엔드 최초 설치

> 사용자가 보내기 전에 할 일: 아래 `저장소` 줄의 `<GitHub_SSH_주소>`를 실제 주소(예: `git@github.com:아이디/저장소.git`)로 바꾼다. 이 문서에서 바꿀 곳은 그 한 곳뿐이다.

## 목적

헬스 트레이너용 웹앱의 백엔드(FastAPI)를 이 VPS(Ubuntu 22.04)에 설치하고, Tailscale Funnel로 공개 HTTPS 주소를 연다. 화면(프론트)은 Vercel에, DB·로그인·파일은 Supabase에 있으므로 이 서버에는 API 프로세스 하나만 둔다.

- 저장소: `<GitHub_SSH_주소>`
- 브랜치: `main`
- 설치 위치: `/opt/pt-app` (백엔드는 `/opt/pt-app/backend`)
- 실행 계정: `ptapp` (홈 `/var/lib/ptapp`, 로그인 불가)
- systemd 서비스: `pt-app`
- 내부 주소: `http://127.0.0.1:8010`

## 지켜야 할 것

- 이 서버에는 다른 서비스가 있을 수 있다. 위에 적은 폴더, 계정, 서비스, 포트만 다루고 그 밖의 것은 바꾸거나 재시작하지 않는다. 방화벽 설정도 바꾸지 않는다.
- 8010 포트, `/opt/pt-app`, `pt-app` 서비스 중 하나라도 이미 있으면 **멈추고 보고한다.** 임의로 다른 값을 쓰지 않는다.
- `.env`의 값은 사용자가 직접 넣는다. `cat`, `env`, `systemctl show` 등으로 값을 출력하지 말고, 보고에도 넣지 않는다.
- `tailscale funnel reset`과 `tailscale serve reset`은 다른 서비스의 공개 설정까지 지우므로 쓰지 않는다.
- "사용자를 기다림"이라고 적힌 곳에서는 반드시 멈추고, 사용자가 다음으로 가라고 할 때 이어서 한다.

## 1단계. 확인

```bash
sudo ss -ltnp | grep ':8010 ' ; ls -d /opt/pt-app ; systemctl status pt-app --no-pager ; id ptapp
python3 --version        # 3.10 이상
tailscale version        # 1.52 이상
tailscale status | head -3
tailscale serve status ; tailscale funnel status   # 이미 쓰고 있는 공개 포트를 적어 둔다
```

첫 줄에서 아무것도 나오지 않거나 "없음"으로 나와야 다음으로 간다. Tailscale이 없거나 로그인되어 있지 않으면 멈추고 보고한다.

## 2단계. 계정과 배포 키

```bash
sudo apt-get update && sudo apt-get install -y git python3-venv
sudo useradd --system --create-home --home-dir /var/lib/ptapp --shell /usr/sbin/nologin ptapp
sudo -u ptapp mkdir -m 700 -p /var/lib/ptapp/.ssh
sudo -u ptapp ssh-keygen -t ed25519 -N '' -C 'pt-app-vps' -f /var/lib/ptapp/.ssh/pt_deploy
sudo cat /var/lib/ptapp/.ssh/pt_deploy.pub
```

**사용자를 기다림 ①** — 마지막 명령이 출력한 공개 키(`ssh-ed25519 …` 한 줄, `.pub` 파일만)를 보고하고 다음을 안내한다.
"GitHub 저장소 → Settings → Deploy keys → Add deploy key에 이 키를 붙여 넣고, Allow write access는 끈 채 저장해 주세요."

## 3단계. 저장소 받기와 파이썬 환경

`REPO`에는 위 `저장소` 주소를 넣는다.

```bash
cd /tmp   # ptapp 계정이 읽을 수 있는 위치에서 실행
REPO='<위의 저장소 주소>'
sudo install -d -o ptapp -g ptapp /opt/pt-app
sudo -u ptapp git clone --branch main \
  -c core.sshCommand='ssh -i /var/lib/ptapp/.ssh/pt_deploy -o IdentitiesOnly=yes -o StrictHostKeyChecking=accept-new' \
  "$REPO" /opt/pt-app
cd /opt/pt-app/backend
sudo -u ptapp python3 -m venv .venv
sudo -u ptapp .venv/bin/pip install -r requirements.txt
sudo -u ptapp cp -n .env.example .env
sudo chmod 600 .env
```

**사용자를 기다림 ②** — 다음을 안내한다.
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
ExecStart=/opt/pt-app/backend/.venv/bin/uvicorn app.main:app --host 127.0.0.1 --port 8010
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
curl -s http://127.0.0.1:8010/health      # {"ok":true}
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

1단계에서 적어 둔 공개 포트와 겹치지 않는 것을 443 → 8443 → 10000 순서로 하나 고른다. Funnel은 이 세 포트만 쓸 수 있다. 셋 다 쓰고 있으면 멈추고 보고한다.

```bash
PORT=443   # 443이 이미 쓰이고 있으면 8443
sudo tailscale funnel --bg --https=$PORT http://127.0.0.1:8010
tailscale funnel status
```

처음이면 승인 링크가 나올 수 있다. 그때는 **사용자를 기다림 ③** — 링크를 그대로 보고하고 "Tailscale 관리자 계정으로 열어 Funnel과 HTTPS를 승인해 주세요"라고 안내한 뒤, 승인되면 명령을 다시 실행한다.

`--bg`로 켠 Funnel은 재부팅 뒤에도 자동으로 다시 열린다. 새 주소의 DNS가 퍼지는 데 최대 10분쯤 걸릴 수 있다.

## 끝났는지 확인

- `systemctl is-active pt-app` → `active`, `systemctl is-enabled pt-app` → `enabled`
- `curl -s http://127.0.0.1:8010/health` → `{"ok":true}`
- 연결 확인 결과 → `supabase ok`
- `curl -s https://<공개 주소>/health` → `{"ok":true}` (8443이면 주소 뒤에 `:8443`)
- 작업 전에 돌던 다른 서비스와 기존 Funnel/Serve 설정이 그대로인지

## 보고할 내용

1. 공개 주소 전체 (예: `https://이름.꼬리넷.ts.net` 또는 `https://이름.꼬리넷.ts.net:8443`, 끝에 `/` 없이)
2. 위 확인 항목별 결과
3. 다르게 한 일이나 멈춘 지점
4. 사용자에게 "휴대폰에서 Wi-Fi를 끄고 `공개 주소/health`를 열어 `{"ok":true}`가 보이는지 확인해 주세요"라고 부탁

## 되돌리는 방법

`$PORT`는 5단계에서 쓴 포트다.

```bash
sudo tailscale funnel --https=$PORT off
sudo systemctl disable --now pt-app
sudo rm /etc/systemd/system/pt-app.service && sudo systemctl daemon-reload
# 아래는 파일까지 지울 때만. .env와 배포 키도 함께 사라진다. 사용자 확인을 받고 실행한다.
sudo rm -rf /opt/pt-app && sudo userdel --remove ptapp
```
