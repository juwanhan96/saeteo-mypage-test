# API 계약 — 이사 어시스트 (가칭 "새터")

- 문서 버전: v0.1 (초안, 팀 승인 전)
- 작성일: 2026-12-03
- 근거: `PRD.md` v0.1 §2(기능 요구사항), §6(구현 방법·데이터 모델·API 초안), §1.4(서비스 원칙), §3(비기능), §10(열린 질문)
- 범위: 문서만 작성. 코드·마이그레이션 적용·패키지 설치는 하지 않았다. 이 문서의 SQL은 **초안**이며 어떤 DB에도 적용하지 않았다.
- 화면·UX 문구는 `DESIGN.md`(design-agent) 소관이다. 이 문서의 `message`는 개발자용이며, 사용자에게 보일 문구는 `code`를 기준으로 DESIGN.md가 정한다.

## 0. 표기 규칙과 상태 요약

각 항목에 아래 태그를 붙였다.

| 태그 | 뜻 |
|---|---|
| [PRD] | PRD에 명시된 내용 |
| [제안] | PRD에 없어 이 문서가 새로 제안. 팀 확정 필요 |
| [임시값] | 근거 없는 임시 수치(상한·기한 등). 팀이 확정하기 전까지 바뀔 수 있음 |
| [미결정] | 선택지만 기술. 단정하지 않음 |
| [검증 필요] | 사실 여부를 공식 문서·PoC로 확인하기 전에는 믿지 않는다 |

---

## 1. 공통 규칙

### 1.1 기본
- 기본 경로 `/api`. 요청·응답 본문은 `application/json; charset=utf-8`. (SSE, 204는 예외)
- JSON 필드명은 camelCase, DB 컬럼은 snake_case. [제안]
- 날짜는 `YYYY-MM-DD`(달력 날짜, **Asia/Seoul 기준**으로 해석), 시각은 ISO 8601 UTC(`2026-12-03T05:00:00Z`). [제안]
- ID는 문자열. 계획·업무·방 등 사용자 데이터 ID는 서버가 추측하기 어려운 값(예: UUID)으로 발급한다. [제안] (이유: 소유자 검사가 있어도 순번 ID는 열거 시도를 쉽게 함)
- 요청 본문에 **정의되지 않은 필드가 있으면 거부**한다(`validation_error`, 필드 코드 `unknown_field`). 이유: `role` 같은 필드를 몰래 실어 권한을 바꾸는 mass assignment 방지. [제안]
- 요청 본문 크기 상한: 64KB. [임시값]
- 클라이언트가 보낸 `userId`, `isAdmin`, 계산 결과(체크리스트 등)는 **절대 신뢰하지 않는다.** 사용자는 인증 정보에서만 도출하고 결과는 서버가 재계산한다.

### 1.2 응답 envelope [제안]

성공: HTTP 2xx

```json
{ "data": { }, "meta": { } }
```
- `data`: 리소스 또는 목록. `meta`: 페이지 정보·`stale` 등 부가 정보(없으면 생략).
- 본문이 없는 성공(로그아웃, 삭제)은 `204 No Content`, 본문 없음.

실패: HTTP 4xx/5xx

```json
{
  "error": {
    "code": "validation_error",
    "message": "입력값이 올바르지 않습니다.",
    "fields": [
      { "field": "after.regionCode", "code": "unsupported_region", "message": "지원하지 않는 지역입니다." }
    ],
    "retryable": false,
    "requestId": "req_01H..."
  }
}
```
- `fields`는 `validation_error`에서만 사용(항목별 오류 표시 = FR-A1 수용 기준). `field`는 점 표기 경로(`after.regionCode`).
- `retryable`: 같은 요청을 다시 보내도 되는지(`upstream_error`는 true 가능).
- `requestId`: 로그 추적용. 스택 트레이스·SQL·내부 경로·키는 응답에 절대 넣지 않는다.

필드 오류 코드(`fields[].code`): `required`, `invalid_type`, `invalid_format`, `out_of_range`, `too_long`, `unsupported_region`, `unknown_field`, `invalid_enum`, `invalid_condition`(규칙 JSON). [제안]

### 1.3 에러 코드와 HTTP 상태

| code | HTTP | 언제 |
|---|---|---|
| `validation_error` | 400 | 본문·쿼리·경로 파라미터가 스키마/제약을 어김, JSON 파싱 실패, 알 수 없는 필드 |
| `unauthorized` | 401 | 로그인이 필요한데 인증 정보가 없음/만료/무효 |
| `forbidden` | 403 | 로그인했지만 권한 없음(일반 사용자의 `/api/admin/*`), Origin 검사 실패 |
| `not_found` | 404 | 리소스 없음 **또는 타인 소유**(1.5절), 정의되지 않은 경로·메서드 |
| `upstream_error` | 502 | 공공 API 등 외부 서비스 실패·타임아웃·응답 검증 실패 (캐시로 대체 불가할 때만) |
| `internal_error` | 500 | 예기치 못한 서버 오류(DB 오류 포함). 메시지는 고정 문구, 상세는 서버 로그에만 |

- 검사 순서: **인증(401) → 권한(403) → 입력 검증(400) → 소유자/존재(404) → 실행**. 인증 안 된 사용자에게 검증 오류 내용을 알려주지 않기 위함.
- 429(요청 과다)는 목록에 없다. 비로그인 공개 API(`/api/compare`, `/api/policies`, `/api/reports`)의 남용 방지가 필요하지만 방법·실행 환경이 미확인이므로 9절에 질문으로 남긴다.
- 중복(예: 이메일 이미 가입) 응답용 `conflict` 코드는 로그인 방식이 정해진 뒤 필요 여부 결정. [미결정]

### 1.4 인증 방식 [미결정 — 이메일/비밀번호 또는 소셜]

PRD §10 질문 4가 미해결이다. 아래는 선택지와 장단점이며 어느 쪽도 정하지 않았다.

| | 이메일/비밀번호 | 소셜 로그인 |
|---|---|---|
| 장점 | 외부 서비스 의존 없음, 시연 계정 만들기 쉬움, 흐름이 단순 | 비밀번호를 저장하지 않음(저장·재설정·무차별 대입 방어 부담 없음), 수집 개인정보가 적음 |
| 단점 | 비밀번호 해시 저장·재설정·잠금 정책을 직접 구현해야 함. 이메일(개인정보) 수집. 해시 알고리즘을 실행 환경(Worker/Node)에서 쓸 수 있는지 [검증 필요] | 제공자 앱 등록·리디렉션 URI·키 관리 필요(새 외부 서비스 도입 = 사용자 확인 사항). 제공자 장애·심사 지연 위험. 팀원 전원 시연 계정 준비 필요 |
| 공통 | 어느 쪽이든 서버가 요청에서 사용자를 식별하는 수단이 필요하다. 쿠키 세션 vs 토큰은 이것도 [미결정]. 쿠키를 쓰면 상태 변경 요청에 CSRF 방어(Origin 검사 등)가 필요하다 | |

계약에 영향을 주지 않는 부분은 지금 확정한다.
- 인증이 필요한 모든 엔드포인트는 인증 실패 시 `401 unauthorized`.
- 서버 내부에는 "현재 사용자 `{ id, role }`"만 전달한다. 로그인 수단이 바뀌어도 나머지 엔드포인트는 바뀌지 않는다.
- 로그인 실패 메시지는 계정 존재 여부를 알려주지 않는다(`unauthorized`, 동일 문구).

로그인 수단 자체의 엔드포인트는 방식 확정 후 §2.1에서 확정한다.

### 1.5 소유자 검사 규칙 [PRD §3, FR-B3]

1. `/api/plans/:id/**` 는 항상 `plan.user_id = 현재 사용자` 조건을 **쿼리 자체에** 넣어 조회한다(조회 후 비교하는 2단계 방식 금지 — 경합·누락 방지).
2. 계획이 없거나 **타인 소유이면 동일하게 `404 not_found`**. 이유: 403으로 응답하면 해당 ID가 존재한다는 사실이 새어나감. (FR-B3 수용 기준은 "403/404" 중 허용 — 404로 통일하는 것은 [제안])
3. 하위 리소스(`tasks/:taskId`)는 부모 계획 소유 확인 후, 하위 리소스가 **그 계획에 속하는지**도 확인한다(다른 계획의 taskId를 넣는 우회 차단). 속하지 않으면 404.
4. 목록(`GET /api/plans`)은 항상 `user_id` 조건으로 제한. 클라이언트가 보낸 `userId` 쿼리는 허용하지 않는다(알 수 없는 필드 거부).
5. 일반 사용자 API로 타인 데이터를 반환하는 관리자용 우회 경로를 만들지 않는다. 관리자 API는 규칙·신고·수집 상태만 다루고 **사용자 계획·메모·방 데이터는 노출하지 않는다.** [제안] (최소 권한)

### 1.6 관리자 권한 [PRD FR-D1]

