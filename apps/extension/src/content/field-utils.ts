export type EditableElement = HTMLTextAreaElement | HTMLInputElement;

const EDITABLE_INPUT_TYPES = new Set([
  "text",
  "email",
  "search",
  "url",
  "tel",
  "password",
]);

export function isEditableElement(
  el: Element | null,
): el is EditableElement | HTMLElement {
  if (!el) return false;
  if (el.hasAttribute("data-fluentedge-ignore")) return false;

  if (el instanceof HTMLTextAreaElement) return true;

  if (el instanceof HTMLInputElement) {
    return EDITABLE_INPUT_TYPES.has(el.type || "text");
  }

  if (el instanceof HTMLElement && el.isContentEditable) {
    return true;
  }

  return false;
}

export function getTextFromElement(
  el: EditableElement | HTMLElement,
): string {
  if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
    return el.value;
  }
  return el.innerText ?? el.textContent ?? "";
}

/** Text sent to the API (trimmed) and where that text starts in the raw value. */
export function getAnalyzeText(el: EditableElement | HTMLElement): {
  text: string;
  offsetBase: number;
} {
  const raw = getTextFromElement(el);
  const offsetBase = raw.match(/^\s*/)?.[0].length ?? 0;
  return { text: raw.trim(), offsetBase };
}

/**
 * Writes a value into a native input/textarea using the prototype setter so
 * React (and other frameworks) detect the change, then fires an input event.
 */
function commitNativeValue(
  el: EditableElement,
  value: string,
  caret: number,
): void {
  const proto =
    el instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype
      : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
  if (setter) {
    setter.call(el, value);
  } else {
    el.value = value;
  }
  try {
    el.setSelectionRange(caret, caret);
  } catch {
    /* some input types disallow selection ranges */
  }
  el.dispatchEvent(new Event("input", { bubbles: true }));
}

export function setTextInElement(
  el: EditableElement | HTMLElement,
  text: string,
): void {
  if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
    commitNativeValue(el, text, text.length);
    return;
  }

  el.textContent = text;
  el.dispatchEvent(new Event("input", { bubbles: true }));
}

const WORD_CHAR = /[\p{L}\p{N}_]/u;

function isWordChar(ch: string): boolean {
  return ch !== "" && WORD_CHAR.test(ch);
}

/**
 * How well a match at `idx` respects word boundaries (0–2). A word like "to"
 * found inside "tomorow" scores 0, while the standalone word "to" scores 2.
 * This stops a short `original` from matching the middle of a longer word.
 */
function boundaryScore(text: string, idx: number, needle: string): number {
  const before = idx > 0 ? text[idx - 1] : "";
  const after = text[idx + needle.length] ?? "";
  let score = 0;
  if (!isWordChar(needle[0]) || !isWordChar(before)) score++;
  if (!isWordChar(needle[needle.length - 1]) || !isWordChar(after)) score++;
  return score;
}

/**
 * Find the best occurrence of `needle`: strongly prefer whole-word matches,
 * then the one nearest to `hint`.
 */
function findBestIndex(text: string, needle: string, hint: number): number {
  if (!needle) return -1;
  let best = -1;
  let bestKey = -Infinity;
  let from = 0;
  for (;;) {
    const idx = text.indexOf(needle, from);
    if (idx === -1) break;
    const key = boundaryScore(text, idx, needle) * 1_000_000 - Math.abs(idx - hint);
    if (key > bestKey) {
      bestKey = key;
      best = idx;
    }
    from = idx + 1;
  }
  return best;
}

interface SuggestionLike {
  offset: number;
  length: number;
  original?: string;
}

/**
 * Resolves where a suggestion actually applies in the field's CURRENT text.
 * We trust the `original` substring over the model's character offset, so the
 * fix lands on the right word regardless of where the caret happens to be.
 * Returns null (rather than guessing) when we can't confidently locate it —
 * doing nothing is better than corrupting the text.
 */
export function findSuggestionRange(
  el: EditableElement | HTMLElement,
  suggestion: SuggestionLike,
): { start: number; length: number } | null {
  const raw = getTextFromElement(el);
  const { offsetBase } = getAnalyzeText(el);
  const hint = offsetBase + suggestion.offset;
  const original = suggestion.original ?? "";

  // Without a reliable original we can't safely place the edit — skip it
  // rather than slicing at the model's (often wrong) character offset.
  if (!original) return null;

  // Fast path: the hinted position already holds the original as a whole word.
  if (
    raw.slice(hint, hint + original.length) === original &&
    boundaryScore(raw, hint, original) === 2
  ) {
    return { start: hint, length: original.length };
  }

  const idx = findBestIndex(raw, original, hint);
  if (idx !== -1) return { start: idx, length: original.length };

  // The original text is gone (user edited it) — don't guess a location.
  return null;
}

