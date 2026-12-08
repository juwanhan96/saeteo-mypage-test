import { describe, expect, it } from 'vitest';
import { formatDateKst } from '../src/lib/format';

describe('formatDateKst(수집일 표기)', () => {
  it('UTC 저녁 시각은 한국 날짜로 다음 날이 된다', () => {
    expect(formatDateKst('2026-12-06T16:00:00.000Z')).toBe('2026-12-07');
    expect(formatDateKst('2026-12-06T14:59:59.000Z')).toBe('2026-12-06');
  });
  it('값이 없거나 잘못된 형식이면 null(화면에서 수집일 생략)', () => {
    expect(formatDateKst(null)).toBeNull();
    expect(formatDateKst('')).toBeNull();
    expect(formatDateKst('not-a-date')).toBeNull();
  });
});
