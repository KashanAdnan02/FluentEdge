import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { MAX_ANALYZE_TEXT_LENGTH } from "@fluentedge/shared";
import { env } from "../config.js";
import { analyzeText, rephraseText } from "../services/groq-analyze.js";

const analyzeSchema = z.object({
  text: z.string().min(1).max(MAX_ANALYZE_TEXT_LENGTH),
  language: z.string().min(2).max(10).optional().default("en"),
  apiKey: z.string().min(20).max(256).optional(),
});

const rephraseSchema = z.object({
  text: z.string().min(1).max(MAX_ANALYZE_TEXT_LENGTH),
  language: z.string().min(2).max(10).optional().default("en"),
  apiKey: z.string().min(20).max(256).optional(),
});

export async function analyzeRoutes(fastify: FastifyInstance) {
  fastify.post(
    "/v1/analyze",
    {
      preHandler: [fastify.optionalAuthenticate],
      config: {
        rateLimit: {
          max: env.burstRateLimitMax,
          timeWindow: env.burstRateLimitTimeWindow,
        },
      },
    },
    async (request, reply) => {
      const parsed = analyzeSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.status(400).send({
          error: "ValidationError",
          message: parsed.error.errors[0]?.message ?? "Invalid input",
        });
      }

      const userId = request.user?.sub ?? null;

      try {
        const result = await analyzeText(
          userId,
          parsed.data.text,
          parsed.data.language,
          parsed.data.apiKey,
        );
        return reply.send(result);
      } catch (error) {
        const message =
          error instanceof Error ? error.message : "Analysis failed";
        return reply.status(502).send({
          error: "AnalysisError",
          message,
        });
      }
    },
  );

  fastify.post(
    "/v1/rephrase",
    {
      preHandler: [fastify.optionalAuthenticate],
      config: {
        rateLimit: {
          max: env.burstRateLimitMax,
          timeWindow: env.burstRateLimitTimeWindow,
        },
      },
    },
    async (request, reply) => {
      const parsed = rephraseSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.status(400).send({
          error: "ValidationError",
          message: parsed.error.errors[0]?.message ?? "Invalid input",
        });
      }

      const userId = request.user?.sub ?? null;

      try {
        const result = await rephraseText(
          userId,
          parsed.data.text,
          parsed.data.language,
          parsed.data.apiKey,
        );
        return reply.send(result);
      } catch (error) {
        const message =
          error instanceof Error ? error.message : "Rephrase failed";
        return reply.status(502).send({
          error: "RephraseError",
          message,
        });
      }
    },
  );
}
