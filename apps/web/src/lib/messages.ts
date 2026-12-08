import { ApiRequestError } from './api';
import { E } from './copy';

export type ErrorKind = 'network' | 'auth' | 'notfound' | 'forbidden' | 'validation' | 'upstream' | 'other';

export function errorKind(e: unknown): ErrorKind {
  if (!(e instanceof ApiRequestError)) return 'network';
  switch (e.code) {
    case 'unauthorized':
      return 'auth';
    case 'not_found':
      return 'notfound';
    case 'forbidden':
      return 'forbidden';
    case 'validation_error':
      return 'validation';
    case 'upstream_error':
      return 'upstream';
    default:
      return 'network'; // network / timeout / internal_error / bad_response 는 모두 같은 '다시 시도' 패턴
  }
}

/** 오류 → 화면 문구(DESIGN 4.6). 내부 코드·HTTP 상태·스택은 노출하지 않는다. */
export function errorMessage(e: unknown, fallback: string = E.NET): string {
  switch (errorKind(e)) {
    case 'auth':
      return E.AUTH;
    case 'notfound':
      return E.NOTFOUND;
    case 'forbidden':
      return E.ADMIN;
    case 'validation':
      return '입력값을 확인해 주세요. 입력하신 내용은 그대로 남아 있어요.';
    default:
      return fallback;
  }
}
