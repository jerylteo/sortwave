import { useState } from 'react';
import { Brand } from './App.tsx';
import { goToLogin, redirectUri } from './spotify.ts';

const CLIENT_ID = /^[0-9a-f]{32}$/i;

export function Connect({ clientId = '' }: { clientId?: string }) {
  const [value, setValue] = useState(clientId);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const uri = redirectUri();

  async function submit() {
    const id = value.trim();
    if (!CLIENT_ID.test(id)) return setError('A client ID has 32 characters: the digits 0 to 9 and the letters a to f.');
    setError('');
    await goToLogin(id).catch(e => setError(e.message));
  }

  return <>
    <header className="top"><div className="wrap"><Brand /></div></header>
    <main className="wrap narrow">
      <h1>See your Spotify library by genre</h1>
      <p>Sortwave has no server. Your songs stay in this browser, so you connect it with a Spotify app of your own. You need Spotify Premium for that.</p>
      <section className="panel">
        <h2>Connect Spotify</h2>
        <ol className="steps">
          <li>Open your <a href="https://developer.spotify.com/dashboard" target="_blank" rel="noreferrer">Spotify developer dashboard</a> and create an app, or open one you have. Any name works. If it asks for an API, choose Web API.</li>
          <li>Add this redirect URI to the app and save it:
            <span className="copy"><code>{uri}</code>
              <button className="btn alt" type="button" onClick={() => navigator.clipboard.writeText(uri).then(() => setCopied(true))}>{copied ? 'Copied' : 'Copy'}</button></span></li>
          <li>Copy the app's client ID and paste it here. Never paste the client secret.</li>
        </ol>
        <form action={submit}>
          <label>Client ID
            <input value={value} onChange={e => setValue(e.target.value)} autoComplete="off" spellCheck={false} aria-describedby="client-error" /></label>
          <p id="client-error" className="warn" role="alert" hidden={!error}>{error}</p>
          <button className="btn">Log in with Spotify</button>
        </form>
      </section>
      <details className="panel help">
        <summary>Something went wrong?</summary>
        <ul>
          <li><b>Spotify shows an error about the redirect URI.</b> It has to be exactly the address above, with the slash at the end.</li>
          <li><b>The login works, but Spotify refuses to share your library.</b> The app belongs to someone else, who has to add you under User Management. Or create your own.</li>
        </ul>
        <p><a href="https://github.com/jerylteo/sortwave/blob/main/docs/setup.md" target="_blank" rel="noreferrer">Read the full setup guide</a></p>
      </details>
      <p className="dim">This login only lets Sortwave read your library. It asks again before it changes anything.</p>
    </main>
  </>;
}
