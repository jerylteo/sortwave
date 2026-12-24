export const number = (n: number) => n.toLocaleString();
export const songCount = (n: number) => `${number(n)} ${n === 1 ? 'song' : 'songs'}`;
export const percent = (part: number, whole: number) => whole ? `${Math.round(part / whole * 100)}%` : '0%';
/** Text for the tooltip: the value on the first line, then what it is. */
export const tip = (value: string, ...lines: string[]) => [value, ...lines].join('\n');
