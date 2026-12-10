# 0018 — CDN caching and crawler limits

## Why

The site gets almost no human traffic, but crawlers (AI bots, scrapers) hit it every few
minutes. With a 60s `s-maxage`, nearly every crawler request was a CDN MISS, so each one
cold-started the SSR function (Clerk middleware + DB query + render). That showed up as
Fluid Active CPU on the Vercel Hobby plan, which has a monthly cap.

## What

- **Event pages (`/`, `/meetings`)** send `eventsCacheHeaders()` from
  `src/lib/cache-headers.ts`:
  - `s-maxage` = seconds until the next UTC midnight (min 60s). The pages compute "today"
    per request (upcoming vs. past, RSVP form shown or not), so the cached copy must roll
    over when the date does.
  - `Vercel-Cache-Tag: events`.
- **Admin event writes** (`insertEvent`, `updateEvent`, `deleteEvent` in `src/db/event.ts`)
  call `purgeEventsCache()`, which runs `invalidateByTag('events')` from
  `@vercel/functions`. The CDN serves the stale copy once while it re-renders in the
  background, so admin edits show up on the next visit or the one after. A purge failure is
  logged and swallowed: the DB write already committed, and the cache still expires at
  midnight. Outside Vercel (dev, tests) `invalidateByTag` is a no-op.
- **`/meetings?month=`** is bounded by `monthBounds()` in `src/lib/meeting-calendar.ts`:
  from the earlier of (first event, today) to the later of (last event, today). Months
  outside that span, and malformed values, return 404. Prev/next arrows disappear at the
  edges and carry `rel="nofollow"`. Previously the arrows linked forever in both directions,
  so a crawler could request an unlimited number of distinct, uncacheable URLs.
- **`public/robots.txt`** disallows `/admin`, `/api/`, and `/meetings?` (month variants).
- **`src/pages/404.astro`** is prerendered. The Vercel adapter then routes every unmatched
  path to static `/404.html` instead of the SSR function, so probes like `/ads.txt`,
  `/llms.txt`, or `/wp-login.php` cost no function time.

## Not done here

- `/_image` still runs sharp in the function on a cache miss. Switching to
  `imageService: true` in the Vercel adapter would move that to Vercel Image Optimization,
  but it needs the `<Image widths>` values checked against the adapter's allowed sizes.
- Bot blocking happens in the Vercel Firewall (dashboard), not in code.
