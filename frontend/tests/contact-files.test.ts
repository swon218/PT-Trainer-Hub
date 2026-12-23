import test from 'node:test';
import assert from 'node:assert/strict';
import {matches, parseContacts,readContactFile,reviewContacts } from '../src/lib/domain.ts';

const qp=(text:string)=>[...new TextEncoder().encode(text)].map(b=>'='+b.toString(16).padStart(2,'0').toUpperCase()).join('');
const android=`BEGIN:VCARD\r\nVERSION:2.1\r\nN;CHARSET=UTF-8;ENCODING=QUOTED-PRINTABLE:${qp('가상')};${qp('회원')};;;\r\nFN;CHARSET=UTF-8;ENCODING=QUOTED-PRINTABLE:${qp('가상')}=\r\n${qp('회원')}\r\nTEL;CELL:+82 10-0000-0001\r\nTEL;HOME:02-000-0000\r\nPHOTO;ENCODING=BASE64;JPEG:AAAA\r\n BBBB\r\nEND:VCARD\r\n`;
test('Android vCard 2.1: QP Korean soft breaks, multiple numbers, photo ignored',async()=>{
 const rows=await readContactFile(new File([android],'연락처.vcf',{type:'application/octet-stream'}));
 assert.equal(rows[0].name,'가상회원');assert.equal(rows[0].phone,'01000000001');assert.equal(rows[0].error,undefined);
 assert.equal(rows.length,2);assert.equal(rows[1].error,'휴대폰 번호 확인 필요');
 const duplicate=reviewContacts(rows,[{name:'기존 회원',phone:'01000000001'}]);assert.equal(duplicate[0].error,'이미 저장됨: 기존 회원');
});
test('iPhone vCard 3.0 grouped TEL, folded line; 4.0 tel URI; CR-only export',()=>{
 const ios='BEGIN:VCARD\r\nVERSION:3.0\r\nFN:가상\\,회원\r\nitem1.TEL;type=CELL:+82 10-0000-\r\n 0002\r\nEND:VCARD';
 assert.equal(parseContacts(ios)[0].name,'가상,회원');assert.equal(parseContacts(ios)[0].phone,'01000000002');
 assert.equal(parseContacts('BEGIN:VCARD\rVERSION:4.0\rN:가상;회원;;;\rTEL;VALUE=uri:tel:+821000000003\rEND:VCARD')[0].phone,'01000000003');
});
test('VCF UTF-16 and legacy EUC-KR, quoted-printable EUC-KR',async()=>{
 const vcard='BEGIN:VCARD\nFN:가상회원\nTEL:01000000001\nEND:VCARD';
 const utf16=Buffer.concat([Buffer.from([0xff,0xfe]),Buffer.from(vcard,'utf16le')]);
 assert.equal((await readContactFile(new File([utf16],'contacts.vcf')))[0].name,'가상회원');
 const legacy=Buffer.concat([Buffer.from('BEGIN:VCARD\nFN:'),Buffer.from([0xb0,0xa1]),Buffer.from('\nTEL:01000000001\nEND:VCARD')]);
 assert.equal((await readContactFile(new File([legacy],'contacts.vcf')))[0].name,'가');
 assert.equal(parseContacts('BEGIN:VCARD\nFN;CHARSET=EUC-KR;ENCODING=QUOTED-PRINTABLE:=B0=A1\nTEL:01000000001\nEND:VCARD')[0].name,'가');
});
test('photo-heavy VCF over previous 2MB limit and generic/empty MIME types',async()=>{
 const vcard='BEGIN:VCARD\nFN:가상회원\nTEL:01000000001\nPHOTO;ENCODING=b:'+ 'A'.repeat(2*1024*1024)+'\nEND:VCARD';
 assert.equal((await readContactFile(new File([vcard],'contacts.vcf'))).length,1);
 assert.equal((await readContactFile(new File(['이름,전화번호\n가상회원,01000000001'],'contacts.csv',{type:'text/csv'})))[0].name,'가상회원');
});
test('reject wrong, empty, incomplete, oversized and over-5000 files with an explanation',async()=>{
 for(const content of ['','%PDF-1.7 fake','BEGIN:VCARD\nFN:가상\nEND:VCARD','BEGIN:VCARD\nFN:가상\nTEL:01000000001'])await assert.rejects(readContactFile(new File([content],'contacts.vcf')));
 await assert.rejects(readContactFile({size:50*1024*1024+1,arrayBuffer:async()=>{throw new Error('must not read')}}),/50MB/);
 await assert.rejects(readContactFile(new File([android.repeat(2501)],'contacts.vcf')),/5,000/);
 assert.equal((await readContactFile(new File([android.repeat(400)],'contacts.vcf'))).length,800);
});
test('여러 줄로 접힌 사진은 건너뛰고, 접힌 이름과 번호는 이어 붙인다',()=>{
 const photo=Array.from({length:1800},()=>' '+'A'.repeat(74)).join('\r\n');
 const card='BEGIN:VCARD\r\nVERSION:3.0\r\nPHOTO;ENCODING=b;TYPE=JPEG:AAAA\r\n'+photo+'\r\nFN:가상\r\n 회원\r\nitem1.TEL;type=CELL;\r\n type=pref:010-0000-\r\n 0001\r\nEND:VCARD\r\n';
 const started=performance.now();const rows=parseContacts(card.repeat(100));
 assert.equal(rows.length,100);assert.deepEqual(rows[0],{name:'가상회원',phone:'01000000001',error:undefined});
 // 고치기 전에는 6초 넘게 걸렸다.
 assert.ok(performance.now()-started<2000);
});
test('이름에 섞인 숫자로는 전화번호를 찾지 않는다',()=>{
 const person={name:'회원1',phone:'01088000002'};
 assert.ok(matches(person,'회원1'));assert.ok(matches(person,'8800-0002'));assert.ok(matches(person,''));
 assert.ok(!matches({...person,name:'김가상'},'회원1'));
});
