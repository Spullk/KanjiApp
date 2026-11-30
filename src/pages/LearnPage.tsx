import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { useSwipe } from "../components/useSwipe";
import { useData } from "../data";
import { href } from "../router";
import {
  addItem,
  getStore,
  isAdded,
  newLeftToday,
  nextToLearn,
  startOfDay,
  update,
  useStore,
  type ItemKind,
} from "../srs";
import { ItemSummary } from "../components/ItemCards";
import { knowledge, newWords, useStories } from "../stories";
import { BottomBar } from "../components/BottomBar";

type Item = { kind: ItemKind; key: string };
/** The batch you're in the middle of, so opening an item's full page and coming back (which remounts this page)
 * picks up where you were instead of starting a new batch with the items after the ones you've already seen. */
type Kept = { story: string; day: number; n: number; items: Item[]; i: number };
const KEPT = "nekko.learnBatch";
let kept: Kept | undefined;

function keptBatch(story: string): Kept | undefined {
  if (!kept) {
    try {
      kept = JSON.parse(sessionStorage.getItem(KEPT) ?? "null") ?? undefined;
    } catch {
      kept = undefined;
    }
  }
  const s = getStore();
  // Still today's batch for this page, and something in it is left to see.
  if (
    kept?.story === story &&
    kept.day === startOfDay(Date.now()) &&
    kept.items.slice(kept.i).some((it) => !isAdded(s, it.kind, it.key))
  )
    return kept;
  return undefined;
}

function keep(k: Kept | undefined) {
  kept = k;
  try {
    if (k) sessionStorage.setItem(KEPT, JSON.stringify(k));
    else sessionStorage.removeItem(KEPT);
  } catch {
    // Private mode or storage off: the in-memory copy still covers opening a full page and coming back.
  }
}

/** The next items to learn, or with `story` that story's new words, most used first. They come one at a time:
 * each is added to your reviews as you move past it, so leaving halfway keeps what you've seen. */
export function LearnPage({ story }: { story?: string }) {
  const data = useData();
  const store = useStore();
  const info = useStories(!!story)?.find((s) => s.id === story);
  const [resumed] = useState(() => keptBatch(story ?? ""));
  // Freeze the batch size when the page opens: it shrinks the daily allowance as you go, and the batch mustn't shift.
  const [n] = useState(() => resumed?.n ?? Math.min(store.settings.batch, newLeftToday(store)));
  const fresh = useMemo(
    () =>
      story
        ? info
          ? newWords(knowledge(getStore(), data), info)
              .slice(0, n)
              .map((key) => ({ kind: "word" as const, key }))
          : []
        : nextToLearn(getStore(), data, n),
    [data, n, story, info],
  );
  // Once there is a batch it stays put, even as adding its items changes what "next to learn" would be.
  const frozen = useRef<Item[] | undefined>(resumed?.items);
  if (!frozen.current && fresh.length) frozen.current = fresh;
  const batch = frozen.current ?? fresh;
  const [i, setI] = useState(resumed?.i ?? 0);
  const it = batch[i];
  const last = i === batch.length - 1;
  useEffect(() => {
    if (frozen.current?.length)
      keep({
        story: story ?? "",
        day: startOfDay(Date.now()),
        n,
        items: frozen.current,
        i,
      });
  }, [i, batch, n, story]);

  const next = (dx = 0) => {
    if (!it) return;
    update((s) => void (isAdded(s, it.kind, it.key) || addItem(s, it.kind, it.key)));
    if (last) {
      keep(undefined);
      location.hash = href.review();
    } else {
      tossAway(swipe.card.current, dx);
      setI(i + 1);
      scrollTo(0, 0);
    }
  };
  const back = (dx = 0) => {
    if (i === 0) return;
    comeBack(swipe.card.current, dx);
    setI(i - 1);
  };
  // Swipe left for the next item (it joins your reviews as you pass it), right to go back. On the last one a
  // left swipe does what Start reviews does.
  const swipe = useSwipe({ onLeft: next, onRight: i > 0 ? back : undefined });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as Element)?.closest?.("input, textarea")) return;
      if (e.key === "Enter" || e.key === " " || e.key === "ArrowRight") {
        e.preventDefault();
        next();
      } else if (e.key === "ArrowLeft") back();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (!n) {
    return (
      <p class="empty">
        That's today's {store.settings.dailyNew} new items. More tomorrow, or raise the limit in{" "}
        <a href={href.settings("learning")}>Settings</a>.
      </p>
    );
  }
  if (story && !info) return <p class="loading">Loading story…</p>;
  if (!it) {
    return (
      <p class="empty">
        {story ? "You've started every word in this story. Happy reading!" : "You've added everything. Impressive."}
      </p>
    );
  }

  const left = batch.length - i;
  return (
    <article class="page learn-one" ref={swipe.ref}>
      <div class="learn-head">
        <span class="hint">
          {info ? `New words from ${info.title}` : "New"} · {left === 1 ? "last one" : `${left} to go`}
        </span>
      </div>
      <Vine done={i} total={batch.length} />
      <div class="learn-stack">
        <div class="learn-card" ref={swipe.card}>
          <ItemSummary key={`${it.kind}:${it.key}`} kind={it.kind} k={it.key} />
        </div>
        <div class="learn-edges" aria-hidden="true">
          {Array.from({ length: Math.min(left - 1, 4) }, (_, j) => (
            <i key={j} />
          ))}
        </div>
      </div>
      {i === 0 && !last && <p class="learn-swipe-hint hint">Swipe left for the next one, right to go back.</p>}
      {last && (
        <BottomBar class="learn-bar">
          <button class="primary" onClick={() => next()}>
            Start reviews
          </button>
        </BottomBar>
      )}
    </article>
  );
}

