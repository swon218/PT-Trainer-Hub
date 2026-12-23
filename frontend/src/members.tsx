import { useState } from 'react';
import { ChevronRight, MessageSquare, Plus, Trash2, Upload } from 'lucide-react';
import { toast } from 'sonner';
import { api } from './lib/api.ts';
import { displayPhone, matches, type Member, type State } from './lib/domain.ts';
import { parseNumber } from './lib/pt.ts';
import { CheckLabel, Confirm, Empty, Modal, Pick, SearchBox, useNewId, type ConfirmRequest, type Run } from './ui';
import ImportContacts from './import-contacts';

export type Shared = { state: State; busy: boolean; run: Run };
export const text = (f: FormData, key: string) => String(f.get(key) ?? '').trim() || null;

/** '회원' 탭: 문자를 보낼 수 있는 모든 연락처. PT 정보는 '회원관리' 탭(clients.tsx)에서 다룬다. */
export function MemberList({ state, busy, run }: Shared) {
  const { members, groups } = state;
  const [query, setQuery] = useState(''), [filter, setFilter] = useState('all'), [picked, setPicked] = useState<string[]>([]), [selecting, setSelecting] = useState(false);
  const [editing, setEditing] = useState<Member | 'new' | null>(null), [importOpen, setImportOpen] = useState(false), [confirm, setConfirm] = useState<ConfirmRequest | null>(null);
  const visible = members.filter(m => (filter === 'all' || (filter === 'none' ? !m.group_ids.length : m.group_ids.includes(filter))) && matches(m, query));
  const stop = () => { setSelecting(false); setPicked([]); };
  return <>
    <div><h1>회원</h1><p className="muted small">문자를 보낼 연락처입니다. PT를 결제한 회원은 <a href="#/manage">회원관리</a>에서 등록하세요.</p></div>
    <div className="view-actions"><button className="secondary" onClick={() => setImportOpen(true)}><Upload size={17} />연락처에서 추가</button><button className="primary" onClick={() => setEditing('new')}><Plus size={18} />회원 추가</button></div>
    <section className="panel">
      <div className="list-toolbar"><SearchBox value={query} onChange={setQuery} /><Pick label="회원 그룹 필터" value={filter} onChange={setFilter} options={[{ value: 'all', label: '전체 회원' }, { value: 'none', label: '그룹 미지정' }, ...groups.map(g => ({ value: g.id, label: g.name }))]} /></div>
      {!members.length ? <Empty title="아직 등록된 회원이 없어요">‘회원 추가’로 직접 입력하거나,<br />휴대폰에서는 연락처를 선택해 추가하세요.</Empty> : <>
        <div className="row-between"><span className="muted small">{visible.length}명</span>{selecting ? <span className="actions"><button className="text-button" onClick={stop}>취소</button><button className="danger" disabled={!picked.length} onClick={() => setConfirm({ title: picked.length + '명을 삭제할까요?', description: '회원 정보, 그룹 배정, PT 묶음, 수업 기록과 사진이 모두 삭제되며 되돌릴 수 없습니다. 기존 문자 기록에는 준비 당시 수신자 정보가 남습니다.', action: '삭제', run: async () => { await api('POST', '/members/delete', { body: { ids: picked } }); stop(); } })}><Trash2 size={16} />{picked.length}명 삭제</button></span> : <button className="text-button" onClick={() => setSelecting(true)}>선택</button>}</div>
        {!visible.length && <Empty title="검색 결과가 없어요">다른 이름이나 번호로 검색해 주세요.</Empty>}
        <ul className="rows">{visible.map(m => {
          const info = <span className="grow"><strong>{m.name}</strong> <span className="muted small">{displayPhone(m.phone)}</span><span className="tags">{m.pt && <span className="tag">PT 회원</span>}{groups.filter(g => m.group_ids.includes(g.id)).map(g => <span className={'tag ' + g.color} key={g.id}>{g.name}</span>)}{m.blocked && <span className="status not_sent">발송 제외</span>}</span></span>;
          return <li key={m.id}>{selecting ? <label className="row"><input type="checkbox" checked={picked.includes(m.id)} onChange={e => setPicked(e.target.checked ? [...picked, m.id] : picked.filter(x => x !== m.id))} />{info}</label> : <button className="row" onClick={() => setEditing(m)}>{info}<ChevronRight size={18} /></button>}</li>;
        })}</ul></>}
    </section>
    <Modal open={!!editing} onClose={() => !busy && setEditing(null)} title={editing === 'new' ? '회원 추가' : '회원 수정'} description="이름과 휴대폰 번호만 있으면 됩니다.">{editing && <>
      {editing !== 'new' && <div className="view-actions"><a className="secondary" href={'sms:' + editing.phone}><MessageSquare size={17} />문자</a>{editing.pt && <a className="secondary" href={'#/members/' + editing.id}>PT 기록 보기</a>}</div>}
      <MemberForm state={state} member={editing === 'new' ? null : editing} busy={busy} run={run} onDone={() => setEditing(null)} /></>}</Modal>
    <ImportContacts open={importOpen} onClose={() => setImportOpen(false)} state={state} busy={busy} run={run} />
    <Confirm request={confirm} onClose={() => setConfirm(null)} busy={busy} run={run} />
  </>;
}

