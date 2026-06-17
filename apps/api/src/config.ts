import { config } from "dotenv";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));

config({ path: resolve(__dirname, "../../../.env") });

export const env = {
  port: Number(process.env.PORT ?? 3001),
  nodeEnv: process.env.NODE_ENV ?? "development",
  databaseUrl: process.env.DATABASE_URL ?? "",
  jwtSecret: process.env.JWT_SECRET ?? "dev-secret-change-in-production",
  groqApiKey: process.env.GROQ_API_KEY ?? "",
  encryptionKey:
    process.env.ENCRYPTION_KEY ??
    "dev-encryption-key-change-to-32-plus-bytes",
  redisUrl: process.env.REDIS_URL ?? "redis://localhost:6379",
  redisCacheTtlSec: Number(process.env.REDIS_CACHE_TTL_SEC ?? 30),
  corsOrigin: process.env.CORS_ORIGIN ?? "*",
  accessTokenTtl: "15m",
  refreshTokenDays: 7,
  maxAnalyzeLength: 5000,
  rateLimitMax: 60,
  rateLimitTimeWindow: "1 hour",
  burstRateLimitMax: 20,
  burstRateLimitTimeWindow: "1 minute",
};

export function validateEnv(): void {
  if (!env.databaseUrl) {
    throw new Error("DATABASE_URL is required");
  }
  if (env.nodeEnv === "production" && env.jwtSecret === "dev-secret-change-in-production") {
    throw new Error("JWT_SECRET must be set in production");
  }
  if (env.nodeEnv === "production" && env.encryptionKey.length < 32) {
    throw new Error("ENCRYPTION_KEY must be at least 32 characters in production");
  }
}
