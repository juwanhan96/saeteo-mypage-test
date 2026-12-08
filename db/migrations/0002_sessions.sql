-- 세션(API-CONTRACT 1.4절 [미결정] → 불투명 토큰 + 서버 저장 세션으로 구현). 원본 토큰은 저장하지 않고 SHA-256 해시만 저장한다.
CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
CREATE INDEX idx_sessions_user ON sessions (user_id);
CREATE INDEX idx_sessions_expires ON sessions (expires_at);
