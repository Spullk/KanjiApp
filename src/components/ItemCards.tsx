import { useEffect, useRef } from "preact/hooks";
import { isJunkWord, useData } from "../data";
import { href } from "../router";
import { allFaces, cardId, dueAt, flushSave, getStore, isAdded, isLeech, itemInfo, setItemInfo, STAGE_LABEL, stageOf, update, useStore, addItem, removeItem, type ItemKind } from "../srs";
import { Chip, Furigana, ReadingText, WordRow } from "./bits";
import { FlagButton } from "./FlagButton";
import { itemHistory, percent } from "../stats";

/** The kanji's readings worth knowing: those that have words, each with its most common word. */
export function MainReadings({ c, max = 3 }: { c: string; max?: number }) {
  const { kanji, words } = useData();
  const readings = kanji[c].readings.filter((r) => r.words.length).slice(0, max);
  return (
    <div class="main-readings">
      {readings.map((r) => {
        const w = words[r.words[0]];
        return (
          <div class="main-reading" key={r.r}>
            <ReadingText r={r.r} />
            <span class={`rtype ${r.type}`}>{r.type === "on" ? "on" : "kun"}</span>
            {w && (
              <a class="mr-example" href={href.word(w.id)}>
                <Furigana segments={w.furigana} highlight={c} link={false} />
              </a>
            )}
          </div>
        );
      })}
    </div>
  );
}

/** What a learn screen shows for an item before it goes into reviews: one full sheet with everything that helps you
 * remember it (layout A, picked by Lucas 2026-11-29): the item and its meaning up top, then what it's made of, its
 * readings, and the words you'll meet it in. */
export function ItemSummary({ kind, k }: { kind: ItemKind; k: string }) {
  const { kanji, radicals, words } = useData();
  if (kind === "radical") {
    const r = radicals[k];
    return (
      <div class="summary sheet">
        <div class="sheet-head">
          <a class="summary-char radical" href={href.radical(k)} lang="ja">{k}</a>
          <div class="summary-body">
            <div class="summary-title">{r.meanings.join(", ") || "Radical"}</div>
            <div class="summary-sub">Radical · in {r.usedIn.length} kanji</div>
          </div>
        </div>
        {r.usedIn.length > 0 && (
          <section class="sheet-sec">
            <h3>Found in</h3>
            <div class="chips small">
              {r.usedIn.slice(0, 8).map((c) => (
                <Chip key={c} c={c} kind="kanji" />
              ))}
            </div>
          </section>
        )}
      </div>
    );
  }
  if (kind === "kanji") {
    const x = kanji[k];
    const comingWords = x.words.filter((id) => words[id]?.lesson && !isJunkWord(words[id])).slice(0, 4);
    return (
      <div class="summary sheet">
        <div class="sheet-head">
          <a class="summary-char kanji" href={href.kanji(k)} lang="ja">{k}</a>
          <div class="summary-body">
            <div class="summary-title">{x.meanings.slice(0, 3).join(", ")}</div>
            <div class="summary-sub">
              Kanji{x.jlpt ? ` · N${x.jlpt}` : ""} · {x.strokes} {x.strokes === 1 ? "stroke" : "strokes"}
            </div>
          </div>
        </div>
        {x.parts.length > 0 && (
          <section class="sheet-sec">
            <h3>Made of</h3>
            <div class="chips small">
              {x.parts.map((p) => (
                <Chip key={p.c} c={p.c} note={p.phonetic ? "sound" : undefined} />
              ))}
            </div>
          </section>
        )}
        <section class="sheet-sec">
          <h3>Readings</h3>
          <MainReadings c={k} />
        </section>
        {comingWords.length > 0 && (
          <section class="sheet-sec">
            <h3>Words you'll learn with it</h3>
            {comingWords.map((id) => (
              <WordRow key={id} id={id} highlight={k} />
            ))}
          </section>
        )}
      </div>
    );
  }
  const w = words[k];
  const inIt = [...new Set([...w.w].filter((c) => kanji[c]))];
  return (
    <div class="summary sheet">
      <div class="sheet-head">
        {/* No furigana here: the reading is only in "How it's read" below (Lucas 2026-11-29). */}
        <a class="summary-char word" href={href.word(k)} lang="ja">
          {w.w}
        </a>
        <div class="summary-body">
          <div class="summary-title">{w.senses[0]?.gloss.slice(0, 3).join(", ")}</div>
          <div class="summary-sub">Word</div>
        </div>
      </div>
      {inIt.length > 0 && (
        <section class="sheet-sec">
          <h3>Kanji in it</h3>
          <div class="chips small">
            {inIt.map((c) => (
              <Chip key={c} c={c} kind="kanji" />
            ))}
          </div>
        </section>
      )}
      {inIt.length > 0 && (
        <section class="sheet-sec">
          <h3>How it's read</h3>
          <ReadingUse id={k} />
        </section>
      )}
    </div>
  );
}

/** "語 read ご (on)" for each kanji in a word. */
export function ReadingUse({ id }: { id: string }) {
  const { words, kanji } = useData();
  const w = words[id];
  return (
    <div class="reading-use">
      {w.furigana
        .filter(([, kana, key]) => kana !== null && key)
        .map(([text, kana, key], i) => (
          <span key={i}>
            <b lang="ja">{text}</b> {kana}
            {key === "*" ? " (special)" : kanji[text]?.on.includes(key!) ? " (on)" : " (kun)"}
          </span>
        ))}
    </div>
  );
}

