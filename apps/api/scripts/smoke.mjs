// 로컬 스모크 테스트: `npm run dev` 로 띄운 서버(기본 http://localhost:8787)에 실제 HTTP 요청을 보내 상태코드·요지를 확인한다.
// 사용: npm run smoke -w @saeteo/api   (서버가 떠 있고 db:migrate:local, db:seed:sample:local 이 끝나 있어야 함)
// 테스트 계정은 실행마다 무작위 이메일/비밀번호를 만들어 쓰며 어디에도 저장하지 않는다. 관리자 승격은 로컬 D1에만 UPDATE 한다.
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const BASE = process.env.API_BASE ?? 'http://localhost:8787';
let failures = 0;

class Client {
  cookie = '';
  async call(method, path, body, headers = {}) {
    const res = await fetch(BASE + path, {
      method,
      headers: { ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...(this.cookie ? { cookie: this.cookie } : {}), ...headers },
      ...(body !== undefined ? { body: typeof body === 'string' ? body : JSON.stringify(body) } : {}),
    });
    const set = res.headers.get('set-cookie');
    if (set) this.cookie = set.split(';')[0].endsWith('=') ? '' : set.split(';')[0];
    const text = await res.text();
    let json = null;
    try { json = text ? JSON.parse(text) : null; } catch { /* 본문 없음/비JSON */ }
    return { status: res.status, json, headers: res.headers };
  }
}

