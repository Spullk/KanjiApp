// What each kind of review card asks and shows. A new card type (listening, English → Japanese…) is a new
// entry here plus its face in FACES (srs.ts); the review screen picks it up without changes.

import type { ComponentChildren } from "preact";
import { useEffect, useState } from "preact/hooks";
import { playWord, speak } from "./audio";
import { PitchAccent } from "./components/Pitch";
import { isKanaWord, mainSenses, useData, type Data, type Sentence } from "./data";
import { href } from "./router";
import { cardId, getStore, parseCardId, useStore, type Face, type ItemKind, type Store } from "./srs";
import { cloze, exampleFor, spoken } from "./grammar";
import { furiganaRule } from "./reading";
import { FONT_WAIT_MS, fontFor, fontState, loadFont } from "./fonts";
import { alignFurigana, Furigana, RobotIcon, Romaji, WordSpeak } from "./components/bits";
import { MainReadings, ReadingUse } from "./components/ItemCards";
import { OriginNote } from "./components/Origin";
import { loadOrigins } from "./origins";
import { readingForms } from "./answers";
import { examplesFor, knowledgeOf, newCount } from "./examples";

/** One thing to type in typed-answer mode, and every answer that counts. */
export type Ask = {
  label: "Meaning" | "Reading" | "Gap";
  kana: boolean;
  answers(data: Data, key: string): string[];
  placeholder?: string;
  /** Not asked for this item (the reading of a word written in kana). */
  skip?(data: Data, key: string): boolean;
};

const meaning = (get: (data: Data, key: string) => string[]): Ask => ({ label: "Meaning", kana: false, answers: get });
const reading = (get: (data: Data, key: string) => string[]): Ask => ({ label: "Reading", kana: true, answers: get });
/** A word's reading, which a word written in kana doesn't need asking. */
const wordReading: Ask = { ...reading((data, key) => [data.words[key].r]), skip: (data, key) => isKanaWord(data.words[key]) };

export type CardType = {
  /** The question above the card, e.g. "Kanji · meaning?". */
  prompt: string;
  /** For words written in kana, when it differs ("Word · meaning?"). */
  kanaPrompt?: string;
  /** How the front is set: a big character, a word, English text, or a sentence. */
  frontStyle?: "char" | "word" | "english" | "sentence";
  /** What's shown before answering. */
  front(data: Data, key: string): ComponentChildren;
  /** The answer. */
  back(data: Data, key: string): ComponentChildren;
  /** The item's full page. */
  link(key: string): string;
  /** What to type, in order, when answering by typing. */
  asks: Ask[];
};

const char = (_: Data, key: string) => key;
const word = (data: Data, key: string) => data.words[key].w;

/** The word with furigana, its recording and its everyday meanings. */
function wordBack(data: Data, key: string, use = true) {
  const w = data.words[key];
  return (
    <>
      <div class="answer-word" lang="ja">
        <Furigana segments={w.furigana} link={false} /> <WordSpeak w={w} />
      </div>
      <div class="answer-pitch">
        <PitchAccent w={w} />
      </div>
      <Romaji kana={w.r} />
      <div class="answer-main">{mainSenses(w).map((s) => s.gloss.slice(0, 3).join(", ")).join("; ")}</div>
      {use && <ReadingUse id={key} />}
    </>
  );
}

/** A grammar example with its gap empty, or filled in and highlighted once answered. */
function GrammarGap({ id, filled, face = "cloze" }: { id: string; filled?: boolean; face?: "cloze" | "hear" }) {
  const data = useData();
  const store = useStore();
  const g = data.grammar[id];
  const c = cloze(exampleFor(store, g, face));
  const hide = furiganaRule(store, data);
  return (
    <>
      <div class="cloze" lang="ja">
        <Furigana segments={c.before} link={false} hide={hide} reveal />
        {filled ? (
          <b class="cloze-gap filled">
            <Furigana segments={c.gap} link={false} />
          </b>
        ) : (
          <span class="cloze-gap">?</span>
        )}
        <Furigana segments={c.after} link={false} hide={hide} reveal />
      </div>
      {(face === "cloze" || filled) && <div class="cloze-en">{c.en}</div>}
    </>
  );
}

