import { logOut } from './db.ts';
import { REPO } from './SourceLinks.tsx';
import { forgetSession, redirectUri } from './spotify.ts';
import type { Problem, Refresh } from './useRefresh.ts';

/** Shown while the library is read for the first time. The charts would be wrong until every genre is looked up. */
export function FirstSync({ refresh: { message, done } }: { refresh: Refresh }) {
  return <>
    <h1>Reading your library</h1>
    <p>The first time takes longest. Keep this page open. Later visits only read what is new.</p>
    <progress value={done ?? undefined} aria-label="Reading your library" />
    <p role="status">{message}</p>
  </>;
}

const TITLES: Record<Problem, string> = {
  login: 'Log in to Spotify again',
  refused: 'Spotify did not let Sortwave in',
  offline: 'No connection to Spotify',
  other: 'Your library could not be read',
};

/** Shown when the library could not be read at all, with what to try next. */
export function SetupHelp({ refresh: { error, problem, run }, onLogIn }: { refresh: Refresh; onLogIn: () => void }) {
  async function changeClientId() {
    location.hash = 'connect';
    await logOut();
    forgetSession();
  }
  return <>
    <h1>{TITLES[problem ?? 'other']}</h1>
    <div className="notice" role="alert"><span>{error}</span></div>
    {problem === 'refused' && <div className="panel">
      <h2>What to check</h2>
      <ol className="steps">
        <li><b>Whose Spotify app is it?</b> If someone else made it, they have to add you under User Management, with the email of your Spotify account. Or create your own app.</li>
        <li><b>Is the client ID right?</b> Copy it again from your <a href="https://developer.spotify.com/dashboard" target="_blank" rel="noreferrer">Spotify developer dashboard</a>.</li>
        <li><b>Is Premium active?</b> The owner of the Spotify app needs Spotify Premium.</li>
        <li><b>Is the redirect URI in the app?</b> It has to be exactly <code>{redirectUri()}</code></li>
      </ol>
    </div>}
    {problem === 'offline' && <p>Check your connection. An ad blocker or a strict firewall can also block api.spotify.com.</p>}
    <div className="bar start">
      {problem === 'login' ? <button className="btn" onClick={onLogIn}>Log in again</button> : <button className="btn" onClick={run}>Try again</button>}
      <button className="btn alt" onClick={changeClientId}>Change the client ID</button>
      <a href={`${REPO}/blob/main/docs/setup.md#when-something-goes-wrong`} target="_blank" rel="noreferrer">More help</a>
    </div>
  </>;
}
