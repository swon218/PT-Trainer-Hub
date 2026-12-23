import { useCallback, useEffect, useState } from 'react';
import { CalendarPlus, ChevronRight, Pencil, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { api } from './lib/api.ts';
import { matches, type Member, type State } from './lib/domain.ts';
import { addDays, careReasons, endTime, LOW, overlaps, reportDate, today, type Appointment } from './lib/pt.ts';
import { Confirm, Empty, Modal, SearchBox, useNewId, type ConfirmRequest, type Run } from './ui';

type Data = {
  day: string; appointments: Appointment[]; month: { done: number; no_show: number };
  unshared: { id: string; member_id: string; session_no: number; session_date: string }[];
};
export type Editing = { day: string; time?: string; memberId?: string; value?: Appointment };
const durations = [30, 40, 50, 60, 70, 80, 90, 100, 120];
export const CARE_ROWS = 5;

/** 모바일과 PC 대시보드가 함께 쓰는 일정 데이터 */
export function useDashboard() {
  const [data, setData] = useState<Data | null>(null), [error, setError] = useState('');
  const load = useCallback(async () => {
    const day = today();
    try { setData({ day, ...await api<Omit<Data, 'day'>>('GET', '/dashboard?today=' + day) }); setError(''); } catch (e) { setError((e as Error).message); }
  }, []);
  // 홈 화면 앱은 며칠씩 켜져 있기도 하므로, 다시 볼 때마다 날짜와 일정을 새로 읽는다.
  useEffect(() => {
    load();
    const back = () => { if (document.visibilityState === 'visible') load(); };
    document.addEventListener('visibilitychange', back);
    return () => document.removeEventListener('visibilitychange', back);
  }, [load]);
  return { data, error, load };
}
export const removal = (a: Appointment, name: string, load: () => Promise<void>): ConfirmRequest => ({
  title: '일정을 삭제할까요?', description: `${name} · ${reportDate(a.day)} ${a.start_time.slice(0, 5)}. PT 회차는 차감되지 않습니다. 노쇼로 차감하려면 PT 기록에서 노쇼를 선택하세요.`, action: '일정 삭제',
  run: async () => { await api('DELETE', '/appointments/' + a.id); await load(); toast.success('일정을 삭제했습니다.'); },
});

export default function Dashboard({ state, busy, run }: { state: State; busy: boolean; run: Run }) {
  const { data, error, load } = useDashboard();
  const [editing, setEditing] = useState<Editing | null>(null), [confirm, setConfirm] = useState<ConfirmRequest | null>(null), [allCare, setAllCare] = useState(false);
  const day = data?.day ?? today(), tomorrow = addDays(day, 1);
  const members = new Map(state.members.map(m => [m.id, m]));
  const name = (id: string) => members.get(id)?.name ?? '회원';
  const on = (d: string) => data?.appointments.filter(a => a.day === d) ?? [];
  const later = data?.appointments.filter(a => a.day > tomorrow) ?? [];
  const missed = data?.appointments.filter(a => a.day < day && !a.session) ?? [];
  const unknown = state.messages.flatMap(m => m.batches).filter(b => b.status === 'unknown').length;
  const care = state.members.map(m => ({ m, reasons: careReasons(m.pt, day) })).filter(x => x.reasons.length);

  const remove = (a: Appointment) => { setEditing(null); setConfirm(removal(a, name(a.member_id), load)); };
  const list = (rows: Appointment[], empty: string) => rows.length ? <ul className="rows">{rows.map(a => {
    const m = members.get(a.member_id), left = m?.pt?.remaining_all;
    return <li className="row" key={a.id}>
      <span className="slot"><strong>{a.start_time.slice(0, 5)}</strong><small className="muted">~{endTime(a)}</small></span>
      <span className="grow"><a className="plain" href={'#/members/' + a.member_id}><strong>{name(a.member_id)}</strong> <span className={'small ' + (left && left > LOW ? 'muted' : 'low')}>{m?.pt ? `잔여 ${left}회` : 'PT 묶음 없음'}</span></a>
        {a.memo && <span className="one-line small">{a.memo}</span>}
        {m?.injury_notes && <span className="one-line small accent">주의: {m.injury_notes}</span>}</span>
      {a.session ? <a className="row-link" href={`#/sessions/${a.session.id}${a.session.status === 'no_show' ? '/edit' : ''}`}>{a.session.status === 'no_show' ? <span className="status not_sent">노쇼</span> : <span className="status sent">완료</span>}</a> : <>
        {a.day <= day && <a className="secondary" href={`#/members/${a.member_id}/new${a.day < day ? '/' + a.day : ''}`}>기록</a>}
        <button className="icon-button" aria-label={`${name(a.member_id)} ${a.start_time.slice(0, 5)} 일정 수정`} onClick={() => setEditing({ day: a.day, value: a })}><Pencil size={17} /></button></>}
    </li>;
  })}</ul> : <p className="muted small">{empty}</p>;
  const add = (d: string, label: string) => <button className="text-button" aria-label={label + ' 일정 추가'} disabled={!data} onClick={() => setEditing({ day: d })}><Plus size={16} />추가</button>;

  if (!state.members.length) return <><h1>{reportDate(day)}</h1><section className="panel"><Empty title="회원을 먼저 등록해 주세요" action={<a className="primary" href="#/members">회원 등록하러 가기</a>}>회원을 등록하면 여기에서 PT 일정과<br />챙겨야 할 회원을 볼 수 있습니다.</Empty></section></>;
  return <>
    <div className="row-between"><h1>{reportDate(day)}</h1><button className="primary" disabled={!data} onClick={() => setEditing({ day })}><CalendarPlus size={18} />일정 추가</button></div>
    {error && <div className="error" role="alert">일정을 불러오지 못했습니다. {error} <button className="text-button" onClick={load}>다시 시도</button></div>}
    {!data ? !error && <p className="muted">일정을 불러오는 중…</p> : <>
      <dl className="stats">
        <div><dt>오늘 수업</dt><dd>{on(day).length}<small>건</small></dd></div>
        <div><dt>내일 수업</dt><dd>{on(tomorrow).length}<small>건</small></dd></div>
        <div><dt>이번 달 진행</dt><dd>{data.month.done}<small>회{data.month.no_show > 0 && ` · 노쇼 ${data.month.no_show}`}</small></dd></div>
      </dl>
      <section className="panel"><div className="row-between"><h2>오늘 일정</h2>{add(day, '오늘')}</div>{list(on(day), '오늘 잡힌 수업이 없습니다.')}</section>
      <section className="panel"><div className="row-between"><h2>내일 일정</h2>{add(tomorrow, '내일')}</div>{list(on(tomorrow), '내일 잡힌 수업이 없습니다.')}</section>
      {later.length > 0 && <details className="panel more"><summary>이후 일정 {later.length}건</summary>{[...new Set(later.map(a => a.day))].map(d => <div key={d}><h3 className="day-title">{reportDate(d)}</h3>{list(on(d), '')}</div>)}</details>}
      {missed.length > 0 && <section className="panel warn"><h2>기록하지 않은 수업</h2><p className="small">지난 7일 일정 중 PT 기록이 없는 수업입니다. 하지 않은 수업은 연필을 눌러 삭제하세요.</p>{[...new Set(missed.map(a => a.day))].map(d => <div key={d}><h3 className="day-title">{reportDate(d)}</h3>{list(missed.filter(a => a.day === d), '')}</div>)}</section>}
    </>}
    {(unknown > 0 || !!data?.unshared.length) && <section className="panel"><h2>보내기 확인</h2><ul className="rows">
      {data?.unshared.map(x => <li key={x.id}><a className="row" href={'#/sessions/' + x.id}><span className="grow"><strong>{name(x.member_id)}</strong> <span className="small">{x.session_no}회차 리포트</span><br /><span className="muted small">{reportDate(x.session_date)}</span></span><span className="status ready">공유 전</span><ChevronRight size={18} /></a></li>)}
      {unknown > 0 && <li><a className="row" href="#/messages/history"><span className="grow">발송 여부를 확인하지 않은 문자</span><span className="count">{unknown}</span><ChevronRight size={18} /></a></li>}
    </ul></section>}
    {care.length > 0 && <section className="panel"><h2>챙길 회원</h2><ul className="rows">{(allCare ? care : care.slice(0, CARE_ROWS)).map(({ m, reasons }) => <li key={m.id}><a className="row" href={'#/members/' + m.id}><span className="grow"><strong>{m.name}</strong><span className="tags">{reasons.map(r => <span className="tag orange" key={r}>{r}</span>)}</span></span><ChevronRight size={18} /></a></li>)}</ul>
      {!allCare && care.length > CARE_ROWS && <button className="text-button full" onClick={() => setAllCare(true)}>{care.length - CARE_ROWS}명 더 보기</button>}</section>}
    <Modal open={!!editing} onClose={() => !busy && setEditing(null)} title={editing?.value ? '일정 수정' : '일정 추가'} description="여기서는 시간만 정합니다. PT 회차는 수업을 기록할 때 차감됩니다.">
      {editing && <AppointmentForm {...editing} members={state.members} appointments={data?.appointments ?? []} name={name} busy={busy} onDelete={remove} onSave={async (id, body) => { if (await run(async () => { await api('PUT', '/appointments/' + id, { body }); await load(); toast.success('일정을 저장했습니다.'); })) setEditing(null); }} />}
    </Modal>
    <Confirm request={confirm} onClose={() => setConfirm(null)} busy={busy} run={run} />
  </>;
}

export type Body = { member_id: string; day: string; start_time: string; duration_min: number; memo: string | null };
export function AppointmentForm({ day, time, memberId, value, members, appointments, name, busy, onSave, onDelete }: Editing & { members: Member[]; appointments: Appointment[]; name: (id: string) => string; busy: boolean; onSave: (id: string, body: Body) => void; onDelete: (a: Appointment) => void }) {
  const newId = useNewId(), id = value?.id ?? newId;
  const [query, setQuery] = useState('');
  const [form, setForm] = useState<Body>(() => ({ member_id: value?.member_id ?? memberId ?? '', day, start_time: value?.start_time.slice(0, 5) ?? time ?? '', duration_min: value?.duration_min ?? appointments.at(-1)?.duration_min ?? 50, memo: value?.memo ?? '' }));
  const set = (values: Partial<Body>) => setForm(f => ({ ...f, ...values }));
  const member = members.find(m => m.id === form.member_id);
  // 연락처만 있는 사람이 많으므로 PT 회원을 먼저 보여 주고, 나머지는 검색하면 나온다.
  const found = members.filter(m => (m.pt || query.trim()) && matches(m, query));
  const clash = form.start_time ? appointments.filter(a => a.id !== id && overlaps(a, form)) : [];
  return <form className="stack" onSubmit={e => { e.preventDefault(); if (!member) toast.error('회원을 선택해 주세요.'); else onSave(id, { ...form, memo: form.memo?.trim() || null }); }}>
    {member ? <div className="row-between"><span><strong className="big">{member.name}</strong> <span className="muted small">{member.pt ? `잔여 ${member.pt.remaining_all}회` : 'PT 묶음 없음'}</span></span><button type="button" className="text-button" onClick={() => set({ member_id: '' })}>회원 바꾸기</button></div>
      : <div className="stack"><SearchBox value={query} onChange={setQuery} /><div className="member-picker" role="group" aria-label="회원 선택">{found.slice(0, 50).map(m => <button type="button" className="pick-row" key={m.id} onClick={() => set({ member_id: m.id })}><strong>{m.name}</strong><span className="muted small">{m.pt ? `잔여 ${m.pt.remaining_all}회` : 'PT 묶음 없음'}</span></button>)}{!found.length && <p className="muted small">{query.trim() ? '검색 결과가 없어요.' : 'PT 회원이 없습니다. 이름을 검색하면 다른 회원도 고를 수 있습니다.'}</p>}{found.length > 50 && <p className="muted small">이름을 검색하면 나머지 {found.length - 50}명도 볼 수 있습니다.</p>}</div></div>}
    <label>날짜<input type="date" required value={form.day} onChange={e => set({ day: e.target.value })} /></label>
    <div className="two"><label>시작 시간<input type="time" required value={form.start_time} onChange={e => set({ start_time: e.target.value })} /></label>
      <label>수업 시간<select value={form.duration_min} onChange={e => set({ duration_min: Number(e.target.value) })}>{durations.map(n => <option key={n} value={n}>{n}분</option>)}</select></label></div>
    {clash.length > 0 && <p className="notice warn" role="status">시간이 겹치는 일정이 있습니다: {clash.map(a => `${name(a.member_id)} ${a.start_time.slice(0, 5)}~${endTime(a)}`).join(', ')}. 그대로 저장할 수도 있습니다.</p>}
    <label>메모 (선택)<input maxLength={200} value={form.memo ?? ''} onChange={e => set({ memo: e.target.value })} placeholder="예: 하체, 인바디 측정" /></label>
    <button className="primary" disabled={busy}>{busy ? '저장 중…' : '저장'}</button>
    {value && <button type="button" className="danger" disabled={busy} onClick={() => onDelete(value)}>일정 삭제</button>}
  </form>;
}
