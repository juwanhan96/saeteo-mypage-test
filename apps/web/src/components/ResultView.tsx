import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { EMPTY, F, OFFICIAL_POLICY_SITE_LABEL, OFFICIAL_POLICY_SITE_URL, POLICY_COUNT, POLICY_MORE_FAILED, POLICY_STALE } from '../lib/copy';
import { dDay, formatDateKst, householdLabel, housingLabel, isSafeHttpsUrl, regionName } from '../lib/format';
import { sortByDeadline, type TaskVM } from '../lib/taskVm';
import type { PoliciesBlock, PolicyItem, RegionInfo, Summary } from '../lib/types';
import { Icon } from './Icon';
import { EmptyState } from './states';
import { OfficialLink, SourceLine, TaskCard } from './TaskParts';
import { Alert, Badge, Button, ButtonLink, ExternalLink, LoadingBlock } from './ui';

// ---------- 변경 요약 (FR-A2) ----------
const LABELS: Record<string, { label: string; fmt: (c: string) => string }> = {
  regionCode: { label: '지역', fmt: regionName },
  householdType: { label: '가구 구성', fmt: householdLabel },
  housingType: { label: '주거 형태', fmt: housingLabel },
};

export function SummaryTable({ summary, today }: { summary: Summary; today: string }) {
  return (
    <section id="sec-summary" aria-labelledby="h-summary" className="rounded-lg border border-slate-300 bg-white p-4">
      <h2 id="h-summary" className="mb-3 text-xl font-bold">변경 요약</h2>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[20rem] border-collapse text-left">
          <caption className="sr-only">이사 전후 조건 비교</caption>
          <thead>
            <tr className="bg-slate-100">
              <th scope="col" className="border border-slate-300 p-2">항목</th>
              <th scope="col" className="border border-slate-300 p-2">이전</th>
              <th scope="col" className="border border-slate-300 p-2">이후</th>
              <th scope="col" className="border border-slate-300 p-2">변화</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row" className="border border-slate-300 p-2">이사일</th>
              <td colSpan={3} className="border border-slate-300 p-2 font-semibold">
                {summary.moveDate} <span className="font-normal">({dDay(summary.moveDate, today)})</span>
              </td>
            </tr>
            {summary.changes.map((c) => {
              const meta = LABELS[c.field]!;
              return (
                <tr key={c.field}>
                  <th scope="row" className="border border-slate-300 p-2">{meta.label}</th>
                  <td className="border border-slate-300 p-2">{meta.fmt(c.before)}</td>
                  <td className={`border border-slate-300 p-2 ${c.changed ? 'font-bold' : ''}`}>{meta.fmt(c.after)}</td>
                  <td className="border border-slate-300 p-2">
                    {c.changed ? <Badge tone="blue" icon="info">변경</Badge> : <Badge tone="neutral" icon="check">동일</Badge>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

// ---------- 정책 후보 (FR-A5) ----------
export interface PolicyAreaState {
  loading: boolean;
  block: PoliciesBlock | null;
  retrying: boolean;
  onRetry: () => void;
  /** [정책 더 보기]: offset부터 다음 묶음을 불러온다. 없으면 버튼을 보여 주지 않는다. */
  loadMore?: (offset: number) => Promise<PolicyItem[]>;
}

function OfficialPolicySite() {
  return OFFICIAL_POLICY_SITE_URL && isSafeHttpsUrl(OFFICIAL_POLICY_SITE_URL) ? (
    <ExternalLink href={OFFICIAL_POLICY_SITE_URL}>{OFFICIAL_POLICY_SITE_LABEL}</ExternalLink>
  ) : null;
}

const MATCH_TEXT = { match: '조건 일치', unknown: '확인 필요' } as const;

function PolicyCard({ p }: { p: PolicyItem }) {
  const collected = formatDateKst(p.collectedAt);
  return (
    <li className="rounded-lg border border-slate-300 bg-white p-3">
      <div className="mb-1"><Badge tone="blue" icon="info">후보</Badge></div>
      <h3 className="font-bold">{p.title}</h3>
      {p.summary && <p className="line-clamp-2 text-slate-800" title={p.summary}>{p.summary}</p>}
      {p.agency && <p className="text-sm text-slate-700">기관: {p.agency}</p>}
      <p className="text-sm text-slate-700">확인한 조건 — 지역: {MATCH_TEXT[p.matchBasis.region]} · 나이: {MATCH_TEXT[p.matchBasis.age]}</p>
      <p className="mt-2 text-sm">{F.F4}</p>
      {isSafeHttpsUrl(p.applyUrl) && <ExternalLink href={p.applyUrl}>공식 신청처에서 확인하기</ExternalLink>}
      <p className="mt-1 text-sm text-slate-700">
        출처: {p.sourceName}{collected && <> · 수집일 {collected}</>}
      </p>
    </li>
  );
}

/** 미리보기 목록 + [정책 더 보기]. 블록이 바뀌면(다시 불러오기 등) 더 불러온 항목은 버린다. */
function PolicyList({ block, loadMore }: { block: PoliciesBlock; loadMore: PolicyAreaState['loadMore'] }) {
  const [extra, setExtra] = useState<PolicyItem[]>([]);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => { setExtra([]); setFailed(false); }, [block]);

  const seen = new Set(block.items.map((p) => p.id));
  const items = [...block.items, ...extra.filter((p) => !seen.has(p.id))];
  const total = Math.max(block.total ?? block.items.length, items.length);
  const canMore = loadMore !== undefined && items.length < total;

  const onMore = async () => {
    if (!loadMore) return;
    setBusy(true);
    setFailed(false);
    try {
      const next = await loadMore(items.length);
      // 서버 캐시가 갱신돼 순서가 바뀌었을 수 있어 id로 중복을 거른다.
      setExtra((prev) => {
        const have = new Set([...block.items, ...prev].map((p) => p.id));
        return [...prev, ...next.filter((p) => !have.has(p.id))];
      });
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <p className="text-sm text-slate-700" aria-live="polite">{POLICY_COUNT(items.length, total)}</p>
      <ul className="space-y-3">{items.map((p) => <PolicyCard key={p.id} p={p} />)}</ul>
      {failed && <Alert kind="warn" role="status">{POLICY_MORE_FAILED}</Alert>}
      {canMore && (
        <Button variant="secondary" busy={busy} busyLabel="불러오는 중…" onClick={() => void onMore()} block>
          정책 더 보기
        </Button>
      )}
    </>
  );
}

export function PolicyArea({ state }: { state: PolicyAreaState }) {
  const { loading, block, retrying, onRetry, loadMore } = state;
  return (
    <section id="sec-policy" aria-labelledby="h-policy" aria-busy={loading || retrying} className="space-y-3">
      <h2 id="h-policy" className="text-xl font-bold">정책 후보</h2>
      <p className="text-sm text-slate-800">{F.F3}</p>
      {loading || !block ? (
        <LoadingBlock label="정책 후보를 불러오는 중" lines={3} />
      ) : block.status === 'unavailable' ? (
        <Alert kind="warn" role="status" title="정책 후보를 불러오지 못했어요" noPrefix>
          <p>할 일 목록은 그대로 확인하실 수 있어요. 잠시 후 [다시 불러오기]를 눌러 보시거나, 공식 정책 사이트에서 직접 확인해 주세요.</p>
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <Button variant="secondary" busy={retrying} busyLabel="불러오는 중…" onClick={onRetry}>
              <Icon name="refresh" className="h-4 w-4" />다시 불러오기
            </Button>
            <OfficialPolicySite />
          </div>
        </Alert>
      ) : block.items.length === 0 ? (
        <EmptyState message={EMPTY.POLICIES} action={<OfficialPolicySite />} />
      ) : (
        <>
          {block.stale && <Alert kind="warn" role="status">{POLICY_STALE(formatDateKst(block.fetchedAt))}</Alert>}
          <PolicyList block={block} loadMore={loadMore} />
        </>
      )}
    </section>
  );
}

// ---------- 기존 혜택 재확인(FR-A6) / 지역 정착 정보(FR-A7) ----------
function RecheckArea({ tasks, basePath }: { tasks: TaskVM[]; basePath: string }) {
  if (tasks.length === 0) return null;
  return (
    <section aria-labelledby="h-recheck" className="space-y-3">
      <h2 id="h-recheck" className="text-xl font-bold">기존 혜택 재확인</h2>
      <p className="text-sm text-slate-800">이사로 요건이 바뀔 수 있는 항목이에요. {F.F4}</p>
      <ul className="space-y-3">
        {tasks.map((t) => (
          <li key={t.key} className="rounded-lg border border-slate-300 bg-white p-3">
            {t.needsCheck && <div className="mb-1"><Badge tone="amber" icon="question">추가 확인</Badge></div>}
            <h3 className="font-bold">
              <Link to={`${basePath}/tasks/${t.key}`} className="text-blue-900 underline underline-offset-2">{t.title}</Link>
            </h3>
            <p>{t.reason}</p>
            <OfficialLink url={t.sourceUrl} label="공식 기관에서 확인하기" />
            <SourceLine name={t.sourceName} reviewedAt={t.reviewedAt} />
          </li>
        ))}
      </ul>
    </section>
  );
}

/** info: undefined = 아직 불러오지 못함(숨김), null = 이 지역 데이터 없음(준비 중 안내). */
function RegionInfoArea({ info, regionLabel }: { info: RegionInfo | null | undefined; regionLabel: string }) {
  if (info === undefined) return null;
  if (info === null) {
    // 부가 정보라 '결과 없음' 상자(EmptyState) 대신 짧은 안내 한 줄만 둔다.
    return (
      <section aria-labelledby="h-region" className="space-y-1">
        <h2 id="h-region" className="text-xl font-bold">지역 정착 정보</h2>
        <p className="text-sm text-slate-700">{EMPTY.REGION_INFO(regionLabel)}</p>
      </section>
    );
  }
  return (
    <section aria-labelledby="h-region" className="space-y-2 rounded-lg border border-slate-300 bg-white p-3">
      <h2 id="h-region" className="text-xl font-bold">지역 정착 정보</h2>
      <h3 className="font-bold">{info.title}</h3>
      <p className="whitespace-pre-line">{info.body}</p>
      <OfficialLink url={info.sourceUrl} label="공식 기관에서 확인하기" />
      <SourceLine name={info.sourceName} reviewedAt={info.reviewedAt} />
    </section>
  );
}

// ---------- 전체 레이아웃 ----------
export function ResultView({
  header, notices, summary, today, tasks, basePath, selectedKey, detail, policies, regionInfo, sidebarExtra,
}: {
  header: ReactNode;
  notices: ReactNode;
  summary: Summary;
  today: string;
  tasks: TaskVM[];
  basePath: string;
  selectedKey: string | undefined;
  detail: ReactNode;
  policies: PolicyAreaState;
  /** undefined = 아직 불러오지 못함, null = 이 지역 데이터 없음 */
  regionInfo: RegionInfo | null | undefined;
  sidebarExtra?: ReactNode;
}) {
  const afterRegion = summary.changes.find((c) => c.field === 'regionCode')?.after;
  const checklist = tasks.filter((t) => t.category === 'task');
  const recheck = tasks.filter((t) => t.category === 'benefit_recheck');
  const ready = sortByDeadline(checklist.filter((t) => !t.needsCheck));
  const needsCheck = checklist.filter((t) => t.needsCheck);
  const hasDetail = selectedKey !== undefined;
  // 모바일: 상세는 전체 화면(목록 숨김). 데스크톱: 목록은 그대로 두고 우측 패널에 상세.
  const hideOnMobile = hasDetail ? 'hidden md:block' : '';

  return (
    <div className="space-y-5">
      <div className={hideOnMobile}>{header}</div>
      {notices}

      <nav aria-label="영역 이동" className={`md:hidden ${hasDetail ? 'hidden' : ''}`}>
        <ul className="grid grid-cols-3 gap-2">
          {[['sec-summary', '변경 요약'], ['sec-checklist', '체크리스트'], ['sec-policy', '정책']].map(([id, label]) => (
            <li key={id}>
              <a href={`#${id}`} className="flex min-h-11 items-center justify-center rounded-md border border-slate-400 bg-white px-2 font-semibold">{label}</a>
            </li>
          ))}
        </ul>
      </nav>

      <div className={hideOnMobile}><SummaryTable summary={summary} today={today} /></div>

      <div className="grid gap-5 md:grid-cols-3">
        <div className={`space-y-5 md:col-span-2 ${hideOnMobile}`}>
          <section id="sec-checklist" aria-labelledby="h-check" className="space-y-3">
            <h2 id="h-check" className="text-xl font-bold">체크리스트</h2>
            {checklist.length === 0 ? (
              <EmptyState message={EMPTY.CHECKLIST} action={<ButtonLink to="/start" variant="primary">조건 수정</ButtonLink>} />
            ) : (
              <>
                {ready.length > 0 && (
                  <ul className="space-y-3" aria-label="할 일 목록(기한 임박 순)">
                    {ready.map((t) => <TaskCard key={t.key} task={t} to={`${basePath}/tasks/${t.key}`} selected={t.key === selectedKey} />)}
                  </ul>
                )}
                {needsCheck.length > 0 && (
                  <div className="space-y-3">
                    <h3 className="flex items-center gap-2 text-lg font-bold"><Icon name="question" className="h-5 w-5" />추가 확인이 필요해요</h3>
                    <ul className="space-y-3">
                      {needsCheck.map((t) => <TaskCard key={t.key} task={t} to={`${basePath}/tasks/${t.key}`} selected={t.key === selectedKey} />)}
                    </ul>
                  </div>
                )}
              </>
            )}
          </section>
        </div>

        <div className="space-y-5 md:col-span-1">
          {hasDetail ? (
            <div>{detail}</div>
          ) : null}
          <div className={hasDetail ? 'hidden' : 'space-y-5'}>
            <PolicyArea state={policies} />
            <RecheckArea tasks={recheck} basePath={basePath} />
            <RegionInfoArea info={regionInfo} regionLabel={afterRegion ? regionName(afterRegion) : '이 지역'} />
            {sidebarExtra}
          </div>
        </div>
      </div>
    </div>
  );
}
