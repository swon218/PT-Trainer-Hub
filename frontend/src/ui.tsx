import { useState, type ComponentType, type ReactNode } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { MessageSquare, Search, Users, X } from 'lucide-react';

/** 작업 → 새로고침 → 성공 여부. 실패하면 이유를 토스트로 알린다. */
export type Run = (work: () => Promise<void>) => Promise<boolean>;

export const Brand = () => <a className="brand" href="#/members"><span className="brand-mark"><MessageSquare size={20} /></span>이어짐</a>;

export function Empty({ icon: Icon = Users, title, children, action }: { icon?: ComponentType<{ size?: number }>; title: string; children: ReactNode; action?: ReactNode }) {
  return <div className="empty"><div className="empty-icon"><Icon size={28} /></div><h3>{title}</h3><p>{children}</p>{action}</div>;
}
export function Pick({ value, onChange, options, label }: { value: string; onChange: (s: string) => void; options: { value: string; label: string }[]; label: string }) {
  return <select aria-label={label} value={value} onChange={e => onChange(e.target.value)}>{options.map(o => <option value={o.value} key={o.value}>{o.label}</option>)}</select>;
}
export const SearchBox = ({ value, onChange, label = '회원 검색' }: { value: string; onChange: (s: string) => void; label?: string }) => <div className="search-field"><Search size={18} /><input aria-label={label} placeholder="이름 또는 전화번호 검색" value={value} onChange={e => onChange(e.target.value)} /></div>;
export function CheckLabel({ checked, onChange, children }: { checked: boolean; onChange: (b: boolean) => void; children: ReactNode }) {
  return <label className="check-label"><input type="checkbox" checked={checked} onChange={e => onChange(e.target.checked)} /><span>{children}</span></label>;
}
/** 하나만 고르는 단추 묶음. clearable이면 고른 것을 다시 눌러 비울 수 있다. */
export function Chips({ label, value, options, onChange, clearable = false }: { label: string; value: string | null; options: string[]; onChange: (v: string | null) => void; clearable?: boolean }) {
  return <div className="chips" role="group" aria-label={label}>{options.map(o => <button type="button" key={o} aria-pressed={value === o} onClick={() => onChange(clearable && value === o ? null : o)}>{o}</button>)}</div>;
}
export function Modal({ open, onClose, title, description, children }: { open: boolean; onClose: () => void; title: string; description: string; children: ReactNode }) {
  return <Dialog.Root open={open} onOpenChange={b => !b && onClose()}><Dialog.Portal><Dialog.Overlay className="modal-overlay" /><Dialog.Content className="modal">
    <div className="modal-head"><Dialog.Title>{title}</Dialog.Title><Dialog.Close className="icon-button" aria-label="닫기"><X size={20} /></Dialog.Close></div>
    <Dialog.Description className="muted small">{description}</Dialog.Description>{children}
  </Dialog.Content></Dialog.Portal></Dialog.Root>;
}
export type ConfirmRequest = { title: string; description: string; action: string; run: () => Promise<void> };
export function Confirm({ request, onClose, busy, run }: { request: ConfirmRequest | null; onClose: () => void; busy: boolean; run: Run }) {
  return <Modal open={!!request} onClose={() => !busy && onClose()} title={request?.title ?? ''} description={request?.description ?? ''}>
    <div className="actions"><button className="secondary grow" disabled={busy} onClick={onClose}>취소</button><button className="danger grow" disabled={busy} onClick={async () => { if (request && await run(request.run)) onClose(); }}>{request?.action}</button></div>
  </Modal>;
}
/** 저장 중 다시 눌러도 같은 id로 보내, 응답을 못 받고 재시도해도 두 번 저장되지 않게 한다. */
export const useNewId = () => useState(() => crypto.randomUUID())[0];

export const formatDate = (value: string) => new Intl.DateTimeFormat('ko-KR', { month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(value));
export const isIos = () => /iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
