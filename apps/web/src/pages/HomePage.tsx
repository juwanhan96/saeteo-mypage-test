import { Link } from 'react-router-dom';
import { usePageTitle } from '../lib/hooks';
export function HomePage() {
  usePageTitle('새로운 터전을 준비하는 가장 쉬운 시작');
  return <div className="home-canvas">
    <section className="landing-hero">
      <div className="hero-copy"><p className="eyebrow">YOUR NEXT CHAPTER</p><h1>이사 너머의 일상,<br /><em>새터에서 시작해요.</em></h1><p className="hero-description">달라지는 생활부터 놓치기 쉬운 할 일까지.<br />나의 상황에 맞는 이사 준비를 한곳에서 만나보세요.</p><div className="hero-actions"><Link className="solid-link" to="/start">내 이사 준비 시작하기 <span>↗</span></Link><Link className="hero-secondary" to="/about">서비스 알아보기 →</Link></div><p className="hero-note">가입 없이 먼저 확인하고, 내 계획으로 이어가세요.</p></div>
      <div className="preview-scene" aria-label="정착 계획 예시 미리보기">
        <div className="scene-orbit" /><div className="scene-house"><svg viewBox="0 0 240 200" aria-hidden="true"><path d="M25 83 120 12 215 83v105H25Z" fill="currentColor" opacity=".14"/><path d="m20 85 100-75 100 75M40 72v110h160V72M100 182v-63h40v63M65 93h20v24H65M160 93h20v24h-20" fill="none" stroke="currentColor" strokeWidth="3"/></svg></div>
        <div className="preview-card"><div className="preview-top"><span className="pill">나의 정착 계획</span><span className="small">예시 미리보기</span></div><h2>새로운 시작을 위한 준비</h2><div className="preview-places"><div><small>지금의 생활</small><strong>서울</strong><span>가족과 함께</span></div><b>→</b><div><small>새로운 터전</small><strong>세종</strong><span>나만의 첫 공간</span></div></div><div className="preview-progress"><span>정착 준비 진행률</span><b>33%</b></div><div className="setter-bar"><i style={{width:'33%'}} /></div><div className="preview-task"><span className="tiny-check">✓</span> 이사 후 확인할 일 정리<span className="pill">체크리스트</span></div><div className="preview-task"><span className="tiny-check">↗</span> 나에게 맞는 지원 정책<span className="pill">정책 후보</span></div></div>
        <span className="floating-note">작은 준비가 모여, 든든한 새 출발.</span>
      </div>
    </section>
    <section className="home-features" aria-label="주요 기능"><Link to="/start"><span className="feature-number">01</span><div><h2>생활 변화 알아보기</h2><p>이사 전후 조건을 비교해 달라지는 일상을 확인해요.</p></div><span>↗</span></Link><Link to="/start"><span className="feature-number">02</span><div><h2>할 일과 정책 모아보기</h2><p>체크리스트와 공식 출처로 준비의 방향을 잡아요.</p></div><span>↗</span></Link><Link to="/mypage"><span className="feature-number">03</span><div><h2>나의 터전 관리하기</h2><p>내 계획, 준비 현황, 문의 답변까지 한곳에서.</p></div><span>↗</span></Link></section>
  </div>;
}
