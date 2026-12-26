# Sortwave

See your Spotify liked songs and playlists by genre.

Sortwave is a static website with no server. Your library and your Spotify login stay in your browser. Spotify does not share genres, so Sortwave looks them up in one file built from [MusicBrainz](https://musicbrainz.org) tags. Every genre shows how it was found, and you can confirm or change it.

This is an early version. It can log in, read your library, chart it by genre, release year and playlist, filter it by the country of the artist, and split a playlist into new private playlists by genre. You can also rename and remove playlists, and file new likes into the playlist that fits their genre. Splitting never changes the original playlist. Spotify asks for your permission before the first change.

To connect it with your Spotify account, follow the [setup guide](docs/setup.md).

## Run it

You need Node 22 or newer, and Spotify Premium.

1. Run `npm ci`.
2. Run `npm run genres` to download the genre file. It needs the [GitHub CLI](https://cli.github.com). You can also save `genres.bin` from the "Genre file" release to `apps/web/public`.
3. Run `npm run dev` and open http://127.0.0.1:5173.
4. Follow the [setup guide](docs/setup.md) to connect your own Spotify app.

`npm test` runs the tests and `npm run typecheck` checks the types. To host the site in a subfolder, set `BASE_PATH`, for example `BASE_PATH=/sortwave/ npm run build`.

## Publish it

The workflow "Build genre file" builds the genre file once a month and stores it as the release "Genre file". The workflow "Publish" puts the site on GitHub Pages after every change on `main` and after every new genre file. It only runs when the repository is public. In the repository settings, set the source of Pages to GitHub Actions, and run "Build genre file" once.

GitHub stops scheduled workflows after 60 days without activity in a public repository. It sends an email, and one click turns them on again.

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
