import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/endpoints';
import { useAuth } from '../lib/auth';
import type { SupportCategory } from '../lib/types';
import { Alert, Button, Dialog, Field, inputClass } from './ui';
export function SupportDialog({ open, onClose, ruleId }: { open: boolean; onClose: () => void; ruleId?: string | undefined }) {
  const { user } = useAuth();
  const [category, setCategory] = useState<SupportCategory>(ruleId ? 'error' : 'question');
  const [message, setMessage] = useState(''); const [email, setEmail] = useState('');
  const [wantEmail, setWantEmail] = useState(false); const [busy, setBusy] = useState(false);
  const [error, setError] = useState(''); const [receipt, setReceipt] = useState('');
  useEffect(() => { if (open) { setCategory(ruleId ? 'error' : 'question'); setReceipt(''); setError(''); } }, [open, ruleId]);
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setError('');
    try {
      const r = await api.createSupport({ category, message: message.trim(), targetType: ruleId ? 'rule' : 'other',
        ...(ruleId ? { targetId: ruleId } : {}), ...(wantEmail ? { replyEmail: email.trim() } : {}) });
      setReceipt(r.id); setMessage(''); setEmail(''); setWantEmail(false);
    } catch { setError('접수하지 못했어요. 입력 내용을 확인하고 잠시 후 다시 시도해 주세요.'); }
    finally { setBusy(false); }
  };
  return <Dialog open={open} onClose={() => { if (!busy) onClose(); }} title="문의 및 오류 신고"
    actions={receipt ? <Button onClick={onClose}>닫기</Button> : <><Button disabled={busy} onClick={onClose}>취소</Button><Button form="support-form" type="submit" variant="primary" busy={busy}>접수하기</Button></>}>
    {receipt ? <div className="space-y-3"><Alert kind="success">접수가 완료됐어요.</Alert><p className="text-sm break-all">접수번호: {receipt}</p>
      {user ? <Link className="support-link" to="/mypage/support" onClick={onClose}>나의 터전에서 처리 상태 확인 →</Link> : <p>이메일 회신을 신청하셨다면 입력한 주소로 답변을 보내드려요.</p>}</div>
      : <form id="support-form" onSubmit={e => void submit(e)} className="space-y-4">
        <p className="text-sm text-slate-600">궁금한 점, 잘못된 정보, 더 나은 서비스를 위한 의견을 남겨 주세요.</p>
        <Field id="support-category" label="접수 유형" required>{p => <select {...p} className={inputClass()} value={category} onChange={e => setCategory(e.target.value as SupportCategory)}><option value="question">이용 문의</option><option value="error">정보 오류</option><option value="suggestion">개선 제안</option></select>}</Field>
        {ruleId && <p className="text-sm">관련 업무: {ruleId}</p>}
        <Field id="support-message" label="내용" required hint="주민등록번호, 계좌번호 등 민감한 정보는 적지 마세요.">{p => <textarea {...p} required maxLength={2000} rows={5} className={inputClass()} value={message} onChange={e => setMessage(e.target.value)} />}</Field>
        <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={wantEmail} onChange={e => setWantEmail(e.target.checked)} />이메일로 답변받기 (선택)</label>
        {wantEmail && <Field id="support-email" label="회신 이메일" required hint="회신 목적으로만 이용해요. 실제 수신 가능한 주소를 입력해 주세요.">{p => <input {...p} required type="email" maxLength={254} className={inputClass()} value={email} onChange={e => setEmail(e.target.value)} />}</Field>}
        <p className="text-sm text-slate-600">{user ? '처리 상태와 답변은 나의 터전 → 문의 · 오류신고에서 확인할 수 있어요.' : '비회원 접수는 내역 조회가 불가능해요. 답변이 필요하면 이메일 회신을 선택하거나 로그인해 주세요.'}</p>
        {error && <Alert kind="error" role="alert">{error}</Alert>}
      </form>}
  </Dialog>;
}