- `users.role = 'admin'` 으로 판단한다. 요청마다 DB에서 현재 role을 읽는다(토큰에 role을 넣더라도 강등 지연을 피하기 위해 DB 값을 최종 기준으로 사용). [제안]
- `/api/admin/*` 는 미로그인 401, 일반 사용자 403.
- 관리자 승격을 위한 API는 **만들지 않는다**(자기 승격 경로 차단). 부여 방식(시드/수동 SQL)은 PRD §10 질문 7 미결 — 값(계정 식별자)을 저장소에 커밋하지 않는다.
- 관리자 변경 이력: `rules.updated_by`, `rules.updated_at`, `error_reports.handled_by` 에 기록.

### 1.7 보안·개인정보 공통 [PRD §1.4, §3]

- 수집하지 않는 것: 주민등록번호, 계좌, 증빙서류. 어떤 요청 스키마·테이블에도 해당 필드가 없다. 업무 `memo`·신고 `message`는 자유 텍스트라 사용자가 입력해 버릴 수 있으므로, 입력창 안내 문구(DESIGN.md)와 길이 제한으로 완화하고, **memo·message 본문은 로그에 남기지 않는다.**
- 로그에는 requestId, 경로, 상태 코드, 사용자 ID(내부)만. 요청 본문, 이메일, 비밀번호, 토큰, API 키 금지.
- 외부 키·DB 접속 정보는 환경변수로만. 저장소에는 값 없는 `.env.example`만 (team-project/CLAUDE.md §3). 변수 이름은 구현 시 정하고 `.env.example`에 동시에 반영한다.
- 모든 SQL은 바인딩 파라미터 사용(문자열 이어붙이기 금지).
- 사용자에게 다시 보여 주는 문자열(메모, 규칙 이유 등)은 텍스트로만 렌더링한다(HTML 허용 안 함). 출처 URL은 `https://` 스킴만 저장·응답한다(`javascript:` 등 차단).

---

## 2. 엔드포인트 계약

요약표 (PRD §6.3 전체 + 추가)

| # | 메서드 경로 | 로그인 | 출처 | 대응 FR |
|---|---|---|---|---|
| 1 | `POST /api/compare` | 불필요 | PRD | A1 A2 A3 A4 A5 A6 A7 |
| 2 | `POST /api/plans` | 필요(소유자) | PRD | B3 (A1 저장) |
| 3 | `GET /api/plans` | 필요(소유자) | PRD | B3 B4(진행률) |
| 4 | `GET /api/plans/:id` | 필요(소유자) | PRD | B3 B4 A4 |
| 5 | `PATCH /api/plans/:id/tasks/:taskId` | 필요(소유자) | PRD | B4 |
| 6 | `GET /api/policies` | 불필요 | PRD | A5 |
| 9 | `GET /api/admin/rules` | 관리자 | PRD | D1 D2 |
| 10 | `PUT /api/admin/rules/:id` | 관리자 | PRD 변경 [제안] | D1 D2 |
| 11 | `GET /api/admin/reports` | 관리자 | PRD | D1 D4 |
| 12 | `GET /api/events` (SSE) | 불필요 | PRD | D3 |
| 13 | `GET /api/me` | 불필요(결과로 구분) | 추가 | B2 |
| 14 | `POST /api/auth/logout` | 필요 | 추가 | B2 |
| 15 | 로그인 수단 엔드포인트 | — | 추가 [미결정] | B2 |
| 16 | `GET /api/options` | 불필요 | 추가 | A1 C1 |
| 17 | `POST /api/reports` | 선택 | 추가 | D4 |
| 18 | `PATCH /api/admin/reports/:id` | 관리자 | 추가 | D4 |
| 19 | `GET /api/admin/policy-status` | 관리자 | 추가 | D4 |
| 20 | `POST /api/admin/rules` | 관리자 | 추가 | D2 |
| 21 | `DELETE /api/plans/:id` | 필요(소유자) | 추가 [제안, 선택] | B3 (개인정보 최소화) |

### 2.0 공통 입력 타입

**CompareInput** (compare·plans 생성에서 공용)

| 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| `moveDate` | string `YYYY-MM-DD` | 필수 | 실존하는 날짜. 상한: 오늘(KST)+730일 이하 [임시값], 초과 시 `out_of_range` 오류. **과거 날짜는 거부하지 않는다(팀 결정: 경고 후 허용)** — 200으로 처리하고 응답 `warnings[]`에 `past_date`(오늘 이전), 365일 초과 과거면 추가로 `far_past` [임시값]를 담는다. 하한 오류는 없다 (FR-A1 "과거 이사일" 처리, DESIGN.md 3.3절·F7과 일치) |
| `before.regionCode` | string | 필수 | `GET /api/options`의 `regions[].code` 중 하나. 아니면 `unsupported_region` (FR-A1 "미지원 지역") |
| `before.householdType` | string enum | 필수 | `single`, `couple`, `with_children`, `roommates`, `other` [임시값 — 값 목록 팀 확정 필요] |
| `before.housingType` | string enum | 필수 | `jeonse`, `monthly_rent`, `owned`, `dormitory`, `family_home`, `other` [임시값] |
| `after.regionCode` | string | 필수 | 위와 동일 |
| `after.householdType` | string enum | 필수 | 위와 동일 |
| `after.housingType` | string enum | 필수 | 위와 동일 |
| `age` | integer | 선택 | 15~120 [임시값]. FR-A5 "연령" 필터용. 없으면 연령 조건은 "추가 확인"으로 처리. PRD §2 FR-A1 입력 목록에 없으므로 [제안] |

- 지역 코드 체계(시/도 단위인지 시/군/구까지인지, 코드 규격)는 [미결정]. 계약은 불투명 문자열로 취급한다.
- 주민번호·계좌·증빙 관련 필드 없음.

### 2.1 인증 관련 (추가)

**13. `GET /api/me`** — 로그인 필요: 아니오 (FR-B2)
- 근거: 비회원 미리보기와 로그인 상태를 화면이 구분해야 함(헤더, 저장 버튼 로그인 유도). 비로그인은 오류가 아니므로 401이 아니라 200 + `null` [제안].
- 200 로그인: `{ "data": { "user": { "id": "usr_..", "displayName": "..", "isAdmin": false } } }`
- 200 비로그인: `{ "data": { "user": null } }`
- 이메일 등 불필요한 개인정보는 응답에 넣지 않는다.

**14. `POST /api/auth/logout`** — 로그인 필요 (FR-B2)
- 204. 이미 로그아웃 상태여도 204(멱등). 세션/토큰 무효화 방법은 §1.4 결정에 따름.

**15. 로그인 수단 엔드포인트** [미결정] — 방식 확정 전에는 경로·본문을 정하지 않는다. 참고용 후보:
- 이메일/비밀번호: 가입·로그인 2개. 실패는 계정 존재 여부를 숨기는 단일 `unauthorized`. 입력 검증 제약(비밀번호 최소 길이 등)과 재설정 흐름(범위 포함 여부)은 팀 결정.
- 소셜: 시작(리디렉션)·콜백 2개. `state` 검증, 콜백 실패는 `upstream_error` 또는 `unauthorized`.
- 로그인 성공 후 FR-B2 "저장 시에만 로그인 유도": 비회원 입력값은 화면(클라이언트)이 보관했다가 로그인 후 `POST /api/plans`로 보낸다. 서버는 비회원 입력을 저장하지 않는다. [제안]

### 2.2 `GET /api/options` — 로그인 불필요 (FR-A1) [추가]
- 근거: 지원 지역 목록·열거형 라벨을 서버와 클라이언트가 **같은 값**으로 쓰기 위함. (정적 상수를 `packages/shared`에 두는 방식도 가능 — 팀 선택. 엔드포인트가 필요 없으면 제거)
- 200:
```json
{ "data": {
  "regions": [ { "code": "R_SEOUL", "name": "서울" } ],
  "householdTypes": [ { "code": "single", "label": "1인 가구" } ],
  "housingTypes": [ { "code": "monthly_rent", "label": "월세" } ]
} }
```
- 에러: `internal_error`만.

### 2.3 `POST /api/compare` — 로그인 불필요 (FR-A1~A7)
입력 → 변경 요약·체크리스트·정책 후보. **저장하지 않는 읽기 전용 연산이며 멱등**(같은 입력 → 같은 결과. 단 규칙·정책 데이터 변경 시 달라짐).

요청: `CompareInput` (2.0절).
```json
{ "moveDate": "2027-02-20",
  "before": { "regionCode": "R_BUSAN", "householdType": "single", "housingType": "family_home" },
  "after":  { "regionCode": "R_SEOUL", "householdType": "single", "housingType": "monthly_rent" },
  "age": 23 }
```

