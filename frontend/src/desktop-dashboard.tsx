import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Plus, X } from 'lucide-react';
import { toast } from 'sonner';
import { api } from './lib/api.ts';
import { displayPhone, matches, type State } from './lib/domain.ts';
import { addDays, careReasons, endTime, lanes, LOW, monday, reportDate, startMinute, today, type Appointment } from './lib/pt.ts';
import { AppointmentForm, CARE_ROWS, removal, useDashboard, type Editing } from './dashboard';
import { MemberForm } from './members';
import { Confirm, Empty, Modal, SearchBox, type ConfirmRequest, type Run } from './ui';

/** 오른쪽 칸에 보여 줄 것. 없으면 할 일 목록 */
type Panel = { memberId: string; apptId?: string } | { editing: Editing };
const HOUR = 40, TOP = 8; // 일정표 한 시간의 높이와 위 여백(px)
const ROWS = 50;
const kinds = { plan: '예정', done: '완료', missed: '기록 필요', no_show: '노쇼' };
// careReasons가 만드는 문구로 고른다.
const filters: [string, (reason: string) => boolean][] = [
  [`잔여 ${LOW}회 이하`, r => r.startsWith('잔여')], ['만료 임박', r => r.includes('만료')], ['2주 이상 쉼', r => r.endsWith('수업 없음')], ['재등록 필요', r => r === '재등록 필요'],
];
const shortDate = (day: string) => reportDate(day).slice(5);
const hm = (minute: number) => [Math.floor(minute / 60), minute % 60].map(n => String(n).padStart(2, '0')).join(':');
const span = (a: Appointment) => `${a.start_time.slice(0, 5)}~${endTime(a)}`;
const clock = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); };

