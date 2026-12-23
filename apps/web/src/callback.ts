import { finishLogin } from '@sortwave/spotify';
import { saveSettings } from './db.ts';
import { takePendingLogin } from './spotify.ts';

const query = new URLSearchParams(location.search);
history.replaceState(null, '', location.pathname); // keep the login code out of the history

try {
  const refreshToken = await finishLogin(query, takePendingLogin());
  await saveSettings({ refreshToken, loggedInAt: Date.now() });
  location.replace(import.meta.env.BASE_URL);
} catch (error) {
  document.querySelector('#message')!.textContent = error instanceof Error ? error.message : String(error);
  document.querySelector<HTMLElement>('#back')!.hidden = false;
}