200 응답:
```json
{ "data": {
  "summary": {
    "moveDate": "2027-02-20",
    "changes": [
      { "field": "regionCode",    "before": "R_BUSAN",    "after": "R_SEOUL",      "changed": true },
      { "field": "householdType", "before": "single",     "after": "single",       "changed": false },
      { "field": "housingType",   "before": "family_home","after": "monthly_rent", "changed": true }
    ]
  },
  "warnings": [],
  "checklist": [
    { "ruleId": "rule_example_1", "category": "task", "overdue": false,
      "title": "(예시) 주소 변경 관련 업무",
      "reason": "이전·이후 지역이 달라서 표시됩니다.",
      "deadline": { "type": "days_after_move", "days": 14, "dueDate": "2027-03-06", "note": null },
      "sourceName": "(공식 기관명)", "sourceUrl": "https://example.go.kr/...", "reviewedAt": "2026-12-01",
      "state": "applicable", "missingFields": [] },
    { "ruleId": "rule_example_2", "category": "task", "overdue": false, "title": "(예시) 청년 대상 확인 업무",
      "reason": "연령을 입력하면 해당 여부를 알 수 있습니다.",
      "deadline": { "type": "none", "days": null, "dueDate": null, "note": "기한 확인 필요" },
      "sourceName": "(공식 기관명)", "sourceUrl": "https://example.go.kr/...", "reviewedAt": "2026-12-01",
      "state": "needs_check", "missingFields": ["age"] }
  ],
  "policies": {
    "status": "ok",
    "fetchedAt": "2026-12-03T01:00:00Z",
    "stale": false,
    "items": [ ]
  },
  "regionInfo": null
}, "meta": { "ruleCount": 13 } }
```
- `summary.changes`: 항상 4개 조건(지역·가구 구성·주거 형태 3종 + 이사일)의 전/후. 이사일은 전/후 대비가 없어 `moveDate`를 별도로 반환(FR-A2 "4개 조건"의 화면 표시는 DESIGN.md 소관). `changed`는 단순 불일치 비교.
- `checklist[]`: 규칙 엔진 결과(4절). `state`: `applicable` | `needs_check`. 조건이 거짓인 규칙은 반환하지 않는다. 입력 부족(조건 평가 결과 unknown)은 `needs_check` + `missingFields` (FR-A3). 정렬은 `sort_order`.
- 모든 항목은 `sourceName`·`sourceUrl`·`reviewedAt`을 가진다(FR-A4: 규칙 100%). DB에서 NOT NULL로 강제.
- `deadline.type`: `none` | `days_after_move` | `days_before_move` | `fixed_text`. `dueDate`는 `moveDate ± days`(달력일)를 서버가 계산. 공식 출처로 **확인되지 않은 기한은 지어내지 않고** `none` + `note`로 표시(FR-A4 "확인된 기한").
- `warnings[]`: 요청은 유효하지만 사용자에게 알릴 사항. 항목 `{ "code": "past_date" | "far_past" }`(문구는 DESIGN.md가 code 기준으로 정함). 경고가 있어도 HTTP 200이며 결과는 정상 반환.
- `checklist[].overdue`: `deadline.dueDate`가 있고 오늘(KST)보다 이전이면 `true`, 아니면 `false`(기한 없음 포함). 화면의 '기한 경과' 배지 근거 (DESIGN.md 3.3절).
- `category`: `task` | `benefit_recheck` (FR-A6 기존 혜택 재확인 항목을 규칙의 한 종류로 취급 — 별도 엔드포인트 불필요. [제안])
- `policies`: 공공 API 결과. **실패해도 compare는 200**이며 이 블록만 저하(PRD §3 신뢰성). `status`: `ok` | `empty` | `unavailable`. `unavailable`이면 `items: []`. `stale: true`면 만료된 캐시를 대신 반환한 것. 항목 구조는 2.5절(`GET /api/policies`)과 동일.
  - **v0.3:** `items`에는 상위 `LIMITS.policyPreview`(5건 [임시값])만 담고, 조건에 맞는 전체 건수를 `total`(number)로 함께 준다(필드 추가, 기존 필드 변경 없음). 나머지는 `GET /api/policies?offset=…&limit=…`로 더 불러온다.
  - 정렬: 대상 지역이 좁은 정책부터(이사 후 지역만 대상 → 몇 개 지역 → 전국), 같은 순위는 제목순. `GET /api/policies`도 같은 순서.
- `regionInfo`: FR-A7(P1). 이후 지역의 정착 정보 `{ title, body, sourceName, sourceUrl, reviewedAt }` 또는 데이터 없으면 `null`. 저장 테이블은 3절 `region_infos` [제안, P1].

에러:
| 케이스 | 응답 |
|---|---|
| 필수값 누락, 형식 오류, 이사일 상한 초과, 미지원 지역, 알 수 없는 필드, 열거형 아님 (과거 이사일은 오류 아님 → `warnings[]`) | 400 `validation_error` + `fields[]`(모든 오류를 한 번에) |
| D1 오류 등 | 500 `internal_error` |
| 공공 API 실패 | **오류 아님** — `policies.status = "unavailable"` |

### 2.4 계획 저장·조회

**2. `POST /api/plans`** — 로그인 필요 (FR-B3)
- 요청: `{ "title"?: string(1~40), "input": CompareInput }` + 선택 헤더 `Idempotency-Key`(1~64자 `[A-Za-z0-9_-]`). 클라이언트가 보낸 체크리스트는 받지 않는다. 서버가 규칙을 평가해 `plan_tasks`를 생성한다(상태 `todo`).
- 멱등성: 같은 `(사용자, Idempotency-Key)`의 재시도는 새로 만들지 않고 처음 만든 계획을 `200`으로 반환 [제안]. 이유: 모바일 재시도로 중복 계획 방지. 헤더가 없으면 중복 방지 없음.
- 201 응답: 4번(`GET /api/plans/:id`)의 `data`와 동일.
- 에러: 401 `unauthorized`, 400 `validation_error`(CompareInput 규칙 + `title`).
- 사용자당 계획 개수 상한은 정하지 않았다(9절 질문).
- 저장 후 규칙이 추가돼도 기존 계획에 `plan_tasks`는 자동 추가하지 않는다(v1). 재평가가 필요하면 9절 질문.

**3. `GET /api/plans`** — 로그인 필요 (FR-B3, FR-B4)
- 쿼리: `limit` 1~50(기본 20), `offset` ≥0(기본 0). 그 외 쿼리는 거부.
- 200:
```json
{ "data": [ { "id": "pln_..", "title": "서울 이사", "moveDate": "2027-02-20",
    "afterRegionCode": "R_SEOUL", "progress": { "total": 12, "done": 3, "hold": 1, "notApplicable": 2, "percent": 30 },
    "createdAt": "2026-12-03T05:00:00Z", "updatedAt": "2026-12-03T05:10:00Z" } ],
  "meta": { "total": 1, "limit": 20, "offset": 0 } }
```
- 진행률: `percent = round(done / (total - notApplicable) * 100)`; 분모가 0이면 0. `hold`는 미완료로 계산. [제안]
- 정렬: `created_at` 내림차순. 에러: 401, 400.

**4. `GET /api/plans/:id`** — 로그인 필요 (FR-B3, B4, A4)
- 200:
```json
{ "data": { "id": "pln_..", "title": "서울 이사",
  "input": { "moveDate": "2027-02-20", "before": { }, "after": { }, "age": 23 },
  "summary": { "changes": [ ] },
  "tasks": [ { "id": "tsk_..", "ruleId": "rule_example_1", "title": "..", "reason": "..",
      "deadline": { "type": "days_after_move", "days": 14, "dueDate": "2027-03-06", "note": null },
      "sourceName": "..", "sourceUrl": "https://..", "reviewedAt": "2026-12-01",
      "checkState": "applicable", "status": "todo", "memo": null,
      "ruleUpdated": false, "updatedAt": "2026-12-03T05:00:00Z" } ],
  "progress": { "total": 12, "done": 3, "hold": 1, "notApplicable": 2, "percent": 30 },
  "createdAt": "2026-12-03T05:00:00Z", "updatedAt": "2026-12-03T05:10:00Z" } }
```
- `tasks[]`의 제목·이유·출처·검토일은 **현재 `rules` 값을 조인**해 반환(관리자가 수정하면 반영 — FR-D2/D3). 사용자 상태(`status`, `memo`)는 `plan_tasks`에 보관되어 규칙이 바뀌어도 유지(FR-D3).
- `ruleUpdated`: `rules.version > plan_tasks.rule_version_seen`이면 true (규칙이 바뀐 뒤 사용자가 아직 재확인하지 않음). 해당 업무에 PATCH가 성공하면 `rule_version_seen`을 현재 버전으로 갱신. [제안] (FR-D3 "변경 사항 재확인 가능")
- 비활성(`is_active=0`)이 된 규칙의 업무도 계속 반환하되 `ruleInactive: true`를 추가한다. [제안] (사용자의 완료 기록이 사라지지 않도록)
- 에러: 401, 404(없음/타인).

**5. `PATCH /api/plans/:id/tasks/:taskId`** — 로그인 필요 (FR-B4)
- 요청: `{ "status"?: "todo"|"done"|"hold"|"not_applicable", "memo"?: string|null }`. 최소 한 필드 필수. `memo` 최대 500자(공백만이면 null 처리) [임시값]. 그 외 필드 거부(`ruleId` 변경 불가 등).
- 멱등: 같은 값으로 재전송해도 결과 동일.
- 200: `{ "data": { "task": { /* 4번 tasks[] 항목 */ }, "progress": { } } }`
- 에러: 401, 400(빈 본문, 열거형 아님, memo 길이 초과), 404(계획/업무 없음·타인·계획에 속하지 않음).
- 새로고침 후 유지(FR-B4): 서버 저장이 기준이므로 GET 4번이 같은 값을 반환.

