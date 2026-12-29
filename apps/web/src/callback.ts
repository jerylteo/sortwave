import { canWrite, finishLogin } from '@sortwave/spotify';
import { saveAfterLogin } from './afterLogin.ts';
import { saveSettings } from './db.ts';
import { takePendingLogin } from './spotify.ts';

const query = new URLSearchParams(location.search);
history.replaceState(null, '', location.pathname); // keep the login code out of the history

try {
  const pending = takePendingLogin();
  const login = await finishLogin(query, pending);
  await saveSettings({ ...login, loggedInAt: Date.now() });
  if (pending?.then && canWrite(login.scope)) saveAfterLogin(pending.then);
  location.replace(import.meta.env.BASE_URL + (pending?.page ?? ''));
} catch (error) {
  document.querySelector('#message')!.textContent = error instanceof Error ? error.message : String(error);
  document.querySelector<HTMLElement>('#back')!.hidden = false;
}
