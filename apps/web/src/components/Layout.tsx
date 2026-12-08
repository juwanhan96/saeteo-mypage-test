import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { Icon } from './Icon';
import { Button } from './ui';
import { useToast } from './Toast';
import { SupportDialog } from './SupportDialog';

export function Layout() {
  const auth = useAuth(); const loc = useLocation(); const nav = useNavigate(); const toast = useToast();
  const main = useRef<HTMLElement>(null);
  const [menu, setMenu] = useState(false); const [support, setSupport] = useState(false);
  const [dark, setDark] = useState(() => { try { return localStorage.getItem('saeteo.theme') === 'dark'; } catch { return false; } });
  useLayoutEffect(() => { document.documentElement.classList.toggle('dark', dark); }, [dark]);
  useEffect(() => { setMenu(false); window.scrollTo(0,0); }, [loc.pathname]);
  const toggle = () => { setDark(v => !v); try { localStorage.setItem('saeteo.theme', dark ? 'light' : 'dark'); } catch { /* 선택은 현재 화면에 유지 */ } };
  const logout = async () => { try { await auth.logout(); nav('/'); } catch { toast.show('error', '로그아웃하지 못했어요. 다시 시도해 주세요.'); } };
  const links = <><NavLink to="/about">서비스 계획</NavLink><NavLink to="/start">이사 준비</NavLink><NavLink to="/mypage">나의 터전</NavLink>{auth.user?.isAdmin && <NavLink to="/admin">관리지 페이지</NavLink>}</>;
  const home = loc.pathname === '/';
  return <div className={`site-shell ${home ? 'is-home' : ''}`}>
    <a className="sr-only focus:not-sr-only" href="#main">본문 바로가기</a>
    <header className="setter-header">
      <Link className="setter-brand" to="/" aria-label="새터(가칭) 홈"><b>새터<span>(가칭)</span></b></Link>
      <nav className="setter-nav" aria-label="주 메뉴">{links}</nav>
      <div className="setter-account">
        {auth.user && <span className="account-name">{auth.user.displayName}님</span>}
        {auth.status === 'loading' ? <span className="small">확인 중</span> : auth.status === 'error' ? <Button onClick={() => void auth.refresh()}>다시 확인</Button> : auth.user ? <button className="outline-link" onClick={() => void logout()}>로그아웃</button> : <Link className="outline-link" to="/login" state={{ from: loc.pathname }}>로그인</Link>}
        <button className="theme-toggle" aria-label={dark ? '라이트 모드로 전환' : '다크 모드로 전환'} title={dark ? '라이트 모드' : '다크 모드'} aria-pressed={dark} onClick={toggle}><Icon name={dark ? 'sun' : 'moon'} /></button>
        <button className="mobile-nav-toggle" aria-label={menu ? '메뉴 닫기' : '메뉴 열기'} aria-expanded={menu} aria-controls="setter-mobile-nav" onClick={() => setMenu(v => !v)}><Icon name={menu ? 'close' : 'menu'} /></button>
      </div>
    </header>
    {menu && <nav id="setter-mobile-nav" className="mobile-setter-nav" aria-label="모바일 주 메뉴">{links}</nav>}
    <main id="main" ref={main} tabIndex={-1} className={`site-main ${home ? 'home-main' : ''}`}><Outlet /></main>
    <footer className="setter-footer"><span>새로운 생활의 시작, 새터. 공식 신청과 최종 자격 확인은 해당 기관에서 진행해 주세요.</span><div><Link to="/privacy">개인정보처리방침</Link><button onClick={() => setSupport(true)}>문의 및 오류 신고</button></div></footer>
    <SupportDialog open={support} onClose={() => setSupport(false)} />
  </div>;
}