**21. `DELETE /api/plans/:id`** — 로그인 필요 (선택, [제안])
- 근거: 개인정보처리방침(FR-B5)에 삭제 방법을 적게 될 가능성이 높고, 수집 최소화 원칙(PRD §1.4)과 맞음. 필요 없다고 팀이 판단하면 제거. 삭제 시 `plan_tasks`·`rooms` 하위 데이터도 함께 삭제. 204, 에러 401/404. 계정 삭제는 로그인 방식 결정 후 논의.

### 2.5 `GET /api/policies` — 로그인 불필요 (FR-A5)
- 쿼리: `regionCode`(선택, options 목록 중 하나), `age`(선택, 15~120), `q`(선택, 최대 50자), `limit` 1~50(기본 20), `offset`.
- 서버가 공공 API(어댑터, 6절)를 호출하거나 캐시를 읽음. 클라이언트가 외부 API를 직접 호출하지 않는다(키 노출 방지).
- 200:
```json
{ "data": [ { "id": "pol_..", "title": "(정책명)", "summary": "(요약 텍스트)", "agency": "(기관명)",
    "applyUrl": "https://공식-신청처", "sourceName": "(공공 API 이름)", "collectedAt": "2026-12-03T01:00:00Z",
    "matchBasis": { "region": "match", "age": "unknown" } } ],
  "meta": { "total": 1, "limit": 20, "offset": 0, "fetchedAt": "2026-12-03T01:00:00Z", "stale": false } }
```
- **자격 확정을 뜻하는 필드(`eligible`, `qualified` 등)를 만들지 않는다.** 항목은 항상 "후보"이며 `matchBasis`(`match`|`unknown`)로 어떤 조건이 확인됐는지만 보여 준다. "후보"·"공식 기관에서 확인" 문구는 UI 고정 문구(PRD §9).
- `applyUrl`은 공식 신청처 `https` URL만. 없으면 항목을 응답에서 제외(FR-A5 수용 기준).
- 에러: 400, 502 `upstream_error`(**실시간 호출 실패이고 쓸 수 있는 캐시가 전혀 없을 때만**; 만료 캐시가 있으면 200 + `meta.stale=true`). 502일 때 `retryable: true`.

### 2.7 관리자 (FR-D1, D2, D4) — 모든 엔드포인트: 401(미로그인) / 403(일반 사용자)

**9. `GET /api/admin/rules`**
- 쿼리: `includeInactive`(`true`/`false`, 기본 `true`), `limit` 1~100(기본 50), `offset`.
- 200: `{ "data": [ Rule ], "meta": { total, limit, offset } }`

`Rule`:
```json
{ "id": "rule_example_1", "title": "..", "reason": "..", "category": "task",
  "condition": { "field": "regionCode", "op": "changed" },
  "deadline": { "type": "days_after_move", "days": 14, "note": null },
  "sourceName": "..", "sourceUrl": "https://..", "reviewedAt": "2026-12-03",
  "isActive": true, "sortOrder": 10, "version": 3, "updatedAt": "2026-12-03T05:00:00Z", "updatedBy": "usr_.." }
```

**10. `PUT /api/admin/rules/:id`** — 규칙 수정(FR-D2)
- PRD 초안은 `GET/PUT /api/admin/rules`(컬렉션)였으나, 컬렉션 전체 교체 PUT은 (1) 관리자 두 명이 동시에 쓰면 서로의 수정을 덮어쓰고 (2) 목록에서 빠진 규칙이 `plan_tasks`의 참조를 끊을 수 있어 **개별 PUT**으로 바꿀 것을 제안한다. [제안 — PRD API 초안 변경이므로 팀 확인 필요]
- 요청(전체 교체, 모든 필드 필수): `title` 1~60자, `reason` 1~300자(공백만 불가), `category`, `condition`(4절 스키마 검증), `deadline`(`type`; `days`는 `days_after_move`/`days_before_move`일 때 integer 0~3650 필수·그 외 null; `note` ≤ 200자), `sourceName` 1~60자, `sourceUrl`(**`https://`만**, ≤ 500자), `isActive`, `sortOrder` integer.
- **`reviewedAt`, `version`, `updatedAt`, `updatedBy`는 요청으로 받지 않는다**(보내면 `unknown_field`). 서버가 `reviewedAt = 오늘(KST)`, `version = version + 1`로 갱신한다(FR-D2 "수정 후 검토일 갱신"). 같은 값으로 저장해도 검토일이 갱신된다(재확인 행위로 간주). [제안]
- 규칙은 삭제하지 않는다. 비활성화(`isActive=false`)만 가능(plan_tasks 참조 보존).
- 성공 시 SSE `rules_updated` 이벤트 발행(12번).
- 200: `{ "data": Rule }`. 에러: 401, 403, 400(`condition` 오류는 `fields[].code = "invalid_condition"`, 위치 경로 포함), 404(없는 id).

**20. `POST /api/admin/rules`** — 규칙 신규 생성 [추가]
- 근거: 개별 PUT은 "있는 규칙 수정"이므로 규칙 12~15개를 관리자 화면에서 추가할 수단이 필요. 시드 SQL로만 넣는다면 제거 가능(9절). 요청은 10번과 같고 `id`(`^rule_[a-z0-9_]{1,40}$`)를 본문으로 받는다. 201. `id` 중복 시 `validation_error`(`fields[].code = "invalid_format"` 등 팀이 정하는 코드 — `conflict` 도입 여부와 함께 9절).

**11. `GET /api/admin/reports`** — 오류 신고 목록 (FR-D4)
- 쿼리: `status`(`received`|`in_review`|`resolved`|`rejected`, 선택), `limit`, `offset`.
- 200: `{ "data": [ { "id": "rpt_..", "targetType": "rule", "targetId": "rule_example_1", "message": "...", "status": "received", "adminNote": null, "createdAt": "..", "updatedAt": ".." } ], "meta": {..} }`
- 신고자 식별 정보(user_id, 이메일)는 응답에 넣지 않는다. [제안]

**18. `PATCH /api/admin/reports/:id`** — 신고 처리 상태 변경 [추가]
- 근거: FR-D4 "신고 목록과 처리 상태 확인"에서 상태를 바꿀 수단이 PRD API 초안에 없음.
- 요청: `{ "status"?: "...", "adminNote"?: string|null(≤500) }` 최소 한 필드. 200 `{ "data": Report }`. 에러 401/403/400/404.

**19. `GET /api/admin/policy-status`** — 정책 수집 상태 (FR-D4) [추가]
- 근거: FR-D4 "정책 수집 상태 표시"를 위한 읽기 엔드포인트가 PRD 초안에 없음.
- 200:
```json
{ "data": { "sources": [ { "sourceKey": "policy_main", "lastAttemptAt": "2026-12-03T01:00:00Z",
    "lastSuccessAt": "2026-12-03T01:00:00Z", "lastStatus": "ok", "lastErrorKind": null,
    "cachedItemCount": 120, "cacheExpiresAt": "2026-12-04T01:00:00Z" } ] } }
```
- `lastStatus`: `ok` | `failed` | `never`. `lastErrorKind`는 6.2절의 분류값만(외부 원문 메시지·URL·키 금지). 수동 새로고침 API는 만들지 않았다(외부 호출 남용 방지, 필요하면 9절).

### 2.8 오류 신고 접수 (FR-D4) [추가]

**17. `POST /api/reports`** — 로그인 선택
- 근거: FR-D4 "오류 신고 접수"의 접수 엔드포인트가 PRD 초안에 없음. 비회원도 미리보기 중 오류를 발견할 수 있으므로 로그인을 강제하지 않는다. 대신 남용(스팸) 위험이 있으므로 길이·형식 제한과 속도 제한이 필요(속도 제한 방법은 9절).
- 요청: `{ "targetType": "rule"|"policy"|"other", "targetId"?: string(≤40), "message": string(1~1000) }`
- 연락처(이메일·전화) 필드를 **두지 않는다**(수집 최소화).
- 로그인 상태면 `user_id`를 서버가 채운다(본문의 `userId`는 거부).
- 201: `{ "data": { "id": "rpt_..", "status": "received" } }`. 에러 400. `message` 본문은 로그에 남기지 않는다.
- 멱등성: 없음(중복 접수 가능). 소규모 서비스라 중복 허용으로 단순화. [제안]

### 2.9 `GET /api/events` — SSE, 로그인 불필요 (FR-D3)
- 응답 헤더: `Content-Type: text/event-stream`, `Cache-Control: no-cache`. 연결 유지 중 `: keep-alive` 주석 줄을 주기적으로 전송(주기 25초 [임시값]).
- 이벤트(개인정보·사용자 데이터 없음, **알림만**; 데이터는 클라이언트가 REST로 재조회):
```
event: rules_updated
data: {"ruleIds":["rule_example_1"],"at":"2026-12-03T05:00:00Z"}

event: policies_updated
data: {"fetchedAt":"2026-12-03T01:00:00Z"}
```
- 이벤트는 저장하지 않으므로 재연결 시 누락 가능 → 클라이언트는 재연결 때 한 번 재조회한다. `Last-Event-ID` 재전송은 지원하지 않는다.
- 클라이언트 동작(FR-D3): 알림 수신 → 열린 화면의 `GET /api/plans/:id` 재조회 → 사용자 `status`/`memo`는 서버 값 유지, `ruleUpdated` 표시로 변경 확인.
- 에러: 정의된 경로가 아니면 404. SSE는 연결 단위로 서버 자원을 점유한다. 연결 수 상한이 필요한지, **실행 환경(Worker/Node)에서 장시간 연결·인스턴스 간 이벤트 전달이 가능한지는 [검증 필요]**(7절). 불가 시 대안(짧은 주기 폴링 등)은 팀 결정.

