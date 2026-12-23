# [작업 요청 2] PT 앱 백엔드 코드 갱신·재시작

## 목적

GitHub `main` 브랜치의 최신 코드를 이 VPS의 PT 앱 백엔드에 반영한다. `.env` 값만 바꾼 경우에도 이 요청을 쓴다(바뀐 코드가 없으면 재시작만 된다).

- 저장소: `/opt/pt-app`에 이미 받아 둔 저장소의 `origin`, 브랜치 `main`
- 설치 위치: `/opt/pt-app/backend`, 실행 계정 `ptapp`
- systemd 서비스: `pt-app`, 내부 주소 `http://127.0.0.1:8030`

## 지켜야 할 것

- 이 폴더와 `pt-app` 서비스만 다룬다. 다른 서비스, 포트, Tailscale 설정은 건드리지 않는다.
- `.env`의 값을 출력하거나 보고에 넣지 않는다. 파일을 고치지도 않는다.
- 서버에서 코드를 직접 고치지 않는다. `git status`에 바뀐 파일이 있거나 `--ff-only`가 실패하면 멈추고 보고한다.

## 실행할 일

```bash
cd /opt/pt-app
sudo -u ptapp git status --short          # 아무것도 나오지 않아야 한다
BEFORE=$(sudo -u ptapp git rev-parse HEAD); echo "이전: $BEFORE"
sudo -u ptapp git pull --ff-only origin main
sudo -u ptapp git log --oneline "$BEFORE"..HEAD
sudo -u ptapp git diff --name-only "$BEFORE"..HEAD -- supabase/migrations
sudo -u ptapp backend/.venv/bin/pip install -q -r backend/requirements.txt
```

마지막에서 두 번째 명령에 파일이 나오면 새 DB 변경이 있다는 뜻이다. **재시작하기 전에 멈추고** 파일 이름을 보고한 뒤, 사용자가 Supabase에서 그 SQL을 실행했다고 하면 이어서 한다.

```bash
sudo systemctl restart pt-app
sleep 3
systemctl is-active pt-app
curl -s http://127.0.0.1:8030/health      # {"ok":true}
sudo tailscale funnel status              # /pt-api → 127.0.0.1:8030이 그대로 있는지
```

## 보고할 내용

이전 커밋과 새 커밋, 반영된 커밋 목록, 서비스 상태와 헬스 체크 결과.

## 되돌리는 방법

재시작 뒤 헬스 체크가 실패하면 로그 마지막 30줄(`sudo journalctl -u pt-app -n 30 --no-pager`)을 보고하고, 이전 커밋으로 되돌린다. `$BEFORE`는 위에서 적어 둔 값이다.

```bash
cd /opt/pt-app
sudo -u ptapp git reset --keep "$BEFORE"
sudo -u ptapp backend/.venv/bin/pip install -q -r backend/requirements.txt
sudo systemctl restart pt-app && sleep 3 && curl -s http://127.0.0.1:8030/health
```

서비스를 아예 멈추려면 `sudo systemctl stop pt-app`, 다시 켜려면 `sudo systemctl start pt-app`.
