"""Pick the Shuowen Jiezi (說文解字, about 100 AD) entry for each Jōyō kanji, into scripts/origins/shuowen.json.

A one-off: the old dictionary doesn't change. Source: the shuowen.org data (https://github.com/shuowenjiezi/shuowen,
Apache-2.0, commit 6553a35), cloned somewhere and passed as the first argument; Kanjium's variants.txt (CC BY-SA 4.0)
as the second, for older forms of new-style kanji. Run from the repo root:
    python scripts/origins/extract_shuowen.py path/to/shuowen path/to/kanjium/data/source_files/variants.txt

Writes {kanji: [form it's listed under, entry text]}; the English is in shuowen_en.tsv (written by Claude, so the app
marks it as AI-translated).
"""

import glob
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent.parent

# New kanji whose older form the dictionary lists under another character, checked by hand: the older character
# is the same word (年 was written 秊, 花 was 華, 燃 was 然), not just a look-alike.
OLD_FORMS = dict(
    pair
    for pair in (
        "年秊 間閒 春萅 晴夝 島㠀 雪䨮 参曑 農䢉 散㪔 他佗 以㠯 暴㬥 留畱 絶絕 燃然 胸匈 脳匘 暮莫 亡亾 既旣 窮竆 狭陜 "
        "杯桮 盤槃 帽冃 雷靁 柳桺 腕掔 飲㱃 歳歲 呉吳 娯娛 侯矦 坑阬 肯肎 宜宐 享亯 琴珡 姫姬 斑辬 膝厀 遍徧 舗鋪 冗宂 "
        "霧霚 耗秏 累纍 炉鑪 嗅齅 弊獘 磨䃺 埋薶 碁棊 煮䰞 瞬瞚 陣陳 杉檆 畝畮 斥㡿 仙僊 疎疏 掃埽 稚稺 蜂𧖅 軟輭 悩㛴 "
        "抱捊 茶荼 花華 奈柰 阜𨸏 梨棃 猿蝯 鉱磺 針鍼 担儋 暖煖 棒棓 康穅 徒𨑒 額頟 個箇 飼飤 影景 悦說 艶豔 釜鬴 輝煇 "
        "拒歫 靴鞾 憩愒 懸縣 乞气 勾句 咲笑 呪祝 抄鈔 拭飾 駄馱 堆𠂤 袋帒 拍㧗 頻瀕 妖𡝩 抑𢑏 訃赴 概槩 蛍熒 佐左 原邍 "
        "腰要"
    ).split()
)
BOILERPLATE = re.compile(r"凡[^。]{1,3}之屬皆从[^。]{1,3}。")


def main(shuowen_dir, variants_file):
    heads, variants = {}, {}
    for f in sorted(glob.glob(str(Path(shuowen_dir) / "data" / "*.json")), key=lambda p: int(Path(p).stem)):
        d = json.loads(Path(f).read_text(encoding="utf-8"))
        heads.setdefault(d["wordhead"], d)
        for v in d.get("variants") or []:
            variants.setdefault(v["wordhead"], d)
    older = {}
    for line in Path(variants_file).read_text(encoding="utf-8").splitlines():
        f = line.split("\t")
        older[f[0]] = [x.strip() for col in f[1:] for x in re.split(r"[,、]", col.replace("(C)", "")) if len(x.strip()) == 1]
    kanji = json.loads((ROOT / "data" / "kanji.json").read_text(encoding="utf-8"))
    out = {}
    for c in kanji:
        forms = [c, *older.get(c, []), *([OLD_FORMS[c]] if c in OLD_FORMS else [])]
        entry = next((heads[t] for t in forms if t in heads), None) or next((variants[t] for t in forms if t in variants), None)
        if not entry:
            continue
        text = BOILERPLATE.sub("", entry["explanation"]).strip()
        if text:
            out[c] = [entry["wordhead"], text]
    dest = ROOT / "scripts" / "origins" / "shuowen.json"
    dest.write_text(json.dumps(out, ensure_ascii=False, indent=0) + "\n", encoding="utf-8")
    print(f"{len(out)} of {len(kanji)} kanji")


if __name__ == "__main__":
    main(*sys.argv[1:3])
