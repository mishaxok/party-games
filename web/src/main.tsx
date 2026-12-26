import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { startSound } from './sound/play';
import './index.css';
import './settings/themes.css';
import './settings/fonts.css';
import { startSettings } from './settings/settings';

startSettings();
startSound();

const root = document.getElementById('root');
if (!root) throw new Error('#root element not found');

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
