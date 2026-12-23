"""Give every MusicBrainz genre a group from packages/genre/src/groups.json.

Usage: python genre_map.py <dir with the dump tables genre, l_genre_genre and link>

A genre takes the group of its nearest ancestor that is named in groups.json, following
MusicBrainz's subgenre links. Genres that reach no group are listed as "Other".
Hand corrections go in groups.json: name the genre in the group it belongs to.
"""
import json
import sys
from pathlib import Path

SUBGENRE, FUSION, INFLUENCE = "1095", "1096", "1097"
GENRE_DIR = Path(__file__).resolve().parents[2] / "packages" / "genre" / "src"


def rows(path):
    with open(path, encoding="utf-8") as f:
        for line in f:
            yield line.rstrip("\n").split("\t")


def main(folder):
    groups = json.loads((GENRE_DIR / "groups.json").read_text(encoding="utf-8"))
    names = {r[0]: r[2] for r in rows(folder / "genre")}
    kinds = {r[0]: r[1] for r in rows(folder / "link") if r[1] in (SUBGENRE, FUSION, INFLUENCE)}
    parents = {SUBGENRE: {}, FUSION: {}, INFLUENCE: {}}
    for r in rows(folder / "l_genre_genre"):
        if r[1] in kinds:
            parents[kinds[r[1]]].setdefault(names[r[3]], []).append(names[r[2]])

    seeds = {}
    for family in groups["families"]:
        for group, members in family["groups"].items():
            for name in members:
                if name in seeds:
                    sys.exit(f"{name!r} is in two groups: {seeds[name]} and {group}")
                seeds[name] = group
    known = set(names.values())
    unknown = [n for n in seeds if n not in known]
    vague = set(groups["vague"])

    def find(name, kinds_used):
        level, seen = [name], {name}
        while level:
            hits = [seeds[n] for n in level if n in seeds]
            if hits:
                return max(sorted(set(hits)), key=hits.count)
            level = sorted({p for n in level for k in kinds_used for p in parents[k].get(n, [])} - seen - vague)
            seen.update(level)
        return None

    result = {}
    for name in sorted(known - vague):
        result[name] = find(name, [SUBGENRE]) or find(name, [SUBGENRE, FUSION, INFLUENCE]) or "Other"
    out = GENRE_DIR / "genre-map.json"
    out.write_text(json.dumps(result, ensure_ascii=False, indent=0) + "\n", encoding="utf-8")
    other = [n for n, g in result.items() if g == "Other"]
    print(f"{len(result)} genres, {len(other)} in Other, not in MusicBrainz: {unknown}")
    return result, other


if __name__ == "__main__":
    main(Path(sys.argv[1]))
