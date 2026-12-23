import { useLiveQuery } from 'dexie-react-hooks';
import { Connect } from './Connect.tsx';
import { db } from './db.ts';
import type { Settings } from './db.ts';
import { Library } from './Library.tsx';

export function App() {
  const settings = useLiveQuery(async () =>
    Object.fromEntries((await db.settings.toArray()).map(s => [s.key, s.value])) as Partial<Settings>);
  if (!settings) return null;
  return settings.refreshToken ? <Library settings={settings} /> : <Connect clientId={settings.clientId} />;
}

export function Brand() {
  return <span className="brand"><img src={`${import.meta.env.BASE_URL}icon.svg`} alt="" />Sortwave</span>;
}
