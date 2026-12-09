type Entry = { failures: number; windowStart: number };

const attempts = new Map<string, Entry>();

const MAX_FAILURES = 5;
const WINDOW_MS = 15 * 60 * 1000;
const MAX_TRACKED_KEYS = 5000;

const current = (key: string, now: number): Entry | undefined => {
  const entry = attempts.get(key);
  if (!entry) return undefined;
  if (now - entry.windowStart > WINDOW_MS) {
    attempts.delete(key);
    return undefined;
  }
  return entry;
};

export function isRateLimited(key: string): boolean {
  const entry = current(key, Date.now());
  return !!entry && entry.failures >= MAX_FAILURES;
}

export function recordFailure(key: string): void {
  const now = Date.now();
  const entry = current(key, now);
  if (entry) {
    entry.failures += 1;
    return;
  }
  if (attempts.size >= MAX_TRACKED_KEYS) {
    const oldest = attempts.keys().next().value;
    if (oldest !== undefined) attempts.delete(oldest);
  }
  attempts.set(key, { failures: 1, windowStart: now });
}

export function clearFailures(key: string): void {
  attempts.delete(key);
}