---

## 3. D1(SQLite 방언) 스키마 초안

원칙
- 날짜·시각은 `TEXT`(ISO 8601). SQLite에는 별도 날짜 타입이 없다.
- 불리언은 `INTEGER` 0/1. ID는 앱이 발급하는 `TEXT`.
- 열거형은 앱(공유 스키마)에서 검증하고 DB `CHECK`는 값 목록이 자주 바뀌지 않을 것에만 건다(열거형 초안 변경 시 마이그레이션 회피). 숫자 상한(방 크기 등)도 [임시값]이라 DB에는 `> 0` 정도만 둔다.
- 외래 키는 선언하되, **D1에서 외래 키가 강제되는지는 [검증 필요]**. 강제 여부와 무관하게 앱 쿼리가 소유자·존재를 검사한다(1.5절).
- JSON 컬럼(`condition_json`, `region_codes`)의 유효성은 앱에서 검증(DB의 JSON 함수 지원 여부는 [검증 필요]이므로 CHECK에 쓰지 않음).
- 민감 개인정보(주민번호·계좌·증빙) 컬럼 없음. 이메일은 로그인 방식이 이메일/비밀번호로 정해질 때만 사용.

```sql
-- db/migrations/0001_init.sql (초안 — 어떤 DB에도 적용하지 않음)

-- 사용자. 인증 방식 미결정(PRD §10-4): 확정 후 불필요한 컬럼 제거
CREATE TABLE users (
  id               TEXT PRIMARY KEY,
  provider         TEXT NOT NULL,              -- 예: 'password' 또는 소셜 제공자 식별자 [미결정]
  provider_user_id TEXT,                       -- 소셜 사용 시 제공자 측 식별자 (password 방식이면 NULL)
  email            TEXT,                       -- 이메일/비밀번호 방식일 때만 사용. 소문자 정규화해서 저장
  password_hash    TEXT,                       -- 이메일/비밀번호 방식일 때만. 해시 알고리즘은 실행 환경 검증 후 결정
  display_name     TEXT,
  role             TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user','admin')),
  created_at       TEXT NOT NULL,
  UNIQUE (provider, provider_user_id),
  UNIQUE (email)                               -- NULL 여러 개는 허용됨(SQLite 동작)
);
-- 세션 테이블/토큰 저장은 §1.4 결정 후 추가 (쿠키 세션 + 서버 저장 방식을 택할 때)

-- 이사 계획 (입력값만 저장; 체크리스트는 plan_tasks로 별도 보관)
CREATE TABLE move_plans (
  id                    TEXT PRIMARY KEY,
  user_id               TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title                 TEXT,
  move_date             TEXT NOT NULL CHECK (length(move_date) = 10),
  before_region_code    TEXT NOT NULL,
  before_household_type TEXT NOT NULL,
  before_housing_type   TEXT NOT NULL,
  after_region_code     TEXT NOT NULL,
  after_household_type  TEXT NOT NULL,
  after_housing_type    TEXT NOT NULL,
  age                   INTEGER,               -- 선택. 정책 후보 필터용
  idempotency_key       TEXT,                  -- POST /api/plans 재시도 중복 방지
  created_at            TEXT NOT NULL,
  updated_at            TEXT NOT NULL,
  UNIQUE (user_id, idempotency_key)            -- NULL은 중복 허용
);
CREATE INDEX idx_move_plans_user_created ON move_plans (user_id, created_at DESC);

-- 업무 규칙 (DB 데이터로 관리: FR-D2). 삭제하지 않고 is_active로 비활성화
CREATE TABLE rules (
  id             TEXT PRIMARY KEY,             -- 예: 'rule_xxx'
  title          TEXT NOT NULL,
  reason         TEXT NOT NULL CHECK (length(trim(reason)) > 0),
  category       TEXT NOT NULL CHECK (category IN ('task','benefit_recheck')),
  condition_json TEXT NOT NULL,                -- 4절 스키마 (앱에서 검증)
  deadline_type  TEXT NOT NULL CHECK (deadline_type IN ('none','days_after_move','days_before_move','fixed_text')),
  deadline_days  INTEGER,
  deadline_note  TEXT,
  source_name    TEXT NOT NULL,
  source_url     TEXT NOT NULL CHECK (source_url LIKE 'https://%'),  -- FR-A4: 출처 100%
  reviewed_at    TEXT NOT NULL,                                       -- FR-A4: 검토일 100%
  is_active      INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0,1)),
  sort_order     INTEGER NOT NULL DEFAULT 0,
  version        INTEGER NOT NULL DEFAULT 1,
  updated_by     TEXT REFERENCES users(id) ON DELETE SET NULL,
  updated_at     TEXT NOT NULL
);
CREATE INDEX idx_rules_active_sort ON rules (is_active, sort_order);

-- 계획별 업무 상태·메모 (FR-B4)
CREATE TABLE plan_tasks (
  id                TEXT PRIMARY KEY,
  plan_id           TEXT NOT NULL REFERENCES move_plans(id) ON DELETE CASCADE,
  rule_id           TEXT NOT NULL REFERENCES rules(id),
  check_state       TEXT NOT NULL CHECK (check_state IN ('applicable','needs_check')),
  status            TEXT NOT NULL DEFAULT 'todo' CHECK (status IN ('todo','done','hold','not_applicable')),
  memo              TEXT CHECK (memo IS NULL OR length(memo) <= 500),
  rule_version_seen INTEGER NOT NULL,
  created_at        TEXT NOT NULL,
  updated_at        TEXT NOT NULL,
  UNIQUE (plan_id, rule_id)
);
CREATE INDEX idx_plan_tasks_plan ON plan_tasks (plan_id);

-- 공공 API 정책 후보 캐시 (6절). 원본 응답 전체는 저장하지 않고 정규화한 필드만 저장
CREATE TABLE policies (
  id           TEXT PRIMARY KEY,
  source_key   TEXT NOT NULL,                  -- 어댑터 식별자
  external_id  TEXT NOT NULL,                  -- 외부 시스템의 항목 ID
  title        TEXT NOT NULL,
  summary      TEXT,
  agency       TEXT,
  region_codes TEXT,                           -- JSON 배열 문자열. NULL = 전국/지역 제한 없음 (필터는 앱에서 수행; 건수가 커지면 재설계)
  age_min      INTEGER,
  age_max      INTEGER,
  apply_url    TEXT NOT NULL CHECK (apply_url LIKE 'https://%'),
  source_name  TEXT NOT NULL,
  collected_at TEXT NOT NULL,                  -- 수집일 (PRD §6.2)
  expires_at   TEXT NOT NULL,
  UNIQUE (source_key, external_id)
);
CREATE INDEX idx_policies_expires ON policies (source_key, expires_at);

-- 정책 수집 상태 (FR-D4)
CREATE TABLE policy_sync_status (
  source_key       TEXT PRIMARY KEY,
  last_attempt_at  TEXT,
  last_success_at  TEXT,
  last_status      TEXT NOT NULL DEFAULT 'never' CHECK (last_status IN ('ok','failed','never')),
  last_error_kind  TEXT,                       -- 6.2절 분류값만. 외부 원문 메시지 저장 금지
  cached_item_count INTEGER NOT NULL DEFAULT 0
);

-- 지역 정착 정보 (FR-A7, P1) [제안: PRD §6.2에 없던 테이블]
CREATE TABLE region_infos (
  region_code TEXT PRIMARY KEY,
  title       TEXT NOT NULL,
  body        TEXT NOT NULL,
  source_name TEXT NOT NULL,
  source_url  TEXT NOT NULL CHECK (source_url LIKE 'https://%'),
  reviewed_at TEXT NOT NULL
);

-- 기존 방맞춤 저장 데이터 보존용. 계획당 방 1개
CREATE TABLE rooms (
  id         TEXT PRIMARY KEY,
  plan_id    TEXT NOT NULL UNIQUE REFERENCES move_plans(id) ON DELETE CASCADE,
  width_cm   INTEGER NOT NULL CHECK (width_cm > 0),
  length_cm  INTEGER NOT NULL CHECK (length_cm > 0),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- 문·창문 (PRD §6.2는 rooms 컬럼으로 표기했으나 개수가 가변이라 별도 테이블로 분리 [제안])
CREATE TABLE room_openings (
  id        TEXT PRIMARY KEY,
  room_id   TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  type      TEXT NOT NULL CHECK (type IN ('door','window')),
  wall      TEXT NOT NULL CHECK (wall IN ('north','east','south','west')),
  offset_cm INTEGER NOT NULL CHECK (offset_cm >= 0),
  width_cm  INTEGER NOT NULL CHECK (width_cm > 0)
);
CREATE INDEX idx_room_openings_room ON room_openings (room_id);

CREATE TABLE furniture_items (
  id           TEXT PRIMARY KEY,
  room_id      TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  client_id    TEXT NOT NULL,
  name         TEXT NOT NULL,
  width_cm     INTEGER NOT NULL CHECK (width_cm > 0),
  depth_cm     INTEGER NOT NULL CHECK (depth_cm > 0),
  height_cm    INTEGER NOT NULL CHECK (height_cm > 0),
  x_cm         INTEGER NOT NULL,
  y_cm         INTEGER NOT NULL,
  rotation_deg INTEGER NOT NULL DEFAULT 0 CHECK (rotation_deg IN (0,90,180,270)),
  UNIQUE (room_id, client_id)
);
CREATE INDEX idx_furniture_room ON furniture_items (room_id);

-- 반입 통로 (현관·엘리베이터·방문). 계획의 방에 종속
CREATE TABLE passages (
  id        TEXT PRIMARY KEY,
  room_id   TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  type      TEXT NOT NULL CHECK (type IN ('entrance','elevator','room_door','other')),
  name      TEXT,
  width_cm  INTEGER NOT NULL CHECK (width_cm > 0),
  height_cm INTEGER CHECK (height_cm IS NULL OR height_cm > 0)
);
CREATE INDEX idx_passages_room ON passages (room_id);

-- 오류 신고 (FR-D4). 신고자 연락처 컬럼 없음
CREATE TABLE error_reports (
  id          TEXT PRIMARY KEY,
  user_id     TEXT REFERENCES users(id) ON DELETE SET NULL,   -- 비회원이면 NULL
  target_type TEXT NOT NULL CHECK (target_type IN ('rule','policy','other')),
  target_id   TEXT,
  message     TEXT NOT NULL CHECK (length(message) BETWEEN 1 AND 1000),
  status      TEXT NOT NULL DEFAULT 'received' CHECK (status IN ('received','in_review','resolved','rejected')),
  admin_note  TEXT,
  handled_by  TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL
);
CREATE INDEX idx_error_reports_status ON error_reports (status, created_at DESC);
```

