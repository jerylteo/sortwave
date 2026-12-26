import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import { removeOldData } from './db.ts';
import './styles.css';

if (location.hostname === 'localhost') {
  // Spotify only sends logins back to 127.0.0.1, and the two addresses do not share storage.
  location.hostname = '127.0.0.1';
} else if (!isSecureContext) {
  location.protocol = 'https:'; // the Spotify login needs it, and GitHub Pages also answers on http
} else {
  await removeOldData();
  createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
}
