/** Spotify login with PKCE. There is no server and no client secret. */

const ACCOUNTS = 'https://accounts.spotify.com';
export const READ_SCOPES = ['user-library-read', 'playlist-read-private', 'playlist-read-collaborative'];
/** Asked for only when the user first changes a playlist. */
export const WRITE_SCOPES = ['playlist-modify-private', 'playlist-modify-public'];
export const canWrite = (scope = '') => WRITE_SCOPES.every(s => scope.split(' ').includes(s));
/** Spotify refresh tokens stop working six months after the user logged in. */
export const LOGIN_LIFETIME_MS = 180 * 24 * 60 * 60 * 1000;

export interface PendingLogin { clientId: string; redirectUri: string; verifier: string; state: string }
export interface TokenStore {
  read(): Promise<{ clientId: string; refreshToken: string } | null>;
  saveRefreshToken(token: string): Promise<void>;
}

/** The user has to log in again. */
export class LoginNeededError extends Error {
  override name = 'LoginNeededError';
}

/** Spotify does not accept the client ID or the app behind it. */
export class LoginRefusedError extends Error {
  override name = 'LoginRefusedError';
}

const base64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
const random = (length: number) => base64url(crypto.getRandomValues(new Uint8Array(length)));

export async function startLogin(clientId: string, redirectUri: string, scopes = READ_SCOPES): Promise<{ url: string; pending: PendingLogin }> {
  const pending = { clientId, redirectUri, verifier: random(48), state: random(16) };
  const challenge = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(pending.verifier));
  const query = new URLSearchParams({
    response_type: 'code', client_id: clientId, redirect_uri: redirectUri, scope: scopes.join(' '),
    state: pending.state, code_challenge_method: 'S256', code_challenge: base64url(new Uint8Array(challenge)),
  });
  return { url: `${ACCOUNTS}/authorize?${query}`, pending };
}

interface TokenAnswer { access_token: string; expires_in: number; refresh_token?: string; scope?: string }

async function requestToken(params: Record<string, string>): Promise<TokenAnswer> {
  const response = await fetch(`${ACCOUNTS}/api/token`, { method: 'POST', body: new URLSearchParams(params) });
  const body = await response.json().catch(() => ({}));
  if (response.ok) return body;
  if (body.error === 'invalid_grant') throw new LoginNeededError('Your Spotify login has expired. Log in again.');
  throw new LoginRefusedError(`Spotify refused the login: ${body.error_description ?? body.error ?? response.status}`);
}

/** Scope lists what the user allowed. */
export async function finishLogin(query: URLSearchParams, pending: PendingLogin | null): Promise<{ refreshToken: string; scope: string }> {
  if (!pending || query.get('state') !== pending.state) throw new Error('This login did not start in this tab. Try again.');
  const error = query.get('error');
  if (error) throw new Error(error === 'access_denied' ? 'You cancelled the Spotify login.' : `Spotify refused the login: ${error}`);
  const code = query.get('code');
  if (!code) throw new Error('Spotify sent no login code. Try again.');
  const token = await requestToken({
    grant_type: 'authorization_code', code, redirect_uri: pending.redirectUri, client_id: pending.clientId, code_verifier: pending.verifier,
  });
  if (!token.refresh_token) throw new Error('Spotify sent no refresh token. Try again.');
  return { refreshToken: token.refresh_token, scope: token.scope ?? '' };
}

/** Keeps the access token in memory only. */
export class Session {
  private access: { token: string; until: number } | null = null;
  constructor(private store: TokenStore) {}

  async accessToken(): Promise<string> {
    if (this.access && Date.now() < this.access.until) return this.access.token;
    // Spotify replaces the refresh token on use, so two tabs must not refresh at once.
    return navigator.locks.request('sortwave-token', async () => {
      if (this.access && Date.now() < this.access.until) return this.access.token;
      const login = await this.store.read();
      if (!login) throw new LoginNeededError('Log in to Spotify first.');
      const answer = await requestToken({ grant_type: 'refresh_token', refresh_token: login.refreshToken, client_id: login.clientId });
      if (answer.refresh_token) await this.store.saveRefreshToken(answer.refresh_token);
      this.access = { token: answer.access_token, until: Date.now() + (answer.expires_in - 60) * 1000 };
      return this.access.token;
    });
  }

  forgetAccessToken(): void {
    this.access = null;
  }
}
