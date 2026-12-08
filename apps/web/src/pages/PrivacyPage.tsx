import { F } from '../lib/copy';
import { usePageTitle } from '../lib/hooks';
import type { ReactNode } from 'react';

function Todo({ children }: { children: ReactNode }) {
  return (
    <p className="rounded-md border border-amber-500 bg-amber-50 p-3 text-amber-950">
      <strong>TODO(팀 확정 필요)</strong> — {children}
    </p>
  );
}

const SECTIONS = [
  { id: 'summary', title: '요약' },
  { id: 'collect', title: '수집하는 항목' },
  { id: 'not-collect', title: '수집하지 않는 항목' },
  { id: 'keep', title: '보관·삭제' },
  { id: 'contact', title: '문의' },
] as const;

export function PrivacyPage() {
  usePageTitle('개인정보처리방침');
  return (
    <article className="mx-auto max-w-3xl space-y-8">
      <header>
        <h1 className="text-2xl font-extrabold">개인정보처리방침·안내</h1>
        <p className="mt-2 rounded-md border border-amber-500 bg-amber-50 p-3 text-amber-950">
          이 페이지는 초안이에요. 법적 문구는 아직 팀 검토 전이며, 확정되지 않은 항목은 아래 'TODO'로 표시했어요.
        </p>
        <nav aria-label="목차" className="mt-4">
          <ul className="flex flex-wrap gap-x-4 gap-y-2">
            {SECTIONS.map((s) => (
              <li key={s.id}><a className="font-semibold text-blue-800 underline underline-offset-2" href={`#${s.id}`}>{s.title}</a></li>
            ))}
          </ul>
        </nav>
      </header>

      <section aria-labelledby="summary" className="space-y-2">
        <h2 id="summary" className="text-xl font-bold">요약</h2>
        <ol className="list-decimal space-y-1 pl-5">
          <li>안내만 해요. {F.F1}</li>
          <li>민감정보는 받지 않아요. {F.F2}</li>
          <li>신청 자격과 방법은 공식 기관에서 확인해요. {F.F4}</li>
        </ol>
      </section>

      <section aria-labelledby="collect" className="space-y-3">
        <h2 id="collect" className="text-xl font-bold">수집하는 항목</h2>
        <p className="text-sm text-slate-700">현재 구현 기준이에요. 법적 검토 전 내용이에요.</p>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[32rem] border-collapse text-left">
            <caption className="sr-only">수집하는 항목과 사용 목적</caption>
            <thead>
              <tr className="bg-slate-100">
                <th scope="col" className="border border-slate-300 p-2">구분</th>
                <th scope="col" className="border border-slate-300 p-2">항목</th>
                <th scope="col" className="border border-slate-300 p-2">사용 목적</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <th scope="row" className="border border-slate-300 p-2 align-top">회원 가입·로그인</th>
                <td className="border border-slate-300 p-2">이메일, 비밀번호(원문은 저장하지 않고 변환한 값만 저장), 표시 이름(선택)</td>
                <td className="border border-slate-300 p-2">본인 계획 저장·조회, 로그인 상태 유지(쿠키)</td>
              </tr>
              <tr>
                <th scope="row" className="border border-slate-300 p-2 align-top">이사 계획 (저장 시)</th>
                <td className="border border-slate-300 p-2">이사일, 이전·이후 지역, 가구 구성, 주거 형태, 나이(입력한 경우), 업무 상태, 메모</td>
                <td className="border border-slate-300 p-2">맞춤 할 일·정책 후보 안내, 진행률 표시</td>
              </tr>
              <tr>
                <th scope="row" className="border border-slate-300 p-2 align-top">이전에 저장한 방맞춤</th>
                <td className="border border-slate-300 p-2">방 크기, 문·창문 위치, 가구 이름·치수·위치, 통로 치수</td>
                <td className="border border-slate-300 p-2">저장된 계획에 연결하여 보관</td>
              </tr>
              <tr>
                <th scope="row" className="border border-slate-300 p-2 align-top">문의 및 오류 신고</th>
                <td className="border border-slate-300 p-2">접수 유형, 관련 업무, 작성 내용과 처리 결과를 데이터베이스에 보관해요. 로그인 시 계정을 연결하며, 이메일 답변을 요청한 경우에만 회신 이메일을 추가로 보관해요.</td>
                <td className="border border-slate-300 p-2">접수·처리 및 본인 내역 조회. 선택한 이메일 회신은 Gmail 발송 기능을 사용해요.</td>
              </tr>
              <tr>
                <th scope="row" className="border border-slate-300 p-2 align-top">내 브라우저에만 보관</th>
                <td className="border border-slate-300 p-2">로그인하지 않고 입력한 이사 조건(서버로 보내지 않고 이 브라우저에 임시 보관)</td>
                <td className="border border-slate-300 p-2">새로고침해도 입력값 유지</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p>메모는 자유롭게 적을 수 있는 칸이라 민감한 정보가 들어갈 수 있어요. 적지 마세요.</p>
      </section>

      <section aria-labelledby="not-collect" className="space-y-2">
        <h2 id="not-collect" className="text-xl font-bold">수집하지 않는 항목</h2>
        <ul className="list-disc pl-5">
          <li>주민등록번호</li>
          <li>계좌번호</li>
          <li>증빙서류</li>
          <li>상세 주소</li>
        </ul>
        <p>{F.F2}</p>
      </section>

      <section aria-labelledby="keep" className="space-y-2">
        <h2 id="keep" className="text-xl font-bold">보관·삭제</h2>
        <p>저장한 계획은 '내 계획'에서 삭제할 수 있어요. 삭제하면 해당 계획의 업무 상태, 메모, 이전에 저장한 방맞춤 내용도 함께 삭제돼요.</p>
        <Todo>보관 기간, 계정(회원 탈퇴) 삭제 방법, 파기 절차는 정해지지 않았어요. 현재 계정을 삭제하는 기능은 없어요.</Todo>
        <Todo>개인정보 처리 위탁·국외 이전 여부, 이용자 권리 행사 방법 등 법에서 요구하는 항목은 팀이 검토해 채워야 해요.</Todo>
      </section>

      <section aria-labelledby="contact" className="space-y-2">
        <h2 id="contact" className="text-xl font-bold">문의</h2>
        <Todo>개인정보 문의처(담당자·연락 방법)가 정해지지 않았어요.</Todo>
        <p>화면 하단의 '문의 및 오류 신고' 또는 업무 상세의 '정보 오류 신고'로 접수할 수 있어요. 로그인한 사용자는 나의 터전에서 내역과 공개 답변을 확인할 수 있어요.</p>
      </section>
    </article>
  );
}
