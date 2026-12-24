"""Turn a MusicBrainz dump into one genre index file.

Usage: python build.py <dir filled by fetch.py> <output .bin>

Output, one entry per line after a JSON header:
  I<ISRC><level><genre codes>
  A<Spotify artist ID><level><genre codes>
  N<normalised artist name><TAB><level><genre codes>
  P<Spotify artist ID><country>
  C<ISRC><countries>, only when the P lines of the song's artists do not already say it
Countries are 2-letter ISO 3166-1 codes of where MusicBrainz places the artist.
Levels: t = track, a = album, r = artist, i = inferred from the artist's other songs and albums.
Each genre code is 2 base-62 digits, an index into the header's "genres" list.

Genre tags are MusicBrainz supplementary data, CC BY-NC-SA 3.0. So is this output.
"""
import gzip
import json
import sys
import tempfile
import unicodedata
from pathlib import Path

import duckdb

from tables import TABLES

B62 = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ"
COMPILATION = 1  # release_group_secondary_type.id
MIN_VOTE_SHARE = 0.67
MAX_GENRES = 3
MIN_ISRCS = 5_000_000  # fewer means that something went wrong
SUBGENRE_LINK = 1095  # link_type.id
AREA_PART_LINK = 356  # link_type.id
NOT_COUNTRIES = ("XE", "XW")  # MusicBrainz codes for Europe and worldwide

# Too vague to sort by. When a track has only these, a more specific subgenre from the next level is used.
GROUPS = Path(__file__).resolve().parents[2] / "packages" / "genre" / "src" / "groups.json"
VAGUE = tuple(json.loads(GROUPS.read_text(encoding="utf-8"))["vague"])


def load(db, folder, table, columns):
    types = dict(spec.split() for spec in columns.values())
    db.execute(
        f"""CREATE TABLE "{table}" AS SELECT * FROM read_csv('{folder / table}', delim='\t', quote='', escape='',
            header=false, nullstr='\\N', auto_detect=false, columns={types})"""
    )


def top_genres(db, name, source):
    """Sum votes per key and genre, then keep the genres close to the most voted one."""
    db.execute(
        f"""CREATE TABLE {name} AS
        WITH votes AS (SELECT key, genre, sum(votes) AS v FROM ({source}) WHERE votes > 0 GROUP BY ALL),
        ranked AS (SELECT *, max(v) OVER (PARTITION BY key) AS best,
                   row_number() OVER (PARTITION BY key ORDER BY v DESC, genre) AS rank FROM votes)
        SELECT key, list(genre ORDER BY v DESC, genre) AS genres FROM ranked
        WHERE v >= {MIN_VOTE_SHARE} * best AND rank <= {MAX_GENRES} GROUP BY key"""
    )


def normalise(name):
    """Letters and digits only, lower case. packages/genre/src/file.ts does the same."""
    text = unicodedata.normalize("NFKC", name).lower()
    return "".join(ch for ch in text if unicodedata.category(ch)[0] in "LN")


def main(folder, out):
    with tempfile.TemporaryDirectory(dir=folder) as scratch:
        # On disk, so that it also fits a machine with 8 GB of memory.
        with duckdb.connect(f"{scratch}/build.duckdb", config={"memory_limit": "4GB"}) as db:
            build(db, folder, out)


