# TwiVideo collection (headless browser)

ネイティブHomePanelのTwiVideo収集を、タブレットの小さい
Chromiumウィンドウでやる形（2026-12-22）。ネイティブ停止後
2026-12-20朝から収集が止まっていたため移行。

- `extension/` — twivideo.net の trending → ranking → like を
  巡回し、各ページはネイティブ同様に最下部到達＋ページ高さ・
  リンク数の安定（遅延読み込み完了）を確認してから次ページへ
  移る（固定回数スクロールだと途中遷移で取りこぼす）。
  `/api/video.php?id=` リンク（ページごと上限あり、
  合計240）と直接の video.twimg.com URLを集めて、ループ
  バックの中継へ渡す。画像は読み込まない。広告は
  ページ内JS/CSSで排除（広告スロット非表示、外部iframe
  除去、下部固定バナー非表示）し、タブレット自体も
  広告ブロックDNS（AdGuard DNS 94.140.14.14/15.15）を
  NetworkManagerに設定済み。
- `scripts/collect-relay.py` — 127.0.0.1:17331 で1回だけ受信。
  APIリンクのリダイレクトを解決（30日キャッシュ、ネイティブ
  同様）し、最大200件を
  `POST /v1/native/twivideo-import` へ送る。認証はペアリング
  登録した端末シークレット
  （`~/.config/felis/twivideo-pairing.txt`、600）。結果は
  `~/.local/state/felis-twivideo/last.json`。
- `scripts/twivideo-window.sh` — 中継＋ヘッドレスChromium
  （420x700、`--headless=new`）を起動し、収集完了で閉じる
  （上限5分）。窓がないのでキオスクパネルのフォーカスを
  奪わない（2026-12-23ヘッドレス化、keep-below廃止）。
  各ページのスクロール到達
  （steps/scrollTop/scrollHeight/atBottom）は中継結果
  `last.json` の `pages` に残る。
- 実行タイミングはX自動いいねと同じ枠（6/12/18/20時台に
  ランダム遅延）。`hp/x-like/scripts/x-session.sh` が
  収集→いいねの順に実行する。
