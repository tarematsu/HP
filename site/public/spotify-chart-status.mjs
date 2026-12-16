export function spotifyJapanChartStatusText(state, formatDate = (value) => String(value || '')) {
  const history = state?.latest_chart_date
    ? `取得済みの履歴を表示しています。（最終取得：${formatDate(state.latest_chart_date)}）`
    : '過去の取得データはありません。';
  return `休止中：Spotify日本公式チャートの収集を停止しています。${history}`;
}
