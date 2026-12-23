import test from 'node:test';
import assert from 'node:assert/strict';
import {reviewContacts} from '../src/lib/domain.ts';
test('기존 번호는 다른 표기와 다른 이름이어도 중복으로 표시',()=>{const rows=reviewContacts([{name:'가져온 이름',phone:'+82 10-1234-5678'}],[{name:'기존 회원',phone:'01012345678'}]);assert.equal(rows[0].error,'이미 저장됨: 기존 회원');});
test('동명이인은 번호로 구분하며 선택 내부 중복과 잘못된 번호는 제외',()=>{const rows=reviewContacts([{name:'김회원',phone:'01012345678'},{name:'김회원',phone:'01099998888'},{name:'별칭',phone:'010-1234-5678'},{name:'오류',phone:'123'}],[]);assert.equal(rows.filter(r=>!r.error).length,2);assert.equal(rows[2].error,'이번 선택에서 중복된 번호');assert.ok(rows[3].error);});
