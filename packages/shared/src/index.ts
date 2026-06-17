export type SuggestionType = "grammar" | "spelling" | "punctuation";

export interface Suggestion {
  offset: number;
  length: number;
  /** The exact original text being replaced. Used to locate the span reliably. */
  original: string;
  replacement: string;
  type: SuggestionType;
  message: string;
}

export interface AnalyzeRequest {
  text: string;
  language?: string;
  apiKey?: string;
}

export interface AnalyzeResponse {
  suggestions: Suggestion[];
  requestId: string;
}

export interface RephraseRequest {
  text: string;
  language?: string;
  apiKey?: string;
}

export interface RephraseResponse {
  text: string;
  requestId: string;
}

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
}

export interface RegisterRequest {
  email: string;
  password: string;
}

export interface LoginRequest {
  email: string;
  password: string;
}

export interface UserPreferences {
  language: string;
  autoCheck: boolean;
  enabledSites: string[];
  debounceMs: number;
  showInlineHighlights: boolean;
  hasGroqApiKey: boolean;
}

export interface ApiError {
  error: string;
  message: string;
}

export const MAX_ANALYZE_TEXT_LENGTH = 5000;

export const EXTENSION_MESSAGES = {
  ANALYZE_TEXT: "ANALYZE_TEXT",
  REPHRASE_TEXT: "REPHRASE_TEXT",
  GET_ACCESS_TOKEN: "GET_ACCESS_TOKEN",
  AUTH_LOGIN: "AUTH_LOGIN",
  AUTH_REGISTER: "AUTH_REGISTER",
  AUTH_LOGOUT: "AUTH_LOGOUT",
  GET_PREFERENCES: "GET_PREFERENCES",
  UPDATE_PREFERENCES: "UPDATE_PREFERENCES",
  SET_ENABLED: "SET_ENABLED",
} as const;

export type ExtensionMessageType =
  (typeof EXTENSION_MESSAGES)[keyof typeof EXTENSION_MESSAGES];
