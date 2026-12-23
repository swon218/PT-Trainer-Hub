import test from 'node:test';
import assert from 'node:assert/strict';
import {shortcutMessageUri,sendShortcutName} from '../src/lib/domain.ts';
test('직접 실행 링크의 수신자와 본문은 특수문자 및 최대 인원에서도 보존된다',()=>{
 const recipients=Array.from({length:200},(_,i)=>({name:'회원',phone:'010'+String(10000000+i)}));
 const body='ㅎㅇ & ? # "\n😀';const url=new URL(shortcutMessageUri(recipients,body));
 assert.equal(url.protocol,'shortcuts:');assert.equal(url.searchParams.get('name'),sendShortcutName);
 assert.equal(url.searchParams.get('input'),'text');
 assert.deepEqual(JSON.parse(url.searchParams.get('text')!),{body,phones:recipients.map(r=>r.phone)});
});