export const memberInput = ({ id: _, pt: __, ...m }: Member) => m;

/** 회원 탭에서는 연락처와 그룹, 회원관리 탭에서는 profile로 신체 정보까지 고친다. 화면에 없는 값은 그대로 보낸다. */
export function MemberForm({ state, member, profile = false, busy, run, onDone }: Shared & { member: Member | null; profile?: boolean; onDone: () => void }) {
  const newId = useNewId();
  const [groupIds, setGroupIds] = useState(member?.group_ids ?? []), [blocked, setBlocked] = useState(member?.blocked ?? false);
  return <form className="stack" onSubmit={async e => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    if (await run(async () => {
      await api('PUT', '/members/' + (member?.id ?? newId), { body: {
        ...(member && memberInput(member)), name: text(f, 'name'), phone: text(f, 'phone'), blocked, group_ids: groupIds,
        ...(profile && {
          gender: text(f, 'gender'), goal: text(f, 'goal'),
          birth_year: parseNumber(text(f, 'birth_year') ?? '', '출생연도'), height_cm: parseNumber(text(f, 'height_cm') ?? '', '키'),
          target_weight: parseNumber(text(f, 'target_weight') ?? '', '목표 체중'), target_body_fat: parseNumber(text(f, 'target_body_fat') ?? '', '목표 체지방률'),
          injury_notes: text(f, 'injury_notes'), experience: text(f, 'experience'), start_date: text(f, 'start_date'),
        }),
      } });
      toast.success('회원 정보를 저장했습니다.');
    })) onDone();
  }}>
    <label>이름<input name="name" required maxLength={60} defaultValue={member?.name} /></label>
    <label>휴대폰 번호<input name="phone" required inputMode="tel" defaultValue={member?.phone} placeholder="010-0000-0000" /></label>
    {profile ? <>
      <div className="two"><label>성별<select name="gender" defaultValue={member?.gender ?? ''}><option value="">선택 안 함</option><option>남</option><option>여</option></select></label><label>출생연도<input name="birth_year" inputMode="numeric" defaultValue={member?.birth_year ?? ''} placeholder="1990" /></label></div>
      <div className="two"><label>키 (cm)<input name="height_cm" inputMode="decimal" defaultValue={member?.height_cm ?? ''} /></label><label>운동 목적<select name="goal" defaultValue={member?.goal ?? ''}><option value="">선택 안 함</option>{['다이어트', '근력·근비대', '체형교정', '재활', '기타'].map(g => <option key={g}>{g}</option>)}</select></label></div>
      <div className="two"><label>목표 체중 (kg)<input name="target_weight" inputMode="decimal" defaultValue={member?.target_weight ?? ''} /></label><label>목표 체지방률 (%)<input name="target_body_fat" inputMode="decimal" defaultValue={member?.target_body_fat ?? ''} /></label></div>
      <label>부상·통증 이력과 주의사항<textarea name="injury_notes" rows={2} maxLength={2000} defaultValue={member?.injury_notes ?? ''} /></label>
      <label>운동 경력<input name="experience" maxLength={2000} defaultValue={member?.experience ?? ''} /></label>
      <label>시작일<input name="start_date" type="date" defaultValue={member?.start_date ?? ''} /></label>
    </> : <>
      <div><p className="field-label">그룹 선택</p>{state.groups.length ? state.groups.map(g => <CheckLabel key={g.id} checked={groupIds.includes(g.id)} onChange={b => setGroupIds(b ? [...groupIds, g.id] : groupIds.filter(x => x !== g.id))}>{g.name}</CheckLabel>) : <p className="muted small">그룹은 나중에 추가할 수 있어요.</p>}</div>
      <CheckLabel checked={blocked} onChange={setBlocked}>문자 발송 대상에서 제외</CheckLabel>
    </>}
    <button disabled={busy} className="primary">{busy ? '저장 중…' : '저장'}</button>
  </form>;
}
