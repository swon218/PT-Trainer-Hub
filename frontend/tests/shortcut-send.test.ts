import test from 'node:test';
import assert from 'node:assert/strict';
import {shortcutMessagePayload,sendShortcutUri} from '../src/lib/domain.ts';
test('개별 발송 payload는 본문을 보존하고 번호를 정규화·중복 제외한다',()=>{
 const body='ㅎㅇ\n"회원님" & 다음 수업 😀';
 const result=JSON.parse(shortcutMessagePayload([{name:'A',phone:'010-1234-5678'},{name:'B',phone:'+821012345678'},{name:'C',phone:'01087654321'}],body));
 assert.deepEqual(result,{body,phones:['01012345678','01087654321']});
 assert.equal(new URL(sendShortcutUri).searchParams.get('input'),'clipboard');
 assert.ok(!sendShortcutUri.includes('01012345678'));
});
test('잘못된 대상, 빈 본문, 과다 인원을 조용히 누락시키지 않고 거부한다',()=>{
 assert.throws(()=>shortcutMessagePayload([], 'ㅎㅇ'));
 assert.throws(()=>shortcutMessagePayload([{name:'A',phone:'invalid'}],'ㅎㅇ'));
 assert.throws(()=>shortcutMessagePayload([{name:'A',phone:'01012345678'}],' '));
 assert.throws(()=>shortcutMessagePayload(Array.from({length:201},()=>({name:'A',phone:'01012345678'})),'ㅎㅇ'));
});
