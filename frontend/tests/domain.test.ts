import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizePhone,parseContacts,smsUri,chunk,clientSorts,type Member } from '../src/lib/domain.ts';

test('회원관리 정렬: ㄱㄴㄷ, 등록일, 잔여 회차', () => {
  const m = (name: string, registered_on: string, remaining_all: number) => ({ name, pt: { registered_on, remaining_all } }) as Member;
  const all = [m('하나', '2026-03-01', 5), m('나래', '2026-01-01', 9), m('가영', '2026-03-01', 1)];
  const by = (key: keyof typeof clientSorts) => [...all].sort(clientSorts[key].compare).map(x => x.name).join();
  assert.deepEqual([by('name'), by('recent'), by('oldest'), by('left')], ['가영,나래,하나', '가영,하나,나래', '나래,가영,하나', '가영,하나,나래']);
});
test('국내 번호 정규화와 잘못된 입력 차단',()=>{assert.equal(normalizePhone('+82 10-0000-0001'),'01000000001');assert.equal(normalizePhone('010-0000-0001'),'01000000001');assert.equal(normalizePhone('01000000001&body=bad'),null);assert.equal(normalizePhone('123'),null)});
test('CSV 한글, 인용 부호, 쉼표, 탭, 줄바꿈 지원',()=>{assert.deepEqual(parseContacts('\uFEFF이름,전화번호\r\n"가상,회원",010-0000-0001'),[{name:'가상,회원',phone:'01000000001',error:undefined}]);assert.equal(parseContacts('이름\t연락처\n테스트\t+82 10 0000 0002')[0].phone,'01000000002');assert.equal(parseContacts('"첫줄\n둘째줄",01000000001')[0].name,'첫줄\n둘째줄');assert.throws(()=>parseContacts('"닫히지 않은 이름,01000000001'));assert.ok(parseContacts('이름,잘못된 번호')[0].error)});
test('VCF 접힌 줄, 복수 번호, 이스케이프 문자',()=>{const r=parseContacts('BEGIN:VCARD\r\nVERSION:3.0\r\nFN:가상\\,회원\r\nTEL;TYPE=CELL:+82 10-0000-\r\n 0001\r\nTEL:01000000002\r\nEND:VCARD');assert.equal(r.length,2);assert.equal(r[0].phone,'01000000001');assert.equal(r[0].name,'가상,회원')});
test('SMS 링크 본문 인코딩과 중복 제외',()=>{const r=[{name:'가상',phone:'01000000001'},{name:'중복',phone:'+821000000001'}];const body='안녕 & # ?\n줄바꿈 😊';for(const platform of ['ios','android'] as const){const uri=smsUri(r,body,platform);assert.equal(decodeURIComponent(uri.split('body=')[1]),body);assert.equal((uri.match(/01000000001/g)??[]).length,1)}assert.throws(()=>smsUri([],body,'ios'))});
test('200명 분할시 누락, 중복 없음',()=>{const input=Array.from({length:200},(_,i)=>i);assert.deepEqual(chunk(input,20).flat(),input);assert.equal(chunk(input,20).length,10);assert.equal(chunk(input,30).at(-1)?.length,20);assert.throws(()=>chunk(input,0))});
