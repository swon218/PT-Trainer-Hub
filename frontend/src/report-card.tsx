import type { CSSProperties, Ref } from 'react';
import { exerciseText, measure, progressText, reportDate, type Session } from './lib/pt.ts';

const box: CSSProperties = { backgroundColor: '#ffffff', borderRadius: '10px', padding: '12px', marginBottom: '10px', fontSize: '12px', color: '#444' };
const title: CSSProperties = { fontWeight: 'bold', marginBottom: '4px', color: '#111' };
const lines: CSSProperties = { color: '#555', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' };

/** 이미지로 바뀌어 회원에게 가는 카드. 트레이너가 쓰던 디자인을 유지한다. 화면 크기와 상관없이 폭은 400px. */
export default function ReportCard({ ref, session: s, memberName, trainerName, targetWeight, photoUrls }: { ref: Ref<HTMLDivElement>; session: Session; memberName: string; trainerName: string; targetWeight: number | null; photoUrls: Record<string, string> }) {
  const body = ([['weight', '체중', 'kg'], ['body_fat', '체지방', '%'], ['muscle', '골격근', 'kg']] as const).map(([key, label, unit]) => ({ ...measure(s, key), key, label, unit })).filter(m => m.value !== null);
  const summary = [s.calories !== null && `🔥 ${s.calories} kcal`, s.duration_min !== null && `🕒 ${s.duration_min}분`, s.avg_heart_rate !== null && `❤️ ${s.avg_heart_rate} bpm`, s.intensity && `📊 ${s.intensity}`].filter(Boolean);
  const photos = s.photos.filter(p => p.in_report);
  return <div ref={ref} style={{ width: '400px', boxSizing: 'border-box', backgroundColor: '#f2efea', borderRadius: '14px', padding: '20px', color: '#111111', lineHeight: 1.5, fontFamily: "-apple-system, BlinkMacSystemFont, 'Malgun Gothic', sans-serif" }}>
    <div style={{ marginBottom: '12px' }}>
      <div style={{ fontSize: '16px', fontWeight: 800 }}>🏋️‍♂️ {memberName} 회원님 PT 리포트</div>
      <div style={{ fontSize: '11px', color: '#666' }}>{reportDate(s.session_date)} | {trainerName} 트레이너</div>
      <div style={{ fontSize: '13px', fontWeight: 800, color: '#b45309', marginTop: '4px' }}>{progressText(s.session_no, s.package.total_sessions)}</div>
    </div>
    {body.length > 0 && <div style={box}><div style={title}>📊 현재 신체 기록표</div>{body.map(m => <div key={m.key}>{m.label} <strong>{m.value}{m.unit}</strong>{m.key === 'weight' && targetWeight !== null && ` (목표 ${targetWeight}kg)`}{m.old && <span style={{ color: '#999' }}> · 지난 측정</span>}</div>)}</div>}
    {summary.length > 0 && <div style={box}><div style={title}>🔥 오늘의 운동 요약</div><div>{summary.join(' | ')}</div></div>}
    {s.exercises.length > 0 && <div style={box}><div style={title}>🏋️‍♂️ 오늘 수행한 운동</div>{s.exercises.map((e, i) => <div key={i} style={{ color: '#333', padding: '4px 0', borderBottom: '1px solid #eee' }}>• <strong>{e.name}</strong>{exerciseText(e) && ` : ${exerciseText(e)}`}{e.memo && <span style={{ color: '#777' }}> — {e.memo}</span>}</div>)}</div>}
    {photos.length > 0 && <div style={box}><div style={{ ...title, marginBottom: '8px' }}>📸 첨부 운동 사진 및 개별 피드백</div>{photos.map((p, i) => <div key={p.id} style={{ display: 'flex', gap: '10px', marginBottom: '8px', alignItems: 'flex-start', backgroundColor: '#f9f9f9', padding: '8px', borderRadius: '8px' }}>
      {/* html2canvas는 object-fit을 지원하지 않아 <img>를 쓰면 사진이 찌그러진다. */}
      <div style={{ width: '80px', height: '80px', borderRadius: '6px', flexShrink: 0, backgroundImage: `url("${photoUrls[p.id]}")`, backgroundSize: 'cover', backgroundPosition: 'center' }} />
      <div style={{ flex: 1, minWidth: 0 }}><strong style={{ color: '#2563eb', display: 'block', marginBottom: '4px' }}>사진 {i + 1}{p.exercise_name ? ` · ${p.exercise_name}` : ''} 피드백:</strong><div style={lines}>{p.feedback || '등록된 피드백이 없습니다.'}</div></div>
    </div>)}</div>}
    {([['✍️ 트레이너 메모', s.trainer_memo], ['🥗 식단 피드백', s.diet_memo], ['📌 다음 수업까지 과제', s.homework]] as const).map(([heading, value]) => value && <div key={heading} style={box}><div style={title}>{heading}</div><div style={lines}>{value}</div></div>)}
  </div>;
}