설계 메모
- `plan_tasks`는 규칙의 복사본이 아니라 **참조 + 사용자 상태**만 갖는다(규칙 수정이 바로 반영되고 FR-D3과 자연스럽게 연결). 대신 규칙이 비활성/삭제되어도 기록이 남도록 규칙은 삭제하지 않는다.
- `policies.region_codes`를 JSON 텍스트로 둔 것은 의도적 단순화다(건수가 작다는 가정 — 공공 API 후보 미정이라 **미확인**). 건수가 많으면 지역 매핑 테이블로 정규화한다.
- 계획 삭제 시 하위 데이터는 `ON DELETE CASCADE`에 의존하므로, 외래 키 강제 여부가 확인되기 전까지는 삭제 로직이 하위 테이블을 명시적으로 지우도록 구현한다(7절 검증 항목).
- 마이그레이션 적용·롤백 절차는 D1 도구 확인 후 확정(7절). 적용은 사용자(팀) 확인 후에만.

---

## 4. 규칙(rules) 조건 JSON 스키마와 평가 방식

규칙은 **데이터**로 저장되며 서버는 코드 실행 없이 JSON을 해석만 한다(`eval`·함수 문자열 금지).

### 4.1 문법

```
Condition := Group | Leaf
Group     := { "all": [Condition, ...] }      -- AND, 1~10개
           | { "any": [Condition, ...] }      -- OR, 1~10개
           | { "not": Condition }
Leaf      := { "field": F, "op": O, "value": V? }
```

- 최대 깊이 5, 전체 노드 최대 30개 [임시값] (관리자 입력 오류·과도한 평가 방지).
- 허용 `field` (화이트리스트):

| field | 타입 | 비고 |
|---|---|---|
| `before.regionCode`, `after.regionCode` | string | |
| `before.householdType`, `after.householdType` | enum | |
| `before.housingType`, `after.housingType` | enum | |
| `age` | integer | 선택 입력 → 없으면 unknown |
| `regionCode`, `householdType`, `housingType` | (전/후 비교용) | `changed`/`unchanged` 연산에서만 사용 |

- 허용 `op`: `eq`, `neq`, `in`, `not_in`(value는 배열 1~20개), `gt`, `gte`, `lt`, `lte`(`age`만, value는 integer), `changed`, `unchanged`(value 없음).
- 이사일(`moveDate`)은 조건에 쓰지 않는다. 날짜는 `deadline`에서 상대 기한으로만 사용(v1). [제안]

### 4.2 평가: 3값 논리 (true / false / unknown)

입력이 부족한 경우를 "추가 확인"으로 표시하기 위해(FR-A3) 결과를 3값으로 평가한다.

- Leaf: 참조 필드의 값이 없으면(예: `age` 미입력) `unknown`. 있으면 비교해 `true`/`false`.
- `all`: 하나라도 `false` → `false`; 아니고 하나라도 `unknown` → `unknown`; 전부 `true` → `true`.
- `any`: 하나라도 `true` → `true`; 아니고 하나라도 `unknown` → `unknown`; 전부 `false` → `false`.
- `not`: `true`↔`false`, `unknown`은 그대로.
- 결과 매핑: `true` → `state: "applicable"`, `unknown` → `state: "needs_check"`(+ `missingFields` = 결과를 unknown으로 만든 leaf의 field 목록, 중복 제거), `false` → 목록에서 제외.
- 저장된 규칙의 JSON이 문법에 어긋나거나 모르는 field/op가 있으면(관리자 검증을 통과했더라도 버전 불일치 등): 요청을 실패시키지 않고 그 규칙을 `needs_check`로 취급하며 서버 로그에 규칙 ID만 남긴다. (한 규칙의 오류가 전체 결과를 막지 않게 함)
- 관리자 저장(10·20번) 시 문법·화이트리스트·깊이를 검증하고, 어긋나면 400 `invalid_condition`.
- 평가기는 단위 테스트로 보호한다(PRD §6.4): 최소 케이스 — 각 op, 3값 전파표, 깊이/노드 상한, 미지의 field.

### 4.3 예시 (내용은 문법 설명용 가상 규칙이며 실제 업무·기한·출처가 아니다. 실제 규칙은 공식 출처 확인 후 작성)

**예시 1 — 지역이 바뀌면 표시**
```json
{ "field": "regionCode", "op": "changed" }
```
→ `before.regionCode ≠ after.regionCode`이면 true. 두 값은 필수 입력이므로 unknown이 없다.

**예시 2 — 이후 주거가 임차이고 연령이 일정 범위일 때 (연령 미입력 시 추가 확인)**
```json
{ "all": [
  { "field": "after.housingType", "op": "in", "value": ["jeonse", "monthly_rent"] },
  { "field": "age", "op": "gte", "value": 19 },
  { "field": "age", "op": "lte", "value": 39 }
] }
```
→ 주거가 월세, 연령 미입력: `all`에 true, unknown, unknown → `unknown` → `needs_check`, `missingFields: ["age"]`. 연령 45: 세 번째가 false → 제외. (수치 19·39는 문법 예시일 뿐 근거 없는 값)

**예시 3 — 기존 혜택 재확인 (`category: "benefit_recheck"`)**
```json
{ "any": [
  { "field": "regionCode", "op": "changed" },
  { "field": "householdType", "op": "changed" },
  { "not": { "field": "after.housingType", "op": "eq", "value": "owned" } }
] }
```
→ 셋 중 하나라도 true면 표시.

---

## 6. 공공 API 연동 어댑터 인터페이스

연동할 공공 API는 후보가 정해지지 않았다(PRD §0 미확인). 이 절은 **특정 API 이름·엔드포인트·필드명을 정하지 않고**, 어떤 API가 선택되든 서버 코드가 따를 어댑터 인터페이스만 정의한다. 실제 API의 이용 조건·인증키·호출 한도·지역/연령 필터 지원 여부는 확인 후 반영한다.

> **v0.3 (2026-12-07):** 팀이 **온통청년 청년정책 API**를 채택했다. 구현은 `apps/api/src/policies/youthcenter.ts`(어댑터), `regionCodes.ts`(법정시군구코드 → 시·도). `POLICY_API_KEY`가 있으면 이 어댑터를, 없으면 스텁을 쓴다(`policies/index.ts`).
> - 전체 목록을 페이지 단위(`pageSize` 100 [임시값])로 끝까지 받는다. 지역·연령·키워드 조건은 외부로 보내지 않는다(6.3절).
> - 엔드포인트·파라미터·응답 필드 이름은 **비공식 자료 기준 [미검증]** 이다. 인증키 발급 후 실제 응답으로 확인한다. 시·도 코드 표도 서울(11) 외에는 [미검증].
> - 변환 규칙(2026-12-07 실제 응답 집계 근거): https 신청 링크가 없는 정책, 지역 코드가 하나도 변환되지 않는 정책, **신청이 끝난 정책**(신청기간 구분 마감 `0057003`, 신청기간 종료일 < 오늘(KST), 제목에 '(…접수마감)')은 제외한다. 연령은 연령제한여부 플래그가 나이 값과 일관되지 않아 쓰지 않고, 양수인 최소·최대 나이를 그대로 쓴다. 기관명은 등록 최상위 → 상위 → 주관기관 순. 문자열의 HTML 엔티티(`&amp;`, `&middot;` 등)는 푼다.
> - 실제 수집 결과(로컬, 2026-12-07): 4,000건 중 1,329건 저장, 약 24초. 부산·25세 후보 282건.

