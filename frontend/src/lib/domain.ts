import type { Progress } from './pt.ts';
export type Trainer={id:string;email:string;name:string};
export type Member={
 id:string;name:string;phone:string;blocked:boolean;group_ids:string[];pt:Progress|null;
 gender:string|null;birth_year:number|null;height_cm:number|null;goal:string|null;target_weight:number|null;target_body_fat:number|null;
 injury_notes:string|null;experience:string|null;start_date:string|null;photo_consent_at:string|null;ai_consent_at:string|null;
};
export type Group={id:string;name:string;color:string};
export type Recipient={name:string;phone:string};
export type Batch={id:string;position:number;recipients:Recipient[];status:'ready'|'unknown'|'sent'|'not_sent';opened_at:string|null;confirmed_at:string|null};
export type Message={id:string;body:string;group_names:string[];created_at:string;batches:Batch[]};
export type State={trainer:Trainer;members:Member[];groups:Group[];messages:Message[];draft:{body:string;group_ids:string[]}|null};
export function normalizePhone(value:string){const clean=value.replace(/[\s().-]/g,'').replace(/^\+82/,'0').replace(/^0082/,'0');return /^01[016789]\d{7,8}$/.test(clean)?clean:null;}
export function displayPhone(value:string){return value.replace(/^(\d{3})(\d{3,4})(\d{4})$/,'$1-$2-$3');}
// 숫자만 적었을 때만 번호를 찾는다. '회원1'의 1로 번호까지 찾으면 거의 모두가 걸린다.
export const matches = (person: { name: string; phone: string }, query: string) => person.name.includes(query.trim()) || (/^[\d\s-]*\d[\d\s-]*$/.test(query) && person.phone.includes(query.replace(/\D/g, '')));
const byName = (a: Member, b: Member) => a.name.localeCompare(b.name, 'ko');
const registered = (m: Member) => m.pt?.registered_on ?? '';
/** 회원관리 탭의 정렬. 값이 같으면 이름순 */
export const clientSorts = {
  name: { label: '이름순 (ㄱㄴㄷ)', compare: byName },
  recent: { label: '최근 등록순', compare: (a: Member, b: Member) => registered(b).localeCompare(registered(a)) || byName(a, b) },
  oldest: { label: '먼저 등록한 순', compare: (a: Member, b: Member) => registered(a).localeCompare(registered(b)) || byName(a, b) },
  left: { label: '잔여 회차 적은 순', compare: (a: Member, b: Member) => (a.pt?.remaining_all ?? 0) - (b.pt?.remaining_all ?? 0) || byName(a, b) },
};
export type Platform='ios'|'android';
export function smsUri(recipients:Recipient[],body:string,platform:Platform){
 const phones=[...new Set(recipients.map(r=>normalizePhone(r.phone)).filter((p):p is string=>!!p))];
 if(!phones.length||!body.trim())throw new Error('받는 사람과 문자 내용을 확인해 주세요.');
 // iOS multi-recipient/body behavior requires physical-device verification.
 return platform==='ios'?`sms:/open?addresses=${phones.join(',')}&body=${encodeURIComponent(body)}`:`sms:${phones.join(',')}?body=${encodeURIComponent(body)}`;
}
export function chunk<T>(values:T[],size:number):T[][]{if(!Number.isInteger(size)||size<1||size>200)throw new Error('잘못된 묶음 크기');return Array.from({length:Math.ceil(values.length/size)},(_,i)=>values.slice(i*size,(i+1)*size));}
export const batchLabels:Record<Batch['status'],string>={ready:'전달 준비',unknown:'발송 여부 미확인',sent:'발송함 · 직접 확인',not_sent:'안 보냄 · 직접 확인'};
export type ImportRow={name:string;phone:string;error?:string};
// Payload copied explicitly from the user's contact-selection shortcut.
export function parseShortcutContacts(content:string):ImportRow[]{
 if(content.length>350000)throw new Error('한 번에 300명 이하로 가져와 주세요.');
 let value:unknown;try{value=JSON.parse(content)}catch{throw new Error('단축어 결과가 올바른 JSON 형식이 아닙니다. 설정 안내를 확인해 주세요.')}
 const records=Array.isArray(value)?value:typeof value==='object'&&value!==null&&'contacts' in value?(value as {contacts:unknown}).contacts:null;
 if(!Array.isArray(records)||records.length>300)throw new Error('연락처 목록 형식을 확인해 주세요. 최대 300명까지 가능합니다.');
 const rows:ImportRow[]=[];
 for(const record of records){
  if(!record||typeof record!=='object'||typeof record.name!=='string')throw new Error('연락처의 name 항목을 확인해 주세요.');
  const raw=record.phones??record.phone;
  const phones=Array.isArray(raw)?raw:typeof raw==='string'?raw.split(/[\r\n;,]+/):[];
  if(phones.some((p:unknown)=>typeof p!=='string'))throw new Error('전화번호는 텍스트로 전달해 주세요.');
  const numbers=phones.filter((p:string)=>p.trim());
  for(const phone of numbers.length?numbers:['']){rows.push(validateImport(record.name,phone));if(rows.length>300)throw new Error('전화번호 기준으로 최대 300개까지 가져올 수 있습니다.');}
 }
 return rows;
}
export function parseContacts(content:string):ImportRow[]{
 const text=content.replace(/^\uFEFF/,'');
 if(/BEGIN:VCARD/i.test(text)){
  return parseVcards(text);
 }
 // RFC4180-style quoting, including quoted newlines. Tabs support spreadsheet paste.
 const delimiter=text.split(/\r?\n/)[0]?.includes('\t')?'\t':',';
 const rows:string[][]=[];let row:string[]=[],cell='',quoted=false;
 for(let i=0;i<text.length;i++){const c=text[i];if(c==='"'){if(quoted&&text[i+1]==='"'){cell+='"';i++;}else quoted=!quoted;}else if(!quoted&&c===delimiter){row.push(cell);cell='';}else if(!quoted&&(c==='\n'||c==='\r')){if(c==='\r'&&text[i+1]==='\n')i++;row.push(cell);if(row.some(x=>x.trim()))rows.push(row);row=[];cell='';}else cell+=c;}
 row.push(cell);if(row.some(x=>x.trim()))rows.push(row);
 if(quoted)throw new Error('CSV의 따옴표가 닫히지 않았습니다. 파일을 확인해 주세요.');
 if(!rows.length)return [];
 const headers=rows[0].map(s=>s.trim().toLowerCase());const ni=headers.findIndex(x=>['이름','회원명','name','full name'].includes(x));const pi=headers.findIndex(x=>['전화번호','휴대폰','연락처','phone','mobile','phone 1 - value'].includes(x));
 const hasHeader=ni>=0&&pi>=0;return (hasHeader?rows.slice(1):rows).map(r=>validateImport(r[hasHeader?ni:0]??'',r[hasHeader?pi:1]??''));
}

