# test
tt


---

# 새터(가칭) — 이사 어시스트

이사 전후 조건에 맞는 할 일·정책 후보를 보여주는 반응형 웹 서비스입니다.
**현재 상태: 로컬 개발·검증 완료, 배포 전.** 원격 Cloudflare 배포·원격 D1은 만들지 않았습니다.

## 먼저 읽을 문서
| 문서 | 내용 |
|---|---|
| `PRD.md` (v0.2) | 목표, 기능(FR), 일정, 열린 질문(10절), 구현·검증 현황(11절) |
| `DESIGN.md` | 화면 목록(S1~S13), UX 문구, 접근성 기준 |
| `API-CONTRACT.md` | API 21개 계약, D1 스키마, 규칙 JSON, 충돌·반입 판정식 |
| `QA-REPORT.md` | 실행 기반 QA 결과, FR 21개 검증표, 성공 기준 판정 |
| `CLAUDE.md` | 팀 작업 규칙(비밀값 보호, Git 흐름), 부록 B에 이 프로젝트 명령 정리 |

## 구조
```
apps/web        React + Vite + Tailwind (TypeScript) — 화면
apps/api        Cloudflare Worker + D1 (TypeScript) — API
packages/shared 공통 타입·검증(zod)·판정 로직(규칙 평가, 충돌·반입)
db/migrations   D1 마이그레이션 SQL
db/seeds        로컬 전용 [SAMPLE] 규칙 (실제 규칙 아님)
```

## 실행 방법 (Node 18+ 권장, 개발은 Node 26에서 검증)
```powershell
npm install
npm run db:migrate:local        # 로컬 D1 만들기
npm run db:seed:sample:local    # [SAMPLE] 규칙 넣기
npm run dev                     # API  http://localhost:8787  (터미널 1)
npm run web:dev                 # 웹   http://localhost:5173  (터미널 2)
```
- 웹은 포트 5173 고정입니다. API가 이 Origin만 허용합니다(`apps/api/wrangler.toml`의 `ALLOWED_ORIGINS`).
- 끝나면 두 터미널을 닫아 서버(wrangler/workerd/vite)를 종료하세요.

## 확인 명령
```powershell
npm run typecheck               # 타입체크 (오류 0이어야 함)
npm test                        # 단위 테스트
npm run web:build               # 웹 빌드
npm run smoke -w @saeteo/api    # 실행 중인 API(8787)에 실제 HTTP 호출 71개
```

## 비밀값
- 이 폴더에는 실제 비밀값이 없습니다. `apps/api/.dev.vars.example`, `apps/web/.env.example`은 키 이름만 있습니다.
- Cloudflare 계정 정보(아이디·비밀번호·토큰)는 채팅·코드·문서에 적지 마세요. 배포할 사람이 직접 `wrangler login` 하세요.

## 문의 기능 테스트 방법

아래 명령은 저장소 루트에서 실행합니다.

### 1. 문의 API 자동 테스트

```powershell
npm run test -- apps/api/test/contact.test.ts
```

메일 제목·본문·수신 주소·회신 주소, 잘못된 입력 처리, 제출 제한, Gmail 발송 실패 처리를 확인합니다. 테스트는 Google 응답을 모의하므로 Gmail 자격 증명이나 실행 중인 서버가 필요 없습니다.

### 2. 로컬에서 팝업 확인

```powershell
# 터미널 1 — API 미리보기
npm run dev -w @saeteo/api -- --var CONTACT_PREVIEW:true

# 터미널 2 — 웹
npm run web:dev
```

`http://localhost:5173`에서 푸터의 **개인정보처리방침** 옆 **문의하기**를 누릅니다. 문의 내용이 비어 있거나 이메일 형식이 잘못되면 제출이 막히는지 확인합니다. 유효한 문의는 **문의 화면을 확인했어요**가 표시되며, 이 모드에서는 메일을 보내지 않습니다.

### 3. 실제 Gmail 수신 확인

