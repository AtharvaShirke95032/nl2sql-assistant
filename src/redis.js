// src/redis.js
import { createClient } from "redis";

export const redisClient = createClient({
  url: process.env.REDIS_URL,
  disableOfflineQueue: true,   // fail immediately if Redis is down (recommended in your README)
});

redisClient.on("error", (err) => console.error("Redis error:", err.message));