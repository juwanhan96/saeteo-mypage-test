import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ApiRequestError } from '../lib/api';
import { api } from '../lib/endpoints';
import { LIMITS } from '../lib/shared';
import { Alert, Button, Dialog, Field, inputClass } from './ui';

export function ContactDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [message, setMessage] = useState('');
  const [replyEmail, setReplyEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<'accepted' | 'preview' | null>(null);
  const resultHeading = useRef<HTMLHeadingElement>(null);
  const messageInput = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (result) resultHeading.current?.focus();
  }, [result]);

  function close() {
    if (busy) return;
    setResult(null);
    setError('');
    onClose();
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    if (!message.trim()) {
      setError('문의 내용을 적어 주세요.');
      messageInput.current?.focus();
      return;
    }

    setBusy(true);
    setError('');
    try {
      const email = replyEmail.trim();
      const response = await api.createContact({ message: message.trim(), ...(email ? { replyEmail: email } : {}) });
      setResult(response.status);
      setMessage('');
      setReplyEmail('');
    } catch (e) {
      if (e instanceof ApiRequestError && e.status === 429) {
        setError('문의가 너무 많아요. 잠시 후 다시 시도해 주세요.');
      } else if (e instanceof ApiRequestError && e.status === 503) {
        setError('문의 메일 발송을 준비 중이에요. 적어 주신 내용은 화면에 남아 있어요.');
      } else if (e instanceof ApiRequestError && e.fields.some((field) => field.field === 'replyEmail')) {
        setError('답변받을 이메일 형식을 확인해 주세요.');
      } else {
        setError('문의를 보내지 못했어요. 적어 주신 내용을 확인하고 다시 시도해 주세요.');
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onClose={close} title="문의하기" actions={result ? (
      <Button variant="primary" onClick={close}>확인</Button>
    ) : (
      <>
        <Button onClick={close} disabled={busy}>닫기</Button>
        <Button variant="primary" type="submit" form="contact-form" busy={busy} busyLabel="보내는 중…">문의 보내기</Button>
      </>
    )}>
      {result ? (
        <div className="space-y-2">
          <h3 ref={resultHeading} tabIndex={-1} className="font-bold">
            {result === 'preview' ? '문의 화면을 확인했어요' : '문의가 접수되었어요'}
          </h3>
          <p>{result === 'preview' ? '로컬 미리보기이므로 실제 이메일은 발송되지 않았어요.' : '보내주신 내용은 새터 팀이 확인할게요.'}</p>
        </div>
      ) : (
        <form id="contact-form" className="space-y-4" onSubmit={(event) => void submit(event)}>
          <p className="text-sm text-slate-700">새터에 궁금한 점이나 불편했던 점을 남겨 주세요.</p>
          <Field id="contact-message" label="문의 내용" required hint="주민등록번호, 계좌번호, 상세 주소 등 민감한 정보는 적지 마세요.">
            {(props) => <textarea {...props} ref={messageInput} rows={5} required maxLength={LIMITS.contactMessageMax}
              className={inputClass()} value={message} disabled={busy} onChange={(event) => setMessage(event.target.value)} />}
          </Field>
          <Field id="contact-email" label="답변받을 이메일" optional hint="답변을 원하시면 이메일을 입력해 주세요. 문의는 팀 Gmail로 전달돼요.">
            {(props) => <input {...props} type="email" autoComplete="email" maxLength={254} className={inputClass()}
              value={replyEmail} disabled={busy} onChange={(event) => setReplyEmail(event.target.value)} />}
          </Field>
          {error && <Alert kind="error" role="alert">{error}</Alert>}
        </form>
      )}
    </Dialog>
  );
}
