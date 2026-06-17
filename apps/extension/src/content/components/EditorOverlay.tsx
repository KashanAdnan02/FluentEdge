import type { Suggestion } from "@fluentedge/shared";

interface EditorOverlayProps {
  suggestions: Suggestion[];
  dismissed: Set<number>;
  error?: string;
  loading: boolean;
  visible: boolean;
  panelOpen: boolean;
  rephrasing: boolean;
  onOpenPanel: () => void;
  onClosePanel: () => void;
  onTogglePanel: () => void;
  onAccept: (index: number) => void;
  onDismiss: (index: number) => void;
  onRephrase: () => void;
}

const typeBadge: Record<Suggestion["type"], string> = {
  grammar: "bg-fe-light text-fe-dark",
  spelling: "bg-amber-100 text-amber-800",
  punctuation: "bg-blue-100 text-blue-800",
};

export function EditorOverlay({
  suggestions,
  dismissed,
  error,
  loading,
  visible,
  panelOpen,
  rephrasing,
  onOpenPanel,
  onClosePanel,
  onTogglePanel,
  onAccept,
  onDismiss,
  onRephrase,
}: EditorOverlayProps) {
  const activeSuggestions = suggestions.filter((_, i) => !dismissed.has(i));
  const count = activeSuggestions.length;

  if (!visible) return null;

  return (
    <>
      <button
        type="button"
        className={[
          "relative flex h-2 w-2 shrink-0 items-center justify-center rounded-full border-0 p-0",
          "bg-fe text-white cursor-pointer",
          "shadow-[0_4px_14px_-4px_rgba(10,201,61,0.55)]",
          "transition-all duration-200 ease-out",
          "hover:scale-110 hover:shadow-[0_6px_18px_-4px_rgba(10,201,61,0.75)]",
          "active:scale-95",
          "animate-fe-pop-in",
          loading ? "animate-fe-breathe" : "",
          !loading && count === 0 ? "bg-fe/60" : "",
        ]
          .filter(Boolean)
          .join(" ")}
        onMouseDown={(e) => e.preventDefault()}
        onClick={onTogglePanel}
        onMouseEnter={onOpenPanel}
        title="FluentEdge suggestions"
        aria-label={
          loading
            ? "Checking text"
            : count > 0
              ? `${count} suggestion${count === 1 ? "" : "s"}`
              : "No issues found"
        }
      >
        {loading ? (
          <span className="h-2 w-2 rounded-full bg-white/90 animate-pulse" />
        ) : count > 0 ? (
          <span className="text-[10px] font-bold leading-none">{count}</span>
        ) : null}
      </button>

      {panelOpen && (
        <aside
          className="absolute top-1/2 right-[calc(100%+10px)] z-[2147483647] flex w-[290px] max-h-[360px] -translate-y-1/2 flex-col overflow-hidden rounded-2xl border border-fe-line bg-white shadow-[0_18px_44px_-16px_rgba(13,42,29,0.4)] origin-right animate-fe-slide-in"
          onMouseDown={(e) => e.preventDefault()}
        >
          <header className="flex items-center justify-between bg-fe px-3.5 py-3 text-white">
            <strong className="text-sm font-bold">Suggestions</strong>
            <button
              type="button"
              className="flex h-[22px] w-[22px] items-center justify-center rounded-full border-0 bg-white/20 text-base leading-none text-white cursor-pointer transition-colors hover:bg-white/35"
              onClick={onClosePanel}
              aria-label="Close"
            >
              ×
            </button>
          </header>

          <button
            type="button"
            className="mx-3 mt-2.5 flex items-center justify-center gap-1.5 rounded-xl border border-fe-line bg-fe-light px-3 py-2 text-[0.82rem] font-bold text-fe-dark cursor-pointer transition-all hover:-translate-y-px hover:bg-fe hover:text-white hover:border-transparent hover:shadow-[0_8px_18px_-6px_rgba(10,201,61,0.7)] disabled:cursor-progress disabled:opacity-70"
            onClick={onRephrase}
            disabled={rephrasing}
          >
            <svg
              className={`h-[15px] w-[15px] shrink-0 ${rephrasing ? "animate-spin" : ""}`}
              viewBox="0 0 24 24"
              aria-hidden="true"
            >
              <path
                fill="currentColor"
                d="M12 2.5l1.6 4.1 4.1 1.6-4.1 1.6L12 13.9l-1.6-4.1L6.3 8.2l4.1-1.6L12 2.5zM5 14l.9 2.3 2.3.9-2.3.9L5 20.4l-.9-2.3L1.8 17l2.3-.9L5 14zm12 .5l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7.7-1.8z"
              />
            </svg>
            {rephrasing ? "Rephrasing…" : "Rephrase with AI"}
          </button>

          <div className="flex-1 overflow-y-auto p-3">
            {loading && (
              <p className="m-0 py-2.5 text-center text-[0.85rem] italic text-fe-muted">
                Checking…
              </p>
            )}
            {error && (
              <p className="m-0 text-[0.85rem] text-red-600">{error}</p>
            )}
            {!error && count === 0 && !loading && (
              <p className="m-0 py-2.5 text-center text-[0.85rem] text-fe-muted">
                No issues found.
              </p>
            )}
            {activeSuggestions.map((s, i) => {
              const originalIndex = suggestions.indexOf(s);
              return (
                <div
                  key={`${s.offset}-${s.length}-${i}`}
                  className="mb-2.5 rounded-xl border border-fe-line bg-[#fbfffd] p-2.5 last:mb-0 animate-fe-fade-up"
                >
                  <span
                    className={`mb-1.5 inline-block rounded-full px-2 py-0.5 text-[9px] font-extrabold uppercase tracking-wide ${typeBadge[s.type]}`}
                  >
                    {s.type}
                  </span>
                  <p className="m-0 mb-1 text-[13px] text-fe-ink">{s.message}</p>
                  <p className="m-0 mb-2 text-[13px] text-fe-muted">
                    →{" "}
                    <em className="font-bold not-italic text-fe-dark">
                      {s.replacement}
                    </em>
                  </p>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      className="rounded-lg border-0 bg-fe px-3 py-1.5 text-xs font-semibold text-white cursor-pointer transition-shadow hover:shadow-[0_6px_14px_-4px_rgba(10,201,61,0.65)] active:scale-[0.97]"
                      onClick={() => onAccept(originalIndex)}
                    >
                      Accept
                    </button>
                    <button
                      type="button"
                      className="rounded-lg border border-fe-line bg-white px-3 py-1.5 text-xs font-semibold text-fe-ink cursor-pointer active:scale-[0.97]"
                      onClick={() => onDismiss(originalIndex)}
                    >
                      Dismiss
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </aside>
      )}
    </>
  );
}
