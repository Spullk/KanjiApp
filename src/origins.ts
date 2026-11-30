// Where each kanji comes from (data/origins.json, built by scripts/build_origins.py): the origin note on kanji review
// cards and the "Old dictionary" section on kanji pages. Loaded on its own, the first time a card or kanji page needs it.

import { useEffect, useState } from "preact/hooks";

export type OriginType = "picture" | "sign" | "idea" | "sound" | "other";

export type Origin = {
  t: OriginType;
  /** Parts: [character, meaning, 1 if it gives the sound]. */
  p?: [string, string, number][];
  /** A short note from Wiktionary. */
  s?: string;
  /** The older form the note is about (學 for 学). */
  o?: string;
  /** Kanji with the same sound part, those sharing a reading first. */
  f?: string[];
  /** The on'yomi the sound part gives this kanji. */
  r?: string;
  /** The Shuowen Jiezi entry: [the form it's listed under, its text]. */
  sw?: [string, string];
  /** Its English (AI-translated). */
  en?: string;
};

export const ORIGIN_LABEL: Record<OriginType, string> = {
  picture: "Picture",
  sign: "Sign",
  idea: "Idea",
  sound: "Meaning + sound",
  other: "",
};

let origins: Record<string, Origin> | null = null;
let loading: Promise<Record<string, Origin>> | null = null;

export function loadOrigins(): Promise<Record<string, Origin>> {
  return (loading ??= import("../data/origins.json").then((m) => (origins = m.default as unknown as Record<string, Origin>)));
}

/** The kanji's origin, or undefined until the file has loaded (the component then shows up a moment later). */
export function useOrigin(c: string): Origin | undefined {
  const [, setReady] = useState(origins !== null);
  useEffect(() => {
    if (!origins) loadOrigins().then(() => setReady(true));
  }, []);
  return origins?.[c];
}
