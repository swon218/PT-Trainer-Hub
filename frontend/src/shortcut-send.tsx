import {useState} from 'react';
import {toast} from 'sonner';
import {displayPhone,sendShortcutName,sendShortcutDownload,sendShortcutUri,shortcutMessagePayload,type Batch} from './lib/domain.ts';
export function ShortcutSendSetup({ready,onReady}:{ready:boolean;onReady:(v:boolean)=>void}){
 return <section className="notice stack"><strong>수정본 · 개별 발송 단축어 추가</strong><p>기존 발송 단축어(ieojim 또는 이어짐 개별 문자 보내기)가 있다면 이번 수정본으로 교체하세요. 아래 파일을 열어 ‘단축어 추가’를 누르고, 교체 여부를 물으면 교체를 선택하세요. 발송 동작은 모두 구성되어 있어 직접 설정할 필요가 없습니다.</p><a className="secondary" href={sendShortcutDownload}>수정된 발송 단축어 받기</a><p className="small">다운로드만 된다면 파일 앱에서 내려받은 .shortcut 파일을 열어 추가하세요. 네이버에서 열리지 않으면 Safari에서 이 웹을 열어 진행하세요.</p><p className="small">이름은 <strong>{sendShortcutName}</strong>으로 유지하세요. 추가 후 웹으로 돌아와 아래 항목을 체크하면 다음부터 바로 실행할 수 있습니다.</p><label className="check-label"><input type="checkbox" checked={ready} onChange={e=>onReady(e.target.checked)}/><span>이 아이폰에 본문 연결을 고친 수정본을 추가했습니다</span></label><details><summary>처음 사용 전 확인</summary><p>먼저 테스트 회원 2명으로 수신자가 각각 한 명인지 확인하세요. 실제 아이폰에서 설치·발송·취소 동작은 검증 전입니다. 회원마다 메시지 작성 화면에서 보내기를 확인하도록 구성했습니다.</p></details></section>
}

export function ShortcutSend({batch,body,ready,onOpen}:{batch:Batch;body:string;ready:boolean;onOpen:()=>void}){
 const [selected,setSelected]=useState<string[]>(batch.status==='unknown'?[]:batch.recipients.map(r=>r.phone));
 const [copied,setCopied]=useState(false),[copying,setCopying]=useState(false);
 const recipients=batch.recipients.filter(r=>selected.includes(r.phone));
 const payload=recipients.length?shortcutMessagePayload(recipients,body):'';
 async function copy(){setCopying(true);setCopied(false);try{await navigator.clipboard.writeText(payload);setCopied(true)}catch{toast.error('자동 복사가 막혔습니다. 아래 전달 내용을 직접 복사해 주세요.')}finally{setCopying(false)}}
 return <div className="stack" style={{width:'100%',minWidth:0}}><details open={batch.status==='unknown'}><summary>이번에 보낼 회원 선택 · {recipients.length}명</summary><p className="muted small">이미 보낸 회원은 선택하지 마세요. 미확인 기록은 중복 발송을 막기 위해 직접 선택해야 합니다.</p>{batch.recipients.map(r=><label className="check-label" key={r.phone}><input type="checkbox" checked={selected.includes(r.phone)} onChange={e=>{setCopied(false);setSelected(e.target.checked?[...selected,r.phone]:selected.filter(p=>p!==r.phone))}}/><span>{r.name} · {displayPhone(r.phone)}</span></label>)}</details>
 <button className="secondary" disabled={!ready||!recipients.length||copying} onClick={copy}>{copying?'복사 중…':`1. ${recipients.length}명 발송 내용 복사`}</button>
 {copied&&ready&&recipients.length>0?<a className="primary" href={sendShortcutUri} onClick={()=>{onOpen();setCopied(false);setSelected([])}}>2. 개별 발송 단축어 실행</a>:<button className="primary" disabled>2. 개별 발송 단축어 실행</button>}
 {!ready&&<p className="small muted">위에서 완성된 단축어를 추가한 뒤 체크해 주세요.</p>}
 <p className="small muted">복사 후 다른 내용을 복사하지 말고 바로 실행하세요. 연락처와 본문은 클립보드로 전달됩니다. 단축어가 없으면 먼저 추가해야 합니다.</p>
 <details><summary>자동 복사가 안 되나요?</summary><textarea aria-label="단축어 전달 내용 직접 복사" readOnly rows={4} value={payload}/><button className="secondary" disabled={!ready||!payload} onClick={()=>setCopied(true)}>위 내용을 전체 선택해서 직접 복사했어요</button></details>
 </div>
}
