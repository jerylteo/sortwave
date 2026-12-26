# Contribute to Sortwave

## A genre is wrong

- **For one song:** genres come from [MusicBrainz](https://musicbrainz.org) tags. Fix the tag there, and Sortwave has it after the next monthly build. You can also change it for yourself in the library.
- **A genre sits under the wrong main genre:** open an issue, or change `packages/genre/src/groups.json` as the [builder's guide](tools/index-builder/README.md#genre-groups) says.

## Change the code

1. For anything bigger than a fix, open an issue first, so that no work is wasted.
2. Follow [Run it](README.md#run-it). The demo at http://127.0.0.1:5173/?demo needs no Spotify account and no genre file.
3. Run `npm run typecheck` and `npm test` before you open a pull request. The same checks run there.

Some things stay as they are:

- No server, no analytics and no requests to other sites. The content security policy in `apps/web/vite.config.ts` enforces that.
- Never change a playlist without asking, and offer undo where Spotify allows it.
- Only `packages/spotify` knows the Spotify API.
- Do not put real libraries, client IDs or tokens in issues, tests or screenshots. Use the demo.

By contributing you agree that your work is under the [MIT licence](LICENSE).
