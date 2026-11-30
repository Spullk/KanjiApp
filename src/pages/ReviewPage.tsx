import { useState } from "preact/hooks";
import { href } from "../router";
import { dueAt, dueCards, grade, Rating, State, undoLast, update, useStore, type Grade } from "../srs";
import { CardFront, usePreloadFonts } from "../cards";
import { SelfGrade, TypedAnswer } from "../components/AnswerModes";
import { tap } from "../native";
import { relTime } from "../components/ItemCards";
import { useSyncHold } from "../sync";
import { FlagButton } from "../components/FlagButton";

// Like Anki's learn-ahead limit: once nothing else is due, a card in its learning steps that's due within 20 min
// comes straight back instead of ending the session (an Again a few minutes ago, a 10 min step).
const EARLY_WINDOW = 20 * 60 * 1000;

export function ReviewPage() {
  const store = useStore();
  const [done, setDone] = useState(0);
  const [undone, setUndone] = useState<string>();
  const now = Date.now();
  const due = dueCards(store, now);
  const queue = due.length
    ? due
    : dueCards(store, now + EARLY_WINDOW).filter((id) => store.cards[id].state !== State.Review);
  // A card whose answer was just taken back is asked again straight away.
  const current = undone && queue.includes(undone) ? undone : queue[0];
  // Answers sync together when the reviews run out or you leave this page.
  useSyncHold(!!current);
  // The next cards' fonts download now, so none of them shows up in the usual font first.
  usePreloadFonts(current ? [current, ...queue.filter((id) => id !== current)] : []);

  const answer = (g: Grade) => {
    tap(g === Rating.Again);
    update((s) => grade(s, current, g));
    setUndone(undefined);
    setDone((d) => d + 1);
  };

  const undo = () => {
    let id: string | undefined;
    update((s) => void (id = undoLast(s)));
    setUndone(id);
    setDone((d) => Math.max(0, d - 1));
  };
  const undoButton = done > 0 && store.undo.length > 0 && (
    <button class="link-button" onClick={undo}>
      Undo last answer
    </button>
  );

  if (!current) {
    // The soonest card that will actually be asked (not paused, not a card type you switched off).
    const next = dueCards(store, Infinity).reduce((t, id) => Math.min(t, dueAt(store.cards[id])), Infinity);
    return (
      <article class="page review-done">
        <h1>{store.settings.vacation ? "On vacation" : done ? `Nice, ${done} done` : "All caught up"}</h1>
        {store.settings.vacation && (
          <p class="hint">
            Reviews are paused. Switch vacation mode off in <a href={href.settings("app")}>Settings</a> when you're back.
          </p>
        )}
        {undoButton}
        {isFinite(next) && <p class="hint">Next review {relTime(next)}.</p>}
        <a class="primary wide" href={href.learn()}>
          Learn new items
        </a>
      </article>
    );
  }

  const Answer = store.settings.answerMode === "typed" ? TypedAnswer : SelfGrade;
  return (
    <article class="page review">
      <div class="review-count">
        {queue.length} left{done > 0 && ` · ${done} done`} {undoButton} <FlagButton key={current} card={current} />
      </div>
      <CardFront id={current} />
      <Answer key={`${current}#${done}`} id={current} onAnswer={answer} />
    </article>
  );
}
