import { useCallback, useEffect, useState } from 'react';
import { CalendarCheck, ChevronRight, MessageSquare, Pencil, Plus, Search, Trash2, Upload } from 'lucide-react';
import { toast } from 'sonner';
import { api } from './lib/api.ts';
import { displayPhone, type Member, type State } from './lib/domain.ts';
import { parseNumber, reportDate, today, type Package, type Progress, type SessionRow } from './lib/pt.ts';
import { CheckLabel, Confirm, Empty, Modal, Pick, useNewId, type ConfirmRequest, type Run } from './ui';
import ImportContacts from './import-contacts';

type Shared = { state: State; busy: boolean; run: Run };
const LOW = 3; // 잔여가 이 횟수 이하면 강조
const matches = (m: Member, query: string) => m.name.includes(query.trim()) || (/\d/.test(query) && m.phone.includes(query.replace(/\D/g, '')));
const text = (f: FormData, key: string) => String(f.get(key) ?? '').trim() || null;

function ProgressLine({ pt }: { pt: Progress | null }) {
  if (!pt) return <span className="muted small">PT 묶음 없음</span>;
  return <span className="small">{pt.used} / {pt.total}회 · <span className={pt.remaining_all <= LOW ? 'low' : ''}>잔여 {pt.remaining_all}회</span>{pt.last_date && <span className="muted"> · 마지막 {pt.last_date.slice(5).replace('-', '.')}</span>}</span>;
}
const SearchBox = ({ value, onChange }: { value: string; onChange: (s: string) => void }) => <div className="search-field"><Search size={18} /><input aria-label="회원 검색" placeholder="이름 또는 전화번호 검색" value={value} onChange={e => onChange(e.target.value)} /></div>;

export function MemberList({ state, busy, run }: Shared) {
  const { members, groups } = state;
  const [query, setQuery] = useState(''), [filter, setFilter] = useState('all'), [picked, setPicked] = useState<string[]>([]), [selecting, setSelecting] = useState(false);
  const [adding, setAdding] = useState(false), [importOpen, setImportOpen] = useState(false), [confirm, setConfirm] = useState<ConfirmRequest | null>(null);
  const visible = members.filter(m => (filter === 'all' || (filter === 'none' ? !m.group_ids.length : m.group_ids.includes(filter))) && matches(m, query));
  const stop = () => { setSelecting(false); setPicked([]); };
  return <>
    <h1>회원</h1>
    <div className="view-actions"><button className="secondary" onClick={() => setImportOpen(true)}><Upload size={17} />연락처에서 추가</button><button className="primary" onClick={() => setAdding(true)}><Plus size={18} />회원 추가</button></div>
    <section className="panel">
      <div className="list-toolbar"><SearchBox value={query} onChange={setQuery} /><Pick label="회원 그룹 필터" value={filter} onChange={setFilter} options={[{ value: 'all', label: '전체 회원' }, { value: 'none', label: '그룹 미지정' }, ...groups.map(g => ({ value: g.id, label: g.name }))]} /></div>
      {!members.length ? <Empty title="아직 등록된 회원이 없어요">‘회원 추가’로 직접 입력하거나,<br />휴대폰에서는 연락처를 선택해 추가하세요.</Empty> : <>
        <div className="row-between"><span className="muted small">{visible.length}명</span>{selecting ? <span className="actions"><button className="text-button" onClick={stop}>취소</button><button className="danger" disabled={!picked.length} onClick={() => setConfirm({ title: picked.length + '명을 삭제할까요?', description: '회원 정보, 그룹 배정, PT 묶음, 수업 기록과 사진이 모두 삭제되며 되돌릴 수 없습니다. 기존 문자 기록에는 준비 당시 수신자 정보가 남습니다.', action: '삭제', run: async () => { await api('POST', '/members/delete', { body: { ids: picked } }); stop(); } })}><Trash2 size={16} />{picked.length}명 삭제</button></span> : <button className="text-button" onClick={() => setSelecting(true)}>선택</button>}</div>
        {!visible.length && <Empty title="검색 결과가 없어요">다른 이름이나 번호로 검색해 주세요.</Empty>}
        <ul className="rows">{visible.map(m => {
          const info = <span className="grow"><strong>{m.name}</strong> <span className="muted small">{displayPhone(m.phone)}</span><br /><ProgressLine pt={m.pt} /><span className="tags">{groups.filter(g => m.group_ids.includes(g.id)).map(g => <span className={'tag ' + g.color} key={g.id}>{g.name}</span>)}{m.blocked && <span className="status not_sent">발송 제외</span>}</span></span>;
          return <li key={m.id}>{selecting ? <label className="row"><input type="checkbox" checked={picked.includes(m.id)} onChange={e => setPicked(e.target.checked ? [...picked, m.id] : picked.filter(x => x !== m.id))} />{info}</label> : <a className="row" href={'#/members/' + m.id}>{info}<ChevronRight size={18} /></a>}</li>;
        })}</ul></>}
    </section>
    <Modal open={adding} onClose={() => !busy && setAdding(false)} title="회원 추가" description="이름과 전화번호 외에는 나중에 채워도 됩니다."><MemberForm state={state} member={null} busy={busy} run={run} onDone={() => setAdding(false)} /></Modal>
    <ImportContacts open={importOpen} onClose={() => setImportOpen(false)} state={state} busy={busy} run={run} />
    <Confirm request={confirm} onClose={() => setConfirm(null)} busy={busy} run={run} />
  </>;
}

