import { allGenres } from '@sortwave/genre';
import { db, type Override } from './db.ts';

/** An ISRC, or a Spotify ID for the few songs without one. */
const KEY = /^([A-Z0-9]{12}|[A-Za-z0-9]{22})$/;

interface CorrectionsFile { app: 'sortwave'; version: 1; corrections: Override[] }
export interface Imported { added: number; replaced: number; skipped: number; /** What undo puts back, and what it takes out. */ before: Override[]; keys: string[] }

export async function exportCorrections(): Promise<string> {
  const file: CorrectionsFile = { app: 'sortwave', version: 1, corrections: await db.overrides.toArray() };
  return JSON.stringify(file, null, 1);
}

/** Adds the corrections in a file to the ones here. The file wins when both have the same song. */
export async function importCorrections(text: string): Promise<Imported> {
  const file = parse(text);
  const genres = new Set(allGenres);
  const valid = new Map(file.corrections
    .filter(c => typeof c?.key === 'string' && KEY.test(c.key) && genres.has(c.genre))
    .map(({ key, genre }) => [key, { key, genre }]));
  return db.transaction('rw', db.overrides, async () => {
    const existing = new Map((await db.overrides.where('key').anyOf([...valid.keys()]).toArray()).map(o => [o.key, o]));
    const changed = [...valid.values()].filter(c => existing.get(c.key)?.genre !== c.genre);
    await db.overrides.bulkPut(changed);
    const before = changed.flatMap(c => existing.get(c.key) ?? []);
    return { added: changed.length - before.length, replaced: before.length, skipped: file.corrections.length - valid.size, before, keys: changed.map(c => c.key) };
  });
}

export async function undoImport({ before, keys }: Imported): Promise<void> {
  await db.transaction('rw', db.overrides, async () => {
    await db.overrides.bulkDelete(keys);
    await db.overrides.bulkPut(before);
  });
}

function parse(text: string): CorrectionsFile {
  let file: Partial<CorrectionsFile> | null = null;
  try {
    file = JSON.parse(text);
  } catch { /* the check below reports it */ }
  if (file?.app !== 'sortwave' || !Array.isArray(file.corrections)) throw new Error('This is not a file with Sortwave corrections.');
  if (file.version !== 1) throw new Error('This file comes from a newer version of Sortwave. Reload the page and try again.');
  return file as CorrectionsFile;
}
