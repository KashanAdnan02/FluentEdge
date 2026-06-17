import type { Suggestion, SuggestionType } from "@fluentedge/shared";

interface RawSuggestion {
  offset?: unknown;
  length?: unknown;
  original?: unknown;
  replacement?: unknown;
  type?: unknown;
  message?: unknown;
}

interface GroqSuggestionsPayload {
  suggestions?: RawSuggestion[];
}

export function parseGroqResponse(content: string): Suggestion[] {
  const trimmed = content.trim();
  const jsonMatch = trimmed.match(/\{[\s\S]*\}/);
  if (!jsonMatch) {
    return [];
  }

  const parsed = JSON.parse(jsonMatch[0]) as GroqSuggestionsPayload;
  if (!Array.isArray(parsed.suggestions)) {
    return [];
  }

  return parsed.suggestions
    .map(normalizeSuggestion)
    .filter((s): s is Suggestion => s !== null);
}

function normalizeSuggestion(raw: RawSuggestion): Suggestion | null {
  const offset = Number(raw.offset);
  const length = Number(raw.length);
  const original = String(raw.original ?? "");
  const replacement = String(raw.replacement ?? "").trim();
  const message = String(raw.message ?? "").trim();
  const type =
    raw.type === "grammar" ||
    raw.type === "spelling" ||
    raw.type === "punctuation"
      ? raw.type
      : null;

  // We can recover offset/length from `original`, so only those plus a valid
  // replacement/type/message are strictly required.
  if (!original || !replacement || !message || !type) {
    return null;
  }

  return {
    offset: Number.isInteger(offset) && offset >= 0 ? offset : 0,
    length: Number.isInteger(length) && length > 0 ? length : original.length,
    original,
    replacement,
    type,
    message,
  };
}

const WORD_CHAR = /[\p{L}\p{N}_]/u;

function isWordChar(ch: string): boolean {
  return ch !== "" && WORD_CHAR.test(ch);
}

/** Score (0–2) for how well a match at `idx` respects word boundaries. */
function boundaryScore(text: string, idx: number, needle: string): number {
  const before = idx > 0 ? text[idx - 1] : "";
  const after = text[idx + needle.length] ?? "";
  let score = 0;
  if (!isWordChar(needle[0]!) || !isWordChar(before!)) score++;
  if (!isWordChar(needle[needle.length - 1]!) || !isWordChar(after!)) score++;
  return score;
}

/**
 * Locate `needle` in `text`: prefer whole-word matches, then the occurrence
 * nearest to `hint`. Avoids matching a short word inside a longer one.
 */
function findNearestIndex(text: string, needle: string, hint: number): number {
  if (!needle) return -1;
  let best = -1;
  let bestKey = -Infinity;
  let from = 0;
  for (;;) {
    const idx = text.indexOf(needle, from);
    if (idx === -1) break;
    const key =
      boundaryScore(text, idx, needle) * 1_000_000 - Math.abs(idx - hint);
    if (key > bestKey) {
      bestKey = key;
      best = idx;
    }
    from = idx + 1;
  }
  return best;
}

export function validateSuggestions(
  suggestions: Suggestion[],
  text: string,
): Suggestion[] {
  const textLength = text.length;
  return suggestions
    .map((s) => {
      // LLMs count character indices unreliably; trust `original` and re-derive
      // the offset by locating the best whole-word match near the model's guess.
      const idx = findNearestIndex(text, s.original, s.offset);
      if (idx === -1) return null;
      return { ...s, offset: idx, length: s.original.length };
    })
    .filter(
      (s): s is Suggestion =>
        s !== null &&
        s.offset >= 0 &&
        s.length > 0 &&
        s.offset + s.length <= textLength &&
        s.replacement.length > 0,
    )
    .sort((a, b) => a.offset - b.offset);
}

export function buildAnalyzePrompt(text: string, language: string): string {
  return `You are a writing assistant. Analyze the following ${language} text for grammar, spelling, and punctuation errors.

Return ONLY valid JSON in this exact shape (no markdown, no explanation):
{"suggestions":[{"offset":0,"length":0,"original":"","replacement":"","type":"grammar|spelling|punctuation","message":""}]}

Rules:
- original is the EXACT substring from the text that should be replaced (copy it character-for-character, including surrounding spaces only if they must change)
- offset is the 0-based character index where original starts
- length is the number of characters in original (length must equal original.length)
- replacement is the corrected text that should take the place of original
- type must be "grammar", "spelling", or "punctuation"
- For punctuation issues (missing/incorrect commas, periods, apostrophes, capitalization after a sentence, etc.) use type "punctuation". If a character must be inserted (e.g. a missing period), include an adjacent existing character in both original and replacement so original is never empty.
- message is a short explanation for the user
- If there are no issues, return {"suggestions":[]}
- Do not suggest stylistic changes, only clear errors

Text to analyze:
${text}`;
}

export function isValidSuggestionType(type: string): type is SuggestionType {
  return (
    type === "grammar" || type === "spelling" || type === "punctuation"
  );
}
