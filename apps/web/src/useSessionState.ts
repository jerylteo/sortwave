import { useState } from 'react';
import { DEMO } from './db.ts';

const PREFIX = 'sortwave:';
const keyOf = (name: string) => `${PREFIX}${DEMO ? 'demo:' : ''}${name}`;

function read<T extends object>(name: string, initial: T): T {
  try {
    return { ...initial, ...JSON.parse(sessionStorage.getItem(keyOf(name)) ?? '{}') };
  } catch {
    return initial;
  }
}

/** State that survives a reload and the trip to Spotify's login, until the tab closes. */
export function useSessionState<T extends object>(name: string, initial: T): [T, (next: T) => void] {
  const [value, setValue] = useState(() => read(name, initial));
  return [value, next => {
    setValue(next);
    sessionStorage.setItem(keyOf(name), JSON.stringify(next));
  }];
}

export function clearSessionState(): void {
  for (const key of Object.keys(sessionStorage)) if (key.startsWith(PREFIX)) sessionStorage.removeItem(key);
}
