"""The MusicBrainz tables and columns that the builder uses."""

# The number in the dump's SCHEMA_SEQUENCE file. When MusicBrainz changes its schema, check the column positions
# below against its CreateTables.sql, then change this number.
SCHEMA = 31

ARCHIVES = ("mbdump.tar.bz2", "mbdump-derived.tar.bz2")

# table -> {column position in the dump: name and type}
TABLES = {
    "tag": {0: "id INTEGER", 1: "name VARCHAR"},
    "genre": {0: "id INTEGER", 2: "name VARCHAR"},
    "recording_tag": {0: "entity INTEGER", 1: "tag INTEGER", 2: "votes INTEGER"},
    "release_group_tag": {0: "entity INTEGER", 1: "tag INTEGER", 2: "votes INTEGER"},
    "artist_tag": {0: "entity INTEGER", 1: "tag INTEGER", 2: "votes INTEGER"},
    "isrc": {1: "recording INTEGER", 2: "isrc VARCHAR"},
    "recording": {0: "id INTEGER", 3: "artist_credit INTEGER"},
    "track": {2: "recording INTEGER", 3: "medium INTEGER"},
    "medium": {0: "id INTEGER", 1: "release INTEGER"},
    "release": {0: "id INTEGER", 4: "release_group INTEGER"},
    "release_group": {0: "id INTEGER", 3: "artist_credit INTEGER"},
    "release_group_secondary_type_join": {0: "release_group INTEGER", 1: "secondary_type INTEGER"},
    "artist_credit_name": {0: "artist_credit INTEGER", 2: "artist INTEGER"},
    "artist": {0: "id INTEGER", 2: "name VARCHAR", 11: "area INTEGER"},
    "artist_alias": {1: "artist INTEGER", 2: "name VARCHAR"},
    "iso_3166_1": {0: "area INTEGER", 1: "country VARCHAR"},
    "l_area_area": {1: "link INTEGER", 2: "parent INTEGER", 3: "child INTEGER"},
    "l_genre_genre": {1: "link INTEGER", 2: "parent INTEGER", 3: "child INTEGER"},
    "link": {0: "id INTEGER", 1: "link_type INTEGER"},
    "l_artist_url": {2: "artist INTEGER", 3: "url INTEGER"},
    "url": {0: "id INTEGER", 2: "url VARCHAR"},
}
# Only lines with this text are kept.
LINE_FILTERS = {"url": "open.spotify.com/artist/"}
