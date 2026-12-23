import test from 'node:test';
import assert from 'node:assert/strict';
import {parseShortcutContacts,reviewContacts} from '../src/lib/domain.ts';
test('단축어의 복수 연락처와 여러 번호를 정규화',()=>{const rows=parseShortcutContacts(JSON.stringify([{name:'김 "회원"',phones:'010-1234-5678\n+82 10 5555 6666'},{name:'이회원',phones:['01077778888']} ]));assert.equal(rows.length,3);assert.equal(rows[1].phone,'01055556666');assert.equal(rows[0].name,'김 "회원"');});
test('기존 번호와 단축어 내부 중복 제외',()=>{const rows=reviewContacts(parseShortcutContacts('[{"name":"새 이름","phones":"01012345678"},{"name":"김회원","phones":"01055556666"},{"name":"김회원","phones":"010-5555-6666"}]'),[{name:'기존 이름',phone:'01012345678'}]);assert.equal(rows.filter(r=>!r.error).length,1);assert.equal(rows[0].error,'이미 저장됨: 기존 이름');});
test('잘못된 JSON 및 과다 데이터 차단',()=>{assert.throws(()=>parseShortcutContacts('01012345678'));assert.throws(()=>parseShortcutContacts('[{"name":42,"phones":"01012345678"}]'));assert.throws(()=>parseShortcutContacts(JSON.stringify(Array.from({length:301},()=>({name:'회원',phones:'01012345678'})))));});
test('번호 없는 항목을 검토 오류로 표시하고 빈 목록 유지',()=>{assert.ok(parseShortcutContacts('[{"name":"번호없음","phones":""}]')[0].error);assert.deepEqual(parseShortcutContacts('[]'),[]);});
