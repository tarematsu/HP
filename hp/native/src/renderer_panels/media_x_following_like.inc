// MSVC caps a wide string literal at 16380 bytes (8190 wchar_t, error
// C2026), so keep every script part below that; split a part in two
// before it grows past roughly 8000 characters.
constexpr wchar_t kNativeMediaXFollowingLikeScriptPart1[] = LR"JS(
;
(() => {
  if (!/^(?:www\.)?x\.com$/.test(location.hostname)) return false;

  const state = window.__homePanelXLikeRuntime ||
      (window.__homePanelXLikeRuntime = {});
  if (state.started) return true;
  state.started = true;
  const deadline = performance.now() + 120 * 1000;
  const likeWaitChoicesMs = [4 * 1000, 7 * 1000, 9 * 1000];
  const maxLikeAttemptsPerPost = 3;
  const pauseAfterLikeMs = 800;
  // Targeted 30-70px scroll steps; retain the existing DOM scan cadence.
  const scrollDelayMs = 450;
  const idleScrollDelayMs = 600;
  const emptyTimelinePollMs = 600;
  const maxScrollStepPx = 70;
  const minScrollStepPx = 30;
  const targetTolerancePx = 18;
  const filterAttribute = 'data-homepanel-x-filtered';
  const filterStyleId = 'homepanel-x-timeline-filter';
  const censorshipStorageKey = 'homepanel:x-censorship-words:v1';
  const defaultCensorshipWords = [
    // General insults, hostility, and abusive slang.
    '死ね', 'しね', '消えろ', '消えて', '黙れ', '黙っとけ', 'きもい', 'キモい',
    '気持ち悪い', 'うざい', 'ウザい', 'だるい', 'クズ', 'ゴミ', 'カス', '雑魚',
    '無能', '馬鹿', 'バカ', 'アホ', '頭おかしい', '頭悪い', '低能', 'ゴミ人間',
    'ゴミみたい', '終わってる', '最悪', '最低', '不快', '害悪',
    'fuck', 'shit', 'bitch', 'asshole', 'idiot', 'stupid', 'trash',
    // Idol / performer appearance and personal attacks.
    'ブス', '不細工', 'ブサイク', '顔でか', '顔でかい', '顔デカ', '顔デカい', 'ブサ', 'ブサすぎ',
    '劣化', '老けた', '老け顔', 'デブ', '太りすぎ', 'ガリガリ', 'スタイル悪い',
    '整形', '整形顔', '加工しすぎ', '化粧濃い', '肌汚い', '太った', '痩せすぎ',
    'センターの器じゃない', 'センター失格', 'ビジュアル弱い', 'ビジュアル悪い',
    // Singing, dancing, acting, and performance criticism.
    '音痴', '歌下手', '歌が下手', '歌唱力ない', '歌えない', '声が嫌い',
    'ダンス下手', '踊り下手', '振り覚え悪い', 'パフォーマンス下手', 'ダンス酷い', 'ダンスが雑',
    '歌酷い', '歌声ひどい', '音外す', '音外し', '歌詞間違い', '振り間違い', '口パク',
    '演技下手', '演技力ない', '棒読み', '表情硬い', '滑舌悪い', 'しゃべり下手', 'トークつまらない',
    // Fan-community hostility, member comparisons, and exclusion.
    'アンチ', '害悪オタ', '厄介オタ', 'オタクきもい', 'ヲタクきもい',
    '信者', '盲目信者', '盲目オタ', 'ゴリ押し', 'ごり押し', 'ゴリ押し枠', '選抜聖域',
    '贔屓', 'えこひいき', '干され', '不人気', '人気ない', '需要ない',
    '選抜にいらない', '選抜落ちろ', '卒業しろ', '辞めろ', '辞めてほしい',
    'いらないメンバー', '足引っ張る', '足手まとい',
    'ミーグリ売れない', '完売できない', 'ミーグリ爆死',
    // Fanwar, controversy, and management hostility.
    '炎上', '叩かれて', '叩かれろ', '叩く', '誹謗中傷', '晒せ', '特定しろ',
    '失言', 'やらかし', 'スキャンダル', '流出', '裏垢', '彼氏バレ', '枕営業',
    '運営無能', '運営クソ', '運営の犬', '運営贔屓', '運営終わってる',
    'オワコン', '解散しろ', '終わりだ', '民度低い', '民度終わってる',
    // Hinatazaka46 / Nogizaka46: group terms and member full names
    // (current members plus major graduates). Full names only, to avoid
    // false positives from common given names or nicknames.
    '日向坂46', '日向坂', 'ひなた坂46', 'ひなた坂', 'けやき坂46', 'けやき坂',
    'hinatazaka46', 'hinatazaka', 'ひな誕祭', 'ひなくり', '日向坂で会いましょう', 'ひなあい',
    '乃木坂46', '乃木坂', 'nogizaka46', 'nogizaka', '乃木坂工事中', '乃木坂配信中',
    // Hinatazaka46 current members.
    '金村美玖', '小坂菜緒', '上村ひなの', '髙橋未来虹', '森本茉莉',
    '石塚瑶季', '小西夏菜実', '清水理央', '正源司陽子', '竹内希来里', '平尾帆夏',
    '平岡海月', '藤嶌果歩', '宮地すみれ', '山下葉留花', '渡辺莉奈',
    '大田美月', '大野愛実', '片山紗希', '蔵盛妃那乃', '坂井新奈',
    '佐藤優羽', '下田衣珠季', '高井俐香', '鶴崎仁香', '松尾桜',
    // Hinatazaka46 graduates.
    '長濱ねる', '柿崎芽実', '井口眞緒', '渡邉美穂', '宮田愛萌', '影山優佳',
    '岸帆夏', '潮紗理菜', '齊藤京子', '高本彩花', '濱岸ひより', '加藤史帆',
    '東村芽依', '丹生明里', '佐々木美玲', '佐々木久美', '高瀬愛奈', '富田鈴花',
    '河田陽菜', '松田好花', '山口陽世',
    // Nogizaka46 current members.
    '伊藤理々杏', '岩本蓮加',
    '遠藤さくら', '賀喜遥香', '金川紗耶', '柴田柚菜', '田村真佑', '筒井あやめ',
    '林瑠奈', '弓木奈於', '黒見明香',
    '池田瑛紗', '一ノ瀬美空', '井上和', '岡本姫奈', '小川彩', '奥田いろは',
    '川﨑桜', '菅原咲月', '冨里奈央', '中西アルノ', '五百城茉央',
    '愛宕心響', '大越ひなの', '小津玲奈', '海邉朱莉', '川端晃菜', '鈴木佑捺',
    '瀬戸口心月', '長嶋凛桜', '増田三莉音', '森平麗心', '矢田萌華',
    // Nogizaka46 major graduates.
    '白石麻衣', '西野七瀬', '橋本奈々未', '生田絵梨花', '齋藤飛鳥', '山下美月',
    '与田祐希', '久保史緒里', '梅澤美波', '吉田綾乃クリスティー', '星野みなみ',
    '松村沙友理', '高山一実', '桜井玲香', '若月佑美', '深川麻衣', '生駒里奈',
    '秋元真夏', '堀未央奈', '北野日奈子', '樋口日奈', '和田まあや', '佐藤楓',
    '向井葉月', '阪口珠美', '早川聖来', '鈴木絢音', '山崎怜奈', '伊藤万理華',
    '中元日芽香', '衛藤美彩', '新内眞衣', '大園桃子',
  ];
  const censorshipWords = new Set(defaultCensorshipWords);
  const normalizeCensorshipText = value => String(value ?? '')
      .normalize('NFKC').toLocaleLowerCase('ja-JP').replace(/[\s\u200b\ufeff]+/g, '');
)JS";
constexpr wchar_t kNativeMediaXFollowingLikeScriptPart2[] = LR"JS(  const matchesCensorshipWords = value => {
    const normalized = normalizeCensorshipText(value);
    if (!normalized) return false;
    for (const word of censorshipWords) {
      const needle = normalizeCensorshipText(word);
      if (needle && normalized.includes(needle)) return true;
    }
    return false;
  };
  // Bump when defaultCensorshipWords gains entries: saved vocabularies
  // merge the new defaults once, then user edits/deletions win again.
  const censorshipDefaultsVersionKey = 'homepanel:x-censorship-defaults-version';
  const censorshipDefaultsVersion = 2;
  try {
    const savedWords = JSON.parse(localStorage.getItem(censorshipStorageKey) || 'null');
    if (Array.isArray(savedWords)) {
      censorshipWords.clear();
      for (const word of savedWords) {
        if (typeof word === 'string' && word.trim()) censorshipWords.add(word.trim().slice(0, 80));
      }
      if (Number(localStorage.getItem(censorshipDefaultsVersionKey)) <
          censorshipDefaultsVersion) {
        for (const word of defaultCensorshipWords) censorshipWords.add(word);
        localStorage.setItem(censorshipStorageKey,
            JSON.stringify([...censorshipWords].slice(0, 500)));
        localStorage.setItem(censorshipDefaultsVersionKey,
            String(censorshipDefaultsVersion));
      }
    } else {
      localStorage.setItem(censorshipStorageKey, JSON.stringify([...censorshipWords]));
      localStorage.setItem(censorshipDefaultsVersionKey,
          String(censorshipDefaultsVersion));
    }
  } catch (_) {}

  // Remember confirmed likes by the tweet author's @handle across restarts.
  // Each author receives a persisted, independently randomized 2-7 day cooldown.
  // Do not rely on display names or text mentions: only the tweet permalink
  // identifies the author.
  const accountStorageKey = 'homepanel:x-liked-authors:48h:v1';
  const accountCooldownMinDays = 2;
  const accountCooldownMaxDays = 7;
  const dayMs = 24 * 60 * 60 * 1000;
  const randomAccountCooldownMs = () =>
      (accountCooldownMinDays + Math.floor(
          Math.random() * (accountCooldownMaxDays - accountCooldownMinDays + 1))) * dayMs;
  const likedAuthors = new Map();
  const validAuthor = handle => /^@[a-z0-9_]{1,15}$/.test(handle);
  const activeRecord = (record, now) =>
      record && Number.isFinite(record.timestamp) && record.timestamp > 0 &&
      record.timestamp <= now && Number.isFinite(record.cooldownMs) &&
      record.cooldownMs >= accountCooldownMinDays * dayMs &&
      record.cooldownMs <= accountCooldownMaxDays * dayMs &&
      now - record.timestamp < record.cooldownMs;
  const saveLikedAuthors = () => {
    try {
      localStorage.setItem(accountStorageKey,
          JSON.stringify(Object.fromEntries(likedAuthors)));
      state.authorHistoryPersisted = true;
    } catch (_) {
      state.authorHistoryPersisted = false;
    }
  };
  try {
    const saved = JSON.parse(localStorage.getItem(accountStorageKey) || '{}');
    if (saved && typeof saved === 'object' && !Array.isArray(saved)) {
      const now = Date.now();
      let migrated = false;
      for (const [handle, value] of Object.entries(saved)) {
        const normalized = handle.toLowerCase();
        if (!validAuthor(normalized)) continue;
        // Migrate older timestamp-only entries once, then persist their own
        // randomized cooldown so reloads never reroll an account's interval.
        const record = Number.isFinite(value)
            ? { timestamp: value, cooldownMs: randomAccountCooldownMs() }
            : value;
        if (Number.isFinite(value)) migrated = true;
        if (activeRecord(record, now)) likedAuthors.set(normalized, record);
      }
      // Also discard expired/corrupt entries from persistent storage.
      if (migrated || Object.keys(saved).length !== likedAuthors.size) saveLikedAuthors();
    }
  } catch (_) {}
  const recentlyLikedAuthor = handle => {
    if (!validAuthor(handle)) return true; // unknown authors are not safe to like
    const record = likedAuthors.get(handle);
    if (record === undefined) return false;
    if (activeRecord(record, Date.now())) return true;
)JS";
constexpr wchar_t kNativeMediaXFollowingLikeScriptPart3[] = LR"JS(    likedAuthors.delete(handle);
    saveLikedAuthors();
    return false;
  };
  const rememberLikedAuthor = handle => {
    if (!validAuthor(handle)) return;
    likedAuthors.set(handle, {
      timestamp: Date.now(),
      cooldownMs: randomAccountCooldownMs(),
    });
    saveLikedAuthors();
  };


  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
  const randomLikeWaitMs = () => likeWaitChoicesMs[
      Math.floor(Math.random() * likeWaitChoicesMs.length)];
  const text = element => (element?.innerText || element?.textContent || '')
      .replace(/\s+/g, ' ').trim();
  const isCensored = article => {
    const nodes = article?.querySelectorAll?.('[data-testid="tweetText"]') || [];
    for (const node of nodes) {
      if (matchesCensorshipWords(node.textContent || node.innerText || '')) return true;
    }
    return false;
  };
  const installCensorshipSettingsUi = () => {
    if (!document.body || !document.createElement ||
        document.getElementById?.('homepanel-x-censorship-toggle')) return;
    const toggle = document.createElement('button');
    toggle.id = 'homepanel-x-censorship-toggle';
    toggle.type = 'button';
    toggle.textContent = '検閲設定';
    toggle.setAttribute('aria-label', '検閲ワード設定');
    Object.assign(toggle.style, {
      position: 'fixed', right: '14px', top: '76px', zIndex: '2147483000',
      border: '1px solid #536471', borderRadius: '18px', padding: '8px 12px',
      background: '#15202b', color: '#fff', font: '600 12px sans-serif',
      cursor: 'pointer', boxShadow: '0 2px 8px #0005',
    });
    const panel = document.createElement('section');
    panel.id = 'homepanel-x-censorship-panel';
    Object.assign(panel.style, {
      display: 'none', position: 'fixed', right: '14px', top: '118px',
      width: 'min(360px, calc(100vw - 28px))', maxHeight: '72vh',
      overflow: 'auto', zIndex: '2147483000', padding: '14px',
      border: '1px solid #536471', borderRadius: '12px',
      background: '#15202b', color: '#fff', font: '13px/1.5 sans-serif',
      boxShadow: '0 4px 18px #0008', boxSizing: 'border-box',    });
    panel.innerHTML = '<div style="font-weight:700;font-size:15px;margin-bottom:6px">検閲ワード</div>' +
      '<div style="color:#aab8c2;margin-bottom:9px">1行に1ワード。本文に含まれるポストを非表示にし、自動いいねから除外します。</div>' +
      '<textarea aria-label="検閲ワード一覧" spellcheck="false" style="width:100%;height:230px;resize:vertical;box-sizing:border-box;border:1px solid #536471;border-radius:8px;padding:9px;background:#0f1720;color:#fff;font:12px/1.55 monospace"></textarea>' +
      '<div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap">' +
      '<button type="button" data-action="save">保存・再判定</button>' +
      '<button type="button" data-action="reset">初期設定に戻す</button>' +
      '<button type="button" data-action="close">閉じる</button></div>' +
      '<div data-role="status" style="color:#aab8c2;margin-top:8px"></div>';
    const area = panel.querySelector('textarea');
    const status = panel.querySelector('[data-role="status"]');
    const actionButtons = panel.querySelectorAll('button[data-action]');
    const styleButton = button => Object.assign(button.style, {
      border: '1px solid #536471', borderRadius: '7px', padding: '7px 9px',
      background: '#253341', color: '#fff', font: '600 12px sans-serif', cursor: 'pointer',
    });
    for (const button of actionButtons) styleButton(button);
    const refreshArea = () => { area.value = [...censorshipWords].join('\n'); };
    const refreshTimeline = () => {
      if (typeof scanTimeline === 'function') scanTimeline(timelineArticles());
    };
    toggle.addEventListener('click', () => {      const opening = panel.style.display === 'none';
      if (opening) refreshArea();
      panel.style.display = opening ? 'block' : 'none';
    });
    for (const button of actionButtons) {
      button.addEventListener('click', () => {
        const action = button.getAttribute('data-action');
        if (action === 'close') { panel.style.display = 'none'; return; }
        if (action === 'reset') {
          censorshipWords.clear();
          for (const word of defaultCensorshipWords) censorshipWords.add(word);
          refreshArea();
        } else if (action === 'save') {
          const words = [...new Set(String(area.value || '').split(/\r?\n/)
              .map(word => word.trim().slice(0, 80)).filter(Boolean))].slice(0, 500);
          censorshipWords.clear();
          for (const word of words) censorshipWords.add(word);
        }
        try {
          localStorage.setItem(censorshipStorageKey, JSON.stringify([...censorshipWords]));
          status.textContent = censorshipWords.size + '語を保存しました。';
        } catch (_) {
          status.textContent = '保存に失敗しました。';
        }
        refreshArea();
        refreshTimeline();
      });
    }
    document.body.appendChild(toggle);
    document.body.appendChild(panel);
  };
  // Iterate static NodeLists directly instead of copying them every tick.
  const timelineArticles = () =>
      document.querySelectorAll('article[data-testid="tweet"]');
  const followingTab = () => {
    // X rebuilds the navigation tabs on route changes. Reuse the connected
    // Following tab while its caption is unchanged, without querying every tab
    // or forcing layout through innerText on each scroll/like recheck.
    const cached = state.followingTab;
    if (cached?.isConnected !== false) {
      const caption = (cached?.textContent ?? cached?.innerText ?? '')
          .replace(/\s+/g, ' ').trim();
      if (/^(?:Following|フォロー中)$/i.test(caption)) return cached;
    }
    state.followingTab = null;
    for (const tab of document.querySelectorAll('[role="tab"]')) {
      if (/^(?:Following|フォロー中)$/i.test(text(tab))) {
        state.followingTab = tab;
        return tab;
      }
    }
    return null;
  };

  const startupRequested =
      /(?:^|[?&])homepanel=startup(?:-like)?(?:&|$)/.test(String(location.search || ''));
  // The startup session first spends 10 seconds on the KaiyoYagi media
  // grid collecting anime URLs; likes stay paused there and resume once
  // the collector hands over to the home timeline (homepanel=startup-like).
  const animeCollectionPage =
      location.pathname.toLowerCase() === '/kaiyoyagi/media';
  if (startupRequested && !animeCollectionPage) {
)JS";
constexpr wchar_t kNativeMediaXFollowingLikeScriptPart4[] = LR"JS(    const startupKey = 'homepanel:startup-x-until:v3';
    const youtubeStart =
        'https://homepanel-cloud.tarematsu.workers.dev/v1/native/youtube-start';
    let startupUntil = 0;
    try { startupUntil = Number(sessionStorage.getItem(startupKey) || 0); }
    catch (_) {}
    if (!Number.isFinite(startupUntil) || startupUntil <= Date.now()) {
      startupUntil = Date.now() + 2 * 60 * 1000;
      try { sessionStorage.setItem(startupKey, String(startupUntil)); }
      catch (_) {}
    }
    const remaining = startupUntil - Date.now();
    if (remaining > 0) {
      if (state.startupExitTimer) clearTimeout(state.startupExitTimer);
      state.startupExitTimer = setTimeout(() => {
        try { sessionStorage.removeItem(startupKey); } catch (_) {}
        location.assign(youtubeStart);
      }, remaining);
    } else {
      try { sessionStorage.removeItem(startupKey); } catch (_) {}
    }
  }

  // Ad labels may carry a trailing separator/category (e.g. "広告 · ...")
  // or use the newer "Ad" wording; tweet text is excluded by the caller.
  const promotedLabel = /^(?:Promoted(?: post)?|Sponsored|Ad|広告|プロモーション(?:投稿)?|スポンサー|Boosted|ブースト|PR)(?:\s*[·・|].*)?$/i;
  const promotedAriaLabel =
      /(?:promoted|sponsored|プロモーション|広告について|この広告|about this ad)/i;
  const hasPromotedAriaLabel = article => {
    for (const element of article?.querySelectorAll?.('[aria-label]') || []) {
      if (promotedAriaLabel.test(element.getAttribute?.('aria-label') || ''))
        return true;
    }
    return false;
  };
  const hasPromotedLabel = article => {
    for (const element of article?.querySelectorAll?.('span') || []) {
      // textContent does not trigger layout. The actual label is still
      // validated against rendered text before marking a post as promoted.
      const raw = element.textContent;
      if (raw && !promotedLabel.test(raw.replace(/\s+/g, ' ').trim()))
        continue;
      if (!element.closest?.('[data-testid="tweetText"]') &&
          promotedLabel.test(text(element))) return true;
    }
    return false;
  };
  const isPromoted = article =>
      Boolean(article.querySelector(
          '[data-testid*="placement" i], [data-testid*="promoted" i]')) ||
      hasPromotedLabel(article) || hasPromotedAriaLabel(article);
  const repostPattern =
      /(?:reposted|repost|retweeted|retweet|リポスト|リツイート)/i;
  const isRepost = article => {
    const socialContext = article.querySelector('[data-testid="socialContext"]');
    if (!socialContext) return false;
    // Avoid reading innerText for pinned/other non-repost social contexts.
    const raw = socialContext.textContent;
    if (raw && !repostPattern.test(raw)) return false;
    return repostPattern.test(text(socialContext));
  };
  const isOrganic = article => !isPromoted(article) && !isRepost(article);
  // Scrolling revisits the same virtualized posts every 450-600 ms. Reuse
  // their expensive span/social-context classification briefly, but detect
  // recycled cells by permalink. The final pre-click safety check below
  // deliberately calls isOrganic() live and never trusts this cache.
  const scrollClassificationCache = new WeakMap();
  const organicForScroll = article => {
    const now = performance.now();
    const permalink = article.querySelector('time')?.closest('a')
        ?.getAttribute('href') || '';
    const cached = scrollClassificationCache.get(article);
    if (cached && cached.permalink === permalink && now >= cached.at &&
        now - cached.at < 900) return cached.organic;
    const organic = isOrganic(article);
    scrollClassificationCache.set(article, { at: now, permalink, organic });
    return organic;
  };
  const installTimelineFilterCss = () => {
    const root = document.head || document.documentElement;
    if (!root || document.getElementById?.(filterStyleId) ||
        typeof document.createElement !== 'function') return;
    const style = document.createElement('style');
    style.id = filterStyleId;
    style.textContent = `
      article[data-testid="tweet"][data-homepanel-x-censored="true"],
      [data-testid="cellInnerDiv"]:has(article[data-testid="tweet"][data-homepanel-x-censored="true"]) {
        display: none !important;
      }

      [${filterAttribute}="true"],
      article[data-testid="tweet"]:has([data-testid*="placement" i]),
      article[data-testid="tweet"]:has([data-testid*="promoted" i]),
      [data-testid="cellInnerDiv"]:has(article[data-testid="tweet"] [data-testid*="placement" i]),
      [data-testid="cellInnerDiv"]:has(article[data-testid="tweet"] [data-testid*="promoted" i]) {
)JS";
constexpr wchar_t kNativeMediaXFollowingLikeScriptPart5[] = LR"JS(        display: none !important;
      }
    `;
    root.appendChild(style);
  };

  const articleIdentity = article => {
    const permalink = article?.querySelector('time')?.closest('a')
        ?.getAttribute('href');
    const match = permalink?.match(
        /^(?:https?:\/\/(?:www\.)?(?:x|twitter)\.com)?\/([a-z0-9_]{1,15})\/status\/(\d+)(?:[/?#]|$)/i);
    return match ? { id: match[2], author: '@' + match[1].toLowerCase() } : null;
  };
  const articleId = article => articleIdentity(article)?.id || '';
  const articleForId = id => {
    for (const article of timelineArticles()) {
      if (articleId(article) === id) return article;
    }
    return null;  };
  const validLikeButton = article => {
    const button = article?.querySelector?.('[data-testid="like"]');
    if (!button || button.disabled ||
        button.getAttribute('aria-disabled') === 'true' ||
        article.querySelector('[data-testid="unlike"]')) return null;
    const rect = button.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return null;
    return { button, rect };
  };
  const targetY = () => Math.round(innerHeight * 0.75);
  // Non-post suggestion modules (who-to-follow / topics) are not articles,
  // so scanTimeline never sees them; hide the whole cell by its heading.
  const suggestedHeading =
      /^(?:おすすめユーザー|フォローおすすめ|おすすめトピック|Who to follow|Topics to follow|Suggested users)$/i;
  const hideSuggestedModules = () => {
    if (typeof document === 'undefined') return;
    for (const cell of
        document.querySelectorAll?.('[data-testid="cellInnerDiv"]') || []) {
      if (cell.querySelector?.('article[data-testid="tweet"]')) continue;
      const heading = cell.querySelector?.('h2, [role="heading"]');
      if (!heading || !suggestedHeading.test(text(heading))) continue;
      if (cell.getAttribute?.(filterAttribute) !== 'true')
        cell.setAttribute?.(filterAttribute, 'true');
    }
  };
  // Filter and select from one fresh timeline snapshot. Previously the room
  // was queried three times per scroll tick, and eligible posts were sorted.
  const scanTimeline = (articles, attempted = null) => {
    const preferredFloor = attempted ? targetY() - targetTolerancePx : 0;
    let nearest = null;
    for (const article of articles) {
      // An author still inside its per-account like cooldown must be hidden
      // regardless of promotion/repost markers. Skip a deep span traversal
      // entirely in that common case; otherwise use the bounded scroll cache.
      const identity = likedAuthors.size ? articleIdentity(article) : null;
      const authorFiltered = !!(identity && likedAuthors.has(identity.author) &&
          recentlyLikedAuthor(identity.author));
      const censored = isCensored(article);
      const filtered = !authorFiltered && !censored && !organicForScroll(article);
      // Hide the existing parent cell, never X-owned React DOM nodes.
      const hidden = filtered || authorFiltered || censored;
      const censorshipAttr = 'data-homepanel-x-censored';
      if (censored) {
        if (article.getAttribute?.(censorshipAttr) !== 'true')
          article.setAttribute?.(censorshipAttr, 'true');
      } else if (article.hasAttribute?.(censorshipAttr)) {
        article.removeAttribute?.(censorshipAttr);
      }
      const target = article.closest?.('[data-testid="cellInnerDiv"]') || article;
      // A recycled cell or expired per-account entry becomes visible again.
      // Avoid repeated attribute writes that trigger style recalculation.
      if (hidden) {
        if (target.getAttribute?.(filterAttribute) !== 'true') {
          target.setAttribute?.(filterAttribute, 'true');
        }
      } else if (target.hasAttribute?.(filterAttribute)) {
        target.removeAttribute?.(filterAttribute);      }
      if (!attempted || hidden || !article.isConnected) continue;
      const eligible = identity || articleIdentity(article);
      if (!eligible || attempted.has(eligible.id) ||
          recentlyLikedAuthor(eligible.author)) continue;
      const like = validLikeButton(article);
      if (!like) continue;
      const centerY = like.rect.top + like.rect.height / 2;
      if (centerY < preferredFloor ||
          (nearest && centerY >= nearest.centerY)) continue;
      nearest = { article, id: eligible.id, author: eligible.author,
                  button: like.button, centerY };
    }
    hideSuggestedModules();
    return nearest;
  };
  const installCensorshipObserver = () => {
)JS";
constexpr wchar_t kNativeMediaXFollowingLikeScriptPart6[] = LR"JS(    if (typeof MutationObserver !== 'function' || !document.body ||
        state.censorshipObserver) return;
    state.censorshipObserver = new MutationObserver(() => {
      if (state.censorshipScanQueued) return;
      state.censorshipScanQueued = true;
      setTimeout(() => {
        state.censorshipScanQueued = false;
        if (!state.completed) scanTimeline(timelineArticles());
      }, 180);
    });
    state.censorshipObserver.observe(document.body, {
      childList: true, characterData: true, subtree: true,
    });
  };
  const clickLikeButton = button => {
    if (!button || typeof button.click !== 'function') return false;
    try {
      button.click();
      return true;
    } catch (_) {
      return false;
    }
  };

  const run = async () => {
    try {
      if (document.readyState === 'loading') {
        await new Promise(resolve => document.addEventListener(
            'DOMContentLoaded', resolve, { once: true }));
      }

      installTimelineFilterCss();
      installCensorshipSettingsUi();
      installCensorshipObserver();
      scanTimeline(timelineArticles());

      let tab = followingTab();
      while (!tab && performance.now() < deadline) {
        state.result = 'waiting-login';
        scanTimeline(timelineArticles());
        await sleep(1000);
        tab = followingTab();
      }
      if (!tab) {
        state.result = 'login-timeout';
        return;
      }
      state.result = 'authenticated';

      if (tab.getAttribute('aria-selected') !== 'true') {
        tab.click();
        await sleep(1600);
      }

      if (followingTab()?.getAttribute('aria-selected') !== 'true') {
        state.result = 'following-unavailable';
        return;
      }

      window.scrollTo(0, 0);
      await sleep(1200);
      const attempted = new Set();
      const failedAttempts = new Map();
      state.attemptedCount = 0;
      state.likedCount = 0;
      state.clickCount = 0;
      state.unconfirmedCount = 0;
      state.likeWaitHistoryMs = [];
      while (performance.now() < deadline) {
        const articles = timelineArticles();
        const candidate = scanTimeline(articles, attempted);
        if (followingTab()?.getAttribute('aria-selected') !== 'true') break;
        if (!candidate) {
          if (articles.length === 0) {
            state.result = 'waiting-posts';
            await sleep(emptyTimelinePollMs);
            continue;
          }
          state.result = 'seeking-like';
          window.scrollBy({ top: maxScrollStepPx, behavior: 'smooth' });
          await sleep(idleScrollDelayMs);
          continue;
        }

        const distance = candidate.centerY - targetY();
        if (Math.abs(distance) > targetTolerancePx) {
          state.result = 'approaching-like';
          const step = Math.max(
              minScrollStepPx,
              Math.min(maxScrollStepPx, Math.ceil(Math.abs(distance) * 0.70)));
          window.scrollBy({ top: Math.sign(distance) * step, behavior: 'smooth' });
          await sleep(scrollDelayMs);
          continue;
        }

        state.result = 'paused-on-like';
        const waitMs = randomLikeWaitMs();
        state.lastLikeWaitMs = waitMs;
        state.likeWaitHistoryMs.push(waitMs);
        state.result = 'waiting-before-like';
        await sleep(waitMs);
        if (performance.now() >= deadline ||
            followingTab()?.getAttribute('aria-selected') !== 'true') break;

        const freshArticle = articleForId(candidate.id);
        if (!freshArticle || !freshArticle.isConnected || isCensored(freshArticle) || !isOrganic(freshArticle))
          continue;
        const freshIdentity = articleIdentity(freshArticle);
        if (!freshIdentity || freshIdentity.id !== candidate.id ||
            freshIdentity.author !== candidate.author ||
            recentlyLikedAuthor(freshIdentity.author)) continue;
        const freshLike = validLikeButton(freshArticle);
        if (!freshLike) continue;
        const freshCenterY = freshLike.rect.top + freshLike.rect.height / 2;
        if (Math.abs(freshCenterY - targetY()) > targetTolerancePx) continue;

        if (!clickLikeButton(freshLike.button)) {
          const failures = (failedAttempts.get(candidate.id) || 0) + 1;
          failedAttempts.set(candidate.id, failures);
          state.unconfirmedCount++;
          state.result = 'like-click-unavailable';
          if (failures >= maxLikeAttemptsPerPost) {
            attempted.add(candidate.id);
            state.attemptedCount = attempted.size;
            failedAttempts.delete(candidate.id);
          }
          await sleep(pauseAfterLikeMs);
          continue;
        }

        state.clickCount++;
        state.result = 'like-clicked';
        await sleep(1500);
        const confirmed = Boolean(
            articleForId(candidate.id)?.querySelector('[data-testid="unlike"]'));
        if (confirmed) {
          attempted.add(candidate.id);
          failedAttempts.delete(candidate.id);
          state.attemptedCount = attempted.size;
          state.likedCount++;
          rememberLikedAuthor(candidate.author);
          state.result = 'like-confirmed';
        } else {
          const failures = (failedAttempts.get(candidate.id) || 0) + 1;
          failedAttempts.set(candidate.id, failures);
          state.unconfirmedCount++;
          state.result = 'like-unconfirmed';
          if (failures >= maxLikeAttemptsPerPost) {
            attempted.add(candidate.id);
            state.attemptedCount = attempted.size;
            failedAttempts.delete(candidate.id);
          }
        }
        await sleep(pauseAfterLikeMs);
      }
      state.attemptedCount = attempted.size;
      state.result = 'completed';
    } catch (_) {
      state.result = 'error';
    } finally {
      state.completed = true;
    }
  };

  if (animeCollectionPage && startupRequested) {
    // Hide placement/promoted ads via CSS only; the collector's own
    // scrolling and grid scan stay untouched.
    installTimelineFilterCss();
    state.completed = true;
    state.result = 'anime-media-collection';
    return true;
  }
  installTimelineFilterCss();
  setTimeout(() => { void run(); }, 700);
  return true;
})()
)JS";
const std::wstring kNativeMediaXFollowingLikeScript =
    std::wstring(kNativeMediaXFollowingLikeScriptPart1) +
    kNativeMediaXFollowingLikeScriptPart2 +
    kNativeMediaXFollowingLikeScriptPart3 +
    kNativeMediaXFollowingLikeScriptPart4 +
    kNativeMediaXFollowingLikeScriptPart5 +
    kNativeMediaXFollowingLikeScriptPart6;
