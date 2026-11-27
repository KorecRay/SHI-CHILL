import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { initTheme } from '../hooks/useTheme';
import '../index.css';
import { AdminApp } from './AdminApp';

initTheme();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AdminApp />
  </StrictMode>,
);
