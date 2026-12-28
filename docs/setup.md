# Set up Sortwave

Only want a look? [Try the demo](https://sortwave.jerylteo.com/?demo), which needs no login.

Setting up takes about five minutes, once per person. You need Spotify Premium.

Sortwave has no server and no shared login. Everyone connects it with a small Spotify app of their own, so your library never passes through anyone else.

## 1. Create a Spotify app

1. Open the [Spotify developer dashboard](https://developer.spotify.com/dashboard) and log in with your normal Spotify account.
2. Click **Create app**.
3. Enter any name and description, for example "My Sortwave".
4. Under **Redirect URI**, paste the address that the Sortwave start page shows. It ends in `/callback/`. Copy it exactly, with the slash at the end.
5. If the form asks which API you want to use, choose **Web API**.
6. Accept the terms and click **Save**.

## 2. Connect Sortwave

1. Copy the **Client ID** from the page of your new app.
2. Paste it on the Sortwave start page and click **Log in with Spotify**.
3. Allow access. Sortwave then reads your library. The first time also downloads the genre file (about 30 MB). It is only downloaded again when the genres change.

Never paste the client secret anywhere. Sortwave does not need it.

The first login only lets Sortwave read. Spotify asks you again before the first change to a playlist.

## Let someone else use your Spotify app

The easiest way is that everyone creates their own app. If you want to share yours, open it in the dashboard, go to **User Management**, and add the person's name and the email of their Spotify account. An app can have five other people.

## When something goes wrong

| What you see | What to do |
| --- | --- |
| Spotify shows an error about the redirect URI | The address in your Spotify app differs from the one on the Sortwave start page. Open your app, click **Edit** next to **App details**, and paste it again. Use `127.0.0.1`, not `localhost`. |
| Spotify shows an error about the client ID | Copy the client ID again. It has 32 characters. |
| The login works, but Spotify refuses to share the library (403) | The app belongs to someone else who has not added you under **User Management**, or the email there is not the one of your Spotify account. The owner of the app also needs Premium. |
| "Spotify returned no playlists" | Refresh. If it stays, log in again. |
| "The genre file is missing from this site" | Whoever runs the site has not added the genre file. See [Run it](../README.md#run-it). |
| A playlist you follow is missing | Sortwave starts with your own playlists. Click **Choose playlists** on the Playlists page to add the ones you follow. |
| Many songs are "Not sorted" | Nobody has tagged them on MusicBrainz yet. Set the genre yourself in the library. |
| You have to log in again after some months | Spotify ends every login after six months. Your genre changes are kept. |

## Your data

Songs, playlists and genre changes stay in the browser you use. They do not move to another browser by themselves, and clearing the browser's site data deletes them. To keep your genre changes, open **Library** and click **Export**. **Import** adds them in another browser. Do this now and then if you use Safari, which can delete the data of a site you have not used for 7 days.

Logging out deletes the copy of your library, but keeps your genre changes. To take away access completely, also remove the app on your [Spotify account page](https://www.spotify.com/account/apps/).

## Host your own copy

Browsers share storage between all sites on one address, such as `name.github.io/a` and `name.github.io/b`. If you host other sites there too, give Sortwave a domain of its own, so that they cannot read your Spotify login.

1. Fork the repository. It has to be public for free GitHub Pages.
2. In the settings of your fork, open **Pages** and set the source to **GitHub Actions**.
3. Open the **Actions** tab, turn workflows on, and run **Build genre file** once. It takes about an hour and then publishes the site.
4. Open your site and add the redirect URI it shows to your Spotify app.
