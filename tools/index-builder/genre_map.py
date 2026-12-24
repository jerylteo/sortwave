"""Give every MusicBrainz genre a group from packages/genre/src/groups.json.

Usage: python genre_map.py <dir filled by fetch.py>

A genre takes the group of its nearest ancestor that is named in groups.json, following
MusicBrainz's subgenre links. Genres that reach no group are listed as "Other".
Hand corrections go in groups.json: name the genre in the group it belongs to.

Also writes genre-parents.json: the genre that each subgenre sits under inside its group.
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


def nearest_parents(group_of, parents):
    """Keep one parent for each genre: the most specific one in the same group."""
    inside = {n: {p for p in parents.get(n, []) if group_of.get(p) == g and p != n} for n, g in group_of.items()}

    def above(name):
        found, todo = set(), list(inside[name])
        while todo:
            parent = todo.pop()
            if parent not in found:
                found.add(parent)
                todo.extend(inside[parent])
        return found

    ancestors = {n: above(n) for n in inside}
    # A genre that is its own ancestor would make a loop, so it gets no parent.
    return {n: max(sorted(ps), key=lambda p: len(ancestors[p])) for n, ps in sorted(inside.items()) if ps and n not in ancestors[n]}


def main(folder):
    groups = json.loads((GENRE_DIR / "groups.json").read_text(encoding="utf-8"))
    names = dict(rows(folder / "genre"))
    kinds = {link: kind for link, kind in rows(folder / "link") if kind in (SUBGENRE, FUSION, INFLUENCE)}
    parents = {SUBGENRE: {}, FUSION: {}, INFLUENCE: {}}
    for link, parent, child in rows(folder / "l_genre_genre"):
        if link in kinds:
            parents[kinds[link]].setdefault(names[child], []).append(names[parent])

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
    tree = nearest_parents(result, parents[SUBGENRE])
    (GENRE_DIR / "genre-parents.json").write_text(json.dumps(tree, ensure_ascii=False, indent=0) + "\n", encoding="utf-8")
    other = [n for n, g in result.items() if g == "Other"]
    print(f"{len(result)} genres, {len(other)} in Other, not in MusicBrainz: {unknown}")
    return result, other


if __name__ == "__main__":
    main(Path(sys.argv[1]))
