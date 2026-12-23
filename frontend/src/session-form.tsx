import { useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react';
import { Camera, Copy, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { api } from './lib/api.ts';
import type { Member, State } from './lib/domain.ts';
import { loadDraft, removeDraft, saveDraft } from './lib/draft.ts';
import { shrink } from './lib/image.ts';
import { angles, blankExercise, bodyParts, exerciseText, isBlank, isBodyPhotoSession, parseExercises, parseNumber, photoKinds, progressText, toInput, today, type Exercise, type ExerciseInput, type Measures, type Package, type PhotoMeta, type Session } from './lib/pt.ts';
import { CheckLabel, Chips, Modal, type Run } from './ui';
import { memberInput } from './members';

type FormInfo = { last_exercises: Exercise[]; last_session?: Partial<Pick<Session, NumberKey | 'intensity' | 'trainer_memo' | 'diet_memo'>> /* 서버를 갱신하기 전에는 없다 */; last_measures: Measures; exercise_names: Record<string, string>; package: Package | null };
type PhotoItem = PhotoMeta & { id: string; saved: boolean; url?: string; file?: Blob };
const numberFields = { weight: '체중', body_fat: '체지방', muscle: '골격근', calories: '칼로리', duration_min: '시간', avg_heart_rate: '심박수' } as const;
const textFields = ['pain', 'intensity', 'trainer_memo', 'diet_memo', 'homework'] as const;
type NumberKey = keyof typeof numberFields;
type Fields = Record<NumberKey | typeof textFields[number] | 'session_no' | 'session_date', string> & { status: 'done' | 'no_show'; condition: string | null; exercises: ExerciseInput[] };
type Draft = { id: string; fields: Fields; photos: PhotoItem[]; removed: string[] };

function start(session?: Session, date = today()): Draft {
  const s = (key: NumberKey | typeof textFields[number] | 'session_no') => String(session?.[key] ?? '');
  return {
    id: session?.id ?? crypto.randomUUID(),
    fields: {
      session_no: s('session_no'), session_date: session?.session_date ?? date, status: session?.status ?? 'done', condition: session?.condition ? String(session.condition) : null,
      weight: s('weight'), body_fat: s('body_fat'), muscle: s('muscle'), calories: s('calories'), duration_min: s('duration_min'), avg_heart_rate: s('avg_heart_rate'),
      pain: s('pain'), intensity: s('intensity'), trainer_memo: s('trainer_memo'), diet_memo: s('diet_memo'), homework: s('homework'),
      exercises: session?.exercises.length ? session.exercises.map(toInput) : [blankExercise],
    },
    photos: session?.photos.map(p => ({ ...p, saved: true })) ?? [], removed: [],
  };
}
const photoBody = ({ kind, exercise_name, angle, feedback, in_report }: PhotoItem, position: number) => ({ position, kind, exercise_name, angle, feedback: feedback?.trim() || null, in_report });

type Shared = { state: State; busy: boolean; run: Run };
/** memberId면 새 기록, sessionId면 지난 기록 수정. date는 지난 일정을 뒤늦게 기록할 때만 받는다. */
export default function SessionForm({ memberId, sessionId, date, ...shared }: Shared & { memberId?: string; sessionId?: string; date?: string }) {
  const [loaded, setLoaded] = useState<{ session?: Session; info: FormInfo } | null>(null), [error, setError] = useState('');
  const load = useCallback(async () => {
    setError('');
    try {
      const session = sessionId ? await api<Session>('GET', '/sessions/' + sessionId) : undefined;
      setLoaded({ session, info: await api<FormInfo>('GET', `/members/${session?.member_id ?? memberId}/form${sessionId ? '?session_id=' + sessionId : ''}`) });
    } catch (e) { setError((e as Error).message); }
  }, [memberId, sessionId]);
  useEffect(() => { load(); }, [load]);
  const member = shared.state.members.find(m => m.id === (memberId ?? loaded?.session?.member_id));
  if (error) return <div className="error" role="alert">{error} <button className="text-button" onClick={load}>다시 시도</button></div>;
  if (!loaded || !member) return <p className="muted">불러오는 중…</p>;
  if (!loaded.session && !loaded.info.package?.remaining) return <><a className="back" href={'#/members/' + member.id}>← {member.name}</a><div className="notice stack"><strong>{loaded.info.package ? `${loaded.info.package.total_sessions}회를 모두 사용했습니다.` : '등록된 PT 묶음이 없습니다.'}</strong><p>{loaded.info.package ? '재등록(새 묶음 추가)하면 수업을 기록할 수 있습니다.' : 'PT 결제 회차를 먼저 등록해 주세요.'}</p><a className="primary" href={'#/members/' + member.id}>회원 화면에서 등록하기</a></div></>;
  return <Editor {...shared} member={member} session={loaded.session} info={loaded.info} date={date} />;
}

function Editor({ busy, run, member, session, info, date }: Shared & { member: Member; session?: Session; info: FormInfo; date?: string }) {
  const key = session?.id ?? 'new:' + member.id + (date ? ':' + date : '');
  const [initial] = useState(() => start(session, date));
  const [draft, setDraft] = useState<Draft>(() => {
    const kept = loadDraft<Draft>(key);
    // 임시 저장에는 글자만 있다. 이미 올린 사진의 주소는 서버 값에서 다시 붙인다.
    return kept ? { ...kept, photos: kept.photos.map(p => ({ ...p, url: session?.photos.find(x => x.id === p.id)?.url })) } : initial;
  });
  const [restored, setRestored] = useState(draft !== initial), [askCopy, setAskCopy] = useState(false), [reading, setReading] = useState(false);
  const finished = useRef(false);
  const sent = useRef(new Map(initial.photos.map((p, i) => [p.id, JSON.stringify(photoBody(p, i))])));
  const { fields, photos } = draft;
  const pack = info.package!;
  const number = Number(fields.session_no) || pack.used + 1;
  const done = fields.status === 'done';
  const bodyPhotoDay = done && isBodyPhotoSession(number, pack.total_sessions);
  const needsConsent = !member.photo_consent_at && (bodyPhotoDay || photos.some(p => p.kind === '체형'));
  const unsavedPhotos = photos.some(p => !p.saved && p.file);
  const back = session ? '#/sessions/' + session.id : '#/members/' + member.id;

  useEffect(() => { if (draft !== initial && !finished.current) saveDraft(key, { ...draft, photos: draft.photos.map(({ file: _, url: __, ...p }) => p) }); }, [draft, initial, key]);
  useEffect(() => {
    if (!unsavedPhotos) return;
    const guard = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', guard);
    return () => window.removeEventListener('beforeunload', guard);
  }, [unsavedPhotos]);

  const set = (values: Partial<Fields>) => setDraft(d => ({ ...d, fields: { ...d.fields, ...values } }));
  const setPhoto = (id: string, values: Partial<PhotoItem>) => setDraft(d => ({ ...d, photos: d.photos.map(p => p.id === id ? { ...p, ...values } : p) }));
  const setExercise = (i: number, values: Partial<ExerciseInput>) => set({ exercises: fields.exercises.map((e, n) => n === i ? { ...e, ...values } : e) });
  const input = (name: NumberKey | typeof textFields[number]) => ({ value: fields[name], onChange: (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => set({ [name]: e.target.value }) });
  const numberInput = (name: NumberKey, label: string) => {
    const last = name in info.last_measures ? info.last_measures[name as keyof Measures] : null;
    return <label key={name}>{label}<input inputMode="decimal" {...input(name)} placeholder={last === null ? '' : `지난 ${last}`} /></label>;
  };
  /** 사진을 뺀 리포트 내용을 지난 수업에서 가져온다. 운동 외의 칸은 비어 있을 때만 채워 이미 쓴 내용을 덮어쓰지 않는다. */
  const copyLast = (keep: ExerciseInput[]) => {
    const blanks = Object.entries({ ...info.last_session, ...info.last_measures }).filter(([k, v]) => v !== null && !fields[k as NumberKey].trim());
    set({ ...Object.fromEntries(blanks.map(([k, v]) => [k, String(v)])), exercises: [...keep, ...info.last_exercises.map(e => ({ ...toInput(e), memo: '' }))] });
    setAskCopy(false);
    toast.success('지난 수업 내용을 불러왔습니다. 달라진 것만 고치고 오늘 사진을 추가하세요.');
  };

  async function addPhotos(e: ChangeEvent<HTMLInputElement>, kind: string, replaceId?: string) {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    setReading(true);
    for (const file of files) try {
      const blob = await shrink(file), url = URL.createObjectURL(blob);
      if (replaceId) setPhoto(replaceId, { file: blob, url });
      else setDraft(d => ({ ...d, photos: [...d.photos, { id: crypto.randomUUID(), saved: false, file: blob, url, kind, exercise_name: null, angle: null, feedback: '', in_report: kind !== '체형' }] }));
    } catch (error) { toast.error((error as Error).message); }
    setReading(false);
  }
  const dropPhoto = (p: PhotoItem) => setDraft(d => ({ ...d, photos: d.photos.filter(x => x.id !== p.id), removed: p.saved ? [...d.removed, p.id] : d.removed }));

  async function save() {
    const ok = await run(async () => {
      const numbers = Object.fromEntries(Object.entries(numberFields).map(([k, label]) => [k, parseNumber(fields[k as NumberKey], label)]));
      const texts = Object.fromEntries(textFields.map(k => [k, fields[k].trim() || null]));
      const exercises = parseExercises(fields.exercises);
      if (done && !exercises.length) throw new Error('운동을 한 가지 이상 입력해 주세요.');
      if (!fields.session_date) throw new Error('수업 날짜를 입력해 주세요.');
      if (photos.some(p => !p.saved && !p.file)) throw new Error('다시 선택해야 하는 사진이 있습니다. 사진을 고르거나 삭제해 주세요.');
      if (photos.some(p => p.kind === '체형') && !member.photo_consent_at) throw new Error('체형 사진을 저장하려면 회원의 사진 저장 동의를 먼저 체크해 주세요.');
      await api('PUT', '/sessions/' + draft.id, { body: { member_id: member.id, session_no: parseNumber(fields.session_no, '회차'), session_date: fields.session_date, status: fields.status, condition: fields.condition && Number(fields.condition), ...numbers, ...texts, exercises } });
      try {
        for (const id of draft.removed) await api('DELETE', '/photos/' + id);
        for (const [i, p] of photos.entries()) {
          const body = photoBody(p, i), json = JSON.stringify(body);
          if (sent.current.get(p.id) === json) continue;
          if (p.saved) await api('PUT', '/photos/' + p.id, { body });
          else {
            const form = new FormData();
            form.append('meta', json); form.append('file', p.file!, 'photo.jpg');
            await api('POST', `/sessions/${draft.id}/photos/${p.id}`, { body: form });
          }
          sent.current.set(p.id, json);
          setPhoto(p.id, { saved: true });
        }
      } catch (e) { throw new Error('수업 기록은 저장됐지만 사진을 모두 올리지 못했습니다. 저장을 다시 눌러 주세요. ' + (e as Error).message); }
    });
    if (!ok) return;
    finished.current = true;
    removeDraft(key);
    location.replace(done ? '#/sessions/' + draft.id : '#/members/' + member.id);
  }

  return <form className="stack session-form" onSubmit={e => { e.preventDefault(); save(); }}>
    <a className="back" href={back} onClick={e => { if (unsavedPhotos && !confirm('아직 저장하지 않은 사진은 사라집니다. 나갈까요?')) e.preventDefault(); }}>← 뒤로</a>
    <div><h1>{member.name} {session ? '기록 수정' : 'PT 기록'}</h1><strong className="accent">{progressText(number, pack.total_sessions)}</strong></div>
    {member.injury_notes && <p className="notice warn pre">주의사항: {member.injury_notes}</p>}
    {restored && <div className="notice row-between"><span>작성 중이던 내용을 불러왔습니다.</span><button type="button" className="text-button" onClick={() => { removeDraft(key); setDraft(initial); setRestored(false); }}>버리고 새로 쓰기</button></div>}

    <section className="panel stack">
      <Chips label="수업 상태" value={done ? '수업 완료' : '노쇼 (회차 차감)'} options={['수업 완료', '노쇼 (회차 차감)']} onChange={v => set({ status: v === '수업 완료' ? 'done' : 'no_show' })} />
      <div className="two"><label>날짜<input type="date" required value={fields.session_date} onChange={e => set({ session_date: e.target.value })} /></label><label>회차<input inputMode="numeric" value={fields.session_no} placeholder={`${pack.used + 1} (자동)`} onChange={e => set({ session_no: e.target.value })} /></label></div>
    </section>

    {done && <>
      {info.last_exercises.length > 0 && <button type="button" className="secondary" onClick={() => fields.exercises.every(isBlank) ? copyLast([]) : setAskCopy(true)}><Copy size={16} />지난 수업 운동 불러오기</button>}

      <section className="panel stack">
        <h2>현재 신체 기록표</h2>
        <div className="three">{numberInput('weight', '체중 (kg)')}{numberInput('body_fat', '체지방 (%)')}{numberInput('muscle', '골격근 (kg)')}</div>
        <p className="muted small">비워 두면 리포트에 지난 측정값이 표시됩니다. {member.target_weight ? `목표 체중은 ${member.target_weight}kg입니다.` : '회원 정보에 목표 체중을 넣으면 함께 표시됩니다.'}</p>
      </section>

      <section className="panel stack">
        <h2>오늘의 운동 요약</h2>
        <div className="three">{numberInput('calories', '칼로리')}{numberInput('duration_min', '시간 (분)')}{numberInput('avg_heart_rate', '평균 심박수')}</div>
        <div><p className="field-label">강도</p><Chips label="강도" clearable value={fields.intensity} options={['하', '중하', '중', '중상', '상']} onChange={v => set({ intensity: v ?? '' })} /></div>
      </section>

      <section className="panel stack">
        <h2>오늘 수행한 운동</h2>
        <datalist id="exercise-names">{Object.keys(info.exercise_names).map(n => <option key={n} value={n} />)}</datalist>
        {fields.exercises.map((e, i) => <div className="exercise" key={i}>
          <div className="exercise-name"><input aria-label={`${i + 1}번째 종목명`} list="exercise-names" autoComplete="off" maxLength={60} placeholder="종목명" value={e.name} onChange={ev => { const name = ev.target.value, known = info.exercise_names[name.trim()]; setExercise(i, known ? { name, body_part: known } : { name }); }} />
            <select aria-label={`${i + 1}번째 부위`} value={e.body_part} onChange={ev => setExercise(i, { body_part: ev.target.value })}><option value="">부위</option>{bodyParts.map(b => <option key={b}>{b}</option>)}</select></div>
          <div className="exercise-numbers">{([['weight_kg', 'kg', 'decimal'], ['sets', '세트', 'numeric'], ['reps', '회', 'numeric']] as const).map(([k, label, mode]) => <label key={k}>{label}<input inputMode={mode} value={e[k]} onChange={ev => setExercise(i, { [k]: ev.target.value })} /></label>)}
            <button type="button" className="icon-button" aria-label={`${e.name || i + 1 + '번째 운동'} 삭제`} onClick={() => set({ exercises: fields.exercises.length > 1 ? fields.exercises.filter((_, n) => n !== i) : [blankExercise] })}><Trash2 size={18} /></button></div>
        </div>)}
        <button type="button" className="secondary" onClick={() => set({ exercises: [...fields.exercises, blankExercise] })}><Plus size={17} />운동 추가</button>
      </section>

      <section className="panel stack">
        <h2>첨부 운동 사진 및 개별 피드백</h2>
        {bodyPhotoDay && <div className="notice"><strong>이번 회차는 체형 사진 촬영 회차입니다.</strong><p>정면·측면·후면을 찍어 두면 나중에 변화를 비교할 수 있어요. 건너뛰어도 됩니다.</p></div>}
        {needsConsent && <CheckLabel checked={false} onChange={() => run(async () => { await api('PUT', '/members/' + member.id, { body: { ...memberInput(member), photo_consent_at: new Date().toISOString() } }); toast.success('사진 저장 동의를 기록했습니다.'); })}>회원에게 사진 저장 동의를 받았습니다 <small className="muted">(체형 사진 저장에 필요)</small></CheckLabel>}
        {photos.map((p, i) => <article className="photo" key={p.id}>
          <div className="photo-top">{p.url ? <img src={p.url} alt={`사진 ${i + 1}`} /> : p.saved ? <span className="photo-missing">저장됨</span> : <label className="photo-missing">다시 선택<input type="file" accept="image/*" hidden onChange={e => addPhotos(e, p.kind, p.id)} /></label>}
            <label className="grow">사진 {i + 1} 피드백<textarea rows={3} maxLength={4000} placeholder="예: 무릎 위치 주의" value={p.feedback ?? ''} onChange={e => setPhoto(p.id, { feedback: e.target.value })} /></label></div>
          <div className="photo-more"><details open={p.kind === '체형'}><summary>{p.kind}{!p.in_report && ' · 리포트에 안 나감'}</summary><div className="stack">
            <Chips label={`사진 ${i + 1} 종류`} value={p.kind} options={photoKinds} onChange={kind => setPhoto(p.id, { kind: kind!, in_report: kind !== '체형', exercise_name: kind === '운동 자세' ? p.exercise_name : null, angle: kind === '운동 자세' || kind === '체형' ? p.angle : null })} />
            {(p.kind === '운동 자세' || p.kind === '체형') && <Chips label={`사진 ${i + 1} 각도`} value={p.angle} options={angles} clearable onChange={angle => setPhoto(p.id, { angle })} />}
            {p.kind === '운동 자세' && <select aria-label={`사진 ${i + 1} 종목`} value={p.exercise_name ?? ''} onChange={e => setPhoto(p.id, { exercise_name: e.target.value || null })}><option value="">종목 선택 (선택)</option>{[...new Set([...fields.exercises.map(e => e.name.trim()), p.exercise_name ?? ''])].filter(Boolean).map(n => <option key={n}>{n}</option>)}</select>}
            <CheckLabel checked={p.in_report} onChange={in_report => setPhoto(p.id, { in_report })}>카톡 리포트에 넣기</CheckLabel></div></details>
            <button type="button" className="icon-button" aria-label={`사진 ${i + 1} 삭제`} onClick={() => dropPhoto(p)}><Trash2 size={18} /></button></div>
        </article>)}
        <div className="actions"><label className="secondary grow"><Camera size={17} />{reading ? '사진 읽는 중…' : '사진 추가'}<input type="file" accept="image/*" multiple className="sr-only" disabled={reading} onChange={e => addPhotos(e, '운동 자세')} /></label>
          {bodyPhotoDay && <label className="secondary grow"><Camera size={17} />체형 사진 추가<input type="file" accept="image/*" multiple className="sr-only" disabled={reading} onChange={e => addPhotos(e, '체형')} /></label>}</div>
      </section>
    </>}

    <section className="panel stack">
      <label>트레이너 메모<textarea rows={3} maxLength={4000} {...input('trainer_memo')} /></label>
      {done && <label>식단 피드백<textarea rows={4} maxLength={4000} placeholder={'아침:\n점심:\n저녁:'} {...input('diet_memo')} /></label>}
    </section>

    {done && <details className="panel more" open={!!fields.condition || !!fields.pain || !!fields.homework}><summary>리포트에 나오지 않는 기록 (선택)</summary><div className="stack">
      <div><p className="field-label">컨디션 (5가 가장 좋음)</p><Chips label="컨디션" clearable value={fields.condition} options={['1', '2', '3', '4', '5']} onChange={condition => set({ condition })} /></div>
      <label>통증·불편 부위<input maxLength={200} {...input('pain')} /></label>
      <label>다음 수업까지 과제<textarea rows={2} maxLength={4000} {...input('homework')} /></label>
    </div></details>}

    <div className="save-bar"><button className="primary full" disabled={busy || reading}>{busy ? '저장 중…' : done ? '저장하고 리포트 만들기' : '노쇼로 저장'}</button></div>

    <Modal open={askCopy} onClose={() => setAskCopy(false)} title="이미 입력한 운동이 있어요" description="지난 수업 운동을 어떻게 넣을까요? 다른 칸은 비어 있는 곳만 채웁니다.">
      <ul className="small">{info.last_exercises.map((e, i) => <li key={i}>{e.name} {exerciseText(e)}</li>)}</ul>
      <div className="stack"><button type="button" className="primary" onClick={() => copyLast(fields.exercises.filter(e => !isBlank(e)))}>뒤에 붙이기</button><button type="button" className="secondary" onClick={() => copyLast([])}>덮어쓰기</button></div>
    </Modal>
  </form>;
}
