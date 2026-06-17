import { memo, useMemo, type CSSProperties } from "react";
import type { Suggestion } from "@fluentedge/shared";
import type { EditableElement } from "../field-utils";
import {
  findSuggestionRange,
  getTextFromElement,
  measureRanges,
} from "../field-utils";

interface InlineHighlighterProps {
  element: EditableElement | HTMLElement;
  suggestions: Suggestion[];
  dismissed: Set<number>;
  onAccept: (index: number) => void;
  revision: number;
}

const underlineColor: Record<Suggestion["type"], string> = {
  grammar: "bg-fe",
  spelling: "bg-amber-500",
  punctuation: "bg-blue-500",
};

function InlineHighlighterBase({
  element,
  suggestions,
  dismissed,
  onAccept,
  revision,
}: InlineHighlighterProps) {
  const fullText = getTextFromElement(element);

  const segments = useMemo(() => {
    const bounds = element.getBoundingClientRect();
    const out: {
      s: Suggestion;
      i: number;
      key: string;
      style: CSSProperties;
      colorClass: string;
    }[] = [];

    suggestions.forEach((s, i) => {
      if (dismissed.has(i)) return;
      const range = findSuggestionRange(element, s);
      if (!range) return;

      const rects = measureRanges(element, range.start, range.length);
      rects.forEach((r, ri) => {
        if (r.width <= 0) return;
        if (r.top + r.height < bounds.top - 1 || r.top > bounds.bottom + 1) {
          return;
        }
        const left = Math.max(r.left, bounds.left);
        const right = Math.min(r.left + r.width, bounds.right);
        const width = right - left;
        if (width <= 0) return;

        out.push({
          s,
          i,
          key: `${i}-${ri}`,
          colorClass: underlineColor[s.type],
          style: {
            position: "fixed",
            top: `${Math.round(r.top + r.height - 2)}px`,
            left: `${Math.round(left)}px`,
            width: `${Math.round(width)}px`,
            height: "2px",
            pointerEvents: "auto",
            cursor: "pointer",
          },
        });
      });
    });

    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [element, suggestions, dismissed, fullText, revision]);

  if (!segments.length || !fullText) return null;

  return (
    <div className="pointer-events-none" aria-hidden="true">
      {segments.map(({ s, i, key, style, colorClass }) => (
        <span
          key={key}
          className={`block rounded-sm opacity-90 transition-opacity hover:opacity-100 ${colorClass}`}
          style={style}
          title={s.message}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => onAccept(i)}
        />
      ))}
    </div>
  );
}

export const InlineHighlighter = memo(InlineHighlighterBase);
