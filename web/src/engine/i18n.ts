/**
 * Every sentence the app shows is an English template, looked up in the chosen language.
 * `{n}` is a value. `{n:post:posts}` is a value with its singular and plural noun.
 * Files in public/lang hold one translation per line, in the order of phrases.ts.
 */
import { PHRASES } from "./phrases.ts";

export const LANGUAGES: [code: string, name: string, english: string][] = [
  ["en", "English", "English"],
  ["hi", "हिन्दी", "Hindi"], ["bn", "বাংলা", "Bengali"], ["mr", "मराठी", "Marathi"], ["te", "తెలుగు", "Telugu"], ["ta", "தமிழ்", "Tamil"],
  ["gu", "ગુજરાતી", "Gujarati"], ["kn", "ಕನ್ನಡ", "Kannada"], ["ml", "മലയാളം", "Malayalam"], ["pa", "ਪੰਜਾਬੀ", "Punjabi"], ["or", "ଓଡ଼ିଆ", "Odia"], ["ur", "اردو", "Urdu"],
  ["es", "Español", "Spanish"], ["fr", "Français", "French"], ["de", "Deutsch", "German"], ["pt", "Português", "Portuguese"],
  ["ar", "العربية", "Arabic"], ["id", "Bahasa Indonesia", "Indonesian"], ["ja", "日本語", "Japanese"], ["zh", "中文", "Chinese"],
];
export const INDIAN = new Set(["en", "hi", "bn", "mr", "te", "ta", "gu", "kn", "ml", "pa", "or", "ur"]);
const at = new Map(PHRASES.map((p, i) => [p, i]));

let code = "en", lines: string[] | null = null;
export const language = () => code;
export const locale = () => `${code}${INDIAN.has(code) ? "-IN" : ""}-u-nu-latn`;
export const rightToLeft = () => code === "ur" || code === "ar";

/** Node scripts and tests use this directly; the app goes through `speak`. */
export function setLanguage(next: string, text: string | null) {
  code = next;
  lines = text === null ? null : text.replace(/\r/g, "").trimEnd().split("\n");
}

export async function speak(next: string) {
  if (next === "en") return setLanguage("en", null);
  const r = await fetch(`/lang/${next}.txt`);
  if (!r.ok) throw new Error(String(r.status));
  setLanguage(next, await r.text());
}

export function t(key: string, v: Record<string, string | number> = {}): string {
  const s = lines?.[at.get(key) ?? -1] || key;
  return s.replace(/\{(\w+)(?::([^:}]*):([^}]*))?\}/g, (_, k, one, many) => (one === undefined ? String(v[k]) : `${v[k]} ${+v[k] === 1 ? one : many}`));
}
