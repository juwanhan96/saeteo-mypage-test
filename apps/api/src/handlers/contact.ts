import { contactCreateSchema } from '@saeteo/shared';
import type { Ctx } from '../context';
import { ApiError, ok, parseWith, readJson, upstreamError } from '../http';

function base64(value: string): string {
  const bytes = new TextEncoder().encode(value);
  return btoa(String.fromCharCode(...bytes));
}

function gmailMessage(address: string, message: string, replyEmail?: string): string {
  const account = address.slice(0, address.indexOf('@'));
  const subject = base64('[새터 문의] 새 문의가 도착했습니다');
  const body = replyEmail ? `${message}\n\n고객 이메일: ${replyEmail}` : message;
  const bodyLines = base64(body).match(/.{1,76}/g) ?? [];
  const mime = [
    `From: ${address}`,
    `To: ${account}+saeteo@gmail.com`,
    ...(replyEmail ? [`Reply-To: ${replyEmail}`] : []),
    `Subject: =?UTF-8?B?${subject}?=`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    ...bodyLines,
    '',
  ].join('\r\n');
  return base64(mime).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export async function createContact({ req, env, url, requestId }: Ctx): Promise<Response> {
  const { message, replyEmail } = parseWith(contactCreateSchema, await readJson(req));
  if (env.CONTACT_PREVIEW === 'true' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) {
    return ok({ status: 'preview' as const });
  }

  const address = env.CONTACT_GMAIL_ADDRESS?.trim().toLowerCase();
  const clientId = env.CONTACT_GMAIL_CLIENT_ID;
  const clientSecret = env.CONTACT_GMAIL_CLIENT_SECRET;
  const refreshToken = env.CONTACT_GMAIL_REFRESH_TOKEN;
  if (!address || !/^[a-z0-9.]+@gmail\.com$/.test(address) || !clientId || !clientSecret || !refreshToken) {
    console.warn(JSON.stringify({ requestId, msg: 'contact_gmail_not_configured' }));
    throw new ApiError(503, 'upstream_error', '문의 메일 발송을 준비 중입니다.');
  }

  const { success } = await env.CONTACT_RATE_LIMIT.limit({ key: req.headers.get('cf-connecting-ip') ?? 'unknown' });
  if (!success) throw new ApiError(429, 'rate_limited', '문의가 너무 많습니다. 잠시 후 다시 시도해 주세요.', undefined, true);

  const signal = AbortSignal.timeout(10_000);
  let stage = 'oauth';
  try {
    const token = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        refresh_token: refreshToken,
        grant_type: 'refresh_token',
      }),
      signal,
    });
    if (!token.ok) throw new Error(`HTTP ${token.status}`);
    const credentials = await token.json() as { access_token?: unknown };
    if (typeof credentials.access_token !== 'string' || !credentials.access_token) throw new Error('Missing access token');

    stage = 'send';
    const mail = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
      method: 'POST',
      headers: { authorization: `Bearer ${credentials.access_token}`, 'content-type': 'application/json' },
      body: JSON.stringify({ raw: gmailMessage(address, message, replyEmail) }),
      signal,
    });
    if (!mail.ok) throw new Error(`HTTP ${mail.status}`);
  } catch {
    console.warn(JSON.stringify({ requestId, msg: 'contact_gmail_failed', stage }));
    throw upstreamError();
  }

  return ok({ status: 'accepted' as const }, undefined, 202);
}
