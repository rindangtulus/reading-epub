import { useEffect, useState } from "react";

/**
 * Pronunciation by the system's text-to-speech (CLAUDE.md "Pengucapan cadangan"): only voices
 * on this computer (`localService === true`). Online voices send the text to a server, so they
 * are never used: a voice is always picked here and set on the utterance, never left to the
 * default (which may be an online one). No local voice for the language: nothing is spoken.
 */
export interface VoiceLike {
  name: string;
  lang: string;
  localService: boolean;
  default?: boolean;
}

const tag = (lang: string) => lang.trim().replace(/_/gu, "-").toLowerCase();
const primary = (lang: string) => tag(lang).split("-")[0];

/**
 * The local voice for `lang` ("en", "en-GB"): the same tag first, then the same language (the
 * system's default voice among those first); null when there is no local voice for it.
 */
export function pickLocalVoice<V extends VoiceLike>(voices: readonly V[], lang: string): V | null {
  const want = tag(lang);
  const base = primary(lang);
  if (!base || base === "und") return null;
  const local = voices.filter((v) => v.localService === true && primary(v.lang) === base);
  if (!local.length) return null;
  const rank = (v: V) => (tag(v.lang) === want ? 0 : 2) + (v.default ? 0 : 1);
  return [...local].sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name))[0];
}

/** The parts of the Web Speech API used here (replaced in tests). */
export interface SpeechLike {
  getVoices(): SpeechSynthesisVoice[];
  speak(utterance: SpeechSynthesisUtterance): void;
  cancel(): void;
  addEventListener(type: "voiceschanged", listener: () => void): void;
  removeEventListener(type: "voiceschanged", listener: () => void): void;
}

const systemSpeech = (): SpeechLike | null =>
  typeof window !== "undefined" && "speechSynthesis" in window ? window.speechSynthesis : null;

/** No local voice speaks this language. */
export class NoLocalVoiceError extends Error {
  constructor(lang: string) {
    super(`Tidak ada suara lokal untuk bahasa "${lang}".`);
  }
}

/** Says `text` in `lang` with a local voice; resolves when done. */
export function speakLocally(
  text: string,
  lang: string,
  speech: SpeechLike | null = systemSpeech(),
  makeUtterance: (text: string) => SpeechSynthesisUtterance = (t) => new SpeechSynthesisUtterance(t),
): Promise<void> {
  const voice = speech ? pickLocalVoice(speech.getVoices(), lang) : null;
  if (!speech || !voice || voice.localService !== true) return Promise.reject(new NoLocalVoiceError(lang));
  const utterance = makeUtterance(text);
  utterance.voice = voice;
  utterance.lang = voice.lang;
  return new Promise((resolve, reject) => {
    utterance.onend = () => resolve();
    utterance.onerror = (e) => (e.error === "interrupted" || e.error === "canceled" ? resolve() : reject(new Error(e.error)));
    speech.cancel();
    speech.speak(utterance);
  });
}

/**
 * Whether a local voice speaks `lang` (the list of voices comes in after the page starts, so
 * this follows "voiceschanged").
 */
export function useLocalVoice(lang: string | null, speech: SpeechLike | null = systemSpeech()): boolean {
  const [has, setHas] = useState(() => !!(speech && lang && pickLocalVoice(speech.getVoices(), lang)));
  useEffect(() => {
    if (!speech || !lang) {
      setHas(false);
      return;
    }
    const check = () => setHas(!!pickLocalVoice(speech.getVoices(), lang));
    check();
    speech.addEventListener("voiceschanged", check);
    return () => speech.removeEventListener("voiceschanged", check);
  }, [speech, lang]);
  return has;
}
