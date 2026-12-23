import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import { wipeIfUnused } from './db.ts';
import './styles.css';

if (location.hostname === 'localhost') {
  // Spotify only sends logins back to 127.0.0.1, and the two addresses do not share storage.
  location.hostname = '127.0.0.1';
} else {
  await wipeIfUnused();
  createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
}
