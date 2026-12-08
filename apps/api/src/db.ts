// 얇은 데이터 접근 계층 (API-CONTRACT 7절). 모든 SQL은 바인딩 파라미터만 사용한다.
export type SqlParam = string | number | null;

export class Db {
  constructor(private readonly d1: D1Database) {}

  stmt(sql: string, ...params: SqlParam[]): D1PreparedStatement {
    return this.d1.prepare(sql).bind(...params);
  }
  async all<T>(sql: string, ...params: SqlParam[]): Promise<T[]> {
    const r = await this.stmt(sql, ...params).all<T>();
    return r.results;
  }
  async first<T>(sql: string, ...params: SqlParam[]): Promise<T | null> {
    return this.stmt(sql, ...params).first<T>();
  }
  async run(sql: string, ...params: SqlParam[]): Promise<{ changes: number }> {
    const r = await this.stmt(sql, ...params).run();
    return { changes: r.meta.changes ?? 0 };
  }
  /** D1 batch는 하나의 트랜잭션으로 실행된다(전부 성공/전부 롤백). */
  batch(stmts: D1PreparedStatement[]): Promise<D1Result[]> {
    return this.d1.batch(stmts);
  }
}

export function isUniqueViolation(e: unknown): boolean {
  return e instanceof Error && /UNIQUE constraint failed|PRIMARY KEY/i.test(e.message);
}
