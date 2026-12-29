# X media backfill (adult_witch)

`https://x.com/adult_witch/media` の動画を全件収集して、既存の
TwiVideo取り込み経路（`POST /v1/native/twivideo-import`）へ
合流させる一回きり／手動再実行用の収集（2026-12-29）。

- `extension/` — ログイン済みx-likeプロファイルでメディア欄を
  開き、GraphQL `UserMedia` をカーソルで最後まで辿る。
  queryIdはページのJSバンドルから毎回発見。本人投稿のみ
  （リポスト・引用・他作者は除外）、動画は最高ビットレートの
  再生可能MP4。写真は件数だけ数えて取り込まない（フィードは
  動画のみ）。429では60秒待って再試行。
- `scripts/x-media-relay.py` — 127.0.0.1:17332でバッチ受信、
  重複除去して200件ずつ取り込み。分類は付けないので
  縦・横・旧縦・旧横のHD条件など既存規則がそのまま効く。
  結果は `~/.local/state/felis-twivideo/x-media-adult-witch-last.json`。
- `scripts/x-media-window.sh` — 中継＋ヘッドレスChromium起動。
  タイマーには載せない。x-likeセッション中はプロファイルが
  競合するので避ける。

クラウド側は `sourceUrl=https://x.com/adult_witch/media` +
`sourceAccount=adult_witch` + `classification=anime` だけを許可する（全件アニメ分類、HD以上保持）
（`hp/cloud/src/unified_worker.js`）。
