export const number = (n: number) => n.toLocaleString();
export const songCount = (n: number) => `${number(n)} ${n === 1 ? 'song' : 'songs'}`;
export const playlistCount = (n: number) => `${number(n)} ${n === 1 ? 'playlist' : 'playlists'}`;
export const percent = (part: number, whole: number) => whole ? `${Math.round(part / whole * 100)}%` : '0%';
/** Text for the tooltip: the value on the first line, then what it is. */
export const tip = (value: string, ...lines: string[]) => [value, ...lines].join('\n');
/** Empty when Spotify gives no date, or 1970 for very old playlists. */
export const dateLabel = (date: string) => date > '2000' ? new Date(date).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '';

/** Countries that no longer exist, which MusicBrainz still uses for older artists. */
const OLD_COUNTRIES: Record<string, string> = { AN: 'Netherlands Antilles', CS: 'Serbia and Montenegro', SU: 'Soviet Union', XC: 'Czechoslovakia', XG: 'East Germany', YU: 'Yugoslavia' };
const countryNames = new Intl.DisplayNames('en', { type: 'region', style: 'short' });
export const countryLabel = (code: string) => OLD_COUNTRIES[code] ?? countryNames.of(code) ?? code;
