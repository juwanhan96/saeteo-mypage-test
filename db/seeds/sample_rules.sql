-- ============================================================================
-- [SAMPLE] 로컬 개발·테스트 전용 샘플 규칙. 실제 업무·기한·출처가 아니다.
--  - 제목에 "[SAMPLE]"을 붙였고, 출처는 예약 도메인 example.com 이다(실제 기관 링크 아님).
--  - 기한은 전부 'none' 이다(공식 출처로 확인된 기한이 없으므로 지어내지 않음).
--  - PRD 성공 기준 2(실제 규칙 12개 이상, 전부 공식 출처·검토일)는 팀이 공식 자료로 채워야 한다.
--  - 원격 DB에 적용하지 말 것. db/migrations 가 아닌 db/seeds 에 둔 이유다.
-- ============================================================================
INSERT OR REPLACE INTO rules
  (id, title, reason, category, condition_json, deadline_type, deadline_days, deadline_note, source_name, source_url, reviewed_at, is_active, sort_order, version, updated_by, updated_at)
VALUES
  ('rule_sample_region_changed', '[SAMPLE] 지역이 바뀌는 경우 확인할 업무', '[SAMPLE] 이전·이후 지역이 달라서 표시되는 예시 항목입니다.', 'task',
   '{"field":"regionCode","op":"changed"}', 'none', NULL, '기한 확인 필요', 'SAMPLE (실제 기관 아님)', 'https://example.com/sample/region', '2026-12-03', 1, 10, 1, NULL, '2026-12-03T00:00:00Z'),
  ('rule_sample_rent_age', '[SAMPLE] 임차 + 연령 조건 예시', '[SAMPLE] 이후 주거가 임차이고 연령이 범위일 때 표시됩니다. 연령을 입력하지 않으면 추가 확인으로 표시됩니다. (수치는 문법 예시일 뿐 근거 없음)', 'task',
   '{"all":[{"field":"after.housingType","op":"in","value":["jeonse","monthly_rent"]},{"field":"age","op":"gte","value":19},{"field":"age","op":"lte","value":39}]}', 'none', NULL, '기한 확인 필요', 'SAMPLE (실제 기관 아님)', 'https://example.com/sample/rent-age', '2026-12-03', 1, 20, 1, NULL, '2026-12-03T00:00:00Z'),
  ('rule_sample_recheck', '[SAMPLE] 기존 혜택 재확인 예시', '[SAMPLE] 지역·가구 구성이 바뀌거나 이후 주거가 자가가 아닐 때 표시되는 예시 항목입니다.', 'benefit_recheck',
   '{"any":[{"field":"regionCode","op":"changed"},{"field":"householdType","op":"changed"},{"not":{"field":"after.housingType","op":"eq","value":"owned"}}]}', 'none', NULL, '기한 확인 필요', 'SAMPLE (실제 기관 아님)', 'https://example.com/sample/recheck', '2026-12-03', 1, 30, 1, NULL, '2026-12-03T00:00:00Z'),
  ('rule_sample_deadline', '[SAMPLE] 기한 계산 예시 (이사일 +14일)', '[SAMPLE] 기한 계산·기한 경과 표시를 시험하기 위한 가상 규칙입니다. 14일은 실제 기한이 아닙니다.', 'task',
   '{"field":"after.housingType","op":"neq","value":"dormitory"}', 'days_after_move', 14, NULL, 'SAMPLE (실제 기관 아님)', 'https://example.com/sample/deadline', '2026-12-03', 1, 40, 1, NULL, '2026-12-03T00:00:00Z');
