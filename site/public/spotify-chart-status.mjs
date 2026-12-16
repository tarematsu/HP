export function spotifyJapanChartStatusText(state, formatDate = (value) => String(value || '')) {
  const lastDate = state?.latest_chart_date
    ? `（最終取得：${formatDate(state.latest_chart_date)}）`
    : '';
  return `休止中：Spotify日本公式チャートの収集を停止しています。取得済みの履歴を表示しています。${lastDate}`;
}
