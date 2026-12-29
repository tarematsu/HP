// Collect every video from https://x.com/adult_witch/media on the
// tablet (logged-in x-like Chromium profile) and hand the playable
// MP4 URLs to the loopback relay, which imports them through the
// existing TwiVideo import endpoint. Pagination uses the web
// GraphQL UserMedia timeline; queryIds are discovered from the
// page bundles each run (they rotate on X deploys). Only tweets
// authored by the account itself are kept (no reposts/quotes).
// Photos are counted but not imported (the feed is video-only).
(() => {
  if (location.pathname !== '/adult_witch/media') return;
  const ACCOUNT = 'adult_witch';
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const stats = { pages: 0, tweets: 0, videos: 0, photos: 0,
    gifs: 0, skippedOtherAuthor: 0, errors: [] };
  const send = (kind, payload) => {
    try { chrome.runtime.sendMessage({ kind, payload }); } catch (e) {}
  };
  const FEATURES = {
    responsive_web_graphql_exclude_directive_enabled: true,
    verified_phone_label_enabled: false,
    creator_subscriptions_tweet_preview_api_enabled: true,
    responsive_web_graphql_timeline_navigation_enabled: true,
    responsive_web_graphql_skip_user_profile_image_extensions_enabled: false,
    c9s_tweet_anatomy_moderator_badge_enabled: true,
    tweetypie_unmention_optimization_enabled: true,
    responsive_web_edit_tweet_api_enabled: true,
    graphql_is_translatable_rweb_tweet_is_translatable_enabled: true,
    view_counts_everywhere_api_enabled: true,
    longform_notetweets_consumption_enabled: true,
    responsive_web_twitter_article_tweet_consumption_enabled: true,
    tweet_awards_web_tipping_enabled: false,
    creator_subscriptions_quote_tweet_preview_enabled: false,
    freedom_of_speech_not_reach_fetch_enabled: true,
    standardized_nudges_misinfo: true,
    tweet_with_visibility_results_prefer_gql_limited_actions_policy_enabled: true,
    rweb_video_timestamps_enabled: true,
    longform_notetweets_rich_text_read_enabled: true,
    longform_notetweets_inline_media_enabled: true,
    responsive_web_enhance_cards_enabled: false,
  };
  const isPlayableMp4 = (value) => {
    try {
      const url = new URL(String(value || ''));
      return url.protocol === 'https:' &&
        url.hostname === 'video.twimg.com' &&
        /\.mp4(?:[?#]|$)/i.test(url.pathname + url.search) &&
        !/\/(?:vid|aud)\/[^/]+\/\d+\/\d+\//.test(url.pathname) &&
        !url.pathname.includes('/aud/');
    } catch (e) { return false; }
  };

  async function discover() {
    let bearer = null;
    try { bearer = localStorage.getItem('felis-x-like-bearer'); } catch (e) {}
    const ops = {};
    const wanted = ['UserMedia', 'UserByScreenName'];
    for (const src of [...document.scripts].map((s) => s.src)
        .filter((u) => u.includes('abs.twimg.com'))) {
      if (bearer && wanted.every((n) => ops[n])) break;
      try {
        const text = await (await fetch(src,
          { signal: AbortSignal.timeout(20000) })).text();
        if (!bearer) {
          const m = text.match(/Bearer (A{10,}[A-Za-z0-9%_-]{20,})/) ||
            text.match(/"(A{10,}[A-Za-z0-9%_-]{40,})"/);
          if (m) bearer = m[1];
        }
        for (const name of wanted) {
          if (ops[name]) continue;
          const m = text.match(new RegExp(
            'queryId:"([A-Za-z0-9_-]+)",operationName:"' + name + '"'));
          if (m) ops[name] = m[1];
        }
      } catch (e) {}
    }
    return { bearer, ops };
  }

  async function main() {
    await sleep(3000);
    const { bearer, ops } = await discover();
    const ct0 = (document.cookie.match(/(?:^|;\s*)ct0=([^;]+)/) || [])[1] || '';
    if (!bearer || !ct0 || !ops.UserMedia || !ops.UserByScreenName) {
      stats.errors.push('discover-failed bearer=' + !!bearer +
        ' ct0=' + !!ct0 + ' ops=' + Object.keys(ops).join(','));
      send('done', stats);
      return;
    }
    const headers = {
      authorization: 'Bearer ' + bearer,
      'x-csrf-token': ct0,
      'x-twitter-active-user': 'yes',
      'x-twitter-auth-type': 'OAuth2Session',
      'x-twitter-client-language': 'ja',
    };
    const gql = async (name, variables) => {
      for (let attempt = 0; attempt < 4; attempt += 1) {
        const qs = new URLSearchParams({
          variables: JSON.stringify(variables),
          features: JSON.stringify(FEATURES),
        });
        const r = await fetch('https://x.com/i/api/graphql/' +
          ops[name] + '/' + name + '?' + qs,
          { headers, credentials: 'include',
            signal: AbortSignal.timeout(30000) });
        if (r.status === 429) { await sleep(60000); continue; }
        const text = await r.text();
        let json = null;
        try { json = JSON.parse(text); } catch (e) {}
        return { status: r.status, json };
      }
      return { status: 429, json: null };
    };

    const u = await gql('UserByScreenName',
      { screen_name: ACCOUNT, withSafetyModeUserFields: true });
    const user = u.json?.data?.user?.result;
    const ownerId = user?.rest_id;
    const screenName = user?.core?.screen_name || user?.legacy?.screen_name;
    if (!ownerId || String(screenName).toLowerCase() !== ACCOUNT) {
      stats.errors.push('user-lookup-failed status=' + u.status);
      send('done', stats);
      return;
    }
    stats.ownerId = ownerId;

    const seenUrls = new Set();
    const seenTweets = new Set();
    let batch = [];
    const flush = () => {
      if (batch.length) { send('batch', { urls: batch }); batch = []; }
    };
    let cursor = null;
    const seenCursors = new Set();
    for (let page = 0; page < 300; page += 1) {
      const variables = {
        userId: ownerId, count: 100, includePromotedContent: false,
        withClientEventToken: false, withBirdwatchNotes: false,
        withVoice: true,
      };
      if (cursor) variables.cursor = cursor;
      const m = await gql('UserMedia', variables);
      if (m.status !== 200 || !m.json?.data) {
        stats.errors.push('media-page-failed page=' + page +
          ' status=' + m.status);
        break;
      }
      stats.pages += 1;
      let newTweets = 0;
      let nextCursor = null;
      const stack = [m.json];
      const seenObjects = new WeakSet();
      while (stack.length) {
        const node = stack.pop();
        if (!node || typeof node !== 'object' || seenObjects.has(node)) continue;
        seenObjects.add(node);
        if (Array.isArray(node)) { stack.push(...node); continue; }
        if (typeof node.entryId === 'string' &&
            node.entryId.startsWith('cursor-bottom')) {
          const value = node.content?.value || node.content?.itemContent?.value;
          if (value) nextCursor = value;
        }
        const legacy = node.legacy;
        if (legacy && legacy.user_id_str &&
            (legacy.extended_entities || legacy.entities) &&
            node.rest_id) {
          if (String(legacy.user_id_str) !== String(ownerId)) {
            stats.skippedOtherAuthor += 1;
          } else if (!seenTweets.has(node.rest_id)) {
            seenTweets.add(node.rest_id);
            newTweets += 1;
            stats.tweets += 1;
            const media = legacy.extended_entities?.media ||
              legacy.entities?.media || [];
            for (const item of Array.isArray(media) ? media : []) {
              if (item?.type === 'photo') { stats.photos += 1; continue; }
              const variants = item?.video_info?.variants;
              if (!Array.isArray(variants)) continue;
              let best = null;
              for (const v of variants) {
                if (v?.content_type !== 'video/mp4' ||
                    !isPlayableMp4(v.url)) continue;
                if (!best || (Number(v.bitrate) || 0) >
                    (Number(best.bitrate) || 0)) best = v;
              }
              if (best && !seenUrls.has(best.url)) {
                seenUrls.add(best.url);
                if (item.type === 'animated_gif') stats.gifs += 1;
                else stats.videos += 1;
                batch.push(best.url);
                if (batch.length >= 100) flush();
              }
            }
          }
        }
        stack.push(...Object.values(node));
      }
      flush();
      send('progress', { ...stats });
      if (!nextCursor || seenCursors.has(nextCursor) || newTweets === 0) {
        stats.exhausted = !nextCursor || newTweets === 0;
        break;
      }
      seenCursors.add(nextCursor);
      cursor = nextCursor;
      await sleep(900);
    }
    flush();
    await sleep(500);
    send('done', stats);
  }
  main().catch((e) => {
    stats.errors.push(String(e).slice(0, 300));
    send('done', stats);
  });
})();
