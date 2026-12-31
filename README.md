# Sortwave

See your Spotify liked songs and playlists by genre.

**[Try the demo](https://sortwave.jerylteo.com/?demo)** with made-up songs, no login needed, or [connect your own Spotify](https://sortwave.jerylteo.com/).

![The Mix page: a tower of lights for each genre in front of a synthwave sunset](docs/images/mix.jpg)

## What it does

- **Charts your library** by genre, release year, playlist and the country of the artist.
- **Counts the playlists you choose.** It starts with your own. Add the ones you follow, or take any out, without changing Spotify.
- **Splits a mixed playlist** into new private playlists by genre. You see and change them before they are created, and the original stays as it is.
- **Adds to an earlier split** when the playlist has new songs, so you do not start over.
- **Suggests songs** from your own library that would fit a playlist.
- **Files new likes** into the playlist that fits their genre.
- **Shows how each genre was found**, so you can tell a fact from a guess, and lets you change it.

![The Playlists page, where picked genres filter the songs and can become playlists of their own](docs/images/playlists.jpg)

Spotify does not share genres, so Sortwave looks them up in one file built from [MusicBrainz](https://musicbrainz.org) tags. Coverage depends on your taste: songs that nobody has tagged there stay "Not sorted" until you set a genre.

## Connect your Spotify

You need Spotify Premium and about five minutes. Spotify lets a small app serve only five people, so everyone connects Sortwave with a free Spotify app of their own. The [setup guide](docs/setup.md) shows how.

## Why you can trust it

- **No server.** Sortwave is a static website. Your library and your login stay in your browser. There are no analytics and no cookies.
- **You can check that.** The [content security policy](apps/web/vite.config.ts) lets the page talk only to its own site and to Spotify. The network tab of your browser shows the same.
- **It asks first.** The first login can only read. Spotify asks for your permission before the first change to a playlist.
- **No client secret.** Login uses [PKCE](packages/spotify/src/auth.ts), so there is no secret to leak. Never paste yours anywhere.
- **The site is built in the open.** [This workflow](.github/workflows/publish.yml) publishes the code on `main`. You can also [host your own copy](docs/setup.md#host-your-own-copy).

Read the [privacy notice and terms](https://sortwave.jerylteo.com/privacy/).

## Run it

You need Node 22 or newer. For the demo, run `npm ci` and `npm run dev`, and open http://127.0.0.1:5173/?demo. With your own library you also need Spotify Premium and the genre file:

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

## Contribute

Bug reports and wrong genres are welcome as [issues](https://github.com/jerylteo/sortwave/issues). See [CONTRIBUTING.md](CONTRIBUTING.md) for changes to the code, and [SECURITY.md](SECURITY.md) for security problems.

## Licences

The code is under the [MIT licence](LICENSE). The genre file is built from MusicBrainz tags and is under [CC BY-NC-SA 3.0](https://creativecommons.org/licenses/by-nc-sa/3.0/), so it is for non-commercial use only. Sortwave is not affiliated with Spotify.
