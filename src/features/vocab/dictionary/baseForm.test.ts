import { describe, expect, it } from "vitest";
import { findBaseForm, ownDefinitions, referenceOf, type BaseRelation } from "./baseForm";
import type { DefinitionsPayload } from "./types";

const entry = (...meanings: Array<[string, ...string[]]>): DefinitionsPayload => ({
  kind: "definitions",
  meanings: meanings.map(([partOfSpeech, ...defs]) => ({
    partOfSpeech,
    definitions: defs.map((definition) => ({ definition })),
    synonyms: [],
  })),
});

describe("referenceOf", () => {
  const cases: Array<[string, string, BaseRelation]> = [
    ["simple past of go", "go", "past"],
    ["Simple past tense of go.", "go", "past"],
    ["past tense of run", "run", "past"],
    ["(archaic) simple past of be", "be", "past"],
    ["past participle of take", "take", "pastParticiple"],
    ["simple past tense and past participle of make", "make", "pastBoth"],
    ["Simple past and past participle of think.", "think", "pastBoth"],
    ["present participle of run", "run", "presentParticiple"],
    ["Present participle and gerund of run.", "run", "presentParticiple"],
    ["plural of mouse", "mouse", "plural"],
    ["Irregular plural of child.", "child", "plural"],
    ["plural form of cactus", "cactus", "plural"],
    ["third-person singular simple present indicative form of go", "go", "thirdPerson"],
    ["Third-person singular simple present indicative of have.", "have", "thirdPerson"],
    ["comparative form of good: more good", "good", "comparative"],
    ["Comparative degree of well.", "well", "comparative"],
    ["superlative form of good: most good", "good", "superlative"],
    ["Alternative spelling of colour.", "colour", "spelling"],
    ["obsolete form of show", "show", "spelling"],
    ["simple past of give up", "give up", "past"],
    ["plural of “Mouse”", "mouse", "plural"],
    ["plural of mouse (in sense 1)", "mouse", "plural"],
    ["plural of mouse - a rodent", "mouse", "plural"],
  ];
  it.each(cases)("%s → %s", (definition, base, relation) => {
    expect(referenceOf(definition)).toEqual({ base, relation });
  });

  it("leaves definitions with a meaning of their own", () => {
    for (const d of [
      "To move from one place to another.",
      "A small rodent.",
      "The act of going.",
      "In the past, of course.",
      "A plural noun",
      "Form of government.",
      "Alternative to something else.",
    ])
      expect(referenceOf(d), d).toBeNull();
  });
});

describe("findBaseForm", () => {
  it("finds the base when every definition points to it", () => {
    expect(findBaseForm("mice", entry(["noun", "plural of mouse"]))).toEqual({ base: "mouse", relation: "plural" });
    expect(findBaseForm("better", entry(["adjective", "comparative form of good: more good"]))).toEqual({
      base: "good",
      relation: "comparative",
    });
  });

  it("needs at least half of the definitions to point elsewhere", () => {
    const went = entry(["verb", "simple past of go"], ["noun", "A path; a way."]);
    expect(findBaseForm("went", went)).toEqual({ base: "go", relation: "past" });
    const left = entry(["verb", "simple past of leave"], ["adjective", "Of the left side.", "Remaining."]);
    expect(findBaseForm("left", left)).toBeNull();
  });

  it("reads simple past + past participle of one word as both", () => {
    const made = entry(["verb", "simple past of make", "past participle of make"]);
    expect(findBaseForm("made", made)).toEqual({ base: "make", relation: "pastBoth" });
  });

  it("takes the base most definitions point to", () => {
    const lives = entry(["noun", "plural of life"], ["verb", "third-person singular simple present indicative form of live", "third-person singular of live"]);
    expect(findBaseForm("lives", lives)?.base).toBe("live");
  });

  it("ignores a word that points to itself, and translations", () => {
    expect(findBaseForm("go", entry(["verb", "Alternative form of go."]))).toBeNull();
    expect(findBaseForm("went", { kind: "translation", text: "pergi", alternatives: [] })).toBeNull();
    expect(findBaseForm("x", entry())).toBeNull();
  });
});

describe("ownDefinitions", () => {
  it("keeps only the definitions with a meaning of their own", () => {
    const went = entry(["verb", "simple past of go"], ["noun", "A path; a way."]);
    expect(ownDefinitions(went)?.meanings).toEqual([{ partOfSpeech: "noun", definitions: [{ definition: "A path; a way." }], synonyms: [] }]);
    expect(ownDefinitions(entry(["noun", "plural of mouse"]))).toBeNull();
  });
});

/**
 * Free Dictionary API answers (Dec 2026, first definitions only): for these inflected forms it
 * gives the base word's own definitions ("went": those of "go"), not a pointer to it, so no base
 * word is looked up for them.
 */
const API_ANSWERS = {
  went: entry(["verb", "To move:", "(chiefly of a machine) To work or function (properly); to move or perform (as required)."], ["noun", "A course; a way, a path; a journey."]),
  mice: entry(["noun", "Any small rodent of the genus Mus.", "A member of the many small rodent and marsupial species resembling such a rodent."]),
  running: entry(["verb", "To move swiftly.", "(fluids) To flow."], ["noun", "The action of the verb to run.", "The activity of running as a form of exercise, as a sport, or for any other reason"], ["adjective", "Moving or advancing at a run.", "Present, current."], ["adverb", "Consecutively; in a row"], ["preposition", "Approaching; about; roughly."]),
  better: entry(["noun", "An entity, usually animate, deemed superior to another; one who has a claim to precedence; a superior.", "A person who makes a bet, such as a wager on the outcome of a game of chance or a sporting event."], ["adjective", "Greater in amount or quantity", "(of people)"], ["adverb", "(manner) Accurately, competently, satisfactorily.", "(manner) Completely, fully."], ["verb", "To improve.", "To become better; to improve."]),
};

describe("Free Dictionary API answers", () => {
  it.each(Object.entries(API_ANSWERS))("%s: definitions of its own, no base word", (word, payload) => {
    expect(findBaseForm(word, payload)).toBeNull();
  });
});
