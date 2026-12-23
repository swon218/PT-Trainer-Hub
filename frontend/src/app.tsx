import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { CalendarDays, ClipboardList, IdCard, LoaderCircle, LogOut, MessageSquare, Settings, Users } from 'lucide-react';
import { toast, Toaster } from 'sonner';
import { api, expiredLink, supabase } from './lib/api.ts';
import { clearDrafts } from './lib/draft.ts';
import type { State } from './lib/domain.ts';
import { Brand, type Run } from './ui';
import { Auth, NewPassword } from './auth';
import Dashboard from './dashboard';
import DesktopDashboard from './desktop-dashboard';
import Groups from './groups';
import Messaging from './messaging';
import { ClientList, MemberDetail, ReportMembers } from './clients';
import { MemberList } from './members';
import SessionForm from './session-form';
import SessionView from './session-view';

const tabs = [
  { path: 'dashboard', label: '대시보드', icon: CalendarDays },
  { path: 'members', label: '회원', icon: Users },
  { path: 'messages', label: '문자', icon: MessageSquare },
  { path: 'manage', label: '회원관리', icon: IdCard },
  { path: 'report', label: 'PT 리포트', icon: ClipboardList },
  { path: 'settings', label: '설정', icon: Settings },
];
const messageTabs = [['', '문자 준비'], ['groups', '그룹 관리'], ['history', '문자 기록']];
const watchHash = (notify: () => void) => { window.addEventListener('hashchange', notify); return () => window.removeEventListener('hashchange', notify); };
const useRoute = () => useSyncExternalStore(watchHash, () => location.hash).replace(/^#\/?/, '').split('/');
// styles.css의 PC 화면 기준과 같은 값이다.
const wide = matchMedia('(min-width:1024px)');
const watchWide = (notify: () => void) => { wide.addEventListener('change', notify); return () => wide.removeEventListener('change', notify); };

export default function App() {
  const [user, setUser] = useState<string | null | undefined>(undefined), [resetting, setResetting] = useState(false);
  useEffect(() => { const { data } = supabase.auth.onAuthStateChange((event, session) => { setUser(session?.user.id ?? null); if (event === 'PASSWORD_RECOVERY') setResetting(true); if (event === 'SIGNED_OUT') location.hash = ''; /* 다음 로그인은 대시보드에서 시작한다 */ }); return () => data.subscription.unsubscribe(); }, []);
  useEffect(() => { if (expiredLink) toast.error('링크가 만료되었거나 이미 사용되었습니다. 이미 확인했다면 로그인하고, 아니면 메일을 다시 요청해 주세요.', { id: 'link', duration: 15000 }); }, []);
  return <>{user === undefined ? <Loading /> : !user ? <Auth /> : resetting ? <NewPassword onDone={() => setResetting(false)} /> : <Workspace key={user} />}<Toaster position="top-center" theme="light" richColors /></>;
}

const Loading = () => <div className="center-screen"><Brand /><LoaderCircle className="spin" /><p>내 회원 공간을 불러오는 중입니다.</p></div>;

function Workspace() {
  const [state, setState] = useState<State | null>(null), [fatal, setFatal] = useState(''), [busy, setBusy] = useState(false), [composeGroup, setComposeGroup] = useState<string | null>(null);
  const lock = useRef(false), desktop = useSyncExternalStore(watchWide, () => wide.matches);
  const [page = '', id = '', sub = '', date = ''] = useRoute();
  const refresh = useCallback(async () => { setState(await api<State>('GET', '/state')); setFatal(''); }, []);
  const load = useCallback(() => { refresh().catch(e => setFatal(e.message)); }, [refresh]);
  useEffect(load, [load]);
  useEffect(() => { window.scrollTo(0, 0); }, [page, id, sub]);
  const run: Run = useCallback(async work => {
    if (lock.current) return false;
    lock.current = true; setBusy(true);
    try { await work(); await refresh(); return true; } catch (e) { toast.error((e as Error).message); return false; } finally { lock.current = false; setBusy(false); }
  }, [refresh]);

  if (!state) return fatal ? <div className="center-screen"><Brand /><div role="alert" className="error">{fatal}</div><button className="primary" onClick={() => { setFatal(''); load(); }}>다시 시도</button><button className="text-button" onClick={() => supabase.auth.signOut({ scope: 'local' })}>로그아웃</button></div> : <Loading />;

  const shared = { state, busy, run };
  const pending = state.messages.flatMap(m => m.batches).filter(b => b.status === 'unknown').length;
  const member = state.members.find(m => m.id === id);
  // 입력 화면에서는 하단 탭을 숨긴다. 잘못 눌러 고른 사진을 잃지 않게 하기 위해서다.
  const writing = (page === 'members' && sub === 'new') || (page === 'sessions' && sub === 'edit');
  // 회원 한 명의 화면(#/members/id)과 수업 화면은 회원관리에 속한다.
  const tab = page === 'sessions' || (page === 'members' && id) ? 'manage' : tabs.some(t => t.path === page) ? page : 'dashboard';
  let content;
  if (page === 'sessions' && id) content = sub === 'edit' ? <SessionForm key={id} {...shared} sessionId={id} /> : <SessionView key={id} {...shared} id={id} />;
  else if (page === 'members' && id) content = member ? sub === 'new' ? <SessionForm key={id + date} {...shared} memberId={id} date={/^\d{4}-\d\d-\d\d$/.test(date) ? date : undefined} /> : <MemberDetail key={id} {...shared} member={member} /> : <p className="notice">회원을 찾을 수 없습니다. <a href="#/manage">회원관리로</a></p>;
  else if (tab === 'dashboard') content = desktop ? <DesktopDashboard {...shared} /> : <Dashboard {...shared} />;
  else if (tab === 'members') content = <MemberList {...shared} />;
  else if (tab === 'manage') content = <ClientList {...shared} />;
  else if (tab === 'report') content = <ReportMembers state={state} />;
  else if (tab === 'settings') content = <SettingsPage {...shared} />;
  return <>
    <header className="topbar"><Brand /><span className="muted small">{state.trainer.name}님</span></header>
    <main className={writing ? 'content writing' : tab === 'dashboard' && desktop ? 'content wide' : 'content'}>
      {content}
      {/* 탭을 옮겨 다녀도 작성 중인 문자가 남도록 숨기기만 한다. */}
      <div hidden={tab !== 'messages'}>
        <h1>문자</h1>
        <nav className="subtabs" aria-label="문자 메뉴">{messageTabs.map(([path, label]) => <a key={path} href={'#/messages/' + path} aria-current={id === path ? 'page' : undefined}>{label}{path === 'history' && pending > 0 && <span className="count">{pending}</span>}</a>)}</nav>
        <div hidden={id === 'groups'}><Messaging {...shared} mode={id === 'history' ? 'history' : 'compose'} refresh={refresh} initialGroup={composeGroup} onGroupConsumed={() => setComposeGroup(null)} onManage={() => { location.hash = '#/messages/groups'; }} onHistory={() => { location.hash = '#/messages/history'; }} /></div>
        {tab === 'messages' && id === 'groups' && <Groups {...shared} onCompose={g => { setComposeGroup(g); location.hash = '#/messages/'; }} />}
      </div>
    </main>
    {!writing && <nav className="bottom-nav" aria-label="주 메뉴">{tabs.map(t => <a key={t.path} href={'#/' + t.path} aria-current={tab === t.path ? 'page' : undefined}><t.icon size={21} /><span>{t.label}</span></a>)}</nav>}
  </>;
}

function SettingsPage({ state, busy, run }: { state: State; busy: boolean; run: Run }) {
  const [name, setName] = useState(state.trainer.name);
  return <><h1>설정</h1>
    <section className="panel"><form className="stack" onSubmit={e => { e.preventDefault(); run(async () => { await api('PUT', '/trainer', { body: { name } }); toast.success('저장했습니다.'); }); }}>
      <label>트레이너 이름<input required maxLength={40} value={name} onChange={e => setName(e.target.value)} /><small className="muted">리포트 카드에 “{name} 트레이너”로 표시됩니다.</small></label>
      <label>이메일<input value={state.trainer.email} disabled /></label>
      <button className="primary" disabled={busy}>저장</button>
    </form></section>
    <section className="panel stack"><p className="muted small">로그아웃하면 이 휴대폰에 임시 저장된, 작성 중인 리포트도 지워집니다.</p><button className="secondary" onClick={() => { clearDrafts(); supabase.auth.signOut({ scope: 'local' }); }}><LogOut size={17} />로그아웃</button></section></>;
}
