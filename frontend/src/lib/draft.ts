// 전화나 카메라 앱을 다녀오면 브라우저가 화면을 다시 불러올 수 있어, 작성 중인 글자를 휴대폰에 남긴다.
// localStorage를 못 쓰는 환경(용량 초과, 사생활 보호 모드)에서도 입력은 계속되어야 하므로 오류는 무시한다.
const PREFIX = 'pt-draft:';
export function loadDraft<T>(key: string): T | null { try { return JSON.parse(localStorage.getItem(PREFIX + key) ?? 'null'); } catch { return null; } }
export function saveDraft(key: string, value: unknown) { try { localStorage.setItem(PREFIX + key, JSON.stringify(value)); } catch { /* 위 설명 참고 */ } }
export function removeDraft(key: string) { try { localStorage.removeItem(PREFIX + key); } catch { /* 위 설명 참고 */ } }
export function clearDrafts() { try { Object.keys(localStorage).filter(k => k.startsWith(PREFIX)).forEach(k => localStorage.removeItem(k)); } catch { /* 위 설명 참고 */ } }
