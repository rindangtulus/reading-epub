import { normalizeWord } from "../words";
import type { DefinitionsPayload, DictPayload } from "./types";

/**
 * Inflected forms (CLAUDE.md "Vocab" > "Bentuk turunan kata"): English dictionary entries whose
 * definitions only point to another word ("simple past of go", "plural of mouse") are shown with
 * that base word's definitions. Only the dictionary's English definitions are read.
 */
export type BaseRelation =
  | "past"
  | "pastParticiple"
  | "pastBoth"
  | "presentParticiple"
  | "plural"
  | "thirdPerson"
  | "comparative"
  | "superlative"
  | "spelling";

export interface BaseForm {
  /** The base word, normalized like a saved word. */
  base: string;
  relation: BaseRelation;
}

/** "went → bentuk lampau dari go". */
export const RELATION_LABELS: Readonly<Record<BaseRelation, string>> = {
  past: "bentuk lampau dari",
  pastParticiple: "past participle dari",
  pastBoth: "bentuk lampau & past participle dari",
  presentParticiple: "bentuk -ing dari",
  plural: "bentuk jamak dari",
  thirdPerson: "bentuk orang ketiga tunggal dari",
  comparative: "bentuk komparatif dari",
  superlative: "bentuk superlatif dari",
  spelling: "ejaan lain dari",
};

/** Usage labels in front of a definition: "(archaic) ", "(obsolete, transitive) ". */
const LEADING_LABELS = /^(?:\([^)]*\)\s*)+/u;
const FORM = String.raw`(?:\s+form)?`;

/** The common English patterns, longest first (each ends just before "of"). */
const PATTERNS: ReadonlyArray<readonly [RegExp, BaseRelation]> = [
  [new RegExp(String.raw`^(?:simple\s+)?past(?:\s+tense)?\s+and\s+past\s+participle${FORM}\s+of\s+`, "iu"), "pastBoth"],
  [new RegExp(String.raw`^past\s+participle${FORM}\s+of\s+`, "iu"), "pastParticiple"],
  [new RegExp(String.raw`^(?:simple\s+)?past(?:\s+tense)?${FORM}\s+of\s+`, "iu"), "past"],
  [new RegExp(String.raw`^present\s+participle(?:\s+and\s+gerund)?${FORM}\s+of\s+`, "iu"), "presentParticiple"],
  [new RegExp(String.raw`^(?:irregular\s+)?plural${FORM}\s+of\s+`, "iu"), "plural"],
  [
    new RegExp(String.raw`^third[-\s]person\s+singular(?:\s+simple)?(?:\s+present)?(?:\s+indicative)?${FORM}\s+of\s+`, "iu"),
    "thirdPerson",
  ],
  [/^comparative(?:\s+(?:form|degree))?\s+of\s+/iu, "comparative"],
  [/^superlative(?:\s+(?:form|degree))?\s+of\s+/iu, "superlative"],
  [/^(?:alternative|obsolete|archaic|dated|rare|nonstandard)\s+(?:spelling|form)\s+of\s+/iu, "spelling"],
];

/** The referred word: up to the end of the phrase (".", ",", ";", ":", a bracket or a dash). */
const BASE = /^["“']?(\p{L}[\p{L}'’-]*(?:\s+\p{L}[\p{L}'’-]*){0,3})["”']?\s*(?:$|[.,;:()[\]]|[-–—]\s)/u;

/** What one definition points to, if it only points to another word. */
export function referenceOf(definition: string): BaseForm | null {
  const text = definition.trim().replace(LEADING_LABELS, "");
  for (const [pattern, relation] of PATTERNS) {
    const m = pattern.exec(text);
    if (!m) continue;
    const word = BASE.exec(text.slice(m[0].length))?.[1];
    if (!word) return null;
    const base = normalizeWord(word, "en");
    return base ? { base, relation } : null;
  }
  return null;
}

/**
 * The base word of `word`, when at least half of its definitions only point to another word:
 * the one they point to most (the first of a tie). A word pointing to itself doesn't count.
 * Simple past and past participle of the same word read as both.
 */
export function findBaseForm(word: string, payload: DictPayload): BaseForm | null {
  if (payload.kind !== "definitions") return null;
  const defs = payload.meanings.flatMap((m) => m.definitions);
  if (!defs.length) return null;
  const self = normalizeWord(word, "en");
  const refs = defs.map((d) => referenceOf(d.definition)).filter((r): r is BaseForm => !!r && r.base !== self);
  if (!refs.length || refs.length * 2 < defs.length) return null;

  const counts = new Map<string, number>();
  for (const r of refs) counts.set(r.base, (counts.get(r.base) ?? 0) + 1);
  let base = refs[0].base;
  for (const r of refs) if ((counts.get(r.base) ?? 0) > (counts.get(base) ?? 0)) base = r.base;

  const relations = new Set(refs.filter((r) => r.base === base).map((r) => r.relation));
  const relation: BaseRelation =
    relations.has("pastBoth") || (relations.has("past") && relations.has("pastParticiple"))
      ? "pastBoth"
      : refs.find((r) => r.base === base)!.relation;
  return { base, relation };
}

/** The definitions that say something of their own ("Arti lain"); null when none are left. */
export function ownDefinitions(payload: DefinitionsPayload): DefinitionsPayload | null {
  const meanings = payload.meanings
    .map((m) => ({ ...m, definitions: m.definitions.filter((d) => !referenceOf(d.definition)) }))
    .filter((m) => m.definitions.length > 0);
  return meanings.length ? { ...payload, meanings } : null;
}
