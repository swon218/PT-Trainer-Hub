import { useState, type FormEvent, type ReactNode } from 'react';
import { toast } from 'sonner';
import { supabase } from './lib/api.ts';
import { Brand } from './ui';

const errors: Record<string, string> = {
  invalid_credentials: '이메일 또는 비밀번호가 일치하지 않습니다.',
  user_already_exists: '이미 가입한 이메일입니다. 로그인해 주세요.',
  email_exists: '이미 가입한 이메일입니다. 로그인해 주세요.',
  email_address_invalid: '사용할 수 없는 이메일 주소입니다. 다시 확인해 주세요.',
  weak_password: '너무 쉬운 비밀번호입니다. 더 길게, 여러 종류의 글자를 섞어 주세요.',
  same_password: '지금 쓰는 비밀번호와 다른 비밀번호를 입력해 주세요.',
  signup_disabled: '지금은 새로 가입할 수 없습니다.',
  // Supabase 기본 메일은 프로젝트 팀원에게만 간다. SMTP를 연결하면 사라지는 오류다.
  email_address_not_authorized: '이 주소로는 아직 메일을 보낼 수 없습니다. 운영자에게 알려 주세요.',
  over_email_send_rate_limit: '메일을 너무 자주 요청했습니다. 잠시 뒤 다시 시도해 주세요.',
  over_request_rate_limit: '요청이 너무 많습니다. 잠시 뒤 다시 시도해 주세요.',
};
const errorText = (error: { code?: string }) => errors[error.code ?? ''] ?? '처리하지 못했습니다. 인터넷 연결을 확인하고 다시 시도해 주세요.';
const emailRedirectTo = location.origin;

const screens = {
  login: { title: '다시 만나 반가워요', lead: '트레이너 계정으로 로그인해 주세요.', action: '로그인' },
  signup: { title: '트레이너 회원가입', lead: '회원과 수업 기록은 내 계정에만 저장됩니다.', action: '가입하기' },
  forgot: { title: '비밀번호 재설정', lead: '가입한 이메일로 새 비밀번호를 정하는 링크를 보냅니다.', action: '링크 보내기' },
};
type Mode = keyof typeof screens;

const Password = ({ isNew }: { isNew: boolean }) => <label>비밀번호
  <input type="password" name="password" required minLength={isNew ? 8 : undefined} autoComplete={isNew ? 'new-password' : 'current-password'} />
  {isNew && <small className="muted">8자 이상</small>}</label>;

function useSubmit(work: (form: FormData) => Promise<string | void>) {
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setBusy(true); setError('');
    setError(await work(form) ?? '');
    setBusy(false);
  }
  return { busy, error, setError, submit };
}
const Submit = ({ busy, error, children }: { busy: boolean; error: string; children: ReactNode }) => <>
  {error && <div role="alert" className="error">{error}</div>}
  <button className="primary" disabled={busy}>{busy ? '잠시만 기다려 주세요…' : children}</button></>;

export function Auth() {
  const [mode, setMode] = useState<Mode>('login'), [sent, setSent] = useState<{ kind: 'signup' | 'forgot'; email: string } | null>(null);
  const { busy, error, setError, submit } = useSubmit(async form => {
    const email = String(form.get('email')).trim(), password = String(form.get('password'));
    if (mode === 'forgot') {
      const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: emailRedirectTo });
      if (error) return errorText(error);
      setSent({ kind: 'forgot', email });
    } else if (mode === 'signup') {
      const { data, error } = await supabase.auth.signUp({ email, password, options: { emailRedirectTo, data: { name: String(form.get('name')).trim() } } });
      if (error) return errorText(error);
      if (!data.session) setSent({ kind: 'signup', email });
    } else {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error?.code === 'email_not_confirmed') setSent({ kind: 'signup', email });
      else if (error) return errorText(error);
    }
  });
  const go = (next: Mode) => { setMode(next); setSent(null); setError(''); };

  if (sent) return <Sent {...sent} onLogin={() => go('login')} onForgot={() => go('forgot')} />;
  const { title, lead, action } = screens[mode];
  return <main className="login"><Brand /><h1>{title}</h1><p className="muted">{lead}</p>
    <form key={mode} className="stack" onSubmit={submit}>
      {mode === 'signup' && <label>이름<input name="name" required maxLength={40} pattern=".*\S.*" autoComplete="name" /><small className="muted">리포트 카드에 “○○○ 트레이너”로 표시됩니다.</small></label>}
      <label>이메일<input type="email" name="email" required autoComplete="email" /></label>
      {mode !== 'forgot' && <Password isNew={mode === 'signup'} />}
      <Submit busy={busy} error={error}>{action}</Submit>
    </form>
    <div className="login-links">{mode === 'login'
      ? <><button className="text-button" disabled={busy} onClick={() => go('signup')}>회원가입</button><button className="text-button neutral" disabled={busy} onClick={() => go('forgot')}>비밀번호를 잊었어요</button></>
      : <button className="text-button" disabled={busy} onClick={() => go('login')}>로그인으로 돌아가기</button>}</div></main>;
}

function Sent({ kind, email, onLogin, onForgot }: { kind: 'signup' | 'forgot'; email: string; onLogin: () => void; onForgot: () => void }) {
  const [busy, setBusy] = useState(false);
  async function resend() {
    setBusy(true);
    const { error } = kind === 'signup'
      ? await supabase.auth.resend({ type: 'signup', email, options: { emailRedirectTo } })
      : await supabase.auth.resetPasswordForEmail(email, { redirectTo: emailRedirectTo });
    if (error) toast.error(errorText(error)); else toast.success('메일을 다시 요청했습니다.');
    setBusy(false);
  }
  return <main className="login"><Brand /><h1>메일을 확인해 주세요</h1>
    <p><strong>{email}</strong></p>
    {/* 가입 여부를 남이 알아낼 수 없도록 Supabase는 이미 가입한 주소에도 성공으로 답한다. */}
    <p className="muted">{kind === 'signup'
      ? '메일의 링크를 누르면 가입이 끝납니다. 이미 가입한 이메일이면 메일이 오지 않으니 로그인하거나 비밀번호를 재설정해 주세요.'
      : '가입한 이메일이라면 새 비밀번호를 정하는 링크가 도착합니다.'} 보이지 않으면 스팸함도 확인해 주세요.</p>
    <button className="primary" onClick={onLogin}>로그인으로 돌아가기</button>
    <div className="login-links"><button className="text-button" disabled={busy} onClick={resend}>메일 다시 보내기</button>
      {kind === 'signup' && <button className="text-button neutral" disabled={busy} onClick={onForgot}>비밀번호를 잊었어요</button>}</div></main>;
}

export function NewPassword({ onDone }: { onDone: () => void }) {
  const { busy, error, submit } = useSubmit(async form => {
    const { error } = await supabase.auth.updateUser({ password: String(form.get('password')) });
    if (error) return errorText(error);
    toast.success('비밀번호를 바꿨습니다.');
    onDone();
  });
  return <main className="login"><Brand /><h1>새 비밀번호</h1><p className="muted">앞으로 로그인할 때 쓸 비밀번호를 정해 주세요.</p>
    <form className="stack" onSubmit={submit}><Password isNew /><Submit busy={busy} error={error}>비밀번호 바꾸기</Submit></form></main>;
}
