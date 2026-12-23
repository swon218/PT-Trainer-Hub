import { useState } from 'react';
import { Layers, MessageSquare, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import { api } from './lib/api.ts';
import { displayPhone, type Group, type State } from './lib/domain.ts';
import { CheckLabel, Confirm, Empty, Modal, Pick, useNewId, type ConfirmRequest, type Run } from './ui';

export default function Groups({ state, busy, run, onCompose }: { state: State; busy: boolean; run: Run; onCompose: (id: string) => void }) {
  const { members, groups } = state;
  const [editing, setEditing] = useState<Group | 'new' | null>(null), [confirm, setConfirm] = useState<ConfirmRequest | null>(null);
  return <>
    <div className="view-actions"><button className="primary" onClick={() => setEditing('new')}><Plus size={18} />그룹 만들기</button></div>
    {groups.length ? <div className="group-cards">{groups.map(g => {
      const gm = members.filter(m => m.group_ids.includes(g.id));
      return <article className="panel group-card" key={g.id}>
        <div className="row-between"><h2><span className={'dot ' + g.color} />{g.name}</h2><button className="icon-button" aria-label={g.name + ' 수정'} onClick={() => setEditing(g)}><Pencil size={18} /></button></div>
        <p className="muted small">회원 {gm.length}명 · 발송 대상 {gm.filter(m => !m.blocked).length}명</p>
        <div className="tags">{gm.length ? gm.slice(0, 4).map(m => <span className="tag" key={m.id}>{m.name}</span>) : <span className="muted small">회원을 추가해 주세요</span>}{gm.length > 4 && <span className="tag">+{gm.length - 4}</span>}</div>
        <div className="actions"><button className="secondary grow" onClick={() => onCompose(g.id)}><MessageSquare size={16} />문자 준비</button><button className="icon-button" aria-label={g.name + ' 삭제'} onClick={() => setConfirm({ title: g.name + ' 그룹을 삭제할까요?', description: '그룹만 삭제되며 회원 연락처와 기존 문자 기록은 유지됩니다.', action: '삭제', run: () => api('DELETE', '/groups/' + g.id) })}><Trash2 size={17} /></button></div>
      </article>;
    })}</div> : <section className="panel"><Empty icon={Layers} title="자주 연락할 회원을 모아 보세요" action={<button className="primary" onClick={() => setEditing('new')}>첫 그룹 만들기</button>}>A그룹, 오전 수업 회원 등 원하는 이름으로 만들 수 있어요.</Empty></section>}
    <Modal open={!!editing} onClose={() => !busy && setEditing(null)} title={editing === 'new' ? '그룹 만들기' : '그룹 수정'} description="여러 그룹에 같은 회원을 넣을 수 있어요.">{editing && <GroupForm state={state} group={editing === 'new' ? null : editing} busy={busy} run={run} onDone={() => setEditing(null)} />}</Modal>
    <Confirm request={confirm} onClose={() => setConfirm(null)} busy={busy} run={run} />
  </>;
}

function GroupForm({ state, group, busy, run, onDone }: { state: State; group: Group | null; busy: boolean; run: Run; onDone: () => void }) {
  const newId = useNewId(), id = group?.id ?? newId;
  const [name, setName] = useState(group?.name ?? ''), [color, setColor] = useState(group?.color ?? 'green'), [search, setSearch] = useState('');
  const [selected, setSelected] = useState(() => state.members.filter(m => m.group_ids.includes(id)).map(m => m.id));
  const drop = (id: string) => setSelected(selected.filter(x => x !== id));
  return <form className="stack" onSubmit={async e => {
    e.preventDefault();
    if (await run(async () => { await api('PUT', '/groups/' + id, { body: { name, color, member_ids: selected } }); toast.success('그룹을 저장했습니다.'); })) onDone();
  }}>
    <label>그룹 이름<input maxLength={40} required value={name} onChange={e => setName(e.target.value)} placeholder="예: A그룹, 오전 수업 회원" /></label>
    <Pick label="그룹 색상" value={color} onChange={setColor} options={[{ value: 'green', label: '초록' }, { value: 'blue', label: '파랑' }, { value: 'orange', label: '주황' }, { value: 'purple', label: '보라' }]} />
    <div className="search-field"><Search size={18} /><input placeholder="그룹에 추가할 회원 검색" aria-label="그룹 회원 검색" value={search} onChange={e => setSearch(e.target.value)} /></div>
    <div className="member-picker">{state.members.filter(m => m.name.includes(search) || m.phone.includes(search.replace(/-/g, ''))).map(m => <div className="pick-member" key={m.id}><CheckLabel checked={selected.includes(m.id)} onChange={b => b ? setSelected([...selected, m.id]) : drop(m.id)}><strong>{m.name}</strong><small className="muted">{displayPhone(m.phone)}</small></CheckLabel>{group && selected.includes(m.id) && <button type="button" className="icon-button" aria-label={m.name + ' 그룹에서 빼기'} onClick={() => drop(m.id)}><X size={18} /></button>}</div>)}{!state.members.length && <p className="muted">먼저 빈 그룹을 만들고, 회원을 등록하면서 배정할 수 있어요.</p>}</div>
    <p className="muted small">{selected.length}명 선택{group && '. ×를 누르고 저장하면 그룹에서만 빠지고 회원 정보는 남습니다.'}</p>
    <button className="primary" disabled={busy}>{busy ? '저장 중…' : '그룹 저장'}</button>
  </form>;
}