1. 팀 Gmail로 `gmail.send` 권한을 승인한 OAuth 클라이언트의 ID, 시크릿, 갱신 토큰을 준비합니다. `apps/api/.dev.vars.example`을 참고해 `apps/api/.dev.vars`에 `CONTACT_GMAIL_ADDRESS`, `CONTACT_GMAIL_CLIENT_ID`, `CONTACT_GMAIL_CLIENT_SECRET`, `CONTACT_GMAIL_REFRESH_TOKEN`을 채웁니다. 비밀값은 Git에 올리지 않습니다. [Google OAuth 설정](https://developers.google.com/identity/protocols/oauth2/web-server)
2. 미리보기 API를 실행 중이면 종료한 뒤, API를 `npm run dev`로 시작합니다. 웹이 꺼져 있다면 다른 터미널에서 `npm run web:dev`를 실행합니다.
3. **문의하기** 팝업에 테스트 내용과 답변받을 이메일을 입력해 제출합니다. 공용 Gmail에서 `to:kcu.team3+saeteo@gmail.com`으로 검색해 `[새터 문의]` 제목, 문의 내용, `고객 이메일` 표시를 확인합니다.
4. Gmail에서 **답장**을 눌러 받는 사람이 테스트에 입력한 이메일인지 확인합니다. `새터 문의` 필터를 설정했다면 라벨이 붙는지도 확인합니다.

## 아직 안 된 것 (팀이 정해야 함)
- 실제 업무 규칙 12~15개와 공식 출처 (현재 [SAMPLE] 4개) — 성공 기준 2 미충족
- 공공 API 1종 선정·연동 (현재 항상 실패하는 스텁) — 성공 기준 3 미충족
- 서비스명 확정, 배포 환경·도메인 구성(프론트·API 도메인이 다르면 `SameSite=Lax` 쿠키 때문에 로그인이 깨질 수 있음)
- 관리자 계정 부여 방식, 개인정보처리방침 법적 항목, 속도 제한
- 실제 모바일 기기·스크린리더·https 배포 환경 검증

자세한 목록은 `PRD.md` 10~11절과 `QA-REPORT.md`를 보세요.

## 마이페이지 개발 브랜치 (로컬 전용)

이 작업은 `feature/mypage-support` 및 `saeteo-mypage` 폴더에서 진행합니다. 향후 PR 대상은 **KCU-3Team/test** 저장소이며, KCU-3Team/saeteo의 main에 자동 반영하지 않습니다.

- `/`: 목업02 기반 한 화면 홈. 데스크톱 1366×768에서 스크롤 없음. 작은 화면은 콘텐츠 접근을 위해 세로 스크롤 허용.
- `/about`: 서비스 계획·기획 의도·코드로 구성한 컨셉 일러스트.
- `/start`: 기존 이사 조건 입력.
- `/mypage`: 본인 계획 기반 대시보드. `/mypage/plans`, `/mypage/policies`, `/mypage/support` 제공.
- `/admin/reports`: 문의 및 오류신고 통합 처리. 공개 답변과 내부 메모 분리, 유형·상태 필터·페이지 이동.
- `0003_support.sql`: 기존 신고 데이터를 보존하면서 통합 접수·답변·선택 회신 필드 추가. `npm run db:migrate:local` 실행.
- 이메일은 접수 시 발송하지 않습니다. 관리자가 답변을 저장한 뒤 회신을 요청한 건에 한해 발송 버튼으로 전송합니다. 기존 Gmail 환경변수가 필요하며, 미설정 시 답변은 DB에 유지되고 메일 발송은 실패로 표시됩니다.
- 서버가 결과를 받기 전에 중단되는 등 예외 상황에서 이메일 발송 결과가 불확실할 수 있습니다. 운영 전 비동기 발송 큐·복구 정책 추가를 검토하세요.
- 기존 `/api/contact`, `/api/reports`는 이전 클라이언트 호환용으로 유지하며 새 화면은 `/api/support`를 사용합니다.
- 로컬 DB 백업은 프로젝트 밖 `D:\KDT Project\Team01\local-db-backups`에 있습니다. DB·비밀값은 Git에 추가하지 않습니다.
