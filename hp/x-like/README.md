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
  初回はこの窓でXにログインする。
- タブレットでは systemd user timer で6/12/18/22時に
  ランダム遅延付きで起動する。
