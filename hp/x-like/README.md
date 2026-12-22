# X auto-like (small browser window)

WebパネルからXカードを外し、自動いいねだけ小さな
Chromiumウィンドウでやる形（2026-12-22）。

- `extension/` — content script。Followingタブ、通常投稿
  のみ（広告・リポスト・NGワード除外）、4/7/9秒ランダム
  待機、作者クールダウン2〜7日、投稿ごと最大3回試行、
  セッション上限2分。NGワードは `content.js` の
  `NG_WORDS` を編集（ネイティブの274語は未移行）。
- `scripts/x-like-window.sh` — 420x700の小窓で専用
  プロファイル（`~/.config/x-like-chromium`）起動。
  窓は常にキオスクパネルの背面で実行する
  （`scripts/keep-below.py` が小さいChromium窓に
  `_NET_WM_STATE_BELOW` を付けて下げ続け、フォーカスも
  キオスクへ戻す。手動ログイン用の
  `X_LIKE_KEEP_OPEN=1` 時だけ前面に出る）。
  初回はこの窓でXにログインする（手動起動時は
  `X_LIKE_KEEP_OPEN=1` で窓を開いたままにできる。
  定時実行ではセッション後に自動で閉じる）。
- `scripts/x-session.sh` — 1回のセッション。先に
  TwiVideo収集（`hp/twivideo-collect/`）の小窓、次に
  自動いいねの小窓を順に実行する（ネイティブ時代の形）。
- タブレットでは systemd user timer で6/12/18/20時台に
  ランダム遅延付きで起動する（`systemd/` のユニット）。
