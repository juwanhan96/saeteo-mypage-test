import { describe, expect, it } from 'vitest';
import { hashPassword, sha256Hex, verifyPassword } from '../src/crypto';
import { sanitizeCandidates } from '../src/policies/service';
import { stubPolicyAdapter } from '../src/policies/adapter';
import { matchRoute } from '../src/router';

describe('비밀번호 해시(PBKDF2)', () => {
  it('같은 비밀번호는 검증 통과, 다른 비밀번호는 실패, 솔트가 달라 해시가 매번 다름', async () => {
    const pw = 'unit-test-password';
    const h1 = await hashPassword(pw);
    const h2 = await hashPassword(pw);
    expect(h1).not.toBe(h2);
    expect(h1.startsWith('pbkdf2-sha256$100000$')).toBe(true);
    expect(h1).not.toContain(pw);
    expect(await verifyPassword(pw, h1)).toBe(true);
    expect(await verifyPassword('other', h1)).toBe(false);
  });
  it('형식이 깨진 저장값은 false', async () => {
    expect(await verifyPassword('x', 'garbage')).toBe(false);
    expect(await verifyPassword('x', 'pbkdf2-sha256$999999999$AAAA$AAAA')).toBe(false);
  });
  it('sha256Hex 고정 벡터', async () => {
    expect(await sha256Hex('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });
});

describe('공공 API 응답 검증(신뢰 경계)', () => {
  it('https 아닌 URL·필수값 누락 항목은 버리고 HTML/길이 정리', () => {
    const { items, dropped } = sanitizeCandidates([
      { externalId: '1', title: '<b>제목</b>', summary: '<script>x</script>요약', applyUrl: 'https://a.example/x', regionCodes: null, ageMin: null, ageMax: null, agency: null },
      { externalId: '2', title: 't', applyUrl: 'http://insecure.example' },
      { externalId: '3', title: 't', applyUrl: 'javascript:alert(1)' },
      { title: '식별자 없음', applyUrl: 'https://a.example' },
      null,
      { externalId: '6', title: 'x'.repeat(500), applyUrl: 'https://a.example/y' },
    ]);
    expect(dropped).toBe(4);
    expect(items[0]!.title).toBe('제목');
    expect(items[0]!.summary).toBe('x요약');
    expect(items[1]!.title.length).toBe(120);
  });
  it('스텁 어댑터는 항상 실패(실제 API 미정)', async () => {
    const r = await stubPolicyAdapter.search({ limit: 1, offset: 0 }, { timeoutMs: 1 });
    expect(r.ok).toBe(false);
  });
});

describe('라우터', () => {
  it('정의된 경로만 매칭, 메서드 불일치·미정의 경로·이상한 ID는 null(→404)', () => {
    expect(matchRoute('GET', '/api/plans/pln_abc')?.route.access).toBe('user');
    expect(matchRoute('GET', '/api/plans/pln_abc/room')).toBeNull();
    expect(matchRoute('PUT', '/api/plans/pln_abc/room')).toBeNull();
    expect(matchRoute('PUT', '/api/admin/rules/rule_x')?.route.access).toBe('admin');
    expect(matchRoute('DELETE', '/api/admin/rules/rule_x')).toBeNull();
    expect(matchRoute('GET', '/api/nope')).toBeNull();
    expect(matchRoute('GET', "/api/plans/..%2f")).toBeNull();
    expect(matchRoute('GET', '/api/plans/a b')).toBeNull();
  });
});
