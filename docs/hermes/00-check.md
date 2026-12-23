# [작업 요청 0] Tailscale 공개 주소와 포트 사용 현황 확인

## 목적

이 VPS에 새 백엔드(PT 앱)를 하나 더 설치하려고 한다. 그 전에 Tailscale Funnel/Serve를 어떤 서비스가 어떤 포트로 쓰고 있는지 확인한다. 몇 개의 서비스가 쓰고 있는지 정확하지 않다.

**이번 요청은 조회만 한다.** 설정 변경, 서비스 시작·중지·재시작, 설치, 파일 수정을 하지 않는다. 문제가 보여도 고치지 말고 보고만 한다.

## 지켜야 할 것

- `tailscale funnel`과 `tailscale serve`는 아래에 적힌 `status` 명령만 쓴다. `reset`, `off`, `--bg`는 쓰지 않는다.
- `.env` 내용, 환경변수, 토큰, 비밀번호를 출력하거나 보고에 넣지 않는다.

## 실행할 일

1. Tailscale 상태와 공개 설정

```bash
tailscale version | head -1
tailscale status | head -3
sudo tailscale funnel status
sudo tailscale serve status --json
```

2. 열려 있는 포트와 그 주인

```bash
sudo ss -ltnp
command -v docker >/dev/null && sudo docker ps --format '{{.Names}}\t{{.Ports}}'
```

3. 1번에서 나온 연결 대상(예: `http://127.0.0.1:3000`)마다, 2번에서 그 포트의 PID를 찾아 어떤 서비스인지 확인한다.

```bash
ps -o pid,user,unit,comm -p <PID>
```

4. 새 백엔드가 쓸 이름과 포트가 비어 있는지, 서버에 여유가 있는지

```bash
sudo ss -ltnp | grep ':8030 ' || echo '8030 비어 있음'
ls -d /opt/pt-app 2>/dev/null || echo '/opt/pt-app 없음'
systemctl cat pt-app >/dev/null 2>&1 && echo 'pt-app 서비스 있음' || echo 'pt-app 서비스 없음'
id ptapp 2>/dev/null || echo 'ptapp 계정 없음'
python3 --version
free -m ; df -h /
```

## 보고할 내용

1. 이 서버의 Tailscale 주소 전체 (예: `이름.꼬리넷.ts.net`)
2. 공개 설정 표. 설정 하나에 한 줄씩 적는다.

| 공개 포트 | 경로 | 인터넷 공개(Funnel) / Tailscale 안에서만(Serve) | 연결 대상 | 어떤 서비스인지 | 연결 대상이 지금 실행 중인지 |
|---|---|---|---|---|---|

3. Funnel이 쓸 수 있는 포트 443, 8443, 10000 가운데 **비어 있는 것**. Serve가 쓰는 포트도 사용 중으로 본다.
4. 4번 항목의 결과 (8030 포트, `/opt/pt-app`, `pt-app` 서비스, `ptapp` 계정, 파이썬 버전, 메모리와 디스크 여유)
5. 연결 대상이 꺼져 있는 등 이상해 보이는 점

보고한 뒤에는 멈추고 사용자의 다음 요청을 기다린다.

## 되돌리는 방법

조회만 하므로 되돌릴 것은 없다.
