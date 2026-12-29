# X auto-like (headless browser)

WebパネルからXカードを外し、自動いいねだけ小さな
Chromiumウィンドウでやる形（2026-12-22）。

- `extension/` — content script。Followingタブ、通常投稿
  のみ（広告・リポスト・おすすめ・NGワード除外）、
  4/7/9秒ランダム待機、作者クールダウン2〜7日、
  投稿ごと最大3回試行、セッション上限2分。NGワードは
  `content.js` の `NG_WORDS` を編集（ネイティブの274語は
  未移行）。
  フォロー済みのみ（2026-12-29）：Followingタブにも
  非フォローの広告・おすすめ投稿が混ざるため、いいね前に
  作者ごとに `friendships/show` でフォロー関係を確認し、
  確認できない投稿はいいねしない（fail-closed）。
  タブ切替も選択状態を検証してから開始し、途中で
  外れたらセッションを打ち切る。直近セッションの
  確認件数・いいね先は localStorage
  `felis-x-like-last` に残る。
- `scripts/x-like-window.sh` — 専用プロファイル
  （`~/.config/x-like-chromium`）でヘッドレスChromium
  （420x700、`--headless=new`、UA上書きでHeadlessChromeを
  名乗らない）を起動。窓がないのでキオスクパネルの
  フォーカスを奪わない（2026-12-23ヘッドレス化、
  keep-below廃止）。初回ログイン／チャレンジ対応だけ
  `X_LIKE_KEEP_OPEN=1` で可視の小窓を開いたままにする。
  定時実行ではセッション後に自動で閉じる。
- `scripts/x-session.sh` — 1回のセッション。自動いいね
  のみ実行する（TwiVideo収集は1日1回へ分離済み）。
- タブレットでは systemd user timer で6/12/18/20時台に
  ランダム遅延付きで起動する（`systemd/` のユニット）。
