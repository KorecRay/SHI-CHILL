import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { initTheme } from './hooks/useTheme';
import { initStores } from './stores/init';
import './index.css';

// A tab opened before a deploy still points at the old chunk names, which are gone. Reload once to pick up the new build.
// The 10 s guard stops a chunk that is really broken from reloading the page in a loop.
const RELOADED_AT_KEY = 'shichill.staleChunkReloadAt';
window.addEventListener('vite:preloadError', (e) => {
  try {
    const last = Number(sessionStorage.getItem(RELOADED_AT_KEY) ?? 0);
    if (Date.now() - last < 10_000) return;
    sessionStorage.setItem(RELOADED_AT_KEY, String(Date.now()));
  } catch {
    return;
  }
  e.preventDefault();
  window.location.reload();
});

initTheme();
initStores();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
