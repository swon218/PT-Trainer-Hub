import test from 'node:test';
import assert from 'node:assert/strict';
import { blankExercise, exerciseText, isBodyPhotoSession, measure, parseExercises, parseNumber, progressText, reportDate } from '../src/lib/pt.ts';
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
