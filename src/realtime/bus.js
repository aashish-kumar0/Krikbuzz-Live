import Redis from "ioredis";
import { randomUUID } from "node:crypto";
import { config } from "../config.js";
import { report } from "../metrics.js";
const throttle = `
redis.call('ZREMRANGEBYSCORE',KEYS[1],'-inf',ARGV[1]-ARGV[2])
if redis.call('ZCARD',KEYS[1])>=tonumber(ARGV[3]) then return 1 end
redis.call('ZADD',KEYS[1],ARGV[1],ARGV[4])
redis.call('PEXPIRE',KEYS[1],ARGV[2])
return 0`;
export async function bus(onEvent) {
  const id = randomUUID(),
    channel = "krikbuzz:v2";
  const redis = config.REDIS_URL
    ? new Redis(config.REDIS_URL, {
        maxRetriesPerRequest: 1,
        connectTimeout: 5000,
        commandTimeout: 3000,
      })
    : null;
  const sub = redis && onEvent ? redis.duplicate() : null;
  for (const c of [redis, sub]) c?.on("error", report);
  if (sub) {
    sub.on("message", (_, raw) => {
      try {
        const data = JSON.parse(raw);
        if (data.id !== id) onEvent(data.match, data.event);
      } catch (e) {
        report(e);
      }
    });
    await sub.subscribe(channel);
  }
  const limits = new Map();
  const cleanup = setInterval(() => {
    for (const [key, times] of limits)
      if (Date.now() - times.at(-1) > 60000) limits.delete(key);
  }, 60000);
  return {
    async publish(match, event) {
      onEvent?.(match, event);
      if (redis)
        await redis
          .publish(channel, JSON.stringify({ match, event, id }))
          .catch(report);
    },
    async limited(key, max, window) {
      const now = Date.now();
      if (redis)
        return Boolean(
          await redis.eval(
            throttle,
            1,
            "krikbuzz:rate:" + key,
            now,
            window,
            max,
            randomUUID(),
          ),
        );
      const live = (limits.get(key) || []).filter((t) => now - t < window);
      if (live.length >= max) return true;
      limits.set(key, [...live, now]);
      return false;
    },
    ready: () =>
      !redis || (redis.status === "ready" && (!sub || sub.status === "ready")),
    close() {
      clearInterval(cleanup);
      sub?.disconnect();
      redis?.disconnect();
    },
  };
}
