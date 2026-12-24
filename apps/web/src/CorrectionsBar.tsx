import { useState, type ChangeEvent } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { exportCorrections, importCorrections, undoImport, type Imported } from './corrections.ts';
import { db } from './db.ts';
import { number, songCount } from './format.ts';

/** Moves the genres that the user set to another browser, through a file. */
export function CorrectionsBar() {
  const count = useLiveQuery(() => db.overrides.count(), []);
  const [imported, setImported] = useState<Imported | null>(null);
  const [error, setError] = useState('');

  async function save() {
    const url = URL.createObjectURL(new Blob([await exportCorrections()], { type: 'application/json' }));
    Object.assign(document.createElement('a'), { href: url, download: `sortwave-genres-${new Date().toISOString().slice(0, 10)}.json` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }
  async function load(event: ChangeEvent<HTMLInputElement>) {
    const input = event.target, file = input.files?.[0];
    if (!file) return;
    setError('');
    setImported(null);
    try {
      setImported(await importCorrections(await file.text()));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
    input.value = ''; // so that the same file can be picked again
  }

  if (count === undefined) return null;
  return <>
    <div className="bar start corrections">
      <span>{count ? `You set the genre of ${songCount(count)}.` : 'You have not set any genres yet.'}</span>
      <button className="btn alt" disabled={!count} onClick={save}>Export</button>
      <label className="btn alt">Import<input type="file" accept=".json,application/json" className="hidden-input" onChange={load} /></label>
    </div>
    {error && <div className="notice" role="alert"><span>{error}</span></div>}
    {imported && <div className="notice good" role="status"><span>{resultOf(imported)}</span>
      <span className="actions">{imported.keys.length > 0 && <button className="btn" onClick={() => undoImport(imported).then(() => setImported(null))}>Undo</button>}
        <button className="btn alt" onClick={() => setImported(null)}>Close</button></span></div>}
  </>;
}

function resultOf({ added, replaced, skipped }: Imported): string {
  const parts = [added && `Set the genre of ${songCount(added)}`, replaced && `${added ? 'c' : 'C'}hanged the genre of ${songCount(replaced)}`].filter(Boolean);
  const main = parts.length ? parts.join(' and ') : 'Nothing to change: you already have these genres';
  return `${main}.${skipped ? ` Left out ${number(skipped)} that Sortwave does not recognise.` : ''}`;
}
