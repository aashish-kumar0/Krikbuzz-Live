import { z } from "zod";
import { existsSync } from "node:fs";
if (
  process.env.NODE_ENV !== "test" &&
  !process.env.VERCEL &&
  existsSync(".env")
)
  process.loadEnvFile(".env");
const parsed = z
  .object({
    PORT: z.coerce.number().int().min(0).max(65535).default(3000),
    DB: z.string().default("live.sqlite"),
    DATABASE_URL: z
      .string()
      .regex(/^postgres(ql)?:\/\//)
      .optional(),
    REDIS_URL: z
      .string()
      .regex(/^rediss?:\/\//)
      .optional(),
    TRUST_PROXY_HOPS: z.coerce
      .number()
      .int()
      .min(0)
      .default(process.env.VERCEL ? 1 : 0),
    MATCH_IDS: z
      .string()
      .regex(/^demo(,[a-z0-9-]+)*$/)
      .default("demo"),
    ROLE: z.enum(["all", "gateway", "worker"]).default("all"),
    VAPID_PUBLIC_KEY: z.string().optional(),
    VAPID_PRIVATE_KEY: z.string().optional(),
    VAPID_SUBJECT: z.string().optional(),
    AI_URL: z.string().url().optional(),
    AI_TIMEOUT_MS: z.coerce.number().int().positive().max(15000).default(4000),
  })
  .parse(process.env);
if (
  (process.env.VERCEL || parsed.ROLE !== "all") &&
  (!parsed.DATABASE_URL || !parsed.REDIS_URL)
)
  throw Error("Distributed mode requires DATABASE_URL and REDIS_URL");
if (
  parsed.VAPID_PUBLIC_KEY &&
  (!parsed.VAPID_PRIVATE_KEY || !parsed.VAPID_SUBJECT)
)
  throw Error("Incomplete VAPID credentials");
export const config = {
  ...parsed,
  ids: [...new Set(parsed.MATCH_IDS.split(","))],
};
