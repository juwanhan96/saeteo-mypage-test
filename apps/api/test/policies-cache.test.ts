/// <reference types="node" />
// 이 테스트는 Node(vitest)에서만 실행되므로 이 파일에만 Node 타입을 참조한다.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { Db } from '../src/db';
import type { PolicyAdapter, PolicyCandidate, PolicyQuery } from '../src/policies/adapter';
import { getPolicies, POLICY_SYNC_COOLDOWN_MS, POLICY_TTL_MS } from '../src/policies/service';

// 테스트 전용: Node 내장 sqlite로 Db가 쓰는 D1 메서드(prepare/bind/all/first/run/batch)만 흉내 낸다.
// 실제 D1 동작을 검증하는 것이 아니라 getPolicies의 캐시 로직을 검증하기 위한 것이다.
function fakeD1(): D1Database {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(readFileSync(resolve(import.meta.dirname, '../../../db/migrations/0001_init.sql'), 'utf8'));
  const prepare = (sql: string) => {
    let params: unknown[] = [];
    const s = {
      bind: (...p: unknown[]) => { params = p; return s; },
      all: async () => ({ results: sqlite.prepare(sql).all(...(params as never[])) }),
      first: async () => sqlite.prepare(sql).get(...(params as never[])) ?? null,
      run: async () => ({ meta: { changes: Number(sqlite.prepare(sql).run(...(params as never[])).changes) } }),
    };
    return s;
  };
  return {
    prepare,
    batch: async (stmts: { run: () => Promise<unknown> }[]) => {
      sqlite.exec('BEGIN');
      try {
        const r = [];
        for (const st of stmts) r.push(await st.run());
        sqlite.exec('COMMIT');
        return r;
      } catch (e) {
        sqlite.exec('ROLLBACK');
        throw e;
      }
    },
  } as unknown as D1Database;
}

const policy = (id: string, regionCodes: string[] | null, ageMin: number | null = null, ageMax: number | null = null): PolicyCandidate => ({
  externalId: id, title: `정책 ${id}`, summary: null, agency: null, regionCodes, ageMin, ageMax, applyUrl: `https://example.com/${id}`,
});

/** 외부 API 흉내: 조건(지역·키워드)이 오면 그대로 걸러서 돌려준다(실제 API가 그렇게 동작할 수 있음). */
function fakeAdapter(all: PolicyCandidate[]): PolicyAdapter & { calls: PolicyQuery[] } {
  const calls: PolicyQuery[] = [];
  return {
    sourceKey: 'test_src',
    sourceName: '테스트',
    calls,
    async search(q) {
      calls.push(q);
      const items = all.filter((p) =>
        (!q.regionCode || p.regionCodes === null || p.regionCodes.includes(q.regionCode)) &&
        (!q.keyword || p.title.includes(q.keyword)));
      return { ok: true, items, fetchedAt: new Date('2026-12-07T00:00:00Z').toISOString(), droppedCount: 0 };
    },
  };
}

const ALL = [policy('seoul', ['R_SEOUL']), policy('busan', ['R_BUSAN'], 19, 34), policy('nation', null)];
const NOW = new Date('2026-12-07T01:00:00Z');

describe('정책 캐시(getPolicies)', () => {
  it('서울 조회 후 부산을 조회해도 부산 정책이 나온다(캐시 버그 회귀)', async () => {
    const db = new Db(fakeD1());
    const adapter = fakeAdapter(ALL);

    const seoul = await getPolicies(db, adapter, { regionCode: 'R_SEOUL' }, NOW);
    expect(seoul.items.map((i) => i.title).sort()).toEqual(['정책 nation', '정책 seoul']);

    const busan = await getPolicies(db, adapter, { regionCode: 'R_BUSAN' }, NOW);
    expect(busan.status).toBe('ok');
    expect(busan.items.map((i) => i.title).sort()).toEqual(['정책 busan', '정책 nation']);
    expect(adapter.calls).toHaveLength(1); // 두 번째는 신선한 캐시를 재사용
  });

  it('키워드 조회 결과가 캐시를 오염시키지 않는다', async () => {
    const db = new Db(fakeD1());
    const adapter = fakeAdapter(ALL);
    await getPolicies(db, adapter, { q: 'seoul' }, NOW);
    const busan = await getPolicies(db, adapter, { regionCode: 'R_BUSAN' }, NOW);
    expect(busan.items.map((i) => i.title)).toContain('정책 busan');
  });

  it('외부 API에는 지역·키워드·연령 조건을 보내지 않는다(필터는 서버에서)', async () => {
    const db = new Db(fakeD1());
    const adapter = fakeAdapter(ALL);
    await getPolicies(db, adapter, { regionCode: 'R_BUSAN', age: 25, q: 'busan' }, NOW);
    expect(adapter.calls[0]).not.toHaveProperty('regionCode');
    expect(adapter.calls[0]).not.toHaveProperty('keyword');
    expect(adapter.calls[0]).not.toHaveProperty('age');
  });

  it('지역·연령 필터는 서버에서 그대로 적용된다', async () => {
    const db = new Db(fakeD1());
    const adapter = fakeAdapter(ALL);
    const out = await getPolicies(db, adapter, { regionCode: 'R_BUSAN', age: 40 }, NOW);
    expect(out.items.map((i) => i.title)).toEqual(['정책 nation']); // busan은 연령(19~34) 밖이라 제외
    const young = await getPolicies(db, adapter, { regionCode: 'R_BUSAN', age: 25 }, NOW);
    expect(young.items.find((i) => i.title === '정책 busan')?.matchBasis).toEqual({ region: 'match', age: 'match' });
  });

  it('TTL이 지나 외부 호출이 실패하면 만료 캐시를 stale로 돌려준다', async () => {
    const db = new Db(fakeD1());
    await getPolicies(db, fakeAdapter(ALL), {}, NOW);
    const failing: PolicyAdapter = {
      sourceKey: 'test_src', sourceName: '테스트',
      async search() { return { ok: false, error: { kind: 'network', retryable: true } }; },
    };
    const later = new Date(NOW.getTime() + POLICY_TTL_MS + 1000);
    const out = await getPolicies(db, failing, { regionCode: 'R_BUSAN' }, later);
    expect(out.stale).toBe(true);
    expect(out.items.map((i) => i.title).sort()).toEqual(['정책 busan', '정책 nation']);
  });
});