/** 'PT 리포트' 탭: 기록할 회원 고르기 */
export function ReportMembers({ state }: { state: State }) {
  const [query, setQuery] = useState('');
  const visible = state.members.filter(m => matches(m, query));
  return <><h1>PT 리포트</h1><p className="muted small">오늘 수업한 회원을 선택하세요.</p><section className="panel"><SearchBox value={query} onChange={setQuery} />
    {visible.length ? <ul className="rows">{visible.map(m => <li key={m.id}><a className="row" href={`#/members/${m.id}/new`}><span className="grow"><strong>{m.name}</strong><br /><ProgressLine pt={m.pt} /></span><ChevronRight size={18} /></a></li>)}</ul> : <Empty title={state.members.length ? '검색 결과가 없어요' : '아직 등록된 회원이 없어요'}>회원 탭에서 회원을 먼저 등록해 주세요.</Empty>}
  </section></>;
}

export const memberInput = ({ id: _, pt: __, ...m }: Member) => m;

function MemberForm({ state, member, busy, run, onDone }: Shared & { member: Member | null; onDone: () => void }) {
  const newId = useNewId(), packageId = useNewId();
  const [groupIds, setGroupIds] = useState(member?.group_ids ?? []), [blocked, setBlocked] = useState(member?.blocked ?? false);
  const [photoConsent, setPhotoConsent] = useState(member?.photo_consent_at ?? null), [aiConsent, setAiConsent] = useState(member?.ai_consent_at ?? null);
  const stamp = (b: boolean) => b ? new Date().toISOString() : null;
  return <form className="stack" onSubmit={async e => {
    e.preventDefault();
    const f = new FormData(e.currentTarget), id = member?.id ?? newId;
    if (await run(async () => {
      const total = member ? null : parseNumber(text(f, 'total') ?? '', '결제 회차');
      const plan = total === null ? null : packageBody(f, id);
      if (!plan && text(f, 'prior')) throw new Error('PT 결제 회차도 입력해 주세요.');
      await api('PUT', '/members/' + id, { body: {
        name: text(f, 'name'), phone: text(f, 'phone'), blocked, group_ids: groupIds, gender: text(f, 'gender'), goal: text(f, 'goal'),
        birth_year: parseNumber(text(f, 'birth_year') ?? '', '출생연도'), height_cm: parseNumber(text(f, 'height_cm') ?? '', '키'),
        target_weight: parseNumber(text(f, 'target_weight') ?? '', '목표 체중'), target_body_fat: parseNumber(text(f, 'target_body_fat') ?? '', '목표 체지방률'),
        injury_notes: text(f, 'injury_notes'), experience: text(f, 'experience'), start_date: text(f, 'start_date'), photo_consent_at: photoConsent, ai_consent_at: aiConsent,
      } });
      if (plan) await api('PUT', '/packages/' + packageId, { body: plan });
      toast.success('회원 정보를 저장했습니다.');
    })) onDone();
  }}>
    <label>이름<input name="name" required maxLength={60} defaultValue={member?.name} /></label>
    <label>휴대폰 번호<input name="phone" required inputMode="tel" defaultValue={member?.phone} placeholder="010-0000-0000" /></label>
    {!member && <fieldset><legend>PT 결제</legend><PackageFields /></fieldset>}
    <details className="more" open={!!member}><summary>추가 정보 (선택)</summary><div className="stack">
      <div className="two"><label>성별<select name="gender" defaultValue={member?.gender ?? ''}><option value="">선택 안 함</option><option>남</option><option>여</option></select></label><label>출생연도<input name="birth_year" inputMode="numeric" defaultValue={member?.birth_year ?? ''} placeholder="1990" /></label></div>
      <div className="two"><label>키 (cm)<input name="height_cm" inputMode="decimal" defaultValue={member?.height_cm ?? ''} /></label><label>운동 목적<select name="goal" defaultValue={member?.goal ?? ''}><option value="">선택 안 함</option>{['다이어트', '근력·근비대', '체형교정', '재활', '기타'].map(g => <option key={g}>{g}</option>)}</select></label></div>
      <div className="two"><label>목표 체중 (kg)<input name="target_weight" inputMode="decimal" defaultValue={member?.target_weight ?? ''} /></label><label>목표 체지방률 (%)<input name="target_body_fat" inputMode="decimal" defaultValue={member?.target_body_fat ?? ''} /></label></div>
      <label>부상·통증 이력과 주의사항<textarea name="injury_notes" rows={2} maxLength={2000} defaultValue={member?.injury_notes ?? ''} /></label>
      <label>운동 경력<input name="experience" maxLength={2000} defaultValue={member?.experience ?? ''} /></label>
      <label>시작일<input name="start_date" type="date" defaultValue={member ? member.start_date ?? '' : today()} /></label>
    </div></details>
    <div><p className="field-label">그룹 선택</p>{state.groups.length ? state.groups.map(g => <CheckLabel key={g.id} checked={groupIds.includes(g.id)} onChange={b => setGroupIds(b ? [...groupIds, g.id] : groupIds.filter(x => x !== g.id))}>{g.name}</CheckLabel>) : <p className="muted small">그룹은 나중에 추가할 수 있어요.</p>}</div>
    <div><CheckLabel checked={blocked} onChange={setBlocked}>문자 발송 대상에서 제외</CheckLabel>
      <CheckLabel checked={!!photoConsent} onChange={b => setPhotoConsent(stamp(b))}>회원에게 사진 저장 동의를 받았습니다</CheckLabel>
      <CheckLabel checked={!!aiConsent} onChange={b => setAiConsent(stamp(b))}>회원에게 AI 분석 동의를 받았습니다</CheckLabel></div>
    <button disabled={busy} className="primary">{busy ? '저장 중…' : '저장'}</button>
  </form>;
}

