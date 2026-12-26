# Security

Please do not open a public issue for a security problem. Use [Report a vulnerability](https://github.com/jerylteo/sortwave/security/advisories/new) instead. Only the maintainer sees it. This is a hobby project, so an answer can take a few days.

Only the newest version, which is the one on the site, gets fixes.

## What Sortwave holds

- The Spotify refresh token and a copy of the library are in the browser's IndexedDB. The access token is only in memory.
- There is no server and no client secret.
- The content security policy allows scripts from the site itself, and connections to the site and Spotify only.

If you think someone has your login, remove your app on your [Spotify account page](https://www.spotify.com/account/apps/).