describe('백그라운드 수집(schedule 있음)', () => {
  /** waitUntil 흉내: 예약된 작업을 모아 두었다가 테스트에서 끝까지 기다린다. */
  const scheduler = () => {
    const tasks: Promise<unknown>[] = [];
    return { schedule: (t: Promise<unknown>) => { tasks.push(t); }, tasks, drain: () => Promise.all(tasks) };
  };

  it('캐시가 없으면 바로 unavailable로 답하고 수집은 응답 뒤에 한다', async () => {
    const db = new Db(fakeD1());
    const adapter = fakeAdapter(ALL);
    const s = scheduler();
    const first = await getPolicies(db, adapter, { regionCode: 'R_BUSAN' }, NOW, s);
    expect(first.status).toBe('unavailable');
    expect(s.tasks).toHaveLength(1);
    await s.drain();
    expect(adapter.calls).toHaveLength(1);
    const next = await getPolicies(db, adapter, { regionCode: 'R_BUSAN' }, NOW, s);
    expect(next.stale).toBe(false);
    expect(next.items.map((i) => i.title).sort()).toEqual(['정책 busan', '정책 nation']);
    expect(s.tasks).toHaveLength(1); // 신선한 캐시면 다시 수집하지 않음
  });

  it('수집 중이거나 최근에 시도했으면 다시 시작하지 않는다(요청마다 외부 호출 방지)', async () => {
    const db = new Db(fakeD1());
    const adapter = fakeAdapter(ALL);
    const failing: PolicyAdapter = { ...adapter, async search(q) { adapter.calls.push(q); return { ok: false, error: { kind: 'timeout', retryable: true } }; } };
    const s = scheduler();
    await getPolicies(db, failing, {}, NOW, s);
    await getPolicies(db, failing, {}, NOW, s); // 같은 시각: 진행 중·쿨다운
    await s.drain();
    await getPolicies(db, failing, {}, new Date(NOW.getTime() + 60_000), s); // 1분 뒤: 아직 쿨다운
    await s.drain();
    expect(adapter.calls).toHaveLength(1);
    await getPolicies(db, failing, {}, new Date(NOW.getTime() + POLICY_SYNC_COOLDOWN_MS), s); // 쿨다운 지나면 재시도
    await s.drain();
    expect(adapter.calls).toHaveLength(2);
  });

  it('만료된 캐시가 있으면 그것을 stale로 바로 돌려주고 뒤에서 갱신한다', async () => {
    const db = new Db(fakeD1());
    await getPolicies(db, fakeAdapter(ALL), {}, NOW); // 동기 경로로 캐시 채움
    const later = new Date(NOW.getTime() + POLICY_TTL_MS + 1000);
    const adapter = fakeAdapter([...ALL, policy('new', ['R_BUSAN'])]);
    const s = scheduler();
    const out = await getPolicies(db, adapter, { regionCode: 'R_BUSAN' }, later, s);
    expect(out.stale).toBe(true);
    expect(out.items.map((i) => i.title)).not.toContain('정책 new');
    await s.drain();
    const refreshed = await getPolicies(db, adapter, { regionCode: 'R_BUSAN' }, later, s);
    expect(refreshed.stale).toBe(false);
    expect(refreshed.items.map((i) => i.title)).toContain('정책 new');
  });

  it('많은 건수(250건)도 나눠서 저장한다', async () => {
    const db = new Db(fakeD1());
    const many = Array.from({ length: 250 }, (_, i) => policy(`p${i}`, ['R_SEOUL']));
    const s = scheduler();
    await getPolicies(db, fakeAdapter(many), {}, NOW, s);
    await s.drain();
    const out = await getPolicies(db, fakeAdapter(many), { regionCode: 'R_SEOUL' }, NOW, s);
    expect(out.items).toHaveLength(250);
  });
});

describe('정렬: 대상 지역이 좁은 정책 먼저', () => {
  it('목적지만 대상 → 몇 개 지역 → 전국 순, 같은 순위는 제목순', async () => {
    const db = new Db(fakeD1());
    const list = [
      policy('a_nation', null),
      policy('b_two', ['R_BUSAN', 'R_SEOUL']),
      policy('c_busan', ['R_BUSAN']),
      policy('d_all17', ['R_SEOUL', 'R_BUSAN', 'R_DAEGU', 'R_INCHEON', 'R_GWANGJU', 'R_DAEJEON', 'R_ULSAN', 'R_SEJONG', 'R_GYEONGGI', 'R_GANGWON', 'R_CHUNGBUK', 'R_CHUNGNAM', 'R_JEONBUK', 'R_JEONNAM', 'R_GYEONGBUK', 'R_GYEONGNAM', 'R_JEJU']),
      policy('e_busan', ['R_BUSAN']),
    ];
    const out = await getPolicies(db, fakeAdapter(list), { regionCode: 'R_BUSAN' }, NOW);
    expect(out.items.map((i) => i.title)).toEqual(['정책 c_busan', '정책 e_busan', '정책 b_two', '정책 d_all17', '정책 a_nation']);
  });
});
