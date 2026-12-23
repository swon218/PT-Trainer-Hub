# [작업 요청 3] PT 앱 백엔드 문제 확인

> 사용자가 보내기 전에 할 일: 아래 `증상` 줄에 언제, 어떤 화면에서, 어떤 문구가 나왔는지 적는다.

## 목적

트레이너용 PT 앱의 백엔드가 이상하다. 원인을 찾아 보고한다. **이번 요청에서는 확인만 하고, 재시작이나 수정은 사용자가 답한 뒤에 한다.**

- 증상: `<여기에 적기>`
- 저장소와 브랜치: `/opt/pt-app`의 `origin`, `main`
- 설치 위치: `/opt/pt-app/backend`, 실행 계정 `ptapp`
- systemd 서비스: `pt-app`, 내부 주소 `http://127.0.0.1:8030`, 공개는 Tailscale Funnel 443 포트의 `/pt-api` 경로

## 지켜야 할 것

- 다른 서비스는 건드리지 않는다. 443 포트의 Funnel을 다른 서비스와 함께 쓰므로 Funnel 설정도 바꾸지 않는다.
- `.env`의 값을 출력하거나 보고에 넣지 않는다. 로그에 이름, 전화번호, 토큰처럼 보이는 것이 있으면 가리고 보고한다.

## 실행할 일

```bash
systemctl status pt-app --no-pager -n 0
sudo journalctl -u pt-app --since '1 hour ago' --no-pager | grep -Ei 'error|exception|traceback|" 5[0-9][0-9]' | tail -40
sudo journalctl -u pt-app -n 60 --no-pager
curl -s -m 10 -w '\n%{http_code}\n' http://127.0.0.1:8030/health
curl -s -m 20 -w '\n%{http_code}\n' -H 'Authorization: Bearer invalid' http://127.0.0.1:8030/state   # 401이면 정상
sudo grep -cE '^(SUPABASE_URL|SUPABASE_SERVICE_ROLE_KEY|ALLOWED_ORIGINS)=.+' /opt/pt-app/backend/.env   # 값이 채워진 항목 수. 3이면 정상
tailscale status | head -3 ; sudo tailscale funnel status
df -h / ; free -m
cd /opt/pt-app && sudo -u ptapp git log --oneline -3
```

## 판단에 참고할 것

| 보이는 것 | 뜻 |
|---|---|
| 서비스가 `failed`이거나 계속 재시작 | 로그의 마지막 Traceback이 원인. 갱신 직후라면 02번 요청의 "되돌리는 방법" |
| `/health`는 되고 `/state`가 502 | Supabase에 닿지 못함. 주소 오타, Supabase 장애, 무료 프로젝트 일시 정지 |
| `/state`가 500, 로그에 `KeyError: 'SUPABASE_…'` | `.env`에 빠진 항목 |
| 로그에 `database error PGRST205` 또는 `42501` | 실행하지 않은 SQL이 있음 |
| 내부는 모두 정상인데 화면에서만 "서버에 연결하지 못했습니다" | Funnel에 `/pt-api` 경로가 없거나, `ALLOWED_ORIGINS`에 Vercel 주소가 없거나 끝에 `/`가 붙음 |

## 보고할 내용

명령별 결과 요약, 가장 유력한 원인 하나와 근거가 되는 로그 줄, 제안하는 조치. 조치는 사용자가 승인하면 한다.

## 되돌리는 방법

확인만 하므로 되돌릴 것은 없다. 승인받아 재시작한 뒤 더 나빠지면 `sudo systemctl stop pt-app`으로 멈추고 보고한다.
