import test from 'node:test';
import assert from 'node:assert/strict';
import { addDays, careReasons, endTime, lanes, monday, overlaps, blankExercise, exerciseText, isBodyPhotoSession, measure, parseExercises, parseNumber, progressText, reportDate } from '../src/lib/pt.ts';
test('회차 문구와 체형 사진 회차', () => {
  assert.equal(progressText(7, 30), 'PT 7회차 / 30회 (잔여 23회)');
  assert.deepEqual([1, 2, 10, 20, 25, 26].filter(n => isBodyPhotoSession(n, 25)), [1, 10, 20, 25]);
});
test('숫자 입력: 빈칸은 null, 오타는 거부', () => {
  assert.equal(parseNumber(' ', '체중'), null);
  assert.equal(parseNumber('75.5', '체중'), 75.5);
  assert.equal(parseNumber('0', 'kg'), 0);
  for (const bad of ['75kg', '-1', '1,200', '7.5.1', 'NaN']) assert.throws(() => parseNumber(bad, '체중'), /체중/);
});
test('운동 목록: 빈 줄은 빼고, 일부만 적은 줄은 알린다', () => {
  assert.deepEqual(parseExercises([blankExercise, { ...blankExercise, name: ' 플랭크 ', body_part: '코어', sets: '3' }]), [{ name: '플랭크', body_part: '코어', weight_kg: null, sets: 3, reps: null, memo: null }]);
  assert.throws(() => parseExercises([{ ...blankExercise, weight_kg: '80' }]), /종목명/);
  assert.throws(() => parseExercises([{ ...blankExercise, name: '스쿼트' }]), /부위/);
  assert.equal(exerciseText({ name: '풀업', body_part: '등', weight_kg: 0, sets: 3, reps: null, memo: null }), '0kg / 3세트');
});
test('재지 않은 신체 수치는 지난 측정으로 표시', () => {
  const s = { weight: null, body_fat: 20, muscle: null, last_measures: { weight: 75, body_fat: 22, muscle: null } };
  assert.deepEqual(measure(s, 'weight'), { value: 75, old: true });
  assert.deepEqual(measure(s, 'body_fat'), { value: 20, old: false });
  assert.equal(measure(s, 'muscle').value, null);
});
test('리포트 날짜', () => assert.equal(reportDate('2024-05-23'), '2024.05.23 (목)'));

test('일정 시간: 끝나는 시각과 겹침', () => {
  const at = (start_time: string, duration_min = 50, day = '2026-03-10') => ({ day, start_time, duration_min });
  assert.equal(endTime(at('09:30:00')), '10:20');
  assert.equal(endTime(at('23:30')), '00:20');
  assert.ok(overlaps(at('10:00:00'), at('10:49')));
  assert.ok(!overlaps(at('10:00:00'), at('10:50')));
  assert.ok(!overlaps(at('10:00'), at('10:00', 50, '2026-03-11')));
  assert.deepEqual(lanes([at('10:00'), at('10:30'), at('10:55'), at('11:30')]), [0, 1, 0, 1]);
  assert.deepEqual(['2026-12-21', '2026-12-23', '2026-12-27'].map(monday), Array(3).fill('2026-12-21'));
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
});
test('챙길 회원: 잔여, 만료, 오래 쉰 회원만 이유와 함께', () => {
  const pt = { total: 30, used: 10, remaining: 20, remaining_all: 20, expires_on: null, last_date: '2026-03-09' };
  const day = '2026-03-10';
  assert.deepEqual(careReasons(pt, day), []);
  assert.deepEqual(careReasons(null, day), []);
  assert.deepEqual(careReasons({ ...pt, remaining_all: 3, expires_on: '2026-03-24', last_date: '2026-02-24' }, day), ['잔여 3회', '14일 뒤 만료', '14일째 수업 없음']);
  assert.deepEqual(careReasons({ ...pt, expires_on: '2026-03-09' }, day), ['기간 만료']);
  assert.deepEqual(careReasons({ ...pt, remaining_all: 0 }, day), ['재등록 필요']);
  assert.deepEqual(careReasons({ ...pt, remaining_all: 0, last_date: '2026-01-01' }, day), []);
});
