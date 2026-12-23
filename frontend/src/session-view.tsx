import { useCallback, useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import html2canvas from 'html2canvas';
import { Download, Pencil, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import { api } from './lib/api.ts';
import type { State } from './lib/domain.ts';
import { toBlob } from './lib/image.ts';
import { progressText, reportDate, type Session } from './lib/pt.ts';
import type { Run } from './ui';
import ReportCard from './report-card';

async function download(url: string) {
  const r = await fetch(url).catch(() => null);
  if (!r?.ok) throw new Error('사진을 불러오지 못했습니다. 인터넷 연결을 확인해 주세요.');
  return r;
}
// 카드의 구성을 바꾼 시각. 이보다 먼저 만든 이미지는 옛 구성이라 다시 만든다. 카드를 바꾸면 배포할 때의 시각으로 고친다(미래로 두면 열 때마다 다시 만든다).
const CARD_CHANGED = Date.parse('2026-12-24T04:10:00+09:00');

/** 저장된 수업 한 건: 리포트 이미지를 미리 만들어 두고, 공유 단추는 준비된 이미지만 넘긴다. */
export default function SessionView({ id, state, run }: { id: string; state: State; run: Run }) {
  const [session, setSession] = useState<Session | null>(null), [image, setImage] = useState<{ file: File; url: string } | null>(null), [error, setError] = useState('');
  const [card, setCard] = useState<Record<string, string> | null>(null);
  const cardRef = useRef<HTMLDivElement>(null), turn = useRef(0);
  const member = state.members.find(m => m.id === session?.member_id);
  const name = member?.name ?? '';

  const prepare = useCallback(async (remake: boolean) => {
    const mine = ++turn.current; // 화면을 떠났거나 다시 만들기를 누르면 이전 작업은 결과를 버린다
    const stale = () => mine !== turn.current;
    setError(''); setImage(null);
    const urls: Record<string, string> = {};
    try {
      const s = await api<Session>('GET', '/sessions/' + id);
      if (stale()) return;
      setSession(s);
      const saved = s.report_url && !remake ? await download(s.report_url) : null;
      let blob: Blob;
      if (saved && Date.parse(saved.headers.get('last-modified') ?? '') >= CARD_CHANGED) blob = await saved.blob();
      else {
        await Promise.all(s.photos.filter(p => p.in_report).map(async p => { urls[p.id] = URL.createObjectURL(await (await download(p.url)).blob()); }));
        if (stale()) return;
        flushSync(() => setCard(urls));
        blob = await toBlob(await html2canvas(cardRef.current!, { scale: 2, backgroundColor: '#f2efea', logging: false }), 'image/png');
        if (stale()) return;
        const form = new FormData();
        form.append('file', blob, 'report.png');
        api('PUT', `/sessions/${id}/report`, { body: form }).catch(e => toast.warning('리포트 이미지를 보관하지 못했습니다. 공유는 할 수 있습니다.', { description: e.message }));
      }
      if (stale()) return;
      const who = state.members.find(m => m.id === s.member_id)?.name ?? '회원';
      setImage({ file: new File([blob], `${who} 회원님_PT리포트.png`, { type: 'image/png' }), url: URL.createObjectURL(blob) });
    } catch (e) { if (!stale()) setError((e as Error).message); } finally { setCard(c => c === urls ? null : c); Object.values(urls).forEach(URL.revokeObjectURL); }
    // state는 이름을 읽을 때만 쓴다. 목록을 새로 불러올 때마다 이미지를 다시 만들지 않는다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);
  useEffect(() => { prepare(false); return () => { turn.current++; }; }, [prepare]);
  useEffect(() => () => { if (image) URL.revokeObjectURL(image.url); }, [image]);

  function savePng() {
    const link = document.createElement('a');
    link.href = image!.url; link.download = image!.file.name; link.click();
  }
  // 누른 직후 바로 navigator.share를 불러야 iOS가 공유 창을 막지 않는다. 앞에 await를 두지 말 것.
  function share() {
    const files = [image!.file];
    if (!navigator.canShare?.({ files })) { savePng(); toast.info('이 기기는 바로 공유할 수 없어 PNG로 저장했습니다. 카카오톡 창에 이미지를 첨부해 주세요.'); return; }
    navigator.share({ title: `${name} 회원님 PT 리포트`, text: `${name}회원님 금일 PT 리포트 입니다!`, files }).then(
      () => run(async () => { await api('POST', `/sessions/${id}/shared`); setSession(s => s && { ...s, shared_at: new Date().toISOString() }); }),
      e => { if (e.name !== 'AbortError') toast.error('공유 창을 열지 못했습니다. PNG로 저장한 뒤 보내 주세요.'); });
  }

  return <>
    <a className="back" href={session ? '#/members/' + session.member_id : '#/members'}>← {name || '회원'}</a>
    {session && <div className="row-between"><div><h1>{reportDate(session.session_date)}</h1><strong className="accent">{progressText(session.session_no, session.package.total_sessions)}</strong></div><a className="secondary" href={`#/sessions/${id}/edit`}><Pencil size={16} />수정</a></div>}
    {error ? <div className="error" role="alert">{error} <button className="text-button" onClick={() => prepare(false)}>다시 시도</button></div> : image ? <img className="report-image" src={image.url} alt={`${name} 회원님 PT 리포트`} /> : <p className="notice" role="status">리포트 이미지를 준비하고 있습니다…</p>}
    <div className="stack">
      <button className="kakao" disabled={!image} onClick={share}>💬 카카오톡으로 보내기</button>
      <button className="secondary" disabled={!image} onClick={savePng}><Download size={17} />PNG로 저장</button>
      <button className="text-button" disabled={!image && !error} onClick={() => prepare(true)}><RefreshCw size={15} />이미지 다시 만들기</button>
      {session?.shared_at && <p className="muted small">마지막 공유: {new Date(session.shared_at).toLocaleString('ko-KR')}</p>}
    </div>
    {session && <PrivateNotes session={session} />}
    {card && session && <div className="offscreen" aria-hidden="true"><ReportCard ref={cardRef} session={session} memberName={name} trainerName={state.trainer.name} targetWeight={member?.target_weight ?? null} photoUrls={card} /></div>}
  </>;
}

/** 카드에는 넣지 않는 기록 */
function PrivateNotes({ session: s }: { session: Session }) {
  const hidden = s.photos.filter(p => !p.in_report);
  if (!s.condition && !s.pain && !s.homework && !hidden.length) return null;
  return <section className="panel stack"><h2>리포트에 넣지 않은 기록</h2>
    {s.condition && <p>컨디션 {s.condition} / 5</p>}{s.pain && <p>통증·불편 부위: {s.pain}</p>}{s.homework && <p className="pre">다음 수업까지 과제: {s.homework}</p>}
    {hidden.length > 0 && <div className="photo-strip">{hidden.map(p => <figure key={p.id}><img src={p.url} alt="" loading="lazy" /><figcaption>{[p.kind, p.angle].filter(Boolean).join(' · ')}</figcaption></figure>)}</div>}
  </section>;
}
