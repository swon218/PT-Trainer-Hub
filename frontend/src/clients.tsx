import { useCallback, useEffect, useState } from 'react';
import { CalendarCheck, ChevronRight, MessageSquare, Pencil, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { api } from './lib/api.ts';
import { clientSorts, displayPhone, matches, type Member, type State } from './lib/domain.ts';
import { exerciseText, LOW, parseNumber, reportDate, today, type Exercise, type Package, type Photo, type Progress, type SessionRow } from './lib/pt.ts';
import { CheckLabel, Confirm, Empty, Modal, Pick, SearchBox, useNewId, type ConfirmRequest, type Run } from './ui';
import Inbody, { type InbodyPhoto } from './inbody';
import { MemberForm, memberInput, text, type Shared } from './members';

const dot = (day: string) => day.replaceAll('-', '.');
function ProgressLine({ pt }: { pt: Progress | null }) {
  if (!pt) return <span className="muted small">PT 묶음 없음</span>;
  return <span className="small">{pt.used} / {pt.total}회 · <span className={pt.remaining_all <= LOW ? 'low' : ''}>잔여 {pt.remaining_all}회</span>{pt.last_date && <span className="muted"> · 마지막 {pt.last_date.slice(5).replace('-', '.')}</span>}</span>;
}

/** '회원관리' 탭: 회원(연락처) 가운데 PT 결제를 등록한 사람만 모은다. */
export function ClientList({ state, busy, run }: Shared) {
  const [query, setQuery] = useState(''), [sort, setSort] = useState<keyof typeof clientSorts>('name'), [adding, setAdding] = useState(false);
  const clients = state.members.filter(m => m.pt), visible = clients.filter(m => matches(m, query)).sort(clientSorts[sort].compare);
  return <>
    <div className="row-between"><h1>회원관리</h1><button className="primary" onClick={() => setAdding(true)}><Plus size={18} />PT 회원 등록</button></div>
    <section className="panel">
      {!clients.length ? <Empty title="아직 PT 회원이 없어요">‘PT 회원 등록’을 눌러<br />회원 탭의 연락처에서 PT를 결제한 사람을 고르세요.</Empty> : <>
        <div className="list-toolbar"><SearchBox value={query} onChange={setQuery} /><Pick label="정렬" value={sort} onChange={v => setSort(v as typeof sort)} options={Object.entries(clientSorts).map(([value, { label }]) => ({ value, label }))} /></div>
        <span className="muted small">{visible.length}명</span>
        {!visible.length && <Empty title="검색 결과가 없어요">다른 이름이나 번호로 검색해 주세요.</Empty>}
        <ul className="rows">{visible.map(m => <li key={m.id}><a className="row" href={'#/members/' + m.id}><span className="grow"><strong>{m.name}</strong>{m.pt?.registered_on && <span className="muted small"> 등록 {dot(m.pt.registered_on)}</span>}<br /><ProgressLine pt={m.pt} /></span><ChevronRight size={18} /></a></li>)}</ul></>}
    </section>
    <RegisterClients open={adding} onClose={() => setAdding(false)} state={state} busy={busy} run={run} />
  </>;
}

/** 연락처에서 한 명씩 골라 결제 회차와 동의를 등록한다. 저장하면 목록으로 돌아가 다음 사람을 이어서 등록한다. */
export function RegisterClients({ open, onClose, state, busy, run }: Shared & { open: boolean; onClose: () => void }) {
  const [query, setQuery] = useState(''), [picked, setPicked] = useState<Member | null>(null);
  const others = state.members.filter(m => !m.pt), found = others.filter(m => matches(m, query)).sort(clientSorts.name.compare);
  const close = () => { if (!busy) { setPicked(null); setQuery(''); onClose(); } };
  return <Modal open={open} onClose={close} title="PT 회원 등록" description={picked ? '결제한 회차를 입력하고, 회원에게 받은 동의를 체크하세요.' : '회원 탭의 연락처 중에서 PT를 결제한 사람을 고르세요.'}>
    {picked ? <>
      <div className="row-between"><span><strong className="big">{picked.name}</strong> <span className="muted small">{displayPhone(picked.phone)}</span></span><button className="text-button" disabled={busy} onClick={() => setPicked(null)}>다른 사람 고르기</button></div>
      <RegisterForm key={picked.id} member={picked} busy={busy} run={run} onDone={() => { setPicked(null); setQuery(''); }} />
    </> : !others.length ? <Empty title={state.members.length ? '모든 회원이 PT 회원입니다' : '회원 탭에 등록된 사람이 없어요'} action={<a className="primary" href="#/members">회원 탭으로 가기</a>}>새로운 사람은 회원 탭에서 연락처를 먼저 추가해 주세요.</Empty> : <>
      <SearchBox value={query} onChange={setQuery} />
      <div className="member-picker" role="group" aria-label="회원 선택">{found.slice(0, 50).map(m => <button className="pick-row" key={m.id} onClick={() => setPicked(m)}><strong>{m.name}</strong><span className="muted small">{displayPhone(m.phone)}</span></button>)}{!found.length && <p className="muted small">검색 결과가 없어요. 새로운 사람은 회원 탭에서 연락처를 먼저 추가해 주세요.</p>}{found.length > 50 && <p className="muted small">이름을 검색하면 나머지 {found.length - 50}명도 볼 수 있습니다.</p>}</div>
    </>}
  </Modal>;
}

function RegisterForm({ member, busy, run, onDone }: { member: Member; busy: boolean; run: Run; onDone: () => void }) {
  const packageId = useNewId();
  const [photo, setPhoto] = useState(member.photo_consent_at), [ai, setAi] = useState(member.ai_consent_at);
  const stamp = (b: boolean) => b ? new Date().toISOString() : null;
  return <form className="stack" onSubmit={async e => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    if (await run(async () => {
      const body = packageBody(f, member.id);
      await api('PUT', '/members/' + member.id, { body: { ...memberInput(member), photo_consent_at: photo, ai_consent_at: ai } });
      await api('PUT', '/packages/' + packageId, { body });
      toast.success(member.name + ' 회원을 PT 회원으로 등록했습니다.');
    })) onDone();
  }}>
    <PackageFields />
    <div><CheckLabel checked={!!photo} onChange={b => setPhoto(stamp(b))}>회원에게 사진 저장 동의를 받았습니다</CheckLabel>
      <CheckLabel checked={!!ai} onChange={b => setAi(stamp(b))}>회원에게 AI 분석 동의를 받았습니다</CheckLabel></div>
    <button className="primary" disabled={busy}>{busy ? '저장 중…' : 'PT 회원으로 등록'}</button>
  </form>;
}

