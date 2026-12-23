# Genre file builder

Builds the genre file that Sortwave searches, from a [MusicBrainz dump](https://data.metabrainz.org/pub/musicbrainz/data/fullexport/). Needs Python, `duckdb`, `lbzip2`, about 8 GB of downloads, 20 GB of disk and 12 GB of memory. Check the downloads against `SHA256SUMS` first.

Run from the top folder of the repository:

```
pip install duckdb
mkdir tables
lbzip2 -dc mbdump.tar.bz2 | tar -x -C tables --strip-components=1 mbdump/genre mbdump/l_genre_genre mbdump/link mbdump/artist mbdump/artist_alias mbdump/isrc mbdump/recording mbdump/track mbdump/medium mbdump/release mbdump/release_group mbdump/release_group_secondary_type_join mbdump/artist_credit_name mbdump/l_artist_url mbdump/url
lbzip2 -dc mbdump-derived.tar.bz2 | tar -x -C tables --strip-components=1 mbdump/tag mbdump/recording_tag mbdump/release_group_tag mbdump/artist_tag
python tools/index-builder/build.py tables apps/web/public/genres.bin
python tools/index-builder/genre_map.py tables
```

`genre_map.py` gives each MusicBrainz genre a group and writes `packages/genre/src/genre-map.json`. To move a genre to another group, add it to that group in `packages/genre/src/groups.json` and run the script again.
