import { Link } from 'react-router-dom';
import { usePageTitle } from '../lib/hooks';
export function AboutPage() {
  usePageTitle('서비스 계획');
  return <div className="about-page">
    <div className="about-intro"><p className="eyebrow">A PLACE TO BEGIN AGAIN</p><h1>주소가 바뀌면,<br />생활도 달라지니까.</h1><p>새터는 이사 전후 달라지는 조건을 비교하고,<br />새로운 일상을 준비하는 데 필요한 정보를 연결하는 서비스예요.</p><Link className="solid-link" to="/start">나의 이사 준비하기 →</Link></div>
    <section className="concept-board"><div className="concept-art" role="img" aria-label="집과 길, 새로운 생활을 표현한 서비스 컨셉 일러스트"><div className="concept-sun"/><div className="concept-path"/><div className="concept-home">⌂</div><span>YOUR NEXT CHAPTER</span></div><div><p className="eyebrow">OUR CONCEPT</p><h2>정보를 찾는 시간은 줄이고,<br />새 일상에 집중하도록.</h2><p>낯선 지역에서 필요한 행정 절차와 지원 정책을 일일이 찾는 불편함에서 시작했어요. 내 상황에 맞는 정보를 모으고, 하나씩 확인하며 준비할 수 있는 작은 안내서를 지향해요.</p><div className="concept-tags"><span>나에게 맞는 정보</span><span>확인 가능한 출처</span><span>이어지는 준비</span></div></div></section>
    <section className="about-grid">{[['01','비교하고','이전·이후 지역, 가구 구성, 주거 형태를 입력해요.'],['02','확인하고','조건에 따른 할 일과 정책 후보를 공식 출처와 함께 확인해요.'],['03','이어가요','나의 터전에 계획을 저장하고 진행 상황과 문의 답변을 확인해요.']].map(([n,t,d])=><article className="surface" key={n}><p className="eyebrow">{n} / OUR FLOW</p><h2>{t}</h2><p>{d}</p></article>)}</section>
    <aside className="service-boundary"><h2>안내와 신청은 달라요.</h2><p>새터는 신청이나 서류 제출을 대신하지 않아요. 정책은 지원 가능성을 살펴보는 후보이며 최종 자격·기한은 공식 기관에서 확인해 주세요. 현재 일부 업무 규칙은 개발용 SAMPLE 데이터예요. 방맞춤은 추후 확장 기능으로 보류 중이에요.</p></aside>
  </div>;
}
