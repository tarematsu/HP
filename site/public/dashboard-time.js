const formatterCache = new Map();

export function dashboardDateTimeFormatter(options = {}, locale = 'ja-JP') {
  const normalizedOptions = { timeZone: 'Asia/Tokyo', ...options };
  const key = `${locale}:${JSON.stringify(normalizedOptions)}`;
  let formatter = formatterCache.get(key);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat(locale, normalizedOptions);
    formatterCache.set(key, formatter);
  }
  return formatter;
}

export const JST_DATE_EN_CA = dashboardDateTimeFormatter({
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
}, 'en-CA');
