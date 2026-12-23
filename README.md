# Sortwave

See your Spotify liked songs and playlists by genre.

Sortwave is a static website with no server. Your library and your Spotify login stay in your browser. Spotify does not share genres, so Sortwave looks them up in one file built from [MusicBrainz](https://musicbrainz.org) tags. Every genre shows how it was found, and you can confirm or change it.

This is an early version. It can log in, read your library and show it by genre. It cannot change anything in Spotify yet.

## Run it

You need Node 22 or newer, and Spotify Premium.

1. Run `npm ci`.
2. Put the genre file at `apps/web/public/genres.bin`. [tools/index-builder](tools/index-builder/README.md) explains how to build it. Without it everything works except the genres.
3. Run `npm run dev` and open http://127.0.0.1:5173.
4. Follow the steps on the page to connect your own Spotify app.

`npm test` runs the tests and `npm run typecheck` checks the types. To host the site in a subfolder, set `BASE_PATH`, for example `BASE_PATH=/sortwave/ npm run build`.

## Layout

| Folder | What it holds |
| --- | --- |
| `apps/web` | The website: local storage, sync and screens |
| `packages/genre` | Reads the genre file and sorts genres into groups. Knows nothing about Spotify |
| `packages/spotify` | Login and library requests. The only part that knows the Spotify API |
| `tools/index-builder` | Builds the genre file and the genre map |

Colours and fonts are in `apps/web/src/tokens.css`. Genre groups and their colours are in `packages/genre/src/groups.json`.

## Licences

The code is under the [MIT licence](LICENSE). The genre file is built from MusicBrainz tags and is under [CC BY-NC-SA 3.0](https://creativecommons.org/licenses/by-nc-sa/3.0/), so it is for non-commercial use only. Sortwave is not affiliated with Spotify.
