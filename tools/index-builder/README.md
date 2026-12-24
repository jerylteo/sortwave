# Genre file builder

Builds the genre file that Sortwave searches, from the latest [MusicBrainz dump](https://data.metabrainz.org/pub/musicbrainz/data/fullexport/). The workflow "Build genre file" does this every month, so you only need it to change the rules.

It needs Python, `curl` and `lbzip2`, and downloads about 8 GB. Run it from the top folder of the repository:

```
pip install duckdb==2.0.1
python tools/index-builder/fetch.py tables
python tools/index-builder/build.py tables apps/web/public/genres.bin
```

`fetch.py` keeps only the columns listed in `tables.py`. It stops when MusicBrainz has changed its schema.

The file also says where artists are from. That is the country of the artist's area in MusicBrainz, and it can be missing.

## Genre groups

`python tools/index-builder/genre_map.py tables` gives each MusicBrainz genre a group and writes `packages/genre/src/genre-map.json`. It also writes `genre-parents.json`, which says what each subgenre sits under, such as full-on under psytrance. To move a genre to another group, add it to that group in `packages/genre/src/groups.json` and run the script again.
