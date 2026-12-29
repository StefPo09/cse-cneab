/** How the admin panel refreshes itself in the background. */
export const POLL_INTERVALS = {
  notifications: 5_000,
  polls: 5_000,
  feedback: 30_000,
  loginBans: 30_000,
  emails: 30_000,
};

/** The longest wait between two attempts while requests keep failing. */
export const MAX_BACKOFF_MS = 5 * 60_000;

/** A staff read with no answer after this long is given up. */
export const READ_TIMEOUT_MS = 30_000;

/** The interval, doubled for every failure in a row. */
export function pollDelay(intervalMs: number, failures: number): number {
  return Math.min(intervalMs * 2 ** failures, Math.max(intervalMs, MAX_BACKOFF_MS));
}
