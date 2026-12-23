export type Progress = { total: number; used: number; remaining: number; remaining_all: number; last_date: string | null };
export type Package = {
  id: string; member_id: string; total_sessions: number; prior_sessions: number; used: number; remaining: number;
  paid_on: string | null; price: number | null; expires_on: string | null; memo: string | null;
};
export type Measures = { weight: number | null; body_fat: number | null; muscle: number | null };
export type Exercise = { name: string; body_part: string; weight_kg: number | null; sets: number | null; reps: number | null; memo: string | null };
export type PhotoMeta = { kind: string; exercise_name: string | null; angle: string | null; feedback: string | null; in_report: boolean };
export type Photo = PhotoMeta & { id: string; url: string };
export type SessionRow = Measures & { id: string; package_id: string; session_no: number; session_date: string; status: 'done' | 'no_show'; shared_at: string | null; trainer_memo: string | null };
export type Session = SessionRow & {
  member_id: string; condition: number | null; pain: string | null; calories: number | null; duration_min: number | null; avg_heart_rate: number | null;
  intensity: string | null; diet_memo: string | null; homework: string | null;
  exercises: Exercise[]; photos: Photo[]; package: Package; last_measures: Measures; report_url: string | null;
};

export const bodyParts = ['하체', '가슴', '등', '어깨', '팔', '코어', '유산소', '기타'];
export const photoKinds = ['운동 자세', '체형', '인바디 결과지', '식단'];
export const angles = ['정면', '측면', '후면'];

export const progressText = (no: number, total: number) => `PT ${no}회차 / ${total}회 (잔여 ${Math.max(total - no, 0)}회)`;
/** 체형 사진은 1회차, 매 10회차, 마지막 회차에 찍는다. */
export const isBodyPhotoSession = (no: number, total: number) => no === 1 || no % 10 === 0 || no === total;

/** 빈칸은 null. 숫자로 읽을 수 없으면 조용히 비우지 않고 알린다. */
export function parseNumber(value: string, label: string): number | null {
  const text = value.trim();
  if (!text) return null;
  if (!/^\d+(\.\d+)?$/.test(text)) throw new Error(`${label}은(는) 숫자로 입력해 주세요.`);
  return Number(text);
}

export type ExerciseInput = Record<keyof Exercise, string>;
export const blankExercise: ExerciseInput = { name: '', body_part: '', weight_kg: '', sets: '', reps: '', memo: '' };
export const isBlank = (e: ExerciseInput) => !e.name.trim() && !e.weight_kg && !e.sets && !e.reps && !e.memo.trim();
export const toInput = (e: Exercise): ExerciseInput => ({ name: e.name, body_part: e.body_part, weight_kg: String(e.weight_kg ?? ''), sets: String(e.sets ?? ''), reps: String(e.reps ?? ''), memo: e.memo ?? '' });
export function parseExercises(rows: ExerciseInput[]): Exercise[] {
  return rows.filter(e => !isBlank(e)).map((e, i) => {
    const name = e.name.trim();
    if (!name) throw new Error(`${i + 1}번째 운동의 종목명을 입력해 주세요.`);
    if (!e.body_part) throw new Error(`${name}의 부위를 선택해 주세요. 다음부터는 자동으로 선택됩니다.`);
    return { name, body_part: e.body_part, weight_kg: parseNumber(e.weight_kg, `${name} kg`), sets: parseNumber(e.sets, `${name} 세트`), reps: parseNumber(e.reps, `${name} 회`), memo: e.memo.trim() || null };
  });
}
export const exerciseText = (e: Exercise) => [e.weight_kg !== null && `${e.weight_kg}kg`, e.sets !== null && `${e.sets}세트`, e.reps !== null && `${e.reps}회`].filter(Boolean).join(' / ');

/** 오늘 재지 않은 값은 지난 측정값으로 채우고 표시한다. */
export function measure(session: Pick<Session, keyof Measures | 'last_measures'>, key: keyof Measures) {
  const today = session[key];
  return today !== null ? { value: today, old: false } : { value: session.last_measures[key], old: true };
}

export const today = () => new Date().toLocaleDateString('sv-SE');
export const reportDate = (date: string) => `${date.replaceAll('-', '.')} (${'일월화수목금토'[new Date(date + 'T00:00:00').getDay()]})`;