def build(db, folder, out):
    db.execute("SET preserve_insertion_order = false")
    for table, columns in TABLES.items():
        load(db, folder, table, columns)

    db.execute(
        """CREATE TABLE genre_tag AS
        SELECT tag.id AS tag, genre.id AS genre FROM tag JOIN genre ON lower(genre.name) = lower(tag.name);
        CREATE TABLE code AS SELECT DISTINCT upper(isrc) AS isrc, recording FROM isrc;"""
    )
    top_genres(db, "by_track", """
        SELECT code.isrc AS key, genre, votes FROM code
        JOIN recording_tag t ON t.entity = code.recording JOIN genre_tag USING (tag)""")
    # Compilations are left out: their tags describe the compilation, not the track.
    top_genres(db, "by_album", f"""
        SELECT a.isrc AS key, genre, votes FROM (
            SELECT DISTINCT code.isrc, release.release_group FROM code
            JOIN track ON track.recording = code.recording
            JOIN medium ON medium.id = track.medium
            JOIN release ON release.id = medium.release
            WHERE release.release_group NOT IN (
                SELECT release_group FROM release_group_secondary_type_join WHERE secondary_type = {COMPILATION})
        ) a JOIN release_group_tag t ON t.entity = a.release_group JOIN genre_tag USING (tag)""")
    top_genres(db, "artist_tagged", """
        SELECT t.entity AS key, genre, votes FROM artist_tag t JOIN genre_tag USING (tag)""")
    db.execute(
        f"""CREATE TABLE inferred_vote AS SELECT artist AS key, genre, sum(votes) AS votes FROM (
        SELECT credit.artist, genre, votes FROM recording_tag t
        JOIN recording ON recording.id = t.entity
        JOIN artist_credit_name credit ON credit.artist_credit = recording.artist_credit
        JOIN genre_tag USING (tag)
        UNION ALL
        SELECT credit.artist, genre, votes FROM release_group_tag t
        JOIN release_group g ON g.id = t.entity
        JOIN artist_credit_name credit ON credit.artist_credit = g.artist_credit
        JOIN genre_tag USING (tag)
        WHERE g.id NOT IN (
            SELECT release_group FROM release_group_secondary_type_join WHERE secondary_type = {COMPILATION})
        ) WHERE votes > 0 GROUP BY ALL"""
    )
    top_genres(db, "artist_inferred", "SELECT key, genre, votes FROM inferred_vote")
    db.execute(
        """CREATE TABLE artist_genre AS SELECT key AS artist, 'r' AS level, genres FROM artist_tagged
        UNION ALL SELECT key, 'i', genres FROM artist_inferred WHERE key NOT IN (SELECT key FROM artist_tagged);
        CREATE TABLE code_artist AS SELECT DISTINCT code.isrc, credit.artist FROM code
            JOIN recording ON recording.id = code.recording
            JOIN artist_credit_name credit ON credit.artist_credit = recording.artist_credit"""
    )
    top_genres(db, "by_artist", """
        SELECT a.isrc AS key, genre, votes FROM code_artist a
        JOIN artist_tag t ON t.entity = a.artist JOIN genre_tag USING (tag)""")
    top_genres(db, "by_inferred", """
        SELECT a.isrc AS key, genre, votes FROM code_artist a JOIN inferred_vote v ON v.key = a.artist""")

    vague = [g for (g,) in db.execute(f"SELECT id FROM genre WHERE name IN {VAGUE}").fetchall()]
    subgenres = [g for (g,) in db.execute(
        f"""WITH RECURSIVE tree(genre) AS (
            SELECT unnest({vague}) UNION
            SELECT child FROM tree JOIN l_genre_genre g ON g.parent = tree.genre JOIN link ON link.id = g.link
            WHERE link_type = {SUBGENRE_LINK})
        SELECT genre FROM tree"""
    ).fetchall() if g not in vague]
    db.execute(
        f"""CREATE TABLE candidate AS
            SELECT key, 1 AS rank, 't' AS level, genres FROM by_track UNION ALL
            SELECT key, 2, 'a', genres FROM by_album UNION ALL
            SELECT key, 3, 'r', genres FROM by_artist UNION ALL
            SELECT key, 4, 'i', genres FROM by_inferred;
        CREATE TABLE best AS SELECT key, arg_min(level, rank) AS level, arg_min(genres, rank) AS genres, min(rank) AS rank
            FROM candidate GROUP BY key;
        CREATE TABLE refined AS
            WITH specific AS (
                SELECT c.key, c.rank, c.level, list_filter(c.genres, lambda g: list_contains({subgenres}, g)) AS genres
                FROM candidate c JOIN best b ON b.key = c.key AND c.rank > b.rank
                WHERE list_has_all({vague}, b.genres))
            SELECT key, arg_min(level, rank) AS level, arg_min(genres, rank) AS genres
            FROM specific WHERE len(genres) > 0 GROUP BY key"""
    )

    genres = db.execute("SELECT id, name FROM genre ORDER BY id").fetchall()
    codes = {g: B62[i // 62] + B62[i % 62] for i, (g, _) in enumerate(genres)}
    encode = lambda ids: "".join(codes[g] for g in ids)

    # An artist's area can be a city, so go up to the closest area that has a country code.
    db.execute(
        f"""CREATE TABLE area_country AS
        WITH RECURSIVE up(area, above, steps) AS (
            SELECT area, area, 0 FROM (SELECT DISTINCT area FROM artist WHERE area IS NOT NULL)
            UNION
            SELECT up.area, l.parent, steps + 1 FROM up JOIN l_area_area l ON l.child = up.above
            JOIN link ON link.id = l.link AND link_type = {AREA_PART_LINK}
            WHERE steps < 8 AND up.above NOT IN (SELECT area FROM iso_3166_1))
        SELECT up.area, arg_min(country, (steps, country)) AS country
        FROM up JOIN iso_3166_1 iso ON iso.area = up.above WHERE country NOT IN {NOT_COUNTRIES} GROUP BY up.area;
        CREATE TABLE artist_country AS SELECT artist.id AS artist, country FROM artist JOIN area_country USING (area)"""
    )

    spotify_link = r"""SELECT DISTINCT regexp_extract(url.url, 'open\.spotify\.com/artist/([A-Za-z0-9]{22})', 1) AS id,
        link.artist FROM url JOIN l_artist_url link ON link.url = url.id"""
    artists = db.execute(
        f"""SELECT id, arg_max(level, (level, -artist)), arg_max(genres, (level, -artist)) FROM ({spotify_link}) JOIN artist_genre USING (artist)
        WHERE id <> '' GROUP BY id ORDER BY id"""
    ).fetchall()

    homes = db.execute(
        f"""SELECT id, arg_min(country, artist) FROM ({spotify_link}) JOIN artist_country USING (artist)
        WHERE id <> '' GROUP BY id ORDER BY id"""
    ).fetchall()
    code_homes = db.execute(
        f"""SELECT isrc, string_agg(DISTINCT country, '' ORDER BY country) FROM code_artist JOIN artist_country USING (artist)
        WHERE artist NOT IN (SELECT artist FROM ({spotify_link}) WHERE id <> '') GROUP BY isrc ORDER BY isrc"""
    ).fetchall()

    # Names are a last resort. Skip names shared by several artists, and artists already linked to a Spotify ID:
    # a different Spotify artist with that name is someone else.
    owner = {}
    for artist, name in db.execute(
        "SELECT id, name FROM artist UNION SELECT artist, name FROM artist_alias"
    ).fetchall():
        key = normalise(name)
        if len(key) >= 3 or any(ord(ch) > 0x2E7F for ch in key):
            owner[key] = artist if owner.get(key, artist) == artist else None
    linked = {a for (a,) in db.execute(f"SELECT DISTINCT artist FROM ({spotify_link}) WHERE id <> ''").fetchall()}
    known = {a: (level, g) for a, level, g in db.execute("SELECT artist, level, genres FROM artist_genre").fetchall()}
    names = sorted((k, *known[a]) for k, a in owner.items() if a in known and a not in linked)

    header = {"licence": "CC BY-NC-SA 3.0, genre data from MusicBrainz", "genres": [n for _, n in genres], "countries": True}
    levels = dict.fromkeys("tari", 0)
    with gzip.open(out, "wt", encoding="utf-8", newline="\n") as f:
        f.write(json.dumps(header, ensure_ascii=False) + "\n")
        rows = db.execute(
            """SELECT b.key, coalesce(r.level, b.level), coalesce(r.genres, b.genres)
            FROM best b LEFT JOIN refined r USING (key) ORDER BY b.key"""
        )
        while batch := rows.fetchmany(100_000):
            for isrc, level, g in batch:
                levels[level] += 1
                f.write(f"I{isrc}{level}{encode(g)}\n")
        f.writelines(f"A{artist}{level}{encode(g)}\n" for artist, level, g in artists)
        f.writelines(f"N{name}\t{level}{encode(g)}\n" for name, level, g in names)
        f.writelines(f"P{artist}{country}\n" for artist, country in homes)
        f.writelines(f"C{isrc}{countries}\n" for isrc, countries in code_homes)
    total = sum(levels.values())
    print(f"{total} ISRCs {levels}, {len(artists)} Spotify artists, {len(names)} artist names, "
          f"countries for {len(homes)} artists and {len(code_homes)} more ISRCs, {Path(out).stat().st_size / 1e6:.0f} MB")
    if total < MIN_ISRCS:
        sys.exit(f"Expected at least {MIN_ISRCS} ISRCs")


if __name__ == "__main__":
    main(Path(sys.argv[1]), sys.argv[2])
