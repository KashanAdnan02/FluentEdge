import {
  EXTENSION_MESSAGES,
  type AnalyzeRequest,
  type AnalyzeResponse,
  type AuthTokens,
  type LoginRequest,
  type RegisterRequest,
  type RephraseRequest,
  type RephraseResponse,
  type UserPreferences,
} from "@fluentedge/shared";
import { apiFetch } from "./lib/api.js";
import {
  clearTokens,
  getPersonalGroqKey,
  getSettings,
  getValidAccessToken,
  isExtensionEnabled,
  setPersonalGroqKey,
  setSettings,
  setExtensionEnabled,
  storeTokens,
} from "./lib/storage.js";

chrome.alarms.create("refresh-token", { periodInMinutes: 10 });

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name === "refresh-token") {
    await getValidAccessToken();
  }
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  void handleMessage(message).then(sendResponse);
  return true;
});

async function handleMessage(message: { type: string; payload?: unknown }) {
  switch (message.type) {
    case EXTENSION_MESSAGES.GET_ACCESS_TOKEN:
      return { token: await getValidAccessToken() };

    case EXTENSION_MESSAGES.AUTH_LOGIN: {
      try {
        const tokens = await apiFetch<AuthTokens>(
          "/v1/auth/login",
          {
            method: "POST",
            body: JSON.stringify(message.payload as LoginRequest),
          },
        );
        await storeTokens(tokens);
        return { ok: true, email: (message.payload as LoginRequest).email };
      } catch (error) {
        return {
          error: error instanceof Error ? error.message : "Login failed",
        };
      }
    }

    case EXTENSION_MESSAGES.AUTH_REGISTER: {
      try {
        const tokens = await apiFetch<AuthTokens>(
          "/v1/auth/register",
          {
            method: "POST",
            body: JSON.stringify(message.payload as RegisterRequest),
          },
        );
        await storeTokens(tokens);
        return { ok: true, email: (message.payload as RegisterRequest).email };
      } catch (error) {
        return {
          error: error instanceof Error ? error.message : "Registration failed",
        };
      }
    }

    case EXTENSION_MESSAGES.AUTH_LOGOUT:
      await clearTokens();
      return { ok: true };

    case EXTENSION_MESSAGES.ANALYZE_TEXT: {
      const enabled = await isExtensionEnabled();
      if (!enabled) return { error: "Extension disabled" };

      // Anonymous-friendly: a token personalizes the request, but the server
      // falls back to its own Groq key so analysis works without an account.
      const token = await getValidAccessToken();
      const personalKey = await getPersonalGroqKey();
      const incoming = message.payload as AnalyzeRequest;
      const payload: AnalyzeRequest = {
        ...incoming,
        ...(personalKey ? { apiKey: personalKey } : {}),
      };

      try {
        const result = await apiFetch<AnalyzeResponse>(
          "/v1/analyze",
          {
            method: "POST",
            body: JSON.stringify(payload),
          },
          token ?? undefined,
        );
        return result;
      } catch (error) {
        return {
          error: error instanceof Error ? error.message : "Analysis failed",
        };
      }
    }

    case EXTENSION_MESSAGES.REPHRASE_TEXT: {
      const enabled = await isExtensionEnabled();
      if (!enabled) return { error: "Extension disabled" };

      const token = await getValidAccessToken();
      const personalKey = await getPersonalGroqKey();
      const incoming = message.payload as RephraseRequest;
      const payload: RephraseRequest = {
        ...incoming,
        ...(personalKey ? { apiKey: personalKey } : {}),
      };

      try {
        const result = await apiFetch<RephraseResponse>(
          "/v1/rephrase",
          {
            method: "POST",
            body: JSON.stringify(payload),
          },
          token ?? undefined,
        );
        return result;
      } catch (error) {
        return {
          error: error instanceof Error ? error.message : "Rephrase failed",
        };
      }
    }

    case EXTENSION_MESSAGES.GET_PREFERENCES: {
      const local = await getSettings();
      const token = await getValidAccessToken();
      if (!token) return local;
      try {
        const prefs = await apiFetch<UserPreferences>(
          "/v1/preferences",
          {},
          token,
        );
        const merged = { ...prefs, hasGroqApiKey: local.hasGroqApiKey };
        await setSettings(merged);
        return merged;
      } catch {
        return local;
      }
    }

    case EXTENSION_MESSAGES.UPDATE_PREFERENCES: {
      const current = await getSettings();
      const payload = message.payload as Partial<UserPreferences> & {
        groqApiKey?: string;
      };

      // The personal Groq key is always stored locally so anonymous users can
      // use their own key; signed-in users also sync it to the server.
      if (payload.groqApiKey !== undefined) {
        await setPersonalGroqKey(payload.groqApiKey);
      }

      const prefPatch = { ...payload };
      delete prefPatch.groqApiKey;
      const merged: UserPreferences = {
        ...current,
        ...prefPatch,
        hasGroqApiKey:
          payload.groqApiKey !== undefined
            ? Boolean(payload.groqApiKey)
            : current.hasGroqApiKey,
      };
      await setSettings(merged);

      const token = await getValidAccessToken();
      if (token) {
        try {
          const next = await apiFetch<UserPreferences>(
            "/v1/preferences",
            {
              method: "PUT",
              body: JSON.stringify(payload),
            },
            token,
          );
          const synced = { ...merged, ...next, hasGroqApiKey: merged.hasGroqApiKey };
          await setSettings(synced);
          return synced;
        } catch (error) {
          return {
            error: error instanceof Error ? error.message : "Failed to update settings",
          };
        }
      }

      return merged;
    }

    case EXTENSION_MESSAGES.SET_ENABLED: {
      const { enabled } = message.payload as { enabled: boolean };
      await setExtensionEnabled(enabled);
      return { ok: true };
    }

    default:
      return { error: "Unknown message type" };
  }
}