### 6.1 인터페이스 (설명용 의사 코드)

```ts
interface PolicyAdapter {
  readonly sourceKey: string;            // 'policy_main' 등 내부 식별자
  readonly sourceName: string;           // 화면 표시용 출처 이름
  search(query: PolicyQuery, opts: { timeoutMs: number; signal?: AbortSignal }): Promise<AdapterResult>;
}

interface PolicyQuery {
  regionCode?: string;   // after.regionCode
  age?: number;
  keyword?: string;
  limit: number;         // 1~50
  offset: number;
}

type AdapterResult =
  | { ok: true;  items: PolicyCandidate[]; fetchedAt: string; droppedCount: number }
  | { ok: false; error: { kind: AdapterErrorKind; retryable: boolean } };

type AdapterErrorKind =
  'timeout' | 'network' | 'http_error' | 'rate_limited' | 'auth_failed' | 'invalid_response' | 'unavailable';

interface PolicyCandidate {          // 2.5절 응답 항목의 원형 (정규화 후)
  externalId: string;
  title: string;                     // ≤ 120자
  summary: string | null;            // ≤ 500자, 텍스트만
  agency: string | null;
  regionCodes: string[] | null;      // null = 지역 제한 없음/전국. 외부 지역 표기 → 서비스 regionCode 매핑은 어댑터 책임
  ageMin: number | null;
  ageMax: number | null;
  applyUrl: string;                  // https 공식 신청처만
}
```
어댑터가 "외부 응답을 이 형태로 변환"하는 유일한 지점이며, 선택된 API마다 어댑터 파일 하나를 구현한다. (API가 지역/연령 필터를 지원하지 않으면 서버 측에서 캐시를 필터링 — 지원 여부는 [검증 필요].)

### 6.2 실패 처리
- **타임아웃**: 어댑터 호출마다 `AbortController`로 제한. 기본 2000ms [임시값] — 결과 화면 3초 목표(PRD §3)에 맞추려면 compare 경로의 외부 호출은 이보다 짧아야 하므로 실측 후 조정. compare 경로에서는 **재시도 없음**(재시도하면 3초 목표를 깨므로). 백그라운드 갱신 경로에서만 재시도 허용(최대 2회, 지수 백오프 — 값은 임시).
- **오류 분류**: 위 `AdapterErrorKind`만 상위 계층·로그·`policy_sync_status.last_error_kind`에 전달한다. 외부 응답 원문, 요청 URL(키가 쿼리에 들어갈 수 있음), 헤더는 로그·응답·DB에 남기지 않는다.
- **응답 검증(신뢰 경계)**: 외부 JSON을 그대로 쓰지 않고 항목별로 스키마 검증 → 실패 항목은 버리고 `droppedCount`에 집계. 문자열 길이 상한 적용, HTML 태그 제거(텍스트만), `applyUrl`이 `https://`가 아니면 항목 제외. 전체가 형식에 맞지 않으면 `invalid_response`.
- **상위 전파**: compare는 `policies.status = "unavailable"`로 저하(오류 아님, 체크리스트는 정상). `/api/policies`는 캐시 대체가 불가능할 때만 `502 upstream_error`.
- **서킷 브레이커**: 연속 실패가 N회면 일정 시간 외부 호출을 건너뛰고 캐시만 사용 — 선택 사항(P1). N·시간은 [임시값] 없이 필요성이 확인되면 정한다.
- **인증키**: 환경변수로만 읽음(이름은 구현 시 정해 `.env.example`에 키 이름만 추가). 코드·로그·응답·테스트 픽스처에 값 금지. 서버에서만 호출.

### 6.3 캐시
- 읽기 경로: ① 신선한 캐시(`expires_at > now`)가 있으면 반환 → ② 없으면 어댑터 호출 후 `policies` 업서트·`policy_sync_status` 갱신 → ③ 호출 실패 시 만료된 캐시라도 있으면 반환(`stale: true`) → ④ 그것도 없으면 `unavailable`/502.
- **v0.3 백그라운드 수집:** 온통청년 전체 목록(약 4,000건, 100건씩 약 40회 호출)은 요청 제한 시간(`POLICY_TIMEOUT_MS` 2초) 안에 받을 수 없다. 그래서 Worker에서는 ②를 **응답 뒤(`waitUntil`)** 로 미루고, 그 요청에는 지금 있는 캐시로 바로 답한다(만료 캐시면 `stale: true`, 캐시가 없으면 `unavailable`). 처음 한 번은 "불러오지 못했어요"가 나오고, 수집이 끝난 뒤 [다시 불러오기]나 다음 요청부터 정책이 보인다.
  - 수집 제한 시간 `POLICY_SYNC_TIMEOUT_MS` 60초, 수집 시작 후 5분(`POLICY_SYNC_COOLDOWN_MS`) 안에는 다시 시작하지 않는다(실패 시 요청마다 외부 호출 방지). 모두 [임시값].
  - 저장은 100건씩 나눠 batch로 넣는다(D1 batch 한도 [검증 필요]).
  - [검증 필요] 배포 환경의 `waitUntil` 지속 시간 한도와 요청당 외부 호출(subrequest) 수 한도가 약 40회 호출을 허용하는지. 부족하면 예약 실행(Cron Trigger)으로 바꾼다.
- TTL: 외부 데이터 갱신 주기가 미확인이라 24시간 [임시값].
- 캐시 키: `source_key` + `external_id`(항목 단위). 필터링은 DB/앱에서 수행해 같은 외부 호출이 여러 사용자 요청에 재사용되도록 한다.
- **외부 호출에는 조건(지역·연령·키워드)을 붙이지 않고 전체 목록을 받는다**(최대 `POLICY_FETCH_LIMIT`건 [임시값]). 캐시가 `source_key` 하나로 공유되므로, 조건을 붙여 받으면 첫 조회 조건의 결과만 캐시에 남아 다른 지역 조회가 0건이 된다(2026-12-07 검증에서 발견·수정, 회귀 테스트 `apps/api/test/policies-cache.test.ts`). 사용자 정보도 외부로 나가지 않는다. 실제 API의 페이지 크기·호출 한도는 미확인이라, 어댑터가 여러 페이지를 받아야 하는지는 연동 시 확인한다.
- 동시 만료 시 같은 호출이 중복 발생할 수 있음(스탬피드). 소규모 시연 범위에서는 허용하고, 문제가 확인되면 대응한다.
- 갱신 완료 시 SSE `policies_updated` 발행(2.9절).

---

## 7. D1 접속 방식 — 옵션과 검증 필요 사항

> **v0.2 결정: 옵션 A(Worker 바인딩)로 구현됨.** 옵션 B(별도 Node 서버)는 검증하지 않았고 채택하지 않았다. 아래 표와 검증 목록은 결정 당시 기록이며, 원격 D1에서의 트랜잭션·외래 키·한도 등은 여전히 미검증이다.

PRD §0·§9: Node.js 서버에서 D1에 접근하는 방식이 **미확인**이다. 아래 두 옵션을 비교만 하며, 선택은 PoC(12월 초) 결과와 팀 확인 후 한다. 이 절의 어떤 D1 동작도 사실로 단정하지 않는다.

| | 옵션 A: Worker 바인딩 | 옵션 B: 별도 Node 서버 |
|---|---|---|
| 개념 | API를 Cloudflare Worker로 실행하고 D1을 바인딩으로 접근(계획서가 우선 검토한다고 기재) | `apps/api`를 일반 Node.js 서버로 실행하고 외부에서 D1에 접속 |
| 장점(추론) | D1과 같은 플랫폼이라 접속 경로가 단순할 것으로 예상 | PRD 스택 문구("Node.js API")와 일치, 로컬 개발이 익숙한 Node 방식 |
| 위험(추론) | 런타임이 Node와 달라 사용 가능한 API·라이브러리가 제한될 수 있음, SSE·해시 알고리즘·`AbortController` 등 호환 확인 필요 | Node에서 D1에 접근하는 공식 경로가 있는지, 지연·호출 한도·인증 방식이 어떤지 불명 |
| 필요한 확인 | 아래 검증 목록 | 아래 검증 목록 + 접속 자격 증명 관리 방식 |

**검증 필요 목록** (공식 Cloudflare D1 문서와 PoC 실행으로 확인한 뒤에만 이 문서에 사실로 기록한다. 현재는 모두 미확인)
1. Node.js(옵션 B)에서 D1에 접근하는 공식 방법의 존재 여부·인증 방식·지연·요청 한도
2. 여러 문장을 원자적으로 실행하는 방법과 트랜잭션 의미(계획+업무 생성, 규칙 수정+버전 증가에 필요)
3. 외래 키 제약의 강제 여부와 `ON DELETE CASCADE` 동작
4. 지원되는 SQLite 함수(JSON 등)와 문법 제약, 쿼리/바인딩 개수·행 크기 등 한도
5. 로컬 개발·테스트 방법(실제 D1 대신 로컬 에뮬레이션 사용 가능 여부)과 마이그레이션 적용·롤백 도구·절차
6. 옵션 A에서: 장시간 SSE 연결 유지, 인스턴스 간 이벤트 전달 방식, 이 프로젝트의 비밀값 관리 방식
7. 비밀번호 해시(이메일/비밀번호 선택 시)·UUID 생성이 실행 환경에서 가능한지
8. 무료/유료 플랜 한도(저장 용량, 일일 읽기·쓰기 건수) — 새 유료 플랜 도입은 사용자 확인 사항

