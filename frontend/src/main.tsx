import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { missingEnv } from './lib/api.ts';
import App from './app';
import './styles.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>{missingEnv.length ? <main className="center-screen"><h1>환경변수가 비어 있습니다</h1><p>{missingEnv.join(', ')} 값을 넣고 다시 빌드해 주세요.</p></main> : <App />}</StrictMode>,
);
