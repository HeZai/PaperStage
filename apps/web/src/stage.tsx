import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { StageReader } from './StageReader.tsx';
import './stage.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <StageReader />
  </StrictMode>,
);
