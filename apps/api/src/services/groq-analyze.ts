import { Groq } from "groq-sdk";
import { randomUUID, createHash } from "node:crypto";
import type { AnalyzeResponse, RephraseResponse } from "@fluentedge/shared";
import { env } from "../config.js";
import { prisma } from "../lib/prisma.js";
import { decryptSecret } from "../lib/crypto.js";
import { getRedisClient } from "../lib/redis.js";
import {
  buildAnalyzePrompt,
  parseGroqResponse,
  validateSuggestions,
} from "./analyze.js";

const GROQ_MODEL = "llama-3.3-70b-versatile";

async function resolveApiKey(
  userId: string | null,
  overrideApiKey?: string | null,
): Promise<string> {
  let userGroqKey: string | null = null;
  if (userId) {
    const prefs = await prisma.userPreference.findUnique({
      where: { userId },
      select: { groqApiKeyEncrypted: true, groqApiKeyIv: true },
    });
    userGroqKey =
      prefs?.groqApiKeyEncrypted && prefs.groqApiKeyIv
        ? decryptSecret(prefs.groqApiKeyEncrypted, prefs.groqApiKeyIv)
        : null;
  }

  const resolved = overrideApiKey || userGroqKey || env.groqApiKey;
  if (!resolved) {
    throw new Error("Set a Groq API key in extension settings or server env");
  }
  return resolved;
}

export async function analyzeText(
  userId: string | null,
  text: string,
  language = "en",
  overrideApiKey?: string | null,
): Promise<AnalyzeResponse> {
  const requestId = randomUUID();
  const redis = getRedisClient();
  // Anonymous requests share a global cache keyed only by language + text.
  const cacheScope = userId ?? "anon";
  const cacheKey = `analyze:${cacheScope}:${createHash("sha256")
    .update(`${language}:${text}`)
    .digest("hex")}`;

  if (redis) {
    const cached = await redis.get(cacheKey);
    if (cached) {
      const parsed = JSON.parse(cached) as AnalyzeResponse;
      return { ...parsed, requestId };
    }
  }

  const resolvedApiKey = await resolveApiKey(userId, overrideApiKey);
  const groq = new Groq({ apiKey: resolvedApiKey });

  const completion = await groq.chat.completions.create({
    model: GROQ_MODEL,
    temperature: 0,
    messages: [
      {
        role: "user",
        content: buildAnalyzePrompt(text, language),
      },
    ],
    response_format: { type: "json_object" },
  });

  const content = completion.choices[0]?.message?.content ?? '{"suggestions":[]}';
  const parsed = parseGroqResponse(content);
  const suggestions = validateSuggestions(parsed, text);

  if (userId) {
    await prisma.usageLog.create({
      data: {
        userId,
        charCount: text.length,
        requestId,
      },
    });
  }

  if (env.nodeEnv !== "production") {
    console.log(`[analyze] requestId=${requestId} chars=${text.length} suggestions=${suggestions.length}`);
  } else {
    console.log(`[analyze] requestId=${requestId} chars=${text.length}`);
  }

  const response: AnalyzeResponse = { suggestions, requestId };

  if (redis) {
    await redis.set(
      cacheKey,
      JSON.stringify({ suggestions, requestId: "cached" }),
      "EX",
      env.redisCacheTtlSec,
    );
  }

  return response;
}

export async function rephraseText(
  userId: string | null,
  text: string,
  language = "en",
  overrideApiKey?: string | null,
): Promise<RephraseResponse> {
  const requestId = randomUUID();
  const resolvedApiKey = await resolveApiKey(userId, overrideApiKey);
  const groq = new Groq({ apiKey: resolvedApiKey });

  const completion = await groq.chat.completions.create({
    model: GROQ_MODEL,
    temperature: 0.4,
    messages: [
      {
        role: "user",
        content: `Rewrite the following ${language} text so it is clear, natural, and professional. Fix all grammar, spelling, and punctuation. Keep the original meaning and roughly the same length. Return ONLY the rewritten text with no quotes, labels, or explanation.

Text:
${text}`,
      },
    ],
  });

  const rewritten = completion.choices[0]?.message?.content?.trim() ?? text;

  if (userId) {
    await prisma.usageLog.create({
      data: { userId, charCount: text.length, requestId },
    });
  }

  console.log(`[rephrase] requestId=${requestId} chars=${text.length}`);

  return { text: rewritten, requestId };
}
