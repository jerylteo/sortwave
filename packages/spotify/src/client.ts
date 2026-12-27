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
  constructor(private session: Pick<Session, 'accessToken' | 'forgetAccessToken'>) {}

  get<T>(path: string): Promise<T> {
    return this.request('GET', path);
  }

  post<T>(path: string, body: unknown): Promise<T> {
    return this.request('POST', path, body);
  }

  put(path: string, body?: unknown): Promise<void> {
    return this.request('PUT', path, body);
  }

  delete<T = void>(path: string, body?: unknown): Promise<T> {
    return this.request('DELETE', path, body);
  }

  private async request<T>(method: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string, body?: unknown): Promise<T> {
    const url = path.startsWith('/') ? API + path : path;
    if (!url.startsWith(`${API}/`)) throw new Error('Refusing to send the Spotify token to another site');
    for (let attempt = 1; ; attempt++) {
      const response = await fetch(url, {
        method,
        headers: { Authorization: `Bearer ${await this.session.accessToken()}`, ...(body !== undefined && { 'Content-Type': 'application/json' }) },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const text = await response.text();
      // Changes answer with an empty body.
      if (response.ok) return (text ? JSON.parse(text) : undefined) as T;
      if (response.status === 401 && attempt === 1) {
        this.session.forgetAccessToken();
        continue;
      }
      const busy = response.status === 429 && !text.includes('QUOTA_EXCEEDED');
      // A failed POST may still have worked, so the caller has to check before it tries again.
      const failed = response.status >= 500 && method !== 'POST';
      if ((busy || failed) && attempt < ATTEMPTS) {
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
