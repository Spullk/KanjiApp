"""Build data/origins.json: where each kanji comes from, for the origin note on kanji review cards and the
"Old dictionary" section at the end of kanji pages.

Inputs, all committed in scripts/origins/ (refreshed by scripts/fetch_origins.py):
- wiktionary.json: each character's "Glyph origin" from Wiktionary (CC BY-SA 4.0)
- kanjium.json: how each kanji was formed and its sound part, from Kanjium (CC BY-SA 4.0), where Wiktionary has none
- shuowen.json: the Shuowen Jiezi entry (about 100 AD, public domain; shuowen.org data, Apache-2.0)
- shuowen_en.tsv: English for those entries, written by Claude (the app marks it as AI-translated)
plus data/kanji.json, for the parts (KanjiVG), readings and meanings.

Each entry: {t: how it was formed, p: [[part, meaning, 1 if it gives the sound]], s: a short note,
o: the older form the note is about, f: kanji with the same sound part, sw: [form, Shuowen text], en: its English}.
t is "picture", "sign" (an abstract mark, like 上), "idea" (parts that together mean it) or "sound"
(a meaning part plus a sound part). Run after build_data.py:
    python scripts/build_origins.py
"""

import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "scripts" / "origins"

TYPES = [
    (re.compile(r"^(?:A |Originally (?:a )?)?phono-semantic compound", re.I), "sound"),
    (re.compile(r"^(?:An? |Originally (?:an? )?)?ideogrammic compound", re.I), "idea"),
    (re.compile(r"^(?:A |Originally (?:a )?|The )?pictogram", re.I), "picture"),
    (re.compile(r"^(?:An? |Originally (?:an? )?)?ideogram\b", re.I), "sign"),
]
KANJIUM_TYPES = {"Pictograph": "picture", "Ideograph": "sign", "Compound ideograph": "idea", "Phono-semantic compound": "sound"}
# The note points to another character's entry ("Simplified from 學"): use that one, and say so.
POINTER = re.compile(
    r"^(?:Simplified from|Japanese shinjitai(?: form)?(?: of|, simplified from)?|(?:Unorthodox |Ancient )?variant(?: form)? of"
    r"|Variant of|Unorthodox variant of|Ancient simplification of|Abbreviated from|Japanese simplification of|For pronunciation and definitions of \S+ [–-] see)\s*(\S)",
    re.I,
)
CJK = r"[㐀-鿿\U00020000-\U0003134f豈-﫿⺀-⻳]"
LINGUISTICS = re.compile(r"\b(?:OC|MC|Proto-|Baxter|Sagart|Schuessler|STEDT|cognate|Cognate|etymon|Zhengzhang|Starostin)\b|\*")
PINYIN_PAREN = re.compile(r"\s*\([a-zA-Zāáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜü' ,;]+\)")
CJK_PAREN = re.compile(r"\s*\([^()]*(?:OC \*|" + CJK + r"\s*/)[^()]*\)|\s*\((?:" + CJK + r"|\s)+\)")
TYPE_PAREN = re.compile(r"\s*\((?:形聲|會意|象形|指事|形声|会意)[^()]*\)|\s*(?:形聲|會意|象形|指事)\s*\([a-zāáǎàēéěèīíǐìōóǒòūúǔù]+\)")
PART = re.compile(
    r"(?:(semantic|phonetic|abbreviated phonetic|abbreviated semantic|abbreviated)\s+)?(" + CJK + r")(?:\s*\(“([^”]*)”\))?"
)


def load(name):
    p = SRC / name
    return json.loads(p.read_text(encoding="utf-8")) if p.exists() else {}


def katakana(s):
    return "".join(chr(ord(ch) + 0x60) if "ぁ" <= ch <= "ゖ" else ch for ch in s)


LIUSHU = {"p": "Pictogram", "i": "Ideogram", "ic": "Ideogrammic compound", "pc": "Phono-semantic compound", "psc": "Phono-semantic compound"}


def han_compound(args):
    pos = [a for a in args if "=" not in a]
    kv = dict(a.split("=", 1) for a in args if "=" in a)
    bits = []
    for i, ch in enumerate(pos, 1):
        role = {"s": "semantic ", "p": "phonetic "}.get(kv.get(f"c{i}", ""), "")
        t = kv.get(f"t{i}")
        bits.append(f"{role}{ch.strip('*')}" + (f" (“{t}”)" if t else ""))
    return LIUSHU.get(kv.get("ls", ""), "Compound") + ": " + " + ".join(bits)


