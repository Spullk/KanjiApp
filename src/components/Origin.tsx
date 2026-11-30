// The origin note on the answer side of kanji review cards (version F, picked by Lucas 2026-11-30: parts, how the
// kanji was formed, a short note and the kanji that share its sound part, all in one block), and the "Old dictionary"
// section at the end of kanji pages.

import { Fragment } from "preact";
import { useData } from "../data";
import { ORIGIN_LABEL, useOrigin } from "../origins";
import { Section } from "./bits";

export function OriginNote({ c }: { c: string }) {
  const { kanji } = useData();
  const o = useOrigin(c);
  if (!o || (!o.p?.length && !o.s && !o.f?.length && o.t === "other")) return null;
  const label = ORIGIN_LABEL[o.t];
  return (
    <div class="origin">
      <div class="origin-head">
        <span class="origin-label">Origin</span>
        {label && <span class="origin-type">{label}</span>}
        {o.o && (
          <span class="origin-old">
            old form <span lang="ja">{o.o}</span>
          </span>
        )}
      </div>
      {o.p && o.p.length > 0 && (
        <div class="origin-parts">
          {o.p.map(([part, meaning, sound], i) => (
            <Fragment key={part + i}>
              {i > 0 && <span class="origin-plus">+</span>}
              <span class={sound ? "origin-part sound" : "origin-part"}>
                <span class="origin-char" lang="ja">{part}</span>
                {sound ? <span class="origin-m">sound{o.r ? ` ${o.r}` : ""}</span> : meaning && <span class="origin-m">{meaning}</span>}
              </span>
            </Fragment>
          ))}
        </div>
      )}
      {o.s && <p class="origin-story">{o.s}</p>}
      {o.f && o.f.length > 0 && (
        <>
          <div class="origin-fam-label">Same sound part{o.r ? `, often ${o.r}` : ""}:</div>
          <div class="origin-fam">
            {o.f.map((f) => {
              const on = kanji[f]?.on ?? [];
              const r = o.r && on.includes(o.r) ? o.r : on[0];
              return (
                <span class={o.r && r === o.r ? "origin-part same" : "origin-part"} key={f}>
                  <span class="origin-char" lang="ja">{f}</span>
                  {r && <span class="origin-m" lang="ja">{r}</span>}
                </span>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}

/** The Shuowen Jiezi entry, with its English. */
export function OldDictionary({ c }: { c: string }) {
  const o = useOrigin(c);
  if (!o?.sw) return null;
  const [form, text] = o.sw;
  return (
    <Section
      title="Old dictionary"
      hint={`From the Shuowen Jiezi, a Chinese dictionary from about 100 AD${form !== c ? `, where it's listed under its older form ${form}` : ""}.`}
    >
      <div class="old-dict">
        <p class="old-dict-text" lang="zh-Hant">{text}</p>
        {o.en && (
          <p class="old-dict-en">
            {o.en}
            <span class="ai-mark" title="Translated by AI">
              <svg viewBox="0 0 12 12" aria-hidden="true">
                <rect x="2" y="3.5" width="8" height="6" rx="1.5" />
                <path d="M6 3.5V1.8" />
                <path class="eyes" d="M4.6 6.3h0M7.4 6.3h0" />
              </svg>
              AI translation
            </span>
          </p>
        )}
      </div>
    </Section>
  );
}
