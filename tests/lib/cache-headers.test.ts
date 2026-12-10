import { describe, it, expect, vi, afterEach } from 'vitest';

const { invalidateByTag } = vi.hoisted(() => ({ invalidateByTag: vi.fn<(tag: string | string[]) => Promise<void>>() }));
vi.mock('@vercel/functions', () => ({ invalidateByTag }));

import { eventsCacheHeaders, purgeEventsCache, EVENTS_CACHE_TAG } from '../../src/lib/cache-headers';

afterEach(() => {
  invalidateByTag.mockReset();
  vi.restoreAllMocks();
});

describe('eventsCacheHeaders', () => {
  it('caches at the CDN until the next UTC midnight under the events tag', () => {
    const headers = eventsCacheHeaders(new Date('2050-06-15T23:00:00Z'));
    expect(headers['Cache-Control']).toBe('public, max-age=0, s-maxage=3600, stale-while-revalidate=60');
    expect(headers['Vercel-Cache-Tag']).toBe(EVENTS_CACHE_TAG);
  });

  it('never drops below a 60s CDN lifetime right before midnight', () => {
    const headers = eventsCacheHeaders(new Date('2050-06-15T23:59:59Z'));
    expect(headers['Cache-Control']).toContain('s-maxage=60,');
  });
});

describe('purgeEventsCache', () => {
  it('invalidates the events tag', async () => {
    invalidateByTag.mockResolvedValue();
    await purgeEventsCache();
    expect(invalidateByTag).toHaveBeenCalledWith(EVENTS_CACHE_TAG);
  });

  it('swallows a purge failure so the committed write still succeeds', async () => {
    invalidateByTag.mockRejectedValue(new Error('purge down'));
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    await expect(purgeEventsCache()).resolves.toBeUndefined();
    expect(log).toHaveBeenCalled();
  });
});
