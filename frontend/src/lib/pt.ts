export type Progress = { total: number; used: number; remaining: number; remaining_all: number; expires_on: string | null; last_date: string | null; registered_on?: string /* 서버를 갱신하기 전에는 없다 */ };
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

export type Appointment = { id: string; member_id: string; day: string; start_time: string; duration_min: number; memo: string | null; session: { id: string; status: 'done' | 'no_show' } | null };
type Slot = Pick<Appointment, 'day' | 'start_time' | 'duration_min'>;
export const startMinute = (a: Slot) => Number(a.start_time.slice(0, 2)) * 60 + Number(a.start_time.slice(3, 5));
export const endTime = (a: Slot) => { const end = startMinute(a) + a.duration_min; return [Math.floor(end / 60) % 24, end % 60].map(n => String(n).padStart(2, '0')).join(':'); };
export const overlaps = (a: Slot, b: Slot) => a.day === b.day && startMinute(a) < startMinute(b) + b.duration_min && startMinute(b) < startMinute(a) + a.duration_min;
/** 겹치는 일정이 서로 가리지 않도록 몇 번째 줄에 그릴지 정한다. rows는 시작 시간순이어야 한다. */
export function lanes(rows: Slot[]): number[] {
  const out: number[] = [];
  rows.forEach((a, i) => { const taken = out.filter((_, j) => overlaps(rows[j], a)); let lane = 0; while (taken.includes(lane)) lane++; out[i] = lane; });
  return out;
}

const daysBetween = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / 864e5;
export const addDays = (day: string, n: number) => new Date(Date.parse(day) + n * 864e5).toISOString().slice(0, 10);
export const monday = (day: string) => addDays(day, -((new Date(day).getUTCDay() + 6) % 7));
export const LOW = 3; // 잔여가 이 횟수 이하면 강조
/** 트레이너가 먼저 연락해야 할 이유. 다 쓴 지 한 달이 넘은 회원은 그만둔 것으로 보고 뺀다. */
export function careReasons(pt: Progress | null, day: string): string[] {
  if (!pt) return [];
  const rest = pt.last_date ? daysBetween(pt.last_date, day) : null;
  if (!pt.remaining_all) return rest !== null && rest <= 30 ? ['재등록 필요'] : [];
  const left = pt.expires_on ? daysBetween(day, pt.expires_on) : null;
  return [
    pt.remaining_all <= LOW && `잔여 ${pt.remaining_all}회`,
    left !== null && left <= 14 && (left < 0 ? '기간 만료' : left ? `${left}일 뒤 만료` : '오늘 만료'),
    rest !== null && rest >= 14 && `${rest}일째 수업 없음`,
  ].filter(r => r !== false);
}

export const today = () => new Date().toLocaleDateString('sv-SE');
export const reportDate = (date: string) => `${date.replaceAll('-', '.')} (${'일월화수목금토'[new Date(date + 'T00:00:00').getDay()]})`;
