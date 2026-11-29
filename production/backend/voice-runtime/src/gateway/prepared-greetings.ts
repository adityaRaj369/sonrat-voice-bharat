import { readFileSync } from "node:fs";
import {
  convertAudio,
  GEMINI_OUTPUT_FORMAT,
  type AudioFormat,
} from "../audio/formats.js";

const codes = ["en", "hi", "bho", "kn", "ta", "bn"];
const greetings = new Map<string, { text: string; audio: Buffer }>();
const defaults = new Map<string, string>();
export function trimPcmSilence(audio: Buffer): Buffer {
  let first = -1,
    last = 0;
  for (let offset = 0; offset + 1 < audio.length; offset += 2) {
    if (Math.abs(audio.readInt16LE(offset)) >= 128) {
      if (first < 0) first = offset;
      last = offset;
    }
  }
  if (first < 0) throw new Error("Prepared greeting contains no speech");
  // Keep 10ms before onset and 50ms after the last audible sample.
  return audio.subarray(
    Math.max(0, first - 480),
    Math.min(audio.length, last + 2400),
  );
}
export function loadPreparedGreetings(): void {
  if (greetings.size) return;
  const root = new URL("../../assets/greetings/", import.meta.url);
  const texts = JSON.parse(
    readFileSync(new URL("texts.json", root), "utf8"),
  ) as Record<string, string>;
  for (const code of codes) {
    const audio = readFileSync(new URL(`${code}.pcm`, root));
    if (audio.length < 120000 || !texts[code])
      throw new Error(`Incomplete prepared greeting: ${code}`);
    greetings.set(code, { text: texts[code]!, audio: trimPcmSilence(audio) });
  }
}
export async function refreshGreetingDefaults(
  baseUrl: string,
  token: string,
): Promise<void> {
  const response = await fetch(`${baseUrl}/voice/greeting-defaults`, {
    headers: { authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok)
    throw new Error(`Greeting defaults unavailable: ${response.status}`);
  const rows = (await response.json()) as Array<{
    organizationId: string;
    phone: string;
    language: string;
  }>;
  const next = new Map(
    rows.map(
      (row) => [`${row.organizationId}:${row.phone}`, row.language] as const,
    ),
  );
  defaults.clear();
  for (const [key, value] of next) defaults.set(key, value);
}
export function preparedGreeting(
  organizationId: string,
  phones: string[],
  explicit: string | undefined,
  format: AudioFormat,
) {
  const configuredLanguage = phones
    .map((phone) => defaults.get(`${organizationId}:${phone}`))
    .find(Boolean);
  if (!configuredLanguage) return null;
  const language = (explicit || configuredLanguage || "en")
    .toLowerCase()
    .split(/[-_]/)[0]!;
  const greeting = greetings.get(language);
  // Unprepared dashboard languages retain the normal live opening.
  if (!greeting) return null;
  return {
    text: greeting.text,
    language,
    audio: convertAudio(greeting.audio, GEMINI_OUTPUT_FORMAT, format),
  };
}
