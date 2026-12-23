import { useState } from 'react';
import { toast } from 'sonner';
import { parseShortcutContacts, type ImportRow } from './lib/domain.ts';
const shortcutName='이어짐 연락처 선택';
export default function ShortcutContacts({onReview}:{onReview:(rows:ImportRow[])=>void}){
 const [configured,setConfigured]=useState(false),[text,setText]=useState(''),[reading,setReading]=useState(false);
 function review(value:string){try{const rows=parseShortcutContacts(value);if(!rows.length){toast.info('선택한 연락처가 없습니다.');return}onReview(rows)}catch(e){toast.error((e as Error).message)}}
 async function paste(){setReading(true);try{const value=await navigator.clipboard.readText();setText(value);review(value)}catch{toast.info('아래 입력칸을 길게 눌러 직접 붙여넣어 주세요.')}finally{setReading(false)}}
 return <section className="stack shortcut-contacts"><h3>아이폰 단축어로 연락처 선택</h3><p className="muted small">앱스토어에 새 앱을 등록하거나 CSV 파일을 만들지 않는 방법입니다. Apple ‘단축어’ 앱에서 최초 1회 설정이 필요하며, 설정 전에는 실행 버튼으로 연락처가 열리지 않습니다.</p>
 <details><summary>처음 한 번: 단축어 설정 안내</summary><div className="stack" style={{marginTop:16}}><p>단축어 앱에서 +를 눌러 아래 동작을 순서대로 추가하세요. iOS 언어·버전에 따라 동작 이름이 조금 다를 수 있습니다.</p><ol className="shortcut-steps">
 <li>단축어 이름을 <strong>{shortcutName}</strong>으로 지정합니다.</li>
 <li><strong>연락처 선택(Select Contacts)</strong>을 추가하고 <strong>여러 개 선택</strong>을 켭니다.</li>
 <li><strong>각 항목 반복(Repeat with Each)</strong>을 추가하고 입력을 앞에서 선택한 연락처로 지정합니다.</li>
 <li>반복 안에 <strong>사전(Dictionary)</strong>을 추가합니다. 텍스트 항목 두 개를 만듭니다: <code>name</code> 값에는 ‘반복 항목’ 변수를 넣고 그 변수의 속성을 ‘이름’으로, <code>phones</code> 값에는 같은 ‘반복 항목’의 ‘전화번호’ 속성을 선택합니다. ‘반복 항목’이라는 글자를 직접 입력하지 마세요.</li>
 <li>‘반복 종료’ 아래에 <strong>텍스트 결합(Combine Text)</strong>을 추가합니다. 입력은 <strong>반복 결과</strong>, 구분자는 사용자 설정 <code>,</code> 한 글자로 지정합니다.</li>
 <li><strong>텍스트(Text)</strong> 동작을 추가해 <code>[</code>와 <code>]</code> 사이에 앞 동작의 <strong>결합된 텍스트 변수</strong>를 넣습니다. 예시 결과는 아래와 같습니다.</li>
 <li><strong>클립보드에 복사(Copy to Clipboard)</strong>를 추가하고 입력을 앞의 텍스트로 지정합니다. 제공되는 경우 ‘로컬에서만’ 옵션을 켭니다. 이름·전화번호 이외의 연락처 정보나 웹 요청 동작은 추가하지 않습니다.</li>
 </ol><pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{'[ { "name": "테스트 회원", "phones": "010-1234-5678" } ]'}</pre><p className="muted small">설정 후 테스트 연락처 한 명으로 확인하세요. 실제 아이폰에서 이 안내대로 구성한 단축어의 실행 검증은 아직 필요합니다.</p><button className="secondary" onClick={()=>{setConfigured(true);toast.success('아래 실행 버튼으로 설정한 단축어를 열 수 있습니다.')}}>단축어 설정을 완료했어요</button></div></details>
 {configured?<a className="primary" href={'shortcuts://run-shortcut?name='+encodeURIComponent(shortcutName)} target="_top">단축어에서 여러 연락처 선택</a>:<p className="notice">위 설정 안내를 펼쳐 단축어를 만든 뒤 ‘설정을 완료했어요’를 눌러 주세요. 자동 설치 링크는 아직 제공하지 않습니다.</p>}
 <p className="small">선택이 끝나면 이 브라우저 화면으로 돌아와 아래 버튼을 누르세요. 읽어온 연락처는 등록 전까지 서버에 저장하지 않습니다.</p>
 <button className="secondary" disabled={reading} onClick={paste}>{reading?'가져오는 중…':'선택한 연락처 붙여넣고 확인'}</button>
 <details><summary>붙여넣기가 안 되나요?</summary><label>단축어 결과<textarea rows={4} value={text} onChange={e=>setText(e.target.value)} placeholder="이곳을 길게 눌러 붙여넣기"/></label><button className="secondary" disabled={!text.trim()} onClick={()=>review(text)}>연락처 목록 확인</button></details>
 </section>;
}
