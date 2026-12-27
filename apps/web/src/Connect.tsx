import { useEffect, useState } from 'react';
import { Brand } from './App.tsx';
import { SourceLinks, REPO } from './SourceLinks.tsx';
import { goToLogin, redirectUri } from './spotify.ts';

const CLIENT_ID = /^[0-9a-f]{32}$/i;

export function Connect({ clientId = '' }: { clientId?: string }) {
  const [value, setValue] = useState(clientId);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const uri = redirectUri();
  useEffect(() => {
    document.title = 'Sortwave';
    if (location.hash === '#connect') document.getElementById('connect')?.scrollIntoView();
  }, []);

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
      <p>Spotify does not show the genre of a song. Sortwave looks it up for your liked songs and playlists, charts what you have, and splits mixed playlists into new ones by genre.</p>
      <div className="bar start"><a className="btn" href="?demo">Try the demo</a><a className="btn alt" href="#connect">Connect your Spotify</a></div>
      <p className="dim">The demo works for everyone. Connecting your own library needs Spotify Premium.</p>
      <a className="preview" href="?demo"><img src={`${import.meta.env.BASE_URL}preview.jpg`} width="1200" height="630" alt="The demo library in Sortwave: a tower of lights for each genre in front of a synthwave sunset" /></a>
      <ul className="facts">
        <li><b>No server.</b> Your songs and your login stay in this browser. Nobody else gets them, not even the maker of Sortwave.</li>
        <li><b>Asks before it changes anything.</b> The first login can only read. Splitting a playlist never touches the original.</li>
        <li><b>Open source and free.</b> <a href={REPO} target="_blank" rel="noreferrer">Read the code on GitHub</a>, or host your own copy.</li>
      </ul>
      <section className="panel" id="connect">
        <h2>Connect Spotify</h2>
        <p>Spotify lets a small app like this serve only a few people. So you connect Sortwave with a free Spotify app of your own. It takes about five minutes, once, and you need Spotify Premium.</p>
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
          <p className="dim">By logging in you accept the <a href={`${import.meta.env.BASE_URL}privacy/`}>privacy notice and terms</a>.</p>
          <button className="btn">Log in with Spotify</button>
        </form>
      </section>
      <details className="panel help">
        <summary>Something went wrong?</summary>
        <ul>
          <li><b>Spotify shows an error about the redirect URI.</b> It has to be exactly the address above, with the slash at the end.</li>
          <li><b>The login works, but Spotify refuses to share your library.</b> The app belongs to someone else, who has to add you under User Management. Or create your own.</li>
        </ul>
        <p><a href={`${REPO}/blob/main/docs/setup.md`} target="_blank" rel="noreferrer">Read the full setup guide</a></p>
      </details>
    </main>
    <footer><SourceLinks /></footer>
  </>;
}
