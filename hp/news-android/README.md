# ニュース (offline Yahoo!ニュース viewer)

Separate Android app that prefetches Yahoo!ニュース top-picks
(headlines, article body, lead image, best-effort comments, video URL)
and caches them locally for offline viewing.

- Manual refresh button; auto-refresh on launch when cache is >3h old;
  periodic 6h background refresh via JobScheduler (persisted, boot-safe).
- Cache: `files/news/articles.json` + `files/news/img/`; articles older
  than 30 days / beyond 300 items and unreferenced images are deleted.
- Video files are not downloaded; the video URL + thumbnail are stored
  and opened online. Comments are best-effort extraction from the
  comments page and may be empty depending on page structure.
- No official Yahoo API is used; RSS + article HTML parsing, so page
  structure changes may require parser updates.
