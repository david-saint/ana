/**
 * Rate-limited fetch utility with retry + exponential backoff.
 *
 * Each "bucket" (identified by a string key) gets its own timer so
 * different APIs can have independent throttle intervals.
 */

const lastCallTimestamps = new Map<string, number>();

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export interface RateLimitedFetchOptions {
  /** Unique key for this rate-limit bucket (e.g. "s2", "twitter") */
  bucket: string;
  /** Minimum milliseconds between successive calls to this bucket */
  intervalMs: number;
  /** Max retry attempts on 429 responses (default: 3) */
  maxRetries?: number;
  /** Base backoff in ms for retries (doubles each attempt, default: 2000) */
  baseBackoffMs?: number;
}

/**
 * Drop-in replacement for `fetch()` that:
 * 1. Enforces a minimum interval between calls to the same bucket
 * 2. Retries on 429 with exponential backoff
 */
export async function rateLimitedFetch(
  url: string,
  init: RequestInit | undefined,
  opts: RateLimitedFetchOptions
): Promise<Response> {
  const { bucket, intervalMs, maxRetries = 3, baseBackoffMs = 2000 } = opts;

  // ── Throttle: wait if we called this bucket too recently ──
  const lastCall = lastCallTimestamps.get(bucket) ?? 0;
  const elapsed = Date.now() - lastCall;
  if (elapsed < intervalMs) {
    await sleep(intervalMs - elapsed);
  }

  let lastResponse: Response | null = null;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    lastCallTimestamps.set(bucket, Date.now());
    lastResponse = await fetch(url, init);

    if (lastResponse.status !== 429) {
      return lastResponse;
    }

    // ── 429: figure out how long to wait ──
    if (attempt === maxRetries) break; // exhausted retries

    const retryAfterHeader = lastResponse.headers.get("retry-after");
    let waitMs: number;

    if (retryAfterHeader) {
      const seconds = Number(retryAfterHeader);
      waitMs = Number.isNaN(seconds) ? baseBackoffMs * 2 ** attempt : seconds * 1000;
    } else {
      waitMs = baseBackoffMs * 2 ** attempt;
    }

    console.warn(
      `[rate-limiter] 429 on ${bucket} — retry ${attempt + 1}/${maxRetries} in ${(waitMs / 1000).toFixed(1)}s`
    );
    await sleep(waitMs);
  }

  // Return the last 429 response so the caller can handle it
  return lastResponse!;
}
