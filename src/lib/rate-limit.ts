import { apiErrorResponse } from "@/lib/api-errors";

export const RATE_LIMIT_WINDOW_MS = 60_000;
export const RATE_LIMIT_MAX_REQUESTS = 60;

interface RateLimitState {
  buckets: Map<string, number[]>;
}

const globalForRateLimit = globalThis as typeof globalThis & {
  pdsRateLimitState?: RateLimitState;
};

function getState(): RateLimitState {
  globalForRateLimit.pdsRateLimitState ??= { buckets: new Map() };
  return globalForRateLimit.pdsRateLimitState;
}

export function getClientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first && /^[0-9a-fA-F:.]{1,64}$/.test(first)) return first;
  }
  return "unknown";
}

export type RateLimitResult =
  | { allowed: true }
  | { allowed: false; retryAfterSeconds: number };

export function checkRateLimit(
  request: Request,
  now: number = Date.now(),
): RateLimitResult {
  const ip = getClientIp(request);
  const { buckets } = getState();
  const cutoff = now - RATE_LIMIT_WINDOW_MS;
  const hits = buckets.get(ip) ?? [];
  while (hits.length > 0 && hits[0] <= cutoff) hits.shift();

  if (hits.length >= RATE_LIMIT_MAX_REQUESTS) {
    buckets.set(ip, hits);
    const retryAfterMs = hits[0] + RATE_LIMIT_WINDOW_MS - now;
    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil(retryAfterMs / 1000)),
    };
  }

  hits.push(now);
  buckets.set(ip, hits);

  if (buckets.size > 5_000) {
    for (const [key, timestamps] of buckets) {
      if (timestamps.length === 0 || timestamps[timestamps.length - 1] <= cutoff) {
        buckets.delete(key);
      }
    }
  }
  return { allowed: true };
}

export function resetRateLimitState() {
  getState().buckets.clear();
}

export function enforceRateLimit(request: Request) {
  const result = checkRateLimit(request);
  if (result.allowed) return null;
  return apiErrorResponse(
    429,
    "RATE_LIMITED",
    "Too many requests. Try again later.",
    undefined,
    { "Retry-After": String(result.retryAfterSeconds) },
  );
}