def render_wikitext(text):
    """Just enough of Wiktionary's templates to read a glyph origin that kaikki.org doesn't have."""
    text = re.sub(r"<ref[^>]*/>|<ref[^>]*>.*?</ref>|<[^>]+>", "", text, flags=re.S)
    text = re.sub(r"\[\[(?:File|Image):[^\]]*\]\]", "", text)

    def template(m):
        name, *args = [a.strip() for a in m.group(1).split("|")]
        if name == "Han simp" and args:
            return f"Simplified from {args[0]}"
        if name == "liushu" and args:
            return LIUSHU.get(args[0], "")
        if name == "Han compound":
            return han_compound(args)
        if name in ("zh-l", "l", "m", "zh-m", "w") and args:
            pos = [a for a in args if "=" not in a]
            word = pos[1] if name in ("l", "m") and len(pos) > 1 else pos[0] if pos else ""
            return word.strip("*")
        return ""

    for _ in range(3):
        text = re.sub(r"\{\{([^{}]*)\}\}", template, text)
    text = re.sub(r"\[\[(?:[^\]|]*\|)?([^\]]*)\]\]", r"\1", text)
    text = re.sub(r"'{2,}", "", text)
    return text.strip()


def glyph(wk, c):
    e = wk.get(c, {})
    texts = e.get("Chinese") or e.get("Translingual") or []
    if texts:
        return texts[0].strip()
    wiki = e.get("wiki", {})
    raw = wiki.get("Chinese") or wiki.get("Translingual") or wiki.get("Japanese") or ""
    return render_wikitext(raw) if raw else ""


def first_paragraph(text):
    """The line that says how the character was formed, else the first line."""
    lines = [l.strip() for l in text.split("\n") if l.strip()]
    for l in lines[:3]:
        if any(rx.search(clean(l)) for rx, _ in TYPES):
            return l
    return lines[0] if lines else ""


def clean(s):
    s = PINYIN_PAREN.sub("", s)
    s = TYPE_PAREN.sub("", s)
    s = CJK_PAREN.sub("", s)
    s = re.sub(r"\s+", " ", s).strip()
    s = re.sub(r"\s+([,.;:])", r"\1", s)
    return s


def sentences(s, limit=150):
    """The first sentence or two, up to about limit characters."""
    parts = re.split(r"(?<=[.!?])\s+(?=[A-Z“\"(])", s)
    out = ""
    for p in parts:
        if LINGUISTICS.search(p):
            break
        if out and len(out) + len(p) > limit:
            break
        out = (out + " " + p).strip()
        if len(out) > limit:
            break
    if len(out) > limit + 60:
        out = out[:limit].rsplit(" ", 1)[0].rstrip(",;:") + "…"
    return out


def parse(text):
    """(type, parts, note) from a Wiktionary glyph origin."""
    head = clean(first_paragraph(text))
    kind = next((k for rx, k in TYPES if rx.search(head)), None)
    parts, note = [], ""
    if kind:
        body = re.sub(r"^[^:–—.]*?(?:compound|pictogram|ideogram)\b[^:–—]*?[:,]?\s*", "", head, count=1, flags=re.I)
        formula, _, rest = re.split(r"\s+[–—]\s+", body, maxsplit=1)[0], None, ""
        pieces = re.split(r"\s+[–—]\s+", body, maxsplit=1)
        formula = pieces[0]
        rest = pieces[1] if len(pieces) > 1 else ""
        # The formula is "X (“meaning”) + Y (“meaning”)" up to the first full stop or clause.
        fm = re.match(r"^((?:[^.;]*?\+[^.;]*?))(?:[.;]|,\s+(?=[a-z])|$)(.*)$", formula)
        if fm and kind in ("idea", "sound"):
            for role, ch, meaning in PART.findall(fm.group(1)):
                parts.append([ch, meaning or "", 1 if role and "phonetic" in role else 0])
            tail = fm.group(2).strip(" ,.;")
            note = rest or tail
        else:
            note = rest or (formula if kind in ("picture", "sign") else "")
        note = note.strip(" .,:;–—")
        if kind == "picture" and note.lower().startswith("of "):
            note = "A picture " + note
        if kind in ("picture", "sign") and note and note[0].islower():
            note = note[0].upper() + note[1:]
    elif not LINGUISTICS.search(head[:80]):
        note = head
    note = sentences(note) if note else ""
    note = re.sub(r"\s*See (?:\S+|there) for (?:more )?(?:details|more)\.?", "", note).strip()
    if re.match(r"(?:However|Indicating|To |Also |And )", note, re.I):
        note = ""
    # Leave out notes that are too short to say anything, too long or scholarly for a card, or broken by the clean-up.
    if (
        len(note) < 15
        or len(note) > 210
        or note.rstrip(".").endswith(":")
        or "(“?”)" in note
        or note.count("“") != note.count("”")
        or note.count("(") != note.count(")")
        or re.match(r"(?:Uncertain|Unclear|Origin unclear)\b", note)
    ):
        note = ""
    if note and not note.endswith((".", "…", "!", "?", "”")):
        note += "."
    if note and note[0].islower():
        note = note[0].upper() + note[1:]
    return kind, parts, note


