import { describe, expect, it } from "vitest";
import { resolveBase } from "./baseForm";
import { IRREGULAR_FORMS, irregularBase } from "./irregularForms";
import type { DictPayload } from "./types";

describe("irregular forms", () => {
  it("knows the common irregular forms", () => {
    expect(irregularBase("went")).toEqual({ base: "go", relation: "past" });
    expect(irregularBase("gone")).toEqual({ base: "go", relation: "pastParticiple" });
    expect(irregularBase("made")).toEqual({ base: "make", relation: "pastBoth" });
    expect(irregularBase("left")).toEqual({ base: "leave", relation: "pastBoth" });
    expect(irregularBase("saw")).toEqual({ base: "see", relation: "past" });
    expect(irregularBase("sawn")).toEqual({ base: "saw", relation: "pastParticiple" });
    expect(irregularBase("lay")).toEqual({ base: "lie", relation: "past" });
    expect(irregularBase("were")).toEqual({ base: "be", relation: "past" });
    expect(irregularBase("born")).toEqual({ base: "bear", relation: "pastParticiple" });
    expect(irregularBase("mice")).toEqual({ base: "mouse", relation: "plural" });
    expect(irregularBase("children")).toEqual({ base: "child", relation: "plural" });
    expect(irregularBase("has")).toEqual({ base: "have", relation: "thirdPerson" });
    expect(irregularBase("better")).toEqual({ base: "good", relation: "comparative" });
    expect(irregularBase("best")).toEqual({ base: "good", relation: "superlative" });
    expect(irregularBase("further")).toEqual({ base: "far", relation: "comparative" });
    expect(irregularBase("Went")).toEqual({ base: "go", relation: "past" });
  });

  it("has no suffix rules: regular forms are not known", () => {
    for (const w of ["running", "walked", "cats", "bigger", "go", "mouse", "read", "cut", "come"]) expect(irregularBase(w), w).toBeNull();
  });

  it("is a list of about 200–300 forms, each pointing to another word", () => {
    expect(IRREGULAR_FORMS.size).toBeGreaterThanOrEqual(200);
    expect(IRREGULAR_FORMS.size).toBeLessThanOrEqual(350);
    for (const [form, { base }] of IRREGULAR_FORMS) {
      expect(form, form).toMatch(/^[a-z]+$/u);
      expect(base, form).not.toBe(form);
    }
  });
});

describe("resolveBase", () => {
  const defs = (...d: string[]): DictPayload => ({
    kind: "definitions",
    meanings: [{ partOfSpeech: "verb", definitions: d.map((definition) => ({ definition })), synonyms: [] }],
  });

  it("a pointer in the definitions comes first, and replaces them", () => {
    expect(resolveBase("mice", { status: "found", payload: defs("plural of mouse") })).toEqual({
      base: "mouse",
      relation: "plural",
      mode: "replace",
    });
  });

  it("an irregular form with definitions of its own: the base is only extra information", () => {
    expect(resolveBase("went", { status: "found", payload: defs("To move.") })).toEqual({ base: "go", relation: "past", mode: "info" });
    expect(resolveBase("left", { status: "found", payload: defs("Remaining.") })?.mode).toBe("info");
  });

  it("an irregular form the dictionary doesn't know: the base word's definitions instead", () => {
    expect(resolveBase("children", { status: "not_found" })).toEqual({ base: "child", relation: "plural", mode: "replace" });
  });

  it("nothing before the dictionary's answer, or for other words", () => {
    expect(resolveBase("went", null)).toBeNull();
    expect(resolveBase("running", { status: "found", payload: defs("To move swiftly.") })).toBeNull();
    expect(resolveBase("running", { status: "not_found" })).toBeNull();
  });
});
