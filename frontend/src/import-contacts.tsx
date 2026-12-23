import { useEffect, useMemo, useRef, useState } from 'react';
import { FileUp, Smartphone } from 'lucide-react';
import { toast } from 'sonner';
import { chunk, displayPhone, matches, parseContacts, readContactFile, reviewContacts, validateImport, type ImportRow, type State } from './lib/domain.ts';
import { api } from './lib/api.ts';
import { isIos, Modal, Pick, SearchBox, type Run } from './ui';
import ShortcutContacts from './shortcut-contacts';

type Picker = { select: (fields: string[], options: { multiple: boolean }) => Promise<{ name?: string[]; tel?: string[] }[]> };
type Result = { added: number; duplicates: { name: string; phone: string }[] };

export default function ImportContacts({ open, onClose, state, busy, run }: { open: boolean; onClose: () => void; state: State; busy: boolean; run: Run }) {
  const ios = isIos(), mobile = ios || /Android/i.test(navigator.userAgent);
  const picker = (navigator as Navigator & { contacts?: Partial<Picker> }).contacts; // 갤럭시 Chrome에만 있다
  const canPick = mobile && !!picker?.select;
  const [loaded, setLoaded] = useState<ImportRow[] | null>(null), [selected, setSelected] = useState<Set<string>>(new Set());
  const [reading, setReading] = useState(false), [query, setQuery] = useState(''), [group, setGroup] = useState('none'), [text, setText] = useState('');
  const fileInput = useRef<HTMLInputElement>(null), request = useRef(0); // 창을 닫은 뒤에 늦게 도착한 결과는 버린다

  const rows = useMemo(() => reviewContacts(loaded ?? [], state.members), [loaded, state.members]);
  const usable = useMemo(() => rows.filter(r => !r.error).sort((a, b) => a.name.localeCompare(b.name, 'ko')), [rows]);
  const excluded = rows.filter(r => r.error), shown = usable.filter(r => matches(r, query));

  // 휴대폰 선택창처럼 이미 골라 온 목록은 선택된 채로, 연락처 전체일 수 있는 파일은 해제된 채로 시작한다.
  async function read(work: () => Promise<ImportRow[]>, preselect: boolean) {
    const id = ++request.current;
    setReading(true);
    try {
      const values = await work();
      if (id !== request.current || !values.length) return;
      setLoaded(values); setQuery('');
      setSelected(new Set(preselect ? reviewContacts(values, state.members).filter(r => !r.error).map(r => r.phone) : []));
    } catch (e) {
      if (id === request.current) toast.error((e as Error).message);
    } finally {
      if (id === request.current) setReading(false);
    }
  }
  const pick = () => read(async () => {
    try {
      const list = await (picker as Picker).select(['name', 'tel'], { multiple: true });
      return list.flatMap(c => (c.tel ?? []).map(phone => validateImport(c.name?.[0] ?? '', phone)));
    } catch {
      throw new Error('휴대폰 연락처를 열지 못했습니다. 다시 누르거나 연락처 파일을 이용해 주세요.');
    }
  }, true);
  useEffect(() => {
    if (open) { if (canPick) pick(); return; }
    request.current++;
    setLoaded(null); setSelected(new Set()); setReading(false); setQuery(''); setGroup('none'); setText('');
  }, [open]);

  const mark = (phones: string[], on: boolean) => setSelected(old => { const next = new Set(old); phones.forEach(p => on ? next.add(p) : next.delete(p)); return next; });
  async function register() {
    const chosen = usable.filter(r => selected.has(r.phone));
    const ok = await run(async () => {
      let added = 0, duplicates = 0;
      for (const part of chunk(chosen, 200)) {
        const result = await api<Result>('POST', '/members/import', { body: { rows: part, group_id: group === 'none' ? null : group } });
        added += result.added; duplicates += result.duplicates.length;
      }
      toast.success(added + '명을 등록했습니다.' + (duplicates ? ` 이미 등록된 ${duplicates}명은 제외했습니다.` : ''));
    });
    if (ok) onClose();
  }

  if (!mobile) return <Modal open={open} onClose={onClose} title="모바일에서 실행해 주세요" description="휴대폰에 저장된 연락처는 모바일에서 추가할 수 있습니다."><p>PC에서는 ‘+ 회원 추가’ 버튼으로 회원 이름과 휴대폰 번호를 한 명씩 입력해 주세요.</p><button className="primary" onClick={onClose}>확인</button></Modal>;

  if (loaded) {
    const count = usable.filter(r => selected.has(r.phone)).length, all = query.trim() ? '검색 결과 ' : '';
    return <Modal open={open} onClose={() => !busy && onClose()} title="등록할 회원 고르기" description="고른 사람만 저장합니다. 나머지 연락처는 이 휴대폰 밖으로 보내지 않습니다.">
      {usable.length > 0 ? <>
        <SearchBox label="연락처 검색" value={query} onChange={setQuery} />
        <div className="actions">
          <button className="secondary grow" disabled={busy || !shown.length} onClick={() => mark(shown.map(r => r.phone), true)}>{all}모두 선택</button>
          <button className="secondary grow" disabled={busy || !shown.length} onClick={() => mark(shown.map(r => r.phone), false)}>{all}모두 해제</button>
        </div>
        <div className="contact-list" role="group" aria-label="연락처 목록">
          {shown.map(r => <label className="import-row" key={r.phone}><input type="checkbox" disabled={busy} checked={selected.has(r.phone)} onChange={e => mark([r.phone], e.target.checked)} /><span><strong>{r.name}</strong><small className="muted">{displayPhone(r.phone)}</small></span></label>)}
          {!shown.length && <p className="muted">검색 결과가 없어요.</p>}
        </div>
      </> : <p className="notice">새로 등록할 수 있는 연락처가 없습니다.</p>}
      {excluded.length > 0 && <details><summary>제외된 연락처 {excluded.length}개</summary><div className="contact-list">{excluded.map((r, i) => <div className="import-row" key={i}><span><strong>{r.name || '이름 없음'}</strong><small className="muted">{displayPhone(r.phone)}</small></span><small className="bad">{r.error}</small></div>)}</div></details>}
      {usable.length > 0 && <>
        {state.groups.length > 0 && <Pick label="등록할 그룹" value={group} onChange={setGroup} options={[{ value: 'none', label: '그룹 지정 안 함' }, ...state.groups.map(g => ({ value: g.id, label: g.name }))]} />}
        <button className="primary" disabled={busy || !count} onClick={register}>{busy ? '등록 중…' : count ? count + '명 등록' : '등록할 사람을 골라 주세요'}</button>
      </>}
      <button className="text-button neutral" disabled={busy} onClick={() => setLoaded(null)}>연락처 다시 가져오기</button>
    </Modal>;
  }

  return <Modal open={open} onClose={onClose} title="연락처에서 추가" description="연락처를 가져온 다음, 목록에서 등록할 사람을 고릅니다.">
    {canPick && <button className="primary" disabled={reading} onClick={pick}><Smartphone size={18} />휴대폰 연락처 열기</button>}
    {ios && <ol className="shortcut-steps">
      <li>아이폰 <strong>연락처</strong> 앱에서 왼쪽 위 <strong>목록</strong> 버튼을 누릅니다.</li>
      <li><strong>모든 연락처</strong>를 길게 눌러 <strong>내보내기</strong>를 고릅니다.</li>
      <li>이름과 전화번호만 남기고 <strong>완료</strong>를 누른 뒤 <strong>파일에 저장</strong>합니다.</li>
      <li>여기로 돌아와 아래 버튼으로 그 파일을 고릅니다.</li>
    </ol>}
    {mobile && !ios && !canPick && <p className="notice">이 브라우저에서는 휴대폰 연락처를 바로 열 수 없습니다. <strong>Chrome</strong>에서 이 주소를 열면 바로 고를 수 있습니다. 여기서는 연락처 앱에서 내보낸 파일을 이용해 주세요.</p>}
    <button className={canPick ? 'secondary' : 'primary'} disabled={reading} onClick={() => fileInput.current?.click()}><FileUp size={18} />{reading ? '연락처 읽는 중…' : '연락처 파일 고르기'}</button>
    <input type="file" ref={fileInput} hidden onChange={e => { const f = e.target.files?.[0]; if (f) read(() => readContactFile(f), false); e.target.value = ''; }} />
    <p className="muted small">연락처 앱에서 내보낸 VCF 파일이나 이름·전화번호가 담긴 CSV 파일을 쓸 수 있습니다.</p>
    <details><summary>다른 방법으로 가져오기</summary><div className="stack">
      <label>이름과 전화번호 붙여넣기<textarea rows={3} placeholder={'이름,전화번호\n(각 줄에 한 명씩 입력)'} value={text} onChange={e => setText(e.target.value)} /></label>
      <button className="secondary" disabled={reading || !text.trim()} onClick={() => read(async () => parseContacts(text), true)}>붙여넣은 목록 확인</button>
      {ios && <ShortcutContacts onReview={values => read(async () => values, true)} />}
    </div></details>
  </Modal>;
}
