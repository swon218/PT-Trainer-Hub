import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type FormEvent } from 'react';
import { ClipboardList, LoaderCircle, LogOut, MessageSquare, Settings, Users } from 'lucide-react';
import { toast, Toaster } from 'sonner';
import { api, supabase } from './lib/api.ts';
import { clearDrafts } from './lib/draft.ts';
import type { State } from './lib/domain.ts';
import { Brand, type Run } from './ui';
import Groups from './groups';
import Messaging from './messaging';
import { MemberDetail, MemberList, ReportMembers } from './members';
import SessionForm from './session-form';
import SessionView from './session-view';

const tabs = [
  { path: 'members', label: '회원', icon: Users },
  { path: 'report', label: 'PT 리포트', icon: ClipboardList },
  { path: 'messages', label: '문자', icon: MessageSquare },
  { path: 'settings', label: '설정', icon: Settings },
];
const messageTabs = [['', '문자 준비'], ['groups', '그룹 관리'], ['history', '문자 기록']];
const watchHash = (notify: () => void) => { window.addEventListener('hashchange', notify); return () => window.removeEventListener('hashchange', notify); };
const useRoute = () => useSyncExternalStore(watchHash, () => location.hash).replace(/^#\/?/, '').split('/');

export default function App() {
  const [user, setUser] = useState<string | null | undefined>(undefined);
  useEffect(() => { const { data } = supabase.auth.onAuthStateChange((_, session) => setUser(session?.user.id ?? null)); return () => data.subscription.unsubscribe(); }, []);
  return <>{user === undefined ? <Loading /> : user ? <Workspace key={user} /> : <Login />}<Toaster position="top-center" theme="light" richColors /></>;
}

const Loading = () => <div className="center-screen"><Brand /><LoaderCircle className="spin" /><p>내 회원 공간을 불러오는 중입니다.</p></div>;

function Login() {
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true); setError('');
    const { error } = await supabase.auth.signInWithPassword({ email: String(f.get('email')).trim(), password: String(f.get('password')) });
    if (error) setError(error.code === 'invalid_credentials' ? '이메일 또는 비밀번호가 일치하지 않습니다.' : '로그인하지 못했습니다. 인터넷 연결을 확인하고 다시 시도해 주세요.');
    setBusy(false);
  }
  return <main className="login"><Brand /><h1>다시 만나 반가워요</h1><p className="muted">트레이너 계정으로 로그인해 주세요.</p>
    <form className="stack" onSubmit={submit}>
      <label>이메일<input type="email" name="email" required autoComplete="email" /></label>
      <label>비밀번호<input type="password" name="password" required autoComplete="current-password" /></label>
      {error && <div role="alert" className="error">{error}</div>}
      <button className="primary" disabled={busy}>{busy ? '잠시만 기다려 주세요…' : '로그인'}</button>
    </form></main>;
}

function Workspace() {
  const [state, setState] = useState<State | null>(null), [fatal, setFatal] = useState(''), [busy, setBusy] = useState(false), [composeGroup, setComposeGroup] = useState<string | null>(null);
  const lock = useRef(false);
  const [page = '', id = '', sub = ''] = useRoute();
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
  const tab = page === 'sessions' ? 'members' : tabs.some(t => t.path === page) ? page : 'members';
  let content;
  if (page === 'sessions' && id) content = sub === 'edit' ? <SessionForm key={id} {...shared} sessionId={id} /> : <SessionView key={id} {...shared} id={id} />;
  else if (tab === 'members' && id) content = member ? sub === 'new' ? <SessionForm key={id} {...shared} memberId={id} /> : <MemberDetail key={id} {...shared} member={member} /> : <p className="notice">회원을 찾을 수 없습니다. <a href="#/members">회원 목록으로</a></p>;
  else if (tab === 'members') content = <MemberList {...shared} />;
  else if (tab === 'report') content = <ReportMembers state={state} />;
  else if (tab === 'settings') content = <SettingsPage {...shared} />;
  return <>
    <header className="topbar"><Brand /><span className="muted small">{state.trainer.name}님</span></header>
    <main className={writing ? 'content writing' : 'content'}>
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