/** A grammar example read out by the computer voice as soon as the card appears (the examples are written for
 * Nekko, so nobody has recorded them), with a button to hear it again, above the sentence with its gap. */
function GrammarHear({ id }: { id: string }) {
  const data = useData();
  const store = useStore();
  const text = spoken(exampleFor(store, data.grammar[id], "hear"));
  useEffect(() => speak(text), [text]);
  return (
    <>
      <button class="listen-button small" onClick={() => speak(text)} aria-label="Play again (computer voice)" title="Play again (computer voice)">
        <RobotIcon />
      </button>
      <GrammarGap id={id} face="hear" />
    </>
  );
}

/** One of the word's example sentences you can read (at most one other word you don't know), a different one of
 * the easiest few at each review. When none is that easy, its first sentence anyway, and the word alone if it has
 * no sentence at all. */
export function contextSentence(store: Store, data: Data, key: string): Sentence {
  const list = examplesFor(data, knowledgeOf(store, data), key, 3);
  const easiest = list.filter((e) => newCount(e) === newCount(list[0]));
  const reps = store.cards[cardId("word", key, "context")]?.reps ?? 0;
  if (easiest.length) return data.sentences[easiest[reps % easiest.length].id];
  const w = data.words[key];
  const own = w.sentences[0] && data.sentences[w.sentences[0]];
  return own || { ja: w.w, en: "", links: [[0, w.w.length, key]] };
}

/** The sentence with the word marked; its reading shows only once answered. Other words keep the furigana you need. */
function Context({ id, filled }: { id: string; filled?: boolean }) {
  const data = useData();
  const store = useStore();
  const s = contextSentence(store, data, id);
  const parts: ComponentChildren[] = [];
  let pos = 0;
  for (const [start, len, wid] of s.links) {
    if (start < pos) continue;
    if (start > pos) parts.push(s.ja.slice(pos, start));
    const text = s.ja.slice(start, start + len);
    const segs = data.words[wid] && alignFurigana(text, data.words[wid].furigana);
    if (wid === id) {
      parts.push(
        <b key={start} class="cloze-gap filled">
          {filled && segs ? <Furigana segments={segs} link={false} /> : text}
        </b>,
      );
    } else parts.push(segs ? <Furigana key={start} segments={segs} link={false} hide={furiganaRule(store, data, wid)} reveal /> : text);
    pos = start + len;
  }
  parts.push(s.ja.slice(pos));
  return (
    <>
      <div class="cloze" lang="ja">
        {parts}
      </div>
      {filled && s.en && <div class="cloze-en">{s.en}</div>}
    </>
  );
}

/** Plays the word as soon as the card appears, with a button to hear it again. */
function Listen({ id }: { id: string }) {
  const w = useData().words[id];
  useEffect(() => playWord(w), [id]);
  return (
    <button class="listen-button" onClick={() => playWord(w)} aria-label="Play again">
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M4 9v6h4l5 4V5L8 9H4z" />
        <path d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" fill="none" />
      </svg>
    </button>
  );
}

