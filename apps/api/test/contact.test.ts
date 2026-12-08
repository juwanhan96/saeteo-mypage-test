import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Env } from '../src/env';
import worker from '../src/index';

const testEnv: Env = {
  DB: {} as D1Database,
  CONTACT_RATE_LIMIT: { limit: async () => ({ success: true }) },
  CONTACT_GMAIL_ADDRESS: 'team@gmail.com',
  CONTACT_GMAIL_CLIENT_ID: 'test-client',
  CONTACT_GMAIL_CLIENT_SECRET: 'test-secret',
  CONTACT_GMAIL_REFRESH_TOKEN: 'test-refresh-token',
};

const contact = (body: unknown, env = testEnv) => worker.fetch(new Request('http://localhost:8787/api/contact', {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
}), env);

afterEach(() => vi.unstubAllGlobals());

function decodeBase64(value: string): string {
  return new TextDecoder().decode(Uint8Array.from(atob(value), (char) => char.charCodeAt(0)));
}

describe('POST /api/contact', () => {
  it('sends a UTF-8 message to the team’s Gmail plus address', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(Response.json({ access_token: 'test-access-token' }))
      .mockResolvedValueOnce(Response.json({ id: 'test-message-id' }));
    vi.stubGlobal('fetch', fetch);

    const response = await contact({ message: '방맞춤 기능 문의', replyEmail: 'visitor@example.com' });
    expect(response.status).toBe(202);
    expect(await response.json()).toEqual({ data: { status: 'accepted' } });
    const [tokenUrl, tokenRequest] = fetch.mock.calls[0]!;
    expect(tokenUrl).toBe('https://oauth2.googleapis.com/token');
    expect((tokenRequest?.body as URLSearchParams).get('grant_type')).toBe('refresh_token');
    const [sendUrl, sendRequest] = fetch.mock.calls[1]!;
    expect(sendUrl).toBe('https://gmail.googleapis.com/gmail/v1/users/me/messages/send');
    expect(new Headers(sendRequest?.headers).get('authorization')).toBe('Bearer test-access-token');
    const { raw } = JSON.parse(sendRequest?.body as string) as { raw: string };
    const [headers, body] = decodeBase64(raw.replace(/-/g, '+').replace(/_/g, '/')).split('\r\n\r\n');
    expect(headers).toContain('From: team@gmail.com\r\nTo: team+saeteo@gmail.com\r\nReply-To: visitor@example.com');
    const subject = headers!.match(/Subject: =\?UTF-8\?B\?([^?]+)\?=/)?.[1];
    expect(decodeBase64(subject!)).toContain('[새터 문의]');
    expect(decodeBase64(body!)).toBe('방맞춤 기능 문의\n\n고객 이메일: visitor@example.com');
  });

  it('rejects invalid messages and header injection before calling Gmail', async () => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    expect((await contact({ message: '  ' })).status).toBe(400);
    expect((await contact({ message: 'test', replyEmail: 'one@example.com\r\nBcc: two@example.com' })).status).toBe(400);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('checks the rate limit and treats a Gmail rejection as a failure', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(Response.json({ access_token: 'test-access-token' }))
      .mockResolvedValueOnce(new Response(null, { status: 503 }));
    vi.stubGlobal('fetch', fetch);
    expect((await contact({ message: 'test' }, { ...testEnv, CONTACT_RATE_LIMIT: { limit: async () => ({ success: false }) } })).status).toBe(429);
    expect(fetch).not.toHaveBeenCalled();
    expect((await contact({ message: 'test' })).status).toBe(502);
  });
});
