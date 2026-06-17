import { Redis } from "ioredis";
import { env } from "../config.js";

let redisClient: Redis | null = null;
let redisEnabled = true;

export function getRedisClient(): Redis | null {
  if (!redisEnabled || process.env.VERCEL) {
    return null;
  }
  if (!redisClient) {
    try {
      redisClient = new Redis(env.redisUrl, {
        maxRetriesPerRequest: 1,
        enableReadyCheck: true,
      });
      redisClient.on("error", () => {
        redisEnabled = false;
        redisClient?.disconnect();
        redisClient = null;
      });
    } catch {
      redisEnabled = false;
      redisClient = null;
    }
  }
  return redisClient;
}
