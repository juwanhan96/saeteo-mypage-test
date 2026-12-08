-- 기존 신고와 계정은 보존하고 통합 문의·신고에 필요한 항목만 추가한다.
ALTER TABLE error_reports ADD COLUMN category TEXT NOT NULL DEFAULT 'error' CHECK(category IN ('question','error','suggestion'));
ALTER TABLE error_reports ADD COLUMN reply TEXT;
ALTER TABLE error_reports ADD COLUMN replied_at TEXT;
ALTER TABLE error_reports ADD COLUMN reply_email TEXT;
ALTER TABLE error_reports ADD COLUMN email_status TEXT NOT NULL DEFAULT 'not_requested' CHECK(email_status IN ('not_requested','pending','sending','sent','failed'));
ALTER TABLE error_reports ADD COLUMN email_sent_at TEXT;
CREATE INDEX idx_reports_user_created ON error_reports(user_id, created_at DESC);
