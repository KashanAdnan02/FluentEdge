import { StrictMode, useCallback, useEffect, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import {
  EXTENSION_MESSAGES,
  type Suggestion,
  type UserPreferences,
} from "@fluentedge/shared";
import { requestAnalysis, clearAnalysisState } from "./analyze";
import {
  applySuggestion,
  getAnalyzeText,
  getElementRect,
  getTextFromElement,
  isEditableElement,
  setTextInElement,
  type EditableElement,
} from "./field-utils";
import { EditorOverlay } from "./components/EditorOverlay";
import { InlineHighlighter } from "./components/InlineHighlighter";
import overlayStyles from "../styles/tailwind.css?inline";
import interLatinUrl from "@fontsource-variable/inter/files/inter-latin-wght-normal.woff2?url";

const HOST_ID = "fluentedge-root";
const FONT_STYLE_ID = "fluentedge-font";
// Circle suggestion button — positioned inside the field's right edge.
const PILL_SIZE = 28;
const PILL_GAP = 8;

// @font-face declared in the host document is also resolvable inside our
// shadow DOM, so we inject Inter once and reference it from overlay.css.
function injectFont() {
  if (document.getElementById(FONT_STYLE_ID)) return;
  const style = document.createElement("style");
  style.id = FONT_STYLE_ID;
  style.textContent = `@font-face{font-family:'Inter Variable';font-style:normal;font-display:swap;font-weight:100 900;src:url("${interLatinUrl}") format('woff2-variations');}`;
  (document.head ?? document.documentElement).appendChild(style);
}
const attachedElements = new WeakSet<EditableElement | HTMLElement>();
const roots = new WeakMap<EditableElement | HTMLElement, Root>();

function createShadowHost(): HTMLElement {
  let host = document.getElementById(HOST_ID);
  if (host) return host;

  host = document.createElement("div");
  host.id = HOST_ID;
  host.style.all = "initial";
  document.documentElement.appendChild(host);
  return host;
}

interface FieldAssistantProps {
  element: EditableElement | HTMLElement;
}

function FieldAssistant({ element }: FieldAssistantProps) {
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [dismissed, setDismissed] = useState<Set<number>>(new Set());
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string>();
  const [panelOpen, setPanelOpen] = useState(false);
  const [position, setPosition] = useState({ top: 0, left: 0 });
  const [settings, setSettings] = useState<UserPreferences>({
    language: "en",
    autoCheck: true,
    enabledSites: [],
    debounceMs: 800,
    showInlineHighlights: true,
    hasGroqApiKey: false,
  });
  const [isFocused, setIsFocused] = useState(false);
  const [hasTyped, setHasTyped] = useState(false);
  const [rephrasing, setRephrasing] = useState(false);
  // Bumped on scroll/resize/typing so inline underlines re-measure their layout.
  const [revision, setRevision] = useState(0);

  const updatePosition = useCallback(() => {
    const rect = getElementRect(element);
    setPosition({
      top: rect.top + rect.height / 2 - PILL_SIZE / 2,
      left: rect.right - PILL_SIZE - PILL_GAP,
    });
  }, [element]);

  const runAnalysis = useCallback(() => {
    setError(undefined);
    void requestAnalysis(
      element,
      settings.debounceMs,
      settings.autoCheck,
      (result, err) => {
        setSuggestions(result);
        setDismissed(new Set());
        setLoading(false);
        setError(err);
      },
      () => setLoading(true),
    );
  }, [element, settings.autoCheck, settings.debounceMs]);

  useEffect(() => {
    void chrome.storage.local.get("feSettings").then((result) => {
      if (result.feSettings) {
        setSettings((prev) => ({ ...prev, ...result.feSettings }));
      }
    });
    const listener = (
      changes: Record<string, chrome.storage.StorageChange>,
      areaName: string,
    ) => {
      if (areaName !== "local" || !changes.feSettings?.newValue) return;
      setSettings((prev) => ({
        ...prev,
        ...(changes.feSettings?.newValue as Partial<UserPreferences>),
      }));
    };
    chrome.storage.onChanged.addListener(listener);
    return () => {
      chrome.storage.onChanged.removeListener(listener);
    };
  }, []);

  useEffect(() => {
    if (!settings.autoCheck) {
      setLoading(false);
    }
  }, [settings.autoCheck]);

  useEffect(() => {
    if (settings.autoCheck && document.activeElement === element) {
      runAnalysis();
    }
  }, [element, runAnalysis, settings.autoCheck]);

  useEffect(() => {
    updatePosition();

    // Coalesce scroll/resize bursts into one layout read per animation frame.
    let rafId = 0;
    const scheduleReposition = () => {
      if (rafId) return;
      rafId = requestAnimationFrame(() => {
        rafId = 0;
        updatePosition();
        setRevision((r) => r + 1);
      });
    };

    const onInput = () => {
      const isCurrentFocus = document.activeElement === element;
      setIsFocused(isCurrentFocus);
      const hasText = getAnalyzeText(element).text.length > 0;
      setHasTyped(hasText);
      scheduleReposition();
      runAnalysis();
    };
    const onFocus = () => {
      setIsFocused(true);
      setHasTyped(getAnalyzeText(element).text.length > 0);
      scheduleReposition();
    };
    const onBlur = () => {
      setIsFocused(false);
      setPanelOpen(false);
    };

    element.addEventListener("input", onInput);
    element.addEventListener("focus", onFocus);
    element.addEventListener("blur", onBlur);
    window.addEventListener("scroll", scheduleReposition, true);
    window.addEventListener("resize", scheduleReposition);

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      element.removeEventListener("input", onInput);
      element.removeEventListener("focus", onFocus);
      element.removeEventListener("blur", onBlur);
      window.removeEventListener("scroll", scheduleReposition, true);
      window.removeEventListener("resize", scheduleReposition);
      clearAnalysisState(element);
    };
  }, [element, runAnalysis, updatePosition]);

  const handleAccept = (index: number) => {
    const s = suggestions[index];
    if (!s) return;
    // Replaces the matched original text in place; ignores caret position.
    const applied = applySuggestion(element, s);
    if (!applied) return;
    // Drop the applied item but keep the panel open so several fixes can be
    // accepted in a row. Re-analysis (from the input event) refreshes offsets.
    setSuggestions((prev) => prev.filter((_, i) => i !== index));
    setDismissed(new Set());
  };

  const handleDismiss = (index: number) => {
    setSuggestions((prev) => prev.filter((_, i) => i !== index));
    setDismissed(new Set());
  };

  const handleRephrase = useCallback(async () => {
    const text = getTextFromElement(element);
    if (!text.trim() || rephrasing) return;
    setRephrasing(true);
    setError(undefined);
    try {
      const result = await chrome.runtime.sendMessage({
        type: EXTENSION_MESSAGES.REPHRASE_TEXT,
        payload: { text, language: settings.language },
      });
      if (result?.error) {
        setError(result.error as string);
      } else if (result?.text) {
        setTextInElement(element, result.text as string);
        setHasTyped(result.text.trim().length > 0);
        runAnalysis();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Rephrase failed");
    } finally {
      setRephrasing(false);
    }
  }, [element, rephrasing, runAnalysis, settings.language]);

  return (
    <div
      className="fe-root"
      style={{
        position: "fixed",
        top: position.top,
        left: position.left,
        zIndex: 2147483646,
      }}
    >
      {settings.showInlineHighlights && isFocused && hasTyped && (
        <InlineHighlighter
          element={element}
          suggestions={suggestions}
          dismissed={dismissed}
          onAccept={handleAccept}
          revision={revision}
        />
      )}
      <EditorOverlay
        suggestions={suggestions}
        dismissed={dismissed}
        error={error}
        loading={loading}
        visible={isFocused && hasTyped}
        panelOpen={panelOpen}
        onOpenPanel={() => setPanelOpen(true)}
        onClosePanel={() => setPanelOpen(false)}
        onTogglePanel={() => setPanelOpen((o) => !o)}
        onAccept={handleAccept}
        onDismiss={handleDismiss}
        onRephrase={() => void handleRephrase()}
        rephrasing={rephrasing}
      />
    </div>
  );
}

function mountForElement(element: EditableElement | HTMLElement) {
  if (attachedElements.has(element)) return;
  attachedElements.add(element);

  injectFont();
  const host = createShadowHost();
  let shadow = host.shadowRoot;
  if (!shadow) {
    shadow = host.attachShadow({ mode: "open" });
    const style = document.createElement("style");
    style.textContent = overlayStyles;
    shadow.appendChild(style);
  }

  const container = document.createElement("div");
  shadow.appendChild(container);

  const root = createRoot(container);
  roots.set(element, root);
  root.render(
    <StrictMode>
      <FieldAssistant element={element} />
    </StrictMode>,
  );
}

function scanForEditables(root: ParentNode = document.body) {
  const selectors = [
    "textarea:not([data-fluentedge-ignore])",
    'input[type="text"]:not([data-fluentedge-ignore])',
    'input[type="email"]:not([data-fluentedge-ignore])',
    'input[type="search"]:not([data-fluentedge-ignore])',
    '[contenteditable="true"]:not([data-fluentedge-ignore])',
  ];

  for (const selector of selectors) {
    root.querySelectorAll(selector).forEach((el) => {
      if (isEditableElement(el)) {
        mountForElement(el);
      }
    });
  }
}

function init() {
  scanForEditables();

  const observer = new MutationObserver((mutations) => {
    for (const mutation of mutations) {
      mutation.addedNodes.forEach((node) => {
        if (node instanceof HTMLElement) {
          if (isEditableElement(node)) {
            mountForElement(node);
          }
          scanForEditables(node);
        }
      });
    }
  });

  observer.observe(document.body, { childList: true, subtree: true });

  document.addEventListener(
    "focusin",
    (e) => {
      const target = e.target;
      if (target instanceof Element && isEditableElement(target)) {
        mountForElement(target);
      }
    },
    true,
  );
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", init);
} else {
  init();
}
