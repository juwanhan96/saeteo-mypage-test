-- API-CONTRACT.md v0.1 3절 SQL 초안을 그대로 옮긴 초기 스키마. 원격 D1 적용은 팀 확인 후에만.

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

-- 방맞춤 (FR-C1~C5). 계획당 방 1개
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