/** 'PT 리포트' 탭: 기록할 회원 고르기 */
export function ReportMembers({ state }: { state: State }) {
  const [query, setQuery] = useState('');
  const clients = state.members.filter(m => m.pt), visible = clients.filter(m => matches(m, query)).sort(clientSorts.name.compare);
  return <><h1>PT 리포트</h1><p className="muted small">오늘 수업한 회원을 선택하세요.</p><section className="panel"><SearchBox value={query} onChange={setQuery} />
    {visible.length ? <ul className="rows">{visible.map(m => <li key={m.id}><a className="row" href={`#/members/${m.id}/new`}><span className="grow"><strong>{m.name}</strong><br /><ProgressLine pt={m.pt} /></span><ChevronRight size={18} /></a></li>)}</ul> : <Empty title={clients.length ? '검색 결과가 없어요' : '아직 PT 회원이 없어요'}>회원관리 탭에서 PT 회원을 먼저 등록해 주세요.</Empty>}
  </section></>;
}

function PackageFields({ value }: { value?: Package }) {
  return <div className="stack">
    <div className="two"><label>결제 회차<input name="total" required inputMode="numeric" defaultValue={value?.total_sessions ?? ''} placeholder="예: 30" /></label><label>이미 진행한 회차<input name="prior" inputMode="numeric" defaultValue={value?.prior_sessions || ''} placeholder="0" /></label></div>
    <div className="two"><label>결제일<input name="paid_on" type="date" defaultValue={value ? value.paid_on ?? '' : today()} /></label><label>만료일 (선택)<input name="expires_on" type="date" defaultValue={value?.expires_on ?? ''} /></label></div>
    <label>금액 (선택, 원)<input name="price" inputMode="numeric" defaultValue={value?.price ?? ''} /></label>
    <label>메모 (선택)<input name="package_memo" maxLength={2000} defaultValue={value?.memo ?? ''} /></label>
  </div>;
}
const packageBody = (f: FormData, member_id: string) => ({
  member_id, total_sessions: parseNumber(text(f, 'total') ?? '', '결제 회차'), prior_sessions: parseNumber(text(f, 'prior') ?? '', '이미 진행한 회차') ?? 0,
  paid_on: text(f, 'paid_on'), expires_on: text(f, 'expires_on'), price: parseNumber((text(f, 'price') ?? '').replaceAll(',', ''), '금액'), memo: text(f, 'package_memo'),
});
function PackageForm({ memberId, value, busy, run, onDone }: { memberId: string; value?: Package; busy: boolean; run: Run; onDone: () => void }) {
  const newId = useNewId();
  return <form className="stack" onSubmit={async e => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    if (await run(async () => {
      await api('PUT', '/packages/' + (value?.id ?? newId), { body: packageBody(f, memberId) });
      toast.success('결제 내역을 저장했습니다.');
    })) onDone();
  }}><PackageFields value={value} /><button className="primary" disabled={busy}>{busy ? '저장 중…' : '저장'}</button></form>;
}

