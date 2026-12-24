import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { finishLogin, LoginNeededError, Session, SpotifyClient, startLogin } from './index.ts';

const json = (body: unknown, status = 200, headers = {}) => new Response(JSON.stringify(body), { status, headers });
const fetchMock = vi.fn<typeof fetch>();
let refreshToken: string;
let client: SpotifyClient;
/** Answers token requests, and API requests in order. */
function answer(...answers: Response[]) {
  let token = 0;
  fetchMock.mockImplementation(async url => String(url).includes('/api/token')
    ? json({ access_token: `access${++token}`, expires_in: 3600, refresh_token: `refresh${token}` })
    : answers.shift()!);
}
const apiCalls = () => fetchMock.mock.calls.filter(([url]) => !String(url).includes('/api/token'));

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('fetch', fetchMock);
  vi.stubGlobal('navigator', { locks: { request: (_: string, run: () => unknown) => run() } });
  refreshToken = 'refresh0';
  client = new SpotifyClient(new Session({
    read: async () => ({ clientId: 'id', refreshToken }),
    saveRefreshToken: async token => { refreshToken = token; },
  }));
});
afterEach(() => { fetchMock.mockReset(); vi.unstubAllGlobals(); vi.useRealTimers(); });

test('gets one access token and keeps the new refresh token', async () => {
  answer(json({ a: 1 }), json({ a: 2 }));
  expect([await client.get('/one'), await client.get('/two')]).toEqual([{ a: 1 }, { a: 2 }]);
  expect(refreshToken).toBe('refresh1');
  expect(fetchMock).toHaveBeenCalledTimes(3);
});

test('gets a new access token once after a 401', async () => {
  answer(json({}, 401), json({ ok: true }));
  expect(await client.get('/one')).toEqual({ ok: true });
  expect(refreshToken).toBe('refresh2');
  answer(json({}, 401), json({}, 401));
  await expect(client.get('/one')).rejects.toMatchObject({ status: 401 });
});

test('waits as long as Spotify asks', async () => {
  answer(json({}, 429, { 'Retry-After': '7' }), json({ ok: true }));
  const result = client.get('/one');
  await vi.advanceTimersByTimeAsync(6900);
  expect(apiCalls()).toHaveLength(1);
  await vi.advanceTimersByTimeAsync(200);
  expect(await result).toEqual({ ok: true });
});

test('gives up on a very long wait and on a used up quota', async () => {
  answer(json({}, 429, { 'Retry-After': '7200' }), json({ error: 'QUOTA_EXCEEDED' }, 429));
  await expect(client.get('/one')).rejects.toThrow('120 minutes');
  await expect(client.get('/one')).rejects.toThrow('quota');
});

test('never sends the token to another site', async () => {
  await expect(client.get('https://api.spotify.com.evil.example/v1/me')).rejects.toThrow('another site');
  expect(fetchMock).not.toHaveBeenCalled();
});

test('asks for a new login when the refresh token has expired', async () => {
  fetchMock.mockResolvedValue(json({ error: 'invalid_grant' }, 400));
  await expect(client.get('/one')).rejects.toBeInstanceOf(LoginNeededError);
});

test('sends a failed write only once, because it may have worked', async () => {
  answer(json({}, 502), json({ id: 'new' }));
  await expect(client.post('/me/playlists', { name: 'A' })).rejects.toMatchObject({ status: 502 });
  expect(apiCalls()).toHaveLength(1);
  expect(apiCalls()[0]![1]).toMatchObject({ method: 'POST', body: '{"name":"A"}' });
});

test('accepts the empty answer to a change and repeats it after a server error', async () => {
  answer(json({}, 502), new Response(null, { status: 200 }));
  vi.useFakeTimers();
  const done = client.put('/playlists/a', { name: 'B' });
  await vi.runAllTimersAsync();
  vi.useRealTimers();
  expect(await done).toBeUndefined();
  expect(apiCalls()).toHaveLength(2);
});

test('checks the state before it uses a login code', async () => {
  const { url, pending } = await startLogin('id', 'http://127.0.0.1:5173/callback/');
  const sent = new URL(url).searchParams;
  expect(sent.get('state')).toBe(pending.state);
  expect(sent.get('code_challenge')).not.toBe(pending.verifier);
  await expect(finishLogin(new URLSearchParams({ code: 'c', state: 'other' }), pending)).rejects.toThrow('this tab');
  await expect(finishLogin(new URLSearchParams({ code: 'c', state: pending.state }), null)).rejects.toThrow('this tab');
  answer();
  expect(await finishLogin(new URLSearchParams({ code: 'c', state: pending.state }), pending)).toEqual({ refreshToken: 'refresh1', scope: '' });
});
