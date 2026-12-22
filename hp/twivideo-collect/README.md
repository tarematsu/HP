# TwiVideo collection (small browser window)

ネイティブHomePanelのTwiVideo収集を、タブレットの小さい
Chromiumウィンドウでやる形（2026-12-22）。ネイティブ停止後
2026-12-20朝から収集が止まっていたため移行。

- `extension/` — twivideo.net の trending → ranking → like を
  巡回し、`/api/video.php?id=` リンク（ページごと上限あり、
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
- `scripts/twivideo-window.sh` — 中継＋420x700小窓を起動し、
  収集完了で窓を閉じる（上限5分）。
- 実行タイミングはX自動いいねと同じ枠（6/12/18/20時台に
  ランダム遅延）。`hp/x-like/scripts/x-session.sh` が
  収集→いいねの順に実行する。