// Android file providers do not consistently report a VCF MIME type. Validate
// the contents after selection instead of filtering the native file picker.
export async function readContactFile(file:Pick<File,'size'|'arrayBuffer'>):Promise<ImportRow[]>{
 if(file.size>50*1024*1024)throw new Error('파일 크기는 50MB 이하로 선택해 주세요. 내보낼 때 사진을 빼면 크기가 줄어듭니다.');
 const bytes=new Uint8Array(await file.arrayBuffer());
 let text:string;
 if(bytes[0]===0xff&&bytes[1]===0xfe)text=new TextDecoder('utf-16le').decode(bytes);
 else if(bytes[0]===0xfe&&bytes[1]===0xff)text=new TextDecoder('utf-16be').decode(bytes);
 else {try{text=new TextDecoder('utf-8',{fatal:true}).decode(bytes)}catch{text=new TextDecoder('euc-kr').decode(bytes)}}
 if(text.includes('\0')||(!/BEGIN:VCARD/i.test(text)&&!/[\t,]/.test(text)))throw new Error('연락처 파일을 읽을 수 없습니다. 연락처 앱에서 내보낸 VCF 또는 이름·전화번호가 담긴 CSV 파일을 선택해 주세요.');
 const rows=parseContacts(text);
 if(!rows.length)throw new Error('파일에서 전화번호가 있는 연락처를 찾지 못했습니다. 연락처 앱에서 전화번호를 포함해 다시 내보내 주세요.');
 if(rows.length>5000)throw new Error('한 번에 전화번호 5,000개까지 가져올 수 있습니다. 연락처 앱에서 나누어 내보내 주세요.');
 return rows;
}