export const CARD_TYPES: Partial<Record<`${ItemKind}:${Face}`, CardType>> = {
  "radical:meaning": {
    prompt: "Radical · name?",
    front: char,
    back: (data, key) => <div class="answer-main">{data.radicals[key].meanings.join(", ") || "(no name)"}</div>,
    link: href.radical,
    asks: [meaning((data, key) => data.radicals[key].meanings)],
  },
  "kanji:meaning": {
    prompt: "Kanji · meaning?",
    front: char,
    back: (data, key) => (
      <>
        <div class="answer-main">{data.kanji[key].meanings.slice(0, 4).join(", ")}</div>
        <MainReadings c={key} max={2} />
        <OriginNote c={key} />
      </>
    ),
    link: href.kanji,
    asks: [meaning((data, key) => data.kanji[key].meanings)],
  },
  "kanji:reading": {
    prompt: "Kanji · readings?",
    front: char,
    back: (data, key) => (
      <>
        <MainReadings c={key} max={4} />
        <div class="answer-sub">{data.kanji[key].meanings.slice(0, 3).join(", ")}</div>
        <OriginNote c={key} />
      </>
    ),
    link: href.kanji,
    asks: [
      reading((data, key) => {
        const k = data.kanji[key];
        return [...k.readings.map((r) => r.r), ...k.on, ...k.kun].flatMap(readingForms);
      }),
    ],
  },
  "kanji:both": {
    prompt: "Kanji · meaning and reading?",
    front: char,
    back: (data, key) => (
      <>
        <div class="answer-main">{data.kanji[key].meanings.slice(0, 4).join(", ")}</div>
        <MainReadings c={key} max={4} />
        <OriginNote c={key} />
      </>
    ),
    link: href.kanji,
    asks: [
      meaning((data, key) => data.kanji[key].meanings),
      reading((data, key) => {
        const k = data.kanji[key];
        return [...k.readings.map((r) => r.r), ...k.on, ...k.kun].flatMap(readingForms);
      }),
    ],
  },
  "word:word": {
    prompt: "Word · reading and meaning?",
    kanaPrompt: "Word · meaning?",
    front: word,
    back: (data, key) => wordBack(data, key),
    link: href.word,
    asks: [wordReading, meaning((data, key) => data.words[key].senses.flatMap((s) => s.gloss))],
  },
  "word:recall": {
    prompt: "English → Japanese · which word?",
    frontStyle: "english",
    front: (data, key) => data.words[key].senses[0].gloss.slice(0, 3).join(", "),
    back: (data, key) => wordBack(data, key),
    link: href.word,
    asks: [reading((data, key) => [data.words[key].r])],
  },
  "grammar:cloze": {
    prompt: "Grammar · fill the gap",
    frontStyle: "sentence",
    front: (_, key) => <GrammarGap id={key} />,
    back: (data, key) => (
      <>
        <GrammarGap id={key} filled />
        <div class="answer-sub">{data.grammar[key].title}</div>
      </>
    ),
    link: href.grammarPoint,
    asks: [
      {
        label: "Gap",
        kana: true,
        placeholder: "What goes in the gap?",
        answers: (data, key) => cloze(exampleFor(getStore(), data.grammar[key])).answers,
      },
    ],
  },
  "grammar:hear": {
    prompt: "Grammar · listen and fill the gap",
    frontStyle: "sentence",
    front: (_, key) => <GrammarHear id={key} />,
    back: (data, key) => (
      <>
        <GrammarGap id={key} face="hear" filled />
        <div class="answer-sub">{data.grammar[key].title}</div>
      </>
    ),
    link: href.grammarPoint,
    asks: [
      {
        label: "Gap",
        kana: true,
        placeholder: "What did you hear in the gap?",
        answers: (data, key) => cloze(exampleFor(getStore(), data.grammar[key], "hear")).answers,
      },
    ],
  },
  "word:context": {
    prompt: "Word in a sentence · reading and meaning?",
    kanaPrompt: "Word in a sentence · meaning?",
    frontStyle: "sentence",
    front: (_, key) => <Context id={key} />,
    back: (data, key) => (
      <>
        <Context id={key} filled />
        {wordBack(data, key, false)}
      </>
    ),
    link: href.word,
    asks: [wordReading, meaning((data, key) => data.words[key].senses.flatMap((s) => s.gloss))],
  },
  "word:listen": {
    prompt: "Listening · what does it mean?",
    front: (_, key) => <Listen id={key} />,
    back: (data, key) => wordBack(data, key, false),
    link: href.word,
    asks: [meaning((data, key) => data.words[key].senses.flatMap((s) => s.gloss))],
  },
};

