import { useState, type ChangeEvent } from 'react';
import { Camera, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { api } from './lib/api.ts';
import { shrink } from './lib/image.ts';
import { reportDate, today } from './lib/pt.ts';
import { Modal, useNewId, type Run } from './ui';

/** session이 있으면 수업 기록에 붙인 사진이라 여기서는 보기만 한다. */
export type InbodyPhoto = { id: string; url: string; measured_on: string; session?: { id: string; session_no: number } };
type Props = { memberId: string; busy: boolean; run: Run; reload: () => Promise<void> };

/** 회원별 인바디 결과지 보관함. PT 시작 전 사진도 넣을 수 있게 수업 기록과 따로 둔다. */
export default function Inbody({ photos, ...shared }: Props & { photos: InbodyPhoto[] }) {
  const [adding, setAdding] = useState(false), [shown, setShown] = useState<InbodyPhoto | null>(null);
  const { busy } = shared, sorted = [...photos].sort((a, b) => b.measured_on.localeCompare(a.measured_on));
  return <section className="panel stack">
    <div className="row-between"><h2>인바디 기록</h2><button className="text-button" onClick={() => setAdding(true)}><Plus size={15} />사진 추가</button></div>
    {sorted.length ? <div className="photo-strip">{sorted.map(p => <button className="photo-button" key={p.id} onClick={() => setShown(p)}><img src={p.url} alt="인바디 결과지" /><span className="small">{p.measured_on.replaceAll('-', '.')}</span>{p.session && <span className="muted small">{p.session.session_no}회차 기록</span>}</button>)}</div>
      : <p className="muted small">PT 시작 전에 잰 결과지부터 넣어 두면 나중에 변화를 비교할 수 있습니다.</p>}
    <Modal open={adding} onClose={() => !busy && setAdding(false)} title="인바디 사진 추가" description="숫자가 잘 보이도록 결과지 한 장이 화면에 꽉 차게 찍어 주세요."><AddForm {...shared} onDone={() => setAdding(false)} /></Modal>
    <Modal open={!!shown} onClose={() => !busy && setShown(null)} title={shown ? `${reportDate(shown.measured_on)} 인바디` : ''} description="사진을 누르면 크게 열립니다.">{shown && <Viewer {...shared} photo={shown} onDone={() => setShown(null)} />}</Modal>
  </section>;
}

function AddForm({ memberId, busy, run, reload, onDone }: Props & { onDone: () => void }) {
  const id = useNewId();
  const [photo, setPhoto] = useState<{ file: Blob; url: string } | null>(null), [reading, setReading] = useState(false), [day, setDay] = useState('');
  async function pick(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setReading(true);
    // 결과지의 작은 숫자를 나중에 읽어야 하므로 다른 사진보다 크게 남긴다.
    try { const blob = await shrink(file, 2400); setPhoto({ file: blob, url: URL.createObjectURL(blob) }); } catch (error) { toast.error((error as Error).message); }
    setReading(false);
  }
  return <form className="stack" onSubmit={async e => {
    e.preventDefault();
    if (await run(async () => {
      if (!photo) throw new Error('인바디 결과지 사진을 선택해 주세요.');
      const form = new FormData();
      form.append('measured_on', day); form.append('file', photo.file, 'inbody.jpg');
      await api('POST', `/members/${memberId}/inbody/${id}`, { body: form });
      await reload();
      toast.success('인바디 사진을 저장했습니다.');
    })) onDone();
  }}>
    {photo && <img className="inbody-image" src={photo.url} alt="선택한 인바디 결과지" />}
    <label className="secondary"><Camera size={17} />{reading ? '사진 읽는 중…' : photo ? '다른 사진 고르기' : '사진 찍기·고르기'}<input type="file" accept="image/*" className="sr-only" disabled={reading || busy} onChange={pick} /></label>
    <label>측정일 (결과지에 적힌 날짜)<input type="date" required max={today()} value={day} onChange={e => setDay(e.target.value)} /></label>
    <button className="primary" disabled={busy || reading || !photo}>{busy ? '저장 중…' : '저장'}</button>
  </form>;
}

function Viewer({ photo, busy, run, reload, onDone }: Props & { photo: InbodyPhoto; onDone: () => void }) {
  const [day, setDay] = useState(photo.measured_on), [deleting, setDeleting] = useState(false);
  const save = async (method: string, message: string, body?: unknown) => { if (await run(async () => { await api(method, '/inbody/' + photo.id, { body }); await reload(); toast.success(message); })) onDone(); };
  return <>
    <a href={photo.url} target="_blank" rel="noreferrer"><img className="inbody-image" src={photo.url} alt="인바디 결과지" /></a>
    {photo.session ? <p className="muted small">{photo.session.session_no}회차 수업 기록에 넣은 사진입니다. 날짜와 사진은 <a href={`#/sessions/${photo.session.id}/edit`}>수업 기록</a>에서 고칩니다.</p>
      : deleting ? <><p>이 사진을 지울까요? 지우면 되돌릴 수 없습니다.</p><div className="actions"><button className="secondary grow" disabled={busy} onClick={() => setDeleting(false)}>취소</button><button className="danger grow" disabled={busy} onClick={() => save('DELETE', '인바디 사진을 지웠습니다.')}>사진 삭제</button></div></>
      : <form className="stack" onSubmit={e => { e.preventDefault(); save('PUT', '측정일을 고쳤습니다.', { measured_on: day }); }}>
        <label>측정일<input type="date" required max={today()} value={day} onChange={e => setDay(e.target.value)} /></label>
        <div className="actions"><button type="button" className="secondary grow" disabled={busy} onClick={() => setDeleting(true)}>삭제</button><button className="primary grow" disabled={busy || day === photo.measured_on}>날짜 저장</button></div>
      </form>}
  </>;
}