**옵션과 무관하게 지금 확정하는 것**: API 코드는 D1을 직접 호출하지 않고 얇은 데이터 접근 계층(`all`/`first`/`run`/`batch` 정도의 메서드)을 거친다. 옵션이 바뀌어도 라우트·계약·SQL 초안을 유지하기 위함이며, 계층을 얇게 유지하고 확장성을 위한 추가 추상화는 만들지 않는다.

---

## 8. FR ID → 엔드포인트/테이블 대응표

(# = 2절 요약표의 번호. "클라이언트"는 서버 계약이 없고 화면에서 구현되는 부분)

| FR | 엔드포인트 | 테이블 | 비고 |
|---|---|---|---|
| FR-A1 | `POST /api/compare`(#1), `GET /api/options`(#16), `POST /api/plans`(#2, 저장) | `move_plans`(저장 시) | 비회원 사용 가능. 필수값·미지원 지역 검증, 과거 이사일은 경고 후 허용으로 정의(2.0절) |
| FR-A2 | `POST /api/compare`(#1) `summary.changes`, `GET /api/plans/:id`(#4) `summary` | — (입력에서 계산) | 전/후 비교는 서버가 계산해 반환 |
| FR-A3 | `POST /api/compare`(#1) `checklist`, `POST /api/plans`(#2) | `rules`, `plan_tasks` | 3값 평가, `needs_check`(4절) |
| FR-A4 | `POST /api/compare`(#1), `GET /api/plans/:id`(#4) 의 `reason/deadline/sourceUrl/reviewedAt` | `rules`(NOT NULL·`https` CHECK) | 규칙 100%가 출처·검토일 보유 |
| FR-A5 | `GET /api/policies`(#6), `POST /api/compare`(#1) `policies` | `policies`, `policy_sync_status` | 어댑터·캐시(6절). 자격 확정 필드 없음 |
| FR-A6 | `POST /api/compare`(#1) 의 `category: "benefit_recheck"` 항목 | `rules`(category) | 규칙의 한 종류로 처리 [제안] |
| FR-A7 | `POST /api/compare`(#1) `regionInfo` | `region_infos` | P1 [제안] |
| FR-B1 | (서버 계약 없음) | — | 클라이언트 전용. 공통 UI는 `GET /api/me`(#13)로 로그인 상태만 사용 |
| FR-B2 | `GET /api/me`(#13), `POST /api/auth/logout`(#14), 로그인 수단(#15 [미결정]) | `users` | 비회원은 `compare`·`policies`·방 판정(클라이언트)만 사용 |
| FR-B3 | `POST /api/plans`(#2), `GET /api/plans`(#3), `GET /api/plans/:id`(#4), `DELETE /api/plans/:id`(#21, 선택) | `move_plans`, `plan_tasks` | 소유자 검사 1.5절, 타인 계획 404 |
| FR-B4 | `PATCH /api/plans/:id/tasks/:taskId`(#5), `GET /api/plans`(#3)·`/:id`(#4) 의 `progress` | `plan_tasks` | 상태·메모 서버 저장 → 새로고침 후 유지 |
| FR-B5 | (엔드포인트 없음 — 정적 페이지) | — | 의뢰에 따라 제외. 삭제 방법을 방침에 적을 경우 #21과 연계 |
| FR-D1 | `/api/admin/*` 전체(#9, #10, #11, #18, #19, #20) | `users.role` | 401/403 분리, 1.6절 |
| FR-D2 | `GET /api/admin/rules`(#9), `PUT /api/admin/rules/:id`(#10), `POST /api/admin/rules`(#20) | `rules` | 수정 시 `reviewed_at`·`version` 서버 갱신 |
| FR-D3 | `GET /api/events`(#12) + 재조회용 `GET /api/plans/:id`(#4) | `rules.version`, `plan_tasks.rule_version_seen` | 사용자 상태 유지, `ruleUpdated` 표시. 실행 환경 검증 필요(7절) |
| FR-D4 | `POST /api/reports`(#17), `GET /api/admin/reports`(#11), `PATCH /api/admin/reports/:id`(#18), `GET /api/admin/policy-status`(#19) | `error_reports`, `policy_sync_status` | 신고 접수·처리 상태·수집 상태 |

PRD §6.3의 이사 어시스트 API 대응: `POST /api/compare`→#1, `POST/GET /api/plans`→#2·#3, `GET /api/plans/:id`→#4, `PATCH .../tasks/:taskId`→#5, `GET /api/policies`→#6, `GET/PUT /api/admin/rules`→#9·#10(개별 PUT으로 변경 [제안]), `GET /api/admin/reports`→#11, `GET /api/events`→#12.

---

## 9. 팀 확인이 필요한 항목

1. 로그인 방식(PRD §10-4) — 1.4절 선택지. 새 외부 서비스(소셜) 도입은 되돌리기 어려운 결정.
2. `PUT /api/admin/rules` 를 컬렉션 PUT에서 `PUT /api/admin/rules/:id`(+ `POST`)로 바꾸는 것(PRD API 초안 변경) 동의 여부.
3. 타인 계획 접근을 **404로 통일**할지(제안) 403 혼용할지.
4. ~~과거 이사일 처리~~ → **결정됨: 경고 후 허용**(`far_past` 기준 365일은 [임시값]). 지원 지역 범위와 지역 코드 체계(시/도 vs 시/군/구).
5. `age`를 입력 항목으로 추가할지(PRD FR-A1 입력 목록에 없음). 열거형 값(가구 구성·주거 형태) 확정.
6. 모든 [임시값] 확정: 방 치수 상한(50~2000cm), 가구 치수 상한, 개수 상한, `MARGIN_CM=5`, memo 500자, 이사일 상한(+730일), 요청 본문 64KB, 정책 TTL 24시간, 외부 호출 타임아웃 2초.
7. 비로그인 공개 API(`compare`, `policies`, `reports`)의 속도 제한 필요 여부·방법 — 실행 환경(옵션 A/B)이 정해져야 방법을 논의할 수 있다. 사용자당 계획 개수 상한도 함께.
8. 규칙을 관리자 화면에서 신규 생성(#20)할지, 시드로만 넣을지. 신고 `conflict` 코드 추가 필요 여부.
9. 저장된 계획에 새 규칙이 추가될 때 재평가(예: `POST /api/plans/:id/refresh`)가 필요한지.
10. 방 저장의 동시 편집 충돌 방지(버전/If-Match)가 필요한지(현재는 마지막 쓰기 우선).
11. `DELETE /api/plans/:id`(및 계정 삭제)를 개인정보처리방침과 연계해 둘지.
12. ~~D1 접속 옵션 A/B 결정~~ → **옵션 A(Worker 바인딩) 확정**. SSE는 로컬에서만 검증했고 다중 인스턴스 전달·운영 환경은 미검증(대안: 폴링 또는 Durable Objects — 팀 결정).
13. 관리자 계정 부여 방식(PRD §10-7).
14. 공공 API 후보 확정 후 6절 어댑터 구체화(이용 조건·키·한도·필터 지원).
15. `.env.example`: 이 문서 단계에서는 만들지 않았다. 환경변수 이름(D1 접속, 공공 API 키, 세션 비밀 등)은 구현 단계에서 정해 값 없이 추가한다.

## 마이페이지·통합 문의 추가 계약 (개발 브랜치)

- POST /api/support (공개): category(question/error/suggestion), message(1~2000), targetType(기본 other), targetId(선택, 최대64), replyEmail(선택). 201로 id/status 반환. 로그인 세션이 있으면 본인 계정 연결, 비회원은 user_id NULL. 호출 제한 적용.
- GET /api/support (인증): 본인 user_id만 조회. category/status, limit(1~100, 기본20), offset 지원. 공개 답변(reply/repliedAt)과 회신 상태 제공. 내부 메모·처리자·이메일 주소 제외.
- GET /api/admin/support (관리자): 통합 접수 조회. 동일 필터 및 페이지 지원. 내부 메모와 회신 주소 포함.
- PATCH /api/admin/support/:id (관리자): status, reply(공개, 최대3000 또는 null), adminNote(비공개, 최대500 또는 null). 처리 완료/반려는 공개 답변 필수. 발송 중 수정은 409 conflict. 답변 변경 시 회신 요청 건의 발송 상태를 pending으로 변경.
- POST /api/admin/support/:id/email (관리자): 회신 요청·저장된 답변이 있어야 함. 발송 중 중복 요청 거부. 성공한 동일 답변은 재발송하지 않음. 실패 시 503, 답변 유지 및 email_status=failed.
- 기존 error_reports를 확장하는 0003_support.sql 사용. 이전 신고는 category=error로 유지.
