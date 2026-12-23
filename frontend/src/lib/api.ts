import { createClient } from '@supabase/supabase-js';
const { VITE_API_URL, VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY } = import.meta.env;
export const missingEnv = Object.entries({ VITE_API_URL, VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY }).filter(([, v]) => !v).map(([k]) => k);
// Supabase는 로그인에만 쓴다. DB와 파일은 모두 백엔드를 거친다.
export const supabase = createClient(VITE_SUPABASE_URL || 'http://missing.invalid', VITE_SUPABASE_ANON_KEY || 'missing');
let latestToken = '';
supabase.auth.onAuthStateChange((_, session) => { latestToken = session?.access_token ?? ''; });

type Options = {
  body?: unknown;
  // 메시지 앱으로 넘어가는 순간의 기록용. 화면이 멈추기 전에 요청이 나가도록 토큰을 기다리지 않는다.
  leaving?: boolean;
};
export async function api<T = null>(method: string, path: string, { body, leaving }: Options = {}): Promise<T> {
  const token = leaving ? latestToken : (await supabase.auth.getSession()).data.session?.access_token;
  const form = body instanceof FormData;
  const headers: Record<string, string> = { Authorization: `Bearer ${token ?? ''}` };
  if (body && !form) headers['Content-Type'] = 'application/json';
  let r: Response;
  try {
    r = await fetch(VITE_API_URL + path, { method, headers, keepalive: leaving, cache: 'no-store', body: form ? body : body ? JSON.stringify(body) : undefined });
  } catch {
    throw new Error('서버에 연결하지 못했습니다. 인터넷 연결을 확인하고 다시 시도해 주세요.');
  }
  const data = await r.json().catch(() => null);
  if (!r.ok) throw new Error(typeof data?.detail === 'string' ? data.detail : '요청을 처리하지 못했습니다. 잠시 후 다시 시도해 주세요.');
  return data as T;
}