export default function DesktopDashboard({ state, busy, run }: { state: State; busy: boolean; run: Run }) {
  const { data, error, load } = useDashboard();
  const [now, setNow] = useState(clock), [week, setWeek] = useState(0), [panel, setPanel] = useState<Panel | null>(null), [confirm, setConfirm] = useState<ConfirmRequest | null>(null);
  const [query, setQuery] = useState(''), [filter, setFilter] = useState(-1), [all, setAll] = useState(false), [allCare, setAllCare] = useState(false), [adding, setAdding] = useState(false);
  const day = data?.day ?? today();
  // PC에서는 화면을 계속 켜 두므로 현재 시각을 옮기고, 날짜가 바뀌면 새로 읽는다.
  useEffect(() => { const t = setInterval(() => { setNow(clock()); if (today() !== day) load(); }, 30000); return () => clearInterval(t); }, [day, load]);

  const members = new Map(state.members.map(m => [m.id, m]));
  const name = (id: string) => members.get(id)?.name ?? '회원';
  const appointments = data?.appointments ?? [];
  const ended = (a: Appointment) => a.day < day || (a.day === day && startMinute(a) + a.duration_min <= now);
  const kind = (a: Appointment) => a.session?.status ?? (ended(a) ? 'missed' : 'plan');
  const left = appointments.filter(a => kind(a) === 'plan');
  const upcoming = new Map<string, Appointment[]>();
  for (const a of left) upcoming.set(a.member_id, [...upcoming.get(a.member_id) ?? [], a]);
  const missed = appointments.filter(a => kind(a) === 'missed');
  const next = left.find(a => a.day === day && startMinute(a) >= now), wait = next ? startMinute(next) - now : 0;
  const unknown = state.messages.flatMap(m => m.batches).filter(b => b.status === 'unknown').length;
  const care = state.members.map(m => ({ m, reasons: careReasons(m.pt, day) }));
  const caring = care.filter(x => x.reasons.length);
  const found = care.filter(x => (filter < 0 || x.reasons.some(filters[filter][1])) && matches(x.m, query));

  // 서버는 지난 7일부터 보내 준다. 그보다 앞은 비어 있는 것이 아니라 불러오지 않은 날이다.
  const since = addDays(day, -7), start = addDays(monday(day), week * 7), days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  const shown = appointments.filter(a => a.day >= start && a.day <= days[6]);
  const first = Math.min(7, ...shown.map(a => Math.floor(startMinute(a) / 60))), last = Math.min(24, Math.max(22, ...shown.map(a => Math.ceil((startMinute(a) + a.duration_min) / 60))));
  const hours = Array.from({ length: last - first }, (_, i) => first + i), y = (minute: number) => (minute - first * 60) * HOUR / 60 + TOP, height = y(last * 60);

  const edit = (editing: Editing) => setPanel({ editing });
  const pick = (a: Appointment) => setPanel({ memberId: a.member_id, apptId: a.id });
  const member = panel && 'memberId' in panel ? members.get(panel.memberId) : undefined;
  const appt = panel && 'memberId' in panel ? appointments.find(a => a.id === panel.apptId) : undefined;
  const coming = member ? upcoming.get(member.id) ?? [] : [];
  const close = <button className="icon-button" aria-label="닫기" onClick={() => setPanel(null)}><X size={20} /></button>;

  return <>
    <header className="row-between pc-head">
      <div><h1>{reportDate(day)}</h1><p className="muted">{!data ? ' ' : next ? `다음 수업은 ${next.start_time.slice(0, 5)} ${name(next.member_id)} 회원, ${wait >= 60 ? Math.floor(wait / 60) + '시간 ' : ''}${wait % 60 || !wait ? wait % 60 + '분 ' : ''}뒤입니다.` : '오늘 더 시작할 수업이 없습니다.'}</p></div>
      <div className="pc-head-side">{data && <dl className="pc-stats">
        <div><dt>오늘 남은 수업</dt><dd>{left.filter(a => a.day === day).length}건</dd></div>
        <div><dt>내일 수업</dt><dd>{appointments.filter(a => a.day === addDays(day, 1)).length}건</dd></div>
        <div><dt>이번 달 진행</dt><dd>{data.month.done}회</dd></div>
        <div><dt>노쇼</dt><dd>{data.month.no_show}회</dd></div>
      </dl>}<button className="primary" disabled={!data || !state.members.length} onClick={() => edit({ day })}><Plus size={18} />일정 추가</button></div>
    </header>
    {error && <div className="error" role="alert">일정을 불러오지 못했습니다. {error} <button className="text-button" onClick={load}>다시 시도</button></div>}
    <div className="pc-grid">
      <div className="pc-main">
        <section className="panel pc-week" aria-label="주간 일정">
          <div className="row-between pc-week-head">
            <div className="actions"><h2>{[days[0], days[6]].map(d => `${Number(d.slice(5, 7))}월 ${Number(d.slice(8))}일`).join(' ~ ')}</h2>
              <button className="icon-button" aria-label="이전 주" disabled={start <= since} onClick={() => setWeek(week - 1)}><ChevronLeft size={20} /></button><button className="text-button" onClick={() => setWeek(0)}>이번 주</button><button className="icon-button" aria-label="다음 주" onClick={() => setWeek(week + 1)}><ChevronRight size={20} /></button></div>
            <div className="pc-legend">{Object.entries(kinds).map(([k, label]) => <span key={k}><i className={'pc-' + k} />{label}</span>)}</div>
          </div>
          {start < since && <p className="muted small pc-week-note">지난 7일 일정까지만 볼 수 있습니다. 더 지난 수업은 회원 상세의 수업 기록에서 확인하세요.</p>}
          <div className="pc-days pc-days-head"><span />{days.map(d => { const n = shown.filter(a => a.day === d).length; return <div key={d} className={d === day ? 'today' : ''}><strong>{Number(d.slice(8))} {reportDate(d).at(-2)}</strong>{n > 0 && <small>{n}건</small>}</div>; })}</div>
          <div className="pc-days">
            <div className="pc-hours" style={{ height }}>{hours.map(h => <span key={h} style={{ top: y(h * 60) - 8 }}>{hm(h * 60)}</span>)}</div>
            {days.map(d => {
              if (!data || d < since) return <div key={d} className={data ? 'pc-day unloaded' : 'pc-day'} />;
              const rows = shown.filter(a => a.day === d), lane = lanes(rows);
              return <div key={d} className={d === day ? 'pc-day today' : 'pc-day'}>
                {/* 키보드로는 위의 '일정 추가'를 쓰면 되므로 빈칸마다 멈추지 않게 한다. */}
                {hours.map(h => <button key={h} className="pc-slot" tabIndex={-1} disabled={!state.members.length} aria-label={`${shortDate(d)} ${h}시 일정 추가`} style={{ top: y(h * 60) }} onClick={() => edit({ day: d, time: hm(h * 60) })}>+ {hm(h * 60)}</button>)}
                {rows.map((a, i) => <button key={a.id} className={`pc-appt pc-${kind(a)}`} aria-pressed={member?.id === a.member_id} aria-label={`${name(a.member_id)} ${shortDate(d)} ${a.start_time.slice(0, 5)} ${kinds[kind(a)]}`} onClick={() => pick(a)}
                  style={{ top: y(startMinute(a)), height: Math.max(Math.min(a.duration_min * HOUR / 60, height - y(startMinute(a))) - 1, 20), left: `calc(${lane[i] * 30}% + 3px)` }}><strong>{name(a.member_id)}</strong><span>{a.start_time.slice(0, 5)}</span></button>)}
                {d === day && now >= first * 60 && now <= last * 60 && <div className="pc-now" style={{ top: y(now) }} />}
              </div>;
            })}
          </div>
        </section>

        <section className="panel" aria-label="회원 관리">
          <div className="row-between"><h2>회원 {state.members.length}명</h2><div className="pc-search"><SearchBox value={query} onChange={setQuery} /><button className="secondary" onClick={() => setAdding(true)}>회원 추가</button></div></div>
          <div className="chips pc-filters" role="group" aria-label="회원 필터">{[['전체', () => true] as const, ...filters].map(([label, test], i) => <button key={label} aria-pressed={filter === i - 1} onClick={() => setFilter(i - 1)}>{label} {i ? care.filter(x => x.reasons.some(test)).length : care.length}</button>)}</div>
          {!found.length ? state.members.length ? <Empty title="조건에 맞는 회원이 없어요">검색어나 필터를 바꿔 주세요.</Empty> : <Empty title="아직 등록된 회원이 없어요">‘회원 추가’로 등록하면<br />일정을 잡을 수 있습니다.</Empty> : <div className="pc-scroll"><table className="pc-table">
            <thead><tr><th scope="col">회원</th><th scope="col">PT 진행</th><th scope="col">만료일</th><th scope="col">마지막 수업</th><th scope="col">다음 수업</th><th scope="col">챙길 점</th></tr></thead>
            <tbody>{(all ? found : found.slice(0, ROWS)).map(({ m, reasons }) => {
              const pt = m.pt, low = !!pt && pt.remaining_all <= LOW, a = upcoming.get(m.id)?.[0];
              return <tr key={m.id} className={member?.id === m.id ? 'chosen' : ''}>
                <th scope="row"><button onClick={() => setPanel({ memberId: m.id })}><strong>{m.name}</strong><small className="muted">{displayPhone(m.phone)}</small></button></th>
                <td>{pt ? <div className={low ? 'pc-progress few' : 'pc-progress'}><span>{pt.used} / {pt.total}회</span><strong>잔여 {pt.remaining_all}회</strong><i><b style={{ width: Math.min(pt.used / pt.total * 100, 100) + '%' }} /></i></div> : <span className="muted">PT 묶음 없음</span>}</td>
                <td>{pt?.expires_on?.slice(2).replaceAll('-', '.') ?? '-'}</td><td>{pt?.last_date ? shortDate(pt.last_date) : '-'}</td><td>{a ? `${shortDate(a.day)} ${a.start_time.slice(0, 5)}` : data ? '없음' : '-'}</td>
                <td><span className="tags">{reasons.filter(r => !filters[0][1](r)).map(r => <span className="tag orange" key={r}>{r}</span>)}</span></td>
              </tr>;
            })}</tbody></table></div>}
          {!all && found.length > ROWS && <button className="text-button full" onClick={() => setAll(true)}>{found.length - ROWS}명 더 보기</button>}
        </section>
      </div>

      <aside className="panel pc-rail">
        {panel && 'editing' in panel ? <>
          <div className="row-between"><h2>{panel.editing.value ? '일정 수정' : '일정 추가'}</h2>{close}</div>
          <AppointmentForm key={JSON.stringify(panel.editing)} {...panel.editing} members={state.members} appointments={appointments} name={name} busy={busy} onDelete={a => setConfirm(removal(a, name(a.member_id), load))}
            onSave={async (id, body) => { if (await run(async () => { await api('PUT', '/appointments/' + id, { body }); await load(); toast.success('일정을 저장했습니다.'); })) { setPanel({ memberId: body.member_id, apptId: id }); setWeek(Math.round((Date.parse(monday(body.day)) - Date.parse(monday(day))) / 6048e5)); } }} />
        </> : member ? <>
          <div className="row-between"><div><h2 className="big">{member.name}</h2><span className="muted small">{displayPhone(member.phone)}</span></div>{close}</div>
          {appt && <div className="notice stack"><div><strong className="pc-when">{shortDate(appt.day)} {span(appt)}</strong><br />{kinds[kind(appt)]}{appt.memo && `, ${appt.memo}`}</div>
            {appt.session ? <a className="secondary" href={`#/sessions/${appt.session.id}${appt.session.status === 'no_show' ? '/edit' : ''}`}>{appt.session.status === 'no_show' ? '노쇼 기록 보기' : '리포트 보기'}</a> : <>
              {appt.day <= day && <a className="primary" href={`#/members/${member.id}/new${appt.day < day ? '/' + appt.day : ''}`}>수업 기록하기</a>}
              <div className="view-actions"><button className="secondary" onClick={() => edit({ day: appt.day, value: appt })}>시간 변경</button><button className="danger" onClick={() => setConfirm(removal(appt, member.name, load))}>일정 삭제</button></div></>}</div>}
          {member.injury_notes && <p className="notice warn pre"><strong>주의</strong> {member.injury_notes}</p>}
          <dl className="facts">{[['PT 진행', member.pt ? `${member.pt.used} / ${member.pt.total}회, 잔여 ${member.pt.remaining_all}회` : 'PT 묶음 없음'], ['만료일', member.pt?.expires_on?.replaceAll('-', '.')], ['마지막 수업', member.pt?.last_date && shortDate(member.pt.last_date)], ['운동 목적', member.goal]].filter(([, v]) => v).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
          <div><h3 className="pc-sub">잡힌 일정</h3>{coming.length ? <>{coming.slice(0, 5).map(a => <button key={a.id} className="pc-row" aria-pressed={a.id === appt?.id} onClick={() => pick(a)}><strong>{shortDate(a.day)}</strong><span>{span(a)}</span></button>)}{coming.length > 5 && <p className="muted small">이후 {coming.length - 5}건 더 있습니다.</p>}</> : <p className="muted small">다음 수업이 잡혀 있지 않습니다.</p>}</div>
          <div className="view-actions"><button className="secondary" onClick={() => edit({ day, memberId: member.id })}>일정 추가</button><a className="secondary" href={'#/members/' + member.id}>회원 상세</a></div>
        </> : <>
          <h2>할 일</h2>
          {missed.length > 0 && <div><h3 className="pc-sub">기록하지 않은 수업 {missed.length}</h3>{missed.map(a => <button key={a.id} className="pc-row" onClick={() => pick(a)}><strong>{name(a.member_id)}</strong><span className="accent">{shortDate(a.day)} {a.start_time.slice(0, 5)}</span></button>)}</div>}
          {!!data?.unshared.length && <div><h3 className="pc-sub">보내지 않은 리포트 {data.unshared.length}</h3>{data.unshared.map(x => <a key={x.id} className="pc-row" href={'#/sessions/' + x.id}><strong>{name(x.member_id)}</strong><span className="muted">{x.session_no}회차, {shortDate(x.session_date)}</span></a>)}</div>}
          {unknown > 0 && <div><h3 className="pc-sub">문자</h3><a className="pc-row" href="#/messages/history"><strong>발송 여부 미확인</strong><span className="accent">{unknown}건</span></a></div>}
          {caring.length > 0 && <div><h3 className="pc-sub">챙길 회원 {caring.length}</h3>{(allCare ? caring : caring.slice(0, CARE_ROWS)).map(({ m, reasons }) => <button key={m.id} className="pc-row" onClick={() => setPanel({ memberId: m.id })}><strong>{m.name}</strong><span className="accent">{reasons.join(', ')}</span></button>)}{!allCare && caring.length > CARE_ROWS && <button className="text-button full" onClick={() => setAllCare(true)}>{caring.length - CARE_ROWS}명 더 보기</button>}</div>}
          {data && !missed.length && !data.unshared.length && !unknown && !caring.length && <p className="muted small">지금 처리할 일이 없습니다.</p>}
        </>}
      </aside>
    </div>
    <Modal open={adding} onClose={() => !busy && setAdding(false)} title="회원 추가" description="이름과 전화번호 외에는 나중에 채워도 됩니다."><MemberForm state={state} member={null} busy={busy} run={run} onDone={() => setAdding(false)} /></Modal>
    <Confirm request={confirm} onClose={() => setConfirm(null)} busy={busy} run={async work => { const ok = await run(work); if (ok && panel && 'editing' in panel) setPanel(null); return ok; }} />
  </>;
}
