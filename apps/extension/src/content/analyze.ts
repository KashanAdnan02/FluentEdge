import type { Suggestion } from "@fluentedge/shared";
import { EXTENSION_MESSAGES } from "@fluentedge/shared";
import type { EditableElement } from "./field-utils";
import { getAnalyzeText } from "./field-utils";

interface AnalyzeState {
  lastText: string;
  lastSuggestions: Suggestion[];
  timer: ReturnType<typeof setTimeout> | null;
  requestId: number;
}

const stateByElement = new WeakMap<EditableElement | HTMLElement, AnalyzeState>();

function getState(el: EditableElement | HTMLElement): AnalyzeState {
  let state = stateByElement.get(el);
  if (!state) {
    state = {
      lastText: "",
      lastSuggestions: [],
      timer: null,
      requestId: 0,
    };
    stateByElement.set(el, state);
  }
  return state;
}

export async function requestAnalysis(
  el: EditableElement | HTMLElement,
  debounceMs: number,
  autoCheck: boolean,
  onResult: (suggestions: Suggestion[], error?: string) => void,
  onPending?: () => void,
): Promise<void> {
  const state = getState(el);
  const { text } = getAnalyzeText(el);

  if (state.timer) {
    clearTimeout(state.timer);
    state.timer = null;
  }

  if (!text) {
    state.lastText = "";
    state.lastSuggestions = [];
    onResult([]);
    return;
  }

  if (text === state.lastText) {
    onResult(state.lastSuggestions);
    return;
  }

  if (!autoCheck) {
    onResult(state.lastSuggestions);
    return;
  }

  onPending?.();

  state.timer = setTimeout(async () => {
    state.timer = null;
    const requestId = ++state.requestId;
    state.lastText = text;

    try {
      const result = await chrome.runtime.sendMessage({
        type: EXTENSION_MESSAGES.ANALYZE_TEXT,
        payload: { text, language: "en" },
      });

      if (requestId !== state.requestId) return;

      if (result?.error) {
        state.lastSuggestions = [];
        onResult([], result.error as string);
        return;
      }

      const suggestions = result.suggestions ?? [];
      state.lastSuggestions = suggestions;
      onResult(suggestions);
    } catch (error) {
      if (requestId !== state.requestId) return;
      state.lastSuggestions = [];
      onResult(
        [],
        error instanceof Error ? error.message : "Analysis failed",
      );
    }
  }, debounceMs);
}

export function clearAnalysisState(el: EditableElement | HTMLElement): void {
  const state = stateByElement.get(el);
  if (state?.timer) clearTimeout(state.timer);
  stateByElement.delete(el);
}
