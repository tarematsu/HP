export function spotifyJapanChartStatusText(state, formatDate = (value) => String(value || '')) {
  const failed = state?.latest_status === 'error' || state?.history_status === 'error'
    || state?.status === 'error' || state?.status === 'unavailable';
  if (failed) {
    const lastDate = state?.latest_chart_date
      ? `（最終取得：${formatDate(state.latest_chart_date)}）`
      : '';
    return `休止中：Spotify日本公式チャートを取得できていません。取得済みの履歴を表示しています。${lastDate}`;
  }
  if (!state?.latest_chart_date) return 'まだ取得されていません。';
  return `${formatDate(state.latest_chart_date)}付 / ${state.history_complete ? '提供期間の確認完了' : '過去データを取得中'}${state.earliest_chart_date ? `（${formatDate(state.earliest_chart_date)}まで確認）` : ''}${state.unavailable_periods ? ` / 未提供 ${state.unavailable_periods}期間` : ''}`;
}
