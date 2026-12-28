/**
 * Refreshed in the background after a minute and never served after five, so a
 * change that no invalidation reported still shows up.
 */
export const PUBLIC_CACHE_LIFE = { stale: 30, revalidate: 60, expire: 300 };