function check(name, cond, detail = '') {
  if (!cond) failures++;
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail ? `  -> ${detail}` : ''}`);
}
const expectStatus = (name, r, status, extra = (x) => true, note = '') =>
  check(name, r.status === status && extra(r.json), `HTTP ${r.status}${r.json?.error ? ` ${r.json.error.code}` : ''}${note ? ` ${note}` : ''}`);

// 관리자 승격 API는 없다(계약 1.6절). 테스트용으로 로컬 D1에만 UPDATE 한다. 셸 인용 문제를 피하려고 SQL 파일로 실행.
function promoteLocalAdmin(email) {
  const dir = mkdtempSync(join(tmpdir(), 'saeteo-smoke-'));
  const file = join(dir, 'promote.sql');
  writeFileSync(file, `UPDATE users SET role='admin' WHERE email='${email}';`);
  execFileSync(process.execPath, [fileURLToPath(new URL('../../../node_modules/wrangler/bin/wrangler.js', import.meta.url)), 'd1', 'execute', 'saeteo', '--local', '--file', file], {
    cwd: fileURLToPath(new URL('..', import.meta.url)), stdio: 'ignore',
  });
}

const rnd = () => randomBytes(6).toString('hex');
const pw = randomBytes(12).toString('base64url');
const emailA = `a-${rnd()}@example.test`;
const emailB = `b-${rnd()}@example.test`;
const emailAdmin = `adm-${rnd()}@example.test`;

const input = (over = {}) => ({
  moveDate: '2027-02-20',
  before: { regionCode: 'R_BUSAN', householdType: 'single', housingType: 'family_home' },
  after: { regionCode: 'R_SEOUL', householdType: 'single', housingType: 'monthly_rent' },
  ...over,
});

const anon = new Client();
const A = new Client();
const B = new Client();
const ADM = new Client();

// --- compare ---
let r = await anon.call('POST', '/api/compare', input());
expectStatus('compare 정상(비회원, age 없음 → needs_check 포함)', r, 200,
  (j) => j.data.checklist.some((c) => c.state === 'needs_check' && c.missingFields.includes('age')) && j.data.checklist.every((c) => c.sourceUrl.startsWith('https://') && c.reviewedAt),
  `checklist=${r.json?.data?.checklist?.length}`);
// 정책 블록: 키가 없으면(스텁) 또는 첫 수집 전이면 unavailable + 빈 목록, 키가 있고 수집됐으면 미리보기(최대 5건) + total.
// 어느 경우든 compare 자체는 200이어야 한다(PRD §3 신뢰성).
{
  const p = r.json?.data?.policies;
  const okBlock = p?.status === 'unavailable'
    ? p.items.length === 0
    : ['ok', 'empty'].includes(p?.status) && p.items.length <= 5 && typeof p.total === 'number' && p.total >= p.items.length;
  check(`compare: 정책 실패·미수집에도 200, 블록 형식 정상(status=${p?.status}, items=${p?.items?.length}, total=${p?.total})`, okBlock);
}
check('compare: warnings 없음(미래 날짜)', r.json?.data?.warnings?.length === 0);

r = await anon.call('POST', '/api/compare', input({ moveDate: '2024-01-01', age: 23 }));
expectStatus('compare 과거 이사일 → 200 + 경고', r, 200,
  (j) => j.data.warnings.some((w) => w.code === 'past_date') && j.data.warnings.some((w) => w.code === 'far_past'),
  `warnings=${JSON.stringify(r.json?.data?.warnings)}`);
check('compare: 과거 기한 규칙 overdue=true', r.json?.data?.checklist?.some((c) => c.overdue === true));

r = await anon.call('POST', '/api/compare', { moveDate: '2027-13-40', before: { regionCode: 'R_MARS', householdType: 'single' }, after: input().after, isAdmin: true });
expectStatus('compare 검증오류 → 400 + 항목별 fields', r, 400,
  (j) => ['moveDate', 'before.regionCode', 'before.housingType', 'isAdmin'].every((f) => j.error.fields.some((x) => x.field === f)),
  `fields=${r.json?.error?.fields?.map((f) => `${f.field}:${f.code}`).join(',')}`);
r = await anon.call('POST', '/api/compare', '{bad');
expectStatus('compare 깨진 JSON → 400', r, 400);
r = await anon.call('POST', '/api/compare', input({ moveDate: '2030-01-01' }));
expectStatus('compare 이사일 상한 초과 → 400 out_of_range', r, 400, (j) => j.error.fields[0].code === 'out_of_range');
r = await anon.call('GET', '/api/nope');
expectStatus('없는 경로 → 404', r, 404);
r = await anon.call('GET', '/api/policies?regionCode=R_SEOUL');
// 키가 없거나 캐시가 없으면 502 upstream_error(retryable), 키가 있고 수집됐으면 200 + 페이지 meta.
if (r.status === 502) {
  expectStatus('policies: 스텁 실패·캐시 없음 → 502 upstream_error retryable', r, 502, (j) => j.error.retryable === true);
} else {
  expectStatus('policies: 수집된 캐시 → 200 + total·limit·offset', r, 200,
    (j) => Array.isArray(j.data) && j.data.length <= j.meta.limit && typeof j.meta.total === 'number' && j.meta.offset === 0);
}

// --- 가입·로그인 ---
r = await A.call('POST', '/api/auth/signup', { email: emailA, password: pw, displayName: 'A' });
expectStatus('가입 A → 201, 세션 쿠키 발급', r, 201, (j) => j.data.user.isAdmin === false && !JSON.stringify(j).includes(pw) && !JSON.stringify(j).includes(emailA));
check('쿠키 HttpOnly + SameSite', /HttpOnly/i.test(r.headers.get('set-cookie') ?? '') && /SameSite=Lax/i.test(r.headers.get('set-cookie') ?? ''));
r = await anon.call('POST', '/api/auth/signup', { email: emailA.toUpperCase(), password: pw });
expectStatus('중복 이메일 가입 → 400', r, 400);
r = await anon.call('POST', '/api/auth/signup', { email: `x-${rnd()}@example.test`, password: 'short', role: 'admin' });
expectStatus('약한 비밀번호 + role 주입 → 400 (unknown_field)', r, 400, (j) => j.error.fields.some((f) => f.field === 'role' && f.code === 'unknown_field'));
r = await B.call('POST', '/api/auth/signup', { email: emailB, password: pw });
expectStatus('가입 B → 201', r, 201);
const bad1 = await anon.call('POST', '/api/auth/login', { email: emailA, password: 'wrong-password-1' });
const bad2 = await anon.call('POST', '/api/auth/login', { email: `none-${rnd()}@example.test`, password: 'wrong-password-1' });
check('로그인 실패 → 401, 계정 존재 여부와 무관하게 동일 문구', bad1.status === 401 && bad2.status === 401 && bad1.json.error.message === bad2.json.error.message, `HTTP ${bad1.status}/${bad2.status}`);
const A2 = new Client();
r = await A2.call('POST', '/api/auth/login', { email: emailA, password: pw });
expectStatus('로그인 성공 → 200', r, 200);
r = await A2.call('GET', '/api/me');
expectStatus('me(로그인) → user 반환', r, 200, (j) => j.data.user?.displayName === 'A');
r = await anon.call('GET', '/api/me');
expectStatus('me(비로그인) → 200 user=null', r, 200, (j) => j.data.user === null);

// --- 계획 ---
const planBody = { title: '서울 이사', input: input({ age: 23 }) };
r = await anon.call('POST', '/api/plans', planBody);
expectStatus('계획 저장(비로그인) → 401', r, 401);
r = await A.call('POST', '/api/plans', planBody, { 'idempotency-key': 'smoke-1' });
expectStatus('계획 저장 → 201', r, 201, (j) => j.data.tasks.length > 0 && j.data.tasks.every((t) => t.status === 'todo'), `tasks=${r.json?.data?.tasks?.length}`);
const planId = r.json?.data?.id;
const task = r.json?.data?.tasks?.[0];
r = await A.call('POST', '/api/plans', planBody, { 'idempotency-key': 'smoke-1' });
expectStatus('같은 Idempotency-Key 재시도 → 200, 같은 계획', r, 200, (j) => j.data.id === planId);
r = await A.call('GET', '/api/plans');
expectStatus('계획 목록 A → 1건(중복 생성 없음)', r, 200, (j) => j.data.length === 1);
check('목록 총 1건', r.json?.meta?.total === 1);
r = await B.call('GET', '/api/plans');
expectStatus('계획 목록 B → 0건', r, 200, (j) => j.data.length === 0);
r = await A.call('GET', `/api/plans/${planId}`);
expectStatus('계획 상세 A → 200', r, 200, (j) => j.data.id === planId);

r = await B.call('GET', `/api/plans/${planId}`);
expectStatus('타인(B)이 A의 계획 조회 → 404', r, 404);
r = await B.call('PATCH', `/api/plans/${planId}/tasks/${task.id}`, { status: 'done' });
expectStatus('타인(B)이 A의 업무 수정 → 404', r, 404);
r = await B.call('DELETE', `/api/plans/${planId}`);
expectStatus('타인(B)이 A의 계획 삭제 → 404', r, 404);

r = await A.call('PATCH', `/api/plans/${planId}/tasks/${task.id}`, { status: 'done', memo: '확인함' });
expectStatus('업무 상태·메모 저장 → 200', r, 200, (j) => j.data.task.status === 'done' && j.data.task.memo === '확인함' && j.data.progress.done === 1, `progress=${JSON.stringify(r.json?.data?.progress)}`);
r = await A.call('GET', `/api/plans/${planId}`);
check('새로고침(재조회) 후 상태·메모 유지', r.json?.data?.tasks?.find((t) => t.id === task.id)?.status === 'done' && r.json.data.tasks.find((t) => t.id === task.id).memo === '확인함');
r = await A.call('PATCH', `/api/plans/${planId}/tasks/${task.id}`, {});
expectStatus('빈 PATCH → 400', r, 400);
r = await A.call('PATCH', `/api/plans/${planId}/tasks/${task.id}`, { ruleId: 'x', status: 'hold' });
expectStatus('ruleId 변경 시도 → 400', r, 400);
r = await A.call('PATCH', `/api/plans/${planId}/tasks/${task.id}`, { memo: 'x'.repeat(501) });
expectStatus('memo 501자 → 400', r, 400);
r = await A.call('PATCH', `/api/plans/${planId}/tasks/tsk_does_not_exist`, { status: 'hold' });
expectStatus('없는 업무 → 404', r, 404);

// --- 관리자 ---
r = await anon.call('GET', '/api/admin/rules');
expectStatus('관리자 API 비로그인 → 401', r, 401);
r = await A.call('GET', '/api/admin/rules');
expectStatus('관리자 API 일반 사용자 → 403', r, 403);
r = await A.call('PUT', '/api/admin/rules/rule_sample_region_changed', {});
expectStatus('관리자 API(PUT) 일반 사용자 → 403 (검증보다 권한이 먼저)', r, 403);
r = await A.call('GET', '/api/admin/reports');
expectStatus('관리자 신고 목록 일반 사용자 → 403', r, 403);
r = await A.call('GET', '/api/admin/policy-status');
expectStatus('관리자 수집 상태 일반 사용자 → 403', r, 403);

r = await ADM.call('POST', '/api/auth/signup', { email: emailAdmin, password: pw, displayName: '관리자' });
expectStatus('관리자 후보 계정 가입 → 201', r, 201, (j) => j.data.user.isAdmin === false);
promoteLocalAdmin(emailAdmin);
r = await ADM.call('GET', '/api/me');
check('로컬 D1에서 role 승격 후 me.isAdmin=true (요청마다 DB 기준)', r.json?.data?.user?.isAdmin === true);
r = await ADM.call('GET', '/api/admin/rules');
expectStatus('관리자: 규칙 목록 → 200', r, 200, (j) => j.data.length >= 1 && j.data[0].version >= 1);
const rule = r.json?.data?.find((x) => x.id === 'rule_sample_region_changed');
const upd = { title: rule.title, reason: rule.reason, category: rule.category, condition: rule.condition, deadline: rule.deadline, sourceName: rule.sourceName, sourceUrl: rule.sourceUrl, isActive: true, sortOrder: rule.sortOrder };
r = await ADM.call('PUT', '/api/admin/rules/rule_sample_region_changed', { ...upd, reviewedAt: '2000-01-01' });
expectStatus('관리자: reviewedAt 직접 입력 → 400 unknown_field', r, 400);
r = await ADM.call('PUT', '/api/admin/rules/rule_sample_region_changed', { ...upd, sourceUrl: 'http://insecure.example' });
expectStatus('관리자: http URL → 400', r, 400);
r = await ADM.call('PUT', '/api/admin/rules/rule_sample_region_changed', { ...upd, condition: { field: 'moveDate', op: 'eq', value: 'x' } });
expectStatus('관리자: 잘못된 조건 → 400 invalid_condition', r, 400, (j) => j.error.fields[0].code === 'invalid_condition', `field=${r.json?.error?.fields?.[0]?.field}`);
r = await ADM.call('PUT', '/api/admin/rules/rule_sample_region_changed', upd);
expectStatus('관리자: 규칙 수정 → 200, version+1, 검토일 갱신', r, 200, (j) => j.data.version === rule.version + 1 && j.data.reviewedAt >= rule.reviewedAt);
r = await A.call('GET', `/api/plans/${planId}`);
check('수정 후 사용자 계획: ruleUpdated=true, 상태(done)·메모 유지',
  r.json?.data?.tasks?.find((t) => t.id === task.id)?.ruleUpdated === true && r.json.data.tasks.find((t) => t.id === task.id).status === 'done');
r = await ADM.call('PUT', '/api/admin/rules/rule_nope', upd);
expectStatus('관리자: 없는 규칙 → 404', r, 404);

r = await anon.call('POST', '/api/reports', { targetType: 'rule', targetId: 'rule_sample_region_changed', message: '스모크 테스트 신고' });
expectStatus('오류 신고 접수(비회원) → 201', r, 201);
const rptId = r.json?.data?.id;
r = await ADM.call('GET', '/api/admin/reports?status=received');
expectStatus('관리자: 신고 목록 → 200, 신고자 식별 정보 없음', r, 200, (j) => j.data.length >= 1 && !('userId' in j.data[0]) && !('user_id' in j.data[0]));
r = await ADM.call('PATCH', `/api/admin/reports/${rptId}`, { status: 'in_review', adminNote: '확인 중' });
expectStatus('관리자: 신고 상태 변경 → 200', r, 200, (j) => j.data.status === 'in_review');
r = await ADM.call('GET', '/api/admin/policy-status');
// 키 유무에 따라 failed/never(스텁) 또는 ok(수집 성공) 모두 정상. 값이 정해진 셋 중 하나인지만 본다.
expectStatus('관리자: 정책 수집 상태 → 200', r, 200, (j) => ['ok', 'failed', 'never'].includes(j.data.sources[0].lastStatus), `lastStatus=${r.json?.data?.sources?.[0]?.lastStatus} errorKind=${r.json?.data?.sources?.[0]?.lastErrorKind}`);

// --- CSRF(Origin) / 삭제 / 로그아웃 ---
r = await A.call('POST', '/api/plans', planBody, { origin: 'https://evil.example' });
expectStatus('허용되지 않은 Origin의 상태 변경 → 403', r, 403);
r = await A.call('DELETE', `/api/plans/${planId}`);
expectStatus('계획 삭제(소유자) → 204', r, 204);
r = await A.call('GET', `/api/plans/${planId}`);
expectStatus('삭제 후 조회 → 404', r, 404);
r = await A.call('POST', '/api/auth/logout');
expectStatus('로그아웃 → 204', r, 204);
r = await A.call('GET', '/api/plans');
expectStatus('로그아웃 후 보호 API → 401', r, 401);
r = await A2.call('GET', '/api/plans');
expectStatus('다른 세션(A2)은 계속 유효 → 200', r, 200);

// --- SSE ---
const ctl = new AbortController();
const sse = await fetch(`${BASE}/api/events`, { signal: ctl.signal });
check('SSE 연결 → 200 text/event-stream', sse.status === 200 && (sse.headers.get('content-type') ?? '').startsWith('text/event-stream'));
const reader = sse.body.getReader();
const dec = new TextDecoder();
let got = '';
const readUntil = (needle, ms) => new Promise((resolve) => {
  const t = setTimeout(() => resolve(false), ms);
  (async () => {
    while (!got.includes(needle)) {
      const { value, done } = await reader.read();
      if (done) break;
      got += dec.decode(value);
    }
    clearTimeout(t);
    resolve(got.includes(needle));
  })().catch(() => resolve(false));
});
await readUntil(': connected', 3000);
await ADM.call('PUT', '/api/admin/rules/rule_sample_region_changed', upd);
check('SSE: 규칙 수정 시 rules_updated 수신(같은 isolate)', await readUntil('event: rules_updated', 3000));
ctl.abort();

console.log(failures === 0 ? '\n모든 스모크 검사 통과' : `\n실패 ${failures}건`);
process.exit(failures === 0 ? 0 : 1);