/** Add-to-reviews button, current stage and your note, for kanji, word and radical pages. */
export function StudyButton({ kind, k }: { kind: ItemKind; k: string }) {
  const store = useStore();
  const data = useData();
  const added = isAdded(store, kind, k);
  const stage = stageOf(store, kind, k);
  const status = itemInfo(store, kind, k)?.status;
  const setStatus = (st?: "known" | "paused") => update((s) => setItemInfo(s, kind, k, { status: st }));
  if (kind === "word" && isJunkWord(data.words[k])) {
    return (
      <div class="study-bar">
        <span class="hint">A dictionary oddity rather than a word to study, so it can't be added to reviews.</span>
      </div>
    );
  }
  return (
    <>
      <div class="study-bar">
        {status === "known" ? (
          <>
            <span class="stage mature">Already known</span>
            <button class="link-button" onClick={() => setStatus(undefined)}>
              Study it after all
            </button>
          </>
        ) : added ? (
          <>
            <span class={`stage ${stage}`}>{status === "paused" ? "Paused" : STAGE_LABEL[stage]}</span>
            {isLeech(store, kind, k) && <span class="stage leech">Leech</span>}
            {!status && <NextDue kind={kind} k={k} />}
            <button class="link-button" onClick={() => setStatus(status ? undefined : "paused")}>
              {status ? "Resume" : "Pause"}
            </button>
            <button class="link-button" onClick={() => update((s) => removeItem(s, kind, k))}>
              Remove
            </button>
          </>
        ) : (
          <>
            <button class="primary" onClick={() => update((s) => void addItem(s, kind, k))}>
              Add to reviews
            </button>
            <button class="link-button" onClick={() => setStatus("known")}>
              I already know this
            </button>
          </>
        )}
      </div>
      <FlagButton key={`${kind}:${k}`} card={`${kind}:${k}`} />
      <HistoryLine kind={kind} k={k} />
      <NoteBox kind={kind} k={k} />
    </>
  );
}

function NoteBox({ kind, k }: { kind: ItemKind; k: string }) {
  const info = itemInfo(useStore(), kind, k);
  const note = info?.note ?? "";
  const synonyms = info?.synonyms ?? [];
  // Saved a moment after you stop typing, when you leave the box, and when the page changes: on a phone,
  // swiping back with the keyboard up can take the box away without it ever losing focus.
  const typed = useRef<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>();
  const save = () => {
    clearTimeout(timer.current);
    const text = typed.current;
    typed.current = null;
    if (text !== null && text !== (itemInfo(getStore(), kind, k)?.note ?? "")) update((s) => setItemInfo(s, kind, k, { note: text }));
  };
  useEffect(() => {
    // Closing the app or switching away mid-note keeps it too.
    const away = (e: Event) => {
      if (e.type === "visibilitychange" && document.visibilityState !== "hidden") return;
      save();
      flushSave();
    };
    document.addEventListener("visibilitychange", away);
    addEventListener("pagehide", away);
    return () => {
      document.removeEventListener("visibilitychange", away);
      removeEventListener("pagehide", away);
      save();
    };
  }, [kind, k]);
  return (
    <div class="note-box">
      <label for={`note-${kind}-${k}`}>Your note</label>
      <textarea
        id={`note-${kind}-${k}`}
        key={`${kind}:${k}`}
        rows={3}
        placeholder="A mnemonic, a reminder, anything that helps."
        defaultValue={note}
        onInput={(e) => {
          typed.current = (e.target as HTMLTextAreaElement).value;
          clearTimeout(timer.current);
          timer.current = setTimeout(save, 800);
        }}
        onBlur={save}
      />
      {synonyms.length > 0 && (
        <div class="synonyms">
          Also accepted when typing:
          {synonyms.map((w) => (
            <button
              key={w}
              class="synonym"
              title="Stop accepting this"
              onClick={() => update((s) => setItemInfo(s, kind, k, { synonyms: synonyms.filter((x) => x !== w) }))}
            >
              {w} ×
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function HistoryLine({ kind, k }: { kind: ItemKind; k: string }) {
  const h = itemHistory(useStore().log, `${kind}:${k}`);
  if (!h.total) return null;
  return (
    <p class="hint history-line">
      {h.total} {h.total === 1 ? "answer" : "answers"} so far, {percent(h)} right
    </p>
  );
}

function NextDue({ kind, k }: { kind: ItemKind; k: string }) {
  const due = Math.min(
    ...allFaces(kind).map((f) => {
      const c = getStore().cards[cardId(kind, k, f)];
      return c ? dueAt(c) : Infinity;
    }),
  );
  if (!isFinite(due)) return null;
  return <span class="next-due">{due <= Date.now() ? "Due now" : `Next review ${relTime(due)}`}</span>;
}

export function relTime(t: number, now = Date.now()): string {
  const m = Math.round((t - now) / 60000);
  if (m < 1) return "now";
  if (m < 60) return `in ${m} min`;
  const h = Math.round(m / 60);
  if (h < 24) return `in ${h} h`;
  const d = Math.round(h / 24);
  if (d < 45) return `in ${d} d`;
  const mo = Math.round(d / 30);
  return mo < 12 ? `in ${mo} mo` : `in ${(d / 365).toFixed(1)} y`;
}

/** Short interval label for answer buttons: 1m, 10m, 3d, 2mo. */
export function shortInterval(t: number, now = Date.now()): string {
  return relTime(t, now).replace(/^in /, "").replace(" min", "m").replace(" h", "h").replace(" d", "d").replace(" mo", "mo").replace(" y", "y");
}
