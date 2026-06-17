import type { AuthTokens } from "@fluentedge/shared";
import type { UserPreferences } from "@fluentedge/shared";

const ACCESS_TOKEN_KEY = "accessToken";
const REFRESH_TOKEN_KEY = "refreshToken";
const ENABLED_KEY = "enabled";
const SETTINGS_KEY = "feSettings";
const GROQ_KEY = "feGroqKey";

const DEFAULT_SETTINGS: UserPreferences = {
  language: "en",
  autoCheck: true,
  enabledSites: [],
  debounceMs: 800,
  showInlineHighlights: true,
  hasGroqApiKey: false,
};

export async function getAccessToken(): Promise<string | null> {
  const result = await chrome.storage.session.get(ACCESS_TOKEN_KEY);
  return (result[ACCESS_TOKEN_KEY] as string) ?? null;
}

export async function getRefreshToken(): Promise<string | null> {
  const result = await chrome.storage.local.get(REFRESH_TOKEN_KEY);
  return (result[REFRESH_TOKEN_KEY] as string) ?? null;
}

export async function storeTokens(tokens: AuthTokens): Promise<void> {
  await chrome.storage.session.set({ [ACCESS_TOKEN_KEY]: tokens.accessToken });
  await chrome.storage.local.set({ [REFRESH_TOKEN_KEY]: tokens.refreshToken });
}

export async function clearTokens(): Promise<void> {
  await chrome.storage.session.remove(ACCESS_TOKEN_KEY);
  await chrome.storage.local.remove(REFRESH_TOKEN_KEY);
}

export async function isExtensionEnabled(): Promise<boolean> {
  const result = await chrome.storage.local.get(ENABLED_KEY);
  return result[ENABLED_KEY] !== false;
}

export async function setExtensionEnabled(enabled: boolean): Promise<void> {
  await chrome.storage.local.set({ [ENABLED_KEY]: enabled });
}

export async function getSettings(): Promise<UserPreferences> {
  const [result, personalKey] = await Promise.all([
    chrome.storage.local.get(SETTINGS_KEY),
    getPersonalGroqKey(),
  ]);
  return {
    ...DEFAULT_SETTINGS,
    ...(result[SETTINGS_KEY] as Partial<UserPreferences> | undefined),
    hasGroqApiKey: Boolean(personalKey),
  };
}

export async function setSettings(settings: UserPreferences): Promise<void> {
  await chrome.storage.local.set({ [SETTINGS_KEY]: settings });
}

export async function getPersonalGroqKey(): Promise<string | null> {
  const result = await chrome.storage.local.get(GROQ_KEY);
  return (result[GROQ_KEY] as string) ?? null;
}

export async function setPersonalGroqKey(key: string): Promise<void> {
  if (key) {
    await chrome.storage.local.set({ [GROQ_KEY]: key });
  } else {
    await chrome.storage.local.remove(GROQ_KEY);
  }
}

export async function getValidAccessToken(): Promise<string | null> {
  const access = await getAccessToken();
  if (access) return access;

  const refresh = await getRefreshToken();
  if (!refresh) return null;

  const { API_URL } = await import("./api.js");
  const response = await fetch(`${API_URL}/v1/auth/refresh`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ refreshToken: refresh }),
  });

  if (!response.ok) {
    await clearTokens();
    return null;
  }

  const tokens = (await response.json()) as AuthTokens;
  await storeTokens(tokens);
  return tokens.accessToken;
}
