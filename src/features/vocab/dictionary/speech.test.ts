import { describe, expect, it, vi } from "vitest";
import { NoLocalVoiceError, pickLocalVoice, speakLocally, type SpeechLike, type VoiceLike } from "./speech";

const v = (name: string, lang: string, localService: boolean, isDefault = false) => ({ name, lang, localService, default: isDefault }) satisfies VoiceLike;

/** Like the voices of Windows + Edge WebView2: local ones and online "Natural" ones. */
const VOICES = [
  v("Microsoft Aria Online (Natural) - English (United States)", "en-US", false, true),
  v("Microsoft Gadis Online (Natural) - Indonesian (Indonesia)", "id-ID", false),
  v("Microsoft Zira - English (United States)", "en-US", true),
  v("Microsoft Hazel - English (United Kingdom)", "en-GB", true),
  v("Microsoft David - English (United States)", "en_US", true, true),
];

describe("pickLocalVoice", () => {
  it("only voices on this computer, for the word's language", () => {
    expect(pickLocalVoice(VOICES, "en")?.name).toBe("Microsoft David - English (United States)");
    expect(pickLocalVoice(VOICES, "en-GB")?.name).toBe("Microsoft Hazel - English (United Kingdom)");
    // Only an online voice speaks Indonesian here: none is picked.
    expect(pickLocalVoice(VOICES, "id")).toBeNull();
    expect(pickLocalVoice(VOICES, "und")).toBeNull();
    expect(pickLocalVoice([], "en")).toBeNull();
  });

  it("never an online voice, whatever else it matches", () => {
    for (const lang of ["en", "en-US", "en-GB", "id", "id-ID", "fr"]) {
      const picked = pickLocalVoice(VOICES, lang);
      if (picked) expect(picked.localService).toBe(true);
    }
  });
});

function fakeSpeech(voices: VoiceLike[]) {
  const spoken: Array<{ text: string; voice: VoiceLike | null; lang: string }> = [];
  const speech = {
    getVoices: () => voices as unknown as SpeechSynthesisVoice[],
    cancel: vi.fn(),
    speak: vi.fn((u: SpeechSynthesisUtterance) => {
      spoken.push({ text: u.text, voice: u.voice, lang: u.lang });
      u.onend?.(new Event("end") as SpeechSynthesisEvent);
    }),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  } satisfies SpeechLike;
  return { speech, spoken };
}

const makeUtterance = (text: string) => ({ text, voice: null, lang: "" }) as unknown as SpeechSynthesisUtterance;

describe("speakLocally", () => {
  it("says the word with the local voice set on the utterance", async () => {
    const { speech, spoken } = fakeSpeech(VOICES);
    await speakLocally("taciturn", "en", speech, makeUtterance);
    expect(spoken).toHaveLength(1);
    expect(spoken[0].voice?.localService).toBe(true);
    expect(spoken[0].voice?.name).toBe("Microsoft David - English (United States)");
    expect(spoken[0].lang).toBe("en_US");
  });

  it("no local voice: nothing is spoken (no default voice either)", async () => {
    const { speech, spoken } = fakeSpeech(VOICES);
    await expect(speakLocally("halaman", "id", speech, makeUtterance)).rejects.toBeInstanceOf(NoLocalVoiceError);
    const onlyOnline = fakeSpeech([v("Cloud", "en-US", false, true)]);
    await expect(speakLocally("hello", "en", onlyOnline.speech, makeUtterance)).rejects.toBeInstanceOf(NoLocalVoiceError);
    expect(spoken).toHaveLength(0);
    expect(onlyOnline.spoken).toHaveLength(0);
    expect(onlyOnline.speech.speak).not.toHaveBeenCalled();
  });
});
