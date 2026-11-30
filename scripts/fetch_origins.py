"""Download where each Jōyō kanji comes from, for the origin notes (scripts/build_origins.py).

Writes scripts/origins/kanjium.json (how each kanji was formed, from Kanjium) and scripts/origins/wiktionary.json: for each kanji (and its older traditional forms), the "Glyph origin" part
of its Wiktionary entry, both as wikitext (from the Wiktionary API) and as plain text where kaikki.org has it.
Wiktionary text is CC BY-SA 4.0, credited in the app.

The file is committed, since the data builds don't need to download it each time; the "Fetch origins" workflow
runs this once a month. Run from the repo root:
    python scripts/fetch_origins.py
"""

import json
import re
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "scripts" / "origins" / "wiktionary.json"
USER_AGENT = "NekkoBuild/1.0 (https://github.com/Spullk/KanjiApp; open data build for a kanji study app)"
API = "https://en.wiktionary.org/w/api.php"
KANJIUM_VARIANTS = "https://raw.githubusercontent.com/mifunetoshiro/kanjium/master/data/source_files/variants.txt"
# Kanjium (CC BY-SA 4.0): how each kanji was formed (picture, idea, meaning + sound) and its sound part.
KANJIUM_KANJI = "https://raw.githubusercontent.com/mifunetoshiro/kanjium/master/data/source_files/kanjidict.txt"
KAIKKI = "https://kaikki.org/dictionary/{0}/kaikki.org-dictionary-{0}.jsonl"
WORD = re.compile(rb'"word": ?"((?:[\xe0-\xef][\x80-\xbf]{2})|(?:[\xf0-\xf4][\x80-\xbf]{3}))"')


def get(url, tries=5):
    for attempt in range(tries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
            with urllib.request.urlopen(req, timeout=180) as r:
                return r.read()
        except OSError as e:
            if attempt == tries - 1:
                raise
            print(f"  {e}, trying again")
            time.sleep(2 ** attempt * 3)


def characters():
    joyo = list(json.loads((ROOT / "data" / "kanji.json").read_text(encoding="utf-8")))
    chars = dict.fromkeys(joyo)
    # Older (traditional) forms: Wiktionary often explains the old form and only points to it from the new one.
    for line in get(KANJIUM_VARIANTS).decode("utf-8").splitlines():
        f = line.split("\t")
        if f[0] in chars and len(f) > 1:
            for t in re.split(r"[,、]", f[1]):
                t = t.strip()
                if t and len(t) == 1:
                    chars[t] = None
    return list(chars)


def glyph_sections(text):
    """The "Glyph origin" sections of a page, as {language: wikitext}."""
    out, lang, grab, level = {}, None, None, 0
    for line in text.splitlines():
        m = re.match(r"^(=+)\s*(.*?)\s*\1\s*$", line)
        if m:
            depth = len(m.group(1))
            if depth == 2:
                lang = m.group(2)
            if grab is not None and depth <= level:
                grab = None
            if m.group(2).lower().startswith("glyph origin"):
                grab, level = lang, depth
                out.setdefault(lang, "")
            continue
        if grab is not None:
            out[grab] += line + "\n"
    return {k: v.strip() for k, v in out.items() if v.strip()}


def from_api(chars):
    found = {}
    for i in range(0, len(chars), 50):
        batch = chars[i : i + 50]
        q = urllib.parse.urlencode(
            {
                "action": "query",
                "format": "json",
                "formatversion": "2",
                "prop": "revisions",
                "rvprop": "content",
                "rvslots": "main",
                "titles": "|".join(batch),
            }
        )
        data = json.loads(get(f"{API}?{q}"))
        for page in data["query"]["pages"]:
            if page.get("missing"):
                continue
            text = page["revisions"][0]["slots"]["main"]["content"]
            found[page["title"]] = glyph_sections(text)
        time.sleep(1)
        print(f"  Wiktionary: {min(i + 50, len(chars))} of {len(chars)}")
    return found


def from_kaikki(chars, lang):
    """Plain-text etymologies from kaikki.org's copy of Wiktionary, streamed (the file is large)."""
    want, out = set(chars), {}
    req = urllib.request.Request(KAIKKI.format(lang), headers={"User-Agent": USER_AGENT})
    try:
        with urllib.request.urlopen(req, timeout=180) as r:
            for raw in r:
                # Only one-character entries matter; skip the rest without parsing them.
                m = WORD.search(raw)
                if not m or m.group(1).decode("utf-8", "ignore") not in want:
                    continue
                try:
                    e = json.loads(raw)
                except ValueError:
                    continue
                w = e.get("word")
                if w in want and e.get("etymology_text"):
                    out.setdefault(w, [])
                    if e["etymology_text"] not in out[w]:
                        out[w].append(e["etymology_text"])
    except OSError as e:
        print(f"  kaikki.org {lang}: {e}; going on without it")
    print(f"  kaikki.org {lang}: {len(out)} characters")
    return out


def fetch_kanjium():
    """scripts/origins/kanjium.json: {kanji: [how it was formed, sound part or ""]}."""
    joyo = json.loads((ROOT / "data" / "kanji.json").read_text(encoding="utf-8"))
    out = {}
    for line in get(KANJIUM_KANJI).decode("utf-8").splitlines():
        f = line.split("\t")
        if len(f) > 5 and f[0] in joyo:
            out[f[0]] = [f[5], f[3] if f[3] != f[0] else ""]
    dest = OUT.parent / "kanjium.json"
    dest.write_text(json.dumps(out, ensure_ascii=False, indent=0, sort_keys=True) + "\n", encoding="utf-8")
    print(f"Kanjium: {len(out)} kanji")


def main():
    fetch_kanjium()
    chars = characters()
    print(f"{len(chars)} characters to look up")
    api = from_api(chars)
    plain = {lang: from_kaikki(chars, lang) for lang in ("Translingual", "Chinese")}
    out = {}
    for c in chars:
        entry = {}
        if api.get(c):
            entry["wiki"] = api[c]
        for lang, got in plain.items():
            if got.get(c):
                entry[lang] = got[c]
        if entry:
            out[c] = entry
    if len(out) < 1500:
        sys.exit(f"Only {len(out)} characters found; keeping the old file")
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(out, ensure_ascii=False, indent=0, sort_keys=True) + "\n", encoding="utf-8")
    print(f"Wrote {OUT.relative_to(ROOT)}: {len(out)} characters")


if __name__ == "__main__":
    main()
