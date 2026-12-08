import { useState } from 'react';
import { api } from '../lib/endpoints';
import { useLoad, usePageTitle } from '../lib/hooks';
import { formatDateTime } from '../lib/format';
import type { ReportStatus, SupportItem } from '../lib/types';
import { SupportDialog } from '../components/SupportDialog';
import { Alert, Button, LoadingBlock, inputClass } from '../components/ui';
import { ErrorState } from '../components/states';
import { useToast } from '../components/Toast';
const CATEGORIES = { question:'이용 문의', error:'정보 오류', suggestion:'개선 제안' };
const STATUS: Record<ReportStatus,string> = { received:'접수', in_review:'검토 중', resolved:'처리 완료', rejected:'반려' };
const EMAIL = { not_requested:'요청 없음', pending:'발송 대기', sending:'발송 중', sent:'발송 완료', failed:'발송 실패' };
export function SupportPage({ admin = false }: { admin?: boolean }) {
  usePageTitle(admin ? '문의 및 오류신고 관리' : '내 문의 · 오류신고');
  const [status,setStatus] = useState(''); const [category,setCategory]=useState(''); const [offset,setOffset]=useState(0);
  const [selected,setSelected]=useState<string|null>(null); const [open,setOpen]=useState(false);
  const state = useLoad(s=>api.support({offset,...(status?{status}:{}),...(category?{category}:{})},s,admin),[status,category,offset,admin]);
  const items=state.data?.data ?? []; const item=items.find(r=>r.id===selected);
  return <div className="support-page"><header className="dashboard-heading"><div><p className="eyebrow">{admin?'SUPPORT DESK':'WE LISTEN TO YOU'}</p><h1>{admin?'문의 및 오류신고':'문의 · 오류신고'}</h1><p>{admin?'접수부터 답변까지, 사용자의 이야기를 관리하세요.':'남겨주신 이야기를 확인하고 답변드릴게요.'}</p></div>{!admin && <button className="solid-link" onClick={()=>setOpen(true)}>＋ 문의 및 오류 신고</button>}</header>
    <div className="support-filters"><label>접수 유형<select className={inputClass()} value={category} onChange={e=>{setCategory(e.target.value);setOffset(0);setSelected(null);}}><option value="">전체 유형</option>{Object.entries(CATEGORIES).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label><label>처리 상태<select className={inputClass()} value={status} onChange={e=>{setStatus(e.target.value);setOffset(0);setSelected(null);}}><option value="">전체 상태</option>{Object.entries(STATUS).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label><Button onClick={()=>state.reload()}>새로고침</Button></div>
    {state.status==='error' ? <ErrorState error={state.error} onRetry={()=>state.reload()}/> : !state.data ? <LoadingBlock label="접수 내역을 불러오는 중"/> : <>
      <p className="small mb-3">총 {state.data.meta?.total ?? 0}건 · 최근 접수순</p>
      {items.length===0 ? <section className="empty-dashboard"><h2>아직 접수된 내역이 없어요.</h2><p>서비스 이용 중 궁금한 점이나 잘못된 정보를 알려주세요.</p></section> : <div className="support-workspace"><section className="surface support-list" aria-label="접수 목록">{items.map(r=><button className={`support-list-item ${selected===r.id?'selected':''}`} key={r.id} onClick={()=>setSelected(r.id)}><div><span className="pill">{CATEGORIES[r.category]}</span><span className={`status-chip status-${r.status}`}>{STATUS[r.status]}</span></div><h2>{r.message.slice(0,70)}</h2><p>{formatDateTime(r.createdAt)}{r.reply ? ' · 답변 등록' : ' · 답변 대기'}</p></button>)}</section><section>{item ? <SupportDetail key={`${item.id}:${item.updatedAt}:${item.emailStatus}`} item={item} admin={admin} onSaved={()=>state.reload()}/> : <div className="surface detail-placeholder"><span>↖</span><h2>접수 내역을 선택해 주세요.</h2><p>내용과 처리 상태, 답변을 확인할 수 있어요.</p></div>}</section></div>}
      <div className="pagination"><Button disabled={!offset} onClick={()=>{setOffset(o=>Math.max(0,o-20));setSelected(null);}}>이전</Button><span>{Math.floor(offset/20)+1} / {Math.max(1,Math.ceil((state.data.meta?.total??0)/20))}</span><Button disabled={offset+20 >= (state.data.meta?.total??0)} onClick={()=>{setOffset(o=>o+20);setSelected(null);}}>다음</Button></div>
    </>}
    <SupportDialog open={open} onClose={()=>{setOpen(false);state.reload();}}/>
  </div>;
}
function SupportDetail({item,admin,onSaved}:{item:SupportItem;admin:boolean;onSaved:()=>void}) {
  const toast = useToast();
  const [reply,setReply]=useState(item.reply??''); const [note,setNote]=useState(item.adminNote??''); const [status,setStatus]=useState(item.status);
  const [busy,setBusy]=useState(false); const [message,setMessage]=useState(''); const [failed,setFailed]=useState(false);
  const save=async()=>{setBusy(true);setMessage('');try{await api.updateSupport(item.id,{status,reply:reply.trim()||null,adminNote:note.trim()||null});setFailed(false);toast.show('success','답변과 처리 상태를 저장했어요.');onSaved();}catch{setFailed(true);setMessage('저장하지 못했어요. 처리 완료·반려 시 공개 답변을 입력해 주세요.');}finally{setBusy(false);}};
  const email=async()=>{setBusy(true);try{await api.emailSupport(item.id);setFailed(false);toast.show('success','이메일을 발송했어요.');onSaved();}catch{setFailed(true);setMessage('이메일을 발송하지 못했어요. 답변은 저장되어 있어요. Gmail 설정을 확인한 뒤 다시 시도해 주세요.');}finally{setBusy(false);}};
  return <div className="surface support-detail"><div className="section-heading"><h2>접수 상세</h2><span className={`status-chip status-${item.status}`}>{STATUS[item.status]}</span></div><p className="small break-all">{item.id}</p><p className="small">{CATEGORIES[item.category]} · {formatDateTime(item.createdAt)}</p>{item.targetId && <p className="small">관련 항목: {item.targetId}</p>}<div className="message-bubble"><h3>보내주신 내용</h3><p>{item.message}</p></div>
    {admin ? <div className="space-y-4"><label className="block font-semibold">처리 상태<select className={inputClass()} value={status} onChange={e=>setStatus(e.target.value as ReportStatus)}>{Object.entries(STATUS).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label><label className="block font-semibold">사용자에게 공개할 답변<textarea rows={5} maxLength={3000} className={inputClass()} value={reply} onChange={e=>setReply(e.target.value)}/></label><label className="block font-semibold">관리자 내부 메모 <span className="small">사용자에게 보이지 않아요</span><textarea rows={3} maxLength={500} className={inputClass()} value={note} onChange={e=>setNote(e.target.value)}/></label><Button variant="primary" busy={busy} onClick={()=>void save()}>답변 및 상태 저장</Button></div> : <div className="reply-bubble"><h3>새터의 답변</h3>{item.reply ? <><p>{item.reply}</p><small>{formatDateTime(item.repliedAt)}</small></> : <p>아직 답변이 없어요. 내용을 확인한 뒤 이곳에 안내드릴게요.</p>}</div>}
    <div className="email-status"><strong>이메일 회신</strong><p>{EMAIL[item.emailStatus]}{admin && item.replyEmail ? ` · ${item.replyEmail}`:''}</p>{admin && item.emailRequested && item.reply && item.emailStatus !== 'sent' && <Button busy={busy} disabled={reply !== (item.reply??'') || item.emailStatus==='sending'} onClick={()=>void email()}>저장된 답변 이메일 발송</Button>}{admin && <p className="small">답변 저장과 이메일 발송은 별개예요. 이메일 회신을 요청한 접수만 발송할 수 있어요.</p>}</div>
    {message && <Alert kind={failed?'error':'success'} role="status">{message}</Alert>}
  </div>;
}
