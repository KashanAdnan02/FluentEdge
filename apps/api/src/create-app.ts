import Fastify from "fastify";
import cors from "@fastify/cors";
import rateLimit from "@fastify/rate-limit";
import type { FastifyInstance } from "fastify";
import { env, validateEnv } from "./config.js";
import authPlugin from "./plugins/auth.js";
import { authRoutes } from "./routes/auth.js";
import { analyzeRoutes } from "./routes/analyze.js";
import { preferencesRoutes } from "./routes/preferences.js";

export async function buildApp(): Promise<FastifyInstance> {
  validateEnv();

  const fastify = Fastify({
    logger: env.nodeEnv !== "production",
  });

  await fastify.register(cors, {
    origin: env.corsOrigin === "*" ? true : env.corsOrigin.split(","),
    credentials: true,
  });

  await fastify.register(rateLimit, {
    max: env.rateLimitMax,
    timeWindow: env.rateLimitTimeWindow,
  });

  await fastify.register(authPlugin);
  await fastify.register(authRoutes);
  await fastify.register(analyzeRoutes);
  await fastify.register(preferencesRoutes);

  fastify.get("/health", async () => ({ status: "ok" }));

  return fastify;
}