type SessionResult = SessionRow & { exercises?: Exercise[]; photos?: Photo[] }; // 서버를 갱신하기 전에는 운동과 사진이 오지 않는다
type Detail = { packages: Package[]; sessions: SessionResult[]; inbody?: InbodyPhoto[] /* 서버를 갱신하기 전에는 없다 */; total_used: number };
export function MemberDetail({ state, member, busy, run }: Shared & { member: Member }) {
  const [detail, setDetail] = useState<Detail | null>(null), [error, setError] = useState(''), [confirm, setConfirm] = useState<ConfirmRequest | null>(null);
  const [editing, setEditing] = useState(false), [pack, setPack] = useState<Package | 'new' | null>(null);
  const load = useCallback(() => api<Detail>('GET', `/members/${member.id}/pt`).then(d => { setDetail(d); setError(''); }, e => setError(e.message)), [member.id]);
  useEffect(() => { load(); }, [load]);
  const pt = member.pt;
  const facts = [
    ['성별', member.gender], ['출생연도', member.birth_year], ['키', member.height_cm && `${member.height_cm}cm`], ['운동 목적', member.goal],
    ['목표 체중', member.target_weight && `${member.target_weight}kg`], ['목표 체지방률', member.target_body_fat && `${member.target_body_fat}%`],
    ['운동 경력', member.experience], ['시작일', member.start_date && dot(member.start_date)],
  ].filter(([, v]) => v);
  const consent = (key: 'photo_consent_at' | 'ai_consent_at', label: string, off: string) => {
    const at = member[key], save = (value: string | null) => api('PUT', '/members/' + member.id, { body: { ...memberInput(member), [key]: value } }).then(() => { toast.success(value ? `${label}를 기록했습니다.` : `${label}를 취소했습니다.`); });
    return <CheckLabel checked={!!at} onChange={b => { if (b) run(() => save(new Date().toISOString())); else setConfirm({ title: `${label}를 취소할까요?`, description: off, action: '동의 취소', run: () => save(null) }); }}>{label}<small className="muted">{at ? `${dot(new Date(at).toLocaleDateString('sv-SE'))} 받음` : '받지 않음'}</small></CheckLabel>;
  };
  return <>
    <a className="back" href="#/manage">← 회원관리</a>
    <div className="row-between"><h1>{member.name}</h1><button className="secondary" onClick={() => setEditing(true)}><Pencil size={16} />정보 수정</button></div>
    <section className="panel stack">
      {pt ? <div><strong className="big">{pt.used} / {pt.total}회 진행</strong><p className={pt.remaining_all <= LOW ? 'low' : 'muted'}>잔여 {pt.remaining_all}회{pt.remaining_all <= LOW && (pt.remaining_all ? ' · 재등록을 안내할 때예요' : ' · 재등록이 필요해요')}</p><p className="muted small">{[pt.registered_on && `PT 등록 ${dot(pt.registered_on)}`, detail && `누적 수업 ${detail.total_used}회`, pt.last_date && `마지막 수업 ${reportDate(pt.last_date)}`].filter(Boolean).join(' · ')}</p></div> : <p className="notice">PT 결제 회차를 등록하면 수업을 기록할 수 있습니다.</p>}
      {pt?.remaining_all ? <a className="primary" href={`#/members/${member.id}/new`}><CalendarCheck size={18} />오늘 PT 기록</a> : <button className="primary" onClick={() => setPack('new')}><Plus size={18} />{pt ? '재등록' : 'PT 결제 회차 등록'}</button>}
      <a className="secondary" href={'sms:' + member.phone}><MessageSquare size={17} />{displayPhone(member.phone)} 문자</a>
    </section>
    {member.injury_notes && <section className="panel warn"><h2>부상·통증 주의사항</h2><p className="pre">{member.injury_notes}</p></section>}
    {error && <div className="error" role="alert">{error} <button className="text-button" onClick={load}>다시 시도</button></div>}
    {pt && <section className="panel"><div className="row-between"><h2>결제 내역</h2><button className="text-button" onClick={() => setPack('new')}><Plus size={15} />재등록</button></div>
      <ul className="rows">{detail?.packages.map(p => <li className="row" key={p.id}><span className="grow"><strong>{p.total_sessions}회 결제</strong> <span className="small">{p.paid_on ? dot(p.paid_on) : '결제일 없음'}</span><br /><span className="muted small">{[`진행 ${p.used} · 잔여 ${p.remaining}`, p.expires_on && `만료 ${dot(p.expires_on)}`, p.prior_sessions > 0 && `앱 사용 전 ${p.prior_sessions}회`, p.price !== null && `${p.price.toLocaleString()}원`, p.memo].filter(Boolean).join(' · ')}</span></span><button className="icon-button" aria-label={p.total_sessions + '회 결제 수정'} onClick={() => setPack(p)}><Pencil size={17} /></button></li>)}</ul>
    </section>}
    <section className="panel"><h2>프로필</h2>
      {consent('photo_consent_at', '사진 저장 동의', '새 체형 사진을 저장할 수 없게 됩니다. 이미 저장한 사진은 지워지지 않습니다.')}
      {consent('ai_consent_at', 'AI 분석 동의', '동의한 날짜 기록이 지워집니다.')}
      {facts.length > 0 && <dl className="facts">{facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>}
    </section>
    {detail?.inbody && <Inbody memberId={member.id} photos={[...detail.inbody, ...detail.sessions.flatMap(s => (s.photos ?? []).filter(p => p.kind === '인바디 결과지').map(p => ({ id: p.id, url: p.url, measured_on: s.session_date, session: s })))]} busy={busy} run={run} reload={load} />}
    {detail && <section className="panel"><h2>수업 기록</h2>
      <p className="muted small">{detail.sessions.length ? '회차를 누르면 사진과 메모까지 펼쳐지고, 오른쪽 화살표를 누르면 PT 리포트가 열립니다.' : '아직 기록이 없습니다. PT를 기록하면 1회차부터 여기에 쌓입니다.'}</p>
      {detail.packages.map((p, i) => {
        const rows = detail.sessions.filter(s => s.package_id === p.id).sort((a, b) => a.session_no - b.session_no || a.session_date.localeCompare(b.session_date));
        return rows.length > 0 && <div key={p.id}>
          {detail.packages.length > 1 && <h3 className="day-title">{i + 1}번째 결제 · {p.total_sessions}회</h3>}
          {p.prior_sessions > 0 && <p className="muted small">앱을 쓰기 전에 진행한 {p.prior_sessions}회는 기록이 없습니다.</p>}
          <ul className="rows">{rows.map(s => <Result key={s.id} s={s} />)}</ul>
        </div>;
      })}
    </section>}
    <Modal open={editing} onClose={() => !busy && setEditing(false)} title="회원 정보 수정" description="이름과 휴대폰 번호 외에는 비워도 됩니다."><MemberForm profile state={state} member={member} busy={busy} run={run} onDone={() => setEditing(false)} /></Modal>
    <Modal open={!!pack} onClose={() => !busy && setPack(null)} title={pack === 'new' ? pt ? '재등록' : 'PT 결제 회차 등록' : '결제 내역 수정'} description={pack === 'new' && pt ? '새로 결제한 회차는 1부터 다시 셉니다. 남은 회차가 있으면 먼저 쓴 뒤 넘어갑니다.' : '이미 진행한 회차는 이 앱을 쓰기 전에 받은 수업 횟수입니다.'}>{pack && <PackageForm memberId={member.id} value={pack === 'new' ? undefined : pack} busy={busy} run={run} onDone={() => { setPack(null); load(); }} />}</Modal>
    <Confirm request={confirm} onClose={() => setConfirm(null)} busy={busy} run={run} />
  </>;
}

/** 한 회차의 결과. 평소에는 운동 요약만 보이고, 누르면 사진까지 펼쳐진다. 오른쪽 › 만 그날의 리포트로 간다. */
function Result({ s }: { s: SessionResult }) {
  const [open, setOpen] = useState(false);
  const exercises = s.exercises ?? [], photos = s.photos ?? [];
  const measures = [s.weight !== null && `체중 ${s.weight}kg`, s.body_fat !== null && `체지방 ${s.body_fat}%`, s.muscle !== null && `골격근 ${s.muscle}kg`].filter(Boolean);
  const line = (e: Exercise) => <>{e.name} <span className="muted">{exerciseText(e)}</span></>;
  // 펼친 내용을 눌러도 접히도록 줄 전체가 받는다. 키보드로는 안쪽 버튼을 쓴다.
  return <li className="result" onClick={e => { if (!(e.target as Element).closest('a')) setOpen(!open); }}>
    <div className="row"><button className="result-toggle" aria-expanded={open}><span className="session-no">{s.session_no}<small>회차</small></span><span className="grow"><strong>{reportDate(s.session_date)}</strong>
      {!open && exercises.slice(0, 2).map((e, i) => <span className="one-line small" key={i}>{line(e)}</span>)}
      <span className="tags">{s.status === 'no_show' ? <span className="status not_sent">노쇼 · 차감</span> : s.shared_at ? <span className="status sent">공유함</span> : <span className="status ready">공유 전</span>}{!open && exercises.length > 2 && <span className="tag">운동 {exercises.length - 2}개 더</span>}{!open && photos.length > 0 && <span className="tag">사진 {photos.length}</span>}</span></span></button>
      <a className="icon-button" href={`#/sessions/${s.id}${s.status === 'no_show' ? '/edit' : ''}`} aria-label={`${s.session_no}회차 ${s.status === 'no_show' ? '노쇼 기록' : 'PT 리포트'} 열기`}><ChevronRight size={20} /></a></div>
    {open && <div className="result-body">
      {measures.length > 0 && <p><strong>{measures.join(' · ')}</strong></p>}
      {exercises.length > 0 && <ul>{exercises.map((e, i) => <li key={i}>{line(e)}</li>)}</ul>}
      {s.trainer_memo && <p className="pre muted">{s.trainer_memo}</p>}
      {photos.length > 0 && <div className="photo-strip">{photos.map(p => <figure key={p.id}><img src={p.url} alt={`${s.session_no}회차 ${p.kind} 사진`} /><figcaption>{[p.exercise_name ?? p.kind, p.angle].filter(Boolean).join(' · ')}</figcaption></figure>)}</div>}
      {!measures.length && !exercises.length && !s.trainer_memo && !photos.length && <p className="muted">더 볼 내용이 없습니다.</p>}
    </div>}
  </li>;
}
