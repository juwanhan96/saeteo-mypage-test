import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useSearchParams } from 'react-router-dom';
import { api } from '../lib/endpoints';
import { useAuth } from '../lib/auth';
import { useLoad, usePageTitle } from '../lib/hooks';
import { regionName, formatDeadline } from '../lib/format';
import { Button, LoadingBlock } from '../components/ui';
import { ErrorState } from '../components/states';

export function MyPageLayout() {
  const auth = useAuth();
  usePageTitle('나의 터전');
  return <div className="my-layout"><aside className="my-sidebar"><p className="eyebrow">MY SETTLEMENT</p><nav aria-label="나의 터전 메뉴"><NavLink end to="/mypage">터전 홈</NavLink><NavLink to="/mypage/plans">내 정착 계획</NavLink><NavLink to="/mypage/policies">지원 정책</NavLink><NavLink to="/mypage/support">문의 · 오류신고</NavLink></nav><div className="sidebar-note"><strong>안심하고 시작하세요.</strong><p>내 계획과 문의 내역은 나에게만 보여요. 정책 신청은 공식 기관에서 진행됩니다.</p><Link to="/start">새 이사 준비하기 →</Link></div></aside>
    <div className="my-content">{auth.status === 'loading' ? <LoadingBlock label="로그인 상태를 확인하는 중"/> : auth.status === 'error' ? <div className="surface"><p>로그인 상태를 확인하지 못했어요.</p><Button onClick={() => void auth.refresh()}>다시 확인</Button></div> : !auth.user ? <section className="empty-dashboard"><p className="eyebrow">YOUR OWN PLACE</p><h1>나의 터전을 만들어 보세요.</h1><p>로그인하면 저장한 계획과 문의 답변을 이곳에서 이어볼 수 있어요.</p><Link className="solid-link" to="/login" state={{from:'/mypage'}}>로그인하고 시작하기 →</Link><Link className="support-link" to="/start">가입 없이 이사 준비 먼저 해보기</Link></section> : <Outlet key={auth.user.id}/>}</div>
  </div>;
}
export function DashboardPage({ policiesOnly = false }: { policiesOnly?: boolean }) {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const list = useLoad(s => api.listPlans(s), []);
  const plans = list.data?.data ?? [];
  const id = plans.find(p => p.id === params.get('plan'))?.id ?? plans[0]?.id;
  if (list.status === 'error' && !list.data) return <ErrorState error={list.error} onRetry={() => list.reload()}/>;
  if (!list.data) return <LoadingBlock label="나의 터전을 준비하는 중"/>;
  return <><header className="dashboard-heading"><div><p className="eyebrow">YOUR NEXT CHAPTER</p><h1>{policiesOnly ? '나에게 맞는 지원 정책' : `${user?.displayName}님의 터전`}</h1><p>새로운 생활을 위한 준비, 오늘도 하나씩 이어가요.</p></div><Link className="outline-link" to="/start">＋ 새 이사 준비</Link></header>
    {plans.length > 0 && <label className="plan-picker">현재 계획<select aria-label="현재 계획" value={id} onChange={e => setParams({plan:e.target.value})}>{plans.map(p=><option key={p.id} value={p.id}>{p.title ?? `${regionName(p.afterRegionCode)} 정착 계획`} · {p.moveDate}</option>)}</select></label>}
    {!id ? <div className="empty-dashboard"><h2>아직 저장된 계획이 없어요.</h2><p>이사 조건을 입력하고 첫 계획을 저장해 보세요.</p><Link className="solid-link" to="/start">나의 첫 계획 만들기 →</Link><Link className="support-link" to="/mypage/support">문의 및 오류신고 내역 보기</Link></div> : <DashboardPlan key={id} id={id} policiesOnly={policiesOnly}/>}
  </>;
}
function DashboardPlan({ id, policiesOnly }: { id: string; policiesOnly: boolean }) {
  const state = useLoad(s => api.getPlan(id, s), [id]);
  if (state.status === 'error' && !state.data) return <ErrorState error={state.error} onRetry={() => state.reload()}/>;
  if (!state.data) return <LoadingBlock label="계획을 불러오는 중"/>;
  const p = state.data; const remaining = p.tasks.filter(t=>t.status !== 'done' && t.status !== 'not_applicable');
  if (policiesOnly) return <PolicyPreview region={p.input.after.regionCode} age={p.input.age}/>;
  return <>
    <div className="dashboard-hero"><section className="settlement-card"><p className="eyebrow">생활 변화 리포트</p><h2>나에게 달라지는 것들</h2><div className="settlement-compare"><div><small>변경 전</small><strong>{regionName(p.input.before.regionCode)}</strong></div><span>→</span><div><small>변경 후</small><strong>{regionName(p.input.after.regionCode)}</strong></div></div><p>{p.input.moveDate} 이사 예정 · 새로운 생활의 시작</p></section><section className="surface progress-surface"><h2>정착 준비 진행률</h2><div><strong className="progress-number">{p.progress.percent}%</strong><span>{p.progress.done} / {p.progress.total - p.progress.notApplicable} 완료</span></div><div className="setter-bar" role="progressbar" aria-label="정착 준비 진행률" aria-valuenow={p.progress.percent} aria-valuemin={0} aria-valuemax={100}><i style={{width:`${p.progress.percent}%`}}/></div><p>완료한 항목을 체크하며 준비를 관리해요.</p><Link className="support-link" to={`/plans/${id}`}>전체 체크리스트 보기 →</Link></section></div>
    <div className="dashboard-columns"><section className="surface"><div className="section-heading"><h2>지금 챙겨야 할 일</h2><Link to={`/plans/${id}`}>전체 보기 →</Link></div>{remaining.length === 0 ? <p>남은 할 일이 없어요. 잘 준비하고 계시네요!</p> : remaining.slice(0,4).map(t=><Link className="dashboard-task" to={`/plans/${id}/tasks/${t.id}`} key={t.id}><span className="task-square">{t.status === 'hold' ? '–' : ''}</span><div><span className="pill">{t.checkState === 'needs_check' ? '추가 확인' : '이사 준비'}</span><h3>{t.title}</h3><p>{formatDeadline(t.deadline)}</p></div><span>›</span></Link>)}</section><div className="dashboard-stack"><section className="surface"><p className="eyebrow">WE ARE HERE TO HELP</p><h2>궁금한 점이 있으신가요?</h2><p>문의한 내용의 처리 상태와 관리자의 답변을 확인하세요.</p><Link className="support-link" to="/mypage/support">내 문의 · 오류신고 확인 →</Link></section><section className="surface muted-surface"><h2>새로운 동네, 든든한 정보</h2><p>내 지역과 조건에 맞을 수 있는 정책을 공식 사이트와 함께 살펴보세요.</p><Link className="support-link" to={`/mypage/policies?plan=${id}`}>지원 정책 살펴보기 →</Link></section></div></div>
  </>;
}
function PolicyPreview({ region, age }: { region: string; age: number | undefined }) {
  const [offset,setOffset] = useState(0);
  const state = useLoad(s=>api.policies({regionCode:region,...(age!==undefined?{age}:{}),limit:10,offset},s),[region,age,offset]);
  useEffect(()=>setOffset(0),[region,age]);
  if (!state.data && state.status !== 'error') return <LoadingBlock label="정책 후보를 불러오는 중"/>;
  if (state.status === 'error') return <ErrorState error={state.error} onRetry={()=>state.reload()}/>;
  return <section className="surface"><h2>{regionName(region)} 정책 후보</h2><p className="section-description">신청 가능 여부와 모집 기간은 공식 기관에서 확인해 주세요.</p>{state.data?.data.length ? <div className="policy-grid">{state.data.data.map(p=><article className="policy-tile" key={p.id}><span className="pill">{p.agency ?? p.sourceName}</span><h3>{p.title}</h3><p>{p.summary}</p><a href={p.applyUrl} target="_blank" rel="noopener noreferrer" className="support-link">공식 사이트 확인 ↗</a></article>)}</div> : <p>조건에 맞는 정책 후보가 아직 없어요.</p>}<div className="pagination"><Button disabled={offset===0} onClick={()=>setOffset(o=>o-10)}>이전</Button><span>{offset+1}페이지 시작 항목</span><Button disabled={offset+10 >= (state.data?.meta?.total ?? 0)} onClick={()=>setOffset(o=>o+10)}>다음</Button></div></section>;
}