function PackageFields({ value }: { value?: Package }) {
  return <div className="stack">
    <div className="two"><label>결제 회차<input name="total" inputMode="numeric" defaultValue={value?.total_sessions ?? ''} placeholder="예: 30" /></label><label>이미 진행한 회차<input name="prior" inputMode="numeric" defaultValue={value?.prior_sessions || ''} placeholder="0" /></label></div>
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
      const body = packageBody(f, memberId);
      if (!body.total_sessions) throw new Error('결제 회차를 입력해 주세요.');
      await api('PUT', '/packages/' + (value?.id ?? newId), { body });
      toast.success('PT 묶음을 저장했습니다.');
    })) onDone();
  }}><PackageFields value={value} /><button className="primary" disabled={busy}>{busy ? '저장 중…' : '저장'}</button></form>;
}

type Detail = { packages: Package[]; sessions: SessionRow[]; total_used: number };
export function MemberDetail({ state, member, busy, run }: Shared & { member: Member }) {
  const [detail, setDetail] = useState<Detail | null>(null), [error, setError] = useState('');
  const [editing, setEditing] = useState(false), [pack, setPack] = useState<Package | 'new' | null>(null);
  const load = useCallback(() => api<Detail>('GET', `/members/${member.id}/pt`).then(d => { setDetail(d); setError(''); }, e => setError(e.message)), [member.id]);
  useEffect(() => { load(); }, [load]);
  const pt = member.pt;
  const facts = [
    ['성별', member.gender], ['출생연도', member.birth_year], ['키', member.height_cm && `${member.height_cm}cm`], ['운동 목적', member.goal],
    ['목표 체중', member.target_weight && `${member.target_weight}kg`], ['목표 체지방률', member.target_body_fat && `${member.target_body_fat}%`],
    ['운동 경력', member.experience], ['시작일', member.start_date], ['사진 저장 동의', member.photo_consent_at ? '받음' : '없음'], ['AI 분석 동의', member.ai_consent_at ? '받음' : '없음'],
  ].filter(([, v]) => v);
  return <>
    <a className="back" href="#/members">← 회원 목록</a>
    <div className="row-between"><h1>{member.name}</h1><button className="secondary" onClick={() => setEditing(true)}><Pencil size={16} />정보 수정</button></div>
    <section className="panel stack">
      {pt ? <div><strong className="big">{pt.used}회 진행 / {pt.total}회</strong><p className={pt.remaining_all <= LOW ? 'low' : 'muted'}>잔여 {pt.remaining_all}회{pt.remaining_all <= LOW && (pt.remaining_all ? ' · 재등록을 안내할 때예요' : ' · 재등록이 필요해요')}</p>{detail && <p className="muted small">누적 수업 {detail.total_used}회{pt.last_date && ` · 마지막 수업 ${reportDate(pt.last_date)}`}</p>}</div> : <p className="notice">PT 결제 회차를 등록하면 수업을 기록할 수 있습니다.</p>}
      {pt?.remaining_all ? <a className="primary" href={`#/members/${member.id}/new`}><CalendarCheck size={18} />오늘 PT 기록</a> : <button className="primary" onClick={() => setPack('new')}><Plus size={18} />{pt ? '재등록 (새 묶음 추가)' : 'PT 결제 회차 등록'}</button>}
      <a className="secondary" href={'sms:' + member.phone}><MessageSquare size={17} />{displayPhone(member.phone)} 문자</a>
    </section>
    {member.injury_notes && <section className="panel warn"><h2>부상·통증 주의사항</h2><p className="pre">{member.injury_notes}</p></section>}
    <section className="panel"><h2>수업 기록</h2>
      {error ? <div className="error" role="alert">{error} <button className="text-button" onClick={load}>다시 시도</button></div> : !detail ? <p className="muted">불러오는 중…</p> : !detail.sessions.length ? <p className="muted small">아직 기록이 없습니다.</p> :
        <ul className="rows">{detail.sessions.map(s => <li key={s.id}><a className="row" href={`#/sessions/${s.id}${s.status === 'no_show' ? '/edit' : ''}`}><span className="session-no">{s.session_no}<small>회차</small></span><span className="grow"><strong>{reportDate(s.session_date)}</strong>{s.trainer_memo && <span className="one-line muted small">{s.trainer_memo}</span>}<span className="tags">{s.status === 'no_show' ? <span className="status not_sent">노쇼 · 차감</span> : s.shared_at ? <span className="status sent">공유함</span> : <span className="status ready">공유 전</span>}</span></span><ChevronRight size={18} /></a></li>)}</ul>}
    </section>
    <section className="panel"><div className="row-between"><h2>PT 묶음</h2>{pt && <button className="text-button" onClick={() => setPack('new')}><Plus size={15} />재등록</button>}</div>
      <ul className="rows">{detail?.packages.map(p => <li className="row" key={p.id}><span className="grow"><strong>{p.total_sessions}회</strong> <span className="small">진행 {p.used} · 잔여 {p.remaining}</span><br /><span className="muted small">{[p.paid_on && `결제 ${p.paid_on}`, p.expires_on && `만료 ${p.expires_on}`, p.prior_sessions > 0 && `등록 전 ${p.prior_sessions}회`, p.price !== null && `${p.price.toLocaleString()}원`, p.memo].filter(Boolean).join(' · ')}</span></span><button className="icon-button" aria-label={p.total_sessions + '회 묶음 수정'} onClick={() => setPack(p)}><Pencil size={17} /></button></li>)}</ul>
    </section>
    <section className="panel"><h2>프로필</h2><dl className="facts">{facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl></section>
    <Modal open={editing} onClose={() => !busy && setEditing(false)} title="회원 수정" description="이름과 전화번호 외에는 비워도 됩니다."><MemberForm state={state} member={member} busy={busy} run={run} onDone={() => setEditing(false)} /></Modal>
    <Modal open={!!pack} onClose={() => !busy && setPack(null)} title={pack === 'new' ? pt ? '재등록' : 'PT 결제 회차 등록' : 'PT 묶음 수정'} description={pack === 'new' && pt ? '새 묶음의 회차는 1부터 다시 셉니다. 남은 회차가 있으면 먼저 쓴 뒤 넘어갑니다.' : '이미 진행한 회차는 이 앱을 쓰기 전에 받은 수업 횟수입니다.'}>{pack && <PackageForm memberId={member.id} value={pack === 'new' ? undefined : pack} busy={busy} run={run} onDone={() => { setPack(null); load(); }} />}</Modal>
  </>;
}
