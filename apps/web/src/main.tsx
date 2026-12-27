import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import { DEMO, removeOldData } from './db.ts';
import { fillDemo } from './demo.ts';
import './styles.css';

if (location.hostname === 'localhost') {
  // Spotify only sends logins back to 127.0.0.1, and the two addresses do not share storage.
  location.hostname = '127.0.0.1';
} else if (!isSecureContext) {
  location.protocol = 'https:'; // the Spotify login needs it, and GitHub Pages also answers on http
} else {
  const root = document.getElementById('root')!;
  try {
    await (DEMO ? fillDemo() : removeOldData());
    createRoot(root).render(<StrictMode><App /></StrictMode>);
  } catch (error) {
    // Some private windows and strict privacy settings block it.
    root.textContent = `Sortwave cannot store data in this browser, and it needs that to work. Try a normal window or another browser. (${error instanceof Error ? error.message : error})`;
    root.className = 'wrap narrow';
  }
}