export function cardType(id: string): CardType {
  const { kind, face } = parseCardId(id);
  const t = CARD_TYPES[`${kind}:${face}`];
  if (!t) throw new Error(`No card type for ${id}`);
  return t;
}

/** The review font for a card and the text drawn in it, if the card shows its kanji or word in one. */
function cardFont(data: Data, id: string, on: boolean | undefined): { font: string; text: string } | undefined {
  if (!on) return undefined;
  const { kind, key, face } = parseCardId(id);
  const t = CARD_TYPES[`${kind}:${face}`];
  if (!t || kind === "radical" || (t.front !== char && t.front !== word)) return undefined;
  const font = fontFor(id);
  return font ? { font, text: t.front(data, key) as string } : undefined;
}

/** Starts the fonts for the next few cards downloading, so each is ready by the time its card comes up. */
export function usePreloadFonts(ids: string[]) {
  const data = useData();
  const on = useStore().settings.fonts;
  const upcoming = ids.slice(0, 5).join("\n");
  useEffect(() => {
    if (!on) return;
    for (const id of upcoming.split("\n")) {
      const f = id && cardFont(data, id, on);
      if (f) void loadFont(f.font, f.text);
    }
  }, [upcoming, on]);
}

/**
 * The font to draw a card's front in: the review font once it has loaded, nothing (the usual font) if it can't be
 * had in time, and `hidden` while it's still coming, so the card never shows one font and then jumps to another.
 */
function useCardFont(data: Data, id: string, on: boolean | undefined): { font?: string; hidden: boolean } {
  const f = cardFont(data, id, on);
  const state = f && fontState(f.font, f.text);
  const [, rerender] = useState(0);
  const [gaveUp, setGaveUp] = useState<string>();
  useEffect(() => {
    if (!f || state !== undefined) return;
    let live = true;
    const timer = setTimeout(() => live && setGaveUp(id), FONT_WAIT_MS);
    loadFont(f.font, f.text).then(() => live && rerender((n) => n + 1));
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [id, f?.font, state]);
  if (!f || state === false || gaveUp === id) return { hidden: false };
  return state ? { font: f.font, hidden: false } : { hidden: true };
}

export function CardFront({ id }: { id: string }) {
  const data = useData();
  const { kind, key } = parseCardId(id);
  // Fetch the origin notes while the question is up, so the answer side has them.
  if (kind === "kanji") loadOrigins();
  const t = cardType(id);
  const style = t.frontStyle ?? (kind === "word" ? "word" : "char");
  const { font, hidden } = useCardFont(data, id, useStore().settings.fonts);
  return (
    <div class={`card-front ${kind}`}>
      <div class="card-prompt">{kind === "word" && t.kanaPrompt && isKanaWord(data.words[key]) ? t.kanaPrompt : t.prompt}</div>
      {t.frontStyle === "english" ? (
        <div class="card-english">{t.front(data, key)}</div>
      ) : t.frontStyle === "sentence" ? (
        <div class="card-sentence">{t.front(data, key)}</div>
      ) : (
        <div
          class={style === "word" ? "card-word" : "card-char"}
          lang="ja"
          style={{ fontFamily: font ? `"${font}", var(--ja-font)` : undefined, visibility: hidden ? "hidden" : undefined }}
        >
          {t.front(data, key)}
        </div>
      )}
    </div>
  );
}

export function CardBack({ id, note }: { id: string; note?: string }) {
  const data = useData();
  const { key } = parseCardId(id);
  const t = cardType(id);
  return (
    <div class="card-back">
      {t.back(data, key)}
      {note && <div class="card-note">{note}</div>}
      <a class="more" href={t.link(key)}>
        Open full page
      </a>
    </div>
  );
}