/** A vine that grows along the top as you go through the batch, with a leaf for each item you've finished
 * (Lucas 2026-11-29: vine above the card stack, in the palette's moss greens). */
function Vine({ done, total }: { done: number; total: number }) {
  const path = "M0 11 C 30 4, 60 18, 90 11 S 150 4, 180 11 S 240 18, 300 11";
  const xs = Array.from({ length: total }, (_, j) => ((j + 0.5) / total) * 300 - 8);
  return (
    <div class="learn-vine" aria-hidden="true">
      <svg viewBox="0 0 300 22" preserveAspectRatio="none">
        <path d={path} class="vine-track" />
        <path d={path} class="vine-grow" pathLength={100} style={{ strokeDashoffset: 100 - (done / total) * 100 }} />
        {xs.slice(0, done).map((x, j) => {
          const d = j % 2 ? 1 : -1;
          return <path key={j} class={`vine-leaf${j % 2 ? " light" : ""}`} d={`M${x} 11 q 6 ${11 * d} 19 ${10 * d} q -5 ${-9 * d} -19 ${-10 * d}Z`} />;
        })}
      </svg>
    </div>
  );
}

const calm = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

/** The card you just finished flies off to the left with a slight tilt, starting from where your finger let go, while
 * the next card lifts out of the stack. The flying copy sits over the page and removes itself. */
function tossAway(card: HTMLElement | null, dx: number) {
  if (!card || calm() || typeof card.animate !== "function") return;
  const box = card.getBoundingClientRect();
  // The copy keeps the Learn page's look by sitting in its own "learn-one" wrapper.
  const ghost = document.createElement("div");
  ghost.className = "learn-one learn-fly";
  Object.assign(ghost.style, { left: `${box.left}px`, top: `${box.top}px`, width: `${box.width}px` });
  const copy = card.cloneNode(true) as HTMLElement;
  copy.style.transform = "";
  copy.style.opacity = "";
  ghost.appendChild(copy);
  document.body.appendChild(ghost);
  ghost
    .animate([{ transform: `translateX(${dx}px) rotate(${dx / 40}deg)`, opacity: 1 }, { transform: `translateX(-120vw) rotate(-12deg)`, opacity: 0 }], { duration: 240, easing: "cubic-bezier(.3,.7,.4,1)", fill: "forwards" })
    .finished.then(() => ghost.remove(), () => ghost.remove());
  card.animate([{ transform: "translateY(7px) scale(.97)", opacity: 0.6 }, { transform: "none", opacity: 1 }], { duration: 220, delay: 40, easing: "ease-out", fill: "backwards" });
}

/** Going back: the previous card comes back in from the left onto the stack. */
function comeBack(card: HTMLElement | null, dx: number) {
  if (!card || calm() || typeof card.animate !== "function") return;
  card.animate([{ transform: dx ? `translateX(${dx}px)` : "translateX(-115%) rotate(-12deg)", opacity: dx ? 1 : 0 }, { transform: "none", opacity: 1 }], { duration: 240, easing: "cubic-bezier(.3,.7,.4,1)" });
}