/** Replace a span inside a contenteditable, preferring a single text node. */
function replaceInContentEditable(
  el: HTMLElement,
  start: number,
  length: number,
  replacement: string,
): boolean {
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  let consumed = 0;
  let node = walker.nextNode();
  while (node) {
    const value = node.nodeValue ?? "";
    if (start < consumed + value.length) {
      const localStart = start - consumed;
      if (localStart + length <= value.length) {
        node.nodeValue =
          value.slice(0, localStart) +
          replacement +
          value.slice(localStart + length);
        const caret = localStart + replacement.length;
        const sel = window.getSelection();
        const range = document.createRange();
        range.setStart(node, Math.min(caret, node.nodeValue.length));
        range.collapse(true);
        sel?.removeAllRanges();
        sel?.addRange(range);
        el.dispatchEvent(new Event("input", { bubbles: true }));
        return true;
      }
      return false; // span crosses nodes — fall back to whole-text replace
    }
    consumed += value.length;
    node = walker.nextNode();
  }
  return false;
}

/**
 * Applies a suggestion by locating its original text and replacing only that
 * span. Returns false if the target text can no longer be found.
 */
export function applySuggestion(
  el: EditableElement | HTMLElement,
  suggestion: { offset: number; length: number; original?: string; replacement: string },
): boolean {
  const range = findSuggestionRange(el, suggestion);
  if (!range) return false;

  const text = getTextFromElement(el);
  const updated =
    text.slice(0, range.start) +
    suggestion.replacement +
    text.slice(range.start + range.length);

  if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
    commitNativeValue(el, updated, range.start + suggestion.replacement.length);
    return true;
  }

  if (
    replaceInContentEditable(el, range.start, range.length, suggestion.replacement)
  ) {
    return true;
  }
  el.textContent = updated;
  el.dispatchEvent(new Event("input", { bubbles: true }));
  return true;
}

export function getElementRect(
  el: EditableElement | HTMLElement,
): DOMRect {
  return el.getBoundingClientRect();
}

export interface RangeRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

const MIRROR_STYLE_PROPS = [
  "fontFamily",
  "fontSize",
  "fontWeight",
  "fontStyle",
  "fontVariant",
  "letterSpacing",
  "textTransform",
  "textIndent",
  "wordSpacing",
  "lineHeight",
  "tabSize",
  "paddingTop",
  "paddingRight",
  "paddingBottom",
  "paddingLeft",
  "borderTopWidth",
  "borderRightWidth",
  "borderBottomWidth",
  "borderLeftWidth",
] as const;

/** Measure a text span in an input/textarea by mirroring its layout. */
function measureMirror(
  el: EditableElement,
  start: number,
  length: number,
): RangeRect[] {
  const rect = el.getBoundingClientRect();
  const cs = getComputedStyle(el);
  const isInput = el instanceof HTMLInputElement;

  const div = document.createElement("div");
  const s = div.style;
  s.position = "absolute";
  s.top = "-9999px";
  s.left = "-9999px";
  s.visibility = "hidden";
  s.pointerEvents = "none";
  s.boxSizing = "border-box";
  s.width = `${rect.width}px`;
  s.height = "auto";
  s.whiteSpace = isInput ? "pre" : "pre-wrap";
  s.overflowWrap = isInput ? "normal" : "break-word";
  s.borderStyle = "solid";
  s.borderColor = "transparent";
  for (const prop of MIRROR_STYLE_PROPS) {
    s[prop] = cs[prop];
  }

  let value = getTextFromElement(el);
  if (isInput) value = value.replace(/\n/g, " ");

  const before = document.createTextNode(value.slice(0, start));
  const span = document.createElement("span");
  span.textContent = value.slice(start, start + length) || "\u200b";
  const after = document.createTextNode(value.slice(start + length));
  div.append(before, span, after);
  document.body.appendChild(div);

  const divRect = div.getBoundingClientRect();
  const rects = Array.from(span.getClientRects()).map((r) => {
    const left = rect.left + (r.left - divRect.left) - el.scrollLeft;
    const top = isInput
      ? rect.top + (rect.height - r.height) / 2
      : rect.top + (r.top - divRect.top) - el.scrollTop;
    return { left, top, width: r.width, height: r.height };
  });

  document.body.removeChild(div);
  return rects;
}

function locateNode(
  root: Node,
  offset: number,
): { node: Node; offset: number } | null {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let consumed = 0;
  let node = walker.nextNode();
  let last: Node | null = null;
  while (node) {
    const len = (node.nodeValue ?? "").length;
    if (offset <= consumed + len) {
      return { node, offset: offset - consumed };
    }
    consumed += len;
    last = node;
    node = walker.nextNode();
  }
  return last ? { node: last, offset: (last.nodeValue ?? "").length } : null;
}

/** Measure a text span in a contenteditable using a real DOM Range. */
function measureEditableRange(
  el: HTMLElement,
  start: number,
  length: number,
): RangeRect[] {
  const startPos = locateNode(el, start);
  const endPos = locateNode(el, start + length);
  if (!startPos || !endPos) return [];
  const range = document.createRange();
  try {
    range.setStart(startPos.node, startPos.offset);
    range.setEnd(endPos.node, endPos.offset);
  } catch {
    return [];
  }
  return Array.from(range.getClientRects()).map((r) => ({
    left: r.left,
    top: r.top,
    width: r.width,
    height: r.height,
  }));
}

/**
 * Returns the on-screen rectangles covering text [start, start+length).
 * One rect per visual line, so underlines match the real text width.
 */
export function measureRanges(
  el: EditableElement | HTMLElement,
  start: number,
  length: number,
): RangeRect[] {
  if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
    return measureMirror(el, start, length);
  }
  return measureEditableRange(el, start, length);
}
