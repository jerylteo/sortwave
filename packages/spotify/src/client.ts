import type { Session } from './auth.ts';

const API = 'https://api.spotify.com/v1';
const LONGEST_WAIT_S = 60;
const ATTEMPTS = 6;

export class SpotifyError extends Error {
  override name = 'SpotifyError';
  constructor(message: string, readonly status: number) { super(message); }
}

export interface Page<T> { items: T[]; next: string | null; total: number }

const wait = (seconds: number) => new Promise(resolve => setTimeout(resolve, seconds * 1000));

export class SpotifyClient {
  constructor(private session: Session) {}

  async get<T>(path: string): Promise<T> {
    const url = path.startsWith('/') ? API + path : path;
    if (!url.startsWith(`${API}/`)) throw new Error('Refusing to send the Spotify token to another site');
    for (let attempt = 1; ; attempt++) {
      const response = await fetch(url, { headers: { Authorization: `Bearer ${await this.session.accessToken()}` } });
      if (response.ok) return response.json();
      const text = await response.text();
      if (response.status === 401 && attempt === 1) {
        this.session.forgetAccessToken();
        continue;
      }
      const busy = response.status === 429 && !text.includes('QUOTA_EXCEEDED');
      if ((busy || response.status >= 500) && attempt < ATTEMPTS) {
        const seconds = Number(response.headers.get('Retry-After')) || 2 ** attempt;
        if (seconds <= LONGEST_WAIT_S) {
          await wait(seconds);
          continue;
        }
        throw new SpotifyError(`Spotify is limiting requests. Try again in ${Math.ceil(seconds / 60)} minutes.`, response.status);
      }
      throw new SpotifyError(messageFor(response.status, text), response.status);
    }
  }

  async *pages<T>(path: string): AsyncGenerator<Page<T>> {
    let next: string | null = path;
    while (next) {
      const page: Page<T> = await this.get(next);
      yield page;
      next = page.next;
    }
  }
}

function messageFor(status: number, text: string): string {
  if (text.includes('QUOTA_EXCEEDED')) return 'Your Spotify app has used up its request quota. Try again later.';
  if (status === 403) return 'Spotify refused this request. Check that your account is on the user list of your Spotify app.';
  return `Spotify answered with an error (${status}).`;
}
