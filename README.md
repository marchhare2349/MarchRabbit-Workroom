# 3월토끼의 작은 작업실

인공지능융합 캡스톤디자인에서 개발한 Windows AI 도우미 3월토끼의 웹 시연용 소스입니다. 브라우저에서 한국어로 대화하거나 회의록에서 중요한 문장을 찾을 수 있습니다. 연산은 시연 PC에서 실행 중인 Qwen3 4B가 담당합니다.

![3월토끼의 여섯 가지 표정](services/web/public/assets/mascot-expressions.png)

## 사용 방법

- **토끼와 대화**에서 “Docker를 한 문장으로 알려줘.”라고 묻고 “그걸 쉬운 비유로 다시 설명해 줘.”라고 이어서 질문합니다. 답변을 받는 도중 멈추거나 새 대화를 시작할 수 있습니다. 최근 두 쌍의 대화 일부를 후속 질문에 사용합니다.
- **문서 읽기**에서 회의록 예시를 불러오거나 UTF-8 TXT 또는 MD 파일을 선택합니다. 핵심 문장 찾기를 누르면 문서 내용이 서버로 전송됩니다. 모델이 고른 줄 번호를 서버가 검증하고 원문을 최대 세 줄 표시합니다. 줄 번호를 눌러 문맥을 확인한 후 TXT로 저장할 수 있습니다.
- **토끼의 표정**에서 반가움, 생각, 읽기, 기쁨, 당황, 졸림을 살펴볼 수 있습니다. 실제 대화와 문서 처리 중에도 상태에 맞게 표정이 바뀝니다.

질문은 500자, 문서는 1,400자와 60줄, 6,000바이트 이내입니다. 개인 자료는 입력하지 마세요. 발췌한 문장은 원문과 같아도 모델이 중요한 줄을 놓칠 수 있습니다.

## 로컬 실행

Windows에서 Node.js 24, Docker Desktop의 Linux 컨테이너, Ollama와 Qwen3 4B 모델을 사용했습니다. 다음은 시연 전용 실행기를 사용하지 않고 일반적인 설치 환경에서 재현하는 방법입니다. 저장소 루트에서 PowerShell로 실행합니다.

1. Ollama를 실행하고 모델을 설치합니다.

```powershell
ollama pull qwen3:4b-instruct-2507-q4_K_M
```

2. 기본 Ollama 포트 11434를 사용하는 경우 Docker API를 실행합니다. 컨테이너에서 호스트의 모델 서버에 접근할 수 있어야 합니다.

```powershell
docker build -t marchrabbit-api services/api
docker run --rm -d --name marchrabbit-workroom-api -p 127.0.0.1:17842:17840 -e MR_OLLAMA_URL=http://host.docker.internal:11434 -e MR_CPU_ONLY=1 marchrabbit-api
```

3. 매 실행마다 새 코드를 생성하고 웹 서버를 시작합니다. 코드는 본인 터미널에서만 확인합니다.

```powershell
$env:MR_DEMO_CODE = node -p "require('node:crypto').randomBytes(15).toString('base64url')"
Write-Output $env:MR_DEMO_CODE
node services/web/gateway.mjs
```

4. [로컬 작업실](http://127.0.0.1:17841/)에서 코드를 입력합니다. 종료할 때는 Ctrl+C를 누른 뒤 `docker stop marchrabbit-workroom-api`를 실행합니다.

## 시연 PC에서의 실행

`services/web/run-demo.mjs`는 별도 Ollama 포트 17843과 전용 Compose 구성을 사용하는 Windows 실행기입니다. 이 방식은 위 수동 실행과 동시에 사용하지 않습니다. `MR_DEMO_HOME`의 기본값은 `D:/MarchRabbit`입니다. 그 아래 `runtime/ollama/ollama.exe`와 `models/ollama`에 실행 파일과 설치한 모델을 둡니다. `node services/web/run-demo.mjs`로 로컬 전용 서버를 켜고 `node services/web/run-demo.mjs --stop`으로 종료합니다. 컨테이너는 `docker compose -f services/web/compose.yaml down`으로 종료합니다.

외부 평가용 옵션은 별도 cloudflared 실행 파일과 시연 기간 설정이 필요합니다. 외부에서는 HTTPS 443으로 작업실에만 접근합니다. 접속 정보는 저장소 외부에 보관합니다. 데스크톱 앱의 PC 제어, 화면 캡처, 임의 파일 접근, 모델 서버의 직접 호출은 웹 기능에 포함하지 않습니다.

## 코드 구성과 테스트

- `services/web/public`에 브라우저 화면과 토끼 이미지, 움직임, 응답 표시 로직이 있습니다.
- `services/web/gateway.mjs`에서 접속 코드와 출처, 요청 크기, 동시 사용을 검사합니다.
- `services/api/server.mjs`가 Docker 안에서 사용할 모델과 요청 형식을 고정합니다. 대화는 스트리밍으로 전달하고 문서 분석은 줄 번호를 JSON으로 받습니다.
- `packages/core/rabbit-persona.mjs`에는 데스크톱과 웹에서 공유하는 한국어 대화 지침을 담았습니다.

`node --test services/web/gateway.test.mjs`로 모델 없이 입력 검증, 원문 대조, 접속 제어, 스트리밍, 중단 처리를 점검합니다. 실제 모델은 예시 회의록을 열어 3번째 줄의 담당자, 5번째 줄의 예산, 6번째 줄의 최종 기한을 선택하는지 별도로 확인할 수 있습니다.