function parseVcards(text:string):ImportRow[]{
 const physical=text.replace(/\r\n?/g,'\n').split('\n');
 const lines:string[]=[];
 for(const line of physical){
  const previous=lines.at(-1);
  // vCard 2.1 quoted-printable soft breaks must be joined before unfolding.
  if(previous&&/^[^:]*;ENCODING="?QUOTED-PRINTABLE"?(?:;|:)/i.test(previous)&&previous.endsWith('='))lines[lines.length-1]=previous.slice(0,-1)+line.replace(/^[ \t]/,'');
  // 쓰지 않는 항목(특히 사진)은 이어 붙이지 않는다. 붙이면 사진이 든 파일에서 휴대폰이 멈춘 것처럼 느려진다.
  else if(previous&&/^[ \t]/.test(line)){if(/^(?:[^.:;]+\.)?(?:FN|N|TEL)[;:]/i.test(previous))lines[lines.length-1]+=line.slice(1);}
  else lines.push(line);
 }
 const unescape=(s:string)=>s.replace(/\\([nN,;\\])/g,(_,c:string)=>/[nN]/.test(c)?' ':c);
 const rows:ImportRow[]=[];let active=false,fn='',n='',phones:string[]=[];
 for(const line of lines){
  if(/^BEGIN:VCARD$/i.test(line.trim())){active=true;fn='';n='';phones=[];continue}
  if(/^END:VCARD$/i.test(line.trim())){if(active)rows.push(...phones.map(phone=>validateImport(fn||n,phone)));active=false;continue}
  if(!active)continue;
  const colon=line.indexOf(':');if(colon<0)continue;
  const header=line.slice(0,colon),key=header.split(';')[0].split('.').at(-1)?.toUpperCase();
  if(!['FN','N','TEL'].includes(key??''))continue;
  let value=line.slice(colon+1);
  if(/;ENCODING="?QUOTED-PRINTABLE"?(?:;|$)/i.test(header)){
   const bytes:number[]=[];const encoder=new TextEncoder();
   for(let i=0;i<value.length;){if(value[i]==='='&&/^[\da-f]{2}$/i.test(value.slice(i+1,i+3))){bytes.push(parseInt(value.slice(i+1,i+3),16));i+=3}else {const char=String.fromCodePoint(value.codePointAt(i)!);bytes.push(...encoder.encode(char));i+=char.length}}
   const charset=header.match(/;CHARSET="?([^;"\s]+)/i)?.[1]??'utf-8';
   try{value=new TextDecoder(charset,{fatal:true}).decode(new Uint8Array(bytes))}catch{throw new Error('연락처의 문자 인코딩을 읽을 수 없습니다. 연락처 앱에서 VCF 파일을 다시 내보내 주세요.')}
  }
  if(key==='FN')fn=unescape(value).trim();
  else if(key==='N')n=value.split(/(?<!\\);/).filter(Boolean).map(unescape).join(' ').trim();
  else phones.push(unescape(value).replace(/^tel:/i,''));
 }
 if(active)throw new Error('연락처 파일이 끝까지 저장되지 않았습니다. VCF 파일을 다시 내보내 주세요.');
 return rows;
}
export function validateImport(name:string,phone:string):ImportRow{const normalized=normalizePhone(phone.trim());return {name:name.trim(),phone:normalized??phone.trim(),error:!name.trim()?'이름 없음':name.trim().length>60?'이름은 60자 이하':!normalized?'휴대폰 번호 확인 필요':undefined};}

export function reviewContacts(values:ImportRow[],existing:{name:string;phone:string}[]){
 const saved=new Map(existing.map(m=>[m.phone,m.name]));const seen=new Set<string>();
 return values.map(raw=>{const r=validateImport(raw.name,raw.phone);if(r.error)return r;
 const previous=saved.get(r.phone);if(previous!==undefined)return {...r,error:`이미 저장됨: ${previous}`};
 if(seen.has(r.phone))return {...r,error:'이번 선택에서 중복된 번호'};seen.add(r.phone);return r;});
}

export const sendShortcutName='ieojim';
export const sendShortcutUri=`shortcuts://run-shortcut?name=${encodeURIComponent(sendShortcutName)}&input=clipboard`;
export function shortcutMessagePayload(recipients:Recipient[],body:string){
 if(!recipients.length||recipients.length>200||!body.trim()||body.length>2000)throw new Error('받는 사람과 문자 내용을 확인해 주세요.');
 const normalized=recipients.map(r=>normalizePhone(r.phone));
 if(normalized.some(p=>!p))throw new Error('올바르지 않은 전화번호가 있습니다.');
 return JSON.stringify({body,phones:[...new Set(normalized)]});
}

export const sendShortcutDownload='/shortcuts/'+encodeURIComponent(sendShortcutName)+'.shortcut';
export function shortcutMessageUri(recipients:Recipient[],body:string){
 return `shortcuts://run-shortcut?name=${encodeURIComponent(sendShortcutName)}&input=text&text=${encodeURIComponent(shortcutMessagePayload(recipients,body))}`;
}
