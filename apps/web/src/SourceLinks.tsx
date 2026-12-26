export const REPO = 'https://github.com/jerylteo/sortwave';

export function SourceLinks() {
  return <p className="wrap dim">
    <a href={REPO} target="_blank" rel="noreferrer">Source code</a> · <a href={`${REPO}/issues`} target="_blank" rel="noreferrer">Report a problem</a> · <a href={`${import.meta.env.BASE_URL}privacy/`}>Privacy and terms</a>. Sortwave is not made or endorsed by Spotify.
  </p>;
}