VARIANTS = {"叱": "𠮟"}
# The kanji Nekko teaches under a rare form, and the everyday form its sources (Wiktionary, Kanjium) describe.
SOURCE_FORM = {v: k for k, v in VARIANTS.items()}


def main():
    kanji = json.loads((ROOT / "data" / "kanji.json").read_text(encoding="utf-8"))
    radicals = json.loads((ROOT / "data" / "radicals.json").read_text(encoding="utf-8"))
    wk, kj, sw = load("wiktionary.json"), load("kanjium.json"), load("shuowen.json")
    en = {}
    for line in (SRC / "shuowen_en.tsv").read_text(encoding="utf-8").splitlines():
        if line and not line.startswith("#"):
            c, text = line.split("\t", 1)
            en[c] = text

    def meaning_of(ch):
        for table in (radicals, kanji):
            if ch in table and table[ch]["meanings"]:
                return table[ch]["meanings"][0]
        return ""

    out = {}
    for c, k in kanji.items():
        src = SOURCE_FORM.get(c, c)
        text, old = glyph(wk, src), None
        # Follow "Simplified from 學" (up to twice) to the entry that explains the character.
        for _ in range(2):
            m = POINTER.match(text) if text else None
            if not m:
                break
            target = m.group(1)
            follow = glyph(wk, target)
            if not follow:
                break
            old, text = target, follow
        kind, parts, note = parse(text) if text else (None, [], "")
        if not kind and src in kj:
            kind = KANJIUM_TYPES.get(kj[src][0])
        entry = {"t": kind or "other"}
        # Parts: Wiktionary's, else KanjiVG's (sound part marked by KanjiVG or Kanjium). A picture or a sign is one
        # drawing, so it gets none: KanjiVG would split it into strokes that have nothing to do with where it comes from.
        if kind in ("picture", "sign"):
            parts = []
        elif not parts:
            sound_part = k["phonetic"] or (kj.get(src, ["", ""])[1] or None)
            parts = [[p["c"], "", 1 if p["c"] == sound_part else 0] for p in k["parts"]]
        for p in parts:
            if not p[1]:
                p[1] = meaning_of(p[0])
        if parts:
            entry["p"] = parts
        if note:
            entry["s"] = note
        if old:
            entry["o"] = old
        out[c] = entry

    # Sound families: kanji sharing a sound part, those that also share a reading first.
    sound_of = {c: next((p[0] for p in e.get("p", []) if p[2]), None) for c, e in out.items()}
    for c, e in out.items():
        if e["t"] != "sound":
            for p in e.get("p", []):
                p[2] = 0
            sound_of[c] = None
    members = {}
    for c, s in sound_of.items():
        if s:
            members.setdefault(s, []).append(c)
    for c, e in out.items():
        s = sound_of[c]
        if not s:
            continue
        on = set(kanji[c]["on"])
        fam = [o for o in members.get(s, []) if o != c]
        if s in kanji and s != c:
            fam.append(s)
        fam.sort(key=lambda o: (not (set(kanji[o]["on"]) & on), kanji[o]["lesson"]))
        if fam:
            e["f"] = fam[:6]
        if s in kanji or s in radicals:
            src = kanji.get(s) or {}
            shared = [r for r in kanji[c]["on"] if r in set(src.get("on", []) + [katakana(r) for r in radicals.get(s, {}).get("readings", [])])]
            if shared:
                e["r"] = shared[0]

    for c, (form, text) in sw.items():
        # The Shuowen writes 叱 where the Jōyō list (and a fresh KANJIDIC) has 𠮟; anything else not taught is skipped.
        k = c if c in out else VARIANTS.get(c, c)
        if k not in out or "本闕" in text:  # not a Nekko kanji, or the entry's text is lost
            continue
        out[k]["sw"] = [form, text]
        if c in en:
            out[k]["en"] = en[c]

    dest = ROOT / "data" / "origins.json"
    dest.write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    counts = {}
    for e in out.values():
        counts[e["t"]] = counts.get(e["t"], 0) + 1
    print(
        f"origins.json: {len(out)} kanji, {sum('s' in e for e in out.values())} with a note, "
        f"{sum('f' in e for e in out.values())} with a sound family, {sum('sw' in e for e in out.values())} in the Shuowen; {counts}"
    )


if __name__ == "__main__":
    main()
