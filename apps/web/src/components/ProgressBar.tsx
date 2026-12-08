import type { Progress } from '../lib/types';

/** 진행률: 막대 + 'n/m 완료' 텍스트 병기(색 비의존). '해당 없음'은 분모에서 제외(API-CONTRACT 2.4). */
export function ProgressBar({ progress, showNote }: { progress: Progress; showNote?: boolean }) {
  const denom = progress.total - progress.notApplicable;
  return (
    <div>
      <div className="mb-1 flex items-baseline justify-between gap-2">
        <span className="font-semibold">{progress.done}/{denom} 완료</span>
        <span className="text-sm text-slate-700">{progress.percent}%</span>
      </div>
      <div
        role="progressbar"
        aria-label="진행률"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={progress.percent}
        aria-valuetext={`${denom}개 중 ${progress.done}개 완료`}
        className="h-3 w-full overflow-hidden rounded-full border border-slate-500 bg-white"
      >
        <div className="h-full bg-blue-700" style={{ width: `${progress.percent}%` }} />
      </div>
      {showNote && <p className="mt-1 text-sm text-slate-700">'해당 없음'으로 표시한 업무는 진행률 계산에서 빠져요.</p>}
    </div>
  );
}
