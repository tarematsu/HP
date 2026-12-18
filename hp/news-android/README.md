# ニュース (offline Yahoo!ニュース viewer)

Separate Android app that prefetches Yahoo!ニュース top-picks
(headlines, article body, lead image, best-effort comments, video URL)
and caches them locally for offline viewing.

- Manual refresh button; auto-refresh on launch when cache is >3h old;
  periodic 6h background refresh via JobScheduler (persisted, boot-safe).
- Cache: `files/news/articles.json` + `files/news/img/`; articles older
  than 30 days / beyond 300 items and unreferenced images are deleted.
- Video files are not downloaded; the video URL + thumbnail are stored
  and opened online.
- UI mimics the Yahoo!ニュース original (white list, red accent,
  category tabs, comment counts on list/detail). No "original article"
  button.
- Comments: the top 50 recommended-order comments per article are
  prefetched at refresh (10 per page, up to 5 pages) with the total
  comment count when exposed; the article-bottom "コメント追加取得"
  button fetches 50 more at a time online and caches them. Extraction
  is best-effort (embedded JSON / HTML) and may be empty depending on
  page structure.
- No official Yahoo API is used; RSS + article HTML parsing, so page
  structure changes may require parser updates.
