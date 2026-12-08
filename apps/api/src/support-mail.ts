import type { Env } from './env';
const b64 = (s: string) => btoa(String.fromCharCode(...new TextEncoder().encode(s)));
export async function sendSupportReply(env: Env, to: string, id: string, reply: string): Promise<void> {
  const from = env.CONTACT_GMAIL_ADDRESS;
  if (!from || !/^[a-z0-9.]+@gmail\.com$/i.test(from) || !env.CONTACT_GMAIL_CLIENT_ID || !env.CONTACT_GMAIL_CLIENT_SECRET || !env.CONTACT_GMAIL_REFRESH_TOKEN) throw new Error('mail_not_configured');
  if (/[\r\n]/.test(to)) throw new Error('invalid_recipient');
  const signal = AbortSignal.timeout(10000);
  const response = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', signal,
    body: new URLSearchParams({ client_id: env.CONTACT_GMAIL_CLIENT_ID, client_secret: env.CONTACT_GMAIL_CLIENT_SECRET,
      refresh_token: env.CONTACT_GMAIL_REFRESH_TOKEN, grant_type: 'refresh_token' }) });
  if (!response.ok) throw new Error('oauth_failed');
  const token = await response.json() as { access_token?: string };
  if (!token.access_token) throw new Error('oauth_failed');
  const raw = [`From: ${from}`, `To: ${to}`, `Reply-To: ${from}`, `Subject: =?UTF-8?B?${b64('[새터] 문의 및 오류신고 답변')}?=`,
    'MIME-Version: 1.0', 'Content-Type: text/plain; charset=UTF-8', 'Content-Transfer-Encoding: base64', '',
    ...(b64(`접수번호: ${id}\n\n${reply}\n\n새터를 이용해 주셔서 감사합니다.`).match(/.{1,76}/g) ?? [])].join('\r\n');
  const sent = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', { method: 'POST', signal,
    headers: { authorization: `Bearer ${token.access_token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ raw: b64(raw).replaceAll('+','-').replaceAll('/','_').replace(/=+$/, '') }) });
  if (!sent.ok) throw new Error('send_failed');
}
