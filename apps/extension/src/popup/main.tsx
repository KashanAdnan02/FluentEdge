import { StrictMode, useEffect, useState, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import {
  EXTENSION_MESSAGES,
  type LoginRequest,
  type RegisterRequest,
  type UserPreferences,
} from "@fluentedge/shared";
import { getRefreshToken } from "../lib/storage";
import "@fontsource-variable/inter";
import "../styles/tailwind.css";

type Mode = "login" | "register";

const DELAY_OPTIONS = [
  { value: 350, label: "Fast" },
  { value: 800, label: "Balanced" },
  { value: 1200, label: "Relaxed" },
];

function Toggle({
  on,
  onToggle,
  disabled,
  label,
}: {
  on: boolean;
  onToggle: () => void;
  disabled?: boolean;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      onClick={onToggle}
      className={[
        "relative h-[27px] w-[46px] shrink-0 rounded-full border-0 p-0 cursor-pointer transition-colors duration-300",
        "disabled:cursor-not-allowed disabled:opacity-55",
        on ? "bg-fe" : "bg-gray-300",
      ].join(" ")}
    >
      <span
        className={[
          "absolute top-[3px] left-[3px] h-[21px] w-[21px] rounded-full bg-white shadow-md transition-transform duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)]",
          on ? "translate-x-[19px]" : "translate-x-0",
        ].join(" ")}
      />
    </button>
  );
}

function Card({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-3.5 shadow-sm transition-all hover:-translate-y-0.5 hover:border-fe-line hover:shadow-md">
      {children}
    </div>
  );
}

function PopupApp() {
  const [enabled, setEnabled] = useState(true);
  const [loggedIn, setLoggedIn] = useState(false);
  const [email, setEmail] = useState("");
  const [settings, setSettings] = useState<UserPreferences>({
    language: "en",
    autoCheck: true,
    enabledSites: [],
    debounceMs: 800,
    showInlineHighlights: true,
    hasGroqApiKey: false,
  });
  const [groqApiKeyInput, setGroqApiKeyInput] = useState("");
  const [savingSettings, setSavingSettings] = useState(false);

  const [accountOpen, setAccountOpen] = useState(false);
  const [mode, setMode] = useState<Mode>("login");
  const [authEmail, setAuthEmail] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState("");
  const [ready, setReady] = useState(false);

  useEffect(() => {
    void (async () => {
      const stored = await chrome.storage.local.get(["enabled", "userEmail"]);
      const refresh = await getRefreshToken();
      setLoggedIn(!!refresh);
      setEnabled(stored.enabled !== false);
      if (stored.userEmail) setEmail(stored.userEmail as string);

      const prefs = await chrome.runtime.sendMessage({
        type: EXTENSION_MESSAGES.GET_PREFERENCES,
      });
      if (prefs && !prefs.error) setSettings(prefs as UserPreferences);
      setReady(true);
    })();
  }, []);

  async function saveSettings(
    patch: Partial<UserPreferences> & { groqApiKey?: string },
  ) {
    setSavingSettings(true);
    setSettings((prev) => ({ ...prev, ...patch }));
    const result = await chrome.runtime.sendMessage({
      type: EXTENSION_MESSAGES.UPDATE_PREFERENCES,
      payload: patch,
    });
    setSavingSettings(false);
    if (result && !result.error) {
      setSettings(result as UserPreferences);
      if (patch.groqApiKey !== undefined) setGroqApiKeyInput("");
    }
  }

  async function toggleEnabled() {
    const next = !enabled;
    setEnabled(next);
    await chrome.runtime.sendMessage({
      type: EXTENSION_MESSAGES.SET_ENABLED,
      payload: { enabled: next },
    });
  }

  async function handleAuth(e: React.FormEvent) {
    e.preventDefault();
    setAuthError("");
    setAuthLoading(true);
    const payload: LoginRequest | RegisterRequest = {
      email: authEmail,
      password: authPassword,
    };
    const type =
      mode === "login"
        ? EXTENSION_MESSAGES.AUTH_LOGIN
        : EXTENSION_MESSAGES.AUTH_REGISTER;
    try {
      const result = await chrome.runtime.sendMessage({ type, payload });
      if (result?.error) {
        setAuthError(result.error);
      } else {
        setLoggedIn(true);
        setEmail(authEmail);
        setAuthPassword("");
        setAccountOpen(false);
        await chrome.storage.local.set({ userEmail: authEmail });
        const prefs = await chrome.runtime.sendMessage({
          type: EXTENSION_MESSAGES.GET_PREFERENCES,
        });
        if (prefs && !prefs.error) setSettings(prefs as UserPreferences);
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setAuthLoading(false);
    }
  }

  async function handleLogout() {
    await chrome.runtime.sendMessage({ type: EXTENSION_MESSAGES.AUTH_LOGOUT });
    setLoggedIn(false);
    setAccountOpen(false);
  }

  const inputClass =
    "w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-[0.85rem] text-fe-ink outline-none transition-shadow placeholder:text-gray-400 focus:border-fe focus:ring-[3px] focus:ring-fe/20";

  return (
    <div
      className={[
        "w-[344px] overflow-hidden bg-gradient-to-br from-fe-light/80 via-white to-white p-[18px]",
        ready ? "animate-fe-fade-up opacity-100" : "opacity-0",
      ].join(" ")}
    >
      <header className="mb-4 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <span className="flex h-[38px] w-[38px] items-center justify-center rounded-xl bg-fe text-white shadow-[0_14px_32px_-14px_rgba(10,201,61,0.6)]">
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
              <circle cx="12" cy="12" r="4" fill="currentColor" />
            </svg>
          </span>
          <div>
            <h1 className="m-0 text-[1.08rem] font-bold tracking-tight leading-tight">
              FluentEdge<span className="text-fe">.</span>
            </h1>
            <p className="m-0 mt-0.5 text-[0.72rem] font-medium text-fe-muted">
              Writing assistant
            </p>
          </div>
        </div>
        <Toggle
          on={enabled}
          onToggle={() => void toggleEnabled()}
          label="Toggle FluentEdge"
        />
      </header>

      <section
        className={[
          "mb-4 flex items-center gap-3 rounded-2xl px-4 py-3.5 transition-all duration-300",
          enabled
            ? "bg-fe text-white shadow-[0_14px_32px_-14px_rgba(10,201,61,0.6)]"
            : "border border-gray-200 bg-white text-fe-muted shadow-sm grayscale",
        ].join(" ")}
      >
        <span className="relative flex h-[18px] w-[18px] shrink-0 items-center justify-center">
          {enabled && (
            <span className="absolute inset-0 animate-ping rounded-full bg-white/50" />
          )}
          <span
            className={[
              "relative z-10 h-2.5 w-2.5 rounded-full",
              enabled ? "bg-white" : "bg-gray-400",
            ].join(" ")}
          />
        </span>
        <div className="flex flex-col leading-snug">
          <strong className="text-[0.95rem] font-bold">
            {enabled ? "You're all set" : "Paused"}
          </strong>
          <span className="text-[0.78rem] opacity-90">
            {enabled
              ? "Just start typing — we'll check it for you."
              : "Turn it back on whenever you're ready."}
          </span>
        </div>
      </section>

      <div className="flex flex-col gap-2.5">
        <Card>
          <div className="flex items-center justify-between gap-3">
            <div className="flex flex-col gap-px">
              <strong className="text-[0.88rem] font-semibold">Auto-check</strong>
              <span className="text-[0.74rem] text-fe-muted">Check as you type</span>
            </div>
            <Toggle
              on={settings.autoCheck}
              onToggle={() => void saveSettings({ autoCheck: !settings.autoCheck })}
              disabled={savingSettings}
              label="Toggle auto-check"
            />
          </div>
          <div className="my-3 h-px bg-gray-100" />
          <div className="flex items-center justify-between gap-3">
            <div className="flex flex-col gap-px">
              <strong className="text-[0.88rem] font-semibold">
                Inline highlights
              </strong>
              <span className="text-[0.74rem] text-fe-muted">
                Underline issues in place
              </span>
            </div>
            <Toggle
              on={settings.showInlineHighlights}
              onToggle={() =>
                void saveSettings({
                  showInlineHighlights: !settings.showInlineHighlights,
                })
              }
              disabled={savingSettings}
              label="Toggle inline highlights"
            />
          </div>
        </Card>

        <Card>
          <div className="mb-2.5 flex flex-col gap-px">
            <strong className="text-[0.88rem] font-semibold">Typing delay</strong>
            <span className="text-[0.74rem] text-fe-muted">
              How soon to check after you pause
            </span>
          </div>
          <div className="grid grid-cols-3 gap-1 rounded-xl border border-gray-200 bg-gray-50 p-1">
            {DELAY_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                className={[
                  "rounded-lg border-0 py-2 text-[0.78rem] font-semibold cursor-pointer transition-all",
                  settings.debounceMs === opt.value
                    ? "bg-white text-fe-dark shadow-sm"
                    : "bg-transparent text-fe-muted hover:text-fe-ink",
                ].join(" ")}
                onClick={() => void saveSettings({ debounceMs: opt.value })}
                disabled={savingSettings}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </Card>

        <Card>
          <div className="mb-2.5 flex flex-col gap-px">
            <strong className="text-[0.88rem] font-semibold">Personal Groq key</strong>
            <span className="text-[0.74rem] text-fe-muted">
              Optional — uses our key by default
            </span>
          </div>
          <div className="flex gap-2">
            <input
              type="password"
              className={inputClass}
              value={groqApiKeyInput}
              onChange={(e) => setGroqApiKeyInput(e.target.value)}
              placeholder={settings.hasGroqApiKey ? "•••••••• saved" : "gsk_..."}
            />
            {settings.hasGroqApiKey && !groqApiKeyInput && (
              <button
                type="button"
                className="shrink-0 rounded-xl border-0 bg-fe-light px-3.5 py-2 text-[0.82rem] font-semibold text-fe-dark cursor-pointer hover:bg-fe-line disabled:opacity-55"
                onClick={() => void saveSettings({ groqApiKey: "" })}
                disabled={savingSettings}
              >
                Remove
              </button>
            )}
            {groqApiKeyInput.length > 0 && (
              <button
                type="button"
                className="shrink-0 rounded-xl border-0 bg-fe px-3.5 py-2 text-[0.82rem] font-semibold text-white cursor-pointer shadow-[0_6px_16px_-8px_rgba(10,201,61,0.8)] hover:brightness-105 disabled:opacity-55"
                onClick={() => void saveSettings({ groqApiKey: groqApiKeyInput })}
                disabled={savingSettings || groqApiKeyInput.length < 20}
              >
                Save
              </button>
            )}
          </div>
        </Card>
      </div>

      <footer className="mt-4 border-t border-gray-200 pt-3.5">
        {loggedIn ? (
          <div className="flex items-center justify-between gap-2.5 text-[0.82rem] text-fe-muted">
            <span>
              Synced as <strong className="font-semibold text-fe-ink">{email || "your account"}</strong>
            </span>
            <button
              type="button"
              className="rounded-xl border-0 bg-fe-light px-3.5 py-2 text-[0.82rem] font-semibold text-fe-dark cursor-pointer hover:bg-fe-line"
              onClick={() => void handleLogout()}
            >
              Sign out
            </button>
          </div>
        ) : (
          <>
            <button
              type="button"
              className="flex w-full items-center gap-2 rounded-lg border-0 bg-transparent px-0.5 py-1 text-[0.82rem] font-semibold text-fe-ink cursor-pointer hover:text-fe-dark"
              onClick={() => setAccountOpen((o) => !o)}
            >
              <span>Sync across devices</span>
              <span className="rounded-full bg-fe-light px-2 py-0.5 text-[0.66rem] font-semibold text-fe-muted">
                optional
              </span>
              <svg
                className={[
                  "ml-auto text-fe-muted transition-transform duration-300",
                  accountOpen ? "rotate-180 text-fe-dark" : "",
                ].join(" ")}
                viewBox="0 0 24 24"
                width="16"
                height="16"
              >
                <path
                  d="M6 9l6 6 6-6"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </button>
            <div
              className="grid transition-[grid-template-rows] duration-300 ease-out"
              style={{ gridTemplateRows: accountOpen ? "1fr" : "0fr" }}
            >
              <form
                className="flex flex-col gap-2 overflow-hidden pt-2.5"
                onSubmit={(e) => void handleAuth(e)}
              >
                <input
                  type="email"
                  className={inputClass}
                  value={authEmail}
                  onChange={(e) => setAuthEmail(e.target.value)}
                  placeholder="you@email.com"
                  required
                  autoComplete="email"
                />
                <input
                  type="password"
                  className={inputClass}
                  value={authPassword}
                  onChange={(e) => setAuthPassword(e.target.value)}
                  placeholder="Password"
                  required
                  minLength={8}
                  autoComplete={
                    mode === "login" ? "current-password" : "new-password"
                  }
                />
                {authError && (
                  <p className="m-0 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-[0.78rem] text-red-600">
                    {authError}
                  </p>
                )}
                <button
                  type="submit"
                  className="w-full rounded-xl border-0 bg-fe py-2.5 text-[0.82rem] font-semibold text-white cursor-pointer shadow-[0_6px_16px_-8px_rgba(10,201,61,0.8)] hover:brightness-105 disabled:opacity-55"
                  disabled={authLoading}
                >
                  {authLoading
                    ? "Please wait…"
                    : mode === "login"
                      ? "Sign in"
                      : "Create account"}
                </button>
                <button
                  type="button"
                  className="border-0 bg-transparent py-0.5 text-[0.78rem] font-semibold text-fe-dark cursor-pointer hover:opacity-75"
                  onClick={() => setMode(mode === "login" ? "register" : "login")}
                >
                  {mode === "login"
                    ? "New here? Create an account"
                    : "Already have an account? Sign in"}
                </button>
              </form>
            </div>
          </>
        )}
      </footer>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <PopupApp />
  </StrictMode>,
);
